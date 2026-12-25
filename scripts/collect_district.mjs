import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fetchStrictBackgroundImage } from './lib/image_pipeline.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { validateSourceRecord } from './lib/validator.mjs';
import { DISTRICT_TE, hasTwoIndependentSources } from './collect_facts.mjs';
import { pickAskTe, pickLayoutVariant, VOTE_ASK_TE, VILLAGE_ASK_TE, VILLAGE_NEXT_WEEK_ASK_TE, ACCOUNTABILITY_CTA_TE, shortenFactToWordLimit } from './lib/reel_script.mjs';

const SERIES_PATH = path.resolve('data/district_series.json');
const CURSOR_PATH = path.resolve('data/district_cursor.json');
const FACT_BANK_PATH = path.resolve('data/fact_bank.json');
const SLOT_STATE_PATH = path.resolve('data/slot_state.json');
const INSIGHTS_PATH = path.resolve('data/insights_state.json');
const PENDING_STATE_PATH = path.resolve('data/pending_state.json');
const MLA_QUEUE_PATH = path.resolve('data/mla_queue.json');
const MLA_CURSOR_PATH = path.resolve('data/mla_cursor.json');
const VILLAGE_REQ_PATH = path.resolve('data/village_requests.json');
const LATEST_GO_PATH = path.resolve('data/latest_go.json');
const BG_JPG_PATH = path.resolve('data/bg_image.jpg');
const BG_PNG_PATH = path.resolve('data/bg_image.png');

export const EIGHT_PM_SERIES_BY_DAY = Object.freeze({
  1: 'surprising_fact', // Mon: మీకు తెలుసా?
  2: 'district_record', // Tue: District record (biggest, oldest, first, only)
  3: 'mla_vote', // Wed: ₹1 crore vote, with MLA name
  4: 'meet_mp', // Thu: Meet your MP, with one verified fact
  5: 'town_receipt', // Fri: Town receipt; if no verified works, a fact
  6: 'meet_mla', // Sat: Meet your MLA, with one verified fact
  0: 'village_next' // Sun: Your village, next (from IG comments)
});

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

export function getIstDateParts(nowMs = Date.now()) {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const months = [
    'జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్',
    'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'
  ];
  return {
    dateKey: ist.toISOString().slice(0, 10),
    weekday: ist.getUTCDay(),
    dateTe: `${ist.getUTCDate()} ${months[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`
  };
}

function writeGitHubOutputs(outputs) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  fs.appendFileSync(outPath, `${Object.entries(outputs).map(([k, v]) => `${k}=${v}`).join('\n')}\n`);
}

export function getEffectiveReelsPerDay(insightsState, unusedFacts, envVal = process.env.REELS_PER_DAY) {
  const raw = Number(envVal ?? insightsState?.effective_reels_per_day ?? 2);
  const capped = Number.isFinite(raw) ? Math.max(1, Math.min(3, Math.floor(raw))) : 2;
  // Never post 3/day if short of facts
  if (capped === 3 && unusedFacts < 60) return 2;
  return capped;
}

/** Pick an unused fact avoiding districts already posted today and optionally requiring 2-source record claim. */
export function pickFact(bank, options = {}) {
  const {
    avoidDistricts = new Set(),
    preferredDistrict = '',
    requireRecord = false,
    excludedIds = new Set()
  } = options;

  const unused = (bank.facts || [])
    .filter((f) => {
      if (f.used || excludedIds.has(f.id)) return false;
      if (f.fact_te && !shortenFactToWordLimit(f.fact_te, 30).ok) return false;
      if (requireRecord) {
        return f.is_record_claim && hasTwoIndependentSources(f.source_url, f.secondary_source_url);
      }
      return true;
    })
    .sort((a, b) => (b.surprise_score || 0) - (a.surprise_score || 0));

  if (preferredDistrict) {
    const match = unused.find((f) => f.district === preferredDistrict && !avoidDistricts.has(f.district));
    if (match) return match;
  }

  return unused.find((f) => !avoidDistricts.has(f.district)) || unused[0] || null;
}

