import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isStrictlyAllowedLicense,
  isImageRelevantAndClean,
  decodeImageDimensions,
  fetchStrictBackgroundImage
} from '../scripts/lib/image_pipeline.mjs';
import {
  validatePhotoReference,
  validatePayload,
  validateTeluguMajority
} from '../scripts/lib/validator.mjs';
import {
  buildMlaVotePayload,
  buildMeetMpPayload,
  buildMeetMlaPayload,
  buildVillageNextPayload,
  getEffectiveReelsPerDay
} from '../scripts/collect_district.mjs';
import {
  isCleanFactSentence,
  isDullFactSentence,
  hasDistrictConflict,
  scoreSurprise,
  buildTrueFalseVariant,
  verifySupportingSentence,
  hasTwoIndependentSources
} from '../scripts/collect_facts.mjs';
import { computeAutoReelsPerDay } from '../scripts/fetch_ig_insights.mjs';

const SAMPLE_DISTRICT = {
  name_en: 'Kurnool',
  name_te: 'కర్నూలు',
  source_url: 'https://en.wikipedia.org/wiki/Kurnool_district',
  fetched_at: '2026-12-24',
  mps: [
    {
      constituency_no: 'AP-18',
      constituency_en: 'Kurnool',
      name_en: 'Bastipati Nagaraju',
      name_te: 'బస్తిపాటి నాగరాజు',
      party: 'TDP',
      city: 'Kurnool',
      source_url: 'https://en.wikipedia.org/wiki/Bastipati_Nagaraju',
      fetched_at: '2026-12-24'
    }
  ],
  constituencies: [
    {
      constituency_no: '137',
      name_en: 'Kurnool',
      name_te: 'కర్నూలు',
      mla_en: 'T. G. Bharath',
      mla_te: 'టి. జి. భరత్',
      party: 'TDP',
      city: 'Kurnool',
      source_url: 'https://en.wikipedia.org/wiki/Kurnool_Assembly_constituency',
      fetched_at: '2026-12-24',
      villages: ['Kurnool', 'Orvakal']
    }
  ],
  works: []
};

test('strict license allows only CC0, public domain, CC BY, CC BY-SA', () => {
  assert.equal(isStrictlyAllowedLicense('CC0'), true);
  assert.equal(isStrictlyAllowedLicense('Public Domain'), true);
  assert.equal(isStrictlyAllowedLicense('CC BY 4.0'), true);
  assert.equal(isStrictlyAllowedLicense('CC BY-SA 3.0'), true);
  assert.equal(isStrictlyAllowedLicense('CC BY-NC 4.0'), false);
  assert.equal(isStrictlyAllowedLicense('CC BY-ND 4.0'), false);
  assert.equal(isStrictlyAllowedLicense('GODL-India'), false);
  assert.equal(isStrictlyAllowedLicense('All rights reserved'), false);
});

