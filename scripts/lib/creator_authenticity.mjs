import fs from 'node:fs';
import path from 'node:path';

export const VOICE_DIR = path.resolve('assets/voice');
export const CREATOR_NOTES_PATH = path.resolve('data/creator_notes.json');
export const SCRIPT_HISTORY_PATH = path.resolve('data/long_script_history.json');

/** Sanitize a content_id for filesystem-safe voice lookup while supporting exact matches. */
export function contentIdToVoiceCandidates(contentId = '') {
  const raw = String(contentId || '').trim();
  if (!raw) return [];
  const candidates = [raw];
  const doubleUnderscore = raw.replace(/:/g, '__').replace(/[^a-zA-Z0-9._-]/g, '_');
  const singleUnderscore = raw.replace(/[:/\\\s]+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
  for (const c of [doubleUnderscore, singleUnderscore]) {
    if (c && !candidates.includes(c)) candidates.push(c);
  }
  return candidates;
}

/**
 * Resolve creator's own voice recording at assets/voice/<content_id>.mp3 (or safe-filename variant).
 * Returns the absolute file path if found, or null otherwise.
 */
export function findCreatorVoicePath(contentId, voiceDir = VOICE_DIR) {
  if (!voiceDir || !fs.existsSync(voiceDir)) return null;
  for (const name of contentIdToVoiceCandidates(contentId)) {
    const candidate = path.join(voiceDir, `${name}.mp3`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).size > 0) {
      return candidate;
    }
  }
  return null;
}

/** Load creator notes array (or object map) from data/creator_notes.json. */
export function loadCreatorNotes(notesPath = CREATOR_NOTES_PATH) {
  if (!fs.existsSync(notesPath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(notesPath, 'utf-8'));
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object' && Array.isArray(data.notes)) return data.notes;
    return [];
  } catch {
    return [];
  }
}

/**
 * Find the creator note matching a content_id.
 * Only returns a note if at least one of my_opinion or my_example is non-empty text.
 */
export function findCreatorNote(contentId, notesPath = CREATOR_NOTES_PATH) {
  const target = String(contentId || '').trim();
  if (!target) return null;
  const notes = loadCreatorNotes(notesPath);
  const match = notes.find((n) => n && String(n.content_id || '').trim() === target);
  if (!match) return null;
  const opinion = typeof match.my_opinion === 'string' ? match.my_opinion.trim() : '';
  const example = typeof match.my_example === 'string' ? match.my_example.trim() : '';
  if (!opinion && !example) return null;
  return {
    content_id: target,
    my_opinion: opinion,
    my_example: example,
    updated_at: match.updated_at || ''
  };
}

/**
 * Insert the creator's own opinion and example WORD FOR WORD into a dedicated episode chapter.
 * Never invents, paraphrases, or alters the creator's text.
 */
export function attachCreatorNoteVerbatim(episode, note) {
  if (!note) return { ...episode, creator_note: null, creator_note_status: 'omitted' };

  const verbatimBullets = [];
  const verbatimParts = [];
  if (note.my_opinion) {
    verbatimBullets.push(note.my_opinion);
    verbatimParts.push(note.my_opinion);
  }
  if (note.my_example) {
    verbatimBullets.push(note.my_example);
    verbatimParts.push(note.my_example);
  }

  const creatorChapter = {
    chapter_title: 'నా అభిప్రాయం & అనుభవం',
    scene_type: 'creator_note',
    is_creator_note: true,
    title: 'నా వ్యక్తిగత అభిప్రాయం & అనుభవం',
    stat_label: 'క్రియేటర్ నోట్',
    stat_value: 'నా మాటల్లో',
    stat_sub: 'నేరుగా జోడించిన అభిప్రాయం',
    bullets: verbatimBullets,
    chart_bars: [],
    narration: verbatimParts.join(' ')
  };

  // Place right before the closing chapter so ending stays strong and natural
  const chapters = [...(episode.chapters || [])];
  const insertAt = chapters.length > 1 ? chapters.length - 1 : chapters.length;
  chapters.splice(insertAt, 0, creatorChapter);

  return {
    ...episode,
    chapters,
    creator_note: {
      content_id: note.content_id,
      my_opinion: note.my_opinion,
      my_example: note.my_example
    },
    creator_note_status: 'attached'
  };
}

/**
 * Redact personal identifiable details (PII) from text shown on proof screens:
 * Aadhaar, Indian phone numbers, PAN, emails, bank account numbers, IFSC codes.
 */
export function redactPersonalDetails(text = '') {
  return String(text || '')
    // Email addresses
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email redacted]')
    // PAN numbers (e.g. ABCDE1234F)
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, 'XXXXX****X')
    // IFSC codes (e.g. SBIN0001234)
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, '[IFSC redacted]')
    // Aadhaar 12-digit numbers (with or without spaces/hyphens)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, 'XXXX XXXX XXXX')
    // Indian mobile numbers (+91 optional, starts with 6-9)
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, 'XXXXXX****')
    // Bank account labels with numbers
    .replace(/\b(a\/c|acct|account(?:\s*no\.?)?)[\s:.-]*\d{9,18}\b/gi, '$1 [redacted]');
}

/** Redact PII across all text fields inside a proof_screen object. */
export function sanitizeProofScreen(proof) {
  if (!proof || typeof proof !== 'object') return null;
  const rows = Array.isArray(proof.rows)
    ? proof.rows.map((r) => ({
        label: redactPersonalDetails(r.label || ''),
        value: redactPersonalDetails(r.value || '')
      }))
    : [];
  return {
    proof_type: proof.proof_type || 'official_page',
    proof_title: redactPersonalDetails(proof.proof_title || ''),
    proof_source_label: redactPersonalDetails(proof.proof_source_label || ''),
    proof_url: proof.proof_url ? String(proof.proof_url).trim() : '',
    proof_excerpt: redactPersonalDetails(proof.proof_excerpt || ''),
    proof_highlight: redactPersonalDetails(proof.proof_highlight || ''),
    rows,
    redacted: true
  };
}

