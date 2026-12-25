import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDistrictLongEpisode, DEEP_DIVE_TOPICS } from '../scripts/build_long_episode.mjs';
import { validatePureTeluguScript, validateNoSpokenSource } from '../scripts/lib/validator.mjs';

test('district long episode builds neutral Telugu chapters with zero spoken sources', () => {
  const series = JSON.parse(fs.readFileSync('data/district_series.json', 'utf-8'));
  const ent = JSON.parse(fs.readFileSync('data/civic_entitlements.json', 'utf-8'));
  const kurnool = series.districts.find((d) => d.name_en === 'Kurnool') || series.districts[0];
  const ep = buildDistrictLongEpisode(kurnool, ent, { districtIndex: 0 });

  assert.equal(ep.mode, 'long_district');
  assert.ok(ep.chapters.length >= 6, 'Expected at least 6 chapters for district long video.');
  assert.ok(ep.sources.length >= 3);
  for (const ch of ep.chapters) {
    assert.ok(ch.narration.length >= 80, `Chapter "${ch.chapter_title}" narration too short.`);
    assert.equal(validateNoSpokenSource(ch.narration).ok, true, `Spoken source leaked in "${ch.chapter_title}".`);
    assert.equal(validatePureTeluguScript(ch.narration, ch.chapter_title).ok, true);
  }
});

test('deep dive topics contain pure Telugu narrations and zero spoken sources', () => {
  assert.ok(DEEP_DIVE_TOPICS.length >= 2);
  for (const topic of DEEP_DIVE_TOPICS) {
    assert.ok(topic.chapters.length >= 4);
    for (const ch of topic.chapters) {
      assert.equal(validateNoSpokenSource(ch.narration).ok, true, `Spoken source leaked in "${topic.id}".`);
      assert.equal(validatePureTeluguScript(ch.narration, topic.id).ok, true);
    }
  }
});

test('long video and thumbnail templates have NO on-video source line', () => {
  const vHtml = fs.readFileSync('templates/long_video.html', 'utf-8');
  const tHtml = fs.readFileSync('templates/long_thumbnail.html', 'utf-8');
  assert.equal(vHtml.includes('id="source"'), false);
  assert.equal(vHtml.includes('ఆధారం:'), false);
  assert.equal(tHtml.includes('id="source"'), false);
});
