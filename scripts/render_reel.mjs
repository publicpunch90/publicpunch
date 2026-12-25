import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { fetchRelevantBackground } from './fetch_city_bg.mjs';
import { buildReelScriptParts, pickLayoutVariant } from './lib/reel_script.mjs';
import { selectBgmTrack, resolveBgmPath } from './lib/bgm.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { assignScenesForEpisode } from './lib/scene_selector.mjs';
import {
  DEFAULT_SENTENCE_PAUSE_SEC,
  estimateSentenceTimings,
  generateSentenceTimedAudio
} from './lib/sentence_timing.mjs';
import { concatSceneClips, renderScenesWithFallback } from './lib/animated_renderer.mjs';

const useSample = process.argv.includes('--sample');
const useSilent = process.argv.includes('--silent');
const useAnimated = !process.argv.includes('--no-animate') && process.env.USE_ANIMATED_SCENES !== 'false';
const latestPath = path.resolve('data/latest_go.json');
const samplePath = path.resolve('data/sample_data.json');
const bgPngPath = path.resolve('data/bg_image.png');
const bgJpgPath = path.resolve('data/bg_image.jpg');
const templatePath = path.resolve('templates/go_reel.html');
const outputDir = path.resolve('output');
const outputVideoPath = path.join(outputDir, 'reel.mp4');
const voiceWavPath = path.join(outputDir, 'reel_voice.wav');
const voiceMp3Path = path.join(outputDir, 'reel_voice.mp3');

fs.mkdirSync(outputDir, { recursive: true });
fs.rmSync(outputVideoPath, { force: true });
fs.rmSync(voiceWavPath, { force: true });
fs.rmSync(voiceMp3Path, { force: true });

const dataPath = useSample ? samplePath : latestPath;
if (!fs.existsSync(dataPath)) {
  console.log(`Skipping reel render: ${dataPath} not found.`);
  process.exit(0);
}

/** Locate system ffmpeg or Playwright's bundled ffmpeg binary. */
function findFfmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.status === 0) return 'ffmpeg';

  const localAppData = process.env.LOCALAPPDATA || '';
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const roots = [
    path.join(localAppData, 'ms-playwright'),
    path.join(home, '.cache', 'ms-playwright')
  ];

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root)) {
      if (!entry.startsWith('ffmpeg-')) continue;
      const dir = path.join(root, entry);
      for (const name of ['ffmpeg-win64.exe', 'ffmpeg-linux', 'ffmpeg-mac', 'ffmpeg']) {
        const candidate = path.join(dir, name);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }

  return null;
}

/** Wrap raw 24kHz 16-bit mono PCM bytes in a standard WAV header. */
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

/** Read exact WAV duration in seconds from RIFF header (falls back to 24kHz mono PCM estimate). */
function getWavDurationSeconds(wavBuffer, fallbackSampleRate = 24000) {
  if (!wavBuffer || wavBuffer.length < 44) return 0;
  if (wavBuffer.toString('ascii', 0, 4) === 'RIFF' && wavBuffer.toString('ascii', 8, 12) === 'WAVE') {
    const byteRate = wavBuffer.readUInt32LE(28);
    if (byteRate > 0) {
      let offset = 12;
      while (offset + 8 <= wavBuffer.length) {
        const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
        const chunkSize = wavBuffer.readUInt32LE(offset + 4);
        if (chunkId === 'data') {
          return chunkSize / byteRate;
        }
        offset += 8 + chunkSize + (chunkSize % 2);
      }
      return (wavBuffer.length - 44) / byteRate;
    }
  }
  return wavBuffer.length / (fallbackSampleRate * 2);
}

