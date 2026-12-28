import { beatsOf } from './check.mjs';

/** Placeholder replaced with real timestamps once a long video is rendered. */
export const CHAPTERS_SLOT = '{{chapters}}';
const LIMITS = { title: 100, description: 5000, instagram: 2200, telegram: 1024, tagsTotal: 300 };
// Popular tags say nothing about the video, so they help neither viewers nor YouTube.
const EMPTY_TAGS = /^#?(?:viral|trending|fyp|foryou|foryoupage|shorts|reels|explore|youtube|subscribe)$/i;

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const unique = (list) => [...new Map(list.filter(Boolean).map((v) => [v.toLowerCase(), v])).values()];
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** "Gold loan 2026" to "#GoldLoan2026". Telugu words are joined as they are. */
export function toHashtag(text) {
  const parts = clean(text).replace(/^#/, '').split(/[^\p{L}\p{M}\p{N}\u200c]+/u).filter(Boolean);
  if (!parts.length) return '';
  return `#${parts.map((w) => w[0].toUpperCase() + w.slice(1)).join('')}`;
}

/** Most specific first: the script's own tags, then its search words, topic and region. */
export function hashtagsFor(script, profile, max) {
  // The series tag comes first: it is how a viewer finds the next Avva episode.
  const series = profile.series?.[script.series || script.format]?.hashtag;
  const wanted = [
    ...(series ? [series] : []),
    ...(script.hashtags || []),
    ...(script.search_terms || []),
    String(script.topic || '').replace(/_/g, ' '),
    ...(profile.language_tags || []).slice(0, 1),
    ...(script.region_tags || profile.region_tags || [])
  ];
  return unique(wanted.map(toHashtag)).filter((t) => !EMPTY_TAGS.test(t) && t.length <= 40).slice(0, max);
}

/** Each source once, even when several claims rest on it. */
export function sourcesOf(script) {
  const seen = new Map();
  for (const c of script.claims || []) {
    if (/^https?:\/\//i.test(c.source_url || '') && !seen.has(c.source_url)) seen.set(c.source_url, c.source_label || hostOf(c.source_url));
  }
  return [...seen].map(([url, label]) => ({ url, label }));
}

const cut = (text, max) => {
  if (text.length <= max) return text;
  const short = text.slice(0, max - 1);
  return `${short.slice(0, Math.max(short.lastIndexOf('\n'), short.lastIndexOf(' '), max * 0.6))}…`;
};
const join = (lines) => lines.filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== '')).join('\n').trim();

/**
 * Title, description, hashtags and tags for every place a video is posted.
 * A script may set: search_terms, hashtags, summary, closing_question, facts_as_of, next_video { title, url },
 * title_en and summary_en (sent to YouTube only when the channel sets translate_titles: true, because they replace
 * the title for everyone whose YouTube app is in English, which includes many viewers of an Indian language channel).
 */
/** "Title | అవ్వ లెక్క 3" when an episode number is known and it still fits a phone (50 characters). */
export function seriesTitle(script, profile, max = 50) {
  const title = clean(script.title);
  const label = profile.series?.[script.series || script.format]?.label;
  const n = Number(script.episode_number);
  if (!label || !(n > 0) || script.type === 'long') return title;
  const full = `${title} | ${label} ${n}`;
  return full.length <= max ? full : title;
}

