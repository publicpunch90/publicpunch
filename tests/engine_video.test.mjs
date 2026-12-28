import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadProfile } from '../engine/lib/profile.mjs';
import { buildSrt, uploadCaptions, letters } from '../engine/lib/captions.mjs';
import { checkSafety, correctionText, linesToHear } from '../engine/lib/safety.mjs';
import { missingRights } from '../engine/lib/rights.mjs';
import { buildPostText, checkPostText, withChapters } from '../engine/lib/post_text.mjs';
import { checkThumbnail, makeThumbnails, thumbnailOptions } from '../engine/lib/thumbnail.mjs';
import { compareTimes, prepareNow, shortSlot, upcoming } from '../engine/lib/schedule.mjs';
import { chooseFormat, demandFromRadar, rankTopics, scoreTopic } from '../engine/lib/topics.mjs';
import { checkVideo, checkVoice } from '../engine/lib/video.mjs';
import { diagnose } from '../engine/lib/launch.mjs';
import { worthRepackaging } from '../engine/lib/learn.mjs';
import { runPublish } from '../scripts/publish.mjs';

const profile = loadProfile();
const failed = (items) => items.filter((i) => !i.ok).map((i) => i.id);
const script = {
  id: 'gold', type: 'short', title: 'తాకట్టు బంగారం ఎవరిది?', topic: 'gold_loan', thumbnail_text: '₹4,000 ఎక్కడ?',
  search_terms: ['Gold Loan Telugu'], hashtags: ['#viral', '#GoldLoan'], title_en: 'Who owns pledged gold?', summary_en: 'What a bank must pay back.',
  claims: [{ source_url: 'https://rbi.org.in/a', source_label: 'RBI', source_quote: 'exact words here' }, { source_url: 'https://rbi.org.in/a', source_label: 'RBI' }],
  dialogue: [{ speaker: 'narrator', line: 'వేలం తర్వాత 4,000 రూపాయలు మిగిలాయి.' }, { speaker: 'avva', line: 'మీకు తెలుసా?' }]
};

test('topics: a missing score is not a zero, rumours are dropped, and an unopened document blocks writing', () => {
  const all = { stake: 3, proof: 2, visual: 3, demand: null, promise: 3, gap: 2, shelf_life: 2 };
  const key = Object.fromEntries(Object.entries(all).filter(([k]) => k !== 'shelf_life'));
  const t = scoreTopic({ id: 'a', points: key });
  assert.equal(t.verdict, 'make');
  assert.equal(t.ready_to_write, false);
  assert.ok(t.missing.includes('demand'));
  assert.equal(rankTopics([{ id: 'r', points: { ...key, proof: 0 } }, { id: 'a', points: key }]).at(-1).verdict, 'drop');
  assert.throws(() => scoreTopic({ id: 'b', points: { stake: 9 } }), /stake/);
  assert.equal(chooseFormat({ ideas: 1, misleads_when_short: true }), 'long');
  assert.equal(demandFromRadar({ search_terms: ['Gold Loan Telugu'] }, []), null);
});

test('posting times: each pair of days uses both times, the workflow has both, and luck is not a winner', () => {
  const s = profile.schedule;
  const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)).map((d) => shortSlot(d, s));
  for (const pair of new Set(days.map((d) => d.pair))) {
    const both = days.filter((d) => d.pair === pair);
    if (both.length === 2) assert.notEqual(both[0].time, both[1].time);
  }
  const yml = fs.readFileSync('.github/workflows/publish.yml', 'utf-8');
  const cron = (time) => { const m = time.split(':').reduce((h, x) => h * 60 + Number(x), 0) - 330; const u = (m + 1440) % 1440; return `'${u % 60} ${Math.floor(u / 60)} * * `; };
  for (const time of [...s.short_times, ...s.long_slots.map((x) => x.time)]) assert.ok(yml.includes(cron(time)), `publish.yml does not run at ${time}`);

  const videos = (better) => Array.from({ length: 40 }, (_, i) => {
    const date = new Date(Date.UTC(2027, 0, 2 + i)).toISOString().slice(0, 10);
    const slot = shortSlot(date, s);
    return { seconds: 50, publishedAt: new Date(`${date}T${slot.time}:00+05:30`).toISOString(), engagedViews: 1000 * (slot.arm === 1 ? better : 1) + (i * 37) % 90 };
  });
  const now = new Date('2027-06-01');
  assert.equal(compareTimes(videos(2), s, { now }).winner, s.short_times[1]);
  assert.equal(compareTimes(videos(1), s, { now }).winner, null);
  assert.equal(compareTimes(videos(2).slice(0, 10), s, { now }).verdict, 'wait');
});

