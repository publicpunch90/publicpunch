import test from 'node:test';
import assert from 'node:assert/strict';
import {
  expandUnitTimings,
  groupScenesForSpeech,
  groupSentencesForSpeech,
  splitTeluguSentences,
  splitTimingsByScene
} from '../scripts/lib/sentence_timing.mjs';

test('scenes without join_previous each keep their own voice request', () => {
  assert.deepEqual(groupScenesForSpeech([{ speaker: 'avva' }, { speaker: 'avva' }, {}]), [[0], [1], [2]]);
});

test('join_previous shares a voice request only with the same speaker', () => {
  const chapters = [
    { speaker: 'narrator', join_previous: true },
    { speaker: 'narrator', join_previous: true },
    { speaker: 'avva', join_previous: true },
    { speaker: 'avva', join_previous: true },
    { speaker: 'narrator' }
  ];
  assert.deepEqual(groupScenesForSpeech(chapters), [[0, 1], [2, 3], [4]]);
});

test('shared audio is cut at sentence starts and adds up to the full track', () => {
  const scenes = ['మొదటి మాట. రెండో మాట!', 'మూడో మాట?', 'నాలుగో మాట. ఐదో మాట.'];
  const sentences = scenes.map((s) => splitTeluguSentences(s));
  const units = groupSentencesForSpeech(sentences.flat());
  const timings = expandUnitTimings(units.map((text, i) => ({ text, startSec: i * 12, endSec: i * 12 + 11, durationSec: 11 })));
  const total = units.length * 12 + 0.45;
  const spans = splitTimingsByScene(sentences.map((s) => s.length), timings, total);

  assert.equal(spans.length, 3);
  assert.ok(Math.abs(spans.reduce((sum, s) => sum + s.durationSec, 0) - total) < 1e-9);
  spans.forEach((span, i) => {
    assert.equal(span.sentences.length, sentences[i].length);
    assert.equal(span.sentences[0].startSec, 0);
    assert.ok(span.sentences.at(-1).endSec <= span.durationSec + 0.01);
  });
});

test('a sentence count mismatch is an error, not a silent drift', () => {
  assert.throws(() => splitTimingsByScene([1, 1], [{ startSec: 0, endSec: 1 }], 2), /Cannot split voice/);
});
