import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { SCENE_HTML_PATH } from '../../scripts/lib/animated_renderer.mjs';
import { beatsOf, hardNumbers, wordStems } from './check.mjs';

export const CONCEPTS = Object.freeze(['number', 'pair', 'slice', 'missing', 'document', 'object']);
const PALETTES = ['red', 'navy', 'teal', 'amber', 'slate'];
const SIZES = { long: [1280, 720], short: [1080, 1920] };
// Only when the place in the story points to one clear thing. A random object would mislead.
const OBJECT_FOR = { school: 'school', bank: 'passbook', roadside: 'road', bus_stop: 'road', kitchen: 'plate' };
const wordCount = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;

/** Every word a viewer reads in one thumbnail. */
export const thumbText = (o) => [o.big, o.concept === 'pair' ? `${o.left?.label || ''} ${o.right?.label || ''}` : ''].join(' ').trim();

/**
 * Ideas for one video. The script's own cover_options come first.
 * Then only ideas the script can prove: its cover words, and an exact quote from a source.
 */
export function thumbnailOptions(script) {
  const options = [...(script.cover_options || [])];
  if (script.cover?.concept) options.unshift({ big: script.thumbnail_text, ...script.cover });
  const has = (c) => options.some((o) => o.concept === c);
  const add = (o) => { if (options.length < 3 && !has(o.concept)) options.push(o); };
  const big = String(script.thumbnail_text || '').trim();
  if (big) add({ concept: 'number', big, expression: script.cover?.expression || 'shocked' });
  const quoted = (script.claims || []).find((c) => c.source_quote && wordCount(c.source_quote) <= 14);
  if (quoted && big) add({ concept: 'document', big, quote: quoted.source_quote, source: quoted.source_label || new URL(quoted.source_url).hostname.replace(/^www\./, '') });
  const object = { phone: 'phone', coins: 'coins' }[script.cover?.prop] || OBJECT_FOR[script.setting];
  if (big && object) add({ concept: 'object', object, label: script.cover?.prop_label || '', big });
  return options.map((o, i) => ({ palette: PALETTES[i % PALETTES.length], ...o }));
}

/** Check one drawn thumbnail. report comes from the drawing, so sizes are real, not guessed. */
export function checkThumbnail(option, report, script, { recent = [] } = {}) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  const { W, H, texts } = report;
  const vertical = H > W;
  const unit = vertical ? W * 0.72 : H;
  const text = thumbText(option);
  const n = wordCount(text);

  const smallest = Math.min(...texts.map((t) => t.size));
  add('thumb_size', 'fix', smallest >= unit * 0.12, `Smallest words are ${Math.round((smallest / unit) * 100)}% of the picture height. Under 12% cannot be read on a phone. Use fewer words.`);
  add('thumb_words', n > 7 ? 'fix' : 'improve', n <= 5, `${n} words. Aim for 5 or fewer.`);

  const inBadge = !vertical && texts.some((t) => t.x1 > W * 0.85 && t.y1 > H * 0.85);
  add('thumb_badge', 'fix', !inBadge, 'Words sit where YouTube prints the video length, at the bottom right.');
  const edge = texts.some((t) => t.x0 < W * 0.03 || t.x1 > W * 0.97 || t.y0 < 0 || t.y1 > H);
  add('thumb_edge', 'fix', !edge, 'Words touch the edge of the picture.');
  if (vertical) add('thumb_crop', 'fix', texts.every((t) => t.y0 >= 150 && t.y1 <= H - 150), 'Words fall outside the area YouTube keeps when it crops a Shorts cover.');

  const script_ = beatsOf(script).flatMap((b) => [b.line, b.text]).concat((script.claims || []).flatMap((c) => [c.text, c.source_quote, String(c.value ?? '')])).join(' ');
  const known = new Set((script_.match(/\d[\d,.]*/g) || []).map((x) => x.replace(/[,.]+$/, '').replace(/,/g, '')));
  const shown = [text, option.quote].join(' ').match(/\d[\d,.]*/g) || [];
  const unproved = shown.filter((x) => !known.has(x.replace(/[,.]+$/, '').replace(/,/g, '')));
  add('thumb_truth', 'fix', !unproved.length, `Not found in the script or its sources: ${unproved.join(', ')}.`);
  if (option.concept === 'document') {
    const real = (script.claims || []).some((c) => c.source_quote && c.source_quote.includes(option.quote));
    add('thumb_quote', 'fix', real, 'The quoted words are not an exact source_quote in this script.');
  }
  if (option.concept === 'pair' && report.scale?.ratio) {
    add('thumb_scale', 'improve', report.scale.drawn >= report.scale.ratio * 0.8, 'The real difference is larger than the picture can show. Write the figure in words.');
  }

  const title = wordStems(script.title);
  const mine = [...wordStems(text)];
  const same = mine.filter((w) => title.has(w)).length;
  add('thumb_title', 'improve', !mine.length || same / mine.length < 0.5, 'Repeats the title. Use the space to add something the title does not say.');
  const twin = recent.find((r) => r.concept === option.concept && r.palette === option.palette);
  add('thumb_fresh', 'improve', !twin, `Looks like ${twin?.id}. Change the idea or the colour.`);
  add('thumb_exact', 'improve', option.concept === 'number' || !hardNumbers(text).length, 'Exact figures are hard to read at a glance. Round it, or give the figure the whole picture.');
  return items;
}

