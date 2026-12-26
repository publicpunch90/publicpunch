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
  const pick = (rep, type, metric) => rowsOf(rep).filter((r) => String(r.creatorContentType).toLowerCase() === type.toLowerCase()).reduce((s, r) => s + Number(r[metric] || 0), 0);
  return {
    subscribers: Number(channel.items?.[0]?.statistics?.subscriberCount || 0),
    watchHours365: Math.round((pick(year, 'videoOnDemand', 'estimatedMinutesWatched') + pick(year, 'liveStream', 'estimatedMinutesWatched')) / 60),
    shortsViews90: pick(quarter, 'shorts', 'engagedViews'),
    videos: rowsOf(videos)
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
  return { steps: [step('Fan funding', rules.fan_funding), step('Ad revenue', ads)], change: next || null };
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
      subsPer1000: views ? Number(((list.reduce((s, v) => s + Number(v.subscribersGained || 0), 0) / views) * 1000).toFixed(2)) : 0
    };
  }).sort((a, b) => Number(b.enough) - Number(a.enough) || b.subsPer1000 - a.subsPer1000);
}
