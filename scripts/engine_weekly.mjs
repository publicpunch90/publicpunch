#!/usr/bin/env node
/**
 * Weekly growth report, run by .github/workflows/engine_weekly.yml every Sunday.
 * Reads the channel's own YouTube numbers when the sign-in allows it, refreshes the writer brief,
 * and sends ONE short Telegram message: what worked, what to make more of, what needs a minute of you.
 * Read-only on YouTube. Never posts anything.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProfile } from '../engine/lib/profile.mjs';
import { getAccessToken, fetchChannelData, goalReport, compareSeries, rankRetention } from '../engine/lib/learn.mjs';
import { runRadar } from '../engine/lib/radar.mjs';
import { writerBrief } from '../engine/lib/brief.mjs';
import { rankTopics } from '../engine/lib/topics.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { collectScripts } from './lib/growth.mjs';
import { getEligibleCandidates, loadQueueState } from './lib/script_queue.mjs';

const OUT = path.resolve('output/engine');
const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : fallback);
const n = (v) => Number(v || 0).toLocaleString('en-IN');

/** The Telegram message, at most 12 lines. Exported for tests. */
export function weeklyLines({ goal = null, series = [], videos = [], stockDays = 0, relatedToSet = [], topics = [], note = '' }) {
  const lines = ['📈 Public Punch weekly report'];
  if (goal) {
    const ads = goal.steps.find((s) => s.name === 'Ad revenue');
    if (ads) lines.push(`Subscribers ${n(ads.subscribers.have)} of ${n(ads.subscribers.need)} · watch hours ${n(ads.watchHours.have)} · Shorts views (90 days) ${n(ads.shortsViews.have)}`);
  }
  const shorts = videos.filter((v) => v.seconds > 0 && v.seconds <= 180 && v.averageViewPercentage !== undefined);
  if (shorts.length) {
    const sorted = [...shorts].sort((a, b) => Number(b.averageViewPercentage) - Number(a.averageViewPercentage));
    lines.push(`Best Short: ${sorted[0].title || sorted[0].video} (${Math.round(sorted[0].averageViewPercentage)}% watched)`);
    if (sorted.length > 1) lines.push(`Weakest Short: ${sorted.at(-1).title || sorted.at(-1).video} (${Math.round(sorted.at(-1).averageViewPercentage)}% watched): its opening needs work`);
  }
  const judged = series.filter((s) => s.enough).sort((a, b) => b.subsPer1000 - a.subsPer1000);
  if (judged.length) lines.push(`Make more: ${judged[0].series} (${judged[0].subsPer1000} subscribers per 1,000 views)`);
  if (topics.length) lines.push(`Next topics: ${topics.slice(0, 3).map((t) => t.id).join(', ')}`);
  lines.push(`Stock: about ${stockDays} day(s) of Shorts left${stockDays < 7 ? ' ⚠️ add scripts' : ''}`);
  if (relatedToSet.length) lines.push(`In YouTube Studio, set "Related video" on: ${relatedToSet.slice(0, 4).join(' · ')}`);
  if (note) lines.push(note);
  return lines.slice(0, 12);
}

/** Series of a posted video, by its YouTube id: posted titles carry an episode number, so titles do not match. */
export function seriesByVideo(scripts, state) {
  const seriesOf = new Map(scripts.map((s) => [s.id, s.series || s.format]));
  const byVideo = new Map(Object.entries(state.posted || {}).map(([id, p]) => [p.youtube_short?.confirmation, seriesOf.get(id)]));
  return (video) => byVideo.get(video);
}

async function main() {
  const profile = loadProfile();
  const { scripts } = collectScripts(profile, { queueDir: path.resolve('content/queue'), readyDir: path.resolve('content/ready') });
  const state = loadQueueState(path.resolve('data/queue_state.json'));
  const stockDays = getEligibleCandidates(scripts, state, { type: 'short' }).length;
  fs.mkdirSync(OUT, { recursive: true });

  let goal = null;
  let series = [];
  let videos = [];
  let note = '';
  try {
    const data = await fetchChannelData({ token: await getAccessToken() });
    goal = goalReport(data, readJson(path.resolve('engine/rules/youtube.json'), null));
    videos = rankRetention(data.videos);
    series = compareSeries(videos, seriesByVideo(scripts, state));
    fs.writeFileSync(path.join(OUT, 'learn.json'), `${JSON.stringify({ goal, series, videos }, null, 2)}\n`);
  } catch (err) {
    note = `YouTube numbers not read: ${err.message.slice(0, 120)}`;
  }

  let radar = readJson(path.join(OUT, 'radar.json'), []);
  if (process.env.YOUTUBE_API_KEY) {
    try {
      radar = await runRadar(profile, { apiKey: process.env.YOUTUBE_API_KEY });
      fs.writeFileSync(path.join(OUT, 'radar.json'), `${JSON.stringify(radar, null, 2)}\n`);
    } catch (err) {
      console.log(`Radar skipped: ${err.message}`);
    }
  }
  fs.writeFileSync(path.join(OUT, 'brief.md'), writerBrief(profile, { radar, series }));

  const topics = rankTopics(readJson(path.resolve('content/topics.json'), { topics: [] }).topics).filter((t) => t.verdict === 'make');
  const weekAgo = Date.now() - 7 * 86400000;
  const relatedToSet = Object.entries(state.posted || {})
    .filter(([, p]) => p.youtube_short && Date.parse(p.youtube_short.posted_at) >= weekAgo)
    .map(([id, p]) => p.youtube_short.title || id);

  const message = weeklyLines({ goal, series, videos, stockDays, relatedToSet, topics, note }).join('\n');
  console.log(message);
  await sendOpsAlert(message);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  main().catch(async (err) => {
    console.error(err.message);
    await sendOpsAlert(`❌ Weekly report failed: ${err.message}`);
    process.exitCode = 1;
  });
}
