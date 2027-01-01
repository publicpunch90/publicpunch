import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { renderCoverPngs } from './lib/cover_render.mjs';
import { buildSrt } from '../engine/lib/captions.mjs';
import { selectBgmTrack, resolveBgmPath } from './lib/bgm.mjs';
import { findCreatorVoicePath, sanitizeProofScreen } from './lib/creator_authenticity.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { assignScenesForEpisode } from './lib/scene_selector.mjs';
import { prepareShortScenes } from './lib/short_scenes.mjs';
import { addShots, longestShot } from './lib/shots.mjs';
import { voicePace } from '../engine/lib/profile.mjs';
import { BATCH_BREAK, measureSentences, planVoiceBatches, splitBatchClip } from './lib/voice_batches.mjs';
import { buildSfxTrack, planSfxEvents } from './lib/sfx.mjs';
import {
  DEFAULT_SENTENCE_PAUSE_SEC,
  estimateSentenceTimings,
  expandUnitTimings,
  groupSentencesForSpeech,
  joinMeasuredClips,
  speedUpClip,
  probeDurationWithFfprobe,
  splitTeluguSentences
} from './lib/sentence_timing.mjs';
import {
  concatSceneClips,
  renderScenesWithFallback
} from './lib/animated_renderer.mjs';
import { resolveSpeakerVoice } from './lib/avva_lekka.mjs';
import {
  createRateLimiter,
  pauseBeforePunch,
  styleForExpression,
  synthesizeGeminiLine,
  ttsModelsForSpeaker
} from './lib/gemini_tts.mjs';
import {
  DEFAULT_VOICE_CACHE_DIR,
  assertAllScenesHaveAudio,
  loudnessFilter,
  synthesizeSpeakerConsistent
} from './lib/voice_engine.mjs';

function getFlag(name, fallback = '') {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return fallback;
}

function hasFlag(name) {
  return process.argv.slice(2).includes(`--${name}`);
}

const ttsRateLimiter = createRateLimiter();

const EPISODE_PATH = path.resolve(getFlag('episode', process.env.LONG_EPISODE_PATH || 'data/long_episode.json'));
const OUTPUT_DIR = path.resolve(getFlag('out-dir', process.env.LONG_OUT_DIR || 'output/long'));
const CHAPTERS_OUT_PATH = path.resolve(getFlag('chapters-out', process.env.LONG_CHAPTERS_OUT_PATH || 'data/long_chapters.json'));
const FIT_REPORT_PATH = getFlag('fit-report', process.env.LONG_FIT_REPORT_PATH || '');
const VIDEO_TEMPLATE = path.resolve('templates/long_video.html');
const THUMB_TEMPLATE = path.resolve('templates/long_thumbnail.html');
const OUT_VIDEO = path.resolve(getFlag('out-video', process.env.LONG_OUT_VIDEO || 'output/long_video.mp4'));
const OUT_THUMB = path.resolve(getFlag('out-thumb', process.env.LONG_OUT_THUMB || 'output/thumbnail.png'));
const SIZE_FLAG = getFlag('size', '');
const SILENT_MODE = hasFlag('silent');
/** Make and keep the voice clips only, with each speaker's best model; no video. Exits 3 when some are missing. */
const VOICES_ONLY = hasFlag('voices-only');
const USE_ANIMATED = !hasFlag('no-animate') && process.env.USE_ANIMATED_SCENES !== 'false';
const WORKERS = Math.max(1, Number(getFlag('workers', process.env.ANIM_WORKERS || '3')) || 3);
const FPS = 30;

if (!fs.existsSync(EPISODE_PATH)) {
  console.log(`Skipping long video render: ${EPISODE_PATH} not found.`);
  process.exit(0);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(OUT_VIDEO), { recursive: true });
fs.mkdirSync(path.dirname(OUT_THUMB), { recursive: true });
fs.mkdirSync(path.dirname(CHAPTERS_OUT_PATH), { recursive: true });
fs.rmSync(OUT_VIDEO, { force: true });
fs.rmSync(OUT_THUMB, { force: true });

function findFfmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.status === 0) return 'ffmpeg';
  return null;
}

function supportsMp4(ffmpegBin) {
  const res = spawnSync(ffmpegBin, ['-encoders'], { encoding: 'utf-8' });
  return /libx264/.test(res.stdout || '');
}

