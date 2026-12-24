import fs from 'node:fs';
import path from 'node:path';
import { sendOpsAlert } from './lib/ops_alert.mjs';

const INSIGHTS_PATH = path.resolve('data/insights_state.json');

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

/**
 * Decide whether to auto-scale to 3 reels/day after 14 days:
 * only if avg views did not drop AND unusedFacts >= 60.
 */
export function computeAutoReelsPerDay(state, unusedFacts, configuredMax = 2) {
  if (configuredMax >= 3) return unusedFacts >= 60 ? 3 : 2;
  const started = Date.parse(state.tracking_started_at || '');
  const daysElapsed = Number.isFinite(started) ? (Date.now() - started) / (1000 * 60 * 60 * 24) : 0;
  if (daysElapsed < 14 || unusedFacts < 60) return Math.min(configuredMax, 2);

  const cur = Number(state.current_avg_views || 0);
  const prev = Number(state.previous_avg_views || 0);
  if (cur > 0 && cur >= prev) return 3;
  return 2;
}

async function main() {
  const igUserId = process.env.IG_USER_ID?.trim();
  const igToken = process.env.IG_ACCESS_TOKEN?.trim();
  const state = readJson(INSIGHTS_PATH, {
    tracking_started_at: new Date().toISOString(),
    previous_avg_views: 0,
    current_avg_views: 0,
    preferred_1pm_format: 'fact',
    effective_reels_per_day: 2,
    history: []
  });

  if (!igUserId || !igToken) {
    console.log('Skipping IG insights fetch: IG_USER_ID or IG_ACCESS_TOKEN not set.');
    return;
  }

  const mediaRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,media_type,timestamp&limit=20&access_token=${encodeURIComponent(igToken)}`
  );
  if (!mediaRes.ok) {
    console.log(`IG media list warning (HTTP ${mediaRes.status})`);
    return;
  }

  const mediaJson = await mediaRes.json();
  let totalViews = 0;
  let totalShares = 0;
  let totalSaves = 0;
  let count = 0;
  const formatScores = { fact: [], true_false: [] };

  for (const item of mediaJson?.data || []) {
    if (item.media_type !== 'VIDEO' && item.media_type !== 'REELS') continue;
    const insRes = await fetch(
      `https://graph.facebook.com/v21.0/${item.id}/insights?metric=plays,shares,saved&access_token=${encodeURIComponent(igToken)}`
    ).catch(() => null);
    if (!insRes?.ok) continue;
    const insJson = await insRes.json();
    const metrics = Object.fromEntries(
      (insJson?.data || []).map((m) => [m.name, Number(m.values?.[0]?.value || 0)])
    );
    const views = metrics.plays || 0;
    const score = views + (metrics.shares || 0) * 5 + (metrics.saved || 0) * 5;
    totalViews += views;
    totalShares += metrics.shares || 0;
    totalSaves += metrics.saved || 0;
    count++;

    const cap = String(item.caption || '');
    if (cap.includes('నిజమా') || cap.includes('అబద్ధమా')) {
      formatScores.true_false.push(score);
    } else {
      formatScores.fact.push(score);
    }
  }

  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const avgViews = count > 0 ? Math.round(totalViews / count) : state.current_avg_views;
  const prevAvg = state.current_avg_views || avgViews;
  const preferred =
    avg(formatScores.true_false) > avg(formatScores.fact) ? 'true_false' : 'fact';

  const bank = readJson(path.resolve('data/fact_bank.json'), { facts: [] });
  const unusedFacts = (bank.facts || []).filter((f) => !f.used).length;
  const nextState = {
    ...state,
    previous_avg_views: prevAvg,
    current_avg_views: avgViews,
    preferred_1pm_format: preferred,
    effective_reels_per_day: computeAutoReelsPerDay(
      { ...state, previous_avg_views: prevAvg, current_avg_views: avgViews },
      unusedFacts,
      Number(process.env.REELS_PER_DAY || 2)
    ),
    last_checked_at: new Date().toISOString()
  };

  fs.writeFileSync(INSIGHTS_PATH, `${JSON.stringify(nextState, null, 2)}\n`);
  const summary =
    `📊 Public Punch Weekly Insights\n` +
    `Reels checked: ${count}\n` +
    `Avg views/reel: ${avgViews} (prev: ${prevAvg})\n` +
    `Shares: ${totalShares} | Saves: ${totalSaves}\n` +
    `Preferred 1 PM format: ${preferred}\n` +
    `Unused facts: ${unusedFacts}\n` +
    `Effective REELS_PER_DAY: ${nextState.effective_reels_per_day}`;
  console.log(summary);
  await sendOpsAlert(summary);
}

if (process.argv[1]?.endsWith('fetch_ig_insights.mjs')) {
  await main();
}
