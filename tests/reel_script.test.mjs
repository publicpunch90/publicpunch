import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROTATING_ASKS,
  ON_SCREEN_FOLLOW_TE,
  pickAskTe,
  buildReelScriptParts,
  buildCreditLine,
  normalizeForDedupe
} from '../scripts/lib/reel_script.mjs';

function assertNoRepeatedSentences(text) {
  const sentences = String(text || '')
    .split(/(?<=[.?!])\s+/u)
    .map((s) => normalizeForDedupe(s))
    .filter(Boolean);
  const seen = new Set();
  for (const s of sentences) {
    assert.equal(seen.has(s), false, `Repeated sentence detected: "${s}"`);
    seen.add(s);
  }
}

function assertNoSpokenSourceOrLabels(text) {
  assert.equal(/ప్రశ్న\s*:|సమాధానం\s*:/u.test(text), false, `Label leaked into speech: ${text}`);
  assert.equal(/మూలం\s*:|ఆధారం\s*:/u.test(text), false, `Source label leaked into speech: ${text}`);
  assert.equal(/wikipedia|wikidata|https?:\/\//i.test(text), false, `Source name/URL leaked into speech: ${text}`);
  assert.equal(/ఈ\s+విషయం\s+నిజమే/u.test(text), false, `Filler explanation leaked into speech: ${text}`);
  assert.equal(/ఫాలో\s*అవ్వండి/u.test(text), false, `Follow CTA should be on-screen only, not spoken: ${text}`);
}

test('fact reel: each sentence spoken once, no source, no follow spoken, one ask', () => {
  const data = {
    content_id: '2026-12-24:1pm',
    slot: '1pm',
    district_te: 'ఏలూరు',
    badge: 'ఏలూరు • మీకు తెలుసా?',
    hook_te: 'ఇది మీకు తెలుసా?',
    headline_te: 'కొల్లేరు సరస్సు భారతదేశంలోని అతిపెద్ద మంచి నీటి సరస్సులలో ఒకటి.',
    summary_te: 'కొల్లేరు సరస్సు భారతదేశంలోని అతిపెద్ద మంచి నీటి సరస్సులలో ఒకటి.',
    source: 'Wikipedia + Wikidata',
    source_url: 'https://en.wikipedia.org/wiki/Kolleru_Lake',
    bg_credit: 'Wikimedia Commons • CC BY-SA 4.0',
    has_bg_photo: true,
    cta_te: 'కామెంట్ చేయండి — @publicpunch90 ను ఫాలో అవ్వండి.'
  };

  const parts = buildReelScriptParts(data);
  assert.equal(parts.isTrueFalse, false);
  assert.equal(parts.pauseSeconds, 0);
  assert.equal(parts.part2, '');
  assert.equal(parts.onScreenFollowTe, ON_SCREEN_FOLLOW_TE);

  assertNoRepeatedSentences(parts.part1);
  assertNoSpokenSourceOrLabels(parts.part1);
  assert.ok(parts.part1.includes(parts.askTe));
});

test('true/false reel: 2s pause, hides place in statement, reveals in answer, no labels or source spoken', () => {
  const data = {
    content_id: '2026-12-24:tf-1',
    slot: '1pm',
    is_true_false: true,
    district_te: 'కర్నూలు',
    badge: 'కర్నూలు • నిజమా, అబద్ధమా?',
    hook_te: 'నిజమా, అబద్ధమా?',
    headline_te: '17వ శతాబ్దంలో నంద్యాల నవాబు చేతిలో బందీ అయిన ఆలంపూర్ చివరి పాలకుడు కొండా రెడ్డి పేరు మీద ఈ కోటకు ఆ పేరు పెట్టారు.',
    summary_te: 'ప్రశ్న: 17వ శతాబ్దంలో నంద్యాల నవాబు చేతిలో బందీ అయిన ఆలంపూర్ చివరి పాలకుడు కొండా రెడ్డి పేరు మీద ఈ కోటకు ఆ పేరు పెట్టారు. సమాధానం: అబద్ధం! మూలం: Wikipedia.',
    true_false_variant: {
      statement_te: '17వ శతాబ్దంలో నంద్యాల నవాబు చేతిలో బందీ అయిన ఆలంపూర్ చివరి పాలకుడు కొండా రెడ్డి పేరు మీద ఈ కోటకు ఆ పేరు పెట్టారు.',
      swapped_district_te: 'నంద్యాల',
      is_true: false,
      answer_te: 'అబద్ధం!',
      explanation_te: 'ఇది నంద్యాల జిల్లా కాదు — సరైన సమాధానం కర్నూలు జిల్లా.'
    },
    source: 'Wikipedia',
    bg_credit: 'CC BY-SA 4.0'
  };

  const parts = buildReelScriptParts(data);
  assert.equal(parts.isTrueFalse, true);
  assert.equal(parts.pauseSeconds, 2);
  assert.ok(parts.part1.length > 0 && parts.part2.length > 0);

  // Place name hidden in statement (part1 & slide 2), revealed in answer (part2 & slide 3)
  assert.equal(parts.part1.includes('నంద్యాల'), false);
  assert.equal(parts.slideData.slide2Main.includes('నంద్యాల'), false);
  assert.equal(parts.part1.includes('అబద్ధం'), false);
  assert.equal(parts.slideData.slide1Headline, '');
  assert.equal(parts.slideData.slide2Main.includes('అబద్ధం'), false);
  assert.ok(parts.part2.includes('అబద్ధం!'));
  assert.ok(parts.part2.includes('కర్నూలు'));
  assert.ok(parts.slideData.slide3Body.includes('కర్నూలు'));

  assertNoRepeatedSentences(`${parts.part1} ${parts.part2}`);
  assertNoSpokenSourceOrLabels(parts.part1);
  assertNoSpokenSourceOrLabels(parts.part2);
});

test('asks rotate across all 4 templates and fill [జిల్లా]', () => {
  const seen = [0, 1, 2, 3].map((i) => pickAskTe({ district_te: 'కర్నూలు' }, i));
  assert.equal(seen[0], ROTATING_ASKS[0]);
  assert.equal(seen[1], ROTATING_ASKS[1]);
  assert.equal(seen[2], 'కర్నూలు వాళ్ళు అయితే ఒక లైక్ వేయండి.');
  assert.equal(seen[3], ROTATING_ASKS[3]);
});

test('buildCreditLine formats compact source and photo credit', () => {
  const line = buildCreditLine({ source: 'Wikipedia', bg_credit: 'UserX / CC BY-SA 4.0', has_bg_photo: true });
  assert.equal(line, 'మూలం: Wikipedia • ఫోటో: UserX / CC BY-SA 4.0');
});
