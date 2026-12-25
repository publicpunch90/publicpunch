/**
 * Pure narration script assembly & slide-matching helpers for Public Punch Reels.
 * Used by scripts/render_reel.mjs, scripts/collect_district.mjs, and unit tests.
 */

export const ON_SCREEN_FOLLOW_TE = '@publicpunch90 ను ఫాలో అవ్వండి';

export const LAYOUT_VARIANTS = Object.freeze([
  'taxpayer_receipt',
  'pay_contrast',
  'budget_bars',
  'citizen_action'
]);

export const ACCOUNTABILITY_CTA_TE =
  'మీ నియోజకవర్గంలో దీర్ఘకాలిక సమస్యలు పరిష్కారమయ్యాయా? అవునైతే లైక్ చేయండి — ఇంకా మిగిలి ఉన్న సమస్యను కామెంట్ చేసి, మీ ఊరి ఫ్రెండ్‌కు షేర్ చేయండి';

/** Rotate 4 visual layout variants deterministically for YouTube YPP visual variety. */
export function pickLayoutVariant(data = {}, overrideIndex = null) {
  if (data.layout_variant && LAYOUT_VARIANTS.includes(data.layout_variant)) {
    return data.layout_variant;
  }
  const idx =
    Number.isInteger(overrideIndex) && overrideIndex >= 0
      ? overrideIndex % LAYOUT_VARIANTS.length
      : stableHash(data.content_id || data.story_id || data.fact_id || data.headline_te || '') % LAYOUT_VARIANTS.length;
  return LAYOUT_VARIANTS[idx];
}

export const NON_TELUGU_INDIC_RE = /[\u0900-\u0BFF\u0C80-\u0DFF\uAC00-\uD7AF]/u;

export const VOTE_ASK_TE = 'A, B, C లో మీది ఏది? కామెంట్ చేయండి.';
export const VILLAGE_ASK_TE = 'మీ గ్రామం పేరు కామెంట్ చేయండి.';
export const VILLAGE_NEXT_WEEK_ASK_TE = 'వచ్చే వారం ఏ గ్రామం కావాలనేది కామెంట్ చేయండి.';

/** 4 rotating asks — applied to FACT reels only (never vote or village reels). */
export const ROTATING_ASKS = Object.freeze([
  'మీ ఊరి గురించి ఒక ఆసక్తికరమైన విషయం కామెంట్ చేయండి.',
  'ఇది మీకు ముందే తెలుసా? తెలుసు / తెలియదు అని కామెంట్ చేయండి.',
  '[జిల్లా] వాళ్ళు అయితే ఒక లైక్ వేయండి.',
  'ఈ విషయం తెలియని మీ ఊరి వాళ్ళకి పంపండి.'
]);

