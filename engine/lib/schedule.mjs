/** Choosing when to post, and learning honestly whether the time matters. */

const DAY = 86400000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Calendar date in the channel's own time zone, as YYYY-MM-DD. */
export function localDate(now, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
const dayNumber = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);

/** Same answer on every machine, so the choice is fixed before anyone sees results. */
function coin(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) % 2;
}

/**
 * Which of two Short times is used on a date. Days go in pairs: one gets each time, in random order.
 * Without a test the first time is always used.
 */
export function shortSlot(date, schedule) {
  const times = schedule.short_times;
  if (!schedule.test_short_times || times.length < 2) return { time: times[0], arm: 0, pair: null };
  const n = dayNumber(date);
  const pair = Math.floor(n / 2);
  const arm = (coin(`${schedule.seed || 'engine'}:${pair}`) + (n % 2)) % 2;
  return { time: times[arm], arm, pair };
}

/** The next posting slots, with the days when topics or habits change. */
export function upcoming(profile, calendar, { now = new Date(), days = 14 } = {}) {
  const s = profile.schedule;
  const first = dayNumber(localDate(now, s.time_zone));
  return Array.from({ length: days }, (_, i) => {
    const date = new Date((first + i) * DAY).toISOString().slice(0, 10);
    const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
    return {
      date, weekday, short: shortSlot(date, s).time,
      long: s.long_slots.filter((x) => x.day === weekday).map((x) => x.time),
      events: calendar.filter((e) => e.from <= date && date <= (e.to || e.from))
    };
  });
}

/** Events that start soon enough to prepare a video for. */
export function prepareNow(calendar, { now = new Date(), timeZone = 'Asia/Kolkata', leadDays = 28 } = {}) {
  const today = localDate(now, timeZone);
  const until = localDate(new Date(+now + leadDays * DAY), timeZone);
  return calendar.filter((e) => (e.to || e.from) >= today && e.from <= until).sort((a, b) => a.from.localeCompare(b.from));
}

const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;

/** Chance of a gap this large if the time made no difference: flip the sign of each pair at random. */
export function signFlipP(diffs, { rounds = 5000 } = {}) {
  const seen = Math.abs(mean(diffs));
  let state = 1;
  const random = () => { state = Math.imul(state, 48271) % 2147483647; if (state < 0) state += 2147483647; return state / 2147483647; };
  let hits = 0;
  for (let r = 0; r < rounds; r++) {
    if (Math.abs(mean(diffs.map((d) => (random() < 0.5 ? -d : d)))) >= seen - 1e-12) hits++;
  }
  return (hits + 1) / (rounds + 1);
}

const LOOKS = [[48, 0.02], [28, 0.02], [14, 0.01]];

/**
 * Compare the two Short times. videos need { publishedAt, engagedViews, seconds }.
 * Both days of a pair must have one Short, 14 or more days old, posted within an hour of its planned time.
 */
export function compareTimes(videos, schedule, { now = new Date() } = {}) {
  const [a, b] = schedule.short_times;
  if (!schedule.test_short_times || !b) return { pairs: 0, verdict: 'off' };
  const pairs = new Map();
  for (const v of videos) {
    if (!(v.seconds > 0 && v.seconds <= 180) || now - new Date(v.publishedAt) < 14 * DAY) continue;
    const at = new Date(v.publishedAt);
    const slot = shortSlot(localDate(at, schedule.time_zone), schedule);
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: schedule.time_zone, hour: '2-digit', minute: '2-digit' }).format(at).split(':').map(Number);
    const [ph, pm] = slot.time.split(':').map(Number);
    const late = h * 60 + m - (ph * 60 + pm);
    if (late < -10 || late > 60) continue;
    const pair = pairs.get(slot.pair) || {};
    if (pair[slot.arm] === undefined) pair[slot.arm] = Math.log1p(Number(v.engagedViews || 0));
    pairs.set(slot.pair, pair);
  }
  const diffs = [...pairs.values()].filter((p) => p[0] !== undefined && p[1] !== undefined).map((p) => p[1] - p[0]);
  const look = LOOKS.find(([n]) => diffs.length >= n);
  if (!look) return { pairs: diffs.length, needed: 14, verdict: 'wait' };
  // Only the planned looks count. Checking every day would find a "winner" by luck.
  const used = diffs.slice(0, look[0]);
  const lift = Math.exp(mean(used));
  const p = signFlipP(used);
  const winner = p <= look[1] && lift >= 1.2 ? b : p <= look[1] && lift <= 1 / 1.2 ? a : null;
  return { pairs: used.length, lift: Number(lift.toFixed(2)), p: Number(p.toFixed(4)), verdict: winner ? 'winner' : 'no_difference', winner, final: look[0] === 48 };
}
