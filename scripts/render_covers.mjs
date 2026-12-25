import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildCoverDataFromPayload, validateCoverRules } from './lib/cover_meta.mjs';

const LONG_TEMPLATE = path.resolve('templates/long_thumbnail.html');
const VERT_TEMPLATE = path.resolve('templates/vertical_cover.html');
const LATEST_PATH = path.resolve('data/latest_go.json');
const BG_JPG = path.resolve('data/bg_image.jpg');
const BG_PNG = path.resolve('data/bg_image.png');
const OUT_COVER = path.resolve('output/cover.png');
const SAMPLES_DIR = path.resolve('output/thumbnails');

/** Render a single 1280x720 long thumbnail PNG. */
export async function renderLongThumbnail(page, cover, bgUri, outPath) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(fs.readFileSync(LONG_TEMPLATE, 'utf-8'), { waitUntil: 'networkidle' });
  await page.evaluate(
    ({ c, uri }) => {
      if (c.accent) document.documentElement.style.setProperty('--accent1', c.accent);
      if (c.accent2) document.documentElement.style.setProperty('--accent2', c.accent2);
      document.getElementById('town_pill').textContent = c.town || 'ఆంధ్రప్రదేశ్';
      document.getElementById('headline').textContent = c.headline || '';
      const impact = document.getElementById('impact_banner');
      if (impact) impact.textContent = c.impact_text || '';

      if (c.mode === 'number_contrast' && c.big_num) {
        const row = document.getElementById('contrast_row');
        row.classList.add('active');
        document.getElementById('big_num').textContent = c.big_num;
        if (c.left_tag) document.getElementById('left_tag').textContent = c.left_tag;
        if (c.contrast_num) {
          document.getElementById('small_num').textContent = c.contrast_num;
          if (c.right_tag) document.getElementById('right_tag').textContent = c.right_tag;
        } else {
          document.getElementById('vs_label').style.display = 'none';
          const rightPanel = document.querySelector('.panel-right');
          if (rightPanel) rightPanel.style.display = 'none';
        }
      } else if (c.mode === 'abc_boxes' && Array.isArray(c.boxes)) {
        const row = document.getElementById('abc_row');
        row.classList.add('active');
        for (const label of c.boxes.slice(0, 3)) {
          const b = document.createElement('div');
          b.className = 'abc-box';
          b.textContent = label;
          row.appendChild(b);
        }
      }

      const bg = document.getElementById('bg-layer');
      if (uri && c.allow_portrait !== false) {
        bg.style.backgroundImage = `url("${uri}")`;
      } else {
        bg.classList.add('illustrated-bg');
      }
      return document.fonts.ready;
    },
    { c: cover, uri: bgUri }
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, type: 'png' });
}

/** Render a single 1080x1920 vertical Reel/Short cover (text strictly inside center 1080x1080 square). */
export async function renderVerticalCover(page, cover, bgUri, outPath) {
  await page.setViewportSize({ width: 1080, height: 1920 });
  await page.setContent(fs.readFileSync(VERT_TEMPLATE, 'utf-8'), { waitUntil: 'networkidle' });
  await page.evaluate(
    ({ c, uri }) => {
      if (c.accent) document.documentElement.style.setProperty('--accent1', c.accent);
      if (c.accent2) document.documentElement.style.setProperty('--accent2', c.accent2);
      document.getElementById('town_pill').textContent = c.town || 'ఆంధ్రప్రదేశ్';
      document.getElementById('headline').textContent = c.headline || '';
      const impact = document.getElementById('impact_banner');
      if (impact) impact.textContent = c.impact_text || (c.contrast_num ? 'అసలు లెక్క!' : '');

      if (c.mode === 'number_contrast' && c.big_num) {
        const stack = document.getElementById('contrast_stack');
        stack.classList.add('active');
        document.getElementById('big_num').textContent = c.big_num;
        if (c.left_tag) document.getElementById('left_tag').textContent = c.left_tag;
        if (c.contrast_num) {
          document.getElementById('small_num').textContent = c.contrast_num;
          if (c.right_tag) document.getElementById('right_tag').textContent = c.right_tag;
        } else {
          document.getElementById('vs_label').style.display = 'none';
          const rightPanel = document.querySelector('.panel-right');
          if (rightPanel) rightPanel.style.display = 'none';
        }
      } else if (c.mode === 'abc_boxes' && Array.isArray(c.boxes)) {
        const stack = document.getElementById('abc_stack');
        stack.classList.add('active');
        for (const label of c.boxes.slice(0, 3)) {
          const b = document.createElement('div');
          b.className = 'abc-box';
          b.textContent = label;
          stack.appendChild(b);
        }
      }

      const bg = document.getElementById('bg-layer');
      if (uri && c.allow_portrait !== false) {
        bg.style.backgroundImage = `url("${uri}")`;
      } else {
        bg.classList.add('illustrated-bg');
      }
      return document.fonts.ready;
    },
    { c: cover, uri: bgUri }
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, type: 'png' });
}

