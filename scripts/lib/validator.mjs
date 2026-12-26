import fs from 'node:fs';
import path from 'node:path';

const OPINION_PATTERNS = [
  /\b(best|worst|corrupt|scam|failed|useless|hero|great leader|vote for|don't vote|better than|worse than|betrayed|cheated|looted)\b/i,
  /(అవినీతి|దారుణం|చెత్త నాయకుడు|ఓటు వేయండి|ఓటు వేయవద్దు|గొప్ప నాయకుడు|మోసం చేశారు|దోపిడీ|విఫలమయ్యారు|మెరుగైన పార్టీ)/u
];

const NUMBER_WORDS = Object.freeze({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90
});

const UNIT_MULTIPLIERS = Object.freeze({
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  lakhs: 100000,
  crore: 10000000,
  crores: 10000000
});

/** Parse an English rupee amount in words into a numeric rupee value (or null if unparseable). */
export function parseEnglishAmountWords(words = '') {
  const tokens = String(words)
    .toLowerCase()
    .replace(/\b(rupees|rs|inr|only|and)\b|[^a-z\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return null;

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (const token of tokens) {
    if (token in NUMBER_WORDS) {
      current += NUMBER_WORDS[token];
      matchedAny = true;
    } else if (token === 'hundred') {
      current = (current || 1) * 100;
      matchedAny = true;
    } else if (token in UNIT_MULTIPLIERS) {
      total += (current || 1) * UNIT_MULTIPLIERS[token];
      current = 0;
      matchedAny = true;
    }
  }

  return matchedAny ? total + current : null;
}

/** Verify numeric rupee digits match the amount written in words from a source PDF. */
export function validateAmountWordsMatch(digitsValue, wordsText) {
  const numeric = Number(String(digitsValue ?? '').replace(/[,₹\s]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { ok: false, reason: 'Invalid or non-positive numeric amount.' };
  }
  const fromWords = parseEnglishAmountWords(wordsText);
  if (fromWords === null) {
    return { ok: false, reason: 'Could not parse amount in words from source.' };
  }
  if (Math.abs(numeric - fromWords) > 0.01) {
    return {
      ok: false,
      reason: `Amount mismatch: digits (${numeric}) != words (${fromWords}).`
    };
  }
  return { ok: true };
}

/** Extract all numeric tokens from text (normalized without commas). */
export function extractNumbers(text = '') {
  return [...String(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, ''));
}

/** Fail closed if any number or unapproved party/name appears in the script outside the stored record. */
export function validateAllowedNumbersAndNames(scriptText, allowedRecord = {}) {
  const allowedBlob = JSON.stringify(allowedRecord);
  const allowedNums = new Set(extractNumbers(allowedBlob));
  // Fixed template vote amount is ₹1 crore ("1")
  if (allowedRecord.allowVoteOneCrore) {
    allowedNums.add('1');
  }

  const sanitized = String(scriptText).replace(/@publicpunch90/gi, '');
  const foundNums = extractNumbers(sanitized);
  for (const n of foundNums) {
    if (!allowedNums.has(n)) {
      return { ok: false, reason: `Unverified number "${n}" not present in stored record.` };
    }
  }

  // Check explicit disallowed names/entities if caller passed knownEntities list
  if (Array.isArray(allowedRecord.disallowedTerms)) {
    const lower = String(scriptText).toLowerCase();
    for (const term of allowedRecord.disallowedTerms) {
      if (term && lower.includes(String(term).toLowerCase())) {
        return { ok: false, reason: `Unexpected unapproved term "${term}" in script.` };
      }
    }
  }

  return { ok: true };
}

/** Reject opinions, accusations, or party comparison phrasing. */
export function validateNoOpinionsOrComparisons(text = '') {
  for (const re of OPINION_PATTERNS) {
    const match = String(text).match(re);
    if (match) {
      return { ok: false, reason: `Opinion/accusation/comparison phrasing detected: "${match[0]}".` };
    }
  }
  return { ok: true };
}

const CREATOR_NOTE_BLOCKED_PATTERNS = [
  // Voting advice
  /\b(vote for|don't vote|do not vote|never vote|cast your vote for|support (?:tdp|ysrcp|bjp|jsp|congress))\b/i,
  /(ఓటు వేయండి|ఓటు వేయవద్దు|ఓటు వేయకండి|ఎన్నికల్లో గెలిపించండి|ఓడించండి)/u,
  // Party opinions / endorsements / partisan attacks
  /\b(?:tdp|ysrcp|bjp|jsp|congress|ycp)\s+(?:is\s+)?(?:best|worst|better|worse|corrupt|failed|useless|great|good|bad|scam)\b/i,
  /(మెరుగైన పార్టీ|చెత్త పార్టీ|మంచి పార్టీ|పార్టీకి ఓటు|పార్టీని గెలిపించండి|పార్టీని ఓడించండి|విఫలమయ్యారు|అవినీతి పార్టీ)/u,
  // Direct accusations / defamatory labels
  /\b(corrupt|scam|scammer|thief|looted|cheated|betrayed|criminal leader|bribe taker|fraudster)\b/i,
  /(అవినీతి|అవినీతిపరుడు|దొంగ|దోపిడీ|మోసం చేశారు|మోసగాడు|లంచం తీసుకున్నారు|చెత్త నాయకుడు)/u
];

/**
 * Validate creator's own opinion/example note:
 * - Allows practical civic advice (RTI, Gram Sabha, checking portals, billing audits, etc.)
 * - Strictly blocks party opinions, accusations, and voting advice.
 */
export function validateCreatorNote(note = {}) {
  const combined = [note?.my_opinion, note?.my_example].filter(Boolean).join(' ').trim();
  if (!combined) {
    return { ok: false, reason: 'Creator note is empty (missing my_opinion and my_example).' };
  }
  for (const re of CREATOR_NOTE_BLOCKED_PATTERNS) {
    const match = combined.match(re);
    if (match) {
      return {
        ok: false,
        reason: `Creator note blocked (party opinion / accusation / voting advice): "${match[0]}".`
      };
    }
  }
  return { ok: true };
}

/** Ensure a work/source record is verified with URL and date. */
export function validateSourceRecord(record = {}) {
  if (record.verified !== true) {
    return { ok: false, reason: 'Record is not marked verified: true.' };
  }
  if (!record.source_url || !/^https?:\/\//i.test(String(record.source_url).trim())) {
    return { ok: false, reason: 'Record is missing a valid source_url.' };
  }
  const dateStr = String(record.source_date || record.fetched_at || '').trim();
  if (!dateStr) {
    return { ok: false, reason: 'Record is missing source_date / fetched_at.' };
  }
  return { ok: true };
}

/** Ensure payload is never sample data. */
export function validateNotSampleData(payload = {}, sampleData = null) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'Payload is missing or invalid.' };
  }
  if (payload.is_sample === true || payload.is_draft === true || String(payload.go_number || '').includes('[Sample-')) {
    return { ok: false, reason: 'Sample or draft data cannot be published.' };
  }
  const sample =
    sampleData ||
    (fs.existsSync(path.resolve('data/sample_data.json'))
      ? JSON.parse(fs.readFileSync(path.resolve('data/sample_data.json'), 'utf-8'))
      : null);
  if (
    sample &&
    payload.headline_en &&
    payload.headline_en === sample.headline_en &&
    payload.amount_display === sample.amount_display
  ) {
    return { ok: false, reason: 'Payload matches data/sample_data.json.' };
  }
  return { ok: true };
}

/** Match Instagram comments strictly against a known village list (never returns raw comment text). */
export function matchVillageComments(comments = [], knownVillages = []) {
  const counts = {};
  const normalizedList = knownVillages
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .map((name) => ({ name, lower: name.toLowerCase() }));

  for (const comment of comments) {
    const text = String(comment?.text || '').toLowerCase();
    if (!text) continue;
    for (const entry of normalizedList) {
      const escaped = entry.lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'i');
      if (re.test(text)) {
        counts[entry.name] = (counts[entry.name] || 0) + 1;
        break;
      }
    }
  }

  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return {
    counts,
    topVillage: ranked[0]?.[0] || '',
    topCount: ranked[0]?.[1] || 0
  };
}

const PHOTO_MENTION_RE = /\b(photo|photograph|picture|pictured|shown above|shown here)\b|(ఫోటో|చిత్రం|ఈ చిత్రంలో|ఈ ఫోటోలో)/i;

/** Fail closed if copy refers to a photo when no real photo background is attached. */
export function validatePhotoReference(payload = {}) {
  const combined = [
    payload.hook_te,
    payload.order_type,
    payload.headline_te,
    payload.summary_te,
    payload.sub_stat_te,
    payload.cta_te
  ]
    .filter(Boolean)
    .join(' ');

  if (PHOTO_MENTION_RE.test(combined) && payload.has_bg_photo !== true) {
    return {
      ok: false,
      reason: 'Copy references a photo, but no verified real background photo is attached.'
    };
  }
  return { ok: true };
}

const NON_TELUGU_INDIC_RE = /[\u0900-\u0BFF\u0C80-\u0DFF\uAC00-\uD7AF]/u;

/** Fail closed if text contains Devanagari, Tamil, Kannada, Malayalam, Bengali, or other non-Telugu Indic/Hangul script. */
export function validatePureTeluguScript(text = '', fieldName = 'text') {
  const match = String(text || '').match(NON_TELUGU_INDIC_RE);
  if (match) {
    return {
      ok: false,
      reason: `Field "${fieldName}" contains non-Telugu Indic character "${match[0]}" (code U+${match[0].charCodeAt(0).toString(16).toUpperCase()}).`
    };
  }
  return { ok: true };
}

/** Check that Telugu copy is predominantly Telugu script (allows short proper names, numbers, and abbreviations). */
export function validateTeluguMajority(text = '', fieldName = 'text') {
  const cleaned = String(text || '')
    .replace(/@publicpunch90/gi, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(TDP|YSRCP|BJP|JSP|MLA|MP|SC|ST|GI|AP|GO|BRO|MPLADS|CAG|ISRO|INS|PDF|KM|FY|UNESCO|Wikipedia|Wikidata)\b/g, '')
    .trim();

  if (!cleaned) return { ok: true };

  const teluguChars = (cleaned.match(/[\u0C00-\u0C7F]/g) || []).length;
  const latinChars = (cleaned.match(/[A-Za-z]/g) || []).length;
  const totalLetters = teluguChars + latinChars;

  if (totalLetters >= 15 && teluguChars / totalLetters < 0.5) {
    return {
      ok: false,
      reason: `Field "${fieldName}" is mainly English (${teluguChars} Telugu vs ${latinChars} Latin letters).`
    };
  }
  return { ok: true };
}

/** Reject scripts whose hook/headline introduces a leader's name/title without a concrete figure, allowance, %, count, or civic right. */
export function validateNoNameOnlyHook(payload = {}) {
  const hook = String(payload.hook_te || '');
  const headline = String(payload.headline_te || '');
  const combined = `${hook} ${headline}`;
  const isLeaderIntro = /(?:ఎంపీ|ఎమ్మెల్యే)\s+(?:ఎవరు|గురించి|తెలుసుకుందాం|వివరాలు)/u.test(combined);
  const hasConcreteMetric = /(?:\d|₹|%|RTI|హక్కు|గ్రామ\s*సభ|సమాచార\s*హక్కు|పెన్షన్|జీత|అలవెన్స్)/iu.test(combined);
  if (isLeaderIntro && !hasConcreteMetric) {
    return {
      ok: false,
      reason: 'Hook/headline introduces a representative without a concrete rupee figure, allowance, percentage, count, or civic right.'
    };
  }
  return { ok: true };
}

/** Require at least minCount distinct concrete numbers in an accountability payload (when enforceAccountability is true). */
export function validateMinConcreteFacts(payload = {}, minCount = 2) {
  const text = [payload.hook_te, payload.amount_display, payload.sub_stat_te, payload.headline_te, payload.summary_te]
    .filter(Boolean)
    .join(' ')
    .replace(/@publicpunch90/gi, '');
  const nums = new Set(extractNumbers(text));
  if (nums.size < minCount) {
    return {
      ok: false,
      reason: `Payload has only ${nums.size} distinct concrete number(s); requires at least ${minCount}.`
    };
  }
  return { ok: true };
}

/** Reject any source URL or "ఆధారం:" / "మూలం:" leaking into spoken Reel narration. */
export function validateNoSpokenSource(narrationText = '') {
  const s = String(narrationText || '');
  if (/https?:\/\/|ఆధారం\s*:|మూలం\s*:|\b(?:wikipedia|wikidata|mplads\.gov\.in|rtionline\.ap\.gov\.in|goir\.ap\.gov\.in|egramswaraj\.gov\.in|meekosam\.ap\.gov\.in|rera\.ap\.gov\.in)\b/iu.test(s)) {
    return { ok: false, reason: 'Reel narration contains a source name, label, or URL.' };
  }
  return { ok: true };
}

/** Fail-closed payload validator combining all rules. */
export function validatePayload(payload = {}, options = {}) {
  const errors = [];

  const sampleCheck = validateNotSampleData(payload, options.sampleData);
  if (!sampleCheck.ok) errors.push(sampleCheck.reason);

  const hookCheck = validateNoNameOnlyHook(payload);
  if (!hookCheck.ok) errors.push(hookCheck.reason);

  if (options.requireTwoFacts) {
    const factsCheck = validateMinConcreteFacts(payload, 2);
    if (!factsCheck.ok) errors.push(factsCheck.reason);
  }

  for (const field of ['hook_te', 'headline_te', 'summary_te', 'cta_te', 'sub_stat_te']) {
    if (payload[field]) {
      const pureCheck = validatePureTeluguScript(payload[field], field);
      if (!pureCheck.ok) errors.push(pureCheck.reason);
    }
  }

  for (const field of ['headline_te', 'summary_te']) {
    if (payload[field]) {
      const teCheck = validateTeluguMajority(payload[field], field);
      if (!teCheck.ok) errors.push(teCheck.reason);
    }
  }

  const combinedText = [
    payload.hook_te,
    payload.headline_te,
    payload.summary_te,
    payload.sub_stat_te,
    payload.cta_te
  ]
    .filter(Boolean)
    .join(' ');

  const photoRefCheck = validatePhotoReference(payload);
  if (!photoRefCheck.ok) errors.push(photoRefCheck.reason);

  const opinionCheck = validateNoOpinionsOrComparisons(combinedText);
  if (!opinionCheck.ok) errors.push(opinionCheck.reason);

  if (options.allowedRecord) {
    const numNameCheck = validateAllowedNumbersAndNames(combinedText, options.allowedRecord);
    if (!numNameCheck.ok) errors.push(numNameCheck.reason);
  }

  if (Array.isArray(payload.works) && payload.works.length > 0) {
    for (const work of payload.works) {
      const srcCheck = validateSourceRecord(work);
      if (!srcCheck.ok) errors.push(`Work "${work.title || 'unknown'}": ${srcCheck.reason}`);
      if (work.amount_digits && work.amount_words) {
        const amtCheck = validateAmountWordsMatch(work.amount_digits, work.amount_words);
        if (!amtCheck.ok) errors.push(`Work "${work.title || 'unknown'}": ${amtCheck.reason}`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