/** Normalize text for duplicate detection while preserving Telugu letters, combining vowel marks, and digits. */
function normalizeForDedupe(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strip repeated Telugu hook phrases from the start of body text. */
function stripLeadingHook(text = '') {
  return String(text)
    .replace(/^(?:ఇది\s+)?మీకు\s+తెలుసా\s*[?.!,—–-]*\s*/u, '')
    .trim();
}

/** Check whether headline text is already substantially covered by summary text. */
function isRedundantHeadline(headline = '', summary = '') {
  if (!headline || !summary) return false;
  const hNorm = normalizeForDedupe(headline);
  const sNorm = normalizeForDedupe(summary);
  if (!hNorm || !sNorm) return false;
  if (sNorm.includes(hNorm)) return true;

  const hWords = hNorm.split(' ').filter((w) => w.length >= 2);
  if (hWords.length === 0) return true;
  const sWordSet = new Set(sNorm.split(' '));
  const overlap = hWords.filter((w) => sWordSet.has(w)).length;
  return overlap / hWords.length >= 0.5;
}

/** Split text into crisp sentences and drop exact/near duplicates. */
function dedupeSentences(segments) {
  const seen = new Set();
  const output = [];
  for (const seg of segments) {
    const cleaned = String(seg || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/(?<=[.?!])\s+/u);
    for (const part of parts) {
      const sentence = part.trim();
      const key = normalizeForDedupe(sentence);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      output.push(sentence);
    }
  }
  return output;
}

/** Make Telugu narration sound natural when spoken (no "రూపాయి" before amounts, no clunky acronyms). */
function normalizeForSpeech(text = '') {
  return String(text)
    // Remove parenthetical English acronyms like (SIPB), (MPLADS), (GO) in spoken audio only
    .replace(/\s*\([A-Z0-9\s.&/-]{2,14}\)/g, '')
    // Single pass: strip leading currency prefixes (₹, రూ., Rs., INR, రూపాయి) before numbers.
    // Append "రూపాయలు" only when no scale/currency unit word follows.
    .replace(
      /(?:^|(?<=[\s(,;:]))(?:₹|రూ\.?|రూపాయి|Rs\.?|INR)\s*(\d[\d,]*(?:\.\d+)?)(?![\d.])(\s*(?:లక్ష|కోట్|వేల|వేలు|రూపాయ|lakh|crore|thousand))?/giu,
      (_, num, unit = '') => (unit ? `${num}${unit}` : `${num} రూపాయలు`)
    )
    // Remove space before Telugu question/period marks and collapse extra whitespace
    .replace(/\s+([?.!,])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Build a crisp, clear, non-repetitive Telugu narration script (hook once, body once, CTA once). */
function buildNarrationScript(data) {
  // Preserve \p{M} (Unicode combining marks) so Telugu vowel signs like ీ, ు, ె, ా are never stripped!
  const hook = (data.hook_te || 'ఇది మీకు తెలుసా?')
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\s]/gu, '')
    .replace(/మాకు\s+తెలుసా/g, 'మీకు తెలుసా')
    .trim();
  const headline = stripLeadingHook(data.headline_te || data.headline_en || '');
  const summary = stripLeadingHook(data.summary_te || '');
  const fallbackCta = 'మరిన్ని ప్రభుత్వ నిధుల వాస్తవాల కోసం, పబ్లిక్ పంచ్ ను ఫాలో అవ్వండి.';
  const cta = (data.cta_te || fallbackCta)
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\s]/gu, '')
    .trim() || fallbackCta;

  const segments = [hook];
  if (summary) {
    if (headline && !isRedundantHeadline(headline, summary)) {
      segments.push(headline);
    }
    segments.push(summary);
  } else if (headline) {
    segments.push(headline);
  }
  segments.push(cta);

  return normalizeForSpeech(dedupeSentences(segments).join(' '));
}

