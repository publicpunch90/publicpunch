import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadProfile, profileErrors } from '../engine/lib/profile.mjs';
import { checkScript, sceneOrderOverlap } from '../engine/lib/check.mjs';
import { readScripts, stockReport, releaseScripts } from '../engine/lib/stock.mjs';
import { rankOutliers, runRadar, radarMarkdown } from '../engine/lib/radar.mjs';
import { fetchChannelData, goalReport, compareSeries, getAccessToken } from '../engine/lib/learn.mjs';
import { writerBrief } from '../engine/lib/brief.mjs';
import { ALL_SCENES, validateSceneData, rankScenesForChapter } from '../scripts/lib/scene_selector.mjs';

const profile = loadProfile(path.resolve('config/channel.json'));
const rules = JSON.parse(fs.readFileSync('engine/rules/youtube.json', 'utf-8'));
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

test('both shipped channel profiles are valid and a broken one explains itself', () => {
  assert.deepEqual(profileErrors(JSON.parse(fs.readFileSync('config/channel.example.json', 'utf-8'))), []);
  assert.ok(profileErrors({ name: 'x' }).some((e) => e.includes('handle')));
});

test('check blocks an encyclopedia title and an overlong Short, and passes a sound script', () => {
  const line = 'పదం '.repeat(12).trim();
  const good = { id: 'good', type: 'short', title: 'ఒక్క బడికి ఒక్కరే?', claims: [], dialogue: ['a', 'b', 'c', 'd', 'source_proof'].map((scene, i) => ({ scene, line: i === 4 ? `${line}?` : line })) };
  assert.deepEqual(checkScript(good, profile).blocking, []);
  const dull = checkScript({ ...good, title: 'ఇది ఒక చారిత్రక ప్రాంతం.', dialogue: Array(12).fill(good.dialogue[0]) }, profile);
  assert.deepEqual(dull.blocking.map((i) => i.id).sort(), ['length', 'title_tension']);
});

test('check notices scripts that share one scene order', () => {
  const s = (id, scenes) => ({ id, type: 'short', title: 'x?', dialogue: scenes.map((scene) => ({ scene, line: 'a' })) });
  assert.equal(sceneOrderOverlap(s('a', ['x', 'y']), s('b', ['x', 'y'])), 1);
  assert.equal(sceneOrderOverlap(s('a', ['x', 'y']), s('b', ['p', 'q'])), 0);
  const r = checkScript(s('a', ['x', 'y']), profile, { others: [s('a', ['x', 'y']), s('b', ['x', 'y'])] });
  assert.match(r.improvements.find((i) => i.id === 'fresh_structure').message, /"b"/);
});

test('stock ignores posted scripts, release moves the earliest and never overwrites', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-'));
  const readyDir = path.join(root, 'ready');
  const queueDir = path.join(root, 'queue');
  fs.mkdirSync(readyDir);
  const put = (dir, f, d) => fs.writeFileSync(path.join(dir, f), JSON.stringify({ id: f, type: 'short', publish_date: d }));
  put(readyDir, 'late.json', '2027-02-01');
  put(readyDir, 'soon.json', '2027-01-01');
  assert.deepEqual(releaseScripts(readScripts(readyDir), 1, { readyDir, queueDir }), ['soon.json']);
  const report = stockReport({ queue: readScripts(queueDir), ready: readScripts(readyDir), state: { posted: { 'soon.json': {} } } });
  assert.equal(report.shorts, 0);
  assert.equal(report.waiting.length, 1);
  put(queueDir, 'late.json', '2027-02-01');
  assert.throws(() => releaseScripts(readScripts(readyDir), 1, { readyDir, queueDir }), /already in the queue/);
  assert.ok(fs.existsSync(path.join(readyDir, 'late.json')));
  fs.rmSync(root, { recursive: true });
});

