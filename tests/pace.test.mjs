import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { figuresIn, planShots, punchWordCount } from '../scripts/lib/shots.mjs';
import { speedUpClip } from '../scripts/lib/sentence_timing.mjs';
import { loadProfile, voicePace } from '../engine/lib/profile.mjs';
import { checkScript } from '../engine/lib/check.mjs';

const say = (...texts) => texts.map((text, i) => ({ text, startSec: i * 3, endSec: i * 3 + 2.8 }));

test('figures are found with their unit, and only when the unit ends there', () => {
  assert.deepEqual(figuresIn('972 కోట్లు తగ్గాయి. 480 మంది పోటీ!'), ['972 కోట్లు', '480 మంది']);
  assert.deepEqual(figuresIn('2025లో జరిగింది'), []);
  assert.equal(punchWordCount('1,50,000 కోట్లు'), 2);
});

test('a Short never holds one picture for more than about 3 seconds', () => {
  const shots = planShots({ sentences: say('ఇది చాలా పెద్ద కథ.', '972 కోట్లు తగ్గాయి.', 'ఇంకా వింటే షాక్.'), durationSec: 9 });
  assert.equal(shots[0].at, 0);
  assert.ok(shots.every((s, i) => (shots[i + 1]?.at ?? 9) - s.at <= 3), JSON.stringify(shots));
  const card = shots.find((s) => s.kind === 'punch');
  assert.equal(card.text, '972 కోట్లు');
  assert.ok(Math.abs(card.at - 3) < 0.2, 'the card lands as the figure is spoken');
});

test('punch words come from the script, [] means none, and a still scene has no cuts', () => {
  const sentences = say('షాపు మూయించా!', '972 కోట్లు తగ్గాయి.');
  const cards = (punch) => planShots({ sentences, durationSec: 6, punch }).filter((s) => s.kind === 'punch').map((s) => s.text);
  assert.deepEqual(cards(['మూయించా']), ['మూయించా']);
  assert.deepEqual(cards([]), []);
  assert.deepEqual(planShots({ sentences, durationSec: 6, still: true }), []);
});

test('the check stops punch words that are too long or not in the line', () => {
  const profile = loadProfile(path.resolve('config/channel.json'));
  const script = JSON.parse(fs.readFileSync('content/ready/18_hnss_canal.json', 'utf-8'));
  const bad = (punch) => checkScript({ ...script, dialogue: [{ ...script.dialogue[0], punch }, ...script.dialogue.slice(1)] }, profile, { others: [] })
    .items.some((i) => i.id === 'punch_words' && !i.ok);
  const said = script.dialogue[0].line.split(' ');
  assert.equal(bad([said[0]]), false);
  assert.equal(bad(['లేని మాట']), true);
  assert.equal(bad([said.slice(0, 4).join(' ')]), true);
});

test('voice pace has safe defaults, and a faster clip is shorter', () => {
  assert.deepEqual(voicePace('short', {}), { speed: 1, scene_gap: 0.45 });
  assert.equal(voicePace('short', { voice_pace: { short: { speed: 9 } } }).speed, 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pace-'));
  const clip = path.join(dir, 'a.wav');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=2:r=24000', clip]);
  assert.equal(speedUpClip(clip, 1, { outDir: dir }), clip);
  const fast = speedUpClip(clip, 1.25, { outDir: dir });
  assert.ok(Math.abs(fs.statSync(fast).size / fs.statSync(clip).size - 0.8) < 0.02);
  fs.rmSync(dir, { recursive: true, force: true });
});
