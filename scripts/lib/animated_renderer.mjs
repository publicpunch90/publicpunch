import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { validateSceneData } from './scene_selector.mjs';
import { sendOpsAlert } from './ops_alert.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SCENE_HTML_PATH = path.resolve(__dirname, '../../templates/animated/scene.html');

/** Check luminance range (YMAX - YMIN) of an image/JPEG buffer to catch solid/blank frames. */
export function checkFrameNotBlank(filePath, ffprobeBin = 'ffprobe', minRange = 8) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size < 1500) {
    return { ok: false, reason: `Frame file missing or too small (${filePath}).` };
  }
  const safePath = filePath.replace(/\\/g, '/').replace(/:/g, '\\:');
  const res = spawnSync(
    ffprobeBin,
    [
      '-v', 'error',
      '-f', 'lavfi',
      '-i', `movie=${safePath},signalstats`,
      '-show_entries', 'frame_tags=lavfi.signalstats.YMIN,lavfi.signalstats.YMAX',
      '-of', 'default=noprint_wrappers=1:nokey=1'
    ],
    { encoding: 'utf-8' }
  );
  if (res.status !== 0) {
    return { ok: true, skipped: true };
  }
  const nums = (res.stdout || '').trim().split(/\s+/).map(Number).filter(Number.isFinite);
  if (nums.length >= 2) {
    const range = Math.abs(nums[1] - nums[0]);
    if (range < minRange) {
      return { ok: false, range, reason: `Blank/solid frame detected (luma range ${range} < ${minRange}).` };
    }
    return { ok: true, range };
  }
  return { ok: true };
}

/**
 * Render a single animated scene to an MP4 at 30 fps using Playwright + FFmpeg image2pipe.
 * Returns { ok, videoPath, durationSec, frames, elapsedSec, overflows, motionDiff, reason }.
 */
export async function renderAnimatedSceneClip({
  page,
  scene,
  data,
  cues = {},
  width = 1920,
  height = 1080,
  durationSec = 6,
  fps = 30,
  outPath,
  transition = 'circle_iris',
  prevScene = null,
  prevData = null,
  prevDuration = 6,
  ffmpegBin = 'ffmpeg',
  ffprobeBin = 'ffprobe',
  jpegQuality = 0.86,
  crf = 20,
  preset = 'veryfast',
  showProgress = true,
  allowForceError = false
}) {
  if (allowForceError) {
    return { ok: false, reason: 'Forced animation failure (test mode).' };
  }

  const dataCheck = validateSceneData(scene, data);
  if (!dataCheck.ok) {
    return { ok: false, reason: dataCheck.reason };
  }

  const safeDur = Math.max(0.5, Number(durationSec) || 6);
  const totalFrames = Math.max(1, Math.round(safeDur * fps));
  const startMs = Date.now();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpOut = `${outPath}.tmp.mp4`;
  fs.rmSync(tmpOut, { force: true });

  const cfgRes = await page.evaluate(
    (cfg) => window.configureScene(cfg),
    { scene, width, height, duration: safeDur, data, cues, transition, prevScene, prevData, prevDuration, showProgress }
  );
  if (!cfgRes || !cfgRes.ok) {
    return { ok: false, reason: `Scene "${scene}" not registered in scene.html.` };
  }

  let ff;
  let sampleFirstB64 = null;
  let sampleMidB64 = null;
  let sampleLateB64 = null;
  const midFrame = Math.floor(totalFrames / 2);
  const lateFrame = Math.max(0, totalFrames - 1);

  try {
    ff = spawn(
      ffmpegBin,
      [
        '-y', '-loglevel', 'error',
        '-f', 'image2pipe',
        '-framerate', String(fps),
        '-c:v', 'mjpeg',
        '-i', '-',
        '-c:v', 'libx264',
        '-crf', String(crf),
        '-preset', preset,
        '-pix_fmt', 'yuv420p',
        '-r', String(fps),
        '-movflags', '+faststart',
        tmpOut
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] }
    );

    const ffExit = new Promise((resolve, reject) => {
      ff.on('error', reject);
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    });

    for (let i = 0; i < totalFrames; i++) {
      const b64 = await page.evaluate(
        ({ tv, q }) => {
          window.draw(tv);
          return window.captureFrameJpegBase64(q);
        },
        { tv: i / fps, q: jpegQuality }
      );
      if (i === 0) sampleFirstB64 = b64;
      if (i === midFrame) sampleMidB64 = b64;
      if (i === lateFrame) sampleLateB64 = b64;

      const buf = Buffer.from(b64, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
    }

    ff.stdin.end();
    await ffExit;

    // Validate output exists & non-empty
    if (!fs.existsSync(tmpOut) || fs.statSync(tmpOut).size < 2000) {
      fs.rmSync(tmpOut, { force: true });
      return { ok: false, reason: `Encoded MP4 missing or too small for scene "${scene}".` };
    }

    // Blank frame check on mid frame
    const probeJpg = `${outPath}.mid.jpg`;
    fs.writeFileSync(probeJpg, Buffer.from(sampleMidB64 || sampleFirstB64 || '', 'base64'));
    const blankCheck = checkFrameNotBlank(probeJpg, ffprobeBin);
    fs.rmSync(probeJpg, { force: true });
    if (!blankCheck.ok) {
      fs.rmSync(tmpOut, { force: true });
      return { ok: false, reason: blankCheck.reason };
    }

    const overflows = await page.evaluate(() => window.getOverflowReport());
    const hasMotion = Boolean(sampleFirstB64 && sampleLateB64 && sampleFirstB64 !== sampleLateB64);

    fs.renameSync(tmpOut, outPath);
    return {
      ok: true,
      videoPath: outPath,
      durationSec: safeDur,
      frames: totalFrames,
      elapsedSec: (Date.now() - startMs) / 1000,
      overflows: overflows || [],
      hasMotion
    };
  } catch (err) {
    if (ff && !ff.killed) ff.kill('SIGKILL');
    fs.rmSync(tmpOut, { force: true });
    return { ok: false, reason: err.message || 'Unknown render error' };
  }
}

