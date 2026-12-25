import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { selectBgmTrack, resolveBgmPath } from './lib/bgm.mjs';
import { findCreatorVoicePath, sanitizeProofScreen } from './lib/creator_authenticity.mjs';

function getFlag(name, fallback = '') {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return fallback;
}

const EPISODE_PATH = path.resolve(getFlag('episode', process.env.LONG_EPISODE_PATH || 'data/long_episode.json'));
const OUTPUT_DIR = path.resolve(getFlag('out-dir', process.env.LONG_OUT_DIR || 'output/long'));
const CHAPTERS_OUT_PATH = path.resolve(getFlag('chapters-out', process.env.LONG_CHAPTERS_OUT_PATH || 'data/long_chapters.json'));
const FIT_REPORT_PATH = getFlag('fit-report', process.env.LONG_FIT_REPORT_PATH || '');
const VIDEO_TEMPLATE = path.resolve('templates/long_video.html');
const THUMB_TEMPLATE = path.resolve('templates/long_thumbnail.html');
const OUT_VIDEO = path.resolve(getFlag('out-video', process.env.LONG_OUT_VIDEO || 'output/long_video.mp4'));
const OUT_THUMB = path.resolve(getFlag('out-thumb', process.env.LONG_OUT_THUMB || 'output/thumbnail.png'));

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

function pcmToWav(pcmBuffer, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function getWavDurationSeconds(wavBuffer, fallbackSampleRate = 24000) {
  if (!wavBuffer || wavBuffer.length < 44) return 0;
  if (wavBuffer.toString('ascii', 0, 4) === 'RIFF' && wavBuffer.toString('ascii', 8, 12) === 'WAVE') {
    const byteRate = wavBuffer.readUInt32LE(28);
    if (byteRate > 0) {
      let offset = 12;
      while (offset + 8 <= wavBuffer.length) {
        const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
        const chunkSize = wavBuffer.readUInt32LE(offset + 4);
        if (chunkId === 'data') return chunkSize / byteRate;
        offset += 8 + chunkSize + (chunkSize % 2);
      }
      return (wavBuffer.length - 44) / byteRate;
    }
  }
  return wavBuffer.length / (fallbackSampleRate * 2);
}

function probeDurationSeconds(ffmpegBin, mediaPath) {
  const ffprobeBin = ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1');
  const res = spawnSync(ffprobeBin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mediaPath], { encoding: 'utf-8' });
  const val = Number((res.stdout || '').trim().split('\n')[0]);
  return Number.isFinite(val) && val > 0 ? val : 25;
}

function formatTimestamp(sec) {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Split a long Telugu chapter into ~360-char sentence chunks so TTS never loops or garbles. */
function chunkTeluguScript(text = '', maxChars = 380) {
  const sentences = String(text || '')
    .split(/(?<=[.?!])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if (!buf) {
      buf = s;
    } else if (`${buf} ${s}`.length <= maxChars) {
      buf = `${buf} ${s}`;
    } else {
      chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length > 0 ? chunks : [String(text || '').trim()];
}

/** Synthesize a single short pure-Telugu chunk (NO English prompt instructions so TTS never reads English aloud!). */
async function synthesizePureTeluguChunk(chunkText, apiKey, voiceName, models) {
  const maxExpectedSeconds = Math.max(12, Math.ceil(chunkText.length / 9.5) + 5);
  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: chunkText }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
              }
            })
          }
        );
        if (!res.ok) break;
        const data = await res.json();
        const audioPart = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (!audioPart) continue;
        const raw = Buffer.from(audioPart.inlineData.data, 'base64');
        const mime = audioPart.inlineData.mimeType || '';
        const wav = mime.includes('wav') ? raw : pcmToWav(raw, 24000);
        const dur = getWavDurationSeconds(wav, 24000);
        if (dur > maxExpectedSeconds) {
          console.log(`TTS chunk (${model}) too long (${dur.toFixed(1)}s > ${maxExpectedSeconds}s); retrying.`);
          continue;
        }
        return wav;
      } catch {
        // try next
      }
    }
  }
  return null;
}

