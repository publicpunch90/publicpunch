import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadProfile } from '../engine/lib/profile.mjs';
import { checkScript, firstSentence, previousScripts } from '../engine/lib/check.mjs';
import { buildPostText, hashtagsFor, seriesTitle } from '../engine/lib/post_text.mjs';
import { goalReport } from '../engine/lib/learn.mjs';
import { checkVideo, longestStill } from '../engine/lib/video.mjs';
import { collectScripts, engineBlocks, postingCounters, relatedLongFor, missedShortToday, voiceOrder } from '../scripts/lib/growth.mjs';
import { prepareShortScenes } from '../scripts/lib/short_scenes.mjs';
import { planSfxEvents } from '../scripts/lib/sfx.mjs';
import { selectBgmTrack } from '../scripts/lib/bgm.mjs';
import { validateSceneData } from '../scripts/lib/scene_selector.mjs';
import { buildEpisodeFromQueuedScript, getEligibleCandidates, loadQueueState } from '../scripts/lib/script_queue.mjs';
import { SCENE_HTML_PATH } from '../scripts/lib/animated_renderer.mjs';
import { seriesByVideo, weeklyLines } from '../scripts/engine_weekly.mjs';

const profile = loadProfile(path.resolve('config/channel.json'));
const rules = JSON.parse(fs.readFileSync('engine/rules/youtube.json', 'utf-8'));
const shipped = ['queue', 'ready'].flatMap((d) =>
  fs.readdirSync(`content/${d}`).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(`content/${d}/${f}`, 'utf-8')))
);

const avva = (over = {}) => ({
  id: 'a1', type: 'short', series: 'avva_lekka', title: 'ఒక్క బడికి ఒక్కరే', publish_date: '2027-01-10',
  archetype: 'mini_story', ending: 'stamp', claims: [],
  dialogue: [
    { speaker: 'avva', scene: 'avva_reaction', line: 'కుక్క కరిచిందా? పసుపు రాసెయ్.' },
    { speaker: 'narrator', scene: 'big_number', line: 'పదం '.repeat(20).trim() },
    { speaker: 'avva', scene: 'question_ending', line: 'మీ ఊళ్ళో ఎలా ఉంది?' }
  ],
  ...over
});
const ids = (r, level) => r.items.filter((i) => !i.ok && i.level === level).map((i) => i.id);

test('the first phrase of an Avva Short must land within 3 seconds', () => {
  assert.equal(firstSentence('మా ఆయన, ఒక రహస్యం చెప్పకుండానే పోయాడు.'), 'మా ఆయన,');
  assert.ok(!ids(checkScript(avva(), profile), 'fix').includes('first_sentence'));
  const slow = avva({ dialogue: [{ speaker: 'avva', scene: 'avva_reaction', line: 'మా ఆయన ఒక రహస్యం చెప్పకుండానే దూరంగా ఎక్కడికో పోయాడు.' }, ...avva().dialogue.slice(1)] });
  assert.ok(ids(checkScript(slow, profile), 'fix').includes('first_sentence'));
});

test('story shape and ending must be named and must differ from the Short just before', () => {
  assert.ok(ids(checkScript(avva({ archetype: undefined }), profile), 'fix').includes('archetype'));
  const before = avva({ id: 'a0', publish_date: '2027-01-09' });
  assert.deepEqual(previousScripts(avva(), [before]).map((s) => s.id), ['a0']);
  assert.ok(ids(checkScript(avva(), profile, { others: [before] }), 'fix').includes('variety'));
  const other = { ...before, archetype: 'countdown', ending: 'loop', dialogue: [{ scene: 'x', line: 'a' }, { scene: 'y', line: 'b' }] };
  assert.ok(!ids(checkScript(avva(), profile, { others: [other] }), 'fix').includes('variety'));
});

test('an Avva Short that copies the scene order of a recent one is blocked', () => {
  const twin = avva({ id: 'a0', publish_date: '2027-01-08', archetype: 'countdown', ending: 'loop' });
  assert.ok(ids(checkScript(avva(), profile, { others: [twin] }), 'fix').includes('fresh_structure'));
});

test('every shipped script passes the engine checks that decide automatic posting', () => {
  const posted = JSON.parse(fs.readFileSync('data/queue_state.json', 'utf-8')).posted || {};
  for (const s of shipped) {
    if (s.id === 'avva_02_cyber' || posted[s.id]) continue; // already posted, so later rules do not apply
    assert.deepEqual(engineBlocks(s, profile, shipped), [], s.id);
  }
});