/**
 * Render a list of scenes to individual MP4 clips (reusing Chromium pages across scenes),
 * falling back to the legacy HTML slide + sending a Telegram alert if ANY single scene fails.
 */
export async function renderScenesWithFallback({
  sceneSpecs = [], // [{ index, scene, data, cues, durationSec, transition, chapter }]
  width = 1920,
  height = 1080,
  fps = 30,
  outDir,
  ffmpegBin = 'ffmpeg',
  ffprobeBin = 'ffprobe',
  workers = 2,
  jpegQuality = 0.86,
  crf = 20,
  preset = 'veryfast',
  renderFallbackSlide, // async (spec, segOutPath) => boolean
  alertFn = sendOpsAlert
}) {
  fs.mkdirSync(outDir, { recursive: true });
  const results = new Array(sceneSpecs.length);
  const pageCount = Math.max(1, Math.min(workers, sceneSpecs.length || 1));

  const browser = await chromium.launch({ headless: true });
  const pages = [];
  const pageErrors = new WeakMap();

  try {
    for (let w = 0; w < pageCount; w++) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      pageErrors.set(page, []);
      page.on('pageerror', (e) => pageErrors.get(page).push(e.message));
      await page.goto('file://' + SCENE_HTML_PATH);
      await page.evaluate(() => window.ready);
      pages.push(page);
    }

    let nextIdx = 0;
    const runWorker = async (page) => {
      while (true) {
        const i = nextIdx++;
        if (i >= sceneSpecs.length) break;
        const spec = sceneSpecs[i];
        const prev = i > 0 ? sceneSpecs[i - 1] : null;
        const segPath = path.join(outDir, `scene_${i + 1}.mp4`);
        pageErrors.get(page).length = 0;

        let res = await renderAnimatedSceneClip({
          page,
          scene: spec.scene,
          data: spec.data,
          cues: spec.cues || {},
          width,
          height,
          durationSec: spec.durationSec,
          fps,
          outPath: segPath,
          transition: spec.transition || 'circle_iris',
          prevScene: prev ? prev.scene : null,
          prevData: prev ? prev.data : null,
          prevDuration: prev ? prev.durationSec : 6,
          ffmpegBin,
          ffprobeBin,
          jpegQuality,
          crf,
          preset,
          allowForceError: Boolean(spec.forceFail)
        });

        const errs = pageErrors.get(page);
        if (res.ok && errs.length > 0) {
          res = { ok: false, reason: `Page JS error in scene "${spec.scene}": ${errs.join('; ')}` };
        }

        if (res.ok) {
          results[i] = { ...res, index: i, scene: spec.scene, usedFallback: false };
        } else {
          const alertMsg = `⚠️ Animation failed for scene ${i + 1} (${spec.scene}): ${res.reason}. Falling back to text slide.`;
          console.log(alertMsg);
          if (alertFn) await alertFn(alertMsg);

          if (typeof renderFallbackSlide === 'function') {
            const fbOk = await renderFallbackSlide(spec, segPath);
            if (!fbOk || !fs.existsSync(segPath)) {
              throw new Error(`Both animation and fallback slide failed for scene ${i + 1} (${spec.scene}): ${res.reason}`);
            }
            results[i] = {
              ok: true,
              index: i,
              scene: spec.scene,
              videoPath: segPath,
              durationSec: spec.durationSec,
              usedFallback: true,
              fallbackReason: res.reason,
              overflows: []
            };
          } else {
            throw new Error(`Animation failed for scene ${i + 1} (${spec.scene}) with no fallback configured: ${res.reason}`);
          }
        }
      }
    };

    await Promise.all(pages.map((p) => runWorker(p)));
  } finally {
    await browser.close();
  }

  return results;
}

/** Concatenate per-scene 30fps MP4 clips cleanly using ffmpeg concat demuxer. */
export function concatSceneClips(clipPaths = [], outMp4, ffmpegBin = 'ffmpeg') {
  if (!clipPaths.length) throw new Error('No scene clips to concatenate.');
  const listPath = `${outMp4}.concat.txt`;
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  fs.writeFileSync(listPath, clipPaths.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  execFileSync(
    ffmpegBin,
    ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', outMp4],
    { stdio: 'inherit' }
  );
  fs.rmSync(listPath, { force: true });
  return outMp4;
}

/** Capture a single PNG frame of any scene at time t (used for samples & QA). */
export async function captureSceneStillPng({ scene, data, cues = {}, width = 1920, height = 1080, durationSec = 6, atSec = 3.2, outPath, page = null }) {
  const ownsBrowser = !page;
  let browser = null;
  let activePage = page;
  try {
    if (ownsBrowser) {
      browser = await chromium.launch({ headless: true });
      activePage = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await activePage.goto('file://' + SCENE_HTML_PATH);
      await activePage.evaluate(() => window.ready);
    }
    await activePage.evaluate(
      (cfg) => window.configureScene(cfg),
      { scene, width, height, duration: durationSec, data, cues }
    );
    await activePage.evaluate((tv) => window.draw(tv), atSec);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    await activePage.screenshot({ path: outPath, type: 'png' });
    const overflows = await activePage.evaluate(() => window.getOverflowReport());
    return { ok: true, outPath, overflows: overflows || [] };
  } finally {
    if (browser) await browser.close();
  }
}
