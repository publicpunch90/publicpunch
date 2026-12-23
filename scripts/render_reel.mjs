import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { fetchCityBackground } from './fetch_city_bg.mjs';

const useSample = process.argv.includes('--sample');
const latestPath = path.resolve('data/latest_go.json');
const samplePath = path.resolve('data/sample_data.json');
const bgPngPath = path.resolve('data/bg_image.png');
const bgJpgPath = path.resolve('data/bg_image.jpg');
const templatePath = path.resolve('templates/go_reel.html');
const outputDir = path.resolve('output');
const outputVideoPath = path.join(outputDir, 'reel.mp4');
const voicePath = path.join(outputDir, 'reel_voice.mp3');

fs.mkdirSync(outputDir, { recursive: true });
fs.rmSync(outputVideoPath, { force: true });
fs.rmSync(voicePath, { force: true });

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

/** Generate optional Telugu voiceover via edge-tts if installed on PATH. */
function generateVoiceover(data) {
  const probe = spawnSync('edge-tts', ['--version'], { stdio: 'ignore' });
  if (probe.status !== 0) {
    console.log('edge-tts not found; rendering silent reel video.');
    return null;
  }

  const scriptText = [
    data.hook_te || 'మీకు తెలుసా?',
    data.headline_te || data.headline_en || '',
    data.amount_display
      ? `మొత్తం విలువ ${data.amount_display}.`
      : '',
    data.summary_te || '',
    'మరిన్ని ప్రభుత్వ నిధుల వాస్తవాల కోసం, పబ్లిక్ పంచ్ ను ఫాలో అవ్వండి.'
  ]
    .filter(Boolean)
    .join(' ... ');

  const voice = process.env.REEL_VOICE || 'te-IN-MohanNeural';
  const pitch = process.env.REEL_PITCH || '-10Hz';
  const rate = process.env.REEL_RATE || '-5%';
  const result = spawnSync(
    'edge-tts',
    ['--voice', voice, `--pitch=${pitch}`, `--rate=${rate}`, '--text', scriptText, '--write-media', voicePath],
    { stdio: 'inherit' }
  );

  return result.status === 0 && fs.existsSync(voicePath) ? voicePath : null;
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

if (!activeBgPath && cardData.city) {
  activeBgPath = await fetchCityBackground(cardData.city, bgJpgPath);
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
    ({ data, bgUri }) => {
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

      const bgLayer = document.getElementById('bg-layer');
      if (bgLayer && bgUri) {
        bgLayer.style.backgroundImage = `url("${bgUri}")`;
      }
      return document.fonts.ready;
    },
    { data: cardData, bgUri: bgDataUri }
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

const audioFile = generateVoiceover(cardData);
const totalSeconds = Math.max(12, getDurationSeconds(ffmpegBin, audioFile));
const perSlide = (totalSeconds / slidePaths.length).toFixed(2);
const fadeDur = 0.4;
const step = Number(perSlide) - fadeDur;

const ffmpegArgs = ['-y'];
for (const sp of slidePaths) {
  ffmpegArgs.push('-loop', '1', '-t', perSlide, '-i', sp);
}
if (audioFile) {
  ffmpegArgs.push('-i', audioFile);
}

const filterParts = [
  `[0:v][1:v]xfade=transition=fade:duration=${fadeDur}:offset=${step.toFixed(2)}[v1]`,
  `[v1][2:v]xfade=transition=fade:duration=${fadeDur}:offset=${(step * 2).toFixed(2)}[v2]`,
  `[v2][3:v]xfade=transition=fade:duration=${fadeDur}:offset=${(step * 3).toFixed(2)},format=yuv420p[vout]`
];

ffmpegArgs.push('-filter_complex', filterParts.join(';'), '-map', '[vout]');
if (audioFile) {
  ffmpegArgs.push(
    '-map',
    '4:a',
    '-af',
    'equalizer=f=120:width_type=o:width=1.5:g=5,acompressor=threshold=-16dB:ratio=2.5:makeup=2dB',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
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