test('the calendar has usable dates and shows up in the plan', () => {
  const raw = JSON.parse(fs.readFileSync(profile.schedule.calendar, 'utf-8'));
  const events = raw.events || raw;
  assert.ok(events.every((e) => /^2027-\d\d-\d\d$/.test(e.from) && (!e.to || e.to >= e.from)));
  assert.equal(upcoming(profile, events, { now: new Date('2027-01-01'), days: 3 }).length, 3);
  assert.ok(prepareNow(events, { now: new Date('2026-12-26') }).length);
});

test('post text names each source once, drops empty hashtags, credits music in both languages, and adds chapters', () => {
  const p = buildPostText(script, profile, { credits: ['Music: Kevin MacLeod'] });
  assert.ok(!/https?:/.test(p.youtube.description + p.instagram + p.telegram), 'this channel posts no source links');
  const dated = buildPostText({ ...script, facts_as_of: '2026-12-26' }, profile);
  assert.ok(!/ఆధారాలు|లెక్క తేదీ/.test(dated.youtube.description + dated.instagram + dated.telegram));
  const sourced = buildPostText(script, { ...profile, post_sources: true });
  assert.equal(sourced.youtube.description.split('https://rbi.org.in/a').length, 2);
  assert.ok(p.youtube.description.startsWith('Gold Loan Telugu'));
  assert.ok(!/#viral|#shorts/i.test(JSON.stringify(p)));
  assert.equal(p.youtube.localizations, undefined, 'viewers with an English YouTube app must still see the Telugu title');
  const translated = buildPostText(script, { ...profile, translate_titles: true }, { credits: ['Music: Kevin MacLeod'] });
  assert.ok(translated.youtube.localizations.en.description.includes('Kevin MacLeod'));
  assert.ok((p.instagram.match(/#/g) || []).length <= 5);
  const long = buildPostText({ ...script, type: 'long' }, profile).youtube.description;
  assert.ok(withChapters(long, [{ timestamp: '0:00', title: 'a' }, { timestamp: '0:20', title: 'b' }, { timestamp: '0:40', title: 'c' }]).includes('0:20 b'));
  assert.ok(!withChapters(long, [{ timestamp: '0:00', title: 'a' }]).includes('{{'));
  // A scene of 7 seconds must not cost the whole video its timeline.
  const many = Array.from({ length: 27 }, (_, i) => ({ timestamp: `${Math.floor((i * 16 - (i % 2 ? 9 : 0)) / 60)}:${String((i * 16 - (i % 2 ? 9 : 0)) % 60).padStart(2, '0')}`, title: `part${i}` }));
  const timeline = withChapters(long, many).split('\n').filter((l) => /^\d+:\d\d /.test(l));
  assert.ok(timeline.length >= 8 && timeline.length <= 13 && timeline[0].startsWith('0:00 '));
  assert.ok(failed(checkPostText({ ...script, title: 'x'.repeat(101) }, profile)).includes('title_rules'));
});

test('thumbnails: figures and quotes must come from the script, and small or badly placed words are caught', () => {
  const report = { W: 1280, H: 720, texts: [{ size: 200, x0: 80, x1: 700, y0: 200, y1: 420 }] };
  const check = (o, r = report) => failed(checkThumbnail(o, r, script));
  assert.ok(!check({ concept: 'number', big: '₹4,000 ఎక్కడ' }).includes('thumb_truth'));
  assert.ok(check({ concept: 'number', big: '₹9,000 ఎక్కడ' }).includes('thumb_truth'));
  assert.ok(check({ concept: 'document', big: 'చదవండి', quote: 'invented words' }).includes('thumb_quote'));
  const bad = check({ concept: 'number', big: 'ఎక్కడ' }, { ...report, texts: [{ size: 40, x0: 1000, x1: 1270, y0: 650, y1: 700 }] });
  assert.ok(['thumb_size', 'thumb_badge', 'thumb_edge'].every((id) => bad.includes(id)));
  assert.ok(!thumbnailOptions({ ...script, setting: 'office' }).some((o) => o.concept === 'object'), 'no random object');
});

test('thumbnails are drawn at full size for both shapes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thumbs-'));
  for (const type of ['long', 'short']) {
    const { results } = await makeThumbnails({ ...script, type, cover_options: [{ concept: 'number', big: '₹4,000 ఎక్కడ' }] }, { outDir: path.join(dir, type) });
    const png = fs.readFileSync(results[0].file);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], type === 'long' ? [1280, 720] : [1080, 1920]);
    assert.ok(!failed(results[0].items).includes('thumb_size'));
  }
});