/** 5 punchy Telugu opening hooks per category, rotated deterministically per reel. */
export const OPENINGS_BY_CATEGORY = Object.freeze({
  fact: [
    'ఇది మీకు తెలుసా?',
    'ఈ ఆసక్తికర విషయం తెలుసా?',
    'మీ ఊరి గురించిన ఓ నిజం!',
    'చాలా మందికి తెలియని విషయం!',
    'ఒక్క నిమిషం వినండి!'
  ],
  true_false: [
    'నిజమా, అబద్ధమా?',
    'ఇది నిజమా కాదా?',
    'గెస్ చేయగలరా? నిజమా, అబద్ధమా?',
    'పరీక్షించండి — నిజమా, అబద్ధమా?',
    'సరైన సమాధానం చెప్పండి!'
  ],
  district_record: [
    'ఇది అరుదైన రికార్డు!',
    'ఆంధ్రప్రదేశ్‌లోనే ప్రత్యేక రికార్డు!',
    'ఈ రికార్డు మీకు తెలుసా?',
    'మన రాష్ట్రపు అరుదైన ఘనత!',
    'ఇలాంటి రికార్డు మరొకటి లేదు!'
  ],
  mla_vote: [
    'మీ ఎంపిక ఏది?',
    'మీ ఊరికి ఒక నిర్ణయం!',
    'ఈ ఓటు మీదే!',
    'మొదట ఏ పని చేయాలి?',
    'మీ నియోజకవర్గానికి మీ ఓటు!'
  ],
  meet_mp: [
    'మీ ఎంపీ ఎవరో తెలుసా?',
    'మీ లోక్‌సభ ప్రతినిధిని కలవండి!',
    'ఈయన మీ ఎంపీ!',
    'మీ నియోజకవర్గ ఎంపీ వివరాలు!',
    'మీ జిల్లా ఎంపీ ఎవరు?'
  ],
  meet_mla: [
    'మీ ఎమ్మెల్యే ఎవరో తెలుసా?',
    'మీ అసెంబ్లీ ప్రతినిధిని కలవండి!',
    'ఈయన మీ ఎమ్మెల్యే!',
    'మీ నియోజకవర్గ ఎమ్మెల్యే వివరాలు!',
    'మీ ఊరి ఎమ్మెల్యే ఎవరు?'
  ],
  village_next: [
    'తదుపరి మీ గ్రామం!',
    'ఈ వారం ఏ గ్రామం కావాలి?',
    'మీ ఊరి పేరు చెప్పండి!',
    'రాబోయే రీల్ మీ గ్రామం గురించి!',
    'మీ గ్రామాన్ని ఎంచుకోండి!'
  ],
  town_receipt: [
    'ఇది మీ ఊరి లెక్క!',
    'మంజూరైన నిధుల వివరాలు!',
    'ప్రభుత్వ నిధుల రిసీట్ ఇదే!',
    'మీ ప్రాంతానికి ఎంత మంజూరైంది?',
    'పబ్లిక్ మనీ అప్‌డేట్!'
  ],
  mla_queue: [
    'మీ ఎమ్మెల్యే వివరాలు!',
    'మీ నియోజకవర్గ అప్‌డేట్!',
    'మీ ఊరి ప్రతినిధి గురించి!',
    'ఈయన మీ ఎమ్మెల్యే!',
    'మీ నియోజకవర్గం గురించి తెలుసా?'
  ]
});

/** Known AP landmark/town English -> Telugu names for pronoun replacement. */
export const TOWN_NAME_TE = Object.freeze({
  'Belum Caves': 'బెలూం గుహలు',
  'Konda Reddy Fort': 'కొండారెడ్డి బురుజు',
  'Gandikota': 'గండికోట',
  'Undavalli Caves': 'ఉండవల్లి గుహలు',
  'Narasapuram': 'నరసాపురం',
  'Kolleru Lake': 'కొల్లేరు సరస్సు',
  'Prakasam Barrage': 'ప్రకాశం బ్యారేజ్',
  'Arasavalli Sun Temple': 'అరసవల్లి సూర్య దేవాలయం',
  'Kondapalli toys': 'కొండపల్లి బొమ్మలు',
  'Visakhapatnam Port': 'విశాఖపట్నం పోర్టు',
  'Godavari Bridge': 'గోదావరి వంతెన',
  'Penna River': 'పెన్నా నది'
});

