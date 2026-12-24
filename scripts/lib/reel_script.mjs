/**
 * Pure narration script assembly & slide-matching helpers for Public Punch Reels.
 * Used by scripts/render_reel.mjs, scripts/collect_district.mjs, and unit tests.
 */

export const ON_SCREEN_FOLLOW_TE = '@publicpunch90 ను ఫాలో అవ్వండి';

export const ROTATING_ASKS = Object.freeze([
  'మీ ఊరి గురించి ఒక ఆసక్తికరమైన విషయం కామెంట్ చేయండి.',
  'ఇది మీకు ముందే తెలుసా? తెలుసు / తెలియదు అని కామెంట్ చేయండి.',
  '[జిల్లా] వాళ్ళు అయితే ఒక లైక్ వేయండి.',
  'ఈ విషయం తెలియని మీ ఊరి వాళ్ళకి పంపండి.'
]);

/** Deterministic hash for stable ask rotation per reel. */
function stableHash(str = '') {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Pick one of the 4 rotating asks for a reel. */
export function pickAskTe(data = {}, overrideIndex = null) {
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
    // Remove labels
    .replace(/(?:^|\s)(?:ప్రశ్న|సమాధానం|అదనపు\s+వాస్తవం|మూలం|ఆధారం|సోర్స్|ఫోటో\s*క్రెడిట్)\s*:\s*/giu, ' ')
    // Remove trailing/inline source mentions (Wikipedia, Wikidata, URLs, etc.)
    .replace(/\s*(?:మూలం|ఆధారం|Source)\s*[:：-]?\s*[^.?!]*(?:wikipedia|wikidata|goir|esakshi|https?:\/\/\S+)[^.?!]*[.?!]?/giu, ' ')
    .replace(/\b(?:Wikipedia|Wikidata|goir\.ap\.gov\.in|eSAKSHI)\b/gi, '')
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

/** Split text into crisp sentences and drop exact/near duplicates. */
export function dedupeSentences(segments = []) {
  const seen = new Set();
  const output = [];
  for (const seg of segments) {
    const cleaned = stripLabelsAndSources(seg);
    if (!cleaned) continue;
    const parts = cleaned.split(/(?<=[.?!])\s+/u);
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

/** Keep a single crisp conversational sentence (first sentence if multiple). */
export function firstSentence(text = '') {
  const cleaned = stripLabelsAndSources(text);
  if (!cleaned) return '';
  const match = cleaned.match(/^(.+?[.?!])(?:\s+|$)/u);
  return (match ? match[1] : cleaned).trim();
}

/**
 * Make Telugu narration sound natural when spoken
 * (no "రూపాయి" before amounts, no clunky parenthetical acronyms).
 */
export function normalizeForSpeech(text = '') {
  return String(text)
    .replace(/\s*\([A-Z0-9\s.&/-]{2,14}\)/g, '')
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
 * Build structured narration parts and slide-aligned text for a reel.
 *
 * True/False flow:
 *   part1: hook + short statement (place hidden when possible)
 *   pause: 2.0 seconds
 *   part2: answer (with place reveal + one stored detail if available) + one ask
 *
 * Fact / other reel flow:
 *   part1: punchy opening hook + fact + one ask
 *   pause: 0
 *   part2: ''
 *
 * Follow CTA is returned strictly as `onScreenFollowTe` (never spoken).
 */
export function buildReelScriptParts(data = {}) {
  const trueFalse = isTrueFalsePayload(data);
  const askTe = pickAskTe(data);
  const districtTe = String(data.district_te || data.allowed_record?.district_te || '')
    .replace(/\s*జిల్లా\s*$/u, '')
    .trim();

  if (trueFalse) {
    const tf = data.true_false_variant || {};
    const hook = 'నిజమా, అబద్ధమా?';
    const rawStatement = tf.statement_te || data.tf_statement_te || data.headline_te || '';
    const rawDistToHide = tf.swapped_district_te || districtTe;
    const hideResult = hidePlaceInStatement(rawStatement, rawDistToHide);
    const statement = firstSentence(stripLeadingHook(hideResult.text));

    // Build crisp answer with place reveal + optional stored new detail (never "సమాధానం:", never source!)
    let answer = stripLabelsAndSources(tf.answer_te || data.tf_answer_te || '');
    if (!answer) {
      // Fallback parse from legacy summary_te if needed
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

    const part1Sentences = dedupeSentences([hook, statement]);
    const part2Sentences = dedupeSentences([answer, revealLine, askTe]);

    const part1 = normalizeForSpeech(part1Sentences.join(' '));
    const part2 = normalizeForSpeech(part2Sentences.join(' '));

    return {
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
        slide1Hook: hook,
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

  // Fact / Record / District reel: one punchy opening line -> fact -> one ask
  const hook = stripLabelsAndSources(data.hook_te || 'ఇది మీకు తెలుసా?');
  const rawHeadline = stripLeadingHook(stripLabelsAndSources(data.headline_te || data.headline_en || ''));
  const rawSummary = stripLeadingHook(stripLabelsAndSources(data.summary_te || ''));

  const bodySegments = [];
  if (rawSummary) {
    if (rawHeadline && !isRedundantHeadline(rawHeadline, rawSummary)) {
      bodySegments.push(firstSentence(rawHeadline));
    }
    bodySegments.push(rawSummary);
  } else if (rawHeadline) {
    bodySegments.push(rawHeadline);
  }

  const part1Sentences = dedupeSentences([hook, ...bodySegments, askTe]);
  const part1 = normalizeForSpeech(part1Sentences.join(' '));

  return {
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
      slide1Hook: hook,
      slide1Headline: '',
      slide2Label: data.order_type_te || data.order_type || 'ముఖ్య విషయం',
      slide2Main: data.amount_display_te || data.amount_display || '',
      slide2Sub: rawHeadline || '',
      slide3Title: 'పూర్తి వివరాలు',
      slide3Body: rawSummary || rawHeadline || '',
      slide4Ask: askTe
    }
  };
}