test('subtitles follow the speech across scenes and stay within two readable lines', () => {
  const text = 'ఈ ఊరిలో నీళ్ళ కోసం ప్రతి ఇంటి నుంచి ఒకరు రోజూ రెండు కిలోమీటర్లు నడిచి వెళ్ళాల్సి వచ్చేది కానీ ఎవరూ పట్టించుకోలేదు అని పెద్దలు చెప్తారు';
  const srt = buildSrt([{ durationSec: 10, sentences: [{ text, startSec: 0, endSec: 9 }] }, { durationSec: 5, sentences: [{ text: 'చివరి మాట', startSec: 1, endSec: 2 }] }]);
  assert.match(srt, /00:00:11,000 --> 00:00:12,000\nచివరి మాట/);
  const blocks = srt.trim().split('\n\n').map((b) => b.split('\n').slice(2));
  assert.ok(blocks.every((b) => b.length <= 2 && b.every((l) => letters(l) <= 42)));
  assert.equal(blocks.flat().join(' '), `${text} చివరి మాట`);
});

test('a refused subtitle upload is reported and does not throw', async () => {
  const res = await uploadCaptions({ token: 't', videoId: 'v', srt: 'x', language: 'te', fetchFn: async () => ({ ok: false, status: 403 }) });
  assert.equal(res.ok, false);
  assert.match(res.reason, /yt:auth/);
});

test('safety flags expert claims and accusations, and leaves a sourced fact alone', () => {
  const s = (line, more = {}) => checkSafety({ id: 'x', type: 'short', title: 'కథ', dialogue: [{ line }], ...more }, profile);
  assert.deepEqual(failed(s('బ్యాంకు మిగిలిన డబ్బు తిరిగి ఇవ్వాలి').items), []);
  assert.ok(failed(s('నేను డాక్టర్ని, నమ్మండి').items).includes('safe_persona'));
  assert.ok(failed(s('ఆ మంత్రి లంచం తీసుకున్నాడు').items).includes('safe_accusation'));
  assert.ok(failed(s('మీ ఓటు తొలగించారు').items).includes('safe_election'));
  assert.ok(!failed(s('మీ ఓటు తొలగించారు', { claims: [{ source_url: 'https://eci.gov.in/x' }] }).items).includes('safe_election'));
});

test('words to practise, corrections and licences', () => {
  assert.deepEqual(linesToHear({ dialogue: [{ line: 'మామూలు మాట' }, { line: 'RBI ప్రకారం 7.5% వడ్డీ' }] }).map((l) => l.hard), [['RBI', '7.5%']]);
  assert.equal(correctionText([{ time: '0:20', right: 'It is 20%.' }]), 'Corrections:\n0:20 It is 20%.');
  assert.deepEqual(missingRights().filter((f) => !f.startsWith('assets/voice/')), []);
});

