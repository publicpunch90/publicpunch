import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { SCENE_HTML_PATH } from './animated_renderer.mjs';

export const COVER_PROPS = Object.freeze(['phone', 'coins', 'document', 'shield', 'question', 'none']);

/** Cover data for a queued script: Shorts and long videos share one design. */
export function buildCoverFromScript(script = {}, { badge = '' } = {}) {
  const c = script.cover && typeof script.cover === 'object' ? script.cover : {};
  // A picked thumbnail idea (npm run engine -- thumbs <id>) carries its own layout.
  if (c.concept) return { ...c, big: String(c.big || script.thumbnail_text || '').trim(), badge };
  return {
    top: String(c.top || '').trim(),
    big: String(script.thumbnail_text || '').trim(),
    prop: c.prop || 'question',
    prop_label: c.prop_label || '',
    prop_sub: c.prop_sub || '',
    expression: c.expression || '',
    tone: String(script.mood || '').toLowerCase() === 'serious' ? 'serious' : 'normal',
    badge
  };
}

/**
 * Render cover PNGs. targets: [{ width, height, outPath }].
 * Throws on missing or overflowing text, so an empty thumbnail can never be posted.
 */
export async function renderCoverPngs(cover, targets, { page = null } = {}) {
  if (!String(cover?.big || '').trim()) throw new Error('Cover text is empty.');
  const browser = page ? null : await chromium.launch({ headless: true });
  try {
    const pg = page || (await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 }));
    if (!page) {
      await pg.goto('file://' + SCENE_HTML_PATH);
      await pg.evaluate(() => window.ready);
    }
    for (const { width, height, outPath } of targets) {
      const { b64, overflows } = await pg.evaluate(
        (cfg) => {
          window.configureScene(cfg);
          window.draw(0.3);
          return { b64: document.getElementById('c').toDataURL('image/png').split(',')[1], overflows: window.getOverflowReport() };
        },
        { scene: cover.concept ? 'thumb_concept' : 'channel_cover', width, height, duration: 1, data: cover, showProgress: false }
      );
      const bad = overflows.filter((o) => String(o.kind).startsWith('cover_'));
      if (bad.length) throw new Error(`Cover text does not fit: "${bad[0].text}"`);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    }
  } finally {
    if (browser) await browser.close();
  }
}
