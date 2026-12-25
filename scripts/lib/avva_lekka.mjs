import fs from 'node:fs';
import path from 'node:path';
import { hashSeed } from './scene_selector.mjs';

export const AVVA_CONFIG_PATH = path.resolve('config/avva_config.json');

export function loadAvvaConfig(configPath = AVVA_CONFIG_PATH) {
  return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
}

/** Deterministic code-only conversion calculator — NEVER uses AI for math! */
export function calculateAvvaConversion(bigNumberInput, { unitAmount = null, unitLabel = '', mode = 'months', divisor = null, multiplier = null, labelTe = '' } = {}) {
  const cfg = unitAmount === null ? loadAvvaConfig() : null;
  const unit = unitAmount !== null ? Number(unitAmount) : Number(cfg.unit.amount_inr);
  const label = unitLabel || cfg?.unit?.label_te || '';
  const sourceUrl = cfg?.unit?.source_url || '';

  const amount = typeof bigNumberInput === 'number'
    ? bigNumberInput
    : Number(String(bigNumberInput ?? '').replace(/[,₹\s]/g, ''));

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid big_number amount for Avva conversion: ${bigNumberInput}`);
  }

  let value = 0;
  let formula = '';
  const fmtIn = (n, dec = 0) => n.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });

  if (mode === 'divide' && divisor > 0) {
    value = amount / divisor;
    formula = `${fmtIn(amount)} ÷ ${fmtIn(divisor)} = ${fmtIn(value, Number.isInteger(value) ? 0 : 1)}`;
  } else if (mode === 'multiply' && multiplier > 0) {
    value = amount * multiplier;
    formula = `${fmtIn(amount)} × ${fmtIn(multiplier)} = ${fmtIn(value, Number.isInteger(value) ? 0 : 1)}`;
  } else if (mode === 'years') {
    if (!(unit > 0)) throw new Error('Unit amount must be > 0');
    const months = amount / unit;
    value = months / 12;
    formula = `₹${fmtIn(amount)} ÷ ₹${fmtIn(unit)} ÷ 12 = ${fmtIn(value, value < 10 ? 1 : 0)}`;
  } else {
    // Default: count of monthly units (₹amount / ₹unit)
    if (!(unit > 0)) throw new Error('Unit amount must be > 0');
    value = amount / unit;
    formula = `₹${fmtIn(amount)} ÷ ₹${fmtIn(unit)} = ${fmtIn(value, Number.isInteger(value) ? 0 : 1)}`;
  }

  const rounded = Number(value.toFixed(Number.isInteger(value) ? 0 : 1));
  return {
    value: rounded,
    formatted: fmtIn(rounded, Number.isInteger(rounded) ? 0 : 1),
    formula,
    unit_amount: unit,
    unit_label: label,
    label_te: labelTe || (mode === 'years' ? 'సంవత్సరాల యూనిట్లు' : 'నెలవారీ యూనిట్లు'),
    source_url: sourceUrl
  };
}

// Neutrality check: questions & lines must apply equally to every party — NO insults or accusations!
const DISALLOWED_PATTERNS = [
  /\b(corrupt|thief|looted|scammer|fraudster|idiot|stupid|useless|traitor|cheat|criminal|vote for|don't vote|do not vote)\b/i,
  /\b(?:tdp|ysrcp|bjp|jsp|congress|ycp)\s+(?:is\s+)?(?:worst|bad|corrupt|failed|useless|best|great)\b/i,
  /(దొంగ|అవినీతిపరుడు|మోసగాడు|చేతగాని|చెత్త|మూర్ఖుడు|ఓటు వేయండి|ఓటు వేయవద్దు|ఓటు వేయకండి)/u
];

export function validateAvvaNeutrality(text = '') {
  const s = String(text || '').trim();
  for (const re of DISALLOWED_PATTERNS) {
    const m = s.match(re);
    if (m) {
      return {
        ok: false,
        reason: `Non-neutral or insulting phrasing blocked: "${m[0]}". Avva questions must apply equally to every party.`
      };
    }
  }
  return { ok: true };
}

/** Validate required signature fields for an Avva Shorts script. */
export function validateAvvaScript(script = {}, config = null) {
  const cfg = config || loadAvvaConfig();
  const errors = [];
  const series = String(script.series || 'avva_lekka').trim();
  if (!cfg.series[series]) {
    errors.push(`Unknown Avva series "${series}". Expected one of: ${Object.keys(cfg.series).join(', ')}`);
  }

  for (const field of ['big_number', 'avva_line', 'closing_question']) {
    if (script[field] === undefined || script[field] === null || String(script[field]).trim() === '') {
      errors.push(`Missing required Avva script field "${field}".`);
    }
  }

  if (series === 'avva_lekka') {
    const conv = script.avva_conversion;
    if (!conv || typeof conv !== 'object' || conv.value === undefined || !String(conv.formula || '').trim()) {
      errors.push('avva_lekka requires "avva_conversion" with both "value" and "formula" computed in code.');
    }
  }

  for (const field of ['avva_line', 'closing_question', 'reaction_line']) {
    if (script[field]) {
      const check = validateAvvaNeutrality(script[field]);
      if (!check.ok) errors.push(`${field}: ${check.reason}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Pick one of the 6 varied settings deterministically for an episode. */
export function pickAvvaSetting(episodeId = '', index = 0, config = null) {
  const cfg = config || loadAvvaConfig();
  const list = cfg.settings || ['tea_stall', 'bus_stop', 'bank', 'ration_shop', 'farm', 'secretariat'];
  const h = hashSeed(`${episodeId}:${index}`);
  return list[h % list.length];
}

/**
 * Dual-voice router:
 *  - narrator: keeps current locked voice unchanged
 *  - avva: older Telugu female voice; if unavailable, returns speechBubbleFallback=true so narrator reads it.
 */
export function resolveSpeakerVoice(speaker = 'narrator', { avvaVoiceAvailable = false, config = null } = {}) {
  const cfg = config || loadAvvaConfig();
  if (speaker === 'avva' && avvaVoiceAvailable && process.env.AVVA_VOICE_ENABLED !== 'false') {
    return {
      speaker: 'avva',
      voiceMode: 'avva_female',
      geminiVoice: process.env.AVVA_GEMINI_TTS_VOICE || cfg.voices.avva.gemini_default,
      edgeVoice: process.env.AVVA_EDGE_VOICE || cfg.voices.avva.edge_default,
      edgeRate: cfg.voices.avva.edge_rate || '-8%',
      edgePitch: cfg.voices.avva.edge_pitch || '-4Hz',
      speechBubbleFallback: false
    };
  }
  return {
    speaker: speaker === 'avva' ? 'avva' : 'narrator',
    voiceMode: 'narrator',
    geminiVoice: process.env.GEMINI_TTS_VOICE || cfg.voices.narrator.gemini_default,
    edgeVoice: process.env.REEL_VOICE || cfg.voices.narrator.edge_default,
    speechBubbleFallback: speaker === 'avva'
  };
}

/**
 * Build the exact 5-beat signature episode structure for avva_lekka, avva_jagratta, or avva_adigindi:
 *   1. Shocking number (big_number / topic opener)
 *   2. Avva reacts (avva_reaction)
 *   3. Conversion animates on her slate (avva_slate) / tip breakdown
 *   4. Her punchline (avva_punchline)
 *   5. Question (question_ending)
 */
export function buildAvvaEpisode(script = {}, { config = null } = {}) {
  const cfg = config || loadAvvaConfig();
  const series = String(script.series || 'avva_lekka').trim();
  const setting = script.setting || pickAvvaSetting(script.id || script.title || 'avva', 0, cfg);
  const seriesLabel = cfg.series[series]?.label_te || 'అవ్వ లెక్క';
  const badgeTag = script.is_sample ? `SAMPLE • ${seriesLabel}` : seriesLabel;

  const bigNumDisplay = String(script.big_number_display || script.big_number || '');
  const conv = script.avva_conversion || (
    script.middle_data
      ? { value: null, formatted: '', formula: '', label_te: '' }
      : calculateAvvaConversion(script.big_number_value ?? script.big_number, {
          unitAmount: cfg.unit.amount_inr,
          unitLabel: cfg.unit.label_te
        })
  );

  const baseScenes = [
    {
      chapter_title: seriesLabel,
      scene: script.opening_scene || 'big_number',
      speaker: 'narrator',
      narration: script.opening_narration || bigNumDisplay,
      duration_sec: 4.0,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        badge_tag: badgeTag,
        title: script.title || '',
        value: script.big_number_value ?? null,
        prefix: script.big_number_prefix ?? '',
        unit: script.big_number_unit ?? '',
        display: bigNumDisplay,
        subtitle: script.big_number_sub || '',
        show_character: false,
        ...(script.opening_data || {})
      }
    },
    {
      chapter_title: 'అవ్వ స్పందన',
      scene: 'avva_reaction',
      speaker: 'avva',
      narration: script.reaction_line || script.avva_line,
      duration_sec: 4.0,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        badge_tag: badgeTag,
        setting,
        expression: script.reaction_expression || 'shocked',
        title: script.reaction_title || seriesLabel,
        line: script.reaction_line || 'అరెరే! ఇది పెద్ద లెక్కే కదా!'
      }
    },
    {
      chapter_title: series === 'avva_jagratta' ? 'అవ్వ జాగ్రత్తలు' : 'అవ్వ పలక లెక్క',
      scene: script.middle_scene || 'avva_slate',
      speaker: 'narrator',
      narration: script.middle_narration || conv.formula,
      duration_sec: 4.8,
      scene_data: script.middle_data || {
        is_sample: Boolean(script.is_sample),
        badge_tag: badgeTag,
        setting,
        expression: script.slate_expression || 'doubtful',
        title: script.slate_title || `${seriesLabel} — పలకపై`,
        formula: conv.formula,
        value: conv.value,
        result_display: conv.formatted,
        result_label: conv.label_te || cfg.unit.label_te,
        unit_note: conv.unit_note || `యూనిట్: ₹${Number(cfg.unit.amount_inr).toLocaleString('en-IN')} / నెల`
      }
    },
    {
      chapter_title: 'అవ్వ మాట',
      scene: 'avva_punchline',
      speaker: 'avva',
      narration: script.avva_line,
      duration_sec: 4.4,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        badge_tag: badgeTag,
        setting,
        expression: script.punchline_expression || 'proud',
        speaker_label: seriesLabel,
        line: script.avva_line,
        sub_note: script.punchline_sub || ''
      }
    },
    {
      chapter_title: 'ప్రశ్న',
      scene: 'question_ending',
      speaker: 'narrator',
      narration: script.closing_question,
      duration_sec: 4.2,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        badge_tag: badgeTag,
        title: seriesLabel,
        question: script.closing_question,
        cta: script.cta || 'కామెంట్ చేయండి • @publicpunch90',
        character: 'granny'
      }
    }
  ];

  return {
    episode_id: script.id || `${series}_episode`,
    type: 'short',
    format: series,
    series,
    setting,
    is_sample: Boolean(script.is_sample),
    series_badge: seriesLabel,
    title_te: script.title || seriesLabel,
    chapters: baseScenes,
    sources: [
      {
        label: cfg.unit.source_name,
        url: cfg.unit.source_url,
        claims: `Unit ₹${cfg.unit.amount_inr}/month`
      }
    ]
  };
}
