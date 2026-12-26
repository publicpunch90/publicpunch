#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { loadProfile } from './lib/profile.mjs';
import { checkScript } from './lib/check.mjs';
import { readScripts, stockReport, releaseScripts } from './lib/stock.mjs';
import { runRadar, radarMarkdown } from './lib/radar.mjs';
import { getAccessToken, fetchChannelData, goalReport, compareSeries, rankRetention, scorePredictions } from './lib/learn.mjs';
import { writerBrief } from './lib/brief.mjs';

const READY = path.resolve('content/ready');
const QUEUE = path.resolve('content/queue');
const PREDICTIONS = path.resolve('data/predictions.json');
const OUT = path.resolve('output/engine');
const HELP = `Usage: npm run engine -- <command>

  check [file]     Editorial check of one script, or everything waiting
  stock            What will post, and what is finished but stuck
  rules            Every rule, how strong its evidence is, and what we left out
  predict <id> above|below
                   Before posting, guess if a video will beat your usual views
  release <n>      Move the next n scripts you have reviewed into the queue
  radar            Find videos that beat their channel size (needs YOUTUBE_API_KEY)
  learn            Read your own YouTube numbers and compare series
  brief            Write instructions for the next script`;

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : fallback);
const EDITORIAL = readJson(path.resolve('engine/rules/editorial.json'), null);
const save = (name, text) => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), text);
  console.log(`Saved output/engine/${name}`);
};
const n = (v) => Number(v).toLocaleString('en-IN');

function printCheck(r) {
  console.log(`\n${r.blocking.length ? 'FIX' : 'OK '}  ${r.id}  (${r.seconds}s)  ${r.title}`);
  for (const i of r.blocking) console.log(`  fix:     ${i.message}`);
  for (const i of r.improvements) console.log(`  improve: ${i.message} [${EDITORIAL.rules[i.id].tier}]`);
}

async function main() {
  const [command, arg] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help') return console.log(HELP);
  const profile = loadProfile();
  const queue = readScripts(QUEUE);
  const ready = readScripts(READY);
  const state = readJson(path.resolve('data/queue_state.json'), {});
  const all = [...queue, ...ready].map((s) => s.script);

  if (command === 'check') {
    const posted = state.posted || {};
    const targets = arg ? [readJson(path.resolve(arg), null)] : all.filter((s) => !posted[s.id]);
    if (targets.includes(null)) throw new Error(`File not found: ${arg}`);
    const results = targets.map((s) => checkScript(s, profile, { others: all }));
    results.forEach(printCheck);
    console.log(`\n${results.length} checked, ${results.filter((r) => r.blocking.length).length} need a fix. These are rules of thumb, not a prediction of views.\nThe word in brackets says how strong the evidence is: npm run engine -- rules`);
    if (arg && results[0].blocking.length) process.exitCode = 1;
  } else if (command === 'stock') {
    const s = stockReport({ queue, ready, state });
    console.log(`Will post: ${s.shorts} Shorts, ${s.longs} long videos.`);
    if (s.alreadyPosted.length) console.log(`Already posted, still in the queue folder: ${s.alreadyPosted.join(', ')}`);
    if (s.waiting.length) {
      console.log(`Finished but NOT queued (${s.waiting.length}). These will not post:`);
      s.waiting.forEach(({ file, script }) => console.log(`  ${script.publish_date || 'no date'}  ${file}  ${script.title}`));
      console.log('Review them, then run: npm run engine -- release <n>');
    }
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
    const series = compareSeries(videos, (id) => byVideo.get(id));
    const guesses = scorePredictions(readJson(PREDICTIONS, []), videos, (id) => videoOf.get(id));
    save('learn.json', `${JSON.stringify({ goal, series, predictions: guesses, videos }, null, 2)}\n`);
    for (const s of goal.steps) {
      console.log(`\n${s.name}: ${s.reached ? 'reached' : 'not yet'}`);
      console.log(`  Subscribers ${n(s.subscribers.have)} of ${n(s.subscribers.need)}`);
      console.log(`  Watch hours ${n(s.watchHours.have)} of ${n(s.watchHours.need)}, or Shorts views ${n(s.shortsViews.have)} of ${n(s.shortsViews.need)}`);
    }
    if (goal.change) console.log(`\nFrom ${goal.change.from}, ads need ${n(goal.change.watch_hours_365d)} hours or ${n(goal.change.shorts_views_90d)} Shorts views.`);
    console.log('Close to the official count, but YouTube Studio decides.');
    series.forEach((s) => console.log(`${s.series}: ${s.videos} videos, ${s.medianWatchedPercent}% watched, ${s.subsPer1000} subscribers per 1,000 views${s.enough ? '' : ' (too few to judge)'}`));
    const ranked = videos.filter((v) => v.rank !== null).sort((a, b) => b.rank - a.rank);
    if (ranked.length) {
      console.log('\nHeld viewers best for their length. Make a new version of these ideas:');
      ranked.slice(0, 3).forEach((v) => console.log(`  ${v.title || v.video}: better than ${v.rank}% of your ${v.band} videos`));
    }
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
