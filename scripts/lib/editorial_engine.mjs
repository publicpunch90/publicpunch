import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  evaluateCommonsLicense,
  fetchCityBackground,
  fetchRelevantBackground
} from '../fetch_city_bg.mjs';
import { pickLayoutVariant } from './reel_script.mjs';

export const WORKFLOW_CONFIG_PATH = path.resolve('config/workflows.json');
export const STORY_QUEUE_PATH = path.resolve('data/story_queue.json');
export const REPORTS_DIR = path.resolve('data/reports');
const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';

export const STORY_STATUSES = Object.freeze({
  DISCOVERED: 'DISCOVERED',
  VERIFIED: 'VERIFIED',
  SELECTED: 'SELECTED',
  GENERATED: 'GENERATED',
  APPROVED: 'APPROVED',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED'
});

const ALLOWED_TRANSITIONS = Object.freeze({
  DISCOVERED: new Set(['VERIFIED', 'REJECTED']),
  VERIFIED: new Set(['SELECTED', 'REJECTED']),
  SELECTED: new Set(['GENERATED', 'REJECTED']),
  GENERATED: new Set(['APPROVED', 'PUBLISHED', 'REJECTED']),
  APPROVED: new Set(['PUBLISHED', 'REJECTED']),
  PUBLISHED: new Set([]),
  REJECTED: new Set([])
});

export const EDITORIAL_WEIGHTS = Object.freeze({
  public_interest: 0.25,
  local_relevance: 0.2,
  shareability: 0.2,
  practical_usefulness: 0.15,
  novelty: 0.1,
  visual_potential: 0.1
});

const OPEN_LICENSE_RE = /^(cc[- ]by(?:[- ]sa)?|cc0\b|godl|public domain\b|pd\b|pd-)/i;

const SERIES_LABELS_TE = Object.freeze({
  mp: 'MP సిరీస్',
  mla: 'MLA సిరీస్',
  go: 'ఏపీ నిధులు',
  know_your_leader: 'మీ నాయకుడిని తెలుసుకోండి',
  development_watch: 'అభివృద్ధి పరిశీలన',
  public_money: 'ప్రజా ధనం',
  people_should_know: 'ప్రజలు తెలుసుకోవాల్సినవి'
});

/** Load workflow config from config/workflows.json. */
export function loadWorkflowConfig(workflowName, configPath = WORKFLOW_CONFIG_PATH) {
  const all = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  if (!workflowName) return all;
  const cfg = all[workflowName];
  if (!cfg) {
    throw new Error(`Unknown workflow "${workflowName}" in ${configPath}`);
  }
  return { ...cfg, name: workflowName };
}

/** Generate a deterministic story ID from workflow type, title, and primary source URL. */
export function buildStoryId(story = {}) {
  const seed = [
    story.workflow_type || 'editorial',
    String(story.source_urls?.[0] || '').trim().toLowerCase(),
    String(story.title || story.headline_telugu || '').trim().toLowerCase()
  ].join('|');
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16);
}

