const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const METRICS = 'views,engagedViews,averageViewPercentage,estimatedMinutesWatched,subscribersGained';

const day = (d) => d.toISOString().slice(0, 10);
const daysAgo = (now, n) => day(new Date(now - n * 86400000));

export function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export async function getAccessToken({ env = process.env, fetchFn = fetch } = {}) {
  const need = ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'];
  const missing = need.filter((k) => !env[k]?.trim());
  if (missing.length) throw new Error(`Missing ${missing.join(', ')}. Run "npm run yt:auth" first.`);
  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.YOUTUBE_CLIENT_ID.trim(), client_secret: env.YOUTUBE_CLIENT_SECRET.trim(), refresh_token: env.YOUTUBE_REFRESH_TOKEN.trim(), grant_type: 'refresh_token' })
  });
  if (!res.ok) throw new Error(`Google sign-in failed (HTTP ${res.status}). Run "npm run yt:auth" again.`);
  return (await res.json()).access_token;
}

async function authed(url, token, fetchFn) {
  const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 403) throw new Error('YouTube refused access (HTTP 403). Older tokens can only upload: run "npm run yt:auth" again, and enable the YouTube Analytics API in Google Cloud.');
  if (!res.ok) throw new Error(`YouTube returned HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/** "PT1M5S" to 65. */
export function isoSeconds(text) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text || '');
  return m ? Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0) : 0;
}

const rowsOf = (report) => (report.rows || []).map((r) => Object.fromEntries(report.columnHeaders.map((h, i) => [h.name, r[i]])));

/** Read this channel's own numbers. Read-only. */
export async function fetchChannelData({ token, now = new Date(), fetchFn = fetch }) {
  const report = (extra) => authed(`${ANALYTICS}?${new URLSearchParams({ ids: 'channel==MINE', endDate: day(now), ...extra })}`, token, fetchFn);
  const [channel, videos, year, quarter] = await Promise.all([
    authed('https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true', token, fetchFn),
    report({ startDate: daysAgo(now, 90), dimensions: 'video', metrics: METRICS, sort: '-views', maxResults: '200' }),
    report({ startDate: daysAgo(now, 365), dimensions: 'creatorContentType', metrics: 'estimatedMinutesWatched' }),
    report({ startDate: daysAgo(now, 90), dimensions: 'creatorContentType', metrics: 'engagedViews' })
  ]);
  const rows = rowsOf(videos);
  const details = new Map();
  for (let i = 0; i < rows.length; i += 50) {
    const ids = rows.slice(i, i + 50).map((r) => r.video).join(',');
    const found = await authed(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: 'snippet,contentDetails', id: ids })}`, token, fetchFn);
    for (const v of found.items || []) details.set(v.id, { title: v.snippet?.title || '', publishedAt: v.snippet?.publishedAt || '', seconds: isoSeconds(v.contentDetails?.duration) });
  }
  const pick = (rep, type, metric) => rowsOf(rep).filter((r) => String(r.creatorContentType).toLowerCase() === type.toLowerCase()).reduce((s, r) => s + Number(r[metric] || 0), 0);
  return {
    subscribers: Number(channel.items?.[0]?.statistics?.subscriberCount || 0),
    watchHours365: Math.round((pick(year, 'videoOnDemand', 'estimatedMinutesWatched') + pick(year, 'liveStream', 'estimatedMinutesWatched')) / 60),
    shortsViews90: pick(quarter, 'shorts', 'engagedViews'),
    videos: rows.map((r) => ({ ...r, ...details.get(r.video) }))
  };
}

/** Distance to each YouTube threshold on a date. */
export function goalReport({ subscribers, watchHours365, shortsViews90 }, rules, now = new Date()) {
  const today = day(now);
  const step = (name, t) => ({
    name,
    subscribers: { have: subscribers, need: t.subscribers },
    watchHours: { have: watchHours365, need: t.watch_hours_365d },
    shortsViews: { have: shortsViews90, need: t.shorts_views_90d },
    reached: subscribers >= t.subscribers && (watchHours365 >= t.watch_hours_365d || shortsViews90 >= t.shorts_views_90d)
  });
  const ads = rules.ad_revenue.filter((r) => r.from <= today).at(-1);
  const next = rules.ad_revenue.find((r) => r.from > today);
  // From 2027-02-01 only channels with 10M Shorts views in 90 days share in Shorts revenue.
  const sr = (rules.shorts_revenue || []).filter((r) => r.from <= today).at(-1) || (rules.shorts_revenue || [])[0] || null;
  const shortsRevenue = sr
    ? { from: sr.from, need: sr.shorts_views_90d, have: shortsViews90, active: sr.from <= today, reached: shortsViews90 >= sr.shorts_views_90d }
    : null;
  return { steps: [step('Fan funding', rules.fan_funding), step('Ad revenue', ads)], change: next || null, shortsRevenue };
}

