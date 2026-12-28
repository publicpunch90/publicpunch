#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { loadProfile } from './lib/profile.mjs';
import { checkScript } from './lib/check.mjs';
import { readScripts, stockReport, releaseScripts } from './lib/stock.mjs';
import { runRadar, radarMarkdown } from './lib/radar.mjs';
import { getAccessToken, fetchChannelData, goalReport, compareSeries, rankRetention, scorePredictions, worthRepackaging } from './lib/learn.mjs';
import { writerBrief } from './lib/brief.mjs';
import { buildPostText, checkPostText } from './lib/post_text.mjs';
import { compareTimes, prepareNow, upcoming } from './lib/schedule.mjs';
import { demandFromRadar, rankTopics } from './lib/topics.mjs';
import { checkSafety, correctionText, linesToHear } from './lib/safety.mjs';
import { missingRights } from './lib/rights.mjs';
import { checkVideo, checkVoice, measureVideo, measureVoice } from './lib/video.mjs';
import { diagnose, launchPlan } from './lib/launch.mjs';

const READY = path.resolve('content/ready');
const QUEUE = path.resolve('content/queue');
const PREDICTIONS = path.resolve('data/predictions.json');
const OUT = path.resolve('output/engine');
const HELP = `Usage: npm run engine -- <command>

Before writing
  topics           Rank ideas in content/topics.json, and choose Short or long
  radar            Find videos that beat their channel size (needs YOUTUBE_API_KEY)
  when             Next posting times, and dates to prepare for
  brief            Write instructions for the next script

Before posting
  check [file]     Editorial check of one script, or everything waiting
  thumbs <id>      Draw three thumbnail ideas and compare them at phone size
  thumbs <id> <n>  Use idea n
  post <id>        Show the title, description, hashtags and captions
  listen <id>      Names, English words and figures to practise before recording
  voice <file>     Check a voice recording: level, noise, length
  video <file>     Check a finished video: sound, size, silence, frozen picture
  predict <id> above|below
                   Guess if a video will beat your usual views
  launch <id>      What to do before and after it posts
  stock            What will post, and what is finished but stuck
  release <n>      Move the next n scripts you have reviewed into the queue

After posting
  learn            Read your own YouTube numbers, compare series and posting times
  correct <id> <time> "<right fact>"
                   Record a mistake and get the text to paste on YouTube
  rules            Every rule, how strong its evidence is, and what we left out`;

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : fallback);
const EDITORIAL = readJson(path.resolve('engine/rules/editorial.json'), null);
const save = (name, text) => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), text);
  console.log(`Saved output/engine/${name}`);
};
const n = (v) => Number(v).toLocaleString('en-IN');

function printItems(items) {
  const failed = items.filter((i) => !i.ok);
  for (const i of failed.filter((x) => x.level === 'fix')) console.log(`  fix:     ${i.message}`);
  for (const i of failed.filter((x) => x.level === 'improve')) console.log(`  improve: ${i.message}${EDITORIAL.rules[i.id] ? ` [${EDITORIAL.rules[i.id].tier}]` : ''}`);
  return failed;
}

