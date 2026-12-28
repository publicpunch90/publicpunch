import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadProfile, profileErrors } from '../engine/lib/profile.mjs';
import { checkScript, sceneOrderOverlap, hardNumbers, wordStems } from '../engine/lib/check.mjs';
import { readScripts, stockReport, releaseScripts } from '../engine/lib/stock.mjs';
import { rankOutliers, runRadar, radarMarkdown } from '../engine/lib/radar.mjs';
import { fetchChannelData, goalReport, compareSeries, getAccessToken, rankRetention, scorePredictions, isoSeconds } from '../engine/lib/learn.mjs';
import { writerBrief } from '../engine/lib/brief.mjs';
import { ALL_SCENES, validateSceneData, rankScenesForChapter } from '../scripts/lib/scene_selector.mjs';

const profile = loadProfile(path.resolve('config/channel.json'));
const rules = JSON.parse(fs.readFileSync('engine/rules/youtube.json', 'utf-8'));
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

test('both shipped channel profiles are valid and a broken one explains itself', () => {
  assert.deepEqual(profileErrors(JSON.parse(fs.readFileSync('config/channel.example.json', 'utf-8'))), []);
  assert.ok(profileErrors({ name: 'x' }).some((e) => e.includes('handle')));
});

test('check blocks a greeting and an overlong Short, and passes a sound script', () => {
  const line = 'పదం '.repeat(12).trim();
  const good = { id: 'good', type: 'short', title: 'ఒక్క బడికి ఒక్కరే?', claims: [], dialogue: ['a', 'b', 'c', 'd', 'source_proof'].map((scene, i) => ({ scene, line: i === 4 ? `${line}?` : line })) };
  assert.deepEqual(checkScript(good, profile).blocking, []);
  const dull = checkScript({ ...good, dialogue: [{ scene: 'a', line: 'నమస్కారం, ఈ వీడియోలో చూద్దాం' }, ...Array(12).fill(good.dialogue[0])] }, profile);
  assert.deepEqual(dull.blocking.map((i) => i.id).sort(), ['cold_open', 'length']);
});

