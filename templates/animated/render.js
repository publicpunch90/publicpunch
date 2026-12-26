import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { configureSceneWithPhotos } from '../../scripts/lib/subject_shots.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getArg(name, fallback = '') {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1] !== undefined) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return fallback;
}

const sceneName = getArg('scene', 'big_number');
const sizeArg = getArg('size', '1920x1080');
const [width, height] = sizeArg.split('x').map(Number);
const duration = Math.max(0.5, Number(getArg('duration', '5')) || 5);
const fps = Math.max(1, Number(getArg('fps', '30')) || 30);
const outPath = path.resolve(getArg('out', 'v.mp4'));
const dataArg = getArg('data', '{}');
const data = fs.existsSync(dataArg) ? JSON.parse(fs.readFileSync(dataArg, 'utf-8')) : JSON.parse(dataArg);
const snapshotTimes = process.argv.slice(2).filter((a) => /^\d+(\.\d+)?$/.test(a)).map(Number);

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('[scene pageerror]', e.message));
  await page.goto('file://' + path.join(__dirname, 'scene.html'));
  await page.evaluate(() => window.ready);
  const cfgRes = await configureSceneWithPhotos(page, { scene: sceneName, width, height, duration, data });
  if (!cfgRes.ok) throw new Error(`Unknown scene: ${sceneName}`);

  if (snapshotTimes.length > 0) {
    for (const t of snapshotTimes) {
      await page.evaluate((tv) => window.draw(tv), t);
      const b64 = await page.evaluate(() => window.captureFrameJpegBase64(0.88));
      fs.writeFileSync(`f${t}.jpg`, Buffer.from(b64, 'base64'));
    }
  } else {
    const startMs = Date.now();
    const tmpOut = `${outPath}.tmp.mp4`;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const ff = spawn(
      'ffmpeg',
      [
        '-y', '-loglevel', 'error',
        '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
        '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart', tmpOut
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] }
    );
    const totalFrames = Math.round(duration * fps);
    for (let i = 0; i < totalFrames; i++) {
      const b64 = await page.evaluate((tv) => {
        window.draw(tv);
        return window.captureFrameJpegBase64(0.88);
      }, i / fps);
      if (!ff.stdin.write(Buffer.from(b64, 'base64'))) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
    }
    ff.stdin.end();
    await new Promise((resolve, reject) => ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`)))));
    fs.renameSync(tmpOut, outPath);
    const overflows = await page.evaluate(() => window.getOverflowReport());
    console.log(`Rendered ${sceneName} (${width}x${height}, ${duration}s @ ${fps}fps) in ${((Date.now() - startMs) / 1000).toFixed(2)}s -> ${outPath} (overflows=${overflows.length})`);
  }
} finally {
  await browser.close();
}