async function main() {
  const [command, arg] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help') return console.log(HELP);
  const profile = loadProfile();
  const queue = readScripts(QUEUE);
  const ready = readScripts(READY);
  const state = readJson(path.resolve('data/queue_state.json'), {});
  const all = [...queue, ...ready].map((s) => s.script);
  const calendar = profile.schedule.calendar ? readJson(path.resolve(profile.schedule.calendar), { events: [] }).events : [];
  const need = (id) => {
    const found = [...queue.map((s) => ({ ...s, dir: QUEUE })), ...ready.map((s) => ({ ...s, dir: READY }))].find((s) => s.script.id === id);
    if (!found) throw new Error(`No script has the id "${id || ''}". Run "npm run engine -- stock" to see them.`);
    return found;
  };

  if (command === 'check') {
    const posted = state.posted || {};
    const targets = arg ? [readJson(path.resolve(arg), null)] : all.filter((s) => !posted[s.id]);
    if (targets.includes(null)) throw new Error(`File not found: ${arg}`);
    const results = targets.map((s) => {
      const r = checkScript(s, profile, { others: all });
      return { ...r, items: [...r.items, ...checkPostText(s, profile), ...checkSafety(s, profile).items] };
    });
    const blocked = (r) => r.items.some((i) => !i.ok && i.level === 'fix');
    for (const r of results) {
      console.log(`\n${blocked(r) ? 'FIX' : 'OK '}  ${r.id}  (${r.seconds}s)  ${r.title}`);
      printItems(r.items);
    }
    console.log(`\n${results.length} checked, ${results.filter(blocked).length} need a fix. These are rules of thumb, not a prediction of views.\nThe word in brackets says how strong the evidence is: npm run engine -- rules`);
    if (arg && blocked(results[0])) process.exitCode = 1;
  } else if (command === 'topics') {
    const rows = readJson(path.join(OUT, 'radar.json'), []);
    const topics = readJson(path.resolve('content/topics.json'), { topics: [] }).topics
      .map((t) => ({ ...t, points: { ...t.points, demand: t.points?.demand ?? demandFromRadar(t, rows) } }));
    for (const t of rankTopics(topics)) {
      console.log(`\n${t.verdict.toUpperCase().padEnd(8)} ${t.score ?? '--'}  ${t.format.padEnd(5)} ${t.id}: ${t.about}${t.best_week ? ` (week of ${t.best_week})` : ''}`);
      t.kills.forEach((k) => console.log(`  drop: ${k}`));
      t.holds.forEach((k) => console.log(`  ask a person first: ${k}`));
      if (t.verdict === 'make' && t.points.proof !== 3) console.log('  next: open the document and note the page, then set proof to 3.');
      if (t.missing.length) console.log(`  not scored yet: ${t.missing.join(', ')}`);
    }
    if (!rows.length) console.log('\nRun "radar" first to fill in demand from real searches.');
  } else if (command === 'when') {
    for (const d of upcoming(profile, calendar)) {
      console.log(`${d.weekday} ${d.date}  Short ${d.short}${d.long.length ? `  Long ${d.long.join(', ')}` : ''}${d.events.length ? `  (${d.events.map((e) => e.name).join('; ')})` : ''}`);
    }
    console.log('\nPrepare now:');
    prepareNow(calendar, { timeZone: profile.schedule.time_zone }).forEach((e) => console.log(`  ${e.from}  ${e.name}: ${e.why}${e.confirmed ? '' : ' Check this date first.'}`));
    console.log('\nThe time of day matters less than the topic and thumbnail. Two Short times are being compared fairly, and "learn" reports the result.');
  } else if (command === 'thumbs') {
    const { script, file, dir } = need(arg);
    const { makeThumbnails, thumbnailOptions } = await import('./lib/thumbnail.mjs');
    const pick = Number(process.argv[4]);
    if (process.argv[4]) {
      const chosen = thumbnailOptions(script)[pick - 1];
      if (!chosen) throw new Error(`There is no idea ${process.argv[4]}. Run "thumbs ${arg}" to see them.`);
      fs.writeFileSync(path.join(dir, file), `${JSON.stringify({ ...script, cover: chosen }, null, 2)}\n`);
      console.log(`${arg} will use idea ${pick} (${chosen.concept}).`);
      return;
    }
    const recent = all.filter((s) => s.id !== arg && s.cover?.concept).slice(-6).map((s) => ({ id: s.id, concept: s.cover.concept, palette: s.cover.palette }));
    const { results, sheet } = await makeThumbnails(script, { outDir: path.join(OUT, 'thumbs', arg), recent });
    results.forEach((r, i) => {
      console.log(`\n${i + 1}. ${r.option.concept}`);
      if (!printItems(r.items).length) console.log('  No problems found.');
    });
    console.log(`\nLook at ${path.relative('.', sheet)}, then run: npm run engine -- thumbs ${arg} <number>`);
  } else if (command === 'post') {
    const { script } = need(arg);
    const t = buildPostText(script, profile);
    console.log(`TITLE\n${t.youtube.title}\n\nYOUTUBE DESCRIPTION\n${t.youtube.description}\n\nYOUTUBE TAGS\n${t.youtube.tags.join(', ')}\n\nINSTAGRAM\n${t.instagram}\n\nTELEGRAM\n${t.telegram}\n`);
    printItems(checkPostText(script, profile));
  } else if (command === 'listen') {
    const lines = linesToHear(need(arg).script);
    lines.forEach((l) => console.log(`${l.beat}. ${l.hard.join(', ')}\n   ${l.line}`));
    if (!lines.length) console.log('No difficult words found.');
  } else if (command === 'voice') {
    if (!arg || !fs.existsSync(arg)) throw new Error('Say which recording to check.');
    const script = all.find((s) => s.id === path.parse(arg).name);
    const m = measureVoice(path.resolve(arg));
    console.log(`${Math.round(m.seconds)}s, ${m.loudness} LUFS`);
    if (!printItems(checkVoice(m, script && checkScript(script, profile).seconds)).length) console.log('No problems found.');
  } else if (command === 'correct') {
    const [time, ...rest] = process.argv.slice(4);
    if (!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(time || '') || !rest.length) throw new Error('Example: npm run engine -- correct my_script 0:20 "The correct figure is 20%."');
    const file = path.resolve('data/corrections.json');
    const list = [...readJson(file, []), { id: need(arg).script.id, time, right: rest.join(' '), found: new Date().toISOString() }];
    fs.writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`);
    console.log(`Saved. Add this to the end of the YouTube description, after the chapters:\n\n${correctionText(list.filter((c) => c.id === arg))}\n\nAlso pin a comment, and correct Instagram and Telegram. If the mistake could harm someone, make the video private first.`);
  } else if (command === 'video') {
    if (!arg || !fs.existsSync(arg)) throw new Error('Say which video file to check.');
    const m = measureVideo(path.resolve(arg));
    console.log(`${m.width}x${m.height}, ${m.seconds.toFixed(1)}s, ${m.loudness ?? 'no'} LUFS`);
    const failed = printItems(checkVideo(m));
    if (!failed.length) console.log('No problems found.');
    if (failed.some((i) => i.level === 'fix')) process.exitCode = 1;
  } else if (command === 'launch') {
    for (const [when, steps] of launchPlan(need(arg).script)) {
      console.log(`\n${when}`);
      steps.forEach(([who, what]) => console.log(`  ${who === 'you' ? '[ ] You:   ' : '    Engine:'} ${what}`));
    }
  } else if (command === 'stock') {
    const s = stockReport({ queue, ready, state });
    console.log(`Will post: ${s.shorts} Shorts, ${s.longs} long videos.`);
    if (s.alreadyPosted.length) console.log(`Already posted, still in the queue folder: ${s.alreadyPosted.join(', ')}`);
    if (s.waiting.length) {
      console.log(`Finished but NOT queued (${s.waiting.length}). These will not post:`);
      s.waiting.forEach(({ file, script }) => console.log(`  ${script.publish_date || 'no date'}  ${file}  ${script.title}`));
      console.log('Review them, then run: npm run engine -- release <n>');
    }
    const unlisted = missingRights();
    if (unlisted.length) console.log(`No licence noted in assets/rights.json: ${unlisted.join(', ')}`);
  } else if (command === 'rules') {
    for (const [tier, meaning] of Object.entries(EDITORIAL.tiers)) {
      console.log(`\n${tier.toUpperCase()}: ${meaning}`);
      for (const [id, r] of Object.entries(EDITORIAL.rules)) if (r.tier === tier) console.log(`  ${id}: ${r.why}${r.source ? `\n    ${r.source}` : ''}`);
    }
    console.log('\nLEFT OUT ON PURPOSE');
    EDITORIAL.do_not_use.forEach((t) => console.log(`  ${t}`));
  } else if (command === 'predict') {
    const guess = process.argv[4];
    if (!all.some((s) => s.id === arg)) throw new Error(`No script has the id "${arg || ''}".`);
    if (!['above', 'below'].includes(guess)) throw new Error('Say above or below, for example: npm run engine -- predict my_script above');
    if (state.posted?.[arg]) throw new Error(`${arg} is already posted. A guess only counts before posting.`);
    const list = readJson(PREDICTIONS, []).filter((p) => p.id !== arg);
    fs.writeFileSync(PREDICTIONS, `${JSON.stringify([...list, { id: arg, guess, at: new Date().toISOString() }], null, 2)}\n`);
    console.log(`Saved: ${arg} will be ${guess} your usual views. "learn" checks it a week after posting.`);
  } else if (command === 'release') {
    const count = Number(arg);
    if (!Number.isInteger(count) || count < 1) throw new Error('Say how many to release, for example: npm run engine -- release 3');
    const moved = releaseScripts(ready, count, { readyDir: READY, queueDir: QUEUE });
    console.log(moved.length ? `Moved to the queue: ${moved.join(', ')}\nCommit and push for them to post.` : 'Nothing is waiting.');
  } else if (command === 'radar') {
    const rows = await runRadar(profile, { apiKey: process.env.YOUTUBE_API_KEY });
    save('radar.json', `${JSON.stringify(rows, null, 2)}\n`);
    save('radar.md', radarMarkdown(rows));
  } else if (command === 'learn') {
    const data = await fetchChannelData({ token: await getAccessToken() });
    const goal = goalReport(data, readJson(path.resolve('engine/rules/youtube.json'), null));
    const videos = rankRetention(data.videos);
    const byVideo = new Map();
    const videoOf = new Map();
    for (const [id, platforms] of Object.entries(state.posted || {})) {
      const script = all.find((s) => s.id === id);
      const series = script?.series || script?.format || id.split('_')[0];
      for (const p of Object.values(platforms)) {
        if (!p?.confirmation) continue;
        byVideo.set(p.confirmation, series);
        if (videos.some((v) => v.video === p.confirmation)) videoOf.set(id, p.confirmation);
      }
    }
    for (const v of videos) {
      // Long videos are stored without their YouTube id, so match those by title.
      const script = byVideo.has(v.video) ? null : all.find((x) => x.title === v.title);
      if (script) byVideo.set(v.video, script.series || script.format);
    }
    const series = compareSeries(videos, (id) => byVideo.get(id));
    const guesses = scorePredictions(readJson(PREDICTIONS, []), videos, (id) => videoOf.get(id));
    save('learn.json', `${JSON.stringify({ goal, series, predictions: guesses, videos }, null, 2)}\n`);
    for (const s of goal.steps) {
      console.log(`\n${s.name}: ${s.reached ? 'reached' : 'not yet'}`);
      console.log(`  Subscribers ${n(s.subscribers.have)} of ${n(s.subscribers.need)}`);
      console.log(`  Watch hours ${n(s.watchHours.have)} of ${n(s.watchHours.need)}, or Shorts views ${n(s.shortsViews.have)} of ${n(s.shortsViews.need)}`);
    }
    if (goal.change) console.log(`\nFrom ${goal.change.from}, ads need ${n(goal.change.watch_hours_365d)} hours or ${n(goal.change.shorts_views_90d)} Shorts views.`);
    if (goal.shortsRevenue) console.log(`${goal.shortsRevenue.active ? 'Now' : `From ${goal.shortsRevenue.from}`}, Shorts earn only with ${n(goal.shortsRevenue.need)} Shorts views in 90 days (you have ${n(goal.shortsRevenue.have)}). Long videos are the path to income; use Shorts to bring viewers to them.`);
    console.log('Close to the official count, but YouTube Studio decides.');
    series.forEach((s) => console.log(`${s.series}: ${s.videos} videos, ${s.medianWatchedPercent}% watched, ${s.subsPer1000} subscribers per 1,000 views${s.enough ? '' : ' (too few to judge)'}`));
    const ranked = videos.filter((v) => v.rank !== null).sort((a, b) => b.rank - a.rank);
    if (ranked.length) {
      console.log('\nHeld viewers best for their length. Make a new version of these ideas:');
      ranked.slice(0, 3).forEach((v) => console.log(`  ${v.title || v.video}: better than ${v.rank}% of your ${v.band} videos`));
    }
    const again = worthRepackaging(videos).slice(0, 3);
    if (again.length) {
      console.log('\nGood videos few people saw. Give these a new thumbnail and title:');
      again.forEach((v) => console.log(`  ${v.title || v.video}`));
    }
    const newest = videos.filter((v) => v.publishedAt).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 5);
    if (newest.length) console.log('\nYour newest videos:');
    newest.forEach((v) => console.log(`  ${v.title || v.video}: ${diagnose(v, { short: v.seconds <= 180 }).advice}`));
    const times = compareTimes(videos, profile.schedule);
    if (times.verdict === 'wait') console.log(`\nPosting times: ${times.pairs} of 14 matched pairs so far. Too early to compare.`);
    if (times.verdict === 'no_difference') console.log(`\nPosting times: no clear difference after ${times.pairs} pairs.${times.final ? ' Stop testing and use the time that suits you.' : ''}`);
    if (times.verdict === 'winner') console.log(`\nPosting times: ${times.winner} did better over ${times.pairs} pairs. Set it as the only entry in short_times.`);
    if (guesses.total) console.log(`\nYour guesses: ${guesses.right} of ${guesses.total} right.${guesses.enough ? ' Half right is no better than a coin.' : ' Too few to judge yet.'}`);
  } else if (command === 'brief') {
    save('brief.md', writerBrief(profile, { radar: readJson(path.join(OUT, 'radar.json'), []), series: readJson(path.join(OUT, 'learn.json'), {}).series || [] }));
  } else {
    throw new Error(`Unknown command "${command}".\n\n${HELP}`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