test('image filter rejects logos, maps, portraits, and AI images', () => {
  assert.equal(isImageRelevantAndClean('Konda Reddy Fort Kurnool dusk', 'Kurnool'), true);
  assert.equal(isImageRelevantAndClean('Kurnool district map', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Kurnool Municipal logo', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Leader portrait Kurnool', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Kurnool AI-generated skyline', 'Kurnool'), false);
  assert.equal(isImageRelevantAndClean('Random unrelated beach', 'Kurnool'), false);
});

test('decodeImageDimensions parses PNG header and rejects corrupt bytes', () => {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(1280, 16);
  png.writeUInt32BE(720, 20);
  assert.deepEqual(decodeImageDimensions(png), { format: 'png', width: 1280, height: 720 });
  assert.equal(decodeImageDimensions(Buffer.from('not an image')), null);
});

test('no-image case: tries Commons -> Wikipedia -> Openverse then returns null', async () => {
  const order = [];
  const res = await fetchStrictBackgroundImage(['Kurnool'], 'data/unused.jpg', {
    providers: {
      commons: async () => { order.push('commons'); return null; },
      wikipedia: async () => { order.push('wikipedia'); return null; },
      openverse: async () => { order.push('openverse'); return null; }
    }
  });
  assert.equal(res, null);
  assert.deepEqual(order, ['commons', 'wikipedia', 'openverse']);
});

test('photo reference check fails closed when no real photo is behind copy', () => {
  assert.equal(validatePhotoReference({ summary_te: 'ఈ ఫోటోలో కర్నూలు కనిపిస్తుంది.', has_bg_photo: false }).ok, false);
  assert.equal(validatePhotoReference({ summary_te: 'ఈ ఫోటోలో కర్నూలు కనిపిస్తుంది.', has_bg_photo: true }).ok, true);
  assert.equal(validatePhotoReference({ summary_te: 'మీ ఊరికి ₹1 కోటి.', has_bg_photo: false }).ok, true);
});

test('fact bank filters sensitive topics and enforces supporting sentence + 2 sources for records', () => {
  const extract = 'Konda Reddy Fort is a historic landmark located in Kurnool city of Andhra Pradesh.';
  assert.equal(verifySupportingSentence(extract, extract), true);
  assert.equal(verifySupportingSentence('Invented sentence not on page.', extract), false);
  assert.equal(isCleanFactSentence('The TDP MLA won the election in Kurnool with huge votes and protested.'), false);
  assert.equal(isCleanFactSentence('A dispute erupted over caste issues near the town border last year.'), false);
  assert.equal(hasTwoIndependentSources('https://en.wikipedia.org/wiki/X', 'https://www.wikidata.org/wiki/Q1'), true);
  assert.equal(hasTwoIndependentSources('https://en.wikipedia.org/wiki/X', 'https://en.wikipedia.org/wiki/Y'), false);
});

test('REELS_PER_DAY caps at 2 when unused facts < 60 and scales to 3 after 14 days if views hold', () => {
  assert.equal(getEffectiveReelsPerDay({}, 50, '3'), 2);
  assert.equal(getEffectiveReelsPerDay({}, 80, '3'), 3);
  const old = new Date(Date.now() - 16 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(
    computeAutoReelsPerDay({ tracking_started_at: old, previous_avg_views: 500, current_avg_views: 550 }, 80, 2),
    3
  );
  assert.equal(
    computeAutoReelsPerDay({ tracking_started_at: old, previous_avg_views: 500, current_avg_views: 420 }, 80, 2),
    2
  );
});

test('Meet MP/MLA label Wikipedia honestly and have no approve/disapprove CTAs', () => {
  const mp = buildMeetMpPayload(SAMPLE_DISTRICT, null, '24 డిసెంబర్ 2026', '2026-12-24:8pm');
  assert.equal(mp.source, 'Wikipedia');
  assert.equal(mp.cta_te.includes('నచ్చితే'), false);
  assert.equal(mp.cta_te.includes('కామెంట్'), true);

  const mla = buildMeetMlaPayload(SAMPLE_DISTRICT, { constituencyIndex: 0 }, null, '24 డిసెంబర్ 2026', '2026-12-24:8pm');
  assert.equal(mla.source, 'Wikipedia');
  assert.equal(mla.cta_te.includes('నచ్చితే'), false);
  assert.equal(mla.cta_te.includes('కామెంట్'), true);
});

test('mla_vote and village_next pass fail-closed validation', () => {
  const mv = buildMlaVotePayload(SAMPLE_DISTRICT, { districtIndex: 0, constituencyIndex: 0 }, '24 డిసెంబర్ 2026', '2026-12-24:8pm');
  assert.equal(mv.payload.slot, 'mla_vote');
  assert.equal(mv.payload.source, 'Wikipedia');
  assert.equal(validatePayload(mv.payload, { allowedRecord: mv.payload.allowed_record }).ok, true);

  const vn = buildVillageNextPayload(SAMPLE_DISTRICT, '24 డిసెంబర్ 2026', '2026-12-24:8pm', { topVillage: '', topCount: 0 });
  assert.equal(vn.slot, 'village_next');
  assert.ok(vn.summary_te.includes('కామెంట్'));
  assert.equal(validatePayload(vn, { allowedRecord: vn.allowed_record }).ok, true);
});

test('validateTeluguMajority rejects mainly English headlines/narration', () => {
  assert.equal(validateTeluguMajority('This is mostly English text about Kurnool city', 'headline_te').ok, false);
  assert.equal(validateTeluguMajority('కర్నూలు జిల్లాలో కొండారెడ్డి బురుజు చారిత్రక ప్రదేశం.', 'headline_te').ok, true);
  assert.equal(validateTeluguMajority('మీకు తెలుసా? Konda Reddy Fort గురించి!', 'headline_te').ok, true);
});

test('dull facts, district conflicts, and surprise scoring work accurately', () => {
  assert.equal(isDullFactSentence('Orvakal is a village in Kurnool district of Andhra Pradesh.'), true);
  assert.equal(isDullFactSentence('It is the administrative headquarters of the mandal.'), true);
  assert.equal(isDullFactSentence('As of the 2011 census, the town had a population of 45,000.'), true);
  assert.equal(isDullFactSentence('Belum Caves is the second largest cave system open to the public.'), false);

  assert.equal(hasDistrictConflict('Located in Guntur district of Andhra Pradesh.', 'Kurnool', ['Kurnool', 'Guntur']), true);
  assert.equal(hasDistrictConflict('Located in Kurnool district of Andhra Pradesh.', 'Kurnool', ['Kurnool', 'Guntur']), false);

  assert.ok(
    scoreSurprise('Kondapalli Toys received a Geographical Indication tag in the 17th century.', 'gi_craft') >
      scoreSurprise('The river flows gently near the valley during monsoon season.', 'river_nature')
  );
});

test('buildTrueFalseVariant only makes FALSE when swapped Telugu district really appears', () => {
  const withDist = {
    district: 'Kurnool',
    fact_te: 'కర్నూలు జిల్లాలో కొండారెడ్డి బురుజు ప్రసిద్ధ చారిత్రక ప్రదేశం.',
    source_label: 'Wikipedia'
  };
  const f = buildTrueFalseVariant(withDist, ['Kurnool', 'Guntur'], true);
  assert.ok(f && f.is_true === false);
  assert.notEqual(f.statement_te, withDist.fact_te);
  assert.ok(f.statement_te.includes('గుంటూరు'));

  const withoutDist = {
    district: 'Kurnool',
    fact_te: 'కొండారెడ్డి బురుజు ఒక ప్రసిద్ధ చారిత్రక ప్రదేశం.',
    source_label: 'Wikipedia'
  };
  assert.equal(buildTrueFalseVariant(withoutDist, ['Kurnool', 'Guntur'], true), null);
});