test('finished files: a good video passes, a quiet or cropped one does not, and clipped voice is refused', () => {
  const good = { width: 1080, height: 1920, seconds: 50, fps: 30, codec: 'h264', pixels: 'yuvj420p', audio: true, sampleRate: 48000, loudness: -15, peak: -1.5, silences: [], freezes: [] };
  assert.ok(!failed(checkVideo(good)).includes('video_format'));
  assert.ok(failed(checkVideo({ ...good, loudness: -24 })).length > failed(checkVideo(good)).length);
  assert.ok(failed(checkVoice({ seconds: 50, loudness: -20, peak: 0, quiet: -30 }, 50)).includes('voice_clip'));
  assert.ok(failed(checkVoice({ seconds: 50, loudness: -20, peak: -3, quiet: -30 }, 50)).includes('voice_noise'));
});

test('after posting: new videos are left alone, and good videos few people saw are named', () => {
  const now = new Date('2027-03-01');
  assert.equal(diagnose({ publishedAt: '2027-02-27', rank: 5 }, { short: true, now }).step, 'wait');
  const old = Array.from({ length: 7 }, (_, i) => ({ video: `v${i}`, publishedAt: '2027-01-01', seconds: 50, rank: i === 0 ? 90 : 40, engagedViews: i === 0 ? 100 : 1000 }));
  assert.deepEqual(worthRepackaging(old, { now }).map((v) => v.video), ['v0']);
});

test('a posted Short carries the prepared text, and refused subtitles do not undo the post', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-'));
  const paths = Object.fromEntries(['cover.png', 'cover.jpg', 'captions.srt', 'latest.json', 'reel.mp4', 'state.json', 'pending.json'].map((f) => [f, path.join(dir, f)]));
  const post = buildPostText(script, profile);
  fs.writeFileSync(paths['reel.mp4'], Buffer.alloc(4096, 7));
  fs.writeFileSync(paths['cover.png'], 'png');
  fs.writeFileSync(paths['cover.jpg'], 'jpg');
  fs.writeFileSync(paths['captions.srt'], '1');
  fs.writeFileSync(paths['latest.json'], JSON.stringify({ content_id: 'gold', title_te: script.title, key_lines: ['a'], sources: [], post_text: post }));
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, body: opts.body });
    if (url.includes('/captions')) return { ok: false, status: 403 };
    const reply = { access_token: 't', id: 'x', status_code: 'FINISHED', ok: true, result: { message_id: 1 }, upload_url: 'https://up.example/a{?name}', assets: [], browser_download_url: 'https://cdn.example/r.mp4', data: { url: 'https://img.example/c.jpg' } };
    return { ok: true, status: 200, headers: new Map([['location', 'https://up.example/yt']]), json: async () => reply, text: async () => '' };
  };
  const env = { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: 'c', IG_USER_ID: 'i', IG_ACCESS_TOKEN: 't', IMGBB_API_KEY: 'k', GITHUB_TOKEN: 'g', GITHUB_REPOSITORY: 'o/r', YOUTUBE_CLIENT_ID: 'a', YOUTUBE_CLIENT_SECRET: 'b', YOUTUBE_REFRESH_TOKEN: 'c' };
  const res = await runPublish({
    paths: { coverPath: paths['cover.png'], captionsPath: paths['captions.srt'], latestPath: paths['latest.json'], reelPath: paths['reel.mp4'], statePath: paths['state.json'], pendingStatePath: paths['pending.json'] },
    env, fetchFn, sleepFn: async () => {}, alertFn: async () => {}, recordAuditFn: () => {}, skipTokenCheck: true
  });
  assert.deepEqual([...res.postedPlatforms].sort(), ['instagram_reel', 'telegram_reel', 'youtube_short']);
  const sent = JSON.parse(calls.find((c) => c.url.includes('upload/youtube/v3/videos')).body);
  assert.equal(sent.snippet.title, script.title);
  assert.equal(sent.localizations, undefined);
  assert.ok(calls.some((c) => c.url.includes('/captions')));
  assert.equal(calls.find((c) => c.url.includes('imgbb')).body.get('image'), Buffer.from('jpg').toString('base64'));
  assert.equal(calls.find((c) => c.url.includes('sendVideo')).body.get('caption'), post.telegram);
});
