import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import {
  VOICE_DIR,
  SCRIPT_HISTORY_PATH,
  findCreatorVoicePath,
  loadScriptHistory,
  checkScriptSimilarity,
  sanitizeProofScreen
} from './creator_authenticity.mjs';
import { checkSceneDataNumbersGrounded } from './scene_selector.mjs';
import { checkSharedNeutralityPolicy, validateDerivedClaim } from './policy_rules.mjs';
import { buildAvvaEpisode, validateAvvaScript } from './avva_lekka.mjs';
import { buildCoverFromScript } from './cover_render.mjs';

export const PERMANENT_FAILURE_STEPS = new Set(['schema', 'claims', 'policy', 'ai_fact_check', 'source_mismatch']);
export const RETRYABLE_FAILURE_STEPS = new Set(['network', 'sources_network', 'gemini', 'ai_unavailable', 'voice', 'render']);

export function isPermanentFailure(step = '') {
  return PERMANENT_FAILURE_STEPS.has(String(step || '').trim());
}

export const QUEUE_DIR = path.resolve('content/queue');
export const MY_VIEWS_PATH = path.resolve('data/my_views.json');
export const QUEUE_STATE_PATH = path.resolve('data/queue_state.json');

/** Get current YYYY-MM-DD date string in IST (UTC+05:30). */
export function getTodayIST(now = new Date()) {
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

/** Validate minimal schema for a queued script JSON object. */
export function validateQueueSchema(script = {}) {
  const errors = [];
  if (!script || typeof script !== 'object') return { ok: false, errors: ['Script is not an object.'] };
  for (const field of ['id', 'type', 'format', 'title', 'thumbnail_text']) {
    if (!String(script[field] || '').trim()) {
      errors.push(`Missing required field "${field}".`);
    }
  }
  if (!['long', 'short'].includes(String(script.type || '').toLowerCase())) {
    errors.push(`Invalid "type" (${script.type}): must be "long" or "short".`);
  }
  const isAvva = String(script.series || '').startsWith('avva_') || Array.isArray(script.dialogue);
  if (isAvva) {
    const avvaCheck = validateAvvaScript(script);
    if (!avvaCheck.ok) errors.push(...avvaCheck.errors);
  } else if (!Array.isArray(script.scenes) || script.scenes.length === 0) {
    errors.push('Field "scenes" must be a non-empty array.');
  } else {
    for (let i = 0; i < script.scenes.length; i++) {
      const s = script.scenes[i];
      if (!String(s?.narration || '').trim()) {
        errors.push(`Scene ${i + 1} is missing "narration".`);
      }
    }
  }
  if (!Array.isArray(script.claims) || script.claims.length === 0) {
    errors.push('Field "claims" must be a non-empty array.');
  } else {
    for (let i = 0; i < script.claims.length; i++) {
      const c = script.claims[i];
      if (!String(c?.text || '').trim()) {
        errors.push(`Claim ${i + 1} must include "text".`);
        continue;
      }
      if (c?.type === 'derived') {
        let pensionUnit = 4000;
        try {
          const cfg = JSON.parse(fs.readFileSync(path.resolve('config/avva_config.json'), 'utf-8'));
          if (Number(cfg?.unit?.amount_inr) > 0) pensionUnit = Number(cfg.unit.amount_inr);
        } catch {
          // keep default
        }
        const dCheck = validateDerivedClaim(c, {
          claims: script.claims,
          pensionUnit,
          assumptions: script.assumptions || []
        });
        if (!dCheck.ok) errors.push(`Claim ${i + 1} (derived): ${dCheck.reason}`);
      } else if (script.is_sample || script.is_draft) {
        const u = String(c?.source_url || '').trim();
        if (u && /^https?:\/\//i.test(u) && !/example\.(invalid|test)/i.test(u)) {
          errors.push(`Claim ${i + 1}: Sample/draft data must never attach a real source_url ("${u}").`);
        }
      } else if (!String(c?.source_url || '').trim()) {
        errors.push(`Claim ${i + 1} must include "source_url".`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Load all *.json scripts from content/queue/ sorted by filename. */
export function loadQueuedScripts(queueDir = QUEUE_DIR) {
  if (!fs.existsSync(queueDir)) return [];
  const files = fs
    .readdirSync(queueDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const scripts = [];
  for (const file of files) {
    const fullPath = path.join(queueDir, file);
    try {
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      scripts.push({ ...parsed, __file: file, __path: fullPath });
    } catch (err) {
      scripts.push({
        id: file.replace(/\.json$/i, ''),
        __file: file,
        __path: fullPath,
        __parseError: err.message
      });
    }
  }
  return scripts;
}

/** Load/save per-platform queue state so nothing is ever posted twice. */
export function loadQueueState(statePath = QUEUE_STATE_PATH) {
  const empty = { posted: {}, skipped: {}, lastUpdated: '' };
  if (!fs.existsSync(statePath)) return empty;
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
    return {
      posted: parsed?.posted && typeof parsed.posted === 'object' ? parsed.posted : {},
      skipped: parsed?.skipped && typeof parsed.skipped === 'object' ? parsed.skipped : {},
      lastUpdated: parsed?.lastUpdated || ''
    };
  } catch {
    return empty;
  }
}

export function saveQueueState(state, statePath = QUEUE_STATE_PATH) {
  const out = { ...state, lastUpdated: new Date().toISOString() };
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(out, null, 2)}\n`);
  return out;
}

export function markPlatformPosted(state, scriptId, platform, meta = {}, statePath = QUEUE_STATE_PATH) {
  if (!state.posted[scriptId]) state.posted[scriptId] = {};
  state.posted[scriptId][platform] = {
    posted_at: new Date().toISOString(),
    ...meta
  };
  return saveQueueState(state, statePath);
}

export function markScriptSkipped(state, scriptId, reason, statePath = QUEUE_STATE_PATH) {
  state.skipped[scriptId] = {
    reason: String(reason || ''),
    skipped_at: new Date().toISOString()
  };
  return saveQueueState(state, statePath);
}

export function isScriptFullyPosted(state, scriptId, requiredPlatforms = []) {
  const entry = state?.posted?.[scriptId];
  if (!entry) return false;
  if (requiredPlatforms.length === 0) return Object.keys(entry).length > 0;
  return requiredPlatforms.every((p) => Boolean(entry[p]));
}

/** MY VIEW (never blocks): voice MP3 -> data/my_views.json verbatim -> omit scene. */
export function loadMyViews(myViewsPath = MY_VIEWS_PATH) {
  if (!fs.existsSync(myViewsPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(myViewsPath, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function resolveMyView(scriptId, { topic = '', voiceDir = VOICE_DIR, myViewsPath = MY_VIEWS_PATH } = {}) {
  const voicePath = findCreatorVoicePath(scriptId, voiceDir);
  if (voicePath) {
    return { mode: 'voice_file', voicePath, text: '' };
  }
  const views = loadMyViews(myViewsPath);
  const topicClean = String(topic || '').trim().toLowerCase();
  const match = views.find((v) => {
    if (!v) return false;
    const vid = String(v.id || '').trim();
    const vcid = String(v.content_id || '').trim();
    if (vid === scriptId || vcid === scriptId) return true;
    if (topicClean) {
      const vTopic = String(v.topic || vid).trim().toLowerCase();
      if (vTopic === topicClean) return true;
    }
    return false;
  });
  const text = String(match?.text || match?.line || match?.my_opinion || match?.my_example || '').trim();
  if (text) {
    return { mode: 'text_line', voicePath: null, text, matchedBy: String(match?.id || match?.topic || '') };
  }
  return { mode: 'none', voicePath: null, text: '' };
}

// ---------------------------------------------------------------------------
// CHECK #4: Every number, date, and name must match a claim
// ---------------------------------------------------------------------------

const STOP_PROPER_WORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'Here', 'There', 'When', 'Where', 'What', 'Who', 'Why', 'How',
  'And', 'But', 'Or', 'For', 'With', 'From', 'Into', 'About', 'Step', 'Part', 'Rule', 'Note', 'Tips',
  'Fact', 'Facts', 'Myth', 'Myths', 'True', 'False', 'Public', 'Punch', 'Shorts', 'Short', 'Long',
  'Video', 'Videos', 'Channel', 'Subscribe', 'Comment', 'Share', 'Like', 'Follow', 'Click', 'Link',
  'YouTube', 'Instagram', 'Telegram', 'Check', 'Open', 'Visit', 'Read', 'See', 'Use', 'Ask', 'Save',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December', 'Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Nov', 'Dec',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'
]);

const DATE_PATTERNS = [
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi,
  /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi
];

function normalizeNum(s = '') {
  return String(s).replace(/[,₹\s]/g, '').replace(/\.0+$/, '');
}

export function extractDates(text = '') {
  const found = new Set();
  for (const re of DATE_PATTERNS) {
    for (const m of String(text).matchAll(re)) {
      found.add(m[0].trim().replace(/\s+/g, ' '));
    }
  }
  return [...found];
}

export function extractNumbersNormalized(text = '') {
  const sanitized = String(text).replace(/@publicpunch90/gi, '');
  const found = new Set();
  for (const m of sanitized.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    found.add(normalizeNum(m[0]));
  }
  return [...found];
}

export function extractProperNames(text = '') {
  const sanitized = String(text)
    .replace(/@publicpunch90/gi, '')
    .replace(/https?:\/\/\S+/gi, '');
  const found = new Set();
  for (const m of sanitized.matchAll(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})*\b/g)) {
    const phrase = m[0].trim();
    const parts = phrase.split(/\s+/).filter((p) => !STOP_PROPER_WORDS.has(p));
    if (parts.length > 0) {
      found.add(parts.join(' '));
    }
  }
  return [...found];
}

export function getScriptTextForChecks(script = {}) {
  return [
    script.title || '',
    script.thumbnail_text || '',
    script.cover?.top || '',
    script.cover?.prop_label || '',
    script.cover?.prop_sub || '',
    script.cover?.big || '',
    script.cover?.quote || '',
    script.cover?.label || '',
    script.cover?.left?.label || '',
    script.cover?.right?.label || '',
    script.avva_line || '',
    script.closing_question || '',
    ...(script.scenes || []).map((s) => [s.narration || '', s.on_screen_text || ''].join(' ')),
    ...(script.dialogue || []).map((d) => [d.line || '', d.on_screen_text || ''].join(' '))
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Verify every number, date, and name in narration, title, and thumbnail matches a claim.
 */
export function checkClaimsGroundScript(script = {}) {
  const claims = Array.isArray(script.claims) ? script.claims : [];
  if (claims.length === 0) {
    return { ok: false, unmatchedNumbers: [], unmatchedDates: [], unmatchedNames: [], reason: 'No claims provided.' };
  }

  const claimCorpus = claims
    .map((c) => [c.text, c.value, c.source_quote, c.backup_source_quote].filter(Boolean).join(' '))
    .join(' ');
  const claimCorpusLower = claimCorpus.toLowerCase();
  const claimNumbers = new Set(extractNumbersNormalized(claimCorpus));
  const claimDatesLower = new Set(extractDates(claimCorpus).map((d) => d.toLowerCase()));

  const scriptText = getScriptTextForChecks(script);
  const unmatchedNumbers = [];
  for (const n of extractNumbersNormalized(scriptText)) {
    if (!claimNumbers.has(n)) unmatchedNumbers.push(n);
  }

  const unmatchedDates = [];
  for (const d of extractDates(scriptText)) {
    const dl = d.toLowerCase();
    if (!claimDatesLower.has(dl) && !claimCorpusLower.includes(dl)) {
      unmatchedDates.push(d);
    }
  }

  const unmatchedNames = [];
  const candidateNames = new Set([
    ...extractProperNames(scriptText),
    ...(Array.isArray(script.named_entities) ? script.named_entities.map((n) => String(n).trim()).filter(Boolean) : [])
  ]);
  for (const name of candidateNames) {
    if (!claimCorpusLower.includes(name.toLowerCase())) {
      unmatchedNames.push(name);
    }
  }

  const sdCheck = checkSceneDataNumbersGrounded(script);
  for (const n of sdCheck.unmatched) {
    if (!unmatchedNumbers.includes(n)) unmatchedNumbers.push(n);
  }

  const ok = unmatchedNumbers.length === 0 && unmatchedDates.length === 0 && unmatchedNames.length === 0;
  const parts = [];
  if (unmatchedNumbers.length) parts.push(`numbers=[${unmatchedNumbers.join(', ')}]`);
  if (unmatchedDates.length) parts.push(`dates=[${unmatchedDates.join(', ')}]`);
  if (unmatchedNames.length) parts.push(`names=[${unmatchedNames.join(', ')}]`);

  return {
    ok,
    unmatchedNumbers,
    unmatchedDates,
    unmatchedNames,
    reason: ok ? '' : `Unmatched tokens not backed by any claim: ${parts.join('; ')}`
  };
}

// ---------------------------------------------------------------------------
// CHECK #5: Fetch each source_url (retry, then require a second working source)
// ---------------------------------------------------------------------------

function stripHtmlToText(html = '') {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extract text from PDF Buffer using pdftotext when available, falling back to basic literal stream extraction. */
export function extractTextFromPdfBuffer(pdfBuffer) {
  if (!pdfBuffer || !pdfBuffer.length) return '';
  const hasPdftotext = spawnSync('pdftotext', ['-v'], { stdio: 'ignore' }).status === 0 ||
    spawnSync('pdftotext', ['-v'], { stdio: 'ignore' }).status === 99;
  if (hasPdftotext) {
    const tmpPdf = path.join('/tmp', `pp_src_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);
    try {
      fs.writeFileSync(tmpPdf, pdfBuffer);
      const res = spawnSync('pdftotext', ['-layout', tmpPdf, '-'], { encoding: 'utf-8', maxBuffer: 20 * 1024 * 1024 });
      if (res.status === 0 && (res.stdout || '').trim().length > 10) {
        return res.stdout.replace(/\s+/g, ' ').trim();
      }
    } finally {
      fs.rmSync(tmpPdf, { force: true });
    }
  }
  // Pure-JS fallback: pull parenthesized PDF text tokens + FlateDecode streams
  const raw = pdfBuffer.toString('latin1');
  const pieces = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      const inflated = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
      for (const t of inflated.matchAll(/\(([^()]*)\)/g)) pieces.push(t[1]);
    } catch {
      // non-deflate stream
    }
  }
  if (pieces.length === 0) {
    for (const t of raw.matchAll(/\(([^()]{2,})\)/g)) pieces.push(t[1]);
  }
  return pieces.join(' ').replace(/\s+/g, ' ').trim();
}

const CONTEXT_STOPWORDS = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were', 'has', 'have', 'per', 'under', 'all', 'its', 'rs', 'inr']);

/**
 * Source passes ONLY when BOTH the number (if any) AND its context words appear
 * CLOSE together (within proximityChars, default 220). A number alone NEVER passes!
 */
export function sourceSupportsClaim(pageText = '', claim = {}, { proximityChars = 220 } = {}) {
  const hay = String(pageText || '').toLowerCase();
  if (!hay || hay.length < 20) return false;

  const valRaw = String(claim.value ?? '').trim().toLowerCase().replace(/[,₹\s]/g, '');
  const quote = String(claim.source_quote || '').trim().toLowerCase();
  const contextText = [quote, ...(Array.isArray(claim.context_keywords) ? claim.context_keywords : []), claim.text || ''].join(' ');
  const contextTokens = [...new Set(
    contextText
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !CONTEXT_STOPWORDS.has(t) && t !== valRaw)
  )];

  // If claim has a numeric value, require BOTH number AND context within proximity window!
  if (valRaw && /^\d+(?:\.\d+)?$/.test(valRaw)) {
    const escaped = valRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numRe = new RegExp(`(?<!\\d)${escaped}(?!\\d)`, 'g');
    const normalizedHay = hay.replace(/,/g, '');
    const positions = [];
    for (const m of normalizedHay.matchAll(numRe)) {
      positions.push(m.index);
    }
    if (positions.length === 0) return false;

    // A number alone (zero context keywords) must NEVER pass
    if (contextTokens.length === 0) return false;

    // Check if quote itself appears near/containing the number
    for (const pos of positions) {
      const start = Math.max(0, pos - proximityChars);
      const end = Math.min(normalizedHay.length, pos + valRaw.length + proximityChars);
      const windowStr = normalizedHay.slice(start, end);
      if (quote && quote.length >= 4 && windowStr.includes(quote.replace(/,/g, ''))) {
        return true;
      }
      const matchedCtx = contextTokens.filter((t) => windowStr.includes(t)).length;
      if (matchedCtx >= Math.min(2, contextTokens.length)) {
        return true;
      }
    }
    return false;
  }

  // Non-numeric claims require exact/fuzzy quote match
  if (quote) {
    if (hay.includes(quote)) return true;
    const tokens = quote
      .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (tokens.length > 0) {
      const matched = tokens.filter((t) => hay.includes(t)).length;
      if (matched / tokens.length >= 0.7) return true;
    }
  }
  return false;
}

