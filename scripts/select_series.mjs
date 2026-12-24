import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_SERIES = new Set(['auto', 'mp', 'mla', 'money', 'facts']);

const IST_WEEKDAY_SERIES = Object.freeze({
  1: 'mp', // Monday
  2: 'money', // Tuesday
  3: 'mla', // Wednesday
  4: 'facts' // Thursday
});

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function getArgSeries() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--series' && args[i + 1]) return args[i + 1].trim().toLowerCase();
    if (args[i].startsWith('--series=')) return args[i].slice('--series='.length).trim().toLowerCase();
  }
  return (process.env.SERIES || 'auto').trim().toLowerCase();
}

function getQueueState(role) {
  const queue = readJson(path.resolve(`data/${role}_queue.json`), []);
  const cursor = readJson(path.resolve(`data/${role}_cursor.json`), { nextIndex: 0 });
  const total = Array.isArray(queue) ? queue.length : 0;
  const nextIndex = Number(cursor?.nextIndex ?? 0);
  return { total, nextIndex, hasUnposted: nextIndex < total };
}

function getIstWeekday() {
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return nowIst.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
}

function writeGitHubOutputs(outputs) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  const lines = Object.entries(outputs).map(([k, v]) => `${k}=${v}`);
  fs.appendFileSync(outPath, `${lines.join('\n')}\n`);
}

function warn(message) {
  console.warn(`WARNING: ${message}`);
  if (process.env.GITHUB_ACTIONS === 'true') {
    console.log(`::warning::${message}`);
  }
}

const requested = getArgSeries();
if (!ALLOWED_SERIES.has(requested)) {
  console.error(`Invalid series "${requested}". Expected one of: auto, mp, mla, money, facts.`);
  process.exit(1);
}

const mlaState = getQueueState('mla');
const mpState = getQueueState('mp');
const istDay = getIstWeekday();

let resolved = requested;
let hasContent = true;

if (requested === 'auto') {
  if (mlaState.hasUnposted) {
    resolved = 'mla';
    console.log(
      `auto -> mla (data/mla_queue.json has unposted episodes: nextIndex=${mlaState.nextIndex}/${mlaState.total})`
    );
  } else {
    resolved = IST_WEEKDAY_SERIES[istDay] || 'none';
    console.log(`auto -> ${resolved} (MLA queue finished; IST weekday=${istDay})`);
  }
}

if (resolved === 'none') {
  console.log('No series scheduled for today (IST Fri/Sat/Sun). Exiting cleanly.');
  hasContent = false;
} else if (resolved === 'mp' || resolved === 'mla') {
  const state = resolved === 'mp' ? mpState : mlaState;
  const envIdxRaw = process.env.EPISODE_INDEX?.trim();
  const hasOverride = envIdxRaw !== undefined && envIdxRaw !== '';
  const targetIdx = hasOverride ? Number.parseInt(envIdxRaw, 10) : state.nextIndex;

  if (Number.isNaN(targetIdx) || targetIdx < 0) {
    console.error(`Invalid EPISODE_INDEX: ${envIdxRaw}`);
    process.exit(1);
  }

  if (targetIdx >= state.total) {
    warn(
      `${resolved.toUpperCase()} queue is finished (index ${targetIdx} >= ${state.total}). Add new episodes to data/${resolved}_queue.json.`
    );
    hasContent = false;
  }
}

console.log(`Selected: series=${resolved}, has_content=${hasContent}`);
writeGitHubOutputs({ series: resolved, has_content: String(hasContent) });
