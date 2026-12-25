import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { fetchStrictBackgroundImage } from './lib/image_pipeline.mjs';
import { pickLayoutVariant } from './lib/reel_script.mjs';

const useSample = process.argv.includes('--sample');
const latestPath = path.resolve('data/latest_go.json');
const samplePath = path.resolve('data/sample_data.json');
const bgPngPath = path.resolve('data/bg_image.png');
const bgJpgPath = path.resolve('data/bg_image.jpg');
const templatePath = path.resolve('templates/go_card.html');
const outputDir = path.resolve('output');
const outputPath = path.join(outputDir, 'card.png');

fs.mkdirSync(outputDir, { recursive: true });
fs.rmSync(outputPath, { force: true });

const dataPath = useSample ? samplePath : latestPath;
if (!fs.existsSync(dataPath)) {
  console.log(`Skipping render: ${dataPath} not found.`);
  process.exit(0);
}

const cardData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));

// Automatically fetch a free city/town photo from Wikipedia/Wikimedia if no local bg exists
let activeBgPath = fs.existsSync(bgPngPath)
  ? bgPngPath
  : fs.existsSync(bgJpgPath)
    ? bgJpgPath
    : null;

let bgCredit = cardData.bg_credit || '';
if (!activeBgPath && !cardData.bg_checked && (cardData.bg_queries?.length || cardData.city)) {
  const bgMeta = await fetchStrictBackgroundImage(
    cardData.bg_queries?.length ? cardData.bg_queries : [cardData.city],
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

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1080, height: 1350 },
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

    const layoutVariant = data.layout_variant || 'taxpayer_receipt';
    document.body.classList.add(`layout-${layoutVariant}`);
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
    setText('disclaimer', data.disclaimer_te || data.disclaimer, true);
    setText('bg_credit', bgUri ? credit : '', true);

    const chartBlock = document.getElementById('chart-block');
    const bars = Array.isArray(data.chart_bars)
      ? data.chart_bars.filter((b) => b && b.label && Number.isFinite(Number(b.value)))
      : [];
    if (chartBlock && bars.length > 0) {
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
        bgLayer.classList.add('illustrated-bg');
      }
    }
    return document.fonts.ready;
  },
  { data: { ...cardData, layout_variant: cardData.layout_variant || pickLayoutVariant(cardData) }, bgUri: bgDataUri, credit: bgCredit }
);

// Auto-fit: if long Telugu copy pushes footer past 1350px, step down to compact / ultra-compact layout
const measureIssues = () =>
  page.evaluate(() => {
    const issues = [];
    const checkIds = ['badge', 'date', 'hook_te', 'headline_te', 'summary_te', 'amount_display'];
    for (const id of checkIds) {
      const el = document.getElementById(id);
      if (!el || getComputedStyle(el).display === 'none' || !el.textContent.trim()) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        issues.push(`Element #${id} has zero visible size.`);
      }
      if (rect.bottom > 1350 || rect.right > 1080 || rect.top < 0 || rect.left < 0) {
        issues.push(`Element #${id} overflows card bounds (${Math.round(rect.left)},${Math.round(rect.top)}..${Math.round(rect.right)},${Math.round(rect.bottom)}).`);
      }
    }
    return issues;
  });

let layoutIssues = await measureIssues();
for (const mode of ['compact', 'ultra-compact']) {
  if (layoutIssues.length === 0) break;
  await page.evaluate((cls) => document.body.classList.add(cls), mode);
  layoutIssues = await measureIssues();
}

if (layoutIssues.length > 0) {
  await browser.close();
  console.error(`Card layout check failed: ${layoutIssues.join(' | ')}`);
  process.exit(1);
}

await page.screenshot({ path: outputPath, type: 'png' });
await browser.close();

console.log(`Generated card at: ${outputPath}`);