function probeDurationSeconds(ffmpegBin, mediaPath) {
  const ffprobeBin = ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1');
  const d = probeDurationWithFfprobe(mediaPath, ffprobeBin);
  return d > 0 ? d : 25;
}

function formatTimestamp(sec) {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Synthesize ALL lines for one speaker using ONE consistent engine across the whole video.
 *  - Natural Gemini voices only: best model first, lite model as backup (never mixed for one speaker).
 *  - If both fail, the render fails and is retried next run. The robotic edge-tts voice is used
 *    only when ALLOW_ROBOT_VOICE=true.
 *  - avva: older Telugu female voice; if unavailable across both engines, caller falls back to narrator speech bubble.
 */
async function synthesizeAllLinesForSpeaker(speaker, lines, { outDir, cacheDir = DEFAULT_VOICE_CACHE_DIR, ffmpegBin = 'ffmpeg', ffprobeBin = 'ffprobe', models = ttsModelsForSpeaker(speaker) }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const cfg = resolveSpeakerVoice(speaker, { avvaVoiceAvailable: speaker === 'avva' });
  const isAvvaVoice = speaker === 'avva' && !cfg.speechBubbleFallback;

  const geminiEngine = (model) => async (text, rawOut, item = {}) => {
    const wav = await synthesizeGeminiLine(text, { apiKey, model, voiceName: cfg.geminiVoice, style: item.style, beforeRequest: ttsRateLimiter });
    if (!wav) return null;
    fs.writeFileSync(rawOut, wav);
    return rawOut;
  };

  const robotEngine = async (text, rawOut) => {
    const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
    if (probe.status !== 0) return null;
    const args = ['--voice', cfg.edgeVoice];
    if (isAvvaVoice && cfg.edgeRate) args.push('--rate', cfg.edgeRate);
    if (isAvvaVoice && cfg.edgePitch) args.push('--pitch', cfg.edgePitch);
    args.push('--text', text.replace(/<[^>]*>/g, ''), '--write-media', rawOut);
    const r = spawnSync('edge-tts', args, { stdio: 'inherit' });
    return r.status === 0 && fs.existsSync(rawOut) ? rawOut : null;
  };

  const shared = {
    speaker,
    voiceLabel: `${cfg.geminiVoice}/${cfg.edgeVoice}`,
    lines,
    outDir,
    cacheDir,
    ffmpegBin,
    ffprobeBin,
    normalize: true
  };

  if (apiKey) {
    const natural = await synthesizeSpeakerConsistent({
      ...shared,
      primaryName: models.primary,
      primaryEngine: geminiEngine(models.primary),
      backupName: models.backup,
      backupEngine: VOICES_ONLY ? null : geminiEngine(models.backup)
    });
    if (natural.ok) return natural;
  } else {
    console.log('GEMINI_API_KEY is missing, so the natural voice cannot run.');
  }

  if (process.env.ALLOW_ROBOT_VOICE === 'true') {
    return synthesizeSpeakerConsistent({ ...shared, backupName: 'edge-tts', backupEngine: robotEngine });
  }
  return { ok: false, speaker, engineUsed: 'none', clips: [], reason: `Natural voice unavailable for "${speaker}"; not using the robotic voice.` };
}

/** A long video in a few voice requests: neighbouring scenes share one, then the audio is cut at the pauses. */
async function synthesizeInBatches(speaker, lines, opts) {
  const batches = planVoiceBatches(lines);
  const texts = batches.map((b, i) => ({ key: `batch_${i}`, text: b.map((l) => l.text).join(BATCH_BREAK), style: NARRATOR_STYLE }));
  // A long video has one speaker, so it starts with the better model. The other is a second chance.
  const { primary: better, backup: other } = ttsModelsForSpeaker('avva');
  let reason = '';
  for (const models of [{ primary: better, backup: other }, { primary: other, backup: better }]) {
    const res = await synthesizeAllLinesForSpeaker(speaker, texts, { ...opts, models });
    if (!res.ok) return res;
    const clips = [];
    for (let i = 0; i < batches.length; i++) {
      const parts = await splitBatchClip(res.clips[i].audioPath, batches[i], { ...opts, cacheDir: DEFAULT_VOICE_CACHE_DIR, apiKey: process.env.GEMINI_API_KEY?.trim() });
      if (!parts) {
        reason = `Voice part ${i + 1} of ${batches.length} could not be matched to its scenes.`;
        console.log(`${res.engineUsed}: ${reason}`);
        break;
      }
      clips.push(...parts);
    }
    if (clips.length === lines.length) return { ...res, clips };
    if (VOICES_ONLY) break;
  }
  return { ok: false, speaker, engineUsed: 'none', clips: [], reason };
}

/** Helper to render the legacy HTML text slide for a single chapter (used as fallback & preview). */
async function renderLegacySlidePng({ ch, idx, total, episode, bgDataUri, photoCreditOnly, outPng, width, height }) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const videoHtml = fs.readFileSync(VIDEO_TEMPLATE, 'utf-8');
    await page.setContent(videoHtml, { waitUntil: 'networkidle' });
    await page.evaluate(
      ({ ch, proof, idx, total, badge, layout, bgUri, credit }) => {
        document.body.classList.add(`layout-${layout || 'taxpayer_receipt'}`);
        document.getElementById('series_badge').textContent = badge || '';
        document.getElementById('chapter_pill').textContent = `${idx + 1} / ${total}`;
        document.getElementById('chapter_title').textContent = ch.title || '';
        document.getElementById('stat_label').textContent = ch.stat_label || '';
        document.getElementById('stat_value').textContent = ch.stat_value || '';
        document.getElementById('stat_sub').textContent = ch.stat_sub || '';
        document.getElementById('photo_credit_only').textContent = credit || '';
        document.getElementById('progress_fill').style.width = `${Math.round(((idx + 1) / total) * 100)}%`;

        const list = document.getElementById('bullet_list');
        for (const b of ch.bullets || []) {
          const d = document.createElement('div');
          d.className = 'bullet-item';
          d.textContent = b;
          list.appendChild(d);
        }

        const chartBlock = document.getElementById('chart_block');
        const bars = Array.isArray(ch.chart_bars) ? ch.chart_bars : [];
        if (bars.length > 0) {
          const maxVal = Math.max(...bars.map((b) => Math.abs(Number(b.value))), 1);
          for (const bar of bars.slice(0, 4)) {
            const pct = Math.max(4, Math.min(100, (Math.abs(Number(bar.value)) / maxVal) * 100));
            const row = document.createElement('div');
            row.className = 'chart-row';
            const meta = document.createElement('div');
            meta.className = 'chart-meta';
            const l = document.createElement('span');
            l.textContent = bar.label;
            const v = document.createElement('span');
            v.className = 'chart-val';
            v.textContent = String(bar.display ?? bar.value);
            meta.append(l, v);
            const track = document.createElement('div');
            track.className = 'chart-track';
            const fill = document.createElement('div');
            fill.className = 'chart-fill';
            fill.style.width = `${pct.toFixed(1)}%`;
            track.appendChild(fill);
            row.append(meta, track);
            chartBlock.appendChild(row);
          }
          chartBlock.style.display = 'flex';
        }

        const proofCard = document.getElementById('proof_card');
        if (proofCard && proof && proof.proof_title) {
          const typeLabels = {
            order_excerpt: 'అధికారిక ఉత్తర్వు భాగం',
            official_page: 'అధికారిక వెబ్ పేజీ',
            form: 'దరఖాస్తు ఫారం నమూనా',
            chart: 'అధికారిక డేటా'
          };
          document.getElementById('proof_type_badge').textContent = typeLabels[proof.proof_type] || 'ఆధార పత్రం';
          document.getElementById('proof_redacted_badge').textContent = proof.redacted ? 'PII REDACTED' : '';
          document.getElementById('proof_title').textContent = proof.proof_title || '';
          const excerptEl = document.getElementById('proof_excerpt');
          excerptEl.textContent = proof.proof_excerpt || '';
          const rowsEl = document.getElementById('proof_rows');
          rowsEl.textContent = '';
          for (const r of (proof.rows || []).slice(0, 4)) {
            const row = document.createElement('div');
            row.className = 'proof-row';
            const rl = document.createElement('span');
            rl.className = 'proof-row-label';
            rl.textContent = r.label || '';
            const rv = document.createElement('span');
            rv.className = 'proof-row-value';
            rv.textContent = r.value || '';
            row.append(rl, rv);
            rowsEl.appendChild(row);
          }
          document.getElementById('proof_meta').textContent = proof.proof_source_label || '';
          proofCard.style.display = 'flex';
        }

        const bg = document.getElementById('bg-layer');
        if (bgUri) bg.style.backgroundImage = `url("${bgUri}")`;
        else bg.classList.add('illustrated-bg');
        return document.fonts.ready;
      },
      {
        ch,
        proof: ch.proof_screen ? sanitizeProofScreen(ch.proof_screen) : null,
        idx,
        total,
        badge: episode.series_badge,
        layout: episode.format || episode.layout_variant,
        bgUri: bgDataUri,
        credit: photoCreditOnly
      }
    );
    await page.screenshot({ path: outPng, type: 'png' });
    return true;
  } finally {
    await browser.close();
  }
}