test('a missed morning Short goes out that evening, and only then', () => {
  const now = new Date('2026-12-29T15:00:00Z');
  const tz = 'Asia/Kolkata';
  const posted = (at) => ({ posted: { a: { youtube_short: { posted_at: at } } } });
  assert.equal(missedShortToday('20:00', '07:30', posted('2026-12-28T15:00:00Z'), tz, now), true);
  assert.equal(missedShortToday('20:00', '07:30', posted('2026-12-29T03:55:00Z'), tz, now), false);
  assert.equal(missedShortToday('07:30', '20:00', posted('2026-12-28T15:00:00Z'), tz, now), false, 'the morning run never posts an evening Short');
  assert.equal(missedShortToday('20:00', '20:00', { posted: {} }, tz, now), false);
});

test('voices are made in posting order, a long video two days early', () => {
  const ids = (now) => voiceOrder([{ id: 's0' }, { id: 's1' }, { id: 's2' }, { id: 's3' }], [{ id: 'l0' }, { id: 'l1' }], { now: new Date(now) }).map((s) => s.id);
  assert.deepEqual(ids('2026-12-29T08:20:00Z'), ['s0', 's1', 's2', 'l0', 's3', 'l1']);
  assert.equal(ids('2027-01-02T08:20:00Z')[0], 'l0');
});

test('auto-release reads content/ready only when the profile allows it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-'));
  const queueDir = path.join(root, 'q');
  const readyDir = path.join(root, 'r');
  fs.mkdirSync(queueDir);
  fs.mkdirSync(readyDir);
  fs.writeFileSync(path.join(queueDir, 'a.json'), JSON.stringify({ id: 'a', type: 'short' }));
  fs.writeFileSync(path.join(readyDir, 'b.json'), JSON.stringify({ id: 'b', type: 'short' }));
  fs.writeFileSync(path.join(readyDir, 'a.json'), JSON.stringify({ id: 'a', type: 'short' }));
  const on = collectScripts({ review: { auto_release: true, human_must_release: false } }, { queueDir, readyDir });
  assert.deepEqual(on.scripts.map((s) => s.id), ['a', 'b']);
  const off = collectScripts({ review: { auto_release: true, human_must_release: true } }, { queueDir, readyDir });
  assert.deepEqual(off.scripts.map((s) => s.id), ['a']);
  fs.rmSync(root, { recursive: true });
  assert.equal(typeof profile.review.auto_release, 'boolean');
});

test('episode numbers count per series, and only a posted long video on the same topic is linked', () => {
  const scripts = [{ id: 'x', series: 'avva_lekka' }, { id: 'y', series: 'avva_jagratta' }, { id: 'z', series: 'avva_lekka' }];
  const state = { posted: { x: { youtube_short: {} }, y: { youtube_short: {} } } };
  assert.deepEqual(postingCounters(scripts[2], state, scripts), { episodeNumber: 2, rotationIndex: 2 });
  const longs = [{ id: 'L1', type: 'long', title: 'far', topic: 't', publish_date: '2027-02-20' }, { id: 'L2', type: 'long', title: 'near', topic: 't', publish_date: '2027-01-12' }];
  assert.equal(relatedLongFor({ topic: 't', publish_date: '2027-01-10' }, longs).title, 'near');
  assert.equal(relatedLongFor({ topic: 'helmets', publish_date: '2027-01-10' }, longs), null, 'an unrelated long video is never called the full video');
  assert.equal(relatedLongFor({ topic: 't', publish_date: '2027-01-10' }, longs, {}), null, 'not posted yet');
  assert.equal(relatedLongFor({ related_long: 'L2', publish_date: '2027-01-10' }, longs, { L2: { youtube_long: {} } }).id, 'L2');
  assert.equal(relatedLongFor({ topic: 't', publish_date: '2027-03-30' }, longs), null);
});

