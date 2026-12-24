import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fetchRelevantBackground } from './fetch_city_bg.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { validateSourceRecord } from './lib/validator.mjs';

const SERIES_PATH = path.resolve('data/district_series.json');
const CURSOR_PATH = path.resolve('data/district_cursor.json');
const MLA_QUEUE_PATH = path.resolve('data/mla_queue.json');
const MLA_CURSOR_PATH = path.resolve('data/mla_cursor.json');
const VILLAGE_REQ_PATH = path.resolve('data/village_requests.json');
const LATEST_GO_PATH = path.resolve('data/latest_go.json');
const BG_JPG_PATH = path.resolve('data/bg_image.jpg');
const BG_PNG_PATH = path.resolve('data/bg_image.png');

const IST_WEEKDAY_SLOT = Object.freeze({
  1: 'mp_roundup', // Monday
  3: 'mla', // Wednesday
  5: 'works', // Friday
  0: 'village' // Sunday
});

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function getTeluguDateToday() {
  const months = [
    'జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్',
    'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'
  ];
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${nowIst.getUTCDate()} ${months[nowIst.getUTCMonth()]} ${nowIst.getUTCFullYear()}`;
}

function getIstWeekday() {
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return nowIst.getUTCDay();
}

function writeGitHubOutputs(outputs) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  fs.appendFileSync(outPath, `${Object.entries(outputs).map(([k, v]) => `${k}=${v}`).join('\n')}\n`);
}

function getArgSeries() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--series' && args[i + 1]) return args[i + 1].trim().toLowerCase();
    if (args[i].startsWith('--series=')) return args[i].slice('--series='.length).trim().toLowerCase();
  }
  return (process.env.SERIES || 'auto').trim().toLowerCase();
}

/** Build a strictly neutral, no-claim "guess the town" fallback payload. */
function buildGuessTheTownPayload(district, cursor, dateTe, reasonNote = '') {
  const constituencies = district.constituencies || [];
  const idx = Number(cursor.guessTownIndex || 0) % Math.max(constituencies.length, 1);
  const c = constituencies[idx] || { name_en: district.name_en, name_te: district.name_te, city: district.name_en, source_url: district.source_url, fetched_at: district.fetched_at };

  const nextCursor = { ...cursor, guessTownIndex: (idx + 1) % Math.max(constituencies.length, 1) };
  fs.writeFileSync(CURSOR_PATH, `${JSON.stringify(nextCursor, null, 2)}\n`);

  return {
    slot: 'guess_the_town',
    city: c.city || c.name_en,
    bg_queries: [c.city || c.name_en, `${c.name_en}, Andhra Pradesh`],
    badge: `${district.name_te} జిల్లా • ఊరు ఏది?`,
    date: dateTe,
    hook_te: 'ఈ ఊరు ఏదో కనిపెట్టండి?',
    go_number: `${district.name_te} జిల్లా`,
    department: 'ప్రజా పాల్గొనే పోస్ట్',
    order_type: 'ఈ ఫోటో ఏ పట్టణానికి చెందినదో చెప్పండి',
    amount_display: 'ఊరు ఏది?',
    sub_stat_te: 'మీ సమాధానాన్ని కామెంట్ చేయండి',
    headline_te: `${district.name_te} జిల్లాలో ఈ పట్టణాన్ని గుర్తించండి`,
    summary_te: `ఈ ఫోటో ${district.name_te} జిల్లాలోని ఒక పట్టణానికి చెందినది. మీరు గుర్తించగలిగితే పేరు కామెంట్ చేయండి. వచ్చే పోస్ట్‌లో మీ జిల్లా నుండి ఏ గ్రామం కావాలనేది కూడా తెలియజేయండి.`,
    cta_te: 'మరిన్ని స్థానిక పోస్టుల కోసం @publicpunch90 ను ఫాలో అవ్వండి.',
    disclaimer: reasonNote ? `ఆధారం: Wikimedia Commons | ${reasonNote}` : 'ఆధారం: Wikimedia Commons',
    source: 'Wikimedia Commons',
    source_url: c.source_url || district.source_url || '',
    allowed_record: {
      district: district.name_en,
      district_te: district.name_te,
      city: c.city || c.name_en
    }
  };
}

/** Build fixed-template Monday MP round-up + "guess the town" payload. */
function buildMpRoundupPayload(district, cursor, dateTe) {
  const mp = district.mps?.[0];
  if (!mp) return buildGuessTheTownPayload(district, cursor, dateTe, 'No MP entry stored');

  const verifiedWorks = (district.works || []).filter((w) => validateSourceRecord(w).ok);
  const worksLine =
    verifiedWorks.length > 0
      ? `నమోదైన ధృవీకరించిన పనులు: ${verifiedWorks.length}.`
      : 'ఈ వారం కొత్తగా ధృవీకరించిన ప్రభుత్వ పనుల రికార్డు అందుబాటులో లేదు.';

  return {
    slot: 'mp_roundup',
    city: mp.city || district.name_en,
    bg_queries: [mp.city || district.name_en, `${district.name_en} district`],
    badge: `${district.name_te} MP • వారం అప్‌డేట్`,
    date: dateTe,
    hook_te: 'ఇది మీకు తెలుసా?',
    go_number: `${mp.constituency_te} ఎంపీ (${mp.party})`,
    department: mp.name_te,
    order_type: 'ఎంపీ ప్రొఫైల్ & ఊరు ఏది?',
    amount_display: mp.constituency_te,
    sub_stat_te: worksLine,
    headline_te: `${mp.constituency_te} ఎంపీ ${mp.name_te}`,
    summary_te: `${district.name_te} లోక్‌సభ నియోజకవర్గ ఎంపీ ${mp.name_te} (${mp.party}). ${worksLine} అలాగే ఈ ఫోటోలో కనిపించే పట్టణం ఏదో కామెంట్ చేయండి.`,
    cta_te: 'మీ పట్టణం పేరు కామెంట్ చేసి, మరిన్ని అప్‌డేట్ల కోసం ఫాలో అవ్వండి.',
    disclaimer: `ఆధారం: అధికారిక రికార్డులు (${mp.fetched_at})`,
    source: 'Official Public Records',
    source_url: mp.source_url,
    works: verifiedWorks,
    allowed_record: {
      mp: mp.name_en,
      mp_te: mp.name_te,
      constituency_no: mp.constituency_no,
      party: mp.party,
      worksCount: verifiedWorks.length
    }
  };
}

/** Build fixed-template Wednesday MLA episode with A/B/C vote on ₹1 crore. */
function buildMlaVotePayload(district, cursor, dateTe) {
  const constituencies = district.constituencies || [];
  if (constituencies.length === 0) return buildGuessTheTownPayload(district, cursor, dateTe);

  const idx = Number(cursor.constituencyIndex || 0) % constituencies.length;
  const c = constituencies[idx];

  const verifiedWorks = (district.works || []).filter(
    (w) => validateSourceRecord(w).ok && (!w.constituency_no || w.constituency_no === c.constituency_no)
  );
  const worksText =
    verifiedWorks.length > 0
      ? ` ధృవీకరించిన పని: ${verifiedWorks[0].title} (${verifiedWorks[0].amount || ''}, ఆధారం: ${verifiedWorks[0].source_date}).`
      : '';

  const nextIdx = idx + 1;
  const nextCursor = { ...cursor };
  if (nextIdx >= constituencies.length) {
    nextCursor.constituencyIndex = 0;
    nextCursor.districtIndex = Number(cursor.districtIndex || 0) + 1;
  } else {
    nextCursor.constituencyIndex = nextIdx;
  }
  fs.writeFileSync(CURSOR_PATH, `${JSON.stringify(nextCursor, null, 2)}\n`);

  return {
    slot: 'mla_vote',
    city: c.city || c.name_en,
    bg_queries: [c.city || c.name_en, `${c.name_en}, Andhra Pradesh`],
    badge: `${district.name_te} MLA • ₹1 కోటి ఓటు`,
    date: dateTe,
    hook_te: 'ఇది మీకు తెలుసా?',
    go_number: `${c.name_te} (${c.constituency_no}) • ${c.party}`,
    department: c.mla_te,
    order_type: '₹1 కోటి ఉంటే మీరు ఏది ఎంచుకుంటారు?',
    amount_display: '₹1 కోటి',
    sub_stat_te: 'A) రోడ్లు  B) తాగునీరు  C) పాఠశాలలు',
    headline_te: `${c.name_te} ఎమ్మెల్యే ${c.mla_te}`,
    summary_te: `మీకు ₹1 కోటి ఇస్తే, ${c.name_te} నియోజకవర్గంలో మొదట ఏ పని చేయాలి? A) రోడ్లు, B) తాగునీరు, C) పాఠశాలలు. మీ నియోజకవర్గ ఎమ్మెల్యే ${c.mla_te} (${c.party}).${worksText} మీ ఎమ్మెల్యేను మీరు అడగాలనుకునే ఒక్క పని ఏమిటి?`,
    cta_te: 'A, B లేదా C అని కామెంట్ చేసి, మరిన్ని అప్‌డేట్ల కోసం @publicpunch90 ను ఫాలో అవ్వండి.',
    disclaimer: `ఆధారం: అధికారిక రికార్డులు (${c.fetched_at})`,
    source: 'Official Public Records',
    source_url: c.source_url,
    works: verifiedWorks,
    allowed_record: {
      allowVoteOneCrore: true,
      constituency_no: c.constituency_no,
      mla: c.mla_en,
      mla_te: c.mla_te,
      party: c.party,
      works: verifiedWorks
    }
  };
}

/** Build Friday sanctioned works payload (only verified works with source_url & source_date). */
function buildWorksPayload(district, cursor, dateTe) {
  const verifiedWorks = (district.works || []).filter(
    (w) => validateSourceRecord(w).ok && !cursor.postedWorks?.includes(w.source_url)
  );

  if (verifiedWorks.length === 0) {
    console.log('No verified official AP GOIR / eSAKSHI works found; falling back to guess-the-town.');
    return {
      payload: buildGuessTheTownPayload(district, cursor, dateTe, 'ధృవీకరించిన కొత్త పనులు లేవు'),
      alert: 'Skipped Friday works slot (no verified AP GOIR / eSAKSHI works available); switched to no-claim guess-the-town.'
    };
  }

  const w = verifiedWorks[0];
  const recommendedText = w.recommended_by ? ` సిఫార్సు చేసినవారు: ${w.recommended_by}.` : '';
  const nextCursor = {
    ...cursor,
    postedWorks: [...(cursor.postedWorks || []), w.source_url]
  };
  fs.writeFileSync(CURSOR_PATH, `${JSON.stringify(nextCursor, null, 2)}\n`);

  return {
    payload: {
      slot: 'works',
      city: w.city || district.name_en,
      bg_queries: [w.city || district.name_en],
      badge: `${district.name_te} • మంజూరైన పనులు`,
      date: dateTe,
      hook_te: 'ఇది మీకు తెలుసా?',
      go_number: w.source_date,
      department: w.constituency_te || district.name_te,
      order_type: 'మంజూరైన మొత్తం',
      amount_display: w.amount || '',
      sub_stat_te: w.status || '',
      headline_te: w.title,
      summary_te: `${w.title}. మంజూరైన మొత్తం: ${w.amount || ''}. తేదీ: ${w.source_date}.${recommendedText}`,
      cta_te: 'మీ ప్రాంతంలో పని స్థితిని కామెంట్ చేయండి. @publicpunch90 ను ఫాలో అవ్వండి.',
      disclaimer: `ఆధారం: ${w.source_url} (${w.source_date})`,
      source: 'AP GOIR / eSAKSHI',
      source_url: w.source_url,
      works: [w],
      allowed_record: w
    },
    alert: null
  };
}

/** Build Sunday requested village payload (matched only from known village list, never raw comment text). */
function buildVillagePayload(district, cursor, dateTe) {
  const req = readJson(VILLAGE_REQ_PATH, { topVillage: '', topCount: 0 });
  if (!req.topVillage) {
    console.log('No matched village requests from Instagram comments; falling back to guess-the-town.');
    return {
      payload: buildGuessTheTownPayload(district, cursor, dateTe, 'గ్రామ అభ్యర్థనలు ఇంకా లేవు'),
      alert: 'Skipped Sunday village slot (no matched villages in IG comments); switched to no-claim guess-the-town.'
    };
  }

  return {
    payload: {
      slot: 'village',
      city: req.topVillage,
      bg_queries: [req.topVillage, `${req.topVillage}, Andhra Pradesh`, district.name_en],
      badge: `${district.name_te} • మీ గ్రామం`,
      date: dateTe,
      hook_te: 'మీరు అడిగిన గ్రామం!',
      go_number: `${district.name_te} జిల్లా`,
      department: req.topVillage,
      order_type: 'అత్యధికంగా అడిగిన గ్రామం',
      amount_display: req.topVillage,
      sub_stat_te: `సరిపోలిన ప్రస్తావనలు: ${req.topCount}`,
      headline_te: `${req.topVillage} — ఈ వారం ప్రజలు అడిగిన ప్రాంతం`,
      summary_te: `కామెంట్లలో ఎక్కువగా అడిగిన గ్రామం ${req.topVillage}. ఈ ప్రాంతం గురించి ధృవీకరించిన ప్రభుత్వ పనుల వివరాలు అందుబాటులోకి రాగానే ఇక్కడ అందిస్తాము.`,
      cta_te: 'తదుపరి వారం మీ గ్రామం పేరు కామెంట్ చేయండి. @publicpunch90 ను ఫాలో అవ్వండి.',
      disclaimer: `ఆధారం: ${district.name_te} గ్రామాల జాబితా`,
      source: 'Official Village List',
      source_url: district.source_url,
      allowed_record: {
        village: req.topVillage,
        topCount: req.topCount
      }
    },
    alert: null
  };
}

async function main() {
  fs.rmSync(LATEST_GO_PATH, { force: true });
  fs.rmSync(BG_JPG_PATH, { force: true });
  fs.rmSync(BG_PNG_PATH, { force: true });

  const requested = getArgSeries();
  const mlaQueue = readJson(MLA_QUEUE_PATH, []);
  const mlaCursor = readJson(MLA_CURSOR_PATH, { nextIndex: 0 });
  const hasUnpostedMla = Array.isArray(mlaQueue) && Number(mlaCursor.nextIndex || 0) < mlaQueue.length;

  // Finish unposted mla_queue.json episodes first when running in auto mode
  if (requested === 'auto' && hasUnpostedMla) {
    console.log(`Unposted MLA queue episodes remain (${mlaCursor.nextIndex}/${mlaQueue.length}); running fetch_rep_episode.mjs --role mla.`);
    const res = spawnSync(process.execPath, ['scripts/fetch_rep_episode.mjs', '--role', 'mla'], {
      stdio: 'inherit'
    });
    if (res.status !== 0) {
      await sendOpsAlert(`❌ Public Punch: MLA queue fetch failed (exit ${res.status}).`);
      process.exit(res.status || 1);
    }
    writeGitHubOutputs({ series: 'mla_queue', has_content: String(fs.existsSync(LATEST_GO_PATH)) });
    return;
  }

  const slot = requested === 'auto' ? IST_WEEKDAY_SLOT[getIstWeekday()] || 'none' : requested;
  if (slot === 'none') {
    console.log('No series scheduled for today (IST Tue/Thu/Sat). Exiting cleanly.');
    writeGitHubOutputs({ series: 'none', has_content: 'false' });
    return;
  }

  const seriesData = readJson(SERIES_PATH, { districts: [] });
  const cursor = readJson(CURSOR_PATH, { districtIndex: 0, constituencyIndex: 0, guessTownIndex: 0 });
  const district = seriesData.districts?.[Number(cursor.districtIndex || 0)];
  if (!district) {
    const msg = 'All districts in data/district_series.json are completed.';
    console.warn(`WARNING: ${msg}`);
    await sendOpsAlert(`⚠️ Public Punch: ${msg}`);
    writeGitHubOutputs({ series: slot, has_content: 'false' });
    return;
  }

  const dateTe = getTeluguDateToday();
  let payload;
  let alertMsg = null;

  if (slot === 'mp_roundup' || slot === 'mp') {
    payload = buildMpRoundupPayload(district, cursor, dateTe);
  } else if (slot === 'mla') {
    payload = buildMlaVotePayload(district, cursor, dateTe);
  } else if (slot === 'works' || slot === 'money') {
    const res = buildWorksPayload(district, cursor, dateTe);
    payload = res.payload;
    alertMsg = res.alert;
  } else if (slot === 'village') {
    const res = buildVillagePayload(district, cursor, dateTe);
    payload = res.payload;
    alertMsg = res.alert;
  } else if (slot === 'guess_the_town') {
    payload = buildGuessTheTownPayload(district, cursor, dateTe);
  } else {
    console.error(`Unknown series slot: ${slot}`);
    process.exit(1);
  }

  if (alertMsg) {
    await sendOpsAlert(`ℹ️ Public Punch: ${alertMsg}`);
  }

  const bgMeta = await fetchRelevantBackground(
    { queries: payload.bg_queries, city: payload.city, context: payload.city },
    BG_JPG_PATH
  );
  if (bgMeta?.credit) {
    payload.bg_credit = bgMeta.credit;
    payload.bg_checked = true;
  }

  fs.mkdirSync(path.dirname(LATEST_GO_PATH), { recursive: true });
  fs.writeFileSync(LATEST_GO_PATH, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Built ${payload.slot} payload -> ${LATEST_GO_PATH}`);
  writeGitHubOutputs({ series: payload.slot, has_content: 'true' });
}

await main();