/** Build a 1PM/6PM/Mon/Tue fact or true/false payload fully in Telugu. */
export function buildFactPayload(fact, slot, dateTe, contentId, asTrueFalse = false, overrideLabel = '') {
  const district = fact.district;
  const distTe = fact.district_te || DISTRICT_TE[district] || district;
  const sourceLabel = fact.source_label || 'Wikipedia';

  if (asTrueFalse && fact.true_false_variant?.statement_te) {
    const tf = fact.true_false_variant;
    const askTe = pickAskTe({ content_id: contentId, fact_id: fact.id, district_te: distTe });
    return {
      content_id: contentId,
      slot,
      is_true_false: true,
      district_te: distTe,
      city: fact.town || district,
      bg_queries: [fact.town, district],
      badge: `${distTe} • నిజమా, అబద్ధమా?`,
      date: dateTe,
      hook_te: 'నిజమా, అబద్ధమా?',
      go_number: `${distTe} జిల్లా`,
      department: distTe,
      order_type: 'నిజం / అబద్ధం?',
      amount_display: 'నిజం / అబద్ధం?',
      sub_stat_te: '',
      headline_te: tf.statement_te,
      summary_te: `${tf.answer_te} ${tf.explanation_te}`,
      true_false_variant: tf,
      cta_te: askTe,
      disclaimer: `మూలం: ${sourceLabel} (${fact.fetched_at})`,
      source: sourceLabel,
      source_url: fact.source_url,
      fact_id: fact.id,
      allowed_record: { district, district_te: distTe, town: fact.town, fact_id: fact.id, fact_en: fact.fact_en || '', supporting_sentence: fact.supporting_sentence || fact.fact_en || '' }
    };
  }

  const askTe = pickAskTe({ content_id: contentId, fact_id: fact.id, district_te: distTe });
  return {
    content_id: contentId,
    slot,
    district_te: distTe,
    city: fact.town || district,
    bg_queries: [fact.town, district],
    badge: overrideLabel || `${distTe} • మీకు తెలుసా?`,
    date: dateTe,
    hook_te: fact.is_record_claim ? 'ఇది అరుదైన రికార్డు!' : 'ఇది మీకు తెలుసా?',
    go_number: `${distTe} జిల్లా`,
    department: distTe,
    order_type: fact.is_record_claim ? 'ధృవీకరించిన రికార్డు' : 'తెలియని వాస్తవం',
    amount_display: distTe,
    sub_stat_te: '',
    headline_te: fact.fact_te,
    summary_te: fact.fact_te,
    cta_te: askTe,
    disclaimer: `మూలం: ${sourceLabel} (${fact.fetched_at})`,
    source: sourceLabel,
    source_url: fact.source_url,
    fact_id: fact.id,
    allowed_record: { district, district_te: distTe, town: fact.town, fact_id: fact.id, fact_en: fact.fact_en || '', supporting_sentence: fact.supporting_sentence || fact.fact_en || '' }
  };
}

