import fs from 'node:fs';
import path from 'node:path';
import { extractNumbersNormalized, getScriptTextForChecks } from './script_queue.mjs';

export const SEARCH_TAGS_PATH = path.resolve('config/search_tags.json');

// Platform limits (checked December 2026)
export const YOUTUBE_TAGS_MAX_CHARS = 500; // counts separators, and 2 extra for a tag with a space
export const YOUTUBE_DESCRIPTION_MAX = 5000;
export const INSTAGRAM_CAPTION_MAX = 2200;
export const INSTAGRAM_HASHTAGS_MAX = 5;

// Our own rules for a script's entry
export const MIN_TAGS = 8;
export const TOPIC_HASHTAGS = 3;

const HASHTAG_RE = /^(?=.*\p{L})[\p{L}\p{M}\p{N}_]+$/u;
const SPAM_RE = /\b(?:viral|trending|trend|fyp|foryou|explore|breaking|must watch|subscribe|sub4sub|like4like)\b/i;
const PARTY_RE = /\b(?:TDP|YSRCP|YCP|YSR Congress|Telugu Desam|Jana ?Sena|BJP|Congress|BRS|TRS|AIMIM|MIM)\b|టీడీపీ|వైసీపీ|వైఎస్సార్‌?సీపీ|జనసేన|బీజేపీ|కాంగ్రెస్|బీఆర్‌?ఎస్|టీఆర్‌?ఎస్/i;

export function loadSearchConfig(configPath = SEARCH_TAGS_PATH) {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  } catch (err) {
    console.log(`Search tags file not usable (${err.message}); using channel tags only.`);
    return {};
  }
}

