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
  assert.equal(vHtml.includes('http://'), false);
  assert.equal(tHtml.includes('id="source"'), false);
});

test('data/audit_sources.json has 14 valid URLs for mp_mla_sarpanch_pay_gap and zero criminal-case mentions in script', () => {
  const audit = JSON.parse(fs.readFileSync('data/audit_sources.json', 'utf-8'));
  const entry = audit.find((e) => e.content_id === 'long_deep_dive:mp_mla_sarpanch_pay_gap');
  assert.ok(entry, 'Missing audit record for long_deep_dive:mp_mla_sarpanch_pay_gap');
  assert.equal(entry.audit_sources.length, 14);
  for (const s of entry.audit_sources) {
    assert.ok(/^https?:\/\//i.test(s.url), `Invalid audit URL: ${s.url}`);
    assert.ok(s.label && s.claims);
  }

  const payGap = DEEP_DIVE_TOPICS.find((t) => t.id === 'mp_mla_sarpanch_pay_gap');
  assert.equal(payGap.chapters.length, 6);
  const crimeRe = /\b(criminal|fir|firs|court case|convicted)\b|(క్రిమినల్|ఎఫ్ఐఆర్|కోర్టు కేసు|నేర కేసులు)/iu;
  for (const ch of payGap.chapters) {
    const combined = [ch.chapter_title, ch.title, ch.narration, ...(ch.bullets || [])].join(' ');
    assert.equal(/https?:\/\/|ఆధారం:|#source/i.test(combined), false, `Source leaked in "${ch.chapter_title}"`);
    assert.equal(crimeRe.test(combined), false, `Criminal-case mention found in "${ch.chapter_title}"`);
  }
});