const SHEET = ({ title, cards }) => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:28px;background:#e9e9e9;font:600 20px "Noto Sans Telugu","Noto Sans",sans-serif;width:1500px;box-sizing:border-box}
.c{background:#fff;border-radius:14px;padding:20px;margin-bottom:22px;display:flex;gap:26px;align-items:flex-start}
.n{font-size:34px}.p{border-radius:10px;padding:14px;width:360px;box-sizing:content-box}.p img{border-radius:10px;display:block}
.w{background:#fff;border:1px solid #ddd;color:#0f0f0f}.d{background:#0f0f0f;color:#f1f1f1}.t{font-size:16px;margin-top:8px;line-height:1.35}
.i{position:relative;width:max-content}.b{position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.8);color:#fff;font-size:13px;padding:2px 5px;border-radius:4px}
</style>${cards.map((c, i) => `<div class="c"><div><div class="n">${i + 1}</div><img src="${c.src}" width="${c.tall ? 270 : 620}"></div>
${['w', 'd'].map((k) => `<div class="p ${k}"><div class="i"><img src="${c.src}" width="${c.tall ? 170 : 360}">${c.tall ? '' : '<span class="b">10:24</span>'}</div><div class="t">${title}</div></div>`).join('')}
<div><img src="${c.src}" width="${c.tall ? 70 : 168}"></div></div>`).join('')}`;

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Draw every option, check it, and save one sheet that shows them at phone sizes on light and dark. */
export async function makeThumbnails(script, { outDir, recent = [] }) {
  const options = thumbnailOptions(script);
  if (!options.length) throw new Error(`${script.id} has no thumbnail_text and no cover_options.`);
  const [width, height] = SIZES[script.type === 'long' ? 'long' : 'short'];
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(`file://${SCENE_HTML_PATH}`);
    await page.evaluate(() => window.ready);
    const results = [];
    for (const [i, option] of options.entries()) {
      const { b64, report, overflows } = await page.evaluate((cfg) => {
        window.configureScene(cfg);
        window.draw(0.3);
        return { b64: document.getElementById('c').toDataURL('image/png').split(',')[1], report: window.PP_THUMB_REPORT, overflows: window.getOverflowReport() };
      }, { scene: 'thumb_concept', width, height, duration: 1, data: option, showProgress: false });
      const file = path.join(outDir, `${i + 1}-${option.concept}.png`);
      fs.writeFileSync(file, Buffer.from(b64, 'base64'));
      const items = checkThumbnail(option, report, script, { recent });
      if (overflows.length) items.push({ id: 'thumb_size', level: 'fix', ok: false, message: `Words do not fit: "${overflows[0].text}".` });
      results.push({ option, file, items, src: `data:image/png;base64,${b64}` });
    }
    await page.setContent(SHEET({ title: escapeHtml(script.title), cards: results.map((r) => ({ src: r.src, tall: height > width })) }));
    await page.evaluate(() => Promise.all([...document.images].map((im) => im.decode())));
    const sheet = path.join(outDir, 'compare.png');
    await page.screenshot({ path: sheet, fullPage: true });
    return { results: results.map(({ src, ...r }) => r), sheet };
  } finally {
    await browser.close();
  }
}
