import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildEpisodeFromQueuedScript, getScriptTextForChecks } from '../scripts/lib/script_queue.mjs';
import { COVER_PROPS, renderCoverPngs } from '../scripts/lib/cover_render.mjs';

const scripts = ['queue', 'ready'].flatMap((d) =>
  fs.readdirSync(`content/${d}`).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(`content/${d}/${f}`, 'utf-8')))
);

test('every queued script reaches the renderer with cover text and a known prop', () => {
  for (const s of scripts) {
    const { cover } = buildEpisodeFromQueuedScript(s);
    assert.equal(cover.big, s.thumbnail_text, s.id);
    assert.ok(COVER_PROPS.includes(cover.prop), `${s.id}: ${cover.prop}`);
    assert.ok(cover.badge, s.id);
  }
});

test('long queued scripts also get a cover', () => {
  const ep = buildEpisodeFromQueuedScript({ id: 'l', type: 'long', format: 'f', title: 'T', thumbnail_text: 'TT', scenes: [{ narration: 'n' }], claims: [] });
  assert.equal(ep.cover.big, 'TT');
});

test('numbers on the cover are part of the claim check text', () => {
  assert.match(getScriptTextForChecks({ cover: { top: 'top 777', prop_label: '888', prop_sub: '999' } }), /777[\s\S]*888[\s\S]*999/);
});

test('cover renders at both sizes and refuses empty or overflowing text', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-cover-'));
  try {
    const cover = buildEpisodeFromQueuedScript(scripts[0]).cover;
    const targets = [
      { width: 1080, height: 1920, outPath: path.join(dir, 'v.png') },
      { width: 1280, height: 720, outPath: path.join(dir, 'h.png') }
    ];
    await renderCoverPngs(cover, targets);
    for (const t of targets) {
      const buf = fs.readFileSync(t.outPath);
      assert.equal(buf.readUInt32BE(16), t.width);
      assert.equal(buf.readUInt32BE(20), t.height);
      assert.ok(buf.length < 2 * 1024 * 1024, 'YouTube limit is 2 MB');
    }
    await assert.rejects(renderCoverPngs({ ...cover, big: ' ' }, targets), /empty/);
    await assert.rejects(renderCoverPngs({ ...cover, big: 'అ'.repeat(80) }, targets), /does not fit/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
