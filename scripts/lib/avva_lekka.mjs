import fs from 'node:fs';
import path from 'node:path';
import { hashSeed } from './scene_selector.mjs';
import { checkSharedNeutralityPolicy } from './policy_rules.mjs';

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

/** Shared neutrality rule delegated to scripts/lib/policy_rules.mjs. */
export function validateAvvaNeutrality(text = '', options = {}) {
  const res = checkSharedNeutralityPolicy(text, options);
  return { ok: res.ok, reason: res.reason };
}

const SERIOUS_TOPIC_RE = /(మరణ|మరణాలు|ప్రమాద|ప్రమాదాలు|దుర్ఘటన|ఆత్మహత్య|death|deaths|accident|accidents|fatal|tragedy)/iu;
const JOKE_OR_LAUGH_RE = /(హాస్యం|జోక్|నవ్వు|నవ్వుకు|funny|joke|lol|haha)/iu;

/** Detect whether text deals with deaths or accidents requiring serious mood. */
export function requiresSeriousMood(text = '') {
  return SERIOUS_TOPIC_RE.test(String(text || ''));
}

/** Validate required signature fields for an Avva Shorts script (including dialogue list, setting, mood).
 *  NEVER invents or adds default lines!
 */
export function validateAvvaScript(script = {}, config = null) {
  const cfg = config || loadAvvaConfig();
  const errors = [];
  const series = String(script.series || '').trim();
  if (!series || !cfg.series[series]) {
    errors.push(`Unknown or missing Avva series "${series}". Expected one of: ${Object.keys(cfg.series).join(', ')}`);
  }

  // Requirement C15: Unknown setting is an explicit error (never falls back to plain background)
  if (script.setting !== undefined && String(script.setting).trim() !== '') {
    const setName = String(script.setting).trim();
    if (!cfg.settings.includes(setName)) {
      errors.push(`Unknown Avva setting "${setName}". Allowed: ${cfg.settings.join(', ')}`);
    }
  }

  const hasDialogue = Array.isArray(script.dialogue) && script.dialogue.length > 0;
  const namedEntities = Array.isArray(script.named_entities) ? script.named_entities : [];

  // Collect all text to detect deaths/accidents requiring serious mood
  const allText = [
    script.title || '',
    script.avva_line || '',
    script.closing_question || '',
    script.reaction_line || '',
    ...(hasDialogue ? script.dialogue.map((d) => `${d.line || ''} ${d.on_screen_text || ''}`) : [])
  ].join(' ');

  const mood = String(script.mood || 'normal').trim().toLowerCase();
  if (!['normal', 'serious'].includes(mood)) {
    errors.push(`Invalid Avva mood "${mood}". Expected "normal" or "serious".`);
  }
  if (requiresSeriousMood(allText) && mood !== 'serious') {
    errors.push('Topic involves death/accident; script must set mood="serious" (no coins, laughing, or jokes).');
  }

  if (mood === 'serious') {
    const exprs = [
      script.reaction_expression,
      script.slate_expression,
      script.punchline_expression,
      ...(hasDialogue ? script.dialogue.map((d) => d.expression) : [])
    ].filter(Boolean);
    for (const ex of exprs) {
      if (String(ex).toLowerCase() === 'laughing') {
        errors.push('Expression "laughing" is not allowed when mood="serious". Use "worried" or "sad".');
      }
    }
    const scenesUsed = [
      script.opening_scene,
      script.middle_scene,
      ...(hasDialogue ? script.dialogue.map((d) => d.scene) : [])
    ].filter(Boolean);
    if (scenesUsed.includes('coin_counter')) {
      errors.push('Scene "coin_counter" is not allowed when mood="serious".');
    }
    if (JOKE_OR_LAUGH_RE.test(allText)) {
      errors.push('Jokes or laughing language are not allowed when mood="serious".');
    }
  }

  if (hasDialogue) {
    for (let i = 0; i < script.dialogue.length; i++) {
      const d = script.dialogue[i];
      if (!d || !['narrator', 'avva'].includes(String(d.speaker || '').toLowerCase())) {
        errors.push(`dialogue[${i}] must have speaker "narrator" or "avva".`);
      }
      if (!String(d?.line || '').trim()) {
        errors.push(`dialogue[${i}] is missing "line" (no default lines allowed).`);
      }
      if (d?.expression && !cfg.expressions.includes(String(d.expression).toLowerCase())) {
        errors.push(`dialogue[${i}] has unknown expression "${d.expression}".`);
      }
      const nCheck = validateAvvaNeutrality(`${d?.line || ''} ${d?.on_screen_text || ''}`, { namedEntities });
      if (!nCheck.ok) errors.push(`dialogue[${i}]: ${nCheck.reason}`);
    }
  } else {
    for (const field of ['big_number', 'avva_line', 'closing_question']) {
      if (script[field] === undefined || script[field] === null || String(script[field]).trim() === '') {
        errors.push(`Missing required Avva script field "${field}".`);
      }
    }
    for (const field of ['avva_line', 'closing_question', 'reaction_line']) {
      if (script[field]) {
        const check = validateAvvaNeutrality(script[field], { namedEntities });
        if (!check.ok) errors.push(`${field}: ${check.reason}`);
      }
    }
  }

  if (series === 'avva_lekka') {
    const conv = script.avva_conversion;
    if (!conv || typeof conv !== 'object' || conv.value === undefined || !String(conv.formula || '').trim()) {
      errors.push('avva_lekka requires "avva_conversion" with both "value" and "formula" computed in code.');
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Pick one of the 12 varied settings deterministically for an episode. */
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
    style: cfg.voices.narrator.style || '',
    edgeVoice: process.env.REEL_VOICE || cfg.voices.narrator.edge_default,
    speechBubbleFallback: speaker === 'avva'
  };
}

/**
 * Build an episode from either:
 *   (A) dialogue list: [{ speaker, line, expression, scene, on_screen_text, scene_data }] converted IN ORDER, OR
 *   (B) classic 5-beat avva_lekka / avva_jagratta / avva_adigindi fields.
 * Throws if validation fails or setting is unknown. NEVER invents default lines!
 */
export function buildAvvaEpisode(script = {}, { config = null } = {}) {
  const cfg = config || loadAvvaConfig();
  const series = String(script.series || '').trim();
  if (!cfg.series[series]) {
    throw new Error(`Unknown Avva series "${series}".`);
  }
  if (script.setting !== undefined && String(script.setting).trim() !== '' && !cfg.settings.includes(String(script.setting).trim())) {
    throw new Error(`Unknown Avva setting "${script.setting}".`);
  }

  const setting = String(script.setting || '').trim() || pickAvvaSetting(script.id || script.title || 'avva', 0, cfg);
  const mood = String(script.mood || 'normal').trim().toLowerCase();
  const seriesLabel = cfg.series[series].label_te;
  // Numbered episodes ("అవ్వ లెక్క #3") give viewers a series to follow.
  const numbered = Number(script.episode_number) > 0 ? `${seriesLabel} #${Number(script.episode_number)}` : seriesLabel;
  const badgeTag = script.is_sample ? `SAMPLE • ${seriesLabel}` : numbered;

  // Path A: explicit dialogue list -> convert in exact order!
  if (Array.isArray(script.dialogue) && script.dialogue.length > 0) {
    const check = validateAvvaScript(script, cfg);
    if (!check.ok) {
      throw new Error(`Invalid Avva dialogue script "${script.id}": ${check.errors.join('; ')}`);
    }
    // A punch Short numbers its points in order, so the viewer always knows how many are left.
    const pointTurns = script.dialogue.filter((d) => d.scene === 'punch_point');
    const chapters = script.dialogue.map((turn, idx) => {
      const speaker = String(turn.speaker).toLowerCase();
      const expr = turn.expression || (mood === 'serious' ? 'sad' : (speaker === 'avva' ? 'doubtful' : undefined));
      const sceneName = turn.scene || (speaker === 'avva' ? (idx === script.dialogue.length - 1 ? 'question_ending' : 'avva_punchline') : 'character_talking');
      const baseData = {
        is_sample: Boolean(script.is_sample),
        is_avva: true,
        series,
        badge_tag: badgeTag,
        setting,
        mood,
        ...(expr ? { expression: expr } : {}),
        ...(turn.scene_data || {})
      };
      if (sceneName === 'avva_slate' && script.avva_conversion) {
        baseData.formula = baseData.formula || script.avva_conversion.formula;
        baseData.value = baseData.value ?? script.avva_conversion.value;
        baseData.result_display = baseData.result_display || script.avva_conversion.formatted;
        baseData.result_label = baseData.result_label || script.avva_conversion.label_te || cfg.unit.label_te;
        baseData.title = baseData.title || turn.on_screen_text || script.title || '';
      } else if (sceneName === 'avva_reaction' || sceneName === 'avva_punchline') {
        baseData.line = baseData.line || turn.on_screen_text || turn.line;
        baseData.title = baseData.title || script.title || '';
      } else if (sceneName === 'question_ending') {
        baseData.question = baseData.question || turn.on_screen_text || turn.line;
        baseData.character = baseData.character || 'granny';
        baseData.ending_style = baseData.ending_style || script.ending || 'freeze';
      } else if (sceneName === 'character_talking') {
        baseData.lines = baseData.lines || [turn.on_screen_text || turn.line];
        baseData.title = baseData.title || script.title || '';
        baseData.character = baseData.character || (speaker === 'avva' ? 'granny' : 'officer');
      } else if (sceneName === 'punch_point') {
        baseData.point = baseData.point || turn.on_screen_text || turn.line;
        baseData.number = Number(baseData.number) > 0 ? Number(baseData.number) : pointTurns.indexOf(turn) + 1;
        baseData.total = Number(baseData.total) > 0 ? Number(baseData.total) : pointTurns.length;
      } else if (sceneName === 'big_number') {
        baseData.display = baseData.display || turn.on_screen_text || '';
        baseData.character = baseData.character || 'granny';
      } else {
        baseData.title = baseData.title || turn.on_screen_text || script.title || '';
      }

      return {
        chapter_title: turn.chapter_title || `${seriesLabel} ${idx + 1}`,
        title: turn.on_screen_text || script.title || '',
        scene: sceneName,
        speaker,
        mood,
        expression: expr || '',
        narration: String(turn.line).trim(),
        ...(Array.isArray(turn.punch) ? { punch: turn.punch } : {}),
        duration_sec: Number(turn.duration_sec) > 0 ? Number(turn.duration_sec) : undefined,
        scene_data: baseData
      };
    });

    // Ensure avva_lekka always shows its calculation on her slate
    if (series === 'avva_lekka' && script.avva_conversion && !chapters.some((c) => c.scene === 'avva_slate')) {
      const insertAt = Math.min(2, chapters.length);
      chapters.splice(insertAt, 0, {
        chapter_title: `${seriesLabel} పలక`,
        title: script.avva_conversion.formula,
        scene: 'avva_slate',
        speaker: 'narrator',
        mood,
        expression: mood === 'serious' ? 'worried' : 'doubtful',
        narration: `${script.avva_conversion.formula}.`,
        scene_data: {
          is_sample: Boolean(script.is_sample),
          badge_tag: badgeTag,
          setting,
          mood,
          expression: mood === 'serious' ? 'worried' : 'doubtful',
          title: script.title || seriesLabel,
          formula: script.avva_conversion.formula,
          value: script.avva_conversion.value,
          result_display: script.avva_conversion.formatted,
          result_label: script.avva_conversion.label_te || cfg.unit.label_te
        }
      });
    }

    return {
      episode_id: script.id || `${series}_episode`,
      type: 'short',
      format: series,
      series,
      setting,
      mood,
      is_sample: Boolean(script.is_sample),
      series_badge: badgeTag,
      title_te: script.title || '',
      chapters,
      sources: Array.isArray(script.claims)
        ? script.claims.map((c) => ({ label: c.text, url: c.source_url || '', claims: c.source_quote || String(c.value ?? '') }))
        : []
    };
  }

  // Path B: classic 5-beat fields (requires explicit lines, NO invented defaults!)
  const check = validateAvvaScript(script, cfg);
  if (!check.ok) {
    throw new Error(`Invalid Avva script "${script.id}": ${check.errors.join('; ')}`);
  }

  const bigNumDisplay = String(script.big_number_display || script.big_number);
  const conv = script.avva_conversion || (
    script.middle_data
      ? { value: null, formatted: '', formula: '', label_te: '' }
      : calculateAvvaConversion(script.big_number_value ?? script.big_number, {
          unitAmount: cfg.unit.amount_inr,
          unitLabel: cfg.unit.label_te
        })
  );

  const reactionLine = String(script.reaction_line || script.avva_line).trim();
  const baseScenes = [
    {
      chapter_title: seriesLabel,
      scene: script.opening_scene || 'big_number',
      speaker: 'narrator',
      mood,
      narration: String(script.opening_narration || bigNumDisplay).trim(),
      duration_sec: 4.0,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        is_avva: true,
        series,
        badge_tag: badgeTag,
        mood,
        title: script.title || '',
        value: script.big_number_value ?? null,
        prefix: script.big_number_prefix ?? '',
        unit: script.big_number_unit ?? '',
        display: bigNumDisplay,
        subtitle: script.big_number_sub || '',
        character: 'granny',
        show_character: script.opening_show_character !== false,
        ...(script.opening_data || {})
      }
    },
    {
      chapter_title: 'అవ్వ స్పందన',
      scene: 'avva_reaction',
      speaker: 'avva',
      mood,
      narration: reactionLine,
      duration_sec: 4.0,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        is_avva: true,
        series,
        badge_tag: badgeTag,
        setting,
        mood,
        expression: script.reaction_expression || (mood === 'serious' ? 'sad' : 'shocked'),
        title: script.reaction_title || '',
        line: reactionLine
      }
    },
    {
      chapter_title: series === 'avva_lekka' ? 'అవ్వ పలక లెక్క' : 'వివరాలు',
      scene: script.middle_scene || 'avva_slate',
      speaker: 'narrator',
      mood,
      narration: String(script.middle_narration || conv.formula).trim(),
      duration_sec: 4.8,
      scene_data: script.middle_data || {
        is_sample: Boolean(script.is_sample),
        is_avva: true,
        series,
        badge_tag: badgeTag,
        setting,
        mood,
        expression: script.slate_expression || (mood === 'serious' ? 'worried' : 'doubtful'),
        title: script.slate_title || seriesLabel,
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
      mood,
      narration: String(script.avva_line).trim(),
      duration_sec: 4.4,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        is_avva: true,
        series,
        badge_tag: badgeTag,
        setting,
        mood,
        expression: script.punchline_expression || (mood === 'serious' ? 'worried' : 'proud'),
        speaker_label: seriesLabel,
        line: String(script.avva_line).trim(),
        sub_note: script.punchline_sub || ''
      }
    },
    {
      chapter_title: 'ప్రశ్న',
      scene: 'question_ending',
      speaker: 'narrator',
      mood,
      narration: String(script.closing_question).trim(),
      duration_sec: 4.2,
      scene_data: {
        is_sample: Boolean(script.is_sample),
        is_avva: true,
        series,
        badge_tag: badgeTag,
        mood,
        title: seriesLabel,
        question: String(script.closing_question).trim(),
        cta: script.cta || '@publicpunch90',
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
    mood,
    is_sample: Boolean(script.is_sample),
    series_badge: seriesLabel,
    title_te: script.title || seriesLabel,
    chapters: baseScenes,
    sources: Array.isArray(script.claims)
      ? script.claims.map((c) => ({ label: c.text, url: c.source_url || '', claims: c.source_quote || String(c.value ?? '') }))
      : [{ label: cfg.unit.source_name, url: cfg.unit.source_url, claims: `Unit ₹${cfg.unit.amount_inr}/month` }]
  };
}