async function renderSamples() {
  fs.mkdirSync(SAMPLES_DIR, { recursive: true });
  const existingBg = fs.existsSync(path.resolve('data/bg_image_long.jpg'))
    ? `data:image/jpeg;base64,${fs.readFileSync(path.resolve('data/bg_image_long.jpg')).toString('base64')}`
    : '';

  const samples = [
    {
      kind: 'long',
      file: '1_long_pay_contrast.png',
      cover: {
        mode: 'number_contrast',
        town: 'ఆంధ్రప్రదేశ్',
        headline: '95 రెట్లు జీతాల తేడా',
        big_num: '₹2.86L',
        contrast_num: '₹3,000',
        accent: '#FFD166',
        accent2: '#FF6B6B',
        allow_portrait: false
      },
      title_te: 'ఎంపీ vs సర్పంచ్: ఏపీలో ఎవరికి ఎంత జీతం?'
    },
    {
      kind: 'long',
      file: '2_long_budget_contrast.png',
      cover: {
        mode: 'number_contrast',
        town: 'ఆంధ్రప్రదేశ్',
        headline: 'ప్రతి ₹100 లో అప్పులే ఎక్కువ',
        big_num: '₹17.89',
        contrast_num: '₹16.65',
        accent: '#38BDF8',
        accent2: '#FFD166',
        allow_portrait: false
      },
      title_te: 'ఏపీ బడ్జెట్ 2026–27: ప్రతి ₹100 లెక్క'
    },
    {
      kind: 'vertical',
      file: '3_vertical_number_contrast.png',
      cover: {
        mode: 'number_contrast',
        town: 'కర్నూలు',
        headline: 'ఎంపీ జీతం vs సర్పంచ్',
        big_num: '₹2.86L',
        contrast_num: '₹3,000',
        accent: '#FFD166',
        accent2: '#FF6B6B',
        allow_portrait: false
      },
      title_te: 'కర్నూలు ఎంపీ జీతభత్యాలు ఎంత?'
    },
    {
      kind: 'vertical',
      file: '4_vertical_landmark_photo.png',
      cover: {
        mode: 'landmark_photo',
        town: 'కర్నూలు',
        headline: 'నిజమా లేక అబద్ధమా?',
        accent: '#FFD166',
        accent2: '#2ECC71'
      },
      title_te: 'కొండారెడ్డి బురుజు గురించి ఇది నిజమా?'
    },
    {
      kind: 'vertical',
      file: '5_vertical_abc_boxes.png',
      cover: {
        mode: 'abc_boxes',
        town: 'కర్నూలు',
        headline: 'ఒక కోటి ఏ పని?',
        boxes: ['A రోడ్లు', 'B నీరు', 'C స్కూళ్లు'],
        accent: '#FFD166',
        accent2: '#2ECC71',
        allow_portrait: false
      },
      title_te: 'కర్నూలులో ఒక కోటి ఏ పనికి?'
    }
  ];

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const s of samples) {
      const check = validateCoverRules(s.cover, s.title_te);
      if (!check.ok) throw new Error(`Sample ${s.file} failed rules: ${check.errors.join(' | ')}`);
      const out = path.join(SAMPLES_DIR, s.file);
      if (s.kind === 'long') {
        await renderLongThumbnail(page, s.cover, '', out);
      } else {
        await renderVerticalCover(page, s.cover, existingBg, out);
      }
      console.log(`Rendered sample: ${out}`);
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  if (process.argv.includes('--samples')) {
    await renderSamples();
    return;
  }
  if (!fs.existsSync(LATEST_PATH)) {
    console.log('Skipping cover render: data/latest_go.json not found.');
    return;
  }
  const data = JSON.parse(fs.readFileSync(LATEST_PATH, 'utf-8'));
  const cover = buildCoverDataFromPayload(data);
  const bgPath = fs.existsSync(BG_PNG) ? BG_PNG : fs.existsSync(BG_JPG) ? BG_JPG : null;
  const bgMime = bgPath?.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const bgUri =
    bgPath && cover.allow_portrait !== false
      ? `data:${bgMime};base64,${fs.readFileSync(bgPath).toString('base64')}`
      : '';

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    await renderVerticalCover(page, cover, bgUri, OUT_COVER);
    console.log(`Generated vertical cover: ${OUT_COVER} (${cover.mode})`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1]?.endsWith('render_covers.mjs')) {
  await main();
}
