import { splitTeluguSentences } from './sentence_timing.mjs';

export const ALL_SCENES = Object.freeze([
  // Original 4 (generalized, zero pension wording/numbers)
  'coin_counter',
  'bar_race',
  'split_card',
  'people_grid',
  // Civic / topic 7
  'court_case',
  'checklist',
  'document_check',
  'phone_scam',
  'bill_breakdown',
  'map_location',
  'question_ending',
  // General 8
  'big_number',
  'before_after',
  'timeline',
  'step_by_step',
  'myth_vs_fact',
  'question_answer',
  'quote_card',
  'character_talking',
  // Signature Avva 3
  'avva_reaction',
  'avva_slate',
  'avva_punchline'
]);

export const TRANSITIONS = Object.freeze([
  'circle_iris',
  'wipe_left',
  'wipe_up',
  'split_curtain',
  'diamond'
]);

const SCENE_SET = new Set(ALL_SCENES);

/** Deterministic seeded integer hash from a string (no Math.random()). */
export function hashSeed(str = '') {
  let h = 2166136261;
  const s = String(str || 'publicpunch');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Avalanche mix so sequential IDs/indices hit all buckets uniformly
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic PRNG value in [0, 1). */
export function seededRand(seed, idx = 0) {
  const x = Math.sin((seed + 1) * 0.001 + idx * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Extract numeric tokens safely (used only to ground claim checks, never invent figures). */
function extractNumericValues(text = '') {
  const out = [];
  for (const m of String(text || '').matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const clean = Number(m[0].replace(/,/g, ''));
    if (Number.isFinite(clean)) out.push({ raw: m[0], value: clean });
  }
  return out;
}

/** Score candidate scenes for a chapter based on content & explicit rules:
 *  - comparison -> bar_race
 *  - steps -> step_by_step
 *  - one figure -> big_number
 */
export function rankScenesForChapter(chapter = {}, { isFirst = false, isLast = false, seed = 0, chapterIndex = 0 } = {}) {
  const text = [
    chapter.chapter_title,
    chapter.title,
    chapter.stat_label,
    chapter.stat_value,
    chapter.stat_sub,
    chapter.visual,
    chapter.narration,
    ...(Array.isArray(chapter.bullets) ? chapter.bullets : [])
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const scores = new Map();
  const bump = (name, pts) => {
    if (!SCENE_SET.has(name)) return;
    scores.set(name, (scores.get(name) || 0) + pts);
  };

  // Explicit creator note / quote view
  if (chapter.is_my_view || chapter.is_creator_note || /(నా అభిప్రాయం|నా సలహా|క్రియేటర్ మాట)/u.test(text)) {
    bump('quote_card', 100);
    bump('character_talking', 70);
  }

  // Ending question
  if (isLast && (/\?|మీ అభిప్రాయం|కామెంట్|మీరేమంటారు|ఎలా అనిపిస్తుంది/u.test(text))) {
    bump('question_ending', 95);
    bump('character_talking', 45);
  }

  // Strong explicit structural rules requested by user:
  const hasBars = Array.isArray(chapter.chart_bars) && chapter.chart_bars.length >= 2;
  const hasComparison = hasBars || /\b(vs|versus|compare|comparison|more than|less than|higher|lower)\b|(పోలిక|పోల్చితే|ఎక్కువ|తక్కువ|మధ్య తేడా|కంటే)/iu.test(text);
  if (hasComparison) {
    bump('bar_race', hasBars ? 92 : 76);
    bump('before_after', 48);
  }

  const hasSteps = /\b(step|steps|how to|apply|procedure|guide)\b|(దశలు|దశలవారీ|ఎలా|దరఖాస్తు|అప్లై|విధానం|ముందు.*తర్వాత)/iu.test(text) ||
    (Array.isArray(chapter.bullets) && chapter.bullets.length >= 3 && /(1\.|2\.|ముందు|తర్వాత|చివరికి)/u.test(text));
  if (hasSteps) {
    bump('step_by_step', 86);
    bump('checklist', 58);
  }

  // Count distinct figures in chapter
  const nums = extractNumericValues(`${chapter.stat_value || ''} ${chapter.title || ''} ${chapter.narration || ''}`);
  const uniqueVals = new Set(nums.map((n) => n.value));
  const hasOneFigure = !hasComparison && !hasSteps && (uniqueVals.size === 1 || (Boolean(chapter.stat_value) && !hasBars));
  if (hasOneFigure) {
    bump('big_number', 80);
    if (/₹|రూ|కోట్|లక్ష|rupee|fee|penalty|fine|ఫీజు|జరిమానా|ఖర్చు|డబ్బు/iu.test(text)) {
      bump('coin_counter', 62);
    }
  }

  // Topic-specific signals
  if (/\b(court|judge|order|appeal|notice|law|act|rule|verdict|hearing|tribunal)\b|(కోర్టు|న్యాయం|ఉత్తర్వు|అప్పీల్|నోటీసు|చట్టం|తీర్పు|జరిమానా|హక్కు)/iu.test(text)) {
    bump('court_case', 74);
  }
  if (/\b(checklist|verify|items|list|bring|remember|keep ready)\b|(జాబితా|చెక్‌లిస్ట్|సిద్ధంగా|గుర్తుంచుకోండి|సరిచూసుకోండి|ఇవి చూడండి)/iu.test(text)) {
    bump('checklist', 72);
  }
  if (/\b(document|record|paper|certificate|form|receipt|ec|patta|passbook|deed|file|rti)\b|(పత్రం|పత్రాలు|రికార్డు|రశీదు|ఫారం|పాస్‌బుక్|ఈసీ|దరఖాస్తు|సర్టిఫికెట్|ప్రూఫ్)/iu.test(text) || chapter.proof_screen) {
    bump('document_check', 75);
  }
  if (/\b(scam|fraud|otp|fake call|phishing|cyber|urgency|hurry|spam|alert)\b|(స్కామ్|మోసం|ఓటీపీ|ఫోన్ కాల్|తొందరపెడితే|లింక్|అలర్ట్|హెచ్చరిక)/iu.test(text)) {
    bump('phone_scam', 90);
  }
  if (/\b(bill|tariff|slab|unit|kwh|charge|electricity|power|tax|receipt|breakdown)\b|(బిల్లు|విద్యుత్|కరెంట్|యూనిట్|స్లాబ్|ఛార్జ్|విభజన|మొత్తం ఖర్చు|లెక్క)/iu.test(text)) {
    bump('bill_breakdown', 88);
  }
  if (/\b(district|village|mandal|town|city|constituency|map|location|region|andhra)\b|(జిల్లా|ఊరు|ఊరి|మండలం|పట్టణం|నియోజకవర్గం|ప్రాంతం|ఆంధ్రప్రదేశ్)/iu.test(text)) {
    bump('map_location', 70);
  }
  if (/\b(myth|fact|true|false|rumor|misconception)\b|(అపోహ|వాస్తవం|నిజమా|అబద్ధం|తప్పుగా అనుకునే)/iu.test(text)) {
    bump('myth_vs_fact', 86);
  }
  if (/\b(before|after|earlier|now|changed|increase|decrease|was|became)\b|(ముందు|తర్వాత|గతంలో|ఇప్పుడు|మార్పు|పెరిగింది|తగ్గింది)/iu.test(text)) {
    bump('before_after', 70);
  }
  if (/\b(timeline|history|year|years|days|deadline|month|date)\b|(కాలక్రమేణా|గడువు|రోజుల్లో|తేదీ|ఏడాది|సమయం|సంవత్సరం)/iu.test(text)) {
    bump('timeline', 64);
  }
  if (/\b(share|split|ratio|percent|percentage|%)\b|(వాటా|శాతం|భాగం|పంపిణీ)/iu.test(text)) {
    bump('split_card', 74);
  }
  if (/\b(people|families|citizens|households|beneficiaries|population|students|farmers)\b|(ప్రజలు|కుటుంబాలు|పౌరులు|మంది|రైతులు|విద్యార్థులు|లక్షల మంది)/iu.test(text)) {
    bump('people_grid', 68);
  }
  if (/\?|ఏమిటి|ఎందుకు|ఎలా తెలుసుకోవాలి|ప్రశ్న/u.test(text)) {
    bump('question_answer', 56);
    bump('question_ending', isLast ? 90 : 30);
  }

  // Ensure every scene has a tiny deterministic baseline tie-breaker so videos vary
  const ordered = ALL_SCENES.map((name, idx) => {
    const base = scores.get(name) || (isFirst && name === 'character_talking' ? 28 : 10);
    const jitter = seededRand(seed + chapterIndex * 31, idx) * 8;
    return { name, score: base + jitter };
  });

  ordered.sort((a, b) => b.score - a.score);
  return ordered.map((x) => x.name);
}

/** Pick appropriate character preset from topic text. */
export function inferCharacterForText(text = '', seed = 0) {
  const s = String(text || '').toLowerCase();
  if (/(రైతు|భూమి|పంట|వ్యవసాయ|farmer|land|crop|patta|ec)/iu.test(s)) return 'farmer';
  if (/(అధికారి|కోర్టు|ఉత్తర్వు|చట్టం|నోటీసు|officer|court|order|rti|government|rule)/iu.test(s)) return 'officer';
  if (/(దుకాణం|బిల్లు|ధర|వ్యాపార|shop|bill|price|tariff|market)/iu.test(s)) return 'shopkeeper';
  if (/(విద్యార్థి|చదువు|స్కూల్|కాలేజీ|పరీక్ష|student|school|college|exam|youth)/iu.test(s)) return 'student';
  if (/(కుటుంబం|ఇంటి|విద్యుత్|కరెంట్|స్కామ్|ఓటీపీ|homemaker|family|home|scam|otp|electricity)/iu.test(s)) return 'homemaker';
  const pool = ['homemaker', 'farmer', 'officer', 'shopkeeper', 'student', 'granny'];
  return pool[seed % pool.length];
}

/** Build structured data payload for a chosen scene strictly from chapter & episode claims.
 *  Never hardcodes pension figures or invents numbers.
 */
export function buildSceneData(sceneName, chapter = {}, episode = {}) {
  const explicit = chapter.scene_data || chapter.data;
  const sentences = splitTeluguSentences(chapter.narration || '');
  const bullets = Array.isArray(chapter.bullets) ? chapter.bullets.filter(Boolean) : [];
  const bars = Array.isArray(chapter.chart_bars) ? chapter.chart_bars : [];
  const textBlob = `${chapter.title || ''} ${chapter.narration || ''} ${episode.title_te || ''}`;
  const character = explicit?.character || chapter.character || inferCharacterForText(textBlob, hashSeed(episode.episode_id || chapter.title || ''));
  const badgeTag = explicit?.badge_tag || (episode.is_sample ? 'SAMPLE' : '');

  const base = {
    is_sample: Boolean(episode.is_sample || explicit?.is_sample),
    badge_tag: badgeTag,
    character,
    title: chapter.title || chapter.chapter_title || ''
  };

  if (explicit && typeof explicit === 'object') {
    return { ...base, ...explicit };
  }

  switch (sceneName) {
    case 'coin_counter':
    case 'big_number': {
      const m = String(chapter.stat_value || '').match(/^([₹$€]?)([\d,]+(?:\.\d+)?)\s*(.*)$/);
      const prefix = m ? m[1] : (String(chapter.stat_value || '').includes('₹') ? '₹' : '');
      const value = m ? Number(m[2].replace(/,/g, '')) : (bars[0]?.value ?? null);
      const unit = m ? m[3].trim() : (chapter.stat_sub || '');
      return {
        ...base,
        prefix,
        value,
        unit,
        subtitle: chapter.stat_label || chapter.stat_sub || bullets[0] || sentences[0] || '',
        display: chapter.stat_value || (value !== null ? String(value) : chapter.title || '')
      };
    }

    case 'bar_race': {
      const mappedBars = bars.map((b) => ({
        label: b.label || '',
        sub: b.sub || '',
        value: Number(b.value) || 0,
        display: b.display ?? String(b.value ?? '')
      }));
      return {
        ...base,
        bars: mappedBars.length > 0 ? mappedBars : bullets.slice(0, 3).map((b, i) => ({ label: b, value: i + 1, display: '' }))
      };
    }

    case 'split_card': {
      const b0 = bars[0];
      const b1 = bars[1];
      const v0 = Number(b0?.value) || 0;
      const v1 = Number(b1?.value) || 0;
      return {
        ...base,
        total_value: v0 + v1,
        total_display: chapter.stat_value || '',
        left_value: v0,
        right_value: v1,
        left_label: b0 ? `${b0.label} ${b0.display ?? b0.value}` : (bullets[0] || ''),
        right_label: b1 ? `${b1.label} ${b1.display ?? b1.value}` : (bullets[1] || ''),
        callout: chapter.stat_sub || bullets[2] || ''
      };
    }

    case 'people_grid': {
      const numMatch = String(chapter.stat_value || '').match(/[\d,]+(?:\.\d+)?/);
      const total = numMatch ? Number(numMatch[0].replace(/,/g, '')) : 20;
      return {
        ...base,
        total_value: total,
        total_icons: Math.min(40, Math.max(12, Math.round(total))),
        drop_value: 0,
        unit: chapter.stat_sub || '',
        legend: bullets[0] || '',
        bubble_text: sentences[sentences.length - 1] || ''
      };
    }

    case 'court_case':
      return {
        ...base,
        left_label: bullets[0] || sentences[0] || 'పౌరుడి హక్కు',
        right_label: bullets[1] || sentences[1] || 'చట్టపరమైన గడువు',
        status_badge: chapter.stat_value || 'నిబంధన',
        subtitle: chapter.stat_sub || bullets[2] || ''
      };

    case 'checklist':
      return {
        ...base,
        items: (bullets.length > 0 ? bullets : sentences).slice(0, 5).map((txt) => ({ text: txt }))
      };

    case 'document_check': {
      const ps = chapter.proof_screen || {};
      const rows = Array.isArray(ps.rows) ? ps.rows.map((r) => `${r.label}: ${r.value}`) : [];
      return {
        ...base,
        doc_header: ps.proof_title || chapter.chapter_title || 'పత్రం పరిశీలన',
        subtitle: ps.proof_source_label || chapter.stat_sub || '',
        lines: (rows.length > 0 ? rows : (bullets.length > 0 ? bullets : sentences)).slice(0, 5),
        redacted: Boolean(ps.redacted),
        stamp_text: chapter.stat_value || 'సరిచూడండి',
        stamp_ok: true
      };
    }

    case 'phone_scam':
      return {
        ...base,
        caller_label: chapter.stat_label || 'అపరిచిత కాల్',
        alert_sub: chapter.stat_value || 'హెచ్చరిక',
        stop_label: 'ఆగండి',
        tips: (bullets.length > 0 ? bullets : sentences).slice(0, 3)
      };

    case 'bill_breakdown':
      return {
        ...base,
        header: chapter.chapter_title || 'బిల్లు వివరాలు',
        items: bars.length > 0
          ? bars.slice(0, 6).map((b) => ({ label: b.label, value: Number(b.value) || 0, display: b.display ?? String(b.value) }))
          : (bullets.length > 0 ? bullets : sentences).slice(0, 4).map((t, i) => ({ label: t, value: i + 1, display: '' })),
        total_label: 'మొత్తం',
        total_display: chapter.stat_value || ''
      };

    case 'map_location':
      return {
        ...base,
        location: episode.district_te || 'ఆంధ్రప్రదేశ్',
        stats: bars.length > 0
          ? bars.slice(0, 3).map((b) => ({ label: b.label, value: b.display ?? String(b.value) }))
          : (bullets.length > 0 ? bullets : sentences).slice(0, 3).map((t) => ({ label: chapter.stat_label || 'వివరం', value: t }))
      };

    case 'question_ending':
      return {
        ...base,
        question: chapter.title || sentences[0] || '',
        cta: chapter.stat_value || bullets[0] || '@publicpunch90'
      };

    case 'before_after':
      return {
        ...base,
        before_label: bars[0]?.label || 'ముందు',
        before_value: bars[0]?.display ?? String(bars[0]?.value ?? bullets[0] ?? ''),
        before_sub: bars[0]?.sub || '',
        after_label: bars[1]?.label || 'తర్వాత',
        after_value: bars[1]?.display ?? String(bars[1]?.value ?? bullets[1] ?? ''),
        after_sub: bars[1]?.sub || ''
      };

    case 'timeline':
      return {
        ...base,
        events: (bullets.length > 0 ? bullets : sentences).slice(0, 4).map((txt, idx) => ({
          label: `దశ ${idx + 1}`,
          title: txt
        }))
      };

    case 'step_by_step':
      return {
        ...base,
        steps: (bullets.length > 0 ? bullets : sentences).slice(0, 4).map((txt) => ({ title: txt }))
      };

    case 'myth_vs_fact':
      return {
        ...base,
        myth: bullets[0] || sentences[0] || '',
        fact: bullets[1] || sentences[1] || chapter.title || ''
      };

    case 'question_answer':
      return {
        ...base,
        question: chapter.title || sentences[0] || '',
        answer: bullets[0] || sentences.slice(1).join(' ') || sentences[0] || ''
      };

    case 'quote_card':
      return {
        ...base,
        quote: chapter.narration || bullets[0] || chapter.title || '',
        speaker: chapter.stat_label || 'క్రియేటర్ మాట',
        role_label: chapter.chapter_title || ''
      };

    case 'character_talking':
    default:
      return {
        ...base,
        speaker_label: chapter.chapter_title || '',
        lines: sentences.length > 0 ? sentences : [chapter.title || '']
      };
  }
}

/** Validate that a scene has the minimal non-empty data needed to render meaningfully. */
export function validateSceneData(sceneName, data = {}) {
  if (!SCENE_SET.has(sceneName)) {
    return { ok: false, reason: `Unknown scene "${sceneName}".` };
  }
  if (!data || typeof data !== 'object') {
    return { ok: false, reason: `Missing data object for scene "${sceneName}".` };
  }

  const nonEmpty = (v) => v !== null && v !== undefined && String(v).trim().length > 0;

  switch (sceneName) {
    case 'coin_counter':
    case 'big_number':
      if (!nonEmpty(data.value) && !nonEmpty(data.display)) {
        return { ok: false, reason: `${sceneName} requires "value" or "display".` };
      }
      return { ok: true };
    case 'bar_race':
      if (!Array.isArray(data.bars) || data.bars.length === 0) {
        return { ok: false, reason: 'bar_race requires non-empty "bars" array.' };
      }
      return { ok: true };
    case 'split_card':
      if (!(Number(data.total_value) > 0) && !nonEmpty(data.total_display)) {
        return { ok: false, reason: 'split_card requires "total_value" > 0 or "total_display".' };
      }
      return { ok: true };
    case 'people_grid':
      if (!(Number(data.total_value ?? data.total_count) > 0)) {
        return { ok: false, reason: 'people_grid requires "total_value" > 0.' };
      }
      return { ok: true };
    case 'checklist':
      if (!Array.isArray(data.items) || data.items.length === 0) {
        return { ok: false, reason: 'checklist requires non-empty "items".' };
      }
      return { ok: true };
    case 'bill_breakdown':
      if (!Array.isArray(data.items) || data.items.length === 0) {
        return { ok: false, reason: 'bill_breakdown requires non-empty "items".' };
      }
      return { ok: true };
    case 'timeline':
      if (!Array.isArray(data.events) || data.events.length === 0) {
        return { ok: false, reason: 'timeline requires non-empty "events".' };
      }
      return { ok: true };
    case 'step_by_step':
      if (!Array.isArray(data.steps) || data.steps.length === 0) {
        return { ok: false, reason: 'step_by_step requires non-empty "steps".' };
      }
      return { ok: true };
    case 'quote_card':
      if (!nonEmpty(data.quote) && !nonEmpty(data.text)) {
        return { ok: false, reason: 'quote_card requires "quote" text.' };
      }
      return { ok: true };
    case 'question_ending':
      if (!nonEmpty(data.question) && !nonEmpty(data.title)) {
        return { ok: false, reason: 'question_ending requires "question" or "title".' };
      }
      return { ok: true };
    case 'question_answer':
      if (!nonEmpty(data.question) && !nonEmpty(data.answer)) {
        return { ok: false, reason: 'question_answer requires "question" or "answer".' };
      }
      return { ok: true };
    case 'myth_vs_fact':
      if (!nonEmpty(data.myth) && !nonEmpty(data.fact)) {
        return { ok: false, reason: 'myth_vs_fact requires "myth" or "fact".' };
      }
      return { ok: true };
    case 'before_after':
      if (!nonEmpty(data.before_value) && !nonEmpty(data.after_value)) {
        return { ok: false, reason: 'before_after requires "before_value" or "after_value".' };
      }
      return { ok: true };
    case 'character_talking':
      if (!nonEmpty(data.title) && (!Array.isArray(data.lines) || data.lines.length === 0) && !nonEmpty(data.text)) {
        return { ok: false, reason: 'character_talking requires "lines", "text", or "title".' };
      }
      return { ok: true };
    case 'avva_reaction':
    case 'avva_punchline':
      if (!nonEmpty(data.line) && !nonEmpty(data.reaction_line) && !nonEmpty(data.avva_line) && !nonEmpty(data.title)) {
        return { ok: false, reason: `${sceneName} requires "line" or "title".` };
      }
      return { ok: true };
    case 'avva_slate':
      if (!nonEmpty(data.formula) && !nonEmpty(data.result_display) && !nonEmpty(data.value)) {
        return { ok: false, reason: 'avva_slate requires "formula", "value", or "result_display".' };
      }
      return { ok: true };
    default:
      if (!nonEmpty(data.title) && !nonEmpty(data.doc_header) && !nonEmpty(data.location) && !nonEmpty(data.caller_label)) {
        return { ok: false, reason: `${sceneName} is missing title/content data.` };
      }
      return { ok: true };
  }
}

/**
 * Assign scenes for every chapter in an episode:
 *  - Respects explicit scene choice when valid
 *  - Auto-selects from content otherwise (comparison -> bar_race, steps -> step_by_step, one figure -> big_number)
 *  - NEVER repeats the same scene twice in a row
 *  - Varies order deterministically between videos using episode_id seed
 */
export function assignScenesForEpisode(episode = {}) {
  const chapters = Array.isArray(episode.chapters) ? episode.chapters : [];
  const seed = hashSeed(episode.episode_id || episode.title_te || 'default');
  const assignments = [];
  let prevScene = null;

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i] || {};
    const requested = String(ch.scene || ch.scene_name || '').trim();
    const ranked = rankScenesForChapter(ch, {
      isFirst: i === 0,
      isLast: i === chapters.length - 1,
      seed,
      chapterIndex: i
    });

    let chosen = null;
    if (requested && SCENE_SET.has(requested) && requested !== prevScene) {
      const candidateData = buildSceneData(requested, ch, episode);
      if (validateSceneData(requested, candidateData).ok) {
        chosen = requested;
      }
    }

    if (!chosen) {
      for (const candidate of ranked) {
        if (candidate === prevScene) continue;
        const data = buildSceneData(candidate, ch, episode);
        if (validateSceneData(candidate, data).ok) {
          chosen = candidate;
          break;
        }
      }
    }

    if (!chosen) {
      chosen = prevScene === 'character_talking' ? 'quote_card' : 'character_talking';
    }

    const data = buildSceneData(chosen, ch, episode);
    const transIdx = (seed + i) % TRANSITIONS.length;
    assignments.push({
      scene: chosen,
      data,
      transition: TRANSITIONS[transIdx],
      explicitInvalid: Boolean(requested && !SCENE_SET.has(requested))
    });
    prevScene = chosen;
  }

  return assignments;
}

/** Verify all numeric figures inside scene_data/data are grounded in script.claims. */
export function checkSceneDataNumbersGrounded(script = {}) {
  const claims = Array.isArray(script.claims) ? script.claims : [];
  const claimCorpus = claims
    .map((c) => [c.text, c.value, c.source_quote, c.backup_source_quote].filter(Boolean).join(' '))
    .join(' ');
  const claimNums = new Set(extractNumericValues(claimCorpus).map((n) => n.value));
  const unmatched = [];

  for (const scene of script.scenes || []) {
    const sd = scene?.scene_data || scene?.data;
    if (!sd || typeof sd !== 'object') continue;
    const rawStr = JSON.stringify(sd);
    // Ignore visual-only layout coordinates/booleans/decimals flag
    const stripped = rawStr
      .replace(/"(?:pin_x|pin_y|decimals|highlight_index|total_icons|drop_icons|is_sample|show_character|stamp_ok)"\s*:\s*-?\d+(?:\.\d+)?/g, '');
    for (const n of extractNumericValues(stripped)) {
      if (!claimNums.has(n.value)) {
        unmatched.push(String(n.value));
      }
    }
  }
  return { ok: unmatched.length === 0, unmatched: [...new Set(unmatched)] };
}