/** Wed: మీ ఊరికి ₹1 కోటి vote (neutral CTA, no approve/disapprove). */
export function buildMlaVotePayload(district, cursor, dateTe, contentId) {
  const cList = district.constituencies || [];
  if (cList.length === 0) return null;
  const idx = Number(cursor.constituencyIndex || 0) % cList.length;
  const c = cList[idx];
  const distName = district.name_te || district.name_en;
  const cName = c.name_te || c.name_en;
  const mlaName = c.mla_te || c.mla_en;
  return {
    payload: {
      content_id: contentId,
      slot: 'mla_vote',
      city: c.city || c.name_en,
      bg_queries: [c.city || c.name_en, `${c.name_en}, Andhra Pradesh`],
      badge: `${distName} • మీ ఊరికి ₹1 కోటి`,
      date: dateTe,
      hook_te: 'మీ ఊరికి ₹1 కోటి!',
      go_number: `${cName} (${c.constituency_no}) • ${c.party}`,
      department: mlaName,
      order_type: 'A) రోడ్లు  B) తాగునీరు  C) పాఠశాలలు',
      amount_display: '₹1 కోటి',
      sub_stat_te: '',
      headline_te: `${cName} ఎమ్మెల్యే ${mlaName}`,
      summary_te: `మీ ${cName} నియోజకవర్గానికి ₹1 కోటి ఇస్తే మొదట ఏ పని చేయాలి? A) రోడ్లు, B) తాగునీరు, C) పాఠశాలలు. మీ ఎమ్మెల్యే ${mlaName} (${c.party}).`,
      cta_te: VOTE_ASK_TE,
      disclaimer: `మూలం: Wikipedia (${c.fetched_at})`,
      source: 'Wikipedia',
      source_url: c.source_url,
      allowed_record: { allowVoteOneCrore: true, constituency_no: c.constituency_no, mla: c.mla_en, mla_te: c.mla_te, party: c.party }
    },
    pendingCursor: {
      district_cursor: {
        ...cursor,
        constituencyIndex: idx + 1 >= cList.length ? 0 : idx + 1,
        districtIndex: idx + 1 >= cList.length ? Number(cursor.districtIndex || 0) + 1 : Number(cursor.districtIndex || 0)
      }
    }
  };
}

/** Thu: Meet your MP (no attached fact — crisp intro only, labeled Wikipedia). */
export function buildMeetMpPayload(district, _fact, dateTe, contentId) {
  const mp = district.mps?.[0];
  if (!mp) return null;
  const distName = district.name_te || district.name_en;
  const mpName = mp.name_te || mp.name_en;
  return {
    content_id: contentId,
    slot: 'meet_mp',
    layout_variant: pickLayoutVariant({ content_id: contentId }),
    district_te: distName,
    city: mp.city || district.name_en,
    bg_queries: [mp.city || district.name_en, `${district.name_en}, Andhra Pradesh`],
    badge: `${distName} • మీ ఎంపీ`,
    date: dateTe,
    hook_te: `నెలకు ₹2,86,000 జీతభత్యాలు + ₹5 కోట్ల MPLADS — ${distName} ఎంపీ!`,
    go_number: `${mp.constituency_en} (${mp.constituency_no}) • ${mp.party}`,
    department: mpName,
    order_type: 'ప్రజా పన్ను & లోక్‌సభ ప్రతినిధి',
    amount_display: '₹2,86,000/నెల',
    sub_stat_te: 'రోజువారీ DA ₹2,500 • MPLADS ₹5 కోట్లు/ఏడాది',
    headline_te: `${mp.constituency_en} ఎంపీ ${mpName} (${mp.party}) — నెలకు ₹2,86,000`,
    summary_te: `భారతదేశ ఎంపీలకు మార్చి 2025 సవరణ ప్రకారం నెలకు ₹2,86,000 స్థిర జీతభత్యాలు, హాజరు సంతకానికి రోజుకు ₹2,500 అలవెన్స్ అందుతుంది. ${distName} లోక్‌సభ ఎంపీగా ${mpName} (${mp.party}) ప్రాతినిధ్యం వహిస్తున్నారు. ఏడాదికి ₹5 కోట్ల MPLADS నిధుల్లో 15% SC, 7.5% ST కోటా తప్పనిసరి.`,
    cta_te: `${ACCOUNTABILITY_CTA_TE} 👇`,
    disclaimer: '',
    source: 'Wikipedia',
    source_url: mp.source_url,
    allowed_record: { mp: mp.name_en, constituency_no: mp.constituency_no, party: mp.party }
  };
}