/** Count valid proof screens in an episode (proof_screen objects OR chapters with chart_bars). */
export function countProofScreens(episode = {}) {
  let count = 0;
  for (const ch of episode.chapters || []) {
    if (ch?.proof_screen && ch.proof_screen.proof_title) {
      count++;
    } else if (Array.isArray(ch?.chart_bars) && ch.chart_bars.length > 0) {
      count++;
    }
  }
  return count;
}

/** Verify episode includes at least minCount proof screens (default 3). */
export function validateProofScreens(episode = {}, minCount = 3) {
  const count = countProofScreens(episode);
  if (count < minCount) {
    return {
      ok: false,
      count,
      reason: `Episode has only ${count} proof screen(s); requires at least ${minCount}.`
    };
  }
  return { ok: true, count };
}

/** Split text into normalized Telugu/Latin sentences (preserves Unicode combining marks). */
export function splitNormalizedSentences(text = '') {
  return String(text || '')
    .split(/(?<=[.?!।])\s+/u)
    .map((s) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((s) => s.split(' ').length >= 3);
}

/** Compute token Jaccard similarity (0..1) between two normalized sentences. */
export function sentenceJaccard(a, b) {
  const setA = new Set(String(a || '').split(' ').filter(Boolean));
  const setB = new Set(String(b || '').split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

/** Load the last N (default 20) long-video scripts from disk. */
export function loadScriptHistory(historyPath = SCRIPT_HISTORY_PATH) {
  if (!fs.existsSync(historyPath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Save script entry into rolling history capped at maxItems (default 20). */
export function recordScriptHistory(episode, fullScriptText, historyPath = SCRIPT_HISTORY_PATH, maxItems = 20) {
  const history = loadScriptHistory(historyPath).filter((h) => h.content_id !== episode.episode_id);
  history.push({
    content_id: episode.episode_id,
    format: episode.format || episode.mode || '',
    rep_id: episode.rep_id || '',
    recorded_at: new Date().toISOString(),
    script_text: String(fullScriptText || '')
  });
  const trimmed = history.slice(-maxItems);
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(historyPath, `${JSON.stringify(trimmed, null, 2)}\n`);
  return trimmed;
}

/**
 * Compare candidate script sentences against the last 20 scripts.
 * Blocks if > 30% (threshold = 0.30) of sentences are near-identical (Jaccard >= 0.70).
 */
export function checkScriptSimilarity(
  candidateText,
  history = [],
  { maxMatchRatio = 0.3, sentenceThreshold = 0.7, excludeContentId = '' } = {}
) {
  const candidateSentences = splitNormalizedSentences(candidateText);
  if (candidateSentences.length === 0) {
    return { ok: true, ratio: 0, matchedCount: 0, totalSentences: 0, matchedExamples: [] };
  }

  const recent = history
    .filter((h) => h && (!excludeContentId || h.content_id !== excludeContentId))
    .slice(-20);

  const priorSentences = [];
  for (const item of recent) {
    for (const s of splitNormalizedSentences(item.script_text || '')) {
      priorSentences.push(s);
    }
  }

  if (priorSentences.length === 0) {
    return { ok: true, ratio: 0, matchedCount: 0, totalSentences: candidateSentences.length, matchedExamples: [] };
  }

  const matchedExamples = [];
  for (const cs of candidateSentences) {
    let best = 0;
    for (const ps of priorSentences) {
      const sim = sentenceJaccard(cs, ps);
      if (sim > best) best = sim;
      if (best >= sentenceThreshold) break;
    }
    if (best >= sentenceThreshold) {
      matchedExamples.push({ sentence: cs, similarity: Math.round(best * 100) / 100 });
    }
  }

  const ratio = matchedExamples.length / candidateSentences.length;
  const ok = ratio <= maxMatchRatio;
  return {
    ok,
    ratio: Math.round(ratio * 1000) / 1000,
    matchedCount: matchedExamples.length,
    totalSentences: candidateSentences.length,
    matchedExamples: matchedExamples.slice(0, 5),
    reason: ok
      ? ''
      : `Script similarity ${(ratio * 100).toFixed(1)}% (${matchedExamples.length}/${candidateSentences.length} sentences) exceeds ${Math.round(maxMatchRatio * 100)}% limit.`
  };
}

/** Check whether a representative profile video was already posted/recorded. */
export function isRepeatedRepProfile(repKey, cursor = {}, history = []) {
  const clean = String(repKey || '').trim().toLowerCase();
  if (!clean) return false;
  const postedReps = new Set((cursor.postedRepIds || []).map((r) => String(r).trim().toLowerCase()));
  if (postedReps.has(clean)) return true;
  const postedIds = new Set((cursor.postedIds || []).map((r) => String(r).trim().toLowerCase()));
  if (postedIds.has(clean)) return true;
  if (history.some((h) => String(h.rep_id || '').trim().toLowerCase() === clean)) return true;
  return false;
}

/** Concatenate all chapter narrations (excluding creator note if caller chooses). */
export function getEpisodeFullScript(episode = {}, { includeCreatorNote = false } = {}) {
  return (episode.chapters || [])
    .filter((ch) => includeCreatorNote || !ch.is_creator_note)
    .map((ch) => String(ch.narration || '').trim())
    .filter(Boolean)
    .join(' ');
}