/** Generate studio-quality natural Telugu male voiceover via Gemini native TTS (read ONCE, loop-guarded). */
async function generateGeminiVoiceover(scriptText) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const voiceName = process.env.GEMINI_TTS_VOICE || 'Charon';
  const models = ['gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
  const prompt =
    'Speak the following Telugu script EXACTLY ONCE from start to finish in a warm, deep, natural, confident male voice — like a real human Telugu journalist casually explaining an interesting fact to a friend. Natural breathing, smooth everyday conversational flow, clear pronunciation, never robotic or textbook-formal. Say numbers and decimal amounts naturally the way Telugu people actually speak (for example, read "1.2 లక్షలు" smoothly like "1.2 lakhs" / "వన్ పాయింట్ టూ లక్షలు", "300 కోట్లు" naturally without stiffness — NEVER say "రూపాయి" before a number or read currency symbols literally). Do NOT repeat, restart, or re-read any sentence or phrase, and do NOT add extra words. Pronounce "మీకు" strictly with the long "ee" sound ("MEE-ku"), never as "మాకు" ("maa-ku"):\n\n' +
    scriptText;

  // Normal Telugu Charon speech rate is ~12-14 chars/sec; > ~1.4x indicates a looped/double-read take.
  const maxExpectedSeconds = Math.max(12, Math.ceil(scriptText.length / 9.5) + 4);

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName }
                }
              }
            }
          })
        });

        if (!res.ok) {
          console.log(`Gemini TTS (${model}) HTTP ${res.status}; trying next.`);
          break;
        }

        const data = await res.json();
        const audioPart = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (!audioPart) continue;

        const raw = Buffer.from(audioPart.inlineData.data, 'base64');
        const mime = audioPart.inlineData.mimeType || '';
        const wavBuffer = mime.includes('wav') ? raw : pcmToWav(raw, 24000);
        const durationSec = getWavDurationSeconds(wavBuffer, 24000);

        if (durationSec > maxExpectedSeconds) {
          console.log(
            `Gemini TTS (${model}, attempt ${attempt}/2) returned ${durationSec.toFixed(1)}s for ${scriptText.length} chars (max ${maxExpectedSeconds}s — likely repeated/looped); retrying.`
          );
          continue;
        }

        fs.writeFileSync(voiceWavPath, wavBuffer);
        console.log(
          `Generated natural Telugu male voiceover via ${model} (voice: ${voiceName}, ${durationSec.toFixed(1)}s for ${scriptText.length} chars).`
        );
        return voiceWavPath;
      } catch (err) {
        console.log(`Gemini TTS (${model}, attempt ${attempt}/2) error: ${err.message}`);
      }
    }
  }

  return null;
}

