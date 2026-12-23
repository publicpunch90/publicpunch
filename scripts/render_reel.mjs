import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { fetchRelevantBackground } from './fetch_city_bg.mjs';

const useSample = process.argv.includes('--sample');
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

/** Build a natural, conversational Telugu narration script without repeating sentences. */
function buildNarrationScript(data) {
  // Preserve \p{M} (Unicode combining marks) so Telugu vowel signs like ీ, ు, ె, ా are never stripped!
  const cleanHook = (data.hook_te || 'ఇది మీకు తెలుసా?')
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\s]/gu, '')
    .replace(/మాకు\s+తెలుసా/g, 'మీకు తెలుసా')
    .trim();

  const headline = (data.headline_te || data.headline_en || '').trim();
  const summary = (data.summary_te || '').trim();

  // Avoid speaking both headline and summary when they repeat the same fact
  const body = summary || headline;

  const parts = [
    cleanHook,
    body,
    'మరిన్ని ప్రభుత్వ నిధుల వాస్తవాల కోసం, పబ్లిక్ పంచ్ ను ఫాలో అవ్వండి.'
  ];
  return parts
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

/** Generate studio-quality natural Telugu male voiceover via Gemini native TTS. */
async function generateGeminiVoiceover(scriptText) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const voiceName = process.env.GEMINI_TTS_VOICE || 'Charon';
  const models = ['gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
  const prompt =
    'Speak the following Telugu script in a warm, deep, natural, confident male voice — like a real human Telugu journalist telling an interesting fact to a friend. Natural breathing, smooth conversational flow, clear pronunciation, never robotic. Pronounce "మీకు" strictly with the long "ee" sound ("MEE-ku"), never as "మాకు" ("maa-ku"):\n\n' +
    scriptText;

  for (const model of models) {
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
        continue;
      }

      const data = await res.json();
      const audioPart = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!audioPart) continue;

      const raw = Buffer.from(audioPart.inlineData.data, 'base64');
      const mime = audioPart.inlineData.mimeType || '';
      const wavBuffer = mime.includes('wav') ? raw : pcmToWav(raw, 24000);
      fs.writeFileSync(voiceWavPath, wavBuffer);
      console.log(`Generated natural Telugu male voiceover via ${model} (voice: ${voiceName}).`);
      return voiceWavPath;
    } catch (err) {
      console.log(`Gemini TTS (${model}) error: ${err.message}`);
    }
  }

  return null;
}

/** Generate natural Telugu male voiceover: Gemini TTS first, clean edge-tts fallback. */
async function generateVoiceover(data) {
  const scriptText = buildNarrationScript(data);

  const geminiAudio = await generateGeminiVoiceover(scriptText);
  if (geminiAudio) return geminiAudio;

  const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
  if (probe.status !== 0) {
    console.log('No TTS engine available; rendering silent reel video.');
    return null;
  }

  const voice = process.env.REEL_VOICE || 'te-IN-MohanNeural';
  const result = spawnSync(
    'edge-tts',
    ['--voice', voice, '--text', scriptText, '--write-media', voiceMp3Path],
    { stdio: 'inherit' }
  );

  return result.status === 0 && fs.existsSync(voiceMp3Path) ? voiceMp3Path : null;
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
    ({ data, bgUri, credit }) => {
      const setText = (id, value, hideIfEmpty = false) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (value) {
          el.textContent = value;
        } else if (hideIfEmpty) {
          el.style.display = 'none';
        }
      };

      setText('hook_te', data.hook_te || 'మీకు తెలుసా?');
      setText('badge', data.badge_te || data.badge);
      setText('date', data.date_te || data.date);
      setText('go_number', data.go_number_te || data.go_number, true);
      setText('department', data.department_te || data.department, true);
      setText('order_type', data.order_type_te || data.order_type);
      setText('amount_display', data.amount_display_te || data.amount_display);
      setText('sub_stat_te', data.sub_stat_te, true);
      setText('headline_te', data.headline_te || data.headline_en, true);
      setText('summary_te', data.summary_te || data.summary_en, true);
      setText('source', data.source);
      setText('disclaimer', data.disclaimer_te || data.disclaimer, true);
      setText('bg_credit', bgUri ? credit : '', true);

      const bgLayer = document.getElementById('bg-layer');
      if (bgLayer && bgUri) {
        bgLayer.style.backgroundImage = `url("${bgUri}")`;
      }
      return document.fonts.ready;
    },
    { data: cardData, bgUri: bgDataUri, credit: bgCredit }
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

const audioFile = await generateVoiceover(cardData);
const totalSeconds = Math.max(12, getDurationSeconds(ffmpegBin, audioFile));
const perSlide = (totalSeconds / slidePaths.length).toFixed(2);
const fadeDur = 0.45;
const step = Number(perSlide) - fadeDur;
const slideFrames = Math.ceil(Number(perSlide) * 30);
const reelDuration = (step * 3 + Number(perSlide)).toFixed(2);

const ffmpegArgs = ['-y'];
for (const sp of slidePaths) {
  ffmpegArgs.push('-i', sp);
}
if (audioFile) {
  ffmpegArgs.push('-i', audioFile);
}

// Cinematic Option 1 motion: gentle Ken Burns zoom + dynamic slide transitions + animated progress bar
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
    '192k',
    '-shortest'
  );
}
ffmpegArgs.push('-c:v', 'libx264', '-r', '30', '-movflags', '+faststart', outputVideoPath);

try {
  execFileSync(ffmpegBin, ffmpegArgs, { stdio: 'inherit' });
  console.log(`Generated reel at: ${outputVideoPath}`);
} finally {
  for (const sp of slidePaths) {
    fs.rmSync(sp, { force: true });
  }
}