test('radar ranks by views against channel size and skips hidden subscriber counts', async () => {
  const now = new Date('2026-12-26T00:00:00Z');
  const seen = [];
  const fetchFn = async (url) => {
    seen.push(String(url));
    if (url.includes('/search?')) return json({ items: ['big', 'small', 'hidden'].map((videoId) => ({ id: { videoId } })) });
    if (url.includes('/videos?')) return json({ items: ['big', 'small', 'hidden'].map((id) => ({ id, snippet: { title: `${id} | t`, channelTitle: id, channelId: id, publishedAt: '2026-12-16T00:00:00Z' }, statistics: { viewCount: '100000' } })) });
    return json({ items: [{ id: 'big', statistics: { subscriberCount: '1000000' } }, { id: 'small', statistics: { subscriberCount: '2000' } }, { id: 'hidden', statistics: { hiddenSubscriberCount: true } }] });
  };
  const rows = await runRadar({ ...profile, radar: { queries: ['q'], days: 30, min_views: 1 } }, { apiKey: 'k', fetchFn, now });
  assert.deepEqual(rows.map((r) => r.id), ['small', 'big']);
  assert.equal(rows[0].outlier, 50);
  assert.equal(rows[0].viewsPerDay, 10000);
  assert.equal(seen.filter((u) => u.includes('/search?')).length, 1);
  assert.ok(!radarMarkdown(rows, { now }).includes('small | t'));
  assert.equal(rankOutliers([{ views: 500, subscribers: 0, publishedAt: now }], { now })[0].outlier, 0.5);
  await assert.rejects(runRadar(profile, {}), /YOUTUBE_API_KEY/);
});

test('learn reads channel totals, and the income threshold changes on 1 February 2027', async () => {
  const report = (names, rows) => json({ columnHeaders: names.map((name) => ({ name })), rows });
  const fetchFn = async (url) => {
    if (url.includes('/channels?')) return json({ items: [{ statistics: { subscriberCount: '1200' } }] });
    if (url.includes('dimensions=video')) return report(['video', 'engagedViews'], [['v1', 10]]);
    if (url.includes('engagedViews')) return report(['creatorContentType', 'engagedViews'], [['shorts', 5000], ['videoOnDemand', 9]]);
    return report(['creatorContentType', 'estimatedMinutesWatched'], [['shorts', 999999], ['videoOnDemand', 300000]]);
  };
  const data = await fetchChannelData({ token: 't', fetchFn });
  assert.equal(data.watchHours365, 5000);
  assert.equal(data.shortsViews90, 5000);
  const before = goalReport(data, rules, new Date('2027-01-31T12:00:00Z'));
  const after = goalReport(data, rules, new Date('2027-02-01T12:00:00Z'));
  assert.equal(before.steps[1].reached, true);
  assert.equal(before.change.from, '2027-02-01');
  assert.equal(after.steps[1].reached, false);
  assert.equal(after.steps[1].watchHours.need, 8000);
  await assert.rejects(fetchChannelData({ token: 't', fetchFn: async () => json({}, 403) }), /yt:auth/);
  await assert.rejects(getAccessToken({ env: {} }), /YOUTUBE_REFRESH_TOKEN/);
});

test('series with fewer than 5 videos are never called a winner', () => {
  const v = (video, subs) => ({ video, engagedViews: 1000, averageViewPercentage: 60, subscribersGained: subs });
  const videos = [v('x1', 50), ...[1, 2, 3, 4, 5].map((i) => v(`y${i}`, 2))];
  const out = compareSeries(videos, (id) => id[0]);
  assert.deepEqual(out.map((s) => [s.series, s.enough, s.subsPer1000]), [['y', true, 2], ['x', false, 50]]);
  const brief = writerBrief(profile, { series: out });
  assert.ok(brief.includes('- y:') && !brief.includes('- x:'));
});

test('source_proof needs a publisher and exact quote, and is never picked automatically', () => {
  assert.ok(ALL_SCENES.includes('source_proof'));
  assert.equal(validateSceneData('source_proof', { publisher: 'P' }).ok, false);
  assert.equal(validateSceneData('source_proof', { publisher: 'P', quote: 'Q' }).ok, true);
  assert.ok(!rankScenesForChapter({ title: 'document', narration: 'పత్రం' }).includes('source_proof'));
});