const episode = JSON.parse(fs.readFileSync(EPISODE_PATH, 'utf-8'));
const resolvedSize = SIZE_FLAG || (String(episode.type || '').toLowerCase() === 'short' ? '1080x1920' : '1920x1080');
const [width, height] = resolvedSize.split('x').map(Number);
if (!width || !height) {
  throw new Error(`Invalid --size "${resolvedSize}". Expected WxH (e.g. 1920x1080 or 1080x1920).`);
}

// How the narrator delivers every line: power from stress and pauses, never from speed.
const NARRATOR_STYLE = resolveSpeakerVoice('narrator').style;
const PACE = voicePace(height > width ? 'short' : 'long');

const bgDataUri =
  episode.bg_path && fs.existsSync(episode.bg_path)
    ? `data:image/jpeg;base64,${fs.readFileSync(episode.bg_path).toString('base64')}`
    : '';
const photoCreditOnly = bgDataUri && episode.bg_credit ? `ఫోటో: ${episode.bg_credit}` : '';

// Queued scripts use the channel cover design: 1080x1920 for Shorts, 1280x720 for long videos.
// Older episodes without `cover` keep the original 1280x720 template.
if (episode.cover) {
  const [tw, th] = height > width ? [1080, 1920] : [1280, 720];
  await renderCoverPngs(episode.cover, [{ width: tw, height: th, outPath: OUT_THUMB }]);
  console.log(`Generated ${tw}x${th} cover: ${OUT_THUMB}`);
} else {
const thumbBrowser = await chromium.launch({ headless: true });
try {
  const thumbPage = await thumbBrowser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await thumbPage.setContent(fs.readFileSync(THUMB_TEMPLATE, 'utf-8'), { waitUntil: 'networkidle' });
  await thumbPage.evaluate(
    ({ thumb, dist, bgUri }) => {
      document.getElementById('town_pill').textContent = dist || 'ఆంధ్రప్రదేశ్';
      document.getElementById('headline').textContent = thumb.title || '';
      document.getElementById('impact_banner').textContent = thumb.pill || '';
      const rawNum = String(thumb.big_num || '');
      const parts = rawNum.includes(' vs ') ? rawNum.split(/\s+vs\s+/i) : [rawNum, thumb.contrast_num || ''];
      if (parts[0]) {
        const row = document.getElementById('contrast_row');
        row.classList.add('active');
        document.getElementById('big_num').textContent = parts[0].trim();
        document.getElementById('left_tag').textContent = thumb.left_tag || '';
        if (parts[1]) {
          document.getElementById('small_num').textContent = parts[1].trim();
          document.getElementById('right_tag').textContent = thumb.right_tag || '';
        } else {
          document.getElementById('vs_label').style.display = 'none';
          document.querySelector('.panel-right').style.display = 'none';
        }
      }
      const bg = document.getElementById('bg-layer');
      if (bgUri && thumb.allow_portrait !== false) bg.style.backgroundImage = `url("${bgUri}")`;
      else bg.classList.add('illustrated-bg');
      return document.fonts.ready;
    },
    { thumb: episode.thumbnail || {}, dist: episode.district_te || '', bgUri: bgDataUri }
  );
  await thumbPage.screenshot({ path: OUT_THUMB, type: 'png' });
  console.log(`Generated YouTube thumbnail: ${OUT_THUMB}`);
} finally {
  await thumbBrowser.close();
}
}