/** Extract raw PCM bytes from a WAV buffer. */
function stripWavHeader(buf) {
  if (!buf || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return buf;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'data') return buf.subarray(offset + 8, offset + 8 + chunkSize);
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return buf.subarray(44);
}

/** Generate per-chapter Telugu voiceover using the locked Charon voice (pure Telugu text only -> zero English leaks!). */
async function generateChapterAudio(scriptText, outWav, outMp3) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const voiceName = process.env.GEMINI_TTS_VOICE || 'Charon';
  const models = ['gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];

  if (apiKey) {
    const chunks = chunkTeluguScript(scriptText, 380);
    const pcmParts = [];
    let allOk = true;
    for (let i = 0; i < chunks.length; i++) {
      const wav = await synthesizePureTeluguChunk(chunks[i], apiKey, voiceName, models);
      if (!wav) {
        allOk = false;
        break;
      }
      pcmParts.push(stripWavHeader(wav));
      if (i < chunks.length - 1) {
        // Tiny 0.25s natural breath pause between chunks
        pcmParts.push(Buffer.alloc(24000 * 2 * 0.25));
      }
    }
    if (allOk && pcmParts.length > 0) {
      fs.writeFileSync(outWav, pcmToWav(Buffer.concat(pcmParts), 24000));
      return outWav;
    }
  }

  const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
  if (probe.status !== 0) return null;
  const voice = process.env.REEL_VOICE || 'te-IN-MohanNeural';
  const r = spawnSync('edge-tts', ['--voice', voice, '--text', scriptText, '--write-media', outMp3], { stdio: 'inherit' });
  return r.status === 0 && fs.existsSync(outMp3) ? outMp3 : null;
}

const episode = JSON.parse(fs.readFileSync(EPISODE_PATH, 'utf-8'));
const bgDataUri =
  episode.bg_path && fs.existsSync(episode.bg_path)
    ? `data:image/jpeg;base64,${fs.readFileSync(episode.bg_path).toString('base64')}`
    : '';
const photoCreditOnly = bgDataUri && episode.bg_credit ? `ఫోటో: ${episode.bg_credit}` : '';