/** Concatenate two 24kHz 16-bit mono WAV files with an exact silence pause between them. */
function concatWavFilesWithSilence(wavPathA, wavPathB, pauseSeconds, outPath) {
  const bufA = fs.readFileSync(wavPathA);
  const bufB = fs.readFileSync(wavPathB);
  const stripHeader = (buf) => {
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return buf;
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString('ascii', offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkId === 'data') {
        return buf.subarray(offset + 8, offset + 8 + chunkSize);
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return buf.subarray(44);
  };
  const pcmA = stripHeader(bufA);
  const pcmB = stripHeader(bufB);
  const sampleRate = bufA.length >= 28 ? bufA.readUInt32LE(24) || 24000 : 24000;
  const silenceBytes = Buffer.alloc(Math.round(sampleRate * pauseSeconds) * 2);
  fs.writeFileSync(outPath, pcmToWav(Buffer.concat([pcmA, silenceBytes, pcmB]), sampleRate));
  return outPath;
}

/** Generate natural Telugu male voiceover: Gemini TTS first, clean edge-tts fallback. */
async function generateVoiceover(data, scriptParts) {
  const { part1, part2, pauseSeconds, fullScript } = scriptParts;
  console.log(`Narration script (${fullScript.length} chars, pause=${pauseSeconds}s): ${fullScript}`);

  // If no mid-script pause is needed, generate in a single pass.
  if (!part2 || pauseSeconds <= 0) {
    const geminiAudio = await generateGeminiVoiceover(part1);
    if (geminiAudio) return geminiAudio;

    const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
    if (probe.status !== 0) {
      console.log('No TTS engine available; rendering silent reel video.');
      return null;
    }

    const voice = process.env.REEL_VOICE || 'te-IN-MohanNeural';
    const result = spawnSync(
      'edge-tts',
      ['--voice', voice, '--text', part1, '--write-media', voiceMp3Path],
      { stdio: 'inherit' }
    );
    return result.status === 0 && fs.existsSync(voiceMp3Path) ? voiceMp3Path : null;
  }

  // True/False: generate part1 (hook + statement), insert exact silence pause, then part2 (answer + ask).
  const part1Wav = path.join(outputDir, 'reel_voice_p1.wav');
  const part2Wav = path.join(outputDir, 'reel_voice_p2.wav');
  fs.rmSync(part1Wav, { force: true });
  fs.rmSync(part2Wav, { force: true });

  const g1 = await generateGeminiVoiceover(part1);
  if (g1 && fs.existsSync(voiceWavPath)) {
    fs.copyFileSync(voiceWavPath, part1Wav);
    const g2 = await generateGeminiVoiceover(part2);
    if (g2 && fs.existsSync(voiceWavPath)) {
      fs.copyFileSync(voiceWavPath, part2Wav);
      concatWavFilesWithSilence(part1Wav, part2Wav, pauseSeconds, voiceWavPath);
      fs.rmSync(part1Wav, { force: true });
      fs.rmSync(part2Wav, { force: true });
      return voiceWavPath;
    }
    fs.copyFileSync(part1Wav, voiceWavPath);
    fs.rmSync(part1Wav, { force: true });
    return voiceWavPath;
  }

  const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
  if (probe.status !== 0) {
    console.log('No TTS engine available; rendering silent reel video.');
    return null;
  }

  const voice = process.env.REEL_VOICE || 'te-IN-MohanNeural';
  const r1 = spawnSync('edge-tts', ['--voice', voice, '--text', part1, '--write-media', voiceMp3Path], { stdio: 'inherit' });
  if (r1.status !== 0 || !fs.existsSync(voiceMp3Path)) return null;
  const part2Mp3 = path.join(outputDir, 'reel_voice_p2.mp3');
  const r2 = spawnSync('edge-tts', ['--voice', voice, '--text', part2, '--write-media', part2Mp3], { stdio: 'inherit' });
  if (r2.status === 0 && fs.existsSync(part2Mp3) && ffmpegBin) {
    execFileSync(
      ffmpegBin,
      [
        '-y',
        '-i', voiceMp3Path,
        '-f', 'lavfi', '-t', String(pauseSeconds), '-i', 'anullsrc=r=24000:cl=mono',
        '-i', part2Mp3,
        '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[aout]',
        '-map', '[aout]',
        voiceWavPath
      ],
      { stdio: 'ignore' }
    );
    fs.rmSync(part2Mp3, { force: true });
    return fs.existsSync(voiceWavPath) ? voiceWavPath : voiceMp3Path;
  }
  return voiceMp3Path;
}

/** Read audio duration in seconds using ffmpeg stderr output if available. */
function getDurationSeconds(ffmpegBin, audioPath) {
  if (!audioPath) return 16;
  const res = spawnSync(ffmpegBin, ['-i', audioPath], { encoding: 'utf-8' });
  const match = (res.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 16;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + 0.5;
}

/** Check whether an ffmpeg binary supports MP4/libx264 encoding (Playwright's build only has WebM/VP9). */
function supportsMp4(ffmpegBin) {
  const res = spawnSync(ffmpegBin, ['-encoders'], { encoding: 'utf-8' });
  return /libx264/.test(res.stdout || '');
}

const ffmpegBin = findFfmpeg();
const hasMp4 = ffmpegBin ? supportsMp4(ffmpegBin) : false;
fs.rmSync(outputVideoPath, { force: true });

const cardData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
const scriptParts = buildReelScriptParts(cardData);

let activeBgPath = fs.existsSync(bgPngPath)
  ? bgPngPath
  : fs.existsSync(bgJpgPath)
    ? bgJpgPath
    : null;

let bgCredit = cardData.bg_credit || '';
if (!activeBgPath && !cardData.bg_checked && (cardData.bg_queries?.length || cardData.city)) {
  const bgMeta = await fetchRelevantBackground(
    {
      queries: cardData.bg_queries,
      city: cardData.city,
      context: `${cardData.headline_en || ''} ${cardData.department || ''}`
    },
    bgJpgPath
  );
  if (bgMeta) {
    activeBgPath = bgMeta.path;
    bgCredit = bgMeta.credit || '';
  }
}

const bgMime = activeBgPath?.endsWith('.png') ? 'image/png' : 'image/jpeg';
const bgDataUri = activeBgPath
  ? `data:${bgMime};base64,${fs.readFileSync(activeBgPath).toString('base64')}`
  : '';

const htmlContent = fs.readFileSync(templatePath, 'utf-8');
const slidePaths = [];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1
  });

  await page.setContent(htmlContent, { waitUntil: 'networkidle' });

  await page.evaluate(
    ({ data, bgUri, photoCreditOnly, parts }) => {
      const setText = (id, value, hideIfEmpty = false) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (value) {
          el.textContent = value;
          el.style.display = '';
        } else if (hideIfEmpty) {
          el.style.display = 'none';
        }
      };

      const sd = parts.slideData;
      const layoutVariant = parts.layoutVariant || 'taxpayer_receipt';
      document.body.classList.add(`layout-${layoutVariant}`);
      setText('badge', sd.slide1Badge || data.badge_te || data.badge);
      setText('date', data.date_te || data.date);
      setText('hook_te', sd.slide1Hook || data.hook_te || 'ఇది మీకు తెలుసా?');
      setText('go_number', sd.slide1Chip1, true);
      setText('department', sd.slide1Chip2, true);
      setText('headline_te', sd.slide1Headline, true);
      setText('order_type', sd.slide2Label);
      setText('amount_display', sd.slide2Main);
      const amountEl = document.getElementById('amount_display');
      if (amountEl) {
        amountEl.classList.toggle('statement-mode', parts.isTrueFalse || (sd.slide2Main || '').length > 26);
      }
      setText('sub_stat_te', sd.slide2Sub, true);
      const summaryTitleEl = document.querySelector('#slide-3 .summary-title');
      if (summaryTitleEl) summaryTitleEl.textContent = sd.slide3Title;
      setText('summary_te', sd.slide3Body, true);
      setText('cta_te', sd.slide4Ask, false);
      setText('follow_on_screen', parts.onScreenFollowTe, false);
      setText('photo_credit_only', photoCreditOnly, true);

      const chartBlock = document.getElementById('chart-block');
      const bars = Array.isArray(data.chart_bars)
        ? data.chart_bars.filter((b) => b && b.label && Number.isFinite(Number(b.value)))
        : [];
      if (chartBlock && bars.length > 0 && !parts.isTrueFalse) {
        const maxVal = Math.max(...bars.map((b) => Math.abs(Number(b.value))), 1);
        chartBlock.innerHTML = '';
        for (const bar of bars.slice(0, 4)) {
          const pct = Math.max(4, Math.min(100, (Math.abs(Number(bar.value)) / maxVal) * 100));
          const row = document.createElement('div');
          row.className = 'chart-row';
          const meta = document.createElement('div');
          meta.className = 'chart-meta';
          const lbl = document.createElement('span');
          lbl.textContent = bar.label;
          const val = document.createElement('span');
          val.className = 'chart-val';
          val.textContent = String(bar.display ?? bar.value);
          meta.append(lbl, val);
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

      const bgLayer = document.getElementById('bg-layer');
      if (bgLayer) {
        if (bgUri) {
          bgLayer.style.backgroundImage = `url("${bgUri}")`;
          bgLayer.classList.remove('illustrated-bg');
        } else {
          bgLayer.style.backgroundImage = '';
          bgLayer.classList.add('illustrated-bg');
        }
      }
      return document.fonts.ready;
    },
    { data: cardData, bgUri: bgDataUri, photoCreditOnly: bgDataUri && bgCredit ? `ఫోటో: ${bgCredit}` : '', parts: scriptParts }
  );

  for (let i = 1; i <= 4; i++) {
    await page.evaluate((idx) => {
      document.querySelectorAll('.slide').forEach((el) => el.classList.remove('active'));
      document.getElementById(`slide-${idx}`)?.classList.add('active');
    }, i);
    const slidePath = path.join(outputDir, `reel_slide_${i}.png`);
    await page.screenshot({ path: slidePath, type: 'png' });
    slidePaths.push(slidePath);
  }
} finally {
  await browser.close();
}

