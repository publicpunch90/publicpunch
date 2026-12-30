import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadProfile } from '../engine/lib/profile.mjs';
import { checkScript } from '../engine/lib/check.mjs';
import { seriesTitle } from '../engine/lib/post_text.mjs';
import { getEligibleCandidates } from '../scripts/lib/script_queue.mjs';
import { assignScenesForEpisode } from '../scripts/lib/scene_selector.mjs';
import { buildAvvaEpisode } from '../scripts/lib/avva_lekka.mjs';

const profile = loadProfile(path.resolve('config/channel.json'));
const canal = JSON.parse(fs.readFileSync('content/ready/18_hnss_canal.json', 'utf-8'));
const failed = (script, others = []) => checkScript(script, profile, { others }).items.filter((i) => !i.ok).map((i) => `${i.level}:${i.id}`);

test('a news punch Short passes its checks, and each punch rule stops a broken one', () => {
  assert.deepEqual(failed(canal).filter((f) => f.startsWith('fix:')), []);
  const fewer = { ...canal, dialogue: canal.dialogue.filter((d) => d.scene !== 'punch_point').concat(canal.dialogue.filter((d) => d.scene === 'punch_point').slice(0, 2)) };
  assert.ok(failed(fewer).includes('fix:punch_points'));
  assert.ok(failed({ ...canal, dialogue: canal.dialogue.filter((d) => d.scene !== 'source_proof') }).includes('fix:punch_proof'));
  assert.ok(failed({ ...canal, publish_date: '2027-01-05' }).includes('fix:news_date'), 'news posts within two days');
  assert.ok(!failed({ ...canal, evergreen: true, news_date: undefined }).includes('fix:news_date'), 'an evergreen punch has no news date');
});

test('a news punch opens within 2 seconds, other Avva Shorts within 3', () => {
  const slow = { ...canal, dialogue: [{ ...canal.dialogue[0], line: 'అదే కాలువ అదే పాత పని, ఖర్చు మాత్రం ఎక్కువ!' }, ...canal.dialogue.slice(1)] };
  assert.ok(failed(slow).includes('fix:first_sentence'));
  assert.ok(!failed({ ...slow, series: 'avva_lekka' }).includes('fix:first_sentence'));
});

test('daily punch Shorts may share a shape, but not the ending of the one before', () => {
  const before = { ...canal, id: 'yesterday', publish_date: '2026-12-29', news_date: '2026-12-28', ending: 'freeze' };
  assert.ok(!failed(canal, [before]).some((f) => f === 'fix:variety' || f === 'fix:fresh_structure'));
  assert.ok(failed(canal, [{ ...before, ending: canal.ending }]).includes('fix:variety'));
});

test('news from the last two days posts first, newest first, and stale news is dropped', () => {
  const now = new Date('2026-12-30T02:00:00Z');
  const short = (id, extra) => ({ id, type: 'short', evergreen: true, ...extra });
  const scripts = [
    short('old_due', { publish_date: '2026-12-20' }),
    short('news_old', { evergreen: false, news_date: '2026-12-28', publish_date: '2026-12-28' }),
    short('news_new', { evergreen: false, news_date: '2026-12-29', publish_date: '2026-12-30' }),
    short('stale', { evergreen: false, news_date: '2026-12-25', publish_date: '2026-12-25' })
  ];
  const ids = getEligibleCandidates(scripts, { posted: {}, skipped: {} }, { type: 'short', now }).map((s) => s.id);
  assert.deepEqual(ids, ['news_new', 'news_old', 'old_due']);
});

test('the punch title reads like a news alert and still fits a phone', () => {
  assert.equal(seriesTitle(canal, profile), '🚨 అదే కాలువ, 85 కోట్లు ఎక్కువ! | అవ్వ పంచ్ ✊');
  assert.equal(seriesTitle({ ...canal, story_day: 3 }, profile), '🚨 రోజు 3 | అదే కాలువ, 85 కోట్లు ఎక్కువ! | అవ్వ పంచ్ ✊');
  assert.ok(seriesTitle({ ...canal, title: 'అ'.repeat(50) }, profile).length <= 60);
});

test('numbered points are kept back to back and numbered in order', () => {
  const episode = buildAvvaEpisode(canal);
  const points = episode.chapters.filter((c) => c.scene === 'punch_point');
  assert.deepEqual(points.map((c) => c.scene_data.number), [1, 2, 3, 4, 5]);
  assert.ok(points.every((c) => c.scene_data.total === 5));
  const scenes = assignScenesForEpisode(episode).map((a) => a.scene);
  assert.equal(scenes.filter((s) => s === 'punch_point').length, 5);
});