const browser = await chromium.launch({ headless: true });
const slidePaths = [];
try {
  // 1. Render 1920x1080 chapter slides
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const videoHtml = fs.readFileSync(VIDEO_TEMPLATE, 'utf-8');
  const total = episode.chapters.length;

  for (let i = 0; i < total; i++) {
    const ch = episode.chapters[i];
    await page.setContent(videoHtml, { waitUntil: 'networkidle' });
    await page.evaluate(
      ({ ch, proof, idx, total, badge, layout, bgUri, credit }) => {
        document.body.classList.add(`layout-${layout || 'taxpayer_receipt'}`);
        document.getElementById('series_badge').textContent = badge;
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
          excerptEl.textContent = '';
          const excerptText = String(proof.proof_excerpt || '');
          const highlightText = String(proof.proof_highlight || '');
          if (excerptText && highlightText && excerptText.includes(highlightText)) {
            const idxH = excerptText.indexOf(highlightText);
            excerptEl.append(document.createTextNode(excerptText.slice(0, idxH)));
            const mark = document.createElement('mark');
            mark.textContent = highlightText;
            excerptEl.append(mark);
            excerptEl.append(document.createTextNode(excerptText.slice(idxH + highlightText.length)));
          } else if (excerptText) {
            excerptEl.textContent = excerptText;
          } else {
            excerptEl.style.display = 'none';
          }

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

          const metaParts = [proof.proof_source_label || ''].filter(Boolean);
          document.getElementById('proof_meta').textContent = metaParts.join(' • ');
          proofCard.style.display = 'flex';
        }

        const bg = document.getElementById('bg-layer');
        if (bgUri) {
          bg.style.backgroundImage = `url("${bgUri}")`;
        } else {
          bg.classList.add('illustrated-bg');
        }
        return document.fonts.ready;
      },
      {
        ch,
        proof: ch.proof_screen ? sanitizeProofScreen(ch.proof_screen) : null,
        idx: i,
        total,
        badge: episode.series_badge,
        layout: episode.format || episode.layout_variant,
        bgUri: bgDataUri,
        credit: photoCreditOnly
      }
    );
    const slideOverflows = await page.evaluate((slideNum) => {
      const issues = [];
      const maxW = 1920;
      const maxH = 1080;
      const selectors = ['#series_badge', '#chapter_title', '#bullet_list', '#stat_card', '#chart_block', '#proof_card', '.footer'];
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > maxW + 2 || rect.bottom > maxH + 2 || rect.left < -2 || rect.top < -2) {
          issues.push({ slide: slideNum, selector: sel, right: Math.round(rect.right), bottom: Math.round(rect.bottom) });
        }
      }
      return issues;
    }, i + 1);
    if (!globalThis.__ppFitOverflows) globalThis.__ppFitOverflows = [];
    globalThis.__ppFitOverflows.push(...slideOverflows);

    const sp = path.join(OUTPUT_DIR, `chapter_${i + 1}.png`);
    await page.screenshot({ path: sp, type: 'png' });
    slidePaths.push(sp);
  }
  if (FIT_REPORT_PATH) {
    fs.mkdirSync(path.dirname(path.resolve(FIT_REPORT_PATH)), { recursive: true });
    fs.writeFileSync(path.resolve(FIT_REPORT_PATH), `${JSON.stringify({ ok: (globalThis.__ppFitOverflows || []).length === 0, overflows: globalThis.__ppFitOverflows || [] }, null, 2)}\n`);
  }

  // 2. Render 1280x720 high-CTR YouTube thumbnail
  const thumbPage = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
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
        document.getElementById('left_tag').textContent = thumb.left_tag || 'MP / నెల';
        if (parts[1]) {
          document.getElementById('small_num').textContent = parts[1].trim();
          document.getElementById('right_tag').textContent = thumb.right_tag || 'సర్పంచ్ / నెల';
        } else {
          document.getElementById('vs_label').style.display = 'none';
          document.querySelector('.panel-right').style.display = 'none';
        }
      }
      const bg = document.getElementById('bg-layer');
      if (bgUri && thumb.allow_portrait !== false) {
        bg.style.backgroundImage = `url("${bgUri}")`;
      } else {
        bg.classList.add('illustrated-bg');
      }
      return document.fonts.ready;
    },
    { thumb: episode.thumbnail || {}, dist: episode.district_te || '', bgUri: bgDataUri }
  );
  await thumbPage.screenshot({ path: OUT_THUMB, type: 'png' });
  console.log(`Generated YouTube thumbnail: ${OUT_THUMB}`);
} finally {
  await browser.close();
}

const ffmpegBin = findFfmpeg();
if (!ffmpegBin || !supportsMp4(ffmpegBin)) {
  const estChapters = episode.chapters.map((ch, idx) => ({
    timestamp: formatTimestamp(idx * 35),
    title: ch.chapter_title
  }));
  fs.writeFileSync(CHAPTERS_OUT_PATH, `${JSON.stringify(estChapters, null, 2)}\n`);
  console.log(`Rendered ${slidePaths.length} 1920x1080 chapter slides + thumbnail in ${OUTPUT_DIR}. Install full FFmpeg to encode ${OUT_VIDEO}.`);
  process.exit(0);
}

// 3. Encode each chapter clip: prefer creator's own MP3 recording if present, else locked TTS unchanged
const creatorVoicePath =
  episode.voice_override_path && fs.existsSync(episode.voice_override_path)
    ? episode.voice_override_path
    : findCreatorVoicePath(episode.episode_id);
const segmentPaths = [];
const chapterTimestamps = [];
let cursorSec = 0;