if (!hasMp4) {
  console.log(
    `Rendered 4 vertical 1080x1920 reel slides in ${outputDir}. Install full FFmpeg (e.g. "winget install Gyan.FFmpeg") to encode output/reel.mp4.`
  );
  process.exit(0);
}

/** Probe media duration in seconds using ffprobe (falls back to ffmpeg stderr). */
function probeDurationSeconds(ffmpegBin, mediaPath, streamSelector = '') {
  if (!mediaPath || !fs.existsSync(mediaPath)) return 0;
  const ffprobeBin = ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe|-win64\.exe|-linux|-mac)?$/, 'ffprobe$1');
  const args = ['-v', 'error'];
  if (streamSelector) args.push('-select_streams', streamSelector);
  args.push('-show_entries', streamSelector ? 'stream=duration' : 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mediaPath);
  const probe = spawnSync(ffprobeBin, args, { encoding: 'utf-8' });
  if (probe.status === 0) {
    const val = Number((probe.stdout || '').trim().split('\n')[0]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return getDurationSeconds(ffmpegBin, mediaPath);
}

/** Verify rendered reel keeps the full audio duration and video is >= audio duration. */
function verifyRenderedAudioKept(ffmpegBin, audioPath, videoPath) {
  if (!audioPath || !fs.existsSync(audioPath) || !fs.existsSync(videoPath)) return;
  const expectedAudio = probeDurationSeconds(ffmpegBin, audioPath);
  const actualVideo = probeDurationSeconds(ffmpegBin, videoPath);
  const actualAudio = probeDurationSeconds(ffmpegBin, videoPath, 'a:0');
  console.log(
    `ffprobe check -> source audio: ${expectedAudio.toFixed(2)}s | reel video: ${actualVideo.toFixed(2)}s | reel audio: ${actualAudio.toFixed(2)}s`
  );
  if (actualAudio + 0.25 < expectedAudio) {
    throw new Error(`Audio truncated in reel: expected ${expectedAudio.toFixed(2)}s, got ${actualAudio.toFixed(2)}s.`);
  }
  if (actualVideo + 0.1 < expectedAudio) {
    throw new Error(`Video shorter than audio: video ${actualVideo.toFixed(2)}s < audio ${expectedAudio.toFixed(2)}s.`);
  }
}

const coverPngPath = path.join(outputDir, 'cover.png');
if (fs.existsSync(coverPngPath) && slidePaths.length >= 1) {
  // Use the high-CTR vertical cover as Slide 1 so YouTube Shorts / Reels / Telegram always open on the hook thumbnail
  fs.copyFileSync(coverPngPath, slidePaths[0]);
  console.log('Applied high-CTR output/cover.png as opening frame (Slide 1).');
}

// Helper to render one legacy HTML slide PNG into a 30fps MP4 segment (fallback if any animated scene fails)
const encodeLegacySlideSeg = (slideIdx, segDur, outSeg) => {
  const sp = slidePaths[Math.min(slideIdx, slidePaths.length - 1)];
  const frames = Math.max(15, Math.ceil(segDur * 30));
  execFileSync(
    ffmpegBin,
    [
      '-y', '-loglevel', 'error',
      '-loop', '1', '-i', sp,
      '-vf', `zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=30,format=yuv420p`,
      '-t', segDur.toFixed(2),
      '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-r', '30', '-pix_fmt', 'yuv420p', '-an',
      outSeg
    ],
    { stdio: 'inherit' }
  );
  return true;
};

let audioFile = null;
let sentenceTimings = [];
const ffprobeBin = ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe|-win64\.exe|-linux|-mac)?$/, 'ffprobe$1');

