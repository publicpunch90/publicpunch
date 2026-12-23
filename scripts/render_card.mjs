import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const dataPath = path.resolve('data/sample_data.json');
const templatePath = path.resolve('templates/go_card.html');
const outputDir = path.resolve('output');
const outputPath = path.join(outputDir, 'card.png');

fs.mkdirSync(outputDir, { recursive: true });

const cardData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
const htmlContent = fs.readFileSync(templatePath, 'utf-8');

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1080, height: 1350 },
  deviceScaleFactor: 1
});

await page.setContent(htmlContent, { waitUntil: 'networkidle' });

await page.evaluate((data) => {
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
  return document.fonts.ready;
}, cardData);

await page.screenshot({ path: outputPath, type: 'png' });
await browser.close();

console.log(`Generated card at: ${outputPath}`);
