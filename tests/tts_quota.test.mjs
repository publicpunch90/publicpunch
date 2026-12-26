import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRateLimiter, synthesizeGeminiLine, ttsModelsForSpeaker } from '../scripts/lib/gemini_tts.mjs';
import { expandUnitTimings, groupScenesForSpeech, groupSentencesForSpeech, splitTeluguSentences } from '../scripts/lib/sentence_timing.mjs';

test('every queued script fits the free quota of 10 voice requests a day per model', () => {
  for (const d of ['queue', 'ready']) {
    for (const f of fs.readdirSync(`content/${d}`).filter((x) => x.endsWith('.json'))) {
      const perModel = {};
      const { type, dialogue } = JSON.parse(fs.readFileSync(`content/${d}/${f}`, 'utf-8'));
      for (const group of groupScenesForSpeech(dialogue)) {
        const m = ttsModelsForSpeaker(dialogue[group[0]].speaker).primary;
        const sentences = group.flatMap((i) => splitTeluguSentences(dialogue[i].line));
        perModel[m] = (perModel[m] || 0) + groupSentencesForSpeech(sentences).length;
      }
      const limit = type === 'long' ? 9 : 7;
      for (const [m, n] of Object.entries(perModel)) assert.ok(n <= limit, `${f}: ${n} requests to ${m}`);
    }
  }
});

test('grouping keeps every word and splits long text at sentence ends', () => {
  const s = ['ఒకటి.', 'రెండు?', 'మూడు!'];
  assert.deepEqual(groupSentencesForSpeech(s), ['ఒకటి. రెండు? మూడు!']);
  assert.deepEqual(groupSentencesForSpeech(s, 12), ['ఒకటి. రెండు?', 'మూడు!']);
  assert.deepEqual(groupSentencesForSpeech([]), []);
});

test('per-sentence timings stay ordered and inside the measured clips', () => {
  const t = expandUnitTimings([
    { text: 'ఒకటి. రెండు?', startSec: 0, endSec: 4, durationSec: 4 },
    { text: 'మూడు!', startSec: 4.25, endSec: 6, durationSec: 1.75 }
  ]);
  assert.deepEqual(t.map((x) => x.index), [0, 1, 2]);
  assert.equal(t[2].startSec, 4.25);
  assert.equal(t[2].endSec, 6);
  assert.ok(t[0].endSec <= t[1].startSec && t[1].endSec <= 4);
});

test('rate limiter spaces requests per model and covers retries', async () => {
  let clock = 0;
  const waits = [];
  const limiter = createRateLimiter({ perMinute: 3, now: () => clock, sleep: async (ms) => { waits.push(ms); clock += ms; } });
  for (let i = 0; i < 4; i++) await limiter('a');
  await limiter('b');
  assert.deepEqual(waits, [61000]);

  let calls = 0;
  await synthesizeGeminiLine('x', {
    apiKey: 'k', voiceName: 'v', maxAttempts: 2, log: () => {}, sleep: async () => {},
    beforeRequest: async () => { calls++; },
    fetchFn: async () => ({ ok: false, status: 500, json: async () => ({}) })
  });
  assert.equal(calls, 2);
});
