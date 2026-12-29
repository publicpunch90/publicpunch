import { loadQueuedScripts } from './script_queue.mjs';
import { localDate } from '../../engine/lib/schedule.mjs';
import { checkScript } from '../../engine/lib/check.mjs';
import { checkPostText } from '../../engine/lib/post_text.mjs';
import { checkSafety } from '../../engine/lib/safety.mjs';

/** Engine checks at "fix" level that stop a script from posting (the same list "npm run engine -- check" prints). */
export function engineBlocks(script, profile, others) {
  const items = [...checkScript(script, profile, { others }).items, ...checkPostText(script, profile), ...checkSafety(script, profile).items];
  return items.filter((i) => !i.ok && i.level === 'fix').map((i) => `${i.id}: ${i.message}`);
}

/** Scripts that can post: the queue, plus content/ready when auto_release is on (no manual release step). */
export function collectScripts(profile, { queueDir, readyDir }) {
  const queued = loadQueuedScripts(queueDir);
  const autoRelease = profile.review?.auto_release === true && profile.review?.human_must_release !== true;
  if (!autoRelease) return { scripts: queued, autoRelease };
  const ids = new Set(queued.map((s) => s.id));
  const ready = loadQueuedScripts(readyDir).filter((s) => !s.__parseError && !ids.has(s.id));
  return { scripts: [...queued, ...ready], autoRelease };
}

/**
 * The full video a Short's description points to: same topic (or named in "related_long"), within a week, and
 * already posted when the posting record is given. Any other long video would mislead the viewer.
 */
export function relatedLongFor(script, scripts, posted = null) {
  const sameStory = (l) => script.related_long === l.id || Boolean(script.topic && script.topic === l.topic);
  const day = (d) => Date.parse(`${d}T00:00:00Z`) / 86400000;
  if (!script.publish_date) return null;
  const longs = scripts.filter((s) => s.type === 'long' && sameStory(s) && (!posted || posted[s.id]?.youtube_long) && !s.is_draft && !s.is_sample && s.publish_date && Math.abs(day(s.publish_date) - day(script.publish_date)) <= 7);
  longs.sort((a, b) => Math.abs(day(a.publish_date) - day(script.publish_date)) - Math.abs(day(b.publish_date) - day(script.publish_date)));
  return longs[0] ? { title: longs[0].title, id: longs[0].id } : null;
}

const SHORT_PLATFORMS = ['youtube_short', 'instagram_reel', 'telegram_reel'];

/** True when today's Short was due at an earlier time and none went out today, so a later run should post it. */
export function missedShortToday(plannedTime, slotTime, state, timeZone, now = new Date()) {
  if (!(slotTime < plannedTime)) return false;
  const today = localDate(now, timeZone);
  return !Object.values(state.posted || {}).some((p) => SHORT_PLATFORMS.some((k) => p[k]?.posted_at && localDate(new Date(p[k].posted_at), timeZone) === today));
}

/**
 * Scripts in the order their voices are needed. The free voice limit allows about two Shorts a day, so voices are made
 * ahead. A long video is wanted two days early, because it needs many requests and may need a second try.
 */
export function voiceOrder(shorts, longs, { now = new Date(), longWeekday = 6, days = 10 } = {}) {
  const untilLong = (longWeekday - now.getUTCDay() + 7) % 7;
  return [
    ...shorts.map((script, i) => ({ script, due: i })),
    ...longs.map((script, i) => ({ script, due: untilLong + 7 * i - 2 }))
  ].filter((x) => x.due <= days).sort((a, b) => a.due - b.due).map((x) => x.script);
}

/** Episode number within a series, and the count of Shorts posted so far (for music rotation). */
export function postingCounters(script, state, scripts) {
  const seriesOf = new Map(scripts.map((s) => [s.id, s.series || s.format]));
  const posted = Object.keys(state.posted || {}).filter((id) => id !== script.id);
  const inSeries = posted.filter((id) => seriesOf.get(id) && seriesOf.get(id) === (script.series || script.format)).length;
  const shorts = posted.filter((id) => state.posted[id]?.youtube_short || state.posted[id]?.instagram_reel || state.posted[id]?.telegram_reel).length;
  return { episodeNumber: inSeries + 1, rotationIndex: shorts };
}