const clean = (s) => String(s || '').replace(/[<>#,"]/g, '').replace(/\s+/g, ' ').trim();
const chars = (s) => [...s].length;
const uniqueBy = (list) => {
  const seen = new Set();
  return list.filter((t) => {
    const key = t.toLowerCase();
    if (!t || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Characters YouTube counts for a tag list. */
export function youtubeTagsLength(tags = []) {
  return tags.reduce((n, t) => n + chars(t) + (/\s/.test(t) ? 2 : 0), Math.max(0, tags.length - 1));
}

/** Why a tag may not be used, or '' when it is fine. */
function rejectReason(text) {
  if (SPAM_RE.test(text)) return 'spam word';
  if (PARTY_RE.test(text)) return 'current party name';
  return '';
}

/**
 * Search words for one video. Never throws and never blocks a post:
 * unusable tags are left out, and an unlisted script gets the channel tags only.
 */
export function buildSearchMeta(scriptId, { config = loadSearchConfig(), isShort = true } = {}) {
  const entry = config.scripts?.[scriptId] || {};
  const regions = (entry.regions || []).map((r) => config.regions?.[r]).filter(Boolean);

  const candidates = uniqueBy(
    [
      ...(entry.tags || []),
      ...regions.map((r) => r.tag),
      ...(config.language_tags || ['Telugu']),
      ...(config.brand_tags || ['Public Punch'])
    ].map(clean)
  );
  const youtubeTags = [];
  for (const tag of candidates) {
    if (rejectReason(tag) || chars(tag) < 2 || chars(tag) > 100) continue;
    if (youtubeTagsLength([...youtubeTags, tag]) <= YOUTUBE_TAGS_MAX_CHARS) youtubeTags.push(tag);
  }

  const okHashtag = (h) => HASHTAG_RE.test(h) && !rejectReason(h);
  const topic = uniqueBy((entry.hashtags || []).map(clean)).filter(okHashtag).slice(0, TOPIC_HASHTAGS);
  const brand = clean(config.brand_hashtag) || 'PublicPunch';
  const regionHashtags = regions.map((r) => clean(r.hashtag));
  const hash = (list) => uniqueBy(list).map((h) => `#${h}`);

  return {
    listed: Boolean(config.scripts?.[scriptId]),
    about: String(entry.about_en || '').replace(/[<>#]/g, '').trim(),
    youtubeTags,
    youtubeHashtags: hash([...topic, ...regionHashtags, 'Telugu', brand, ...(isShort ? ['Shorts'] : [])]),
    instagramHashtags: hash([...topic, ...regionHashtags.slice(0, 1), brand]).slice(0, INSTAGRAM_HASHTAGS_MAX)
  };
}

/** Shorten a caption by whole lines: last source lines first, then the last body lines. The end (credits) stays. */
export function fitCaption(caption, maxChars) {
  const lines = String(caption).split('\n');
  // UTF-16 length is never smaller than the platform's count, so this errs on the short side.
  const tooLong = () => lines.join('\n').length > maxChars;
  while (tooLong()) {
    let i = lines.findLastIndex((l) => l.startsWith('• '));
    if (i < 0) i = lines.length > 6 ? lines.length - 5 : -1;
    if (i < 0) return lines.join('\n').slice(0, maxChars).trim();
    lines.splice(i, 1);
  }
  return lines
    .filter((l, i) => !(l === 'మూలాలు:' && !lines[i + 1]?.startsWith('• ')))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Join description text, the searchable sentence and hashtags inside a platform's limit. */
function assemble(caption, about, hashtags, maxChars, { aboutFirst }) {
  const head = aboutFirst && about ? `${about}\n\n` : '';
  const tail = [!aboutFirst && about ? about : '', hashtags.join(' ')].filter(Boolean).join('\n\n');
  const room = maxChars - head.length - tail.length - 2;
  return `${head}${fitCaption(caption, room)}\n\n${tail}`.trim();
}

export function buildYouTubeDescription(caption, meta) {
  const safe = String(caption).replace(/[<>]/g, '');
  return assemble(safe, meta.about, meta.youtubeHashtags, YOUTUBE_DESCRIPTION_MAX, { aboutFirst: true });
}

export function buildInstagramCaption(caption, meta) {
  return assemble(caption, meta.about, meta.instagramHashtags, INSTAGRAM_CAPTION_MAX, { aboutFirst: false });
}

/** The rule for every script that may be posted. Returns a list of problems (empty = good). */
export function checkSearchEntry(script, config = loadSearchConfig()) {
  const entry = config.scripts?.[script.id];
  if (!entry) return [`no entry in config/search_tags.json for "${script.id}"`];
  const problems = [];
  const tags = entry.tags || [];
  const hashtags = entry.hashtags || [];
  const about = String(entry.about_en || '');

  if (tags.length < MIN_TAGS) problems.push(`needs at least ${MIN_TAGS} tags (has ${tags.length})`);
  if (!tags.some((t) => /[\u0C00-\u0C7F]/.test(t))) problems.push('needs at least one tag in Telugu script');
  if (!tags.some((t) => /[A-Za-z]/.test(t))) problems.push('needs at least one tag in English letters');
  if (uniqueBy(tags.map(clean)).length !== tags.length) problems.push('has a repeated tag');
  if (hashtags.length !== TOPIC_HASHTAGS) problems.push(`needs exactly ${TOPIC_HASHTAGS} topic hashtags`);
  if (!entry.regions?.length || entry.regions.some((r) => !config.regions?.[r])) problems.push('needs "regions": ap and/or ts');
  if (about.length < 40 || about.length > 200) problems.push('about_en must be one sentence or two, 40 to 200 characters');

  for (const h of hashtags) if (!HASHTAG_RE.test(h)) problems.push(`hashtag "${h}" may only use letters, digits and _`);
  for (const t of [...tags, ...hashtags, about]) {
    const why = rejectReason(t);
    if (why) problems.push(`"${t}": ${why}`);
  }

  // A number used for search must be one the video can prove.
  const proven = new Set(
    extractNumbersNormalized(
      [getScriptTextForChecks(script), ...(script.claims || []).flatMap((c) => [c.text, c.value, c.source_quote])].join(' ')
    )
  );
  for (const n of extractNumbersNormalized([...tags, ...hashtags, about].join(' '))) {
    if (!proven.has(n)) problems.push(`number ${n} is not in the script or its claims`);
  }

  const used = buildSearchMeta(script.id, { config, isShort: script.type !== 'long' }).youtubeTags;
  const dropped = tags.map(clean).filter((t) => !used.includes(t) && !rejectReason(t));
  if (dropped.length) problems.push(`over YouTube's ${YOUTUBE_TAGS_MAX_CHARS} characters; would drop: ${dropped.join(', ')}`);
  return problems;
}
