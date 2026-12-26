const SMALL_CHANNEL = 50000;
const API = 'https://www.googleapis.com/youtube/v3';

async function getJson(url, fetchFn) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`YouTube Data API returned HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/** Videos that did far better than their channel's size explains. */
export function rankOutliers(videos, { minViews = 0, now = new Date() } = {}) {
  return videos
    .filter((v) => v.views >= minViews && v.subscribers !== null)
    .map((v) => ({
      ...v,
      viewsPerDay: Math.round(v.views / Math.max(1, (now - new Date(v.publishedAt)) / 86400000)),
      // Channels under 1,000 subscribers are treated as 1,000 so one lucky tiny channel cannot top the list.
      outlier: Number((v.views / Math.max(1000, v.subscribers)).toFixed(2))
    }))
    .sort((a, b) => b.outlier - a.outlier);
}

/** Search each profile query, then attach view and subscriber counts. One search call per query (daily limit 100). */
export async function runRadar(profile, { apiKey, fetchFn = fetch, now = new Date() } = {}) {
  if (!apiKey) throw new Error('Set YOUTUBE_API_KEY (a free YouTube Data API v3 key) to run the radar.');
  const { queries, days = 90, min_views: minViews = 0 } = profile.radar;
  if (queries.length > 100) throw new Error('YouTube allows 100 search calls a day. Use fewer queries.');
  const publishedAfter = new Date(now - days * 86400000).toISOString();
  const found = new Map();
  for (const q of queries) {
    const params = new URLSearchParams({
      part: 'snippet', type: 'video', order: 'viewCount', maxResults: '25', q, publishedAfter,
      relevanceLanguage: profile.language, regionCode: profile.region, key: apiKey
    });
    const data = await getJson(`${API}/search?${params}`, fetchFn);
    for (const item of data.items || []) {
      if (item.id?.videoId && !found.has(item.id.videoId)) found.set(item.id.videoId, q);
    }
  }
  const videos = [];
  for (const ids of chunk([...found.keys()], 50)) {
    const data = await getJson(`${API}/videos?${new URLSearchParams({ part: 'snippet,statistics,contentDetails', id: ids.join(','), key: apiKey })}`, fetchFn);
    for (const v of data.items || []) {
      videos.push({
        id: v.id, query: found.get(v.id), title: v.snippet.title, channel: v.snippet.channelTitle, channelId: v.snippet.channelId,
        publishedAt: v.snippet.publishedAt, length: v.contentDetails?.duration || '', views: Number(v.statistics?.viewCount || 0)
      });
    }
  }
  const subs = new Map();
  for (const ids of chunk([...new Set(videos.map((v) => v.channelId))], 50)) {
    const data = await getJson(`${API}/channels?${new URLSearchParams({ part: 'statistics', id: ids.join(','), key: apiKey })}`, fetchFn);
    for (const c of data.items || []) subs.set(c.id, c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount || 0));
  }
  return rankOutliers(videos.map((v) => ({ ...v, subscribers: subs.get(v.channelId) ?? null })), { minViews, now });
}

export function radarMarkdown(rows, { now = new Date(), limit = 25 } = {}) {
  const cell = (s) => String(s).replace(/[|\r\n]+/g, ' ');
  const row = (r) => `| ${r.outlier} | ${r.views} | ${r.viewsPerDay} | [${cell(r.title).replace(/[[\]]/g, '')}](https://www.youtube.com/watch?v=${r.id}) | ${cell(r.channel)} | ${cell(r.query)} |`;
  const head = ['| Views per subscriber | Views | Views a day | Video | Channel | Search |', '| ---: | ---: | ---: | --- | --- | --- |'];
  // A large channel's hit may come from its audience. A small channel's hit says more about the topic and packaging.
  const small = rows.filter((r) => r.subscribers < SMALL_CHANNEL && r.views >= 2 * SMALL_CHANNEL);
  const lines = [
    `# Topic radar, ${now.toISOString().slice(0, 10)}`, '',
    'Videos that beat their channel size. Study the question they answer. Do not copy the title, script or footage.', '',
    '## Small channels with a hit', '',
    ...(small.length ? [...head, ...small.slice(0, limit).map(row)] : [`None this time (under ${SMALL_CHANNEL} subscribers and at least ${2 * SMALL_CHANNEL} views).`]), '',
    '## All channels', '',
    ...head, ...rows.slice(0, limit).map(row)
  ];
  return `${lines.join('\n')}\n`;
}