const ffmpegBin = findFfmpeg();
if (!ffmpegBin || !supportsMp4(ffmpegBin)) {
  const estChapters = (episode.chapters || []).map((ch, idx) => ({
    timestamp: formatTimestamp(idx * 35),
    title: ch.chapter_title
  }));
  fs.writeFileSync(CHAPTERS_OUT_PATH, `${JSON.stringify(estChapters, null, 2)}\n`);
  console.log(`FFmpeg with libx264 not found; skipping MP4 encode for ${OUT_VIDEO}.`);
  process.exit(0);
}
const ffprobeBin = ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1');

// 1. Prepare per-chapter audio (sentence-by-sentence with ffprobe measurement!) & scene durations
const chapters = episode.chapters || [];
const assignments = assignScenesForEpisode(episode);
const creatorVoicePath = !SILENT_MODE
  ? (episode.voice_override_path && fs.existsSync(episode.voice_override_path)
      ? episode.voice_override_path
      : findCreatorVoicePath(episode.episode_id))
  : null;

const sceneSpecs = [];
const chapterTimestamps = [];
const chapterAudioFiles = [];
let cursorSec = 0;

if (creatorVoicePath) {
  const totalVoiceDur = probeDurationSeconds(ffmpegBin, creatorVoicePath);
  const weights = chapters.map((ch) => Math.max(20, String(ch.narration || '').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let durations = weights.map((w) => Math.max(3.0, (w / totalWeight) * totalVoiceDur));
  const durSum = durations.reduce((a, b) => a + b, 0);
  if (durSum > 0) durations = durations.map((d) => (d / durSum) * totalVoiceDur);
  console.log(`Using creator voice recording: ${creatorVoicePath} (${totalVoiceDur.toFixed(1)}s synced across ${chapters.length} scenes)`);

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const segSec = durations[i];
    const sentenceTimings = estimateSentenceTimings(ch.narration, segSec, DEFAULT_SENTENCE_PAUSE_SEC);
    chapterTimestamps.push({ timestamp: formatTimestamp(cursorSec), title: ch.chapter_title, scene: assignments[i].scene });
    cursorSec += segSec;
    sceneSpecs.push({
      index: i,
      chapter: ch,
      scene: assignments[i].scene,
      data: assignments[i].data,
      transition: assignments[i].transition,
      durationSec: segSec,
      cues: { sentences: sentenceTimings },
      forceFail: Boolean(ch.force_animation_fail)
    });
  }
  episode.voice_source = 'creator_recording';
} else {
  // Collect all turns grouped by speaker so EACH speaker uses ONE engine for the entire video
  const ttsOutDir = path.join(OUTPUT_DIR, 'tts');
  const chapterUnits = chapters.map((ch) => groupSentencesForSpeech(splitTeluguSentences(ch.narration || '')));
  const clipByKey = new Map();
  let voiceMeta = [];

  if (!SILENT_MODE) {
    const bySpeaker = { narrator: [], avva: [] };
    for (let i = 0; i < chapters.length; i++) {
      const spk = String(chapters[i].speaker || 'narrator').toLowerCase() === 'avva' ? 'avva' : 'narrator';
      chapterUnits[i].forEach((text, sIdx) => {
        bySpeaker[spk].push({
          key: `ch_${i}_s_${sIdx}`,
          text,
          spoken: pauseBeforePunch(text),
          style: spk === 'avva' ? styleForExpression(chapters[i].expression) : NARRATOR_STYLE
        });
      });
    }

    if (bySpeaker.avva.length > 0) {
      const avvaRes = await synthesizeAllLinesForSpeaker('avva', bySpeaker.avva, { outDir: ttsOutDir, ffmpegBin, ffprobeBin });
      if (avvaRes.ok) {
        avvaRes.clips.forEach((c) => clipByKey.set(c.key, c));
        voiceMeta.push(`avva:${avvaRes.engineUsed}`);
      } else if (!VOICES_ONLY) {
        console.log('Avva voice unavailable — falling back to narrator voice with on-screen speech bubble.');
        bySpeaker.narrator.push(...bySpeaker.avva);
      }
    }

    if (bySpeaker.narrator.length > 0) {
      // More scenes than the free daily voice limit allows one request each for.
      const speak = width > height && bySpeaker.narrator.length > 8 ? synthesizeInBatches : synthesizeAllLinesForSpeaker;
      const narrRes = await speak('narrator', bySpeaker.narrator, { outDir: ttsOutDir, ffmpegBin, ffprobeBin });
      if (narrRes.ok) {
        narrRes.clips.forEach((c) => clipByKey.set(c.key, c));
        voiceMeta.push(`narrator:${narrRes.engineUsed}`);
      } else {
        console.log(`Narrator TTS failed: ${narrRes.reason || 'all engines failed'}`);
      }
    }
    console.log(`Voices used: ${voiceMeta.join(', ') || 'none'}`);
  }

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    let audioFile = null;
    let sentenceTimings = [];
    let segSec = 0;

    if (!SILENT_MODE && chapterUnits[i].length > 0) {
      const chClips = chapterUnits[i].map((text, sIdx) => {
        const hit = clipByKey.get(`ch_${i}_s_${sIdx}`);
        return hit ? { text, audioPath: hit.audioPath } : null;
      }).filter(Boolean);

      if (chClips.length === chapterUnits[i].length) {
        const joined = joinMeasuredClips(chClips.map((c) => ({ ...c, audioPath: speedUpClip(c.audioPath, PACE.speed, { outDir: ttsOutDir, ffmpegBin }) })), {
          outPath: path.join(ttsOutDir, `ch_${i + 1}_joined.wav`),
          pauseSec: DEFAULT_SENTENCE_PAUSE_SEC / PACE.speed,
          ffmpegBin,
          ffprobeBin
        });
        if (joined.audioPath && joined.totalDurationSec > 0) {
          audioFile = joined.audioPath;
          sentenceTimings = expandUnitTimings(joined.sentenceTimings, (u) => measureSentences(u.audioPath, splitTeluguSentences(u.text), u.durationSec, { ffmpegBin }));
          segSec = Math.max(PACE.speed > 1 ? 2.2 : 3.0, joined.totalDurationSec + PACE.scene_gap);
        }
      }
    }

    if (!audioFile) {
      segSec = Number(ch.duration_sec) > 0
        ? Number(ch.duration_sec)
        : Math.max(4.5, Math.min(10, (String(ch.narration || '').length || 60) / 22));
      sentenceTimings = estimateSentenceTimings(ch.narration || '', segSec, DEFAULT_SENTENCE_PAUSE_SEC);
    }

    chapterAudioFiles.push({ path: audioFile, durationSec: segSec });
    chapterTimestamps.push({ timestamp: formatTimestamp(cursorSec), title: ch.chapter_title, scene: assignments[i].scene });
    cursorSec += segSec;
    sceneSpecs.push({
      index: i,
      chapter: ch,
      scene: assignments[i].scene,
      data: assignments[i].data,
      transition: assignments[i].transition,
      durationSec: segSec,
      cues: { sentences: sentenceTimings },
      forceFail: Boolean(ch.force_animation_fail)
    });
  }
  episode.voice_source = SILENT_MODE ? 'silent' : (chapterAudioFiles.some((a) => a.path) ? `tts_consistent(${voiceMeta.join(',')})` : 'silent');
  // Requirement F28: Never publish a partly silent video!
  if (!SILENT_MODE) {
    const audioGate = assertAllScenesHaveAudio(chapterAudioFiles, { silentMode: false });
    if (!audioGate.ok) {
      if (VOICES_ONLY) {
        console.log(`Voices not complete yet: ${audioGate.reason}`);
        process.exit(3);
      }
      throw new Error(audioGate.reason);
    }
  }
}