if (!useSilent) {
  // Generate sentence-by-sentence voice (same voice settings: Charon / edge-tts MohanNeural) measured with ffprobe
  const timed = await generateSentenceTimedAudio(scriptParts.fullScript, {
    outDir: path.join(outputDir, 'reel_tts'),
    prefix: 'reel',
    pauseSec: DEFAULT_SENTENCE_PAUSE_SEC,
    ffmpegBin,
    ffprobeBin,
    generateSentenceClip: async (sentence, outWav, outMp3) => {
      const prevWav = fs.existsSync(voiceWavPath) ? fs.readFileSync(voiceWavPath) : null;
      const g = await generateGeminiVoiceover(sentence);
      if (g && fs.existsSync(voiceWavPath)) {
        fs.copyFileSync(voiceWavPath, outWav);
        if (prevWav) fs.writeFileSync(voiceWavPath, prevWav);
        return outWav;
      }
      const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
      if (probe.status !== 0) return null;
      const voice = process.env.REEL_VOICE || 'te-IN-MohanNeural';
      const r = spawnSync('edge-tts', ['--voice', voice, '--text', sentence, '--write-media', outMp3], { stdio: 'inherit' });
      return r.status === 0 && fs.existsSync(outMp3) ? outMp3 : null;
    }
  });
  if (timed.audioPath && timed.totalDurationSec > 0) {
    audioFile = timed.audioPath;
    sentenceTimings = timed.sentenceTimings;
    fs.copyFileSync(audioFile, voiceWavPath);
    audioFile = voiceWavPath;
  } else {
    audioFile = await generateVoiceover(cardData, scriptParts);
  }
}

const fadeDur = 0.45;
const audioSeconds = audioFile ? probeDurationSeconds(ffmpegBin, audioFile) : 15;
const totalSeconds = Math.max(12, audioSeconds + 1.0);
const perSlide = ((totalSeconds + 3 * fadeDur) / slidePaths.length).toFixed(2);
const step = Number(perSlide) - fadeDur;
const slideFrames = Math.ceil(Number(perSlide) * 30);
const reelDuration = (step * 3 + Number(perSlide)).toFixed(2);

