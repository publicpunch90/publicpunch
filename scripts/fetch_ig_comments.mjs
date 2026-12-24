import fs from 'node:fs';
import path from 'node:path';
import { matchVillageComments } from './lib/validator.mjs';

const seriesPath = path.resolve('data/district_series.json');
const cursorPath = path.resolve('data/district_cursor.json');
const outPath = path.resolve('data/village_requests.json');

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

async function main() {
  const igUserId = process.env.IG_USER_ID?.trim();
  const igToken = process.env.IG_ACCESS_TOKEN?.trim();

  const series = readJson(seriesPath, { districts: [] });
  const cursor = readJson(cursorPath, { districtIndex: 0 });
  const district = series.districts?.[cursor.districtIndex || 0];

  const knownVillages = Array.isArray(district?.constituencies)
    ? [...new Set(district.constituencies.flatMap((c) => c.villages || []))]
    : [];

  if (!igUserId || !igToken) {
    console.log('Skipping IG comment scan: IG_USER_ID or IG_ACCESS_TOKEN not set.');
    fs.writeFileSync(
      outPath,
      `${JSON.stringify({ district: district?.name_en || '', counts: {}, topVillage: '', topCount: 0, checkedAt: new Date().toISOString() }, null, 2)}\n`
    );
    return;
  }

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,comments.limit(50){text}&limit=10&access_token=${encodeURIComponent(igToken)}`
  );

  if (!res.ok) {
    const errText = await res.text();
    console.log(`IG comments fetch warning (HTTP ${res.status}): ${errText.slice(0, 180)}`);
    fs.writeFileSync(
      outPath,
      `${JSON.stringify({ district: district?.name_en || '', counts: {}, topVillage: '', topCount: 0, checkedAt: new Date().toISOString() }, null, 2)}\n`
    );
    return;
  }

  const data = await res.json();
  const allComments = [];
  for (const media of data?.data || []) {
    for (const c of media?.comments?.data || []) {
      allComments.push({ text: c.text });
    }
  }

  // Strictly match against known village list; NEVER store or emit raw comment text
  const result = matchVillageComments(allComments, knownVillages);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    `${JSON.stringify({ district: district?.name_en || '', ...result, checkedAt: new Date().toISOString() }, null, 2)}\n`
  );
  console.log(
    `Matched Instagram comments against ${knownVillages.length} known villages -> top: "${result.topVillage || 'none'}" (${result.topCount}).`
  );
}

await main();