test('posts lead with the series hashtag, number the episode and name the long video', () => {
  const s = { ...avva(), series: 'avva_lekka', search_terms: ['Dog Bite Telugu'], episode_number: 3, title: 'పసుపు కాదు, టీకా!' };
  assert.equal(hashtagsFor(s, profile, 3)[0], '#AvvaLekka');
  assert.equal(seriesTitle(s, profile), 'పసుపు కాదు, టీకా! | అవ్వ లెక్క 3');
  assert.equal(seriesTitle({ ...s, title: 'x'.repeat(45) }, profile), 'x'.repeat(45));
  const post = buildPostText(s, profile, { relatedLong: { title: 'పెన్షన్ల అసలు లెక్క' } });
  assert.match(post.youtube.description, /పూర్తి వీడియో: పెన్షన్ల అసలు లెక్క/);
  assert.equal(post.youtube.title, 'పసుపు కాదు, టీకా! | అవ్వ లెక్క 3');
});

test('the 2027 Shorts revenue threshold is part of the goal report', () => {
  const data = { subscribers: 1200, watchHours365: 10, shortsViews90: 5000 };
  const g = goalReport(data, rules, new Date('2027-02-02T00:00:00Z'));
  assert.deepEqual([g.shortsRevenue.need, g.shortsRevenue.active, g.shortsRevenue.reached], [10000000, true, false]);
  assert.equal(goalReport(data, rules, new Date('2027-01-02T00:00:00Z')).shortsRevenue.active, false);
});

test('a Short where nothing moves for over 4 seconds is held, and one over 60 seconds is refused', () => {
  // 4 seconds of near-stillness; the half-second smoothing trims the edge it shares with motion.
  const still = longestStill([...Array(15).fill(2), ...Array(60).fill(0.1), ...Array(15).fill(2)], 15);
  assert.ok(still >= 3.5 && still <= 4, String(still));
  assert.equal(longestStill(Array(90).fill(1.2), 15), 0);
  const base = { width: 1080, height: 1920, seconds: 50, fps: 30, codec: 'h264', pixels: 'yuv420p', audio: true, loudness: -15, peak: -1.5, silences: [], freezes: [], stillest: 1 };
  const fixes = (m) => checkVideo(m).filter((i) => !i.ok && i.level === 'fix').map((i) => i.id);
  assert.deepEqual(fixes(base), []);
  assert.deepEqual(fixes({ ...base, stillest: 6 }), ['video_still']);
  assert.deepEqual(fixes({ ...base, stillest: 3.5 }), [], 'a quiet moment under 4 seconds is only a note');
  assert.deepEqual(fixes({ ...base, seconds: 64 }), ['video_minute']);
});