async function fetchWithRetry(url, { fetchFn = globalThis.fetch, retries = 2, timeoutMs = 12000 } = {}) {
  let lastError = 'fetch failed';
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, {
        headers: { 'User-Agent': 'PublicPunchFactChecker/1.0 (+https://github.com/publicpunch90/publicpunch)' },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (res.ok) {
        const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
        const isPdf = ct.includes('application/pdf') || /\.pdf(?:[?#]|$)/i.test(url);
        let text = '';
        if (isPdf && typeof res.arrayBuffer === 'function') {
          const buf = Buffer.from(await res.arrayBuffer());
          text = extractTextFromPdfBuffer(buf);
        } else {
          const body = await res.text();
          text = body.startsWith('%PDF-') ? extractTextFromPdfBuffer(Buffer.from(body, 'latin1')) : stripHtmlToText(body);
        }
        return { ok: true, status: res.status, text, isPdf, attempts: attempt + 1 };
      }
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      clearTimeout(timer);
      lastError = err.message || 'network error';
    }
  }
  return { ok: false, status: 0, text: '', error: lastError, networkError: true, attempts: retries + 1 };
}

/**
 * Excerpt handed to the AI fact check: page opening + the passage that supports the claim.
 * (Slicing only the page start hid figures printed near the end of an article.)
 */
export function buildClaimExcerpt(pageText = '', claim = {}, { headChars = 900, radius = 700 } = {}) {
  const text = String(pageText || '');
  if (text.length <= headChars + radius * 2) return text;

  let pos = -1;
  const quote = String(claim.source_quote || '').trim().toLowerCase();
  if (quote) pos = text.toLowerCase().indexOf(quote);

  if (pos < 0) {
    // Same number + context rule as sourceSupportsClaim, so the AI sees the passage that passed it.
    const digits = String(claim.value ?? '').replace(/[,₹\s]/g, '');
    if (/^\d+(?:\.\d+)?$/.test(digits)) {
      const pattern = [...digits].map((c) => (c === '.' ? '\\.' : c)).join(',?');
      for (const m of text.matchAll(new RegExp(`(?<!\\d)${pattern}(?!\\d)`, 'g'))) {
        const near = text.slice(Math.max(0, m.index - 220), m.index + m[0].length + 220);
        if (sourceSupportsClaim(near, claim)) {
          pos = m.index;
          break;
        }
      }
    }
  }

  if (pos < 0) return text.slice(0, headChars + radius * 2);
  const start = Math.max(0, pos - radius);
  const end = Math.min(text.length, pos + radius);
  if (start <= headChars) return text.slice(0, end);
  return `${text.slice(0, headChars)}\n[...]\n${text.slice(start, end)}`;
}

/**
 * Fetch every non-derived claim's source_url and verify number + context appear close together.
 * Derived claims are validated deterministically in code via validateDerivedClaim.
 * Distinguishes retryable network errors from permanent content mismatches.
 */
export async function verifyClaimSources(claims = [], options = {}) {
  const results = [];
  const fetchedCache = new Map();
  const workingUrls = [];

  for (let i = 0; i < claims.length; i++) {
    const claim = claims[i];
    if (claim?.type === 'derived') {
      let pensionUnit = 4000;
      try {
        const cfg = JSON.parse(fs.readFileSync(path.resolve('config/avva_config.json'), 'utf-8'));
        if (Number(cfg?.unit?.amount_inr) > 0) pensionUnit = Number(cfg.unit.amount_inr);
      } catch {
        // keep default
      }
      const d = validateDerivedClaim(claim, {
        claims,
        pensionUnit,
        assumptions: options.assumptions || []
      });
      results.push({ claimIndex: i, ok: d.ok, derived: true, retryable: false, primaryError: d.ok ? '' : d.reason });
      continue;
    }

    const primaryUrl = String(claim.source_url || '').trim();
    const backupUrl = String(claim.backup_source_url || '').trim();

    let primary = fetchedCache.get(primaryUrl);
    if (!primary) {
      primary = await fetchWithRetry(primaryUrl, options);
      fetchedCache.set(primaryUrl, primary);
    }

    if (primary.ok && sourceSupportsClaim(primary.text, claim)) {
      workingUrls.push({ url: primaryUrl, text: primary.text, claimText: claim.text, claim });
      results.push({ claimIndex: i, ok: true, usedUrl: primaryUrl, fallbackUsed: false, isPdf: Boolean(primary.isPdf) });
      continue;
    }

    if (backupUrl) {
      let backup = fetchedCache.get(backupUrl);
      if (!backup) {
        backup = await fetchWithRetry(backupUrl, options);
        fetchedCache.set(backupUrl, backup);
      }
      const backupClaim = {
        ...claim,
        source_quote: claim.backup_source_quote || claim.source_quote
      };
      if (backup.ok && sourceSupportsClaim(backup.text, backupClaim)) {
        workingUrls.push({ url: backupUrl, text: backup.text, claimText: claim.text, claim: backupClaim });
        results.push({
          claimIndex: i,
          ok: true,
          usedUrl: backupUrl,
          fallbackUsed: true,
          primaryError: primary.ok ? 'source content did not support claim (number+context proximity failed)' : primary.error
        });
        continue;
      }
    }

    if (!primary.ok) {
      const alt = workingUrls.find((w) => w.url !== primaryUrl && sourceSupportsClaim(w.text, claim));
      if (alt) {
        workingUrls.push({ url: alt.url, text: alt.text, claimText: claim.text, claim });
        results.push({
          claimIndex: i,
          ok: true,
          usedUrl: alt.url,
          fallbackUsed: true,
          primaryError: primary.error
        });
        continue;
      }
    }

    results.push({
      claimIndex: i,
      ok: false,
      primaryUrl,
      retryable: !primary.ok,
      primaryError: primary.ok ? 'source page fetched but number+context proximity did not support claim' : primary.error,
      backupTried: Boolean(backupUrl)
    });
  }

  const failed = results.filter((r) => !r.ok);
  const allRetryable = failed.length > 0 && failed.every((f) => f.retryable);
  return {
    ok: failed.length === 0,
    retryable: allRetryable,
    results,
    fetchedSources: workingUrls.map((w) => ({ url: w.url, excerpt: buildClaimExcerpt(w.text, w.claim) })),
    reason:
      failed.length === 0
        ? ''
        : `Source verification failed for ${failed.length} claim(s): ${failed
            .map((f) => `#${f.claimIndex + 1} (${f.primaryError})`)
            .join(', ')}`
  };
}

// ---------------------------------------------------------------------------
// CHECK #6: Separate AI fact check (script vs fetched sources ONLY)
// ---------------------------------------------------------------------------

export async function runAiFactCheck(
  script = {},
  fetchedSources = [],
  {
    apiKey = process.env.GEMINI_API_KEY?.trim(),
    fetchFn = globalThis.fetch,
    allowMissingApiKey = process.env.REQUIRE_AI_FACT_CHECK !== 'true'
  } = {}
) {
  if (!apiKey) {
    if (allowMissingApiKey) {
      return { ok: true, skipped: true, verdict: 'SKIPPED', issues: [], reason: 'GEMINI_API_KEY not configured.' };
    }
    return { ok: false, skipped: false, verdict: 'FAIL', issues: ['GEMINI_API_KEY missing for mandatory AI fact check.'], reason: 'GEMINI_API_KEY missing.' };
  }

  const sourceBundle = (fetchedSources || [])
    .map((s, idx) => `SOURCE ${idx + 1} (${s.url}):\n${String(s.excerpt || '').slice(0, 3000)}`)
    .join('\n\n');

  // Calculated figures never appear in an article, so show the checker the formula our code already verified.
  const calculations = (script.claims || [])
    .filter((c) => c?.type === 'derived')
    .map((c) => `- ${c.text} [${c.formula}; ${JSON.stringify(c.inputs)}; result ${c.value}]`);
  const assumptions = (script.assumptions || []).map((a) => `- ${a.key} = ${a.value} (${a.label || ''})`);

  const prompt = [
    'You are a strict civic fact-checker.',
    'Compare the SCRIPT below ONLY against the provided SOURCES and VERIFIED CALCULATIONS. Do NOT use outside memory. Do NOT rewrite the script.',
    'Return ONLY JSON: { "verdict": "PASS" | "FAIL", "issues": ["..."] }',
    'Mark FAIL if any number, date, name, or factual claim in SCRIPT is unsupported or contradicted.',
    'How to judge support:',
    '- Treat all SOURCES as one combined set. A fact is supported if ANY ONE source supports it. Different facts may come from different sources; never require a fact to appear in more than one source, or two facts to appear in the same source.',
    '- A figure listed under VERIFIED CALCULATIONS is supported; its arithmetic was already checked. Rounding such as "about" or "more than" is fine.',
    '- The script is a dialogue with a fictional grandmother (Avva). Her jokes, feelings, questions, family remarks and everyday advice are not factual claims. Any real-world number, event, name, or statement about a person, party, government or institution still needs support, even inside a joke.',
    '- List in "issues" only problems that justify FAIL, and quote the exact script words.',
    '',
    'SOURCES:',
    sourceBundle || '(no source text fetched)',
    '',
    'VERIFIED CALCULATIONS:',
    [...calculations, ...assumptions].join('\n') || '(none)',
    '',
    'SCRIPT:',
    getScriptTextForChecks(script)
  ].join('\n');

  const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];
  for (const model of models) {
    try {
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0 }
          })
        }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      const verdict = String(parsed?.verdict || '').toUpperCase() === 'PASS' ? 'PASS' : 'FAIL';
      const issues = Array.isArray(parsed?.issues) ? parsed.issues.map(String) : [];
      return {
        ok: verdict === 'PASS',
        skipped: false,
        verdict,
        issues,
        reason: verdict === 'PASS' ? '' : `AI fact check failed: ${issues.join('; ') || 'unsupported claim'}`
      };
    } catch {
      // try next model
    }
  }

  return {
    ok: false,
    skipped: false,
    retryable: true,
    verdict: 'FAIL',
    issues: ['AI fact-check service unreachable across all fallback models.'],
    reason: 'AI fact-check service failed.'
  };
}

// ---------------------------------------------------------------------------
// CHECK #7: Block expired scripts, party opinions, accusations, and >30% similarity
// ---------------------------------------------------------------------------

const PARTY_OPINION_PATTERNS = [
  /\b(vote for|don't vote|do not vote|never vote|support (?:tdp|ysrcp|bjp|jsp|congress))\b/i,
  /\b(?:tdp|ysrcp|bjp|jsp|congress|ycp)\s+(?:is\s+)?(?:best|worst|better|worse|corrupt|failed|useless|great|good|bad|scam)\b/i,
  /(?:మెరుగైన పార్టీ|చెత్త పార్టీ|మంచి పార్టీ|ఓటు వేయండి|ఓటు వేయవద్దు|ఓటు వేయకండి|పార్టీకి ఓటు|విఫలమయ్యారు)/u
];

const ACCUSATION_PATTERNS = [
  /\b(corrupt|scam|scammer|thief|looted|cheated|betrayed|criminal|bribe|fraud|fraudster|guilty of)\b/i,
  /(అవినీతి|అవినీతిపరుడు|దొంగ|దోపిడీ|మోసం చేశారు|మోసగాడు|లంచం|నేరస్తుడు)/u
];

export function checkScriptPolicy(
  script = {},
  history = [],
  { now = new Date(), maxMatchRatio = 0.3 } = {}
) {
  const issues = [];
  const today = getTodayIST(now);

  // Expiry check
  if (script.expires_on && String(script.expires_on).trim() < today) {
    issues.push(`Script expired on ${script.expires_on} (today is ${today}).`);
  }

  const text = getScriptTextForChecks(script);
  const neutrality = checkSharedNeutralityPolicy(text, {
    namedEntities: Array.isArray(script.named_entities) ? script.named_entities : []
  });
  if (!neutrality.ok) {
    issues.push(...neutrality.issues);
  }

  // Similarity against last 20 scripts
  const sim = checkScriptSimilarity(text, history, {
    maxMatchRatio,
    excludeContentId: script.id
  });
  if (!sim.ok) {
    issues.push(sim.reason);
  }

  return {
    ok: issues.length === 0,
    issues,
    similarity: sim,
    reason: issues.join(' | ')
  };
}

// ---------------------------------------------------------------------------
// CHECK #8: Post-render QA (audio complete, text fits, visuals not blank, length matches audio)
// ---------------------------------------------------------------------------

function probeMediaJson(videoPath) {
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', videoPath],
    { encoding: 'utf-8' }
  );
  if (res.status !== 0) return null;
  try {
    return JSON.parse(res.stdout || '{}');
  } catch {
    return null;
  }
}

export function verifyRenderedMedia({
  videoPath = '',
  slidePaths = [],
  fitReport = null,
  expectedAudioSec = 0,
  toleranceSec = 2.5,
  minSlideBytes = 5000,
  checkVisualLuminance = false
} = {}) {
  const issues = [];

  // 1. Text fit report check
  if (fitReport && Array.isArray(fitReport.overflows) && fitReport.overflows.length > 0) {
    issues.push(`Text overflow detected on ${fitReport.overflows.length} element(s): ${fitReport.overflows[0].selector || 'unknown'}`);
  }

  // 2. Slide visual non-blank check
  for (const sp of slidePaths) {
    if (!fs.existsSync(sp)) {
      issues.push(`Missing rendered slide: ${path.basename(sp)}`);
      continue;
    }
    const size = fs.statSync(sp).size;
    if (size < minSlideBytes) {
      issues.push(`Slide ${path.basename(sp)} looks blank or corrupted (${size} bytes < ${minSlideBytes}).`);
    }
    if (checkVisualLuminance) {
      const statRes = spawnSync(
        'ffprobe',
        ['-v', 'error', '-f', 'lavfi', '-i', `movie=${sp.replace(/\\/g, '/')},signalstats`, '-show_entries', 'frame_tags=lavfi.signalstats.YMIN,lavfi.signalstats.YMAX', '-of', 'default=noprint_wrappers=1:nokey=1'],
        { encoding: 'utf-8' }
      );
      if (statRes.status === 0) {
        const nums = (statRes.stdout || '').trim().split(/\s+/).map(Number).filter(Number.isFinite);
        if (nums.length >= 2 && Math.abs(nums[1] - nums[0]) < 8) {
          issues.push(`Slide ${path.basename(sp)} appears solid/blank (luma range ${nums[0]}..${nums[1]}).`);
        }
      }
    }
  }

  // 3. Video + audio completeness & duration sync check
  if (videoPath) {
    if (!fs.existsSync(videoPath) || fs.statSync(videoPath).size === 0) {
      issues.push(`Rendered video missing or empty: ${videoPath}`);
    } else {
      const info = probeMediaJson(videoPath);
      if (!info) {
        issues.push('ffprobe failed to inspect rendered video.');
      } else {
        const streams = info.streams || [];
        const vStream = streams.find((s) => s.codec_type === 'video');
        const aStream = streams.find((s) => s.codec_type === 'audio');
        if (!vStream) issues.push('Rendered video has no video stream.');
        if (!aStream) issues.push('Rendered video has no audio stream.');

        const videoDur = Number(vStream?.duration || info.format?.duration || 0);
        const audioDur = Number(aStream?.duration || 0);
        if (!Number.isFinite(videoDur) || videoDur <= 0) {
          issues.push('Rendered video duration is zero or invalid.');
        }
        if (aStream && (!Number.isFinite(audioDur) || audioDur <= 0)) {
          issues.push('Rendered audio stream duration is zero or incomplete.');
        }
        if (aStream && videoDur > 0 && audioDur > 0 && Math.abs(videoDur - audioDur) > toleranceSec) {
          issues.push(`Video length (${videoDur.toFixed(1)}s) does not match audio length (${audioDur.toFixed(1)}s) within ${toleranceSec}s.`);
        }
        if (expectedAudioSec > 0 && audioDur > 0 && audioDur + toleranceSec < expectedAudioSec) {
          issues.push(`Audio appears truncated (${audioDur.toFixed(1)}s < expected ${expectedAudioSec.toFixed(1)}s).`);
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    reason: issues.join(' | ')
  };
}

// ---------------------------------------------------------------------------
// Queue Selection, Evergreen Fallback & Low-Stock Alert (< 7 days)
// ---------------------------------------------------------------------------

/**
 * Return ordered eligible candidates for a slot (`long` or `short`).
 * Due dated scripts come first, followed by evergreen fallback scripts.
 */
export function getEligibleCandidates(
  scripts = [],
  state = { posted: {}, skipped: {} },
  { type = 'long', now = new Date(), requiredPlatforms = [], news = {} } = {}
) {
  const today = getTodayIST(now);
  const freshDays = Number(news.fresh_days) || 2;
  const staleDays = Number(news.stale_days) || 3;
  const daysSince = (d) => (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(d).trim()}T00:00:00Z`)) / 86400000;
  const isNews = (s) => s.evergreen !== true && Boolean(s.news_date);
  const eligible = scripts.filter((s) => {
    if (!s || s.__parseError) return false;
    if (s.is_sample === true || s.is_draft === true) return false;
    if (String(s.type || '').toLowerCase() !== type) return false;
    if (state.skipped?.[s.id]) return false;
    if (isScriptFullyPosted(state, s.id, requiredPlatforms)) return false;
    if (s.expires_on && String(s.expires_on).trim() < today) return false;
    // News goes stale: a news Short that missed its days is not posted late.
    if (isNews(s) && daysSince(s.news_date) > staleDays) return false;
    return true;
  });

  // News lane: a news Short from the last two days goes ahead of everything else, newest news first.
  const newsFirst = eligible
    .filter((s) => isNews(s) && daysSince(s.news_date) >= 0 && daysSince(s.news_date) <= freshDays && (!s.publish_date || String(s.publish_date).trim() <= today))
    .sort((a, b) => String(b.news_date).localeCompare(String(a.news_date)));

  const due = eligible
    .filter((s) => s.publish_date && String(s.publish_date).trim() <= today)
    .sort((a, b) => String(a.publish_date).localeCompare(String(b.publish_date)));

  // Next date first, so the story-shape checks (which compare by date) match the real posting order.
  const evergreen = eligible
    .filter((s) => s.evergreen === true || !s.publish_date)
    .sort((a, b) => String(a.publish_date || '9999').localeCompare(String(b.publish_date || '9999')));

  const seen = new Set();
  const ordered = [];
  for (const s of [...newsFirst, ...due, ...evergreen]) {
    if (!seen.has(s.id)) {
      seen.add(s.id);
      ordered.push(s);
    }
  }
  return ordered;
}

