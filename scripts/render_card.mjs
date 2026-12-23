import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const latestPath = path.resolve('data/latest_go.json');
const samplePath = path.resolve('data/sample_data.json');
const bgImagePath = path.resolve('data/bg_image.png');
const dataPath = fs.existsSync(latestPath) ? latestPath : samplePath;
const templatePath = path.resolve('templates/go_card.html');
const outputDir = path.resolve('output');
const outputPath = path.join(outputDir, 'card.png');

fs.mkdirSync(outputDir, { recursive: true });

const cardData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
const bgDataUri = fs.existsSync(bgImagePath)
  ? `data:image/png;base64,${fs.readFileSync(bgImagePath).toString('base64')}`
  : '';
const htmlContent = fs.readFileSync(templatePath, 'utf-8');

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1080, height: 1350 },
  deviceScaleFactor: 1
});

await page.setContent(htmlContent, { waitUntil: 'networkidle' });

await page.evaluate(
  ({ data, bgUri }) => {
    const fields = [
      'badge',
      'date',
      'go_number',
      'department',
      'order_type',
      'amount_display',
      'headline_en',
      'summary_en',
      'summary_te',
      'source',
      'disclaimer'
    ];
    for (const key of fields) {
      const el = document.getElementById(key);
      if (el && data[key]) {
        el.textContent = data[key];
      }
    }
    const bgLayer = document.getElementById('bg-layer');
    if (bgLayer && bgUri) {
      bgLayer.style.backgroundImage = `url("${bgUri}")`;
    }
    return document.fonts.ready;
  },
  { data: cardData, bgUri: bgDataUri }
);

await page.screenshot({ path: outputPath, type: 'png' });
await browser.close();

console.log(`Generated card at: ${outputPath}`);