if (VOICES_ONLY) {
  console.log('Voices are ready.');
  process.exit(0);
}

// 1b. Shorts: who speaks in each scene (Avva's mouth moves only on her lines), a cold open
// built from the cover, and the cover again for a "loop" ending.
prepareShortScenes(sceneSpecs, episode, { vertical: height > width });
// 1c. A new picture every 2 to 3 seconds, with the punch words as they are spoken.
addShots(sceneSpecs, { vertical: height > width });
console.log(`Pictures: ${sceneSpecs.reduce((n, s) => n + Math.max(1, s.cues.shots.length), 0)} shots, longest ${longestShot(sceneSpecs).toFixed(1)}s, voice speed ${PACE.speed}.`);

// 2. Render each scene to a 30fps MP4 (animated by DEFAULT; legacy HTML slide fallback per scene + Telegram alert!)
const renderFallbackSlide = async (spec, segOutPath) => {
  const pngPath = path.join(OUTPUT_DIR, `chapter_${spec.index + 1}.png`);
  await renderLegacySlidePng({
    ch: spec.chapter,
    idx: spec.index,
    total: chapters.length,
    episode,
    bgDataUri,
    photoCreditOnly,
    outPng: pngPath,
    width,
    height
  });
  execFileSync(
    ffmpegBin,
    [
      '-y', '-loglevel', 'error',
      '-loop', '1', '-i', pngPath,
      '-t', spec.durationSec.toFixed(2),
      '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
      '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-r', String(FPS), '-pix_fmt', 'yuv420p', '-an',
      segOutPath
    ],
    { stdio: 'inherit' }
  );
  return true;
};