test('every check has an evidence entry, and every entry names a known tier', () => {
  const { rules: evidence, tiers } = JSON.parse(fs.readFileSync('engine/rules/editorial.json', 'utf-8'));
  const beats = Array.from({ length: 60 }, () => ({ scene: 'a', line: 'word '.repeat(20) }));
  const ids = ['short', 'long'].flatMap((type) => checkScript({ id: 'x', type, title: 't', dialogue: beats }, profile).items.map((i) => i.id));
  for (const id of ids) assert.ok(evidence[id], `${id} has no evidence entry`);
  const code = fs.readdirSync('engine/lib').map((f) => fs.readFileSync(`engine/lib/${f}`, 'utf-8')).join('\n');
  const added = [...code.matchAll(/\badd\('(\w+)'/g)].map((m) => m[1]);
  for (const id of added) assert.ok(evidence[id], `${id} has no evidence entry`);
  assert.deepEqual(Object.keys(evidence).filter((id) => !added.includes(id) && !code.includes(`'${id}'`)), []);
  assert.ok(Object.values(evidence).every((r) => tiers[r.tier]));
});

test('numbers and title words are read the way a listener meets them', () => {
  assert.deepEqual(hardNumbers('2026లో 16,724 ప్రమాదాలు, 13,500 ఏళ్ళు, 10,287.08 కోట్లు, 112'), ['16,724', '10,287.08']);
  assert.deepEqual(hardNumbers('1492లో, 2019, నిజామాబాద్'), []);
  assert.ok(wordStems('పెన్షన్లు').has([...wordStems('పెన్షన్')][0]));
  const s = { id: 'p', type: 'short', title: 'పెన్షన్ రహస్యం', dialogue: [{ scene: 'a', line: 'పెన్షన్లు ఆగాయి', on_screen_text: 'ఆగాయి' }, { scene: 'b', line: 'కానీ ఎందుకు?' }] };
  const failed = (script, p = profile) => checkScript(script, p).improvements.map((i) => i.id);
  assert.ok(!failed(s).includes('promise_match'));
  assert.ok(failed({ ...s, title: 'వంతెన కథ' }).includes('promise_match'));
  assert.ok(!failed(s, { ...profile, language: 'xx' }).includes('turns'), 'a language without word patterns skips those checks');
});

test('stiff writing is caught: long sentences, written words, filler and crowded numbers', () => {
  const s = (line) => ({ id: 'v', type: 'short', title: 't', dialogue: [{ scene: 'a', line }] });
  const failed = (line) => checkScript(s(line), profile).items.filter((i) => !i.ok).map((i) => i.id);
  const voice = ['short_sentences', 'spoken_rhythm', 'one_number', 'spoken_words', 'strong_lines'];
  assert.deepEqual(failed('జెండా మారింది. కంప్లైంట్ మారలేదు.').filter((id) => voice.includes(id)), []);
  assert.ok(checkScript(s('పదం '.repeat(13)), profile).blocking.some((i) => i.id === 'short_sentences'));
  assert.ok(failed('ఒక అధ్యయనం చెప్పింది.').includes('spoken_words'));
  assert.ok(!failed('కపలు వచ్చాయి.').includes('spoken_words'), 'a written word inside another word does not count');
  assert.ok(failed('ఇప్పుడు వివరంగా చూద్దాం.').includes('strong_lines'));
  assert.ok(failed('10 మంది, 20 ఊళ్ళు, 30 రోజులు.').includes('one_number'));
  assert.match(writerBrief(profile), /సుమారు → దాదాపు/);
});

test('a long video with no new question near minute 3 is flagged', () => {
  const beats = (hook) => Array.from({ length: 50 }, (_, i) => ({ scene: 'a', line: `${'పదం '.repeat(19)}${hook && i % 5 === 0 ? 'ఎందుకు?' : 'పదం'}` }));
  const has = (hook) => checkScript({ id: 'l', type: 'long', title: 't', dialogue: beats(hook) }, profile).improvements.some((i) => i.id === 're_hook');
  assert.equal(has(false), true);
  assert.equal(has(true), false);
});

test('retention is ranked only against similar lengths, and guesses only count when made before posting', () => {
  assert.equal(isoSeconds('PT1M5S'), 65);
  const now = new Date('2026-12-26T00:00:00Z');
  const v = (video, seconds, pct, views) => ({ video, seconds, averageViewPercentage: pct, engagedViews: views, publishedAt: '2026-12-10T00:00:00Z' });
  const videos = [...[1, 2, 3, 4, 5, 6].map((i) => v(`s${i}`, 50, i * 10, i * 100)), v('long', 700, 35, 9000)];
  const ranked = rankRetention(videos);
  assert.equal(ranked.find((r) => r.video === 's6').rank, 100);
  assert.equal(ranked.find((r) => r.video === 's1').rank, 0);
  assert.equal(ranked.find((r) => r.video === 'long').rank, null);
  const out = scorePredictions([
    { id: 's6', guess: 'above', at: '2026-12-09T00:00:00Z' },
    { id: 's1', guess: 'above', at: '2026-12-09T00:00:00Z' },
    { id: 's5', guess: 'above', at: '2026-12-11T00:00:00Z' }
  ], videos, (id) => id, { now });
  assert.deepEqual([out.right, out.total, out.enough], [1, 2, false]);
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
    if (url.includes('/videos?')) return json({ items: [{ id: 'v1', snippet: { title: 'T' }, contentDetails: { duration: 'PT50S' } }] });
    if (url.includes('dimensions=video')) return report(['video', 'engagedViews'], [['v1', 10]]);
    if (url.includes('engagedViews')) return report(['creatorContentType', 'engagedViews'], [['shorts', 5000], ['videoOnDemand', 9]]);
    return report(['creatorContentType', 'estimatedMinutesWatched'], [['shorts', 999999], ['videoOnDemand', 300000]]);
  };
  const data = await fetchChannelData({ token: 't', fetchFn });
  assert.equal(data.watchHours365, 5000);
  assert.equal(data.shortsViews90, 5000);
  assert.deepEqual([data.videos[0].title, data.videos[0].seconds], ['T', 50]);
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
