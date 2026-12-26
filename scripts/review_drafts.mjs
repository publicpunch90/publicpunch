import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import {
  validateQueueSchema,
  checkClaimsGroundScript,
  checkScriptPolicy,
  buildEpisodeFromQueuedScript
} from './lib/script_queue.mjs';
import { validateAvvaScript } from './lib/avva_lekka.mjs';
import { validateSceneData, buildSceneData } from './lib/scene_selector.mjs';
import { configureSceneWithPhotos } from './lib/subject_shots.mjs';

const DRAFTS_DIR = path.resolve('content/drafts');
const REVIEW_DIR = path.resolve('output/review');
const SCENE_HTML = path.resolve('templates/animated/scene.html');
const WIDTH = 1080;
const HEIGHT = 1920;
const DURATION = 4.5;

const onlyIds = process.argv.slice(2).filter(Boolean);

fs.mkdirSync(REVIEW_DIR, { recursive: true });

const files = fs
  .readdirSync(DRAFTS_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();

if (files.length === 0) {
  console.error('No draft scripts found in content/drafts/');
  process.exit(1);
}

const report = [];
const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  let pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(`file://${SCENE_HTML}`);
  await page.evaluate(() => window.ready);

  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(DRAFTS_DIR, file), 'utf-8'));
    if (onlyIds.length > 0 && !onlyIds.includes(raw.id) && !onlyIds.includes(file)) continue;

    const reasons = [];
    const schemaRes = validateQueueSchema(raw);
    if (!schemaRes.ok) reasons.push(`schema: ${schemaRes.errors.join('; ')}`);

    const avvaRes = validateAvvaScript(raw);
    if (!avvaRes.ok) reasons.push(`avva: ${avvaRes.errors.join('; ')}`);

    const claimRes = checkClaimsGroundScript(raw);
    if (!claimRes.ok) reasons.push(`claims: ${claimRes.reason || (claimRes.errors || []).join('; ') || JSON.stringify(claimRes)}`);

    const policyRes = checkScriptPolicy(raw, []);
    if (!policyRes.ok) reasons.push(`policy: ${policyRes.reason || (policyRes.errors || []).join('; ') || JSON.stringify(policyRes)}`);

    const scriptDir = path.join(REVIEW_DIR, raw.id);
    fs.mkdirSync(scriptDir, { recursive: true });

    const sceneImages = [];
    const sceneDetails = [];
    let builtEpisode = null;

    if (schemaRes.ok && avvaRes.ok) {
      builtEpisode = buildEpisodeFromQueuedScript(raw);
      const chapters = builtEpisode.chapters || [];

      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i];
        const sceneName = ch.scene;
        const data = buildSceneData(sceneName, ch, builtEpisode);
        const dataCheck = validateSceneData(sceneName, data);
        if (!dataCheck.ok) {
          reasons.push(`scene[${i + 1}:${sceneName}]: invalid data (${dataCheck.reason})`);
        }

        pageErrors = [];
        const cfgRes = await configureSceneWithPhotos(page, { scene: sceneName, width: WIDTH, height: HEIGHT, duration: DURATION, data });
        if (!cfgRes.ok) {
          reasons.push(`scene[${i + 1}:${sceneName}]: unknown scene`);
          continue;
        }

        // Render settled frame (t = 2.6s) + check t = 0.05s on scene 0 (hook visibility)
        const captureT = sceneName === 'avva_slate' ? 3.2 : 2.6;
        if (i === 0) {
          await page.evaluate(() => window.draw(0.05));
          const hookPng = path.join(scriptDir, `scene_0_hook_frame0.png`);
          await page.screenshot({ path: hookPng });
          const hookBytes = fs.statSync(hookPng).size;
          if (hookBytes < 10000) {
            reasons.push(`scene[1:${sceneName}]: hook frame 0 looks blank (${hookBytes} bytes)`);
          }
        }

        await page.evaluate((tv) => window.draw(tv), captureT);
        const outPng = path.join(scriptDir, `scene_${i + 1}_${sceneName}.png`);
        await page.screenshot({ path: outPng });
        const sizeBytes = fs.statSync(outPng).size;
        const overflows = await page.evaluate(() => window.getOverflowReport());

        if (pageErrors.length > 0) {
          reasons.push(`scene[${i + 1}:${sceneName}]: pageerror (${pageErrors.join(' | ')})`);
        }
        if (sizeBytes < 10000) {
          reasons.push(`scene[${i + 1}:${sceneName}]: blank/tiny frame (${sizeBytes} bytes)`);
        }
        if (overflows.length > 0) {
          reasons.push(`scene[${i + 1}:${sceneName}]: ${overflows.length} overflow(s)`);
        }

        sceneImages.push(outPng);
        sceneDetails.push({
          index: i + 1,
          scene: sceneName,
          bytes: sizeBytes,
          overflows: overflows.length,
          overflowSamples: overflows.slice(0, 3),
          file: path.relative(REVIEW_DIR, outPng)
        });
      }
    }

    // Build horizontal contact sheet (360x640 per tile)
    let contactSheet = '';
    if (sceneImages.length > 0) {
      contactSheet = path.join(REVIEW_DIR, `${raw.id}_sheet.png`);
      const inputs = sceneImages.flatMap((p) => ['-i', p]);
      const filterParts = sceneImages.map((_, idx) => `[${idx}:v]scale=360:640[v${idx}]`);
      const hstackIn = sceneImages.map((_, idx) => `[v${idx}]`).join('');
      const filter = `${filterParts.join(';')};${hstackIn}hstack=inputs=${sceneImages.length}[out]`;
      execFileSync(
        'ffmpeg',
        ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filter, '-map', '[out]', contactSheet],
        { stdio: 'inherit' }
      );
    }

    const status = reasons.length === 0 ? 'PASS' : 'FAIL';
    report.push({
      file,
      id: raw.id,
      series: raw.series,
      setting: raw.setting,
      mood: raw.mood || 'normal',
      status,
      reasons,
      sceneCount: sceneDetails.length,
      scenes: sceneDetails,
      contactSheet: contactSheet ? path.relative(REVIEW_DIR, contactSheet) : null
    });

    console.log(`[${status}] ${raw.id} (${raw.series} | ${raw.setting} | mood=${raw.mood || 'normal'}) — ${sceneDetails.length} scenes${reasons.length ? ' | ' + reasons.join(' ; ') : ''}`);
  }
} finally {
  await browser.close();
}

const reportPath = path.join(REVIEW_DIR, 'review_report.json');
fs.writeFileSync(reportPath, `${JSON.stringify({ generated_at: new Date().toISOString(), total: report.length, passed: report.filter((r) => r.status === 'PASS').length, failed: report.filter((r) => r.status === 'FAIL').length, results: report }, null, 2)}\n`);
console.log(`\nSaved review report -> ${reportPath}`);
console.log(`Passed: ${report.filter((r) => r.status === 'PASS').length}/${report.length}`);