/** Sat: Meet your MLA (no attached fact — crisp intro only, labeled Wikipedia). */
export function buildMeetMlaPayload(district, cursor, _fact, dateTe, contentId) {
  const cList = district.constituencies || [];
  if (cList.length === 0) return null;
  const idx = Number(cursor.constituencyIndex || 0) % cList.length;
  const c = cList[idx];
  const distName = district.name_te || district.name_en;
  const cName = c.name_te || c.name_en;
  const mlaName = c.mla_te || c.mla_en;
  return {
    content_id: contentId,
    slot: 'meet_mla',
    layout_variant: pickLayoutVariant({ content_id: contentId }),
    district_te: distName,
    city: c.city || c.name_en,
    bg_queries: [c.city || c.name_en, `${c.name_en}, Andhra Pradesh`],
    badge: `${distName} • మీ ఎమ్మెల్యే`,
    date: dateTe,
    hook_te: `నెలకు ₹1,25,000 జీతభత్యాలు + ₹50,000 HRA — ${cName} ఎమ్మెల్యే!`,
    go_number: `${cName} (${c.constituency_no}) • ${c.party}`,
    department: mlaName,
    order_type: 'ప్రజా పన్ను & అసెంబ్లీ ప్రతినిధి',
    amount_display: '₹1,25,000/నెల',
    sub_stat_te: 'అదనపు HRA ₹50,000 • మాజీ ఎమ్మెల్యే పెన్షన్ ₹30,000',
    headline_te: `${cName} ఎమ్మెల్యే ${mlaName} (${c.party}) — నెలకు ₹1,25,000`,
    summary_te: `ఆంధ్రప్రదేశ్ ఎమ్మెల్యేలకు నెలకు సుమారు ₹1,25,000 జీతభత్యాలు, ప్రభుత్వ క్వార్టర్స్ లేకపోతే అదనంగా ₹50,000 HRA అందుతుంది. ${cName} నియోజకవర్గానికి ${mlaName} (${c.party}) ఎమ్మెల్యేగా ప్రాతినిధ్యం వహిస్తున్నారు. మాజీ ఎమ్మెల్యేలకు నెలకు ₹30,000 పెన్షన్, ఉచిత వైద్యం మరియు RTC ప్రయాణ సౌకర్యం ఉంటాయి.`,
    cta_te: `${ACCOUNTABILITY_CTA_TE} 👇`,
    disclaimer: '',
    source: 'Wikipedia',
    source_url: c.source_url,
    allowed_record: { mla: c.mla_en, constituency_no: c.constituency_no, party: c.party }
  };
}

/** Sun: Your village, next (from IG comments; otherwise ask viewers to comment their village). */
export function buildVillageNextPayload(district, dateTe, contentId, req = null) {
  const villageData = req || readJson(VILLAGE_REQ_PATH, { topVillage: '', topCount: 0 });
  const distName = district.name_te || district.name_en;
  if (villageData.topVillage) {
    return {
      content_id: contentId,
      slot: 'village_next',
      village_selected: true,
      district_te: distName,
      city: villageData.topVillage,
      bg_queries: [villageData.topVillage, `${villageData.topVillage}, Andhra Pradesh`, district.name_en],
      badge: `${distName} • మీ గ్రామం`,
      date: dateTe,
      hook_te: 'తదుపరి గ్రామం ఇదే!',
      go_number: distName,
      department: villageData.topVillage,
      order_type: 'కామెంట్లలో ఎక్కువగా అడిగిన గ్రామం',
      amount_display: villageData.topVillage,
      sub_stat_te: `సరిపోలిన అభ్యర్థనలు: ${villageData.topCount}`,
      headline_te: `ఈ వారం ప్రజలు అడిగిన గ్రామం: ${villageData.topVillage}`,
      summary_te: `మీ కామెంట్ల ప్రకారం తదుపరి కవరేజ్ కోసం ${villageData.topVillage} ఎంపికైంది. ఈ ప్రాంతం యొక్క ధృవీకరించిన సమాచారాన్ని త్వరలో అందిస్తాము.`,
      cta_te: VILLAGE_NEXT_WEEK_ASK_TE,
      disclaimer: `మూలం: Wikipedia (${district.fetched_at})`,
      source: 'Wikipedia',
      source_url: district.source_url,
      allowed_record: { village: villageData.topVillage, topCount: villageData.topCount }
    };
  }

  return {
    content_id: contentId,
    slot: 'village_next',
    village_selected: false,
    district_te: distName,
    city: district.name_en,
    bg_queries: [district.name_en, `${district.name_en}, Andhra Pradesh`],
    badge: `${distName} • మీ గ్రామం`,
    date: dateTe,
    hook_te: 'తదుపరి మీ గ్రామం!',
    go_number: distName,
    department: 'ప్రజల అభ్యర్థన',
    order_type: 'మీ గ్రామం పేరు చెప్పండి',
    amount_display: 'కామెంట్ చేయండి',
    sub_stat_te: '',
    headline_te: 'తదుపరి ఏ గ్రామం కావాలి?',
    summary_te: `${distName} జిల్లాలో ఎక్కువ మంది అడిగిన గ్రామాన్ని తదుపరి ఆదివారం కవర్ చేస్తాము.`,
    cta_te: VILLAGE_ASK_TE,
    disclaimer: `మూలం: Wikipedia (${district.fetched_at})`,
    source: 'Wikipedia',
    source_url: district.source_url,
    allowed_record: { district: district.name_en, district_te: distName }
  };
}

