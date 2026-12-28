import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickCuts, planVoiceBatches, splitBatchClip } from '../scripts/lib/voice_batches.mjs';

test('a long script fits the free daily voice limit, in order and complete', () => {
  const file = ['queue', 'ready'].map((d) => `content/${d}/11_mirchi_long.json`).find((f) => fs.existsSync(f));
  const lines = JSON.parse(fs.readFileSync(file, 'utf-8')).scenes.map((s, i) => ({ key: i, text: s.narration }));
  const batches = planVoiceBatches(lines);
  assert.ok(batches.length <= 6);
  assert.deepEqual(batches.flat().map((l) => l.key), lines.map((l) => l.key));
});

test('cuts prefer the long pause near the expected place over short pauses inside a line', () => {
  const pauses = [{ start: 4, end: 4.3 }, { start: 9.5, end: 10.4 }, { start: 14, end: 14.3 }, { start: 21, end: 21.9 }, { start: 25, end: 25.3 }];
  const cuts = pickCuts([100, 110, 90], pauses, 30);
  assert.deepEqual(cuts.map((c) => Math.round(c)), [10, 21]);
});

test('no cut is made when the pauses do not match the lines', () => {
  assert.equal(pickCuts([100, 100, 100], [{ start: 1, end: 1.4 }], 30), null);
});

test('a joined recording is cut back into one clip per line', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-batch-'));
  try {
    const file = path.join(dir, 'all.wav');
    // Three "lines" of tone: 4s, 6s and 5s, with 0.8s of silence between them.
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*220*t)*(lt(t,4)+between(t,4.8,10.8)+gt(t,11.6))':s=24000:d=16.6", file]);
    const clips = splitBatchClip(file, [{ key: 'a', text: 'x'.repeat(40) }, { key: 'b', text: 'x'.repeat(60) }, { key: 'c', text: 'x'.repeat(50) }], { outDir: dir });
    assert.deepEqual(clips.map((c) => Math.round(c.durationSec)), [4, 6, 5]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
