import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickCuts, planVoiceBatches, snapToPauses, splitBatchClip, shortBreaths } from '../scripts/lib/voice_batches.mjs';

test('a long script fits the free daily voice limit, in order and complete', () => {
  const file = ['queue', 'ready'].map((d) => `content/${d}/11_mirchi_long.json`).find((f) => fs.existsSync(f));
  const lines = JSON.parse(fs.readFileSync(file, 'utf-8')).scenes.map((s, i) => ({ key: i, text: s.narration }));
  const batches = planVoiceBatches(lines);
  assert.ok(batches.length <= 6);
  assert.deepEqual(batches.flat().map((l) => l.key), lines.map((l) => l.key));
});

const S = (n) => 'క'.repeat(n);

test('cuts follow a steady reading speed even when pauses inside a line are longer', () => {
  // Three lines of 40, 60 and 50 syllables at 10 a second; the first line has two sentences and a long rest inside.
  const pauses = [{ start: 2, end: 3 }, { start: 5, end: 5.4 }, { start: 11.4, end: 11.8 }];
  assert.deepEqual(pickCuts([[S(20), S(20)], [S(60)], [S(50)]], pauses, 16.8).map((c) => Math.round(c)), [5, 12]);
});

test('no cut is made when the pauses do not match the lines', () => {
  assert.equal(pickCuts([[S(50)], [S(50)], [S(50)]], [{ start: 1, end: 1.4 }], 30), null);
});

test('a heard start time moves to the pause before it, or fails when there is none', () => {
  const pauses = [{ start: 3, end: 3.3 }, { start: 9, end: 10 }, { start: 11, end: 11.2 }];
  assert.deepEqual(snapToPauses([10.3], pauses), [9.5]);
  assert.equal(snapToPauses([6.5], pauses), null);
});

test('a joined recording is cut only where the words around each cut match', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-batch-'));
  try {
    const file = path.join(dir, 'all.wav');
    // Three "lines" of tone: 4s, 6s and 5s, with 0.8s of silence between them.
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*220*t)*(lt(t,4)+between(t,4.8,10.8)+gt(t,11.6))':s=24000:d=16.6", file]);
    const lines = [{ key: 'a', text: 'మిరపకాయ మనది కాదు' }, { key: 'b', text: 'గుంటూరు రైతు కథ ఇది' }, { key: 'c', text: 'చివరికి ఏమైంది చూడండి' }];
    const reply = (answers) => {
      let n = 0;
      return async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(answers[Math.min(n++, answers.length - 1)]) }] } }] }) });
    };
    const right = [{ first: lines[0].text, second: lines[1].text }, { first: lines[1].text, second: lines[2].text }];
    const clips = await splitBatchClip(file, lines, { outDir: dir, apiKey: 'test', fetchFn: reply([[0, 4.8, 11.6], ...right]) });
    assert.deepEqual(clips.map((c) => Math.round(c.durationSec)), [4, 6, 5]);
    const wrong = { first: 'xyz', second: 'xyz' };
    assert.equal(await splitBatchClip(file, lines, { outDir: dir, apiKey: 'test', fetchFn: reply([[0, 4.8, 11.6], wrong]) }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('short breaths near the guess are tried after the clear pauses, nearest first', () => {
  assert.deepEqual(shortBreaths([10, 57.2, 58.6, 60.1, 61, 70], [58.6, 57.2], 58.6, 44), [60.1, 61]);
});