/** Plan a single slot (used by both live main() and 14-day dry-run simulation). */
export function planSlot({ slotName, istDate, bank, series, cursor, slotState, insightsState, reelsPerDay, excludedFactIds = new Set() }) {
  const { dateKey, weekday, dateTe } = istDate;
  const usedToday = new Set(slotState.usedDistrictsByDate?.[dateKey] || []);
  const contentId = `${dateKey}:${slotName}`;

  const unusedCount = (bank.facts || []).filter((f) => !f.used && !excludedFactIds.has(f.id)).length;
  if (slotName === '6pm' && reelsPerDay < 3) {
    return { skip: true, reason: `6pm slot skipped (REELS_PER_DAY=${reelsPerDay} < 3).` };
  }

  if (slotName === '1pm' || slotName === '6pm') {
    const fact = pickFact(bank, { avoidDistricts: usedToday, excludedIds: excludedFactIds });
    if (!fact) return { skip: true, reason: `No unused verified fact available for ${slotName}.` };
    const useTf =
      slotName === '1pm'
        ? (insightsState?.preferred_1pm_format === 'true_false' || weekday % 2 === 0)
        : weekday % 2 === 1;
    const factContentId = `${dateKey}:${slotName}:${fact.id}`;
    return {
      skip: false,
      payload: buildFactPayload(fact, slotName, dateTe, factContentId, useTf),
      pending: {
        factId: fact.id,
        dateKey,
        district: fact.district
      }
    };
  }

  // 8pm daily series
  const seriesName = EIGHT_PM_SERIES_BY_DAY[weekday];
  const distIdx = (Number(slotState.lastDistrictIndex ?? -1) + 1) % series.districts.length;
  const district = series.districts[distIdx] || series.districts[0];

  if (seriesName === 'surprising_fact') {
    const fact = pickFact(bank, { avoidDistricts: usedToday, preferredDistrict: district.name_en, excludedIds: excludedFactIds });
    if (!fact) return { skip: true, reason: 'No unused verified fact for Mon surprising_fact.' };
    return {
      skip: false,
      payload: buildFactPayload(fact, 'surprising_fact', dateTe, `${dateKey}:surprising_fact:${fact.id}`, false),
      pending: { factId: fact.id, dateKey, district: fact.district, lastDistrictIndex: distIdx }
    };
  }

  if (seriesName === 'district_record') {
    const rec = pickFact(bank, { avoidDistricts: usedToday, requireRecord: true, excludedIds: excludedFactIds });
    if (!rec) return { skip: true, reason: 'No 2-source verified record claim available for Tue district_record.' };
    return {
      skip: false,
      payload: buildFactPayload(rec, 'district_record', dateTe, `${dateKey}:district_record:${rec.id}`, false, `${rec.district} • రికార్డు`),
      pending: { factId: rec.id, dateKey, district: rec.district, lastDistrictIndex: distIdx }
    };
  }

  if (seriesName === 'mla_vote') {
    const built = buildMlaVotePayload(district, cursor, dateTe, contentId);
    if (!built) return { skip: true, reason: `No constituency data for ${district.name_en}.` };
    return {
      skip: false,
      payload: built.payload,
      pending: { ...built.pendingCursor, dateKey, district: district.name_en, lastDistrictIndex: distIdx }
    };
  }

  if (seriesName === 'meet_mp') {
    const payload = buildMeetMpPayload(district, null, dateTe, contentId);
    if (!payload) return { skip: true, reason: `No MP entry for ${district.name_en}.` };
    return {
      skip: false,
      payload,
      pending: { dateKey, district: district.name_en, lastDistrictIndex: distIdx }
    };
  }

  if (seriesName === 'town_receipt') {
    const verifiedWorks = (district.works || []).filter((w) => validateSourceRecord(w).ok);
    if (verifiedWorks.length === 0) {
      // Fall back to a completely normal fact reel (no mention of funds or work stage on narration OR slides)
      const fact = pickFact(bank, { avoidDistricts: usedToday, preferredDistrict: district.name_en, excludedIds: excludedFactIds });
      if (!fact) return { skip: true, reason: 'No verified works or fallback fact for Fri town_receipt.' };
      return {
        skip: false,
        payload: buildFactPayload(fact, 'surprising_fact', dateTe, contentId, false),
        pending: { factId: fact.id, dateKey, district: fact.district, lastDistrictIndex: distIdx }
      };
    }
    const w = verifiedWorks[0];
    return {
      skip: false,
      payload: {
        content_id: contentId,
        slot: 'town_receipt',
        city: w.city || district.name_en,
        bg_queries: [w.city || district.name_en],
        badge: `${district.name_te || district.name_en} • టౌన్ రిసీట్`,
        date: dateTe,
        hook_te: 'ఇది మీ ఊరి లెక్క!',
        go_number: w.source_date,
        department: w.constituency_te || district.name_te || district.name_en,
        order_type: 'మంజూరైన మొత్తం',
        amount_display: w.amount || '',
        sub_stat_te: w.status || '',
        headline_te: w.title,
        summary_te: `${w.title}. మొత్తం: ${w.amount || ''}. తేదీ: ${w.source_date}.`,
        cta_te: 'ఈ పని మీ ప్రాంతంలో ఏ దశలో ఉంది? కామెంట్ చేయండి — @publicpunch90 ను ఫాలో అవ్వండి.',
        disclaimer: `మూలం: ${w.source_url} (${w.source_date})`,
        source: 'AP GOIR / eSAKSHI',
        source_url: w.source_url,
        works: [w],
        allowed_record: w
      },
      pending: { dateKey, district: district.name_en, lastDistrictIndex: distIdx }
    };
  }

  if (seriesName === 'meet_mla') {
    const payload = buildMeetMlaPayload(district, cursor, null, dateTe, contentId);
    if (!payload) return { skip: true, reason: `No MLA entry for ${district.name_en}.` };
    return {
      skip: false,
      payload,
      pending: { dateKey, district: district.name_en, lastDistrictIndex: distIdx }
    };
  }

  if (seriesName === 'village_next') {
    return {
      skip: false,
      payload: buildVillageNextPayload(district, dateTe, contentId),
      pending: { dateKey, district: district.name_en, lastDistrictIndex: distIdx }
    };
  }

  return { skip: true, reason: `No series mapped for weekday=${weekday} (unused facts: ${unusedCount}).` };
}