if (useAnimated) {
  // Build 4 native 1080x1920 vertical animated scenes mapped to measured sentence timings
  const sd = scriptParts.slideData;
  const pseudoEpisode = {
    episode_id: cardData.content_id || cardData.go_number || cardData.headline_en || 'reel',
    is_sample: useSample || Boolean(cardData.is_sample),
    district_te: cardData.district_te || cardData.city || 'ఆంధ్రప్రదేశ్',
    title_te: cardData.headline_te || cardData.headline_en || '',
    chapters: [
      {
        chapter_title: sd.slide1Badge || cardData.badge || '',
        title: sd.slide1Hook || cardData.hook_te || 'ఇది మీకు తెలుసా?',
        stat_value: sd.slide1Chip1 || '',
        stat_sub: sd.slide1Chip2 || '',
        bullets: [sd.slide1Headline].filter(Boolean),
        narration: sentenceTimings[0]?.text || sd.slide1Headline || ''
      },
      {
        chapter_title: sd.slide2Label || '',
        title: sd.slide1Headline || sd.slide2Label || '',
        stat_label: sd.slide2Label || '',
        stat_value: sd.slide2Main || '',
        stat_sub: sd.slide2Sub || '',
        chart_bars: Array.isArray(cardData.chart_bars) ? cardData.chart_bars : [],
        bullets: [sd.slide2Main, sd.slide2Sub].filter(Boolean),
        narration: sentenceTimings[1]?.text || sd.slide2Main || ''
      },
      {
        chapter_title: sd.slide3Title || '',
        title: sd.slide3Title || '',
        bullets: [sd.slide3Body].filter(Boolean),
        narration: sentenceTimings[2]?.text || sd.slide3Body || ''
      },
      {
        chapter_title: sd.slide4Ask || '',
        title: sd.slide4Ask || '',
        stat_value: partsFollowFallback(scriptParts),
        bullets: [sd.slide4Ask, partsFollowFallback(scriptParts)].filter(Boolean),
        narration: sentenceTimings.slice(3).map((s) => s.text).join(' ') || sd.slide4Ask || ''
      }
    ]
  };
  const assignments = assignScenesForEpisode(pseudoEpisode);
  const segCount = assignments.length;
  const segDur = totalSeconds / segCount;
  const sceneSpecs = assignments.map((a, idx) => ({
    index: idx,
    scene: a.scene,
    data: a.data,
    transition: a.transition,
    durationSec: segDur,
    cues: { sentences: estimateSentenceTimings(pseudoEpisode.chapters[idx].narration, segDur, DEFAULT_SENTENCE_PAUSE_SEC) }
  }));

  const animDir = path.join(outputDir, 'reel_anim');
  const results = await renderScenesWithFallback({
    sceneSpecs,
    width: 1080,
    height: 1920,
    fps: 30,
    outDir: animDir,
    ffmpegBin,
    ffprobeBin,
    workers: 1,
    renderFallbackSlide: async (spec, segOut) => encodeLegacySlideSeg(spec.index, spec.durationSec, segOut),
    alertFn: sendOpsAlert
  });

  const silentReel = path.join(animDir, 'reel_silent.mp4');
  concatSceneClips(results.map((r) => r.videoPath), silentReel, ffmpegBin);

  const bgmTrack = selectBgmTrack(cardData);
  const bgmPath = audioFile ? resolveBgmPath(bgmTrack) : null;
  if (audioFile && bgmPath) {
    const fadeStart = Math.max(0, totalSeconds - 1.2).toFixed(2);
    execFileSync(
      ffmpegBin,
      [
        '-y', '-loglevel', 'error',
        '-i', silentReel,
        '-i', audioFile,
        '-stream_loop', '-1', '-i', bgmPath,
        '-filter_complex',
        `[1:a]loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${totalSeconds.toFixed(2)}[vo];` +
        `[2:a]volume=0.18,atrim=0:${totalSeconds.toFixed(2)},afade=t=out:st=${fadeStart}:d=1.2[bgm];` +
        `[vo][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
        '-map', '0:v', '-map', '[aout]',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart',
        outputVideoPath
      ],
      { stdio: 'inherit' }
    );
  } else if (audioFile) {
    execFileSync(
      ffmpegBin,
      [
        '-y', '-loglevel', 'error',
        '-i', silentReel,
        '-i', audioFile,
        '-af', `loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${totalSeconds.toFixed(2)}`,
        '-map', '0:v', '-map', '1:a',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart',
        outputVideoPath
      ],
      { stdio: 'inherit' }
    );
  } else {
    fs.copyFileSync(silentReel, outputVideoPath);
  }

  // Requirement A4: Ensure every Short has a 1080x1920 output/cover.png for IG cover_url & YT thumbnail
  if (!fs.existsSync(coverPngPath) && fs.existsSync(outputVideoPath)) {
    spawnSync(
      ffmpegBin,
      ['-y', '-loglevel', 'error', '-ss', '0.05', '-i', outputVideoPath, '-frames:v', '1', coverPngPath],
      { stdio: 'ignore' }
    );
    if (fs.existsSync(coverPngPath)) {
      console.log(`Generated 1080x1920 Short cover at: ${coverPngPath}`);
    }
  }

  verifyRenderedAudioKept(ffmpegBin, audioFile, outputVideoPath);
  console.log(`Generated animated vertical reel at: ${outputVideoPath} (1080x1920 @ 30fps, fallbacks=${results.filter((r) => r.usedFallback).length})`);
  for (const sp of slidePaths) {
    fs.rmSync(sp, { force: true });
  }
  process.exit(0);
}

function partsFollowFallback(parts) {
  return parts.onScreenFollowTe || '@publicpunch90';
}

const ffmpegArgs = ['-y'];
for (const sp of slidePaths) {
  ffmpegArgs.push('-i', sp);
}
if (audioFile) {
  ffmpegArgs.push('-i', audioFile);
}
const bgmTrack = selectBgmTrack(cardData);
const bgmPath = audioFile ? resolveBgmPath(bgmTrack) : null;
if (bgmPath) {
  ffmpegArgs.push('-stream_loop', '-1', '-i', bgmPath);
  console.log(`Mixing royalty-free BGM (${bgmTrack.title}, ${bgmTrack.license}) at 18% volume.`);
}

// Legacy fallback motion (--no-animate): gentle Ken Burns zoom + dynamic slide transitions + animated progress bar
const filterParts = [
  `[0:v]zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${slideFrames}:s=1080x1920:fps=30,setpts=PTS-STARTPTS[s0]`,
  `[1:v]zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${slideFrames}:s=1080x1920:fps=30,setpts=PTS-STARTPTS[s1]`,
  `[2:v]zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${slideFrames}:s=1080x1920:fps=30,setpts=PTS-STARTPTS[s2]`,
  `[3:v]zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${slideFrames}:s=1080x1920:fps=30,setpts=PTS-STARTPTS[s3]`,
  `[s0][s1]xfade=transition=smoothleft:duration=${fadeDur}:offset=${step.toFixed(2)}[v1]`,
  `[v1][s2]xfade=transition=wipeleft:duration=${fadeDur}:offset=${(step * 2).toFixed(2)}[v2]`,
  `[v2][s3]xfade=transition=smoothright:duration=${fadeDur}:offset=${(step * 3).toFixed(2)}[vbase]`,
  `color=c=#FFD166:s=1080x10:r=30:d=${reelDuration}[bar]`,
  `[vbase][bar]overlay=x='-w+(w*min(t/${reelDuration},1))':y=0:shortest=1,format=yuv420p[vout]`
];

if (audioFile && bgmPath) {
  const fadeStart = Math.max(0, Number(reelDuration) - 1.2).toFixed(2);
  filterParts.push(
    `[4:a]loudnorm=I=-16:TP=-1.5:LRA=11[vo]`,
    `[5:a]volume=0.18,atrim=0:${reelDuration},afade=t=out:st=${fadeStart}:d=1.2[bgm]`,
    `[vo][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`
  );
  ffmpegArgs.push('-filter_complex', filterParts.join(';'), '-map', '[vout]', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k');
} else {
  ffmpegArgs.push('-filter_complex', filterParts.join(';'), '-map', '[vout]');
  if (audioFile) {
    ffmpegArgs.push(
      '-map',
      '4:a',
      '-af',
      'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-c:a',
      'aac',
      '-b:a',
      '192k'
    );
  }
}
ffmpegArgs.push('-c:v', 'libx264', '-r', '30', '-movflags', '+faststart', outputVideoPath);

try {
  execFileSync(ffmpegBin, ffmpegArgs, { stdio: 'inherit' });
  verifyRenderedAudioKept(ffmpegBin, audioFile, outputVideoPath);
  console.log(`Generated reel at: ${outputVideoPath}`);
} finally {
  for (const sp of slidePaths) {
    fs.rmSync(sp, { force: true });
  }
}