/**
 * Compute remaining days of valid unposted content.
 * Schedule cadence: 1 long video/week (Sat) + 1 Short/day (daily).
 */
export function daysOfContentRemaining(
  scripts = [],
  state = { posted: {}, skipped: {} },
  { now = new Date(), thresholdDays = 7 } = {}
) {
  const longLeft = getEligibleCandidates(scripts, state, { type: 'long', now }).length;
  const shortLeft = getEligibleCandidates(scripts, state, { type: 'short', now }).length;
  const longDays = longLeft * 7;
  const shortDays = shortLeft * 1;
  const minDays = Math.min(longDays, shortDays);
  return {
    longCount: longLeft,
    shortCount: shortLeft,
    longDays,
    shortDays,
    minDays,
    lowStock: longDays < thresholdDays || shortDays < thresholdDays
  };
}

/**
 * Convert a validated queued script into the episode JSON consumed by render_long_video.mjs
 * WITHOUT rewriting any narration text. Optional MY VIEW is appended verbatim only if present.
 */
export function buildEpisodeFromQueuedScript(script, { myView = { mode: 'none' } } = {}) {
  const isAvva = String(script.series || '').startsWith('avva_') || Array.isArray(script.dialogue);
  if (isAvva) {
    const ep = buildAvvaEpisode(script);
    ep.cover = buildCoverFromScript(script, { badge: ep.series_badge });
    if (myView.mode === 'text_line' && myView.text) {
      ep.chapters.push({
        chapter_title: 'నా అభిప్రాయం',
        title: 'నా అభిప్రాయం',
        scene: 'quote_card',
        is_my_view: true,
        speaker: 'narrator',
        stat_label: 'క్రియేటర్ మాట',
        bullets: [myView.text],
        narration: myView.text
      });
    }
    ep.voice_override_path = myView.mode === 'voice_file' ? myView.voicePath : '';
    ep.my_view_mode = myView.mode;
    return ep;
  }

  const scenes = (script.scenes || []).map((scene, idx) => ({
    chapter_title: scene.title || scene.chapter_title || `భాగం ${idx + 1}`,
    title: scene.on_screen_text || scene.title || script.title,
    scene: scene.scene || scene.scene_name || '',
    scene_data: scene.scene_data || scene.data || undefined,
    character: scene.character || '',
    speaker: scene.speaker || 'narrator',
    stat_label: scene.stat_label || '',
    stat_value: scene.stat_value || '',
    stat_sub: scene.stat_sub || '',
    bullets: Array.isArray(scene.bullets) ? scene.bullets : scene.on_screen_text ? [scene.on_screen_text] : [],
    chart_bars: Array.isArray(scene.chart_bars) ? scene.chart_bars : [],
    proof_screen: scene.proof_screen ? sanitizeProofScreen(scene.proof_screen) : undefined,
    visual: scene.visual || '',
    ...(Array.isArray(scene.punch) ? { punch: scene.punch } : {}),
    narration: String(scene.narration || '') // NEVER rewritten!
  }));

  // Optional MY VIEW (never blocks, never invented)
  if (myView.mode === 'text_line' && myView.text) {
    scenes.push({
      chapter_title: 'నా అభిప్రాయం',
      title: 'నా అభిప్రాయం',
      scene: 'quote_card',
      is_my_view: true,
      stat_label: 'క్రియేటర్ మాట',
      stat_value: '',
      stat_sub: '',
      bullets: [myView.text],
      chart_bars: [],
      narration: myView.text // word for word!
    });
  }

  return {
    episode_id: script.id,
    mode: 'script_queue',
    type: script.type,
    is_sample: Boolean(script.is_sample),
    format: script.format,
    layout_variant: script.format,
    district_te: script.district_te || 'ఆంధ్రప్రదేశ్',
    series_badge: script.series_badge || script.format,
    title_te: script.title,
    cover: buildCoverFromScript(script, { badge: script.series_badge || 'పబ్లిక్ పంచ్' }),
    thumbnail: {
      pill: script.format,
      big_num: '',
      title: script.thumbnail_text
    },
    chapters: scenes,
    shorts: Array.isArray(script.shorts) ? script.shorts : [],
    sources: (script.claims || []).map((c) => ({
      label: c.text,
      url: c.source_url,
      claims: c.source_quote || c.value || ''
    })),
    voice_override_path: myView.mode === 'voice_file' ? myView.voicePath : '',
    my_view_mode: myView.mode
  };
}
