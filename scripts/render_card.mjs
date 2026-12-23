import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { fetchRelevantBackground } from './fetch_city_bg.mjs';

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

await page.screenshot({ path: outputPath, type: 'png' });
await browser.close();

console.log(`Generated card at: ${outputPath}`);
