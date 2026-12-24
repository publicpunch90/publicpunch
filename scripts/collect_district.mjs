import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fetchStrictBackgroundImage } from './lib/image_pipeline.mjs';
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

export const IST_WEEKDAY_SLOT = Object.freeze({
  1: 'fact_check', // Monday: నిజమా, అబద్ధమా?
  3: 'mla_vote', // Wednesday: మీ ఊరికి ₹1 కోటి
  5: 'town_receipt', // Friday: Town receipt
  0: 'village_next' // Sunday: Your village, next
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

/** Parse numeric rupee amount from a work record if available. */
function parseWorkAmountValue(work) {
  if (Number.isFinite(Number(work.amount_digits)) && Number(work.amount_digits) > 0) {
    return Number(work.amount_digits);
  }
  const match = String(work.amount || '').match(/\d[\d,]*(?:\.\d+)?/);
  if (!match) return 0;
  const num = Number(match[0].replace(/,/g, ''));
  return Number.isFinite(num) ? num : 0;
}

/** Mon: నిజమా, అబద్ధమా? (one claim from a stored verified record; answer & source at end). */
export function buildFactCheckPayload(district, cursor, dateTe) {
  const verifiedWorks = (district.works || []).filter(
    (w) => validateSourceRecord(w).ok && !(cursor.postedFactChecks || []).includes(w.source_url)
  );

  if (verifiedWorks.length === 0) {
    return { payload: null, skipReason: `No verified record available for Monday fact_check (${district.name_en}).` };
  }

  const w = verifiedWorks[0];
  const leaderLine = w.recommended_by ? ` (${w.recommended_by})` : '';
  return {
    payload: {
      slot: 'fact_check',
      city: w.city || district.name_en,
      bg_queries: [w.city || district.name_en, `${district.name_en}, Andhra Pradesh`],
      badge: `${district.name_te} • నిజమా, అబద్ధమా?`,
      date: dateTe,
      hook_te: 'నిజమా, అబద్ధమా?',
      go_number: `${district.name_te} జిల్లా`,
      department: w.constituency_te || district.name_te,
      order_type: 'ఒక ప్రభుత్వ రికార్డు ప్రశ్న',
      amount_display: w.amount || 'నిజమే!',
      sub_stat_te: `నిజం / అబద్ధం — సమాధానం చివరలో`,
      headline_te: `${w.title} మంజూరైందా?`,
      summary_te: `ప్రశ్న: "${w.title}" కు ${w.amount || ''} మంజూరైందా? సమాధానం: నిజం.${leaderLine} అధికారిక రికార్డు తేదీ ${w.source_date} ప్రకారం ఈ పని నమోదు చేయబడింది.`,
      cta_te: `మీ సమాధానం కరెక్ట్ అయితే లైక్ చేయండి — మీ అభిప్రాయం కామెంట్ చేయండి 👇 ఆధారం: ${w.source_url} (${w.source_date}).`,
      disclaimer: `ఆధారం: ${w.source_url} (${w.source_date})`,
      source: 'Verified Official Record',
      source_url: w.source_url,
      works: [w],
      allowed_record: w
    },
    nextCursor: {
      ...cursor,
      postedFactChecks: [...(cursor.postedFactChecks || []), w.source_url]
    }
  };
}

/** Wed: మీ ఊరికి ₹1 కోటి (A/B/C vote: roads, water, schools; includes MLA name). */
export function buildMlaVotePayload(district, cursor, dateTe) {
  const constituencies = district.constituencies || [];
  if (constituencies.length === 0) {
    return { payload: null, skipReason: `No constituencies stored for ${district.name_en}.` };
  }

    const idx = Number(cursor.constituencyIndex || 0) % constituencies.length;
  const c = constituencies[idx];
  const distName = district.name_te || district.name_en;
  const cName = c.name_te || c.name_en;
  const mlaName = c.mla_te || c.mla_en;
  const nextIdx = idx + 1;
  const nextCursor = { ...cursor };
  if (nextIdx >= constituencies.length) {
    nextCursor.constituencyIndex = 0;
    nextCursor.districtIndex = Number(cursor.districtIndex || 0) + 1;
  } else {
    nextCursor.constituencyIndex = nextIdx;
  }

  return {
    payload: {
      slot: 'mla_vote',
      city: c.city || c.name_en,
      bg_queries: [c.city || c.name_en, `${c.name_en}, Andhra Pradesh`],
      badge: `${distName} • మీ ఊరికి ₹1 కోటి`,
      date: dateTe,
      hook_te: 'మీ ఊరికి ₹1 కోటి!',
      go_number: `${cName} (${c.constituency_no}) • ${c.party}`,
      department: mlaName,
      order_type: 'మీరు ఏ పని ఎంచుకుంటారు?',
      amount_display: '₹1 కోటి',
      sub_stat_te: 'A) రోడ్లు  B) తాగునీరు  C) పాఠశాలలు',
      headline_te: `${cName} ఎమ్మెల్యే ${mlaName}`,
      summary_te: `మీ ${cName} నియోజకవర్గానికి ₹1 కోటి ఇస్తే మొదట ఏ పని చేయాలి? A) రోడ్లు, B) తాగునీరు, C) పాఠశాలలు. మీ నియోజకవర్గ ఎమ్మెల్యే ${mlaName} (${c.party}). మీరు అడగాలనుకునే ఒక్క పని ఏమిటి?`,
      cta_te: `మీ ${cName} ఎమ్మెల్యే పని నచ్చితే లైక్ చేయండి — లేకపోతే, A/B/C లేదా మీరు కోరే పనిని కామెంట్ చేయండి 👇`,
      disclaimer: `ఆధారం: అధికారిక రికార్డులు (${c.fetched_at})`,
      source: 'Official Public Records',
      source_url: c.source_url,
      allowed_record: {
        allowVoteOneCrore: true,
        constituency_no: c.constituency_no,
        mla: c.mla_en,
        mla_te: c.mla_te,
        party: c.party
      }
    },
    nextCursor
  };
}

/** Fri: Town receipt (sanctioned works, amounts, and total; skips if no verified works). */
export function buildTownReceiptPayload(district, cursor, dateTe) {
  const verifiedWorks = (district.works || []).filter(
    (w) => validateSourceRecord(w).ok && !(cursor.postedWorks || []).includes(w.source_url)
  );

  if (verifiedWorks.length === 0) {
    return { payload: null, skipReason: `No verified works available for Friday town_receipt (${district.name_en}).` };
  }

  const batch = verifiedWorks.slice(0, 3);
  const totalVal = batch.reduce((sum, w) => sum + parseWorkAmountValue(w), 0);
  const totalDisplay = totalVal > 0 ? `₹${totalVal.toLocaleString('en-IN')}` : `${batch.length} పనులు`;
  const lines = batch.map((w) => `${w.title} (${w.amount || 'మొత్తం నమోదు కాలేదు'})`).join('; ');
  const repLine = batch[0].recommended_by ? ` సిఫార్సు: ${batch[0].recommended_by}.` : '';

  const chartBars = batch
    .map((w) => ({
      label: String(w.title || '').slice(0, 24),
      value: parseWorkAmountValue(w),
      display: w.amount || ''
    }))
    .filter((b) => b.value > 0);

  return {
    payload: {
      slot: 'town_receipt',
      city: batch[0].city || district.name_en,
      bg_queries: [batch[0].city || district.name_en, `${district.name_en}, Andhra Pradesh`],
      badge: `${district.name_te} • టౌన్ రిసీట్`,
      date: dateTe,
      hook_te: 'ఇది మీ ఊరి లెక్క!',
      go_number: `${batch.length} ధృవీకరించిన పనులు`,
      department: batch[0].constituency_te || district.name_te,
      order_type: 'మంజూరైన మొత్తం',
      amount_display: totalDisplay,
      sub_stat_te: `రికార్డు తేదీ: ${batch[0].source_date}`,
      headline_te: `${district.name_te} — మంజూరైన పనుల రసీదు`,
      summary_te: `ధృవీకరించిన పనులు: ${lines}. మొత్తం: ${totalDisplay}.${repLine}`,
      cta_te: 'ఈ పనులు మీ ప్రాంతంలో పూర్తయితే లైక్ చేయండి — పెండింగ్ ఉంటే కామెంట్ చేయండి 👇 @publicpunch90 ను ఫాలో అవ్వండి.',
      disclaimer: `ఆధారం: ${batch[0].source_url} (${batch[0].source_date})`,
      source: 'AP GOIR / eSAKSHI',
      source_url: batch[0].source_url,
      chart_bars: chartBars,
      works: batch,
      allowed_record: {
        works: batch,
        totalDisplay,
        totalVal,
        batchCount: batch.length,
        source_date: batch[0].source_date
      }
    },
    nextCursor: {
      ...cursor,
      postedWorks: [...(cursor.postedWorks || []), ...batch.map((w) => w.source_url)]
    }
  };
}

/** Sun: Your village, next (most requested village from comments; otherwise ask viewers to comment). */
export function buildVillageNextPayload(district, dateTe, req = null) {
  const villageData = req || readJson(VILLAGE_REQ_PATH, { topVillage: '', topCount: 0 });
  if (villageData.topVillage) {
    return {
      payload: {
        slot: 'village_next',
        city: villageData.topVillage,
        bg_queries: [villageData.topVillage, `${villageData.topVillage}, Andhra Pradesh`, district.name_en],
        badge: `${district.name_te} • మీ గ్రామం`,
        date: dateTe,
        hook_te: 'తదుపరి గ్రామం ఇదే!',
        go_number: `${district.name_te} జిల్లా`,
        department: villageData.topVillage,
        order_type: 'కామెంట్లలో ఎక్కువగా అడిగిన గ్రామం',
        amount_display: villageData.topVillage,
        sub_stat_te: `సరిపోలిన అభ్యర్థనలు: ${villageData.topCount}`,
        headline_te: `ఈ వారం ప్రజలు అడిగిన గ్రామం: ${villageData.topVillage}`,
        summary_te: `మీ కామెంట్ల ప్రకారం తదుపరి కవరేజ్ కోసం ${villageData.topVillage} ఎంపికైంది. ఈ ప్రాంతం యొక్క ధృవీకరించిన ప్రభుత్వ పనుల వివరాలు సిద్ధమైన వెంటనే అందిస్తాము.`,
        cta_te: 'ఈ సిరీస్ నచ్చితే లైక్ చేయండి — వచ్చే వారం మీ గ్రామం పేరు కామెంట్ చేయండి 👇 @publicpunch90 ను ఫాలో అవ్వండి.',
        disclaimer: `ఆధారం: ${district.name_te} అధికారిక గ్రామాల జాబితా`,
        source: 'Official Village List',
        source_url: district.source_url,
        allowed_record: {
          village: villageData.topVillage,
          topCount: villageData.topCount
        }
      }
    };
  }

  return {
    payload: {
      slot: 'village_next',
      city: district.name_en,
      bg_queries: [district.name_en, `${district.name_en}, Andhra Pradesh`],
      badge: `${district.name_te} • మీ గ్రామం`,
      date: dateTe,
      hook_te: 'తదుపరి మీ గ్రామం!',
      go_number: `${district.name_te} జిల్లా`,
      department: 'ప్రజల అభ్యర్థన',
      order_type: 'మీ గ్రామం పేరు చెప్పండి',
      amount_display: 'కామెంట్ చేయండి',
      sub_stat_te: '',
      headline_te: `తదుపరి ఏ గ్రామం గురించి కవర్ చేయాలి?`,
      summary_te: `${district.name_te} జిల్లాలో మీ గ్రామం లేదా పట్టణం పేరును కామెంట్ చేయండి. ఎక్కువ మంది అడిగిన గ్రామం గురించి తదుపరి ఆదివారం పోస్ట్ చేస్తాము.`,
      cta_te: 'ఈ సిరీస్ నచ్చితే లైక్ చేయండి — ఇప్పుడే మీ గ్రామం పేరు కామెంట్ చేయండి 👇 @publicpunch90 ను ఫాలో అవ్వండి.',
      disclaimer: `ఆధారం: ${district.name_te} అధికారిక గ్రామాల జాబితా`,
      source: 'Official Village List',
      source_url: district.source_url,
      allowed_record: {
        district: district.name_en,
        district_te: district.name_te
      }
    }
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

  // Finish unposted mla_queue.json episodes first in auto mode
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
  const cursor = readJson(CURSOR_PATH, { districtIndex: 0, constituencyIndex: 0, completedConstituencies: [], postedWorks: [], postedFactChecks: [] });
  const district = seriesData.districts?.[Number(cursor.districtIndex || 0)];
  if (!district) {
    const msg = 'All districts in data/district_series.json are completed.';
    console.warn(`WARNING: ${msg}`);
    await sendOpsAlert(`⚠️ Public Punch: ${msg}`);
    writeGitHubOutputs({ series: slot, has_content: 'false' });
    return;
  }

  const dateTe = getTeluguDateToday();
  let built;

  if (slot === 'fact_check') {
    built = buildFactCheckPayload(district, cursor, dateTe);
  } else if (slot === 'mla_vote') {
    built = buildMlaVotePayload(district, cursor, dateTe);
  } else if (slot === 'town_receipt') {
    built = buildTownReceiptPayload(district, cursor, dateTe);
  } else if (slot === 'village_next') {
    built = buildVillageNextPayload(district, dateTe);
  } else {
    console.error(`Unknown series slot: ${slot}`);
    process.exit(1);
  }

  // NO DATA rule: skip cleanly and send Telegram ops alert (never post a filler!)
  if (!built?.payload) {
    console.log(`Skipping slot "${slot}": ${built?.skipReason || 'No verified data.'}`);
    await sendOpsAlert(`ℹ️ Public Punch skipped "${slot}": ${built?.skipReason || 'No verified data.'}`);
    writeGitHubOutputs({ series: slot, has_content: 'false' });
    return;
  }

  const payload = built.payload;
  const bgMeta = await fetchStrictBackgroundImage(payload.bg_queries, BG_JPG_PATH);
  payload.bg_checked = true;
  if (bgMeta) {
    payload.has_bg_photo = true;
    payload.bg_credit = bgMeta.credit;
    payload.bg_author = bgMeta.author;
    payload.bg_license = bgMeta.license;
    payload.bg_source_url = bgMeta.sourceUrl;
    payload.bg_provider = bgMeta.source;
    console.log(`Background photo ready (${bgMeta.source}, ${bgMeta.width}x${bgMeta.height}): ${bgMeta.credit}`);
  } else {
    payload.has_bg_photo = false;
    payload.bg_credit = '';
    payload.bg_author = '';
    payload.bg_license = '';
    console.log('No >=1000px strictly licensed photo passed checks; will render illustrated template.');
  }

  if (built.nextCursor) {
    fs.writeFileSync(CURSOR_PATH, `${JSON.stringify(built.nextCursor, null, 2)}\n`);
  }

  fs.mkdirSync(path.dirname(LATEST_GO_PATH), { recursive: true });
  fs.writeFileSync(LATEST_GO_PATH, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Built ${payload.slot} payload -> ${LATEST_GO_PATH}`);
  writeGitHubOutputs({ series: payload.slot, has_content: 'true' });
}

if (process.argv[1]?.endsWith('collect_district.mjs')) {
  await main();
}