const BANDS = [[30, 'up to 30s'], [60, '31 to 60s'], [180, '1 to 3 min'], [600, '3 to 10 min'], [Infinity, 'over 10 min']];
export const lengthBand = (seconds) => (seconds > 0 ? BANDS.find(([max]) => seconds <= max)[1] : 'unknown');

/**
 * Rank each video's percent watched against your other videos of similar length, 0 to 100.
 * Short videos always show a higher percentage, so raw numbers must not be compared across lengths.
 * rank is null until the band has 5 other videos.
 */
export function rankRetention(videos, { minOthers = 5 } = {}) {
  return videos.map((v) => {
    const band = lengthBand(v.seconds);
    const mine = Number(v.averageViewPercentage || 0);
    const others = videos.filter((o) => o !== v && band !== 'unknown' && lengthBand(o.seconds) === band).map((o) => Number(o.averageViewPercentage || 0));
    const beaten = others.reduce((sum, o) => sum + (o < mine ? 1 : o === mine ? 0.5 : 0), 0);
    return { ...v, band, rank: others.length >= minOthers ? Math.round((beaten / others.length) * 100) : null };
  });
}

/**
 * Compare "above" or "below" guesses made before posting with what happened.
 * A result counts once the video is 7 days old and 5 other videos of similar length are too.
 */
export function scorePredictions(predictions, videos, videoIdOf, { now = new Date(), minOthers = 5, minResults = 10 } = {}) {
  const old = videos.filter((v) => v.publishedAt && now - new Date(v.publishedAt) >= 7 * 86400000);
  const results = [];
  for (const p of predictions) {
    const video = old.find((v) => v.video === videoIdOf(p.id));
    if (!video || new Date(p.at) >= new Date(video.publishedAt)) continue;
    const others = old.filter((v) => v !== video && lengthBand(v.seconds) === lengthBand(video.seconds)).map((v) => Number(v.engagedViews || 0));
    if (others.length < minOthers) continue;
    const actual = Number(video.engagedViews || 0) > median(others) ? 'above' : 'below';
    results.push({ id: p.id, guess: p.guess, actual, right: p.guess === actual });
  }
  const right = results.filter((r) => r.right).length;
  return { results, right, total: results.length, enough: results.length >= minResults };
}

/** Videos that held people well but reached few. The cheapest win: a new thumbnail and title, not a new video. */
export function worthRepackaging(videos, { now = new Date() } = {}) {
  const old = videos.filter((v) => v.publishedAt && now - new Date(v.publishedAt) >= 28 * 86400000);
  return old.filter((v) => {
    const peers = old.filter((o) => o !== v && lengthBand(o.seconds) === lengthBand(v.seconds)).map((o) => Number(o.engagedViews || 0));
    return v.rank !== null && v.rank >= 60 && peers.length >= 5 && Number(v.engagedViews || 0) < median(peers);
  }).sort((a, b) => b.rank - a.rank);
}

/** Compare series by median. Groups with fewer than 5 videos are reported as too small to judge. */
export function compareSeries(videos, seriesOf, { minVideos = 5 } = {}) {
  const groups = new Map();
  for (const v of videos) {
    const key = seriesOf(v.video) || 'unknown';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(v);
  }
  return [...groups].map(([series, list]) => {
    const views = list.reduce((s, v) => s + Number(v.engagedViews || 0), 0);
    return {
      series, videos: list.length, enough: list.length >= minVideos,
      medianViews: median(list.map((v) => Number(v.engagedViews || 0))),
      medianWatchedPercent: Number(median(list.map((v) => Number(v.averageViewPercentage || 0))).toFixed(1)),
      medianRank: median(list.map((v) => v.rank).filter((r) => r !== null && r !== undefined)) || null,
      subsPer1000: views ? Number(((list.reduce((s, v) => s + Number(v.subscribersGained || 0), 0) / views) * 1000).toFixed(2)) : 0
    };
  }).sort((a, b) => Number(b.enough) - Number(a.enough) || b.subsPer1000 - a.subsPer1000);
}