/** Normalize string for deduplication checks. */
function normalizeKey(value = '') {
  return String(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Clamp a numeric score factor to 0..100. */
function clamp100(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

/**
 * Compute weighted editorial score (0..100):
 * Public interest 25%, Local relevance 20%, Shareability 20%,
 * Practical usefulness 15%, Novelty 10%, Visual potential 10%.
 */
export function computeEditorialScore(factors = {}) {
  const total =
    clamp100(factors.public_interest ?? factors.publicInterest) * EDITORIAL_WEIGHTS.public_interest +
    clamp100(factors.local_relevance ?? factors.localRelevance) * EDITORIAL_WEIGHTS.local_relevance +
    clamp100(factors.shareability) * EDITORIAL_WEIGHTS.shareability +
    clamp100(factors.practical_usefulness ?? factors.practicalUsefulness) *
      EDITORIAL_WEIGHTS.practical_usefulness +
    clamp100(factors.novelty) * EDITORIAL_WEIGHTS.novelty +
    clamp100(factors.visual_potential ?? factors.visualPotential) * EDITORIAL_WEIGHTS.visual_potential;

  return Math.round(total * 100) / 100;
}

/** Validate a URL string is http(s). */
function isHttpUrl(value = '') {
  try {
    const parsed = new URL(String(value).trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Validate a date string is non-empty and parseable. */
function isValidDateString(value = '') {
  const s = String(value).trim();
  if (!s) return false;
  return !Number.isNaN(Date.parse(s));
}

/** Create a normalized story record adhering to the common editorial schema. */
export function createStory(input = {}) {
  const now = new Date().toISOString();
  const sourceUrls = Array.isArray(input.source_urls)
    ? [...new Set(input.source_urls.map((u) => String(u).trim()).filter(Boolean))]
    : [];
  const sourceDates = Array.isArray(input.source_dates)
    ? input.source_dates.map((d) => String(d).trim()).filter(Boolean)
    : [];
  const hooks = Array.isArray(input.hook_variants)
    ? input.hook_variants.map((h) => String(h).trim()).filter(Boolean).slice(0, 3)
    : [];

  const base = {
    story_id: input.story_id || buildStoryId({ ...input, source_urls: sourceUrls }),
    workflow_type: input.workflow_type || '',
    editorial_series: input.editorial_series || SERIES_LABELS_TE[input.workflow_type] || '',
    title: String(input.title || '').trim(),
    headline_telugu: String(input.headline_telugu || '').trim(),
    summary: String(input.summary || '').trim(),
    detailed_content: String(input.detailed_content || '').trim(),
    script_telugu: String(input.script_telugu || '').trim(),
    hook_variants: hooks,
    state: String(input.state || 'Andhra Pradesh').trim(),
    district: String(input.district || '').trim(),
    constituency: String(input.constituency || '').trim(),
    locality: String(input.locality || '').trim(),
    category: String(input.category || '').trim(),
    entities: Array.isArray(input.entities) ? input.entities : [],
    key_figures: Array.isArray(input.key_figures) ? input.key_figures : [],
    source_urls: sourceUrls,
    source_dates: sourceDates,
    verification_status: input.verification_status || STORY_STATUSES.DISCOVERED,
    media_assets: Array.isArray(input.media_assets) ? input.media_assets : [],
    editorial_score: Number.isFinite(Number(input.editorial_score))
      ? Number(input.editorial_score)
      : 0,
    approval_status: input.approval_status || 'PENDING',
    publishing_status: input.publishing_status || 'NOT_PUBLISHED',
    rejection_reason: String(input.rejection_reason || '').trim(),
    created_at: input.created_at || now,
    updated_at: now
  };

  return base;
}

/**
 * Mandatory source verification gate.
 * Rejects stories without at least one verifiable http(s) source URL and valid source date.
 */
export function verifyStorySources(story) {
  const validUrls = (story?.source_urls || []).filter(isHttpUrl);
  const validDates = (story?.source_dates || []).filter(isValidDateString);

  if (validUrls.length === 0) {
    return { ok: false, reason: 'Missing verifiable source_urls (requires http/https URL).' };
  }
  if (validDates.length === 0) {
    return { ok: false, reason: 'Missing verifiable source_dates (requires valid date string).' };
  }
  if (!String(story?.title || story?.headline_telugu || '').trim()) {
    return { ok: false, reason: 'Missing story title/headline.' };
  }

  return { ok: true, validUrls, validDates };
}

/** Transition story verification/lifecycle status safely along allowed edges. */
export function transitionStoryStatus(story, nextStatus, { rejectionReason = '' } = {}) {
  const current = story.verification_status || STORY_STATUSES.DISCOVERED;
  const allowed = ALLOWED_TRANSITIONS[current];
  if (!allowed || !allowed.has(nextStatus)) {
    throw new Error(`Invalid story status transition: ${current} -> ${nextStatus}`);
  }

  const updated = {
    ...story,
    verification_status: nextStatus,
    updated_at: new Date().toISOString()
  };

  if (nextStatus === STORY_STATUSES.REJECTED) {
    updated.rejection_reason = rejectionReason || story.rejection_reason || 'Rejected by editorial gate.';
    updated.approval_status = 'REJECTED';
  } else if (nextStatus === STORY_STATUSES.APPROVED) {
    updated.approval_status = 'APPROVED';
  } else if (nextStatus === STORY_STATUSES.PUBLISHED) {
    updated.publishing_status = 'PUBLISHED';
  }

  return updated;
}

/** Load story queue array from disk. */
export function loadStoryQueue(queuePath = STORY_QUEUE_PATH) {
  if (!fs.existsSync(queuePath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(queuePath, 'utf-8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Save story queue array to disk. */
export function saveStoryQueue(queue, queuePath = STORY_QUEUE_PATH) {
  fs.mkdirSync(path.dirname(queuePath), { recursive: true });
  fs.writeFileSync(queuePath, `${JSON.stringify(queue, null, 2)}\n`);
  return queuePath;
}

/** Check whether a candidate story duplicates an existing queued story. */
export function isDuplicateStory(candidate, queue = []) {
  const candidateId = candidate.story_id || buildStoryId(candidate);
  const candidateUrls = new Set(
    (candidate.source_urls || []).map((u) => String(u).trim().toLowerCase()).filter(Boolean)
  );
  const candidateTitle = normalizeKey(candidate.title || candidate.headline_telugu || '');

  return queue.some((existing) => {
    if (existing.story_id && existing.story_id === candidateId) return true;
    const existingUrls = (existing.source_urls || []).map((u) => String(u).trim().toLowerCase());
    if (existingUrls.some((u) => u && candidateUrls.has(u))) return true;
    if (candidateTitle && existing.workflow_type === candidate.workflow_type) {
      if (normalizeKey(existing.title || existing.headline_telugu || '') === candidateTitle) {
        return true;
      }
    }
    return false;
  });
}

/** Add a story to the queue only if not a duplicate; returns { added, queue, story }. */
export function enqueueStory(rawStory, queuePath = STORY_QUEUE_PATH) {
  const queue = loadStoryQueue(queuePath);
  const story = createStory(rawStory);
  if (isDuplicateStory(story, queue)) {
    return { added: false, reason: 'duplicate', queue, story };
  }
  queue.push(story);
  saveStoryQueue(queue, queuePath);
  return { added: true, queue, story };
}

/**
 * License-checked Wikimedia Commons media helper for editorial stories.
 * Accepts only open licenses (CC BY, CC BY-SA, GODL, Public domain / CC0)
 * and falls back to fetch_city_bg.mjs. Records full provenance on the returned asset.
 */
export async function fetchVerifiedEditorialMedia(
  { subject = '', queries = [], city = '', outputPath = path.resolve('data/bg_image.jpg') } = {}
) {
  const candidates = [...new Set([subject, ...(Array.isArray(queries) ? queries : [])].filter(Boolean))];

  for (const term of candidates) {
    try {
      const apiUrl =
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(term)}` +
        `&prop=pageimages&pithumbsize=1280&piprop=thumbnail|original|name&redirects=1&format=json`;
      const res = await fetch(apiUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) continue;
      const data = await res.json();
      const page = Object.values(data?.query?.pages || {}).find(
        (p) => p?.missing === undefined && p?.pageimage && !/\.(svg|gif)$/i.test(p.pageimage)
      );
      if (!page?.pageimage) continue;

      const imgUrl = page.thumbnail?.source || page.original?.source;
      if (!imgUrl) continue;

      const commonsUrl =
        `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(`File:${page.pageimage}`)}` +
        `&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
      const commonsRes = await fetch(commonsUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!commonsRes.ok) continue;
      const commonsData = await commonsRes.json();
      const commonsPage = Object.values(commonsData?.query?.pages || {}).find(
        (p) => p?.missing === undefined
      );
      const check = evaluateCommonsLicense(commonsPage?.imageinfo?.[0]);
      if (!check.ok || !OPEN_LICENSE_RE.test(check.license || '')) continue;

      const imgRes = await fetch(imgUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!imgRes.ok) continue;
      const contentType = (imgRes.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/') || /svg|gif/i.test(contentType)) continue;
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.length < 15_000) continue;

      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, buf);

      return {
        source_url: check.sourceUrl || imgUrl,
        asset_path: outputPath,
        license: check.license,
        attribution: check.credit,
        subject: page.title || term,
        verified: true
      };
    } catch {
      // Fall through to next candidate or city landmark fallback
    }
  }

  if (city?.trim()) {
    const bgMeta = await fetchRelevantBackground({ queries, city, context: subject }, outputPath);
    if (bgMeta) {
      return {
        source_url: bgMeta.sourceUrl || '',
        asset_path: bgMeta.path,
        license: bgMeta.license || '',
        attribution: bgMeta.credit || '',
        subject: bgMeta.title || city,
        verified: true
      };
    }

    const fallbackPath = await fetchCityBackground(city, outputPath);
    if (fallbackPath) {
      return {
        source_url: '',
        asset_path: fallbackPath,
        license: 'Wikimedia Commons',
        attribution: 'Photo: Wikimedia Commons',
        subject: city,
        verified: true
      };
    }
  }

  return null;
}

/**
 * Format an ISO/date string to Telugu display format (e.g. "23 డిసెంబర్ 2026").
 */
function formatDateTelugu(dateInput) {
  const months = [
    'జనవరి',
    'ఫిబ్రవరి',
    'మార్చి',
    'ఏప్రిల్',
    'మే',
    'జూన్',
    'జూలై',
    'ఆగస్టు',
    'సెప్టెంబర్',
    'అక్టోబర్',
    'నవంబర్',
    'డిసెంబర్'
  ];
  const parsed = dateInput ? new Date(dateInput) : new Date();
  const valid = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const ist = new Date(valid.getTime() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCDate()} ${months[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`;
}

/**
 * Adapter: map a verified editorial story into the exact data/latest_go.json payload
 * consumed by render_card.mjs, render_reel.mjs, and publish.mjs.
 */
export function storyToCardPayload(story = {}) {
  const primaryMedia = (story.media_assets || []).find((m) => m?.verified) || story.media_assets?.[0] || null;
  const seriesLabel = story.editorial_series || SERIES_LABELS_TE[story.workflow_type] || 'పబ్లిక్ పంచ్';
  const badge = story.district ? `${story.district} • ${seriesLabel}` : seriesLabel;
  const primaryFigure = Array.isArray(story.key_figures) ? story.key_figures[0] : null;
  const chartBars = Array.isArray(story.chart_bars)
    ? story.chart_bars
    : Array.isArray(story.key_figures?.chart_bars)
      ? story.key_figures.chart_bars
      : [];
  const amountDisplay =
    typeof primaryFigure === 'string'
      ? primaryFigure
      : primaryFigure?.value || primaryFigure?.amount || '';
  const subStat =
    typeof primaryFigure === 'object' && primaryFigure?.label
      ? primaryFigure.label
      : story.locality || story.constituency || '';

  const sourceUrl = story.source_urls?.[0] || '';
  let sourceHost = 'public records';
  try {
    if (sourceUrl) sourceHost = new URL(sourceUrl).hostname.replace(/^www\./, '');
  } catch {
    sourceHost = 'public records';
  }

  const disclaimer = primaryMedia?.attribution ? primaryMedia.attribution : '';

  return {
    story_id: story.story_id || '',
    workflow_type: story.workflow_type || '',
    layout_variant: story.layout_variant || pickLayoutVariant(story),
    badge,
    date: formatDateTelugu(story.source_dates?.[0] || story.created_at),
    hook_te: story.hook_variants?.[0] || 'ఇది మీకు తెలుసా?',
    go_number: [story.constituency || story.district, story.category].filter(Boolean).join(' • '),
    department: story.entities?.[0] || story.locality || story.district || '',
    order_type: seriesLabel,
    amount_display: amountDisplay,
    sub_stat_te: subStat,
    headline_te: story.headline_telugu || story.title || '',
    summary_te: story.script_telugu || story.summary || '',
    city: story.locality || story.constituency || story.district || '',
    chart_bars: chartBars,
    bg_checked: true,
    bg_credit: primaryMedia?.attribution || '',
    bg_license: primaryMedia?.license || '',
    bg_author: '',
    bg_source_url: primaryMedia?.source_url || '',
    source: sourceHost,
    source_url: sourceUrl,
    disclaimer
  };
}

/** Create a zeroed run-stats object for a workflow report. */
export function createRunStats(workflow) {
  return {
    workflow,
    run_at: new Date().toISOString(),
    discovered: 0,
    verified: 0,
    rejected: 0,
    pending_approval: 0,
    generated: 0,
    published: 0,
    errors: []
  };
}

/** Write per-run execution stats to data/reports/<workflow>_latest.json. */
export function writeWorkflowReport(workflow, stats, reportsDir = REPORTS_DIR) {
  fs.mkdirSync(reportsDir, { recursive: true });
  const reportPath = path.join(reportsDir, `${workflow}_latest.json`);
  const payload = {
    workflow,
    run_at: new Date().toISOString(),
    discovered: Number(stats.discovered || 0),
    verified: Number(stats.verified || 0),
    rejected: Number(stats.rejected || 0),
    pending_approval: Number(stats.pending_approval || 0),
    generated: Number(stats.generated || 0),
    published: Number(stats.published || 0),
    errors: Array.isArray(stats.errors) ? stats.errors : []
  };
  fs.writeFileSync(reportPath, `${JSON.stringify(payload, null, 2)}\n`);
  return reportPath;
}
