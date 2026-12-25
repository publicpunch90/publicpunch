import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ROTATING_ASKS,
  OPENINGS_BY_CATEGORY,
  LAYOUT_VARIANTS,
  ON_SCREEN_FOLLOW_TE,
  VOTE_ASK_TE,
  VILLAGE_ASK_TE,
  pickAskTe,
  pickOpeningTe,
  pickLayoutVariant,
  replaceUnresolvedPronouns,
  validateNoNewNumbers,
  splitSentencesSafe,
  shortenFactToWordLimit,
  buildReelScriptParts,
  buildCreditLine,
  normalizeForDedupe,
  hasNonTeluguIndic
} from '../scripts/lib/reel_script.mjs';
import { validatePureTeluguScript } from '../scripts/lib/validator.mjs';
import { buildMeetMpPayload, buildMeetMlaPayload, buildMlaVotePayload, buildVillageNextPayload, planSlot } from '../scripts/collect_district.mjs';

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
  assert.equal(hasNonTeluguIndic(text), false, `Non-Telugu Indic character leaked into speech: ${text}`);
}

test('fact reel: each sentence spoken once, no source, no follow spoken, one rotated ask', () => {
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
    has_bg_photo: true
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
    town: 'Konda Reddy Fort',
    district_te: 'కర్నూలు',
    badge: 'కర్నూలు • నిజమా, అబద్ధమా?',
    hook_te: 'నిజమా, అబద్ధమా?',
    headline_te: '17వ శతాబ్దంలో నంద్యాల నవాబు చేతిలో బందీ అయిన ఆలంపూర్ చివరి పాలకుడు కొండా రెడ్డి పేరు మీద ఈ కోటకు ఆ పేరు పెట్టారు.',
    true_false_variant: {
      statement_te: '17వ శతాబ్దంలో నంద్యాల నవాబు చేతిలో బందీ అయిన ఆలంపూర్ చివరి పాలకుడు కొండా రెడ్డి పేరు మీద ఈ కోటకు ఆ పేరు పెట్టారు.',
      swapped_district_te: 'నంద్యాల',
      is_true: false,
      answer_te: 'అబద్ధం!',
      explanation_te: 'ఇది నంద్యాల జిల్లా కాదు — సరైన సమాధానం కర్నూలు జిల్లా.'
    },
    source: 'Wikipedia'
  };

  const parts = buildReelScriptParts(data);
  assert.equal(parts.isTrueFalse, true);
  assert.equal(parts.pauseSeconds, 2);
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

test('vote reel always ends with exact A/B/C ask, says ఒక కోటి రూపాయలు with clean spacing, and does not repeat opening', () => {
  const mv = buildMlaVotePayload(SAMPLE_DISTRICT, { districtIndex: 0, constituencyIndex: 0 }, '24 డిసెంబర్ 2026', '2026-12-24:8pm');
  const parts = buildReelScriptParts(mv.payload);
  assert.equal(parts.askTe, VOTE_ASK_TE);
  assert.ok(parts.part1.endsWith(VOTE_ASK_TE));
  assert.ok(parts.part1.includes('నియోజకవర్గానికి ఒక కోటి రూపాయలు'));
  assert.equal(parts.part1.includes('నియోజకవర్గానికిఒక'), false);
  const openingMatches = parts.part1.match(/ఒక కోటి రూపాయలు/g) || [];
  assert.equal(openingMatches.length, 1, 'ఒక కోటి రూపాయలు should not repeat in opening + body.');
  assertNoRepeatedSentences(parts.part1);
  assertNoSpokenSourceOrLabels(parts.part1);
});

test('village reel has one ask only and stays concise (under 15s)', () => {
  const vn = buildVillageNextPayload(SAMPLE_DISTRICT, '24 డిసెంబర్ 2026', '2026-12-24:8pm', { topVillage: '', topCount: 0 });
  const parts = buildReelScriptParts(vn);
  assert.equal(parts.askTe, VILLAGE_ASK_TE);
  assert.ok(parts.part1.endsWith(VILLAGE_ASK_TE));
  assert.equal((parts.part1.match(/కామెంట్ చేయండి/g) || []).length, 1, 'Village reel must have exactly ONE ask.');
  const estSeconds = parts.part1.length / 12;
  assert.ok(estSeconds < 15, `Village reel too long (~${estSeconds.toFixed(1)}s >= 15s).`);
  assertNoSpokenSourceOrLabels(parts.part1);
});

test('splitSentencesSafe never splits at Telugu or Latin initials', () => {
  assert.deepEqual(splitSentencesSafe('కర్నూలు నియోజకవర్గ ఎమ్మెల్యే టి. జి. భరత్.'), ['కర్నూలు నియోజకవర్గ ఎమ్మెల్యే టి. జి. భరత్.']);
  assert.deepEqual(splitSentencesSafe('ఎమ్మెల్యే వై. బాలనాగి రెడ్డి వివరాలు. తదుపరి వాక్యం.'), ['ఎమ్మెల్యే వై. బాలనాగి రెడ్డి వివరాలు.', 'తదుపరి వాక్యం.']);
  const mla = buildMeetMlaPayload(SAMPLE_DISTRICT, { constituencyIndex: 0 }, null, '24 డిసెంబర్ 2026', '2026-12-24:mla');
  assert.ok(buildReelScriptParts(mla).part1.includes('టి. జి. భరత్'));
});

test('town_receipt without verified works falls back to normal fact reel with no funds/stage mention', () => {
  const bank = {
    facts: [
      {
        id: 'f1',
        district: 'Kurnool',
        district_te: 'కర్నూలు',
        town: 'Konda Reddy Fort',
        fact_te: 'కొండారెడ్డి బురుజు 17వ శతాబ్దం నాటి చారిత్రక కట్టడం.',
        source_url: 'https://en.wikipedia.org/wiki/Konda_Reddy_Fort',
        source_label: 'Wikipedia',
        used: false,
        fetched_at: '2026-12-24',
        surprise_score: 80
      }
    ]
  };
  const planned = planSlot({
    slotName: '8pm',
    istDate: { dateKey: '2026-12-25', weekday: 5, dateTe: '25 డిసెంబర్ 2026' },
    bank,
    series: { districts: [SAMPLE_DISTRICT] },
    cursor: { districtIndex: 0, constituencyIndex: 0 },
    slotState: { usedDistrictsByDate: {}, lastDistrictIndex: -1 },
    insightsState: {},
    reelsPerDay: 2
  });
  assert.equal(planned.skip, false);
  assert.equal(planned.payload.slot, 'surprising_fact');
  const script = buildReelScriptParts(planned.payload);
  assert.equal(/నిధుల|మంజూర|ఏ దశలో/.test(script.part1), false);
  assert.equal(/నిధుల|మంజూర|ఏ దశలో/.test(JSON.stringify(script.slideData)), false);
});

test('shortenFactToWordLimit keeps short facts and rejects indivisible facts over 30 words', () => {
  assert.equal(shortenFactToWordLimit('ఇది చిన్న వాస్తవం.', 30).ok, true);
  const longOneSentence = Array.from({ length: 35 }, (_, i) => `పదం${i}`).join(' ') + '.';
  assert.equal(shortenFactToWordLimit(longOneSentence, 30).ok, false);
});

test('render_reel.mjs removes -shortest and guarantees video >= audio + 1.0s', () => {
  const src = fs.readFileSync('scripts/render_reel.mjs', 'utf-8');
  assert.equal(src.includes("'-shortest'"), false, 'render_reel.mjs must not pass -shortest to audio output.');
  assert.ok(src.includes('audioSeconds + 1.0'));
  assert.ok(src.includes('(totalSeconds + 3 * fadeDur) / slidePaths.length'));
  assert.ok(src.includes('verifyRenderedAudioKept'));
});

test('meet MP and meet MLA reels have NO attached facts', () => {
  const dummyFact = { id: 'f1', fact_te: 'ఇది అదనపు వాస్తవం.' };
  const mp = buildMeetMpPayload(SAMPLE_DISTRICT, dummyFact, '24 డిసెంబర్ 2026', '2026-12-24:mp');
  const mla = buildMeetMlaPayload(SAMPLE_DISTRICT, { constituencyIndex: 0 }, dummyFact, '24 డిసెంబర్ 2026', '2026-12-24:mla');
  assert.equal(mp.fact_id, undefined);
  assert.equal(mp.summary_te.includes('అదనపు వాస్తవం'), false);
  assert.equal(mla.fact_id, undefined);
  assert.equal(mla.summary_te.includes('అదనపు వాస్తవం'), false);
  assertNoSpokenSourceOrLabels(buildReelScriptParts(mp).part1);
  assertNoSpokenSourceOrLabels(buildReelScriptParts(mla).part1);
});

test('mla_queue episodes follow the exact same rules', () => {
  const mq = {
    content_id: '2026-12-24:mla_queue',
    slot: 'mla_queue',
    district_te: 'కర్నూలు',
    headline_te: 'కర్నూలు ఎమ్మెల్యే టి. జి. భరత్.',
    summary_te: 'కర్నూలు నియోజకవర్గ ఎమ్మెల్యే టి. జి. భరత్. మూలం: Wikipedia.',
    cta_te: '@publicpunch90 ను ఫాలో అవ్వండి.'
  };
  const parts = buildReelScriptParts(mq);
  assert.equal(parts.category, 'mla_queue');
  assert.ok(OPENINGS_BY_CATEGORY.mla_queue.includes(pickOpeningTe('mla_queue', mq)));
  assertNoRepeatedSentences(parts.part1);
  assertNoSpokenSourceOrLabels(parts.part1);
});

test('5 openings exist per category and rotating asks apply to fact reels only', () => {
  for (const [cat, list] of Object.entries(OPENINGS_BY_CATEGORY)) {
    assert.equal(list.length, 5, `Category "${cat}" must have exactly 5 openings.`);
  }
  const seen = [0, 1, 2, 3].map((i) => pickAskTe({ slot: '1pm', district_te: 'కర్నూలు' }, i));
  assert.equal(seen[0], ROTATING_ASKS[0]);
  assert.equal(seen[1], ROTATING_ASKS[1]);
  assert.equal(seen[2], 'కర్నూలు వాళ్ళు అయితే ఒక లైక్ వేయండి.');
  assert.equal(seen[3], ROTATING_ASKS[3]);
  assert.equal(pickAskTe({ slot: 'mla_vote', district_te: 'కర్నూలు' }, 2), VOTE_ASK_TE);
  assert.equal(pickAskTe({ slot: 'village_next', district_te: 'కర్నూలు' }, 2), VILLAGE_ASK_TE);
});

test('replaceUnresolvedPronouns replaces ఈ కోట / ఈ గుహలు / ఈ కట్టడం with actual Telugu name', () => {
  assert.equal(replaceUnresolvedPronouns('ఈ కోటకు పేరు పెట్టారు.', 'Konda Reddy Fort'), 'కొండారెడ్డి బురుజుకు పేరు పెట్టారు.');
  assert.equal(replaceUnresolvedPronouns('ఈ గుహలను మ్యాప్ చేశారు.', 'Belum Caves'), 'బెలూం గుహలను మ్యాప్ చేశారు.');
  assert.equal(replaceUnresolvedPronouns('ఈ కట్టడం పాతది.', 'Konda Reddy Fort'), 'కొండారెడ్డి బురుజు పాతది.');
});

test('validatePureTeluguScript rejects Devanagari/Kannada/Tamil/Malayalam and fact_bank has 0 leaks', () => {
  assert.equal(validatePureTeluguScript('आंध्र प्रदेशలో ఒక ఓడరేవు', 'fact_te').ok, false);
  assert.equal(validatePureTeluguScript('అనంతపుராமు జిల్లా', 'fact_te').ok, false);
  assert.equal(validatePureTeluguScript('చిಕ್ಕಬಳ್ಳಾಪುರ జిల్లా', 'fact_te').ok, false);
  assert.equal(validatePureTeluguScript('కర్నూలు జిల్లాలో కొండారెడ్డి బురుజు.', 'fact_te').ok, true);

  const bank = JSON.parse(fs.readFileSync('data/fact_bank.json', 'utf-8'));
  for (const f of bank.facts) {
    assert.equal(validatePureTeluguScript(f.fact_te, f.id).ok, true, `Fact ${f.id} (${f.town}) has non-Telugu Indic chars.`);
  }
});

test('validateNoNewNumbers rejects rewritten facts that add numbers', () => {
  assert.equal(validateNoNewNumbers('Built in 1884 in Kurnool.', '1884లో నిర్మించారు.').ok, true);
  assert.equal(validateNoNewNumbers('Built in 1884 in Kurnool.', '1884లో 50 కోట్లతో నిర్మించారు.').ok, false);
});

test('buildCreditLine formats compact source and photo credit', () => {
  const line = buildCreditLine({ source: 'Wikipedia', bg_credit: 'UserX / CC BY-SA 4.0', has_bg_photo: true });
  assert.equal(line, 'మూలం: Wikipedia • ఫోటో: UserX / CC BY-SA 4.0');
});

test('templates/go_reel.html has NO on-video source line and supports 4 layout variants', () => {
  const html = fs.readFileSync('templates/go_reel.html', 'utf-8');
  assert.equal(html.includes('id="source"'), false);
  assert.equal(html.includes('ఆధారం:'), false);
  for (const variant of LAYOUT_VARIANTS) {
    if (variant !== 'taxpayer_receipt') {
      assert.ok(html.includes(`layout-${variant}`), `Missing CSS for layout-${variant}`);
    }
  }
  assert.deepEqual([0, 1, 2, 3].map((i) => pickLayoutVariant({}, i)), [...LAYOUT_VARIANTS]);
});

test('civic_entitlements.json and 20 accountability facts exist with verified Dec 2026 numbers', () => {
  const ce = JSON.parse(fs.readFileSync('data/civic_entitlements.json', 'utf-8'));
  assert.equal(ce.mp_india.total_fixed_monthly_inr, 286000);
  assert.equal(ce.local_bodies_ap.sarpanch_monthly_inr, 3000);
  assert.equal(ce.ap_budget_2026_27.public_debt_cr, 711094);
  assert.equal(ce.citizen_rights_ap.rti_pio_penalty_max_inr, 25000);

  const bank = JSON.parse(fs.readFileSync('data/fact_bank.json', 'utf-8'));
  const accFacts = bank.facts.filter((f) => String(f.id || '').startsWith('acc_'));
  assert.equal(accFacts.length, 20);
});