let renderResults = [];
if (USE_ANIMATED) {
  console.log(`Rendering ${sceneSpecs.length} animated scene(s) at ${width}x${height} @ ${FPS}fps (workers=${WORKERS})...`);
  const renderStart = Date.now();
  renderResults = await renderScenesWithFallback({
    sceneSpecs,
    width,
    height,
    fps: FPS,
    outDir: OUTPUT_DIR,
    ffmpegBin,
    ffprobeBin,
    workers: WORKERS,
    renderFallbackSlide,
    alertFn: sendOpsAlert
  });
  console.log(`All ${sceneSpecs.length} scene MP4s rendered in ${((Date.now() - renderStart) / 1000).toFixed(2)}s.`);
} else {
  console.log(`Animated scenes disabled (--no-animate); rendering legacy HTML slides at ${width}x${height}...`);
  for (const spec of sceneSpecs) {
    const segPath = path.join(OUTPUT_DIR, `scene_${spec.index + 1}.mp4`);
    await renderFallbackSlide(spec, segPath);
    renderResults.push({ ok: true, index: spec.index, scene: spec.scene, videoPath: segPath, durationSec: spec.durationSec, usedFallback: true, overflows: [] });
  }
}

// Extract a representative PNG still per scene for post-render QA (chapter_<i>.png)
const overflows = [];
for (let i = 0; i < renderResults.length; i++) {
  const r = renderResults[i];
  if (Array.isArray(r.overflows) && r.overflows.length > 0) {
    for (const ov of r.overflows) overflows.push({ slide: i + 1, scene: r.scene, selector: ov.kind || 'canvas_text', ...ov });
  }
  const pngOut = path.join(OUTPUT_DIR, `chapter_${i + 1}.png`);
  if (!fs.existsSync(pngOut) && r.videoPath && fs.existsSync(r.videoPath)) {
    const snapTime = Math.min(r.durationSec * 0.6, Math.max(0.2, r.durationSec - 0.3));
    spawnSync(
      ffmpegBin,
      ['-y', '-loglevel', 'error', '-ss', snapTime.toFixed(2), '-i', r.videoPath, '-frames:v', '1', pngOut],
      { stdio: 'ignore' }
    );
  }
}