/** Deterministic hash for stable rotation per reel. */
function stableHash(str = '') {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Check whether text contains Devanagari or other non-Telugu Indic/Hangul script. */
export function hasNonTeluguIndic(text = '') {
  return NON_TELUGU_INDIC_RE.test(String(text || ''));
}

/** Pick the normalized script category for a payload. */
export function resolveCategory(data = {}) {
  if (isTrueFalsePayload(data)) return 'true_false';
  const slot = String(data.slot || '').toLowerCase();
  if (slot === 'district_record') return 'district_record';
  if (slot === 'mla_vote') return 'mla_vote';
  if (slot === 'meet_mp') return 'meet_mp';
  if (slot === 'meet_mla') return 'meet_mla';
  if (slot === 'village_next') return 'village_next';
  if (slot === 'town_receipt') return 'town_receipt';
  if (slot === 'mla_queue' || data.role === 'mla') return 'mla_queue';
  return 'fact';
}

/** Pick one of the 5 rotating Telugu openings for a category. */
export function pickOpeningTe(category = 'fact', data = {}, overrideIndex = null) {
  const list = OPENINGS_BY_CATEGORY[category] || OPENINGS_BY_CATEGORY.fact;
  const idx =
    Number.isInteger(overrideIndex) && overrideIndex >= 0
      ? overrideIndex % list.length
      : Number.isInteger(data.opening_index) && data.opening_index >= 0
        ? data.opening_index % list.length
        : stableHash(`${category}:${data.content_id || data.fact_id || data.headline_te || ''}`) % list.length;
  return list[idx];
}

/**
 * Pick the end-of-reel ask for a reel.
 * - Vote reels ALWAYS end with: "A, B, C లో మీది ఏది? కామెంట్ చేయండి."
 * - Village reels ONLY ask for the village name.
 * - Rotating asks apply to fact reels (and true/false / district_record) ONLY.
 */
export function pickAskTe(data = {}, overrideIndex = null) {
  const category = resolveCategory(data);
  if (category === 'mla_vote') return VOTE_ASK_TE;
  if (category === 'village_next') {
    return data.village_selected ? VILLAGE_NEXT_WEEK_ASK_TE : VILLAGE_ASK_TE;
  }
  if (category === 'meet_mp' || category === 'meet_mla' || category === 'mla_queue') {
    return ACCOUNTABILITY_CTA_TE;
  }
  if (category === 'town_receipt') {
    return 'ఈ పని మీ ప్రాంతంలో ఏ దశలో ఉంది? కామెంట్ చేయండి.';
  }

  // Fact, True/False, District Record -> rotate the 4 asks
  const idx =
    Number.isInteger(overrideIndex) && overrideIndex >= 0
      ? overrideIndex % ROTATING_ASKS.length
      : Number.isInteger(data.ask_index) && data.ask_index >= 0
        ? data.ask_index % ROTATING_ASKS.length
        : stableHash(data.content_id || data.fact_id || data.headline_te || '') % ROTATING_ASKS.length;

  const districtTe = String(data.district_te || data.allowed_record?.district_te || '')
    .replace(/\s*జిల్లా\s*$/u, '')
    .trim();

  const template = ROTATING_ASKS[idx];
  if (template.includes('[జిల్లా]')) {
    return districtTe
      ? template.replace('[జిల్లా]', districtTe)
      : 'మీ ఊరి వాళ్ళు అయితే ఒక లైక్ వేయండి.';
  }
  return template;
}

/** Replace unresolved pronouns ("ఈ కోట", "ఈ గుహలు", "ఈ కట్టడం", "ఈ నగరం") with the actual Telugu landmark/town name. */
export function replaceUnresolvedPronouns(text = '', placeName = '') {
  const raw = String(text || '');
  const resolved = TOWN_NAME_TE[placeName] || (/[ఀ-౿]/u.test(String(placeName || '')) ? String(placeName).trim() : '');
  if (!resolved) return raw;
  return raw
    .replace(/==\s*[^=]+\s*==\s*/g, '')
    .replace(/ఈ\s+గుహలను/gu, resolved.replace(/లు$/u, 'లను'))
    .replace(/ఈ\s+గుహలు/gu, resolved)
    .replace(/ఈ\s+కోటకు/gu, `${resolved}కు`)
    .replace(/ఈ\s+కోట/gu, resolved)
    .replace(/ఈ\s+కట్టడం/gu, resolved)
    .replace(/ఈ\s+నగరం/gu, `${resolved} పట్టణం`);
}

/** Normalize text for duplicate detection while preserving Telugu letters, combining marks, and digits. */
export function normalizeForDedupe(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Remove spoken labels, filler explanations, follow CTAs, and any spoken source references. */
export function stripLabelsAndSources(text = '') {
  return String(text || '')
    // Strip Wikipedia section headers like "== చరిత్ర =="
    .replace(/==\s*[^=]+\s*==\s*/g, ' ')
    // Remove labels
    .replace(/(?:^|\s)(?:ప్రశ్న|సమాధానం|అదనపు\s+వాస్తవం|మూలం|ఆధారం|సోర్స్|ఫోటో\s*క్రెడిట్)\s*:\s*/giu, ' ')
    // Remove trailing/inline source mentions (Wikipedia, Wikidata, official portals, URLs, etc.)
    .replace(/\s*(?:మూలం|ఆధారం|Source)\s*[:：-]?\s*[^.?!]*(?:wikipedia|wikidata|goir|esakshi|mplads|egramswaraj|meekosam|rtionline|rera|https?:\/\/\S+)[^.?!]*[.?!]?/giu, ' ')
    .replace(/\b(?:Wikipedia|Wikidata|goir\.ap\.gov\.in|eSAKSHI|mplads\.gov\.in|egramswaraj\.gov\.in|meekosam\.ap\.gov\.in|rtionline\.ap\.gov\.in|rera\.ap\.gov\.in)\b/gi, '')
    .replace(/https?:\/\/\S+/gi, '')
    // Remove filler explanations (including full boilerplate "X జిల్లా గురించిన ఈ విషయం నిజమే.")
    .replace(/\s*[^.?!]*ఈ\s+విషయం\s+నిజమే\.?/gu, ' ')
    .replace(/\s*ధృవీకరించిన\s+సమాచారాన్ని\s+త్వరలో\s+అందిస్తాము\.?/gu, ' ')
    // Remove follow lines from SPOKEN narration (shown on-screen only!)
    .replace(/[—–-]*\s*@publicpunch90\s*ను\s*ఫాలో\s*అవ్వండి\.?/giu, ' ')
    .replace(/[—–-]*\s*పబ్లిక్\s*పంచ్\s*ను\s*ఫాలో\s*అవ్వండి\.?/giu, ' ')
    .replace(/\s*మరిన్ని[^.?!]*ఫాలో\s*అవ్వండి\.?/giu, ' ')
    .replace(/\s*ఫాలో\s*అవ్వండి\.?/giu, ' ')
    // Strip stray emojis/symbols while keeping Telugu combining marks (\p{M})
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\s]/gu, '')
    .replace(/మాకు\s+తెలుసా/gu, 'మీకు తెలుసా')
    .replace(/\s+([?.!,])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strip repeated Telugu hook phrases from the start of body text. */
export function stripLeadingHook(text = '') {
  return String(text)
    .replace(/^(?:ఇది\s+)?(?:మీకు\s+తెలుసా|నిజమా,?\s*అబద్ధమా|ఇది\s+అరుదైన\s+రికార్డు)\s*[?.!,—–-]*\s*/u, '')
    .trim();
}

/**
 * Split text into sentences WITHOUT splitting after Telugu/Latin initials
 * (e.g. "టి. జి. భరత్", "వై. బాలనాగి రెడ్డి", "T. G. Bharath", "క్రీ.శ.", "డా.", "రూ.").
 */
export function splitSentencesSafe(text = '') {
  const cleaned = String(text || '').trim();
  if (!cleaned) return [];
  const rawParts = cleaned.split(/\s+/);
  const sentences = [];
  let buf = [];
  const isInitialOrAbbrev = (tok) => {
    if (!tok.endsWith('.')) return false;
    const bare = tok.replace(/\.+$/, '');
    if (bare.length <= 2) return true;
    // Telugu short syllable initials like టి., జి., వై., సి., ఎం., కె., పి., డా., రూ., క్రీ.
    if (/^[\u0C00-\u0C7F]{1,3}$/u.test(bare)) return true;
    return /^(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|No|Rs|INR|kree|sh)$/i.test(bare);
  };
  for (const tok of rawParts) {
    buf.push(tok);
    if (/[?!]$/.test(tok) || (tok.endsWith('.') && !isInitialOrAbbrev(tok))) {
      sentences.push(buf.join(' ').trim());
      buf = [];
    }
  }
  if (buf.length > 0) sentences.push(buf.join(' ').trim());
  return sentences.filter(Boolean);
}

/** Split text into crisp sentences and drop exact/near duplicates. */
export function dedupeSentences(segments = []) {
  const seen = new Set();
  const output = [];
  for (const seg of segments) {
    const cleaned = stripLabelsAndSources(seg);
    if (!cleaned) continue;
    const parts = splitSentencesSafe(cleaned);
    for (const part of parts) {
      const sentence = part.trim();
      const key = normalizeForDedupe(sentence);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      output.push(sentence);
    }
  }
  return output;
}

/** Check whether headline text is already substantially covered by summary text. */
export function isRedundantHeadline(headline = '', summary = '') {
  if (!headline || !summary) return false;
  const hNorm = normalizeForDedupe(headline);
  const sNorm = normalizeForDedupe(summary);
  if (!hNorm || !sNorm) return false;
  if (sNorm.includes(hNorm)) return true;

  const hWords = hNorm.split(' ').filter((w) => w.length >= 2);
  if (hWords.length === 0) return true;
  const sWordSet = new Set(sNorm.split(' '));
  const overlap = hWords.filter((w) => sWordSet.has(w)).length;
  return overlap / hWords.length >= 0.5;
}

/** Keep a single crisp conversational sentence (safe around initials like టి. జి. భరత్). */
export function firstSentence(text = '') {
  const parts = splitSentencesSafe(stripLabelsAndSources(text));
  return parts[0] || '';
}

/** Cap spoken body text to max 2 short sentences (safe around initials). */
export function capToTwoSentences(text = '') {
  const parts = splitSentencesSafe(stripLabelsAndSources(text));
  return parts.slice(0, 2).join(' ').trim();
}

/** Count words in a string. */
export function countWords(text = '') {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

/** Return true when a fact fits within maxWords (or has a clean first sentence <= maxWords). */
export function shortenFactToWordLimit(text = '', maxWords = 30) {
  const cleaned = stripLabelsAndSources(text);
  if (!cleaned) return { ok: false, text: '' };
  if (countWords(cleaned) <= maxWords) return { ok: true, text: cleaned };
  const parts = splitSentencesSafe(cleaned);
  let acc = '';
  for (const p of parts) {
    const candidate = acc ? `${acc} ${p}` : p;
    if (countWords(candidate) <= maxWords) {
      acc = candidate;
    } else {
      break;
    }
  }
  if (acc && countWords(acc) <= maxWords) return { ok: true, text: acc };
  return { ok: false, text: '' };
}

/** Ensure a rewritten fact adds zero new numeric tokens compared to the source text. */
export function validateNoNewNumbers(originalText = '', rewrittenText = '') {
  const extract = (t) => new Set([...String(t || '').matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, '')));
  const orig = extract(originalText);
  const next = extract(rewrittenText);
  for (const n of next) {
    if (!orig.has(n)) {
      return { ok: false, reason: `Rewrite added unverified number "${n}".` };
    }
  }
  return { ok: true };
}

/**
 * Make Telugu narration sound natural when spoken
 * ("₹1 కోటి" -> "ఒక కోటి రూపాయలు", no "రూపాయి" before amounts, no clunky parenthetical acronyms).
 */
export function normalizeForSpeech(text = '') {
  return String(text)
    .replace(/\s*\([A-Z0-9\s.&/-]{2,14}\)/g, '')
    // Speak "₹1 కోటి" / "1 కోటి" naturally as "ఒక కోటి రూపాయలు" with clean surrounding space
    .replace(/(?:₹|రూ\.?|రూపాయి|Rs\.?|INR)?\s*1\s*కోటి(?:\s*రూపాయలు)?/giu, ' ఒక కోటి రూపాయలు')
    // Single pass: strip leading currency prefixes before numbers
    .replace(
      /(?:^|(?<=[\s(,;:]))(?:₹|రూ\.?|రూపాయి|Rs\.?|INR)\s*(\d[\d,]*(?:\.\d+)?)(?![\d.])(\s*(?:లక్ష|కోట్|వేల|వేలు|రూపాయ|lakh|crore|thousand))?/giu,
      (_, num, unit = '') => (unit ? `${num}${unit}` : `${num} రూపాయలు`)
    )
    .replace(/\s+([?.!,])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Hide a district or place name in a True/False statement when present,
 * so the reel can reveal it in the answer after the 2-second pause.
 */
export function hidePlaceInStatement(statementTe = '', districtTe = '') {
  const s = stripLabelsAndSources(statementTe);
  const dist = String(districtTe || '').replace(/\s*జిల్లా\s*$/u, '').trim();
  if (!s || !dist) return { text: s, hidden: false, hiddenTerm: '' };

  if (s.includes(`${dist} జిల్లాలో`)) {
    return {
      text: s.replace(`${dist} జిల్లాలో`, 'ఆంధ్రప్రదేశ్‌లో ఒక జిల్లాలో'),
      hidden: true,
      hiddenTerm: dist
    };
  }
  if (s.includes(`${dist} జిల్లా`)) {
    return {
      text: s.replace(`${dist} జిల్లా`, 'ఈ జిల్లా'),
      hidden: true,
      hiddenTerm: dist
    };
  }
  if (s.includes(dist)) {
    return {
      text: s.replace(dist, 'ఓ పట్టణం'),
      hidden: true,
      hiddenTerm: dist
    };
  }
  return { text: s, hidden: false, hiddenTerm: '' };
}

/** Detect whether a payload is a True/False reel. */
export function isTrueFalsePayload(data = {}) {
  if (data.is_true_false === true) return true;
  if (data.slot === 'true_false') return true;
  if (data.true_false_variant?.statement_te) return true;
  return /నిజమా,?\s*అబద్ధమా/u.test(String(data.hook_te || data.badge || ''));
}

/** Build compact source + photo credit string for on-screen small footer and captions. */
export function buildCreditLine(data = {}, bgCredit = '') {
  const parts = [];
  const source = String(data.source || '').trim();
  if (source) {
    parts.push(`మూలం: ${source}`);
  }
  const photo = String(bgCredit || data.bg_credit || '').trim();
  if (photo && (data.has_bg_photo !== false || bgCredit)) {
    parts.push(`ఫోటో: ${photo}`);
  }
  return parts.join(' • ');
}

/**
 * Build structured narration parts and slide-aligned text for any reel category.
 *
 * True/False:
 *   part1: rotated opening + short statement (place hidden when possible)
 *   pause: 2.0 seconds
 *   part2: answer (with place reveal + optional detail) + rotated fact ask
 *
 * All other categories:
 *   part1: rotated opening (5 per category) + concise body (max 2 short sentences) + category ask
 *   pause: 0
 *   part2: ''
 *
 * Follow CTA is ALWAYS returned strictly as `onScreenFollowTe` (never spoken).
 */
export function buildReelScriptParts(data = {}) {
  const category = resolveCategory(data);
  const trueFalse = category === 'true_false';
  const openingTe = pickOpeningTe(category, data);
  const askTe = pickAskTe(data);
  const placeName = data.town || data.city || data.allowed_record?.town || '';
  const districtTe = String(data.district_te || data.allowed_record?.district_te || '')
    .replace(/\s*జిల్లా\s*$/u, '')
    .trim();

  if (trueFalse) {
    const tf = data.true_false_variant || {};
    const rawStatement = replaceUnresolvedPronouns(
      tf.statement_te || data.tf_statement_te || data.headline_te || '',
      placeName
    );
    const rawDistToHide = tf.swapped_district_te || districtTe;
    const hideResult = hidePlaceInStatement(rawStatement, rawDistToHide);
    const statement = firstSentence(stripLeadingHook(hideResult.text));

    let answer = stripLabelsAndSources(tf.answer_te || data.tf_answer_te || '');
    if (!answer) {
      const m = String(data.summary_te || '').match(/(నిజం!|అబద్ధం!)/u);
      answer = m ? m[1] : 'నిజం!';
    }
    const rawDetail = stripLabelsAndSources(tf.explanation_te || data.tf_detail_te || '');
    let revealLine = '';
    if (hideResult.hidden && districtTe) {
      revealLine = answer.includes('అబద్ధం')
        ? `ఇది ${districtTe} జిల్లాలో ఉంది.`
        : `ఇది ${districtTe} జిల్లాలోనే ఉంది.`;
    } else if (rawDetail && !/ఈ\s+విషయం\s+నిజమే/u.test(rawDetail)) {
      revealLine = firstSentence(rawDetail);
    } else if (districtTe && !statement.includes(districtTe)) {
      revealLine = `ఇది ${districtTe} జిల్లాలో ఉంది.`;
    }

    const part1 = normalizeForSpeech(dedupeSentences([openingTe, statement]).join(' '));
    const part2 = normalizeForSpeech(dedupeSentences([answer, revealLine, askTe]).join(' '));

    return {
      category,
      layoutVariant: pickLayoutVariant(data),
      isTrueFalse: true,
      part1,
      part2,
      pauseSeconds: 2,
      fullScript: [part1, part2].filter(Boolean).join(' ... '),
      askTe,
      onScreenFollowTe: ON_SCREEN_FOLLOW_TE,
      slideData: {
        slide1Badge: 'నిజమా, అబద్ధమా?',
        slide1Chip1: hideResult.hidden ? 'ఏ జిల్లా?' : (districtTe ? `${districtTe} జిల్లా` : ''),
        slide1Chip2: 'ఆలోచించండి',
        slide1Hook: openingTe,
        slide1Headline: '',
        slide2Label: 'ఇది నిజమా, అబద్ధమా?',
        slide2Main: statement,
        slide2Sub: 'నిజం / అబద్ధం?',
        slide3Title: 'సమాధానం',
        slide3Body: [answer, revealLine].filter(Boolean).join(' '),
        slide4Ask: askTe
      }
    };
  }

  // Non-True/False categories: 5 rotating opening -> concise body (<=2 sentences) -> category ask
  const rawHeadline = stripLeadingHook(
    replaceUnresolvedPronouns(stripLabelsAndSources(data.headline_te || data.headline_en || ''), placeName)
  );
  const rawSummary = stripLeadingHook(
    replaceUnresolvedPronouns(stripLabelsAndSources(data.summary_te || ''), placeName)
  );

  // For meet_mp & meet_mla: keep all 3 sentences for the 3-Fact Accountability Formula (28-38s)
  const bodySegments = [];
  if (category === 'meet_mp' || category === 'meet_mla') {
    const parts = splitSentencesSafe(rawSummary || rawHeadline);
    bodySegments.push(parts.slice(0, 3).join(' ').trim());
  } else if (category === 'village_next') {
    bodySegments.push(capToTwoSentences(rawSummary || rawHeadline));
  } else if (rawSummary) {
    if (rawHeadline && !isRedundantHeadline(rawHeadline, rawSummary)) {
      bodySegments.push(firstSentence(rawHeadline));
    }
    bodySegments.push(capToTwoSentences(rawSummary));
  } else if (rawHeadline) {
    bodySegments.push(capToTwoSentences(rawHeadline));
  }

  const part1 = normalizeForSpeech(dedupeSentences([openingTe, ...bodySegments, askTe]).join(' '));

  return {
    category,
    layoutVariant: pickLayoutVariant(data),
    isTrueFalse: false,
    part1,
    part2: '',
    pauseSeconds: 0,
    fullScript: part1,
    askTe,
    onScreenFollowTe: ON_SCREEN_FOLLOW_TE,
    slideData: {
      slide1Badge: data.badge_te || data.badge || '',
      slide1Chip1: data.go_number_te || data.go_number || '',
      slide1Chip2: data.department_te || data.department || '',
      slide1Hook: openingTe,
      slide1Headline: '',
      slide2Label: data.order_type_te || data.order_type || 'ముఖ్య విషయం',
      slide2Main: data.amount_display_te || data.amount_display || '',
      slide2Sub: rawHeadline || '',
      slide3Title: 'పూర్తి వివరాలు',
      slide3Body: capToTwoSentences(rawSummary || rawHeadline || ''),
      slide4Ask: askTe
    }
  };
}