function getArgSlot() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--slot' && args[i + 1]) return args[i + 1].trim().toLowerCase();
    if (args[i].startsWith('--slot=')) return args[i].slice('--slot='.length).trim().toLowerCase();
  }
  return (process.env.SLOT || '8pm').trim().toLowerCase();
}

async function main() {
  fs.rmSync(LATEST_GO_PATH, { force: true });
  fs.rmSync(PENDING_STATE_PATH, { force: true });
  fs.rmSync(BG_JPG_PATH, { force: true });
  fs.rmSync(BG_PNG_PATH, { force: true });

  const slotName = getArgSlot();
  const istDate = getIstDateParts();
  const mlaQueue = readJson(MLA_QUEUE_PATH, []);
  const mlaCursor = readJson(MLA_CURSOR_PATH, { nextIndex: 0 });
  const hasUnpostedMla = Array.isArray(mlaQueue) && Number(mlaCursor.nextIndex || 0) < mlaQueue.length;

  // Finish unposted mla_queue.json episodes first in the 8pm slot
  if (slotName === '8pm' && hasUnpostedMla) {
    console.log(`Unposted mla_queue.json episodes remain (${mlaCursor.nextIndex}/${mlaQueue.length}); building MLA queue episode.`);
    const res = spawnSync(process.execPath, ['scripts/fetch_rep_episode.mjs', '--role', 'mla', '--dry-run'], {
      stdio: 'inherit'
    });
    if (res.status !== 0) {
      await sendOpsAlert(`❌ Public Punch: MLA queue fetch failed (exit ${res.status}).`);
      process.exit(res.status || 1);
    }
    if (fs.existsSync(LATEST_GO_PATH)) {
      const payload = JSON.parse(fs.readFileSync(LATEST_GO_PATH, 'utf-8'));
      const epNum = payload.episode || Number(mlaCursor.nextIndex || 0) + 1;
      const slug = String(payload.name_en || istDate.dateKey)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      payload.content_id = `mla_queue:${epNum}:${slug}`;
      fs.writeFileSync(LATEST_GO_PATH, `${JSON.stringify(payload, null, 2)}\n`);
      // Pending cursor advances ONLY after successful publish
      fs.writeFileSync(
        PENDING_STATE_PATH,
        `${JSON.stringify({ mla_cursor: { nextIndex: Number(mlaCursor.nextIndex || 0) + 1 }, dateKey: istDate.dateKey, district: 'Kurnool' }, null, 2)}\n`
      );
      writeGitHubOutputs({ series: 'mla_queue', has_content: 'true' });
      return;
    }
  }

  const bank = readJson(FACT_BANK_PATH, { facts: [] });
  const series = readJson(SERIES_PATH, { districts: [] });
  const cursor = readJson(CURSOR_PATH, { districtIndex: 0, constituencyIndex: 0 });
  const slotState = readJson(SLOT_STATE_PATH, { usedDistrictsByDate: {}, lastDistrictIndex: -1 });
  const insightsState = readJson(INSIGHTS_PATH, { effective_reels_per_day: 2, preferred_1pm_format: 'fact' });
  const unusedCount = (bank.facts || []).filter((f) => !f.used).length;
  const reelsPerDay = getEffectiveReelsPerDay(insightsState, unusedCount);

  const result = planSlot({ slotName, istDate, bank, series, cursor, slotState, insightsState, reelsPerDay });
  if (result.skip) {
    console.log(`Skipping slot "${slotName}": ${result.reason}`);
    await sendOpsAlert(`ℹ️ Public Punch skipped "${slotName}": ${result.reason}`);
    writeGitHubOutputs({ series: slotName, has_content: 'false' });
    return;
  }

  const payload = result.payload;
  const bgMeta = await fetchStrictBackgroundImage(payload.bg_queries, BG_JPG_PATH);
  payload.bg_checked = true;
  payload.has_bg_photo = Boolean(bgMeta);
  payload.bg_credit = bgMeta?.credit || '';
  payload.bg_author = bgMeta?.author || '';
  payload.bg_license = bgMeta?.license || '';

  fs.writeFileSync(LATEST_GO_PATH, `${JSON.stringify(payload, null, 2)}\n`);
  fs.writeFileSync(PENDING_STATE_PATH, `${JSON.stringify(result.pending || {}, null, 2)}\n`);
  console.log(`Built slot="${slotName}" (${payload.slot}, content_id=${payload.content_id}) -> ${LATEST_GO_PATH}`);
  writeGitHubOutputs({ series: payload.slot, has_content: 'true' });
}

if (process.argv[1]?.endsWith('collect_district.mjs')) {
  await main();
}
