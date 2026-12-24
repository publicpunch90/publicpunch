import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseEnglishAmountWords,
  validateAmountWordsMatch,
  validateAllowedNumbersAndNames,
  validateNoOpinionsOrComparisons,
  validateSourceRecord,
  validateNotSampleData,
  matchVillageComments,
  validatePayload
} from '../scripts/lib/validator.mjs';

test('parseEnglishAmountWords parses lakhs and crores accurately', () => {
  assert.equal(parseEnglishAmountWords('Rupees fifty two lakh only'), 5200000);
  assert.equal(parseEnglishAmountWords('Rupees twenty eight lakh thirty thousand only'), 2830000);
  assert.equal(parseEnglishAmountWords('Four crore fifty lakh'), 45000000);
  assert.equal(parseEnglishAmountWords('One crore'), 10000000);
  assert.equal(parseEnglishAmountWords('no numbers here'), null);
});

test('validateAmountWordsMatch passes on matching digits and fails on mismatch', () => {
  assert.equal(validateAmountWordsMatch(5200000, 'Rupees fifty two lakh only').ok, true);
  assert.equal(validateAmountWordsMatch('4,50,00,000', 'Four crore fifty lakh').ok, true);
  assert.equal(validateAmountWordsMatch(9900000, 'Rupees fifty two lakh only').ok, false);
  assert.equal(validateAmountWordsMatch(1000000, 'unparseable words').ok, false);
});

test('validateAllowedNumbersAndNames blocks invented numbers and disallowed names', () => {
  const rec = { amount: '52 lakh', mla: 'T. G. Bharath', allowVoteOneCrore: true, disallowedTerms: ['FakeName'] };
  assert.equal(validateAllowedNumbersAndNames('₹1 కోటి ఓటు కోసం 52 లక్షలు', rec).ok, true);
  assert.equal(validateAllowedNumbersAndNames('₹99 కోట్లు మంజూరు', rec).ok, false);
  assert.equal(validateAllowedNumbersAndNames('FakeName announced funds', rec).ok, false);
});

test('validateNoOpinionsOrComparisons rejects opinions, accusations, and party comparisons', () => {
  assert.equal(validateNoOpinionsOrComparisons('ఈ ఊరు ఏదో కనిపెట్టండి?').ok, true);
  assert.equal(validateNoOpinionsOrComparisons('This is a corrupt scam!').ok, false);
  assert.equal(validateNoOpinionsOrComparisons('vote for this party').ok, false);
  assert.equal(validateNoOpinionsOrComparisons('ఇది అవినీతి పాలన').ok, false);
  assert.equal(validateNoOpinionsOrComparisons('ఆయన గొప్ప నాయకుడు').ok, false);
});

test('validateSourceRecord requires verified: true, valid source_url, and date', () => {
  assert.equal(
    validateSourceRecord({ verified: true, source_url: 'https://goir.ap.gov.in/test', source_date: '2026-12-24' }).ok,
    true
  );
  assert.equal(
    validateSourceRecord({ verified: false, source_url: 'https://goir.ap.gov.in/test', source_date: '2026-12-24' }).ok,
    false
  );
  assert.equal(validateSourceRecord({ verified: true, source_url: '', source_date: '2026-12-24' }).ok, false);
  assert.equal(validateSourceRecord({ verified: true, source_url: 'https://goir.ap.gov.in/test' }).ok, false);
});

test('validateNotSampleData blocks sample payloads', () => {
  assert.equal(validateNotSampleData({ go_number: 'G.O.Rt.No. [Sample-1042]' }).ok, false);
  assert.equal(validateNotSampleData({ is_sample: true }).ok, false);
  assert.equal(
    validateNotSampleData(
      { headline_en: 'Same headline', amount_display: '₹52.22 Lakh' },
      { headline_en: 'Same headline', amount_display: '₹52.22 Lakh' }
    ).ok,
    false
  );
  assert.equal(validateNotSampleData({ slot: 'guess_the_town', headline_te: 'ఊరు ఏది?' }).ok, true);
});

test('matchVillageComments counts only known villages and never leaks raw comment text', () => {
  const comments = [
    { text: 'Please cover Orvakal next! Ignore this secret insult text.' },
    { text: 'ORVAKAL road issue' },
    { text: 'Random spam comment with unknown town XYZ' }
  ];
  const res = matchVillageComments(comments, ['Kurnool', 'Orvakal', 'Adoni']);
  assert.deepEqual(res.counts, { Orvakal: 2 });
  assert.equal(res.topVillage, 'Orvakal');
  assert.equal(res.topCount, 2);
  assert.equal(JSON.stringify(res).includes('secret insult'), false);
});

test('validatePayload passes clean MLA A/B/C vote and fails on unverified work', () => {
  const good = {
    slot: 'mla_vote',
    hook_te: 'ఇది మీకు తెలుసా?',
    headline_te: 'కర్నూలు ఎమ్మెల్యే టి. జి. భరత్',
    summary_te: 'మీకు ₹1 కోటి ఇస్తే ఏ పని చేస్తారు? A) రోడ్లు B) తాగునీరు C) పాఠశాలలు.',
    allowed_record: { allowVoteOneCrore: true, mla: 'T. G. Bharath' }
  };
  assert.equal(validatePayload(good, { allowedRecord: good.allowed_record }).ok, true);

  const badWork = {
    slot: 'works',
    headline_te: 'పని',
    works: [{ title: 'Road', verified: false, source_url: 'https://example.com', source_date: '2026-12-24' }]
  };
  assert.equal(validatePayload(badWork).ok, false);
});