if (FIT_REPORT_PATH) {
  fs.mkdirSync(path.dirname(path.resolve(FIT_REPORT_PATH)), { recursive: true });
  fs.writeFileSync(
    path.resolve(FIT_REPORT_PATH),
    `${JSON.stringify({ ok: overflows.length === 0, overflows, scenes: renderResults.map((r) => ({ index: r.index + 1, scene: r.scene, usedFallback: r.usedFallback, durationSec: r.durationSec })) }, null, 2)}\n`
  );
}

// 3. Join all per-scene MP4 clips cleanly
const silentVideo = path.join(OUTPUT_DIR, 'silent_joined.mp4');
concatSceneClips(renderResults.map((r) => r.videoPath), silentVideo, ffmpegBin);
const silentVideoDur = probeDurationSeconds(ffmpegBin, silentVideo);

// 4. Attach FULL voice audio track (padded silence if chapter audio shorter than scene; NEVER truncated!)
const voiceJoinedOut = path.join(OUTPUT_DIR, 'voice_full.wav');
let hasVoiceAudio = false;

if (creatorVoicePath) {
  fs.copyFileSync(creatorVoicePath, voiceJoinedOut);
  hasVoiceAudio = true;
} else if (chapterAudioFiles.some((a) => a.path)) {
  const args = ['-y', '-loglevel', 'error'];
  const filters = [];
  for (let i = 0; i < chapterAudioFiles.length; i++) {
    const entry = chapterAudioFiles[i];
    if (entry.path) {
      args.push('-i', entry.path);
      filters.push(`[${i}:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=stereo,apad=whole_dur=${entry.durationSec.toFixed(3)}[a${i}]`);
    } else {
      args.push('-f', 'lavfi', '-t', entry.durationSec.toFixed(3), '-i', 'anullsrc=r=44100:cl=stereo');
      filters.push(`[${i}:a]aformat=sample_fmts=s16:channel_layouts=stereo[a${i}]`);
    }
  }
  const refs = chapterAudioFiles.map((_, i) => `[a${i}]`).join('');
  filters.push(`${refs}concat=n=${chapterAudioFiles.length}:v=0:a=1[aout]`);
  args.push('-filter_complex', filters.join(';'), '-map', '[aout]', '-c:a', 'pcm_s16le', voiceJoinedOut);
  execFileSync(ffmpegBin, args, { stdio: 'inherit' });
  hasVoiceAudio = true;
}