if (creatorVoicePath) {
  const totalVoiceDur = probeDurationSeconds(ffmpegBin, creatorVoicePath);
  const weights = episode.chapters.map((ch) => Math.max(20, String(ch.narration || '').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const minSlideSec = 3.0;
  let durations = weights.map((w) => Math.max(minSlideSec, (w / totalWeight) * totalVoiceDur));
  const durSum = durations.reduce((a, b) => a + b, 0);
  if (durSum > 0) {
    durations = durations.map((d) => (d / durSum) * totalVoiceDur);
  }
  console.log(`Using creator voice recording: ${creatorVoicePath} (${totalVoiceDur.toFixed(1)}s synced across ${episode.chapters.length} slides)`);

  for (let i = 0; i < episode.chapters.length; i++) {
    const ch = episode.chapters[i];
    const sp = slidePaths[i];
    const segSec = durations[i];
    const segPath = path.join(OUTPUT_DIR, `seg_${i + 1}.mp4`);

    chapterTimestamps.push({ timestamp: formatTimestamp(cursorSec), title: ch.chapter_title });
    cursorSec += segSec;

    execFileSync(
      ffmpegBin,
      ['-y', '-loop', '1', '-i', sp, '-t', segSec.toFixed(2), '-vf', 'scale=1920:1080,format=yuv420p', '-c:v', 'libx264', '-r', '30', '-pix_fmt', 'yuv420p', '-an', segPath],
      { stdio: 'inherit' }
    );
    segmentPaths.push(segPath);
  }

  const listPath = path.join(OUTPUT_DIR, 'concat.txt');
  const silentVideo = path.join(OUTPUT_DIR, 'silent_video.mp4');
  fs.writeFileSync(listPath, segmentPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  execFileSync(ffmpegBin, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', silentVideo], { stdio: 'inherit' });
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-i', silentVideo,
      '-i', creatorVoicePath,
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2',
      '-shortest',
      '-movflags', '+faststart',
      OUT_VIDEO
    ],
    { stdio: 'inherit' }
  );
  episode.voice_source = 'creator_recording';
} else {
  for (let i = 0; i < episode.chapters.length; i++) {
    const ch = episode.chapters[i];
    const sp = slidePaths[i];
    const outWav = path.join(OUTPUT_DIR, `ch_${i + 1}.wav`);
    const outMp3 = path.join(OUTPUT_DIR, `ch_${i + 1}.mp3`);
    const audioFile = await generateChapterAudio(ch.narration, outWav, outMp3);
    const segSec = audioFile ? probeDurationSeconds(ffmpegBin, audioFile) + 1.0 : 8;
    const segPath = path.join(OUTPUT_DIR, `seg_${i + 1}.mp4`);

    chapterTimestamps.push({ timestamp: formatTimestamp(cursorSec), title: ch.chapter_title });
    cursorSec += segSec;

    const args = ['-y', '-loop', '1', '-i', sp];
    if (audioFile) {
      args.push('-i', audioFile, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2');
    } else {
      args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-c:a', 'aac', '-b:a', '128k');
    }
    args.push('-t', segSec.toFixed(2), '-vf', 'scale=1920:1080,format=yuv420p', '-c:v', 'libx264', '-r', '30', '-pix_fmt', 'yuv420p', segPath);
    execFileSync(ffmpegBin, args, { stdio: 'inherit' });
    segmentPaths.push(segPath);
  }

  const listPath = path.join(OUTPUT_DIR, 'concat.txt');
  fs.writeFileSync(listPath, segmentPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  execFileSync(ffmpegBin, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', OUT_VIDEO], { stdio: 'inherit' });
  episode.voice_source = 'tts';
}

const finalDur = probeDurationSeconds(ffmpegBin, OUT_VIDEO);
const bgmTrack = selectBgmTrack(episode);
const bgmPath = resolveBgmPath(bgmTrack);
if (bgmPath) {
  const mixedOut = path.join(OUTPUT_DIR, 'long_video_bgm.mp4');
  const fadeStart = Math.max(0, finalDur - 2.5).toFixed(2);
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-i', OUT_VIDEO,
      '-stream_loop', '-1', '-i', bgmPath,
      '-filter_complex', `[1:a]volume=0.15,atrim=0:${finalDur.toFixed(2)},afade=t=out:st=${fadeStart}:d=2.5[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
      '-map', '0:v', '-map', '[aout]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      mixedOut
    ],
    { stdio: 'inherit' }
  );
  fs.renameSync(mixedOut, OUT_VIDEO);
  console.log(`Mixed BGM (${bgmTrack.title}, ${bgmTrack.license}) into long video at 15% volume.`);
}
console.log(`Generated long video: ${OUT_VIDEO} (${finalDur.toFixed(1)}s, ${episode.chapters.length} chapters, voice_source=${episode.voice_source})`);
fs.writeFileSync(CHAPTERS_OUT_PATH, `${JSON.stringify(chapterTimestamps, null, 2)}\n`);