test('a Short opens on its animated cover, knows who speaks, and hands the cover to a loop ending', () => {
  const ep = buildEpisodeFromQueuedScript({ ...shipped.find((s) => s.id === 'avva_01_highway'), episode_number: 4 });
  assert.match(ep.series_badge, /#4$/);
  assert.equal(ep.chapters.at(-1).scene_data.ending_style, 'loop');
  const specs = ep.chapters.map((ch, i) => ({ index: i, chapter: ch, scene: ch.scene, data: ch.scene_data, durationSec: 6, cues: { sentences: [{ text: 'a', startSec: 0, endSec: 1.4 }] } }));
  prepareShortScenes(specs, ep, { vertical: true });
  assert.equal(specs[0].scene, 'cold_open');
  assert.equal(specs[0].data.next_scene, ep.chapters[0].scene);
  assert.equal(specs[0].data.switch_at, 1.6);
  assert.ok(validateSceneData('cold_open', specs[0].data).ok);
  assert.ok(specs.every((s) => ['avva', 'narrator'].includes(s.data.voiced_by)));
  assert.equal(specs.at(-1).data.cover.big, ep.cover.big);
  const flat = ep.chapters.map((ch, i) => ({ index: i, chapter: ch, scene: ch.scene, data: ch.scene_data, durationSec: 6, cues: {} }));
  prepareShortScenes(flat, ep, { vertical: false });
  assert.notEqual(flat[0].scene, 'cold_open');
});

test('sound effects follow the cuts, and music never repeats on two Shorts in a row', () => {
  const ev = planSfxEvents([{ scene: 'avva_reaction', durationSec: 5 }, { scene: 'big_number', durationSec: 4, money: true }, { scene: 'character_talking', durationSec: 4 }]);
  assert.deepEqual(ev.map((e) => e.sound), ['hit', 'coin', 'whoosh']);
  assert.ok(Math.abs(ev[1].at - 5.12) < 1e-9);
  const tracks = [0, 1, 2, 3, 4].map((i) => selectBgmTrack({ rotation_index: i }).id);
  for (let i = 1; i < tracks.length; i++) assert.notEqual(tracks[i], tracks[i - 1]);
  assert.equal(selectBgmTrack({ rotation_index: 1, mood: 'serious' }).mood, 'serious');
});

test('the weekly report fits in 12 lines and asks for the Studio links', () => {
  const lines = weeklyLines({ stockDays: 3, relatedToSet: ['A', 'B'], topics: [{ id: 't1' }], note: 'x' });
  assert.ok(lines.length <= 12);
  assert.ok(lines.some((l) => l.includes('Related video')));
  assert.ok(lines.some((l) => l.includes('add scripts')));
});

test('cold open and all four endings draw without errors or text overflow', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.goto(`file://${SCENE_HTML_PATH}`);
    await page.evaluate(() => window.ready);
    const ep = buildEpisodeFromQueuedScript(shipped.find((s) => s.id === 'avva_05_unclaimed'));
    const cues = { sentences: [{ text: 'మా ఆయన, ఒక రహస్యం చెప్పకుండానే పోయాడు.', startSec: 0, endSec: 2.4 }, { text: 'ఏ బ్యాంకులో డబ్బు దాచాడో!', startSec: 2.6, endSec: 4.2 }] };
    const first = ep.chapters[0];
    const configs = [
      { scene: 'cold_open', data: { cover: ep.cover, next_scene: first.scene, next_data: first.scene_data, switch_at: 2.5, voiced_by: 'avva' } },
      ...['freeze', 'walk_off', 'stamp', 'loop'].map((style) => ({ scene: 'question_ending', data: { ...ep.chapters.at(-1).scene_data, ending_style: style, cover: ep.cover, voiced_by: 'avva' } }))
    ];
    for (const cfg of configs) {
      const out = await page.evaluate(({ cfg, cues }) => {
        window.configureScene({ ...cfg, width: 1080, height: 1920, duration: 5, cues });
        for (const t of [0, 0.3, 1.2, 2.6, 3.4, 4.9]) window.draw(t);
        return window.getOverflowReport();
      }, { cfg, cues });
      assert.deepEqual(out, [], `${cfg.scene} ${cfg.data.ending_style || ''}`);
    }
  } finally {
    await browser.close();
  }
});

test('a script already posted is never picked again, and dated scripts post in date order', () => {
  const { scripts } = collectScripts({ review: { auto_release: true, human_must_release: false } }, { queueDir: path.resolve('content/queue'), readyDir: path.resolve('content/ready') });
  assert.ok(scripts.length > 2);
  const state = loadQueueState(path.resolve('data/queue_state.json'));
  const picks = getEligibleCandidates(scripts, state, { type: 'short', now: new Date('2026-12-28T20:00:00Z'), requiredPlatforms: ['telegram_reel', 'instagram_reel', 'youtube_short'] });
  assert.ok(!picks.some((s) => ['avva_02_cyber', 'avva_05_unclaimed'].includes(s.id)));
  const dates = picks.map((s) => s.publish_date);
  assert.deepEqual(dates, [...dates].sort());
});

test('a draft long video is not posted and no Short points to it', () => {
  const short = { id: 'a', type: 'short', topic: 't', publish_date: '2027-01-01' };
  assert.equal(relatedLongFor(short, [{ id: 'l', type: 'long', topic: 't', is_draft: true, publish_date: '2027-01-02', title: 'T' }]), null);
  assert.equal(relatedLongFor(short, [{ id: 'l', type: 'long', topic: 't', publish_date: '2027-01-02', title: 'T' }]).id, 'l');
});

test('the weekly report knows the series of a posted video by its YouTube id', () => {
  const of = seriesByVideo([{ id: 'a', series: 'avva_lekka' }], { posted: { a: { youtube_short: { confirmation: 'vid1' } } } });
  assert.equal(of('vid1'), 'avva_lekka');
  assert.equal(of('other'), undefined);
});

test('a quote keeps the name of the person quoted, not the voice that reads it', () => {
  const specs = prepareShortScenes([{ scene: 'quote_card', chapter: { speaker: 'narrator' }, data: { quote: 'q', speaker: 'జీఐ గుర్తింపు' } }], {}, { vertical: false });
  assert.equal(specs[0].data.speaker, 'జీఐ గుర్తింపు');
  assert.equal(specs[0].data.voiced_by, 'narrator');
});