const bgmTrack = selectBgmTrack(episode);
const bgmPath = (!SILENT_MODE && hasVoiceAudio) ? resolveBgmPath(bgmTrack) : null;

if (hasVoiceAudio) {
  const audioDur = probeDurationSeconds(ffmpegBin, voiceJoinedOut);
  const targetDur = Math.max(silentVideoDur, audioDur);
  const fadeStart = Math.max(0, targetDur - 2.5).toFixed(2);

  // Sound effects on cuts, punchlines and money (made by FFmpeg, nothing to license).
  const sfxPath = SILENT_MODE || episode.sfx === false
    ? null
    : buildSfxTrack(
      planSfxEvents(sceneSpecs.map((sp) => ({
        scene: sp.scene === 'cold_open' ? sp.data?.next_scene : sp.scene,
        durationSec: sp.durationSec,
        money: /₹|రూపాయ|కోట్లు|లక్ష/u.test(`${sp.data?.prefix || ''} ${sp.data?.unit || ''} ${sp.data?.display || ''}`),
        punches: (sp.cues.shots || []).filter((x) => x.kind === 'punch').map((x) => x.at)
      })), { vertical: height > width }),
      { durationSec: targetDur, outPath: path.join(OUTPUT_DIR, 'sfx_track.wav'), ffmpegBin }
    );

  const bgmVol = typeof bgmTrack.volume === 'number' ? bgmTrack.volume : 0.15;
  const inputs = ['-y', '-loglevel', 'error', '-i', silentVideo, '-i', voiceJoinedOut];
  const chains = [`[1:a]${loudnessFilter(voiceJoinedOut, { ffmpegBin })},apad=whole_dur=${targetDur.toFixed(3)},asplit=2[vo][key]`];
  const mixRefs = ['[vo]'];
  let next = 2;
  if (bgmPath) {
    inputs.push('-stream_loop', '-1', '-i', bgmPath);
    // Music dips under the voice and comes back up in the gaps.
    chains.push(`[${next}:a]volume=${(bgmVol * 1.5).toFixed(3)},atrim=0:${targetDur.toFixed(3)},afade=t=out:st=${fadeStart}:d=2.5,aformat=channel_layouts=stereo[bgmraw]`);
    chains.push('[key]aformat=channel_layouts=stereo[keyst]');
    chains.push('[bgmraw][keyst]sidechaincompress=threshold=0.03:ratio=6:attack=15:release=350[bgm]');
    mixRefs.push('[bgm]');
    next += 1;
  } else {
    chains.push('[key]anullsink');
  }
  if (sfxPath) {
    inputs.push('-i', sfxPath);
    chains.push(`[${next}:a]aformat=channel_layouts=stereo[sfx]`);
    mixRefs.push('[sfx]');
    next += 1;
  }
  chains.push(mixRefs.length > 1
    ? `${mixRefs.join('')}amix=inputs=${mixRefs.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.84:level=false[aout]`
    : '[vo]anull[aout]');
  execFileSync(
    ffmpegBin,
    [
      ...inputs,
      '-filter_complex', chains.join(';'),
      '-map', '0:v', '-map', '[aout]',
      '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2',
      '-movflags', '+faststart',
      OUT_VIDEO
    ],
    { stdio: 'inherit' }
  );
  if (bgmPath) console.log(`Mixed BGM (${bgmTrack.title}, ${bgmTrack.license}), ducked under the voice${sfxPath ? ', with sound effects' : ''} (full audio kept).`);
} else {
  // Silent sample / no TTS: keep clean silent MP4 (no truncated/broken audio track)
  fs.copyFileSync(silentVideo, OUT_VIDEO);
}

const finalDur = probeDurationSeconds(ffmpegBin, OUT_VIDEO);
console.log(
  `Generated animated video: ${OUT_VIDEO} (${width}x${height}, ${finalDur.toFixed(1)}s, ${chapters.length} scenes, voice_source=${episode.voice_source}, fallbacks=${renderResults.filter((r) => r.usedFallback).length})`
);
fs.writeFileSync(CHAPTERS_OUT_PATH, `${JSON.stringify(chapterTimestamps, null, 2)}\n`);
fs.writeFileSync(path.join(OUTPUT_DIR, 'captions.srt'), buildSrt(sceneSpecs.map((s) => ({ durationSec: s.durationSec, sentences: s.cues.sentences }))));