export function buildPostText(script, profile, { includeSources = true, credits = [], relatedLong = null } = {}) {
  const isLong = script.type === 'long';
  const words = profile.post_words || {};
  const terms = unique((script.search_terms || []).map(clean));
  const beats = Array.isArray(script.dialogue) && script.dialogue.length ? script.dialogue : script.scenes || [];
  const narration = beats.filter((b) => !b.speaker || b.speaker === 'narrator').map((b) => clean(b.line || b.narration));
  // The first narrated line with a figure is the fact people came for. It never gives away the last joke.
  const fact = clean(script.summary) || narration.find((l) => /\d/.test(l)) || narration[0] || clean(script.title);
  const lead = terms[0] && !fact.toLowerCase().includes(terms[0].toLowerCase()) ? `${terms[0]}: ${fact}` : fact;
  const last = beatsOf(script).at(-1)?.line || '';
  const question = clean(script.closing_question) || (/\?/.test(last) ? clean(last) : '');
  const sources = includeSources ? sourcesOf(script) : [];
  const asOf = script.facts_as_of ? `${words.as_of || 'As of'}: ${script.facts_as_of}` : '';
  const tags = hashtagsFor(script, profile, 3);

  const description = join([
    lead,
    question,
    '',
    ...(isLong ? [CHAPTERS_SLOT, ''] : []),
    ...(script.next_video?.url ? [`${words.next || 'Next'}: ${clean(script.next_video.title)} ${script.next_video.url}`, ''] : []),
    ...(!isLong && !script.next_video?.url && relatedLong?.title ? [`${words.full_video || 'Full video'}: ${clean(relatedLong.title)}`, ''] : []),
    ...(sources.length ? [`${words.sources || 'Sources'}:`, ...sources.map((s) => `• ${s.label}: ${s.url}`)] : []),
    asOf,
    '',
    ...credits.map(clean).filter(Boolean),
    profile.handle,
    tags.join(' ')
  ]);

  const instagram = join([
    lead,
    '',
    ...narration.filter((l) => l !== fact).slice(0, 2),
    '',
    question,
    sources.length ? `${words.sources || 'Sources'}: ${unique(sources.map((s) => s.label)).join(', ')}` : '',
    asOf,
    ...credits.map(clean).filter(Boolean),
    '',
    hashtagsFor(script, profile, 5).join(' ')
  ]);

  const telegram = join([
    clean(script.title),
    '',
    lead,
    '',
    ...sources.slice(0, 3).map((s) => `• ${s.label}: ${s.url}`),
    asOf,
    hashtagsFor(script, profile, 2).join(' ')
  ]);

  const videoTags = [];
  for (const t of unique([...terms, String(script.topic || '').replace(/_/g, ' '), ...(profile.tags || [])].map(clean))) {
    if (videoTags.length < 8 && [...videoTags, t].join(',').length <= LIMITS.tagsTotal) videoTags.push(t);
  }
  return {
    youtube: { title: seriesTitle(script, profile).slice(0, LIMITS.title), description: cut(description, LIMITS.description), tags: videoTags, ...(profile.translate_titles && script.title_en ? { localizations: { en: { title: clean(script.title_en).slice(0, LIMITS.title), description: join([clean(script.summary_en), '', ...sources.map((s) => s.url), '', ...credits.map(clean).filter(Boolean), profile.handle]) } } } : {}) },
    instagram: cut(instagram, LIMITS.instagram),
    telegram: cut(telegram, LIMITS.telegram)
  };
}

/** Put real chapters in, or remove the slot. YouTube needs 3 or more, from 0:00, each 10 seconds or longer. */
export function withChapters(description, chapters = []) {
  const at = chapters.map((c) => String(c.timestamp).split(':').reduce((s, n) => s * 60 + Number(n), 0));
  const valid = chapters.length >= 3 && at[0] === 0 && at.every((t, i) => i === 0 || t - at[i - 1] >= 10);
  const lines = valid ? chapters.map((c) => `${c.timestamp} ${clean(c.title)}`).join('\n') : '';
  return description.replace(CHAPTERS_SLOT, lines).replace(/\n{3,}/g, '\n\n').trim();
}

/** Problems a viewer or YouTube would notice. Same shape as checkScript items. */
export function checkPostText(script, profile) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  const title = clean(script.title);
  const spoken = beatsOf(script).flatMap((b) => [b.line, b.text]).join(' ').toLowerCase();

  add('title_rules', 'fix', title.length <= LIMITS.title && !/[<>]/.test(title), 'YouTube refuses titles over 100 characters or with < or >.');
  const shouting = (title.match(/\b[A-Z]{2,}\b/g) || []).filter((w) => w.length > 5).length > 0 || /!!|\?\?|!\?/.test(title);
  add('title_shouting', 'improve', !shouting, 'Title shouts. YouTube advises against capitals and repeated marks.');
  add('title_hashtag', 'improve', !title.includes('#'), 'Move hashtags out of the title. They use up the words people read first.');

  const terms = script.search_terms || [];
  add('search_terms', 'improve', terms.length > 0, 'No search_terms. Add 1 to 3 phrases people type, for example "Gold Loan Telugu".');
  const heard = (t) => clean(t).toLowerCase().split(' ').some((w) => w.length > 3 && (spoken.includes(w) || title.toLowerCase().includes(w)));
  const related = !terms.length || terms.some(heard) || (script.hashtags || []).some((t) => spoken.includes(clean(t).replace(/^#/, '').toLowerCase()));
  add('terms_match', 'improve', related, 'None of the search_terms is heard or shown in the video. Say or show one, so the words match the content.');

  if (profile.translate_titles) add('title_en', 'improve', Boolean(script.title_en), 'No title_en. An English title lets viewers who use YouTube in English find it.');

  const own = (script.hashtags || []).map((t) => (String(t).startsWith('#') ? t : `#${t}`));
  add('hashtags', 'fix', own.length <= 5 && !own.some((t) => EMPTY_TAGS.test(t)), 'Use at most 5 hashtags, all about this topic. Leave out #viral, #trending, #shorts and similar.');
  return items;
}
