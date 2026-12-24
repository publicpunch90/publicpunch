import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { validateTeluguMajority, validatePureTeluguScript } from './lib/validator.mjs';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';
const SERIES_PATH = path.resolve('data/district_series.json');
const FACT_BANK_PATH = path.resolve('data/fact_bank.json');
const TARGET_GOOD_FACTS = 90;
const MIN_UNUSED_FACTS = 60;
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];

export const DISTRICT_TE = Object.freeze({
  Kurnool: 'కర్నూలు',
  Nandyal: 'నంద్యాల',
  Anantapur: 'అనంతపురం',
  'Sri Sathya Sai': 'శ్రీ సత్యసాయి',
  'YSR Kadapa': 'వైఎస్ఆర్ కడప',
  Annamayya: 'అన్నమయ్య',
  Chittoor: 'చిత్తూరు',
  Tirupati: 'తిరుపతి',
  Nellore: 'నెల్లూరు',
  Prakasam: 'ప్రకాశం',
  Bapatla: 'బాపట్ల',
  Guntur: 'గుంటూరు',
  Palnadu: 'పల్నాడు',
  Krishna: 'కృష్ణా',
  NTR: 'ఎన్టీఆర్',
  Eluru: 'ఏలూరు',
  'West Godavari': 'పశ్చిమ గోదావరి',
  Konaseema: 'కోనసీమ',
  'East Godavari': 'తూర్పు గోదావరి',
  Kakinada: 'కాకినాడ',
  'Alluri Sitharama Raju': 'అల్లూరి సీతారామ రాజు',
  Anakapalli: 'అనకాపల్లి',
  Visakhapatnam: 'విశాఖపట్నం',
  Vizianagaram: 'విజయనగరం',
  'Parvathipuram Manyam': 'పార్వతీపురం మన్యం',
  Srikakulam: 'శ్రీకాకుళం'
});

// Topics strictly excluded from the Fact Bank
export const SENSITIVE_FACT_RE =
  /\b(politic\w*|election\w*|minister\w*|chief minister|mla|mp\b|tdp|ysrcp|bjp|jsp|congress|party|vote\w*|riot\w*|communal|dispute\w*|demolish\w*|caste\w*|murder|crime|arrest\w*|jail|police|scam|corrupt\w*|protest\w*|strike|controvers\w*|assassinat\w*)\b/i;

// Dull Wikipedia boilerplate definitions, headquarters, population, coordinates
export const DULL_FACT_RE =
  /\b(is a (?:village|town|city|mandal|district|municipality|municipal corporation|assembly constituency|lok sabha constituency|gram panchayat|census town|suburb|neighbourhood|neighborhood|hamlet)|headquarters of|administrative headquarters|had a population of|as of the \d{4} census|census of india|square kilometres|sq mi|located at \d+|elevation of|average elevation|pin code|postal code|std code|it is bounded by|shares its border|lies between \d+|coordinates|literacy rate|sex ratio)\b/i;

export const RECORD_CLAIM_RE = /\b(biggest|largest|oldest|first|only|longest|highest|tallest|deepest)\b/i;

const SURPRISE_KEYWORDS_RE =
  /\b(geographical indication|\bgi\b|unique|famous|renowned|ancient|century|cave|caves|fort|submarine|shipyard|longest|largest|oldest|first|only|highest|waterfall|bird sanctuary|buddhist|stupa|toy|veena|handloom|saree|chilli|coffee|cattle|gorge|canyon|sun temple|monolith|pillar|hanging|museum|steel|port|harbour|island|lake)\b/i;

const CATEGORY_PATTERNS = [
  ['food', /\b(cuisine|dish|sweet|pickle|rice|mango|biryani|laddu|putharekulu|coffee|chili|chilli|turmeric|gongura|avakai|cattle|breed)\b/i],
  ['gi_craft', /\b(geographical indication|handloom|saree|sari|toy|kondapalli|etikoppaka|kalamkari|bobbili|veena|craft|weave|silk|lace|brass)\b/i],
  ['fort_heritage', /\b(fort|buruju|caves|buddhist|stupa|dynasty|century|monument|heritage|palace|museum|rock garden|architecture|gorge|canyon)\b/i],
  ['river_nature', /\b(river|krishna|godavari|tungabhadra|penna|waterfall|hills|ghats|valley|lake|pulicat|kolleru|sanctuary|forest|beach|coast)\b/i],
  ['industry', /\b(port|harbour|harbor|shipyard|steel|plant|refinery|industry|industrial|airport|pharmaceutical|aquaculture|submarine|rail\w*)\b/i],
  ['temple', /\b(temple|shrine|pilgrim|kumbham|gopuram|tirumala|srisailam|simhachalam|kanaka durga|mantralayam|arasavalli|srikurmam)\b/i]
];

const EXTRA_TOPIC_SEEDS = [
  ['Kurnool', 'Konda Reddy Fort'],
  ['Kurnool', 'Orvakal'],
  ['Nandyal', 'Srisailam'],
  ['Nandyal', 'Belum Caves'],
  ['Nandyal', 'Ahobilam'],
  ['Anantapur', 'Lepakshi'],
  ['Anantapur', 'Gooty Fort'],
  ['Sri Sathya Sai', 'Puttaparthi'],
  ['Sri Sathya Sai', 'Penukonda'],
  ['YSR Kadapa', 'Gandikota'],
  ['YSR Kadapa', 'Siddavatam Fort'],
  ['Annamayya', 'Horsley Hills'],
  ['Chittoor', 'Chandragiri Fort'],
  ['Tirupati', 'Pulicat Lake'],
  ['Tirupati', 'Sriharikota'],
  ['Nellore', 'Udayagiri, Nellore district'],
  ['Prakasam', 'Ongole cattle'],
  ['Bapatla', 'Chirala'],
  ['Guntur', 'Amaravati Buddhist stupa'],
  ['Guntur', 'Guntur chilli'],
  ['Guntur', 'Mangalagiri'],
  ['Palnadu', 'Nagarjuna Sagar Dam'],
  ['Palnadu', 'Ethipothala Falls'],
  ['Krishna', 'Machilipatnam'],
  ['Krishna', 'Kondapalli Toys'],
  ['Krishna', 'Kondapalli Fort'],
  ['NTR', 'Prakasam Barrage'],
  ['NTR', 'Undavalli Caves'],
  ['NTR', 'Bhavani Island'],
  ['Eluru', 'Kolleru Lake'],
  ['West Godavari', 'Narasapuram'],
  ['West Godavari', 'Bhimavaram'],
  ['Konaseema', 'Atreyapuram'],
  ['East Godavari', 'Godavari Bridge'],
  ['East Godavari', 'Rajahmundry'],
  ['Kakinada', 'Coringa Wildlife Sanctuary'],
  ['Kakinada', 'Hope Island, India'],
  ['Alluri Sitharama Raju', 'Araku Valley'],
  ['Alluri Sitharama Raju', 'Borra Caves'],
  ['Alluri Sitharama Raju', 'Araku coffee'],
  ['Anakapalli', 'Etikoppaka'],
  ['Anakapalli', 'Bojjannakonda'],
  ['Visakhapatnam', 'Visakhapatnam Port'],
  ['Visakhapatnam', 'INS Kurusura (S20)'],
  ['Visakhapatnam', 'TU 142 Aircraft Museum'],
  ['Visakhapatnam', 'Rishikonda Beach'],
  ['Vizianagaram', 'Bobbili Veena'],
  ['Vizianagaram', 'Vizianagaram Fort'],
  ['Parvathipuram Manyam', 'Thotapalli'],
  ['Srikakulam', 'Arasavalli Sun Temple'],
  ['Srikakulam', 'Srikurmam'],
  ['Srikakulam', 'Ponduru']
];

export function classifyFactCategory(sentence = '') {
  for (const [cat, re] of CATEGORY_PATTERNS) {
    if (re.test(sentence)) return cat;
  }
  return 'history';
}

export function isDullFactSentence(sentence = '') {
  return DULL_FACT_RE.test(String(sentence || ''));
}

export function isCleanFactSentence(sentence = '') {
  const s = String(sentence || '').trim();
  if (s.length < 45 || s.length > 260) return false;
  if (SENSITIVE_FACT_RE.test(s)) return false;
  if (isDullFactSentence(s)) return false;
  return true;
}

/** Skip facts whose text explicitly mentions belonging to a different AP district. */
export function hasDistrictConflict(sentence, targetDistrict, allDistrictNames = []) {
  const lower = String(sentence || '').toLowerCase();
  const targetLower = String(targetDistrict || '').toLowerCase();
  for (const other of allDistrictNames) {
    const oLower = String(other || '').toLowerCase();
    if (!oLower || oLower === targetLower) continue;
    const re = new RegExp(`\\bin\\s+${oLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+district\\b`, 'i');
    if (re.test(lower)) return true;
  }
  return false;
}

/** Score a clean fact for audience surprise/engagement (0..100). */
export function scoreSurprise(sentence = '', category = 'history') {
  let score = 40;
  const s = String(sentence || '');
  const matches = s.match(new RegExp(SURPRISE_KEYWORDS_RE.source, 'gi')) || [];
  score += Math.min(35, matches.length * 10);
  if (RECORD_CLAIM_RE.test(s)) score += 15;
  if (['gi_craft', 'food', 'fort_heritage'].includes(category)) score += 10;
  if (/\d{3,4}/.test(s)) score += 5;
  return Math.min(100, score);
}

/** Verify the supporting sentence literally exists on the fetched page text. */
export function verifySupportingSentence(sentence, pageExtract) {
  const norm = (str) => String(str || '').replace(/\s+/g, ' ').trim();
  return norm(pageExtract).includes(norm(sentence)) && isCleanFactSentence(sentence);
}

/** Verify a record claim has at least two independent source URLs. */
export function hasTwoIndependentSources(primaryUrl, secondaryUrl) {
  if (!primaryUrl || !secondaryUrl) return false;
  try {
    return new URL(primaryUrl).hostname !== new URL(secondaryUrl).hostname;
  } catch {
    return false;
  }
}

/**
 * Fetch Wikidata entity JSON and confirm its label/description/claims actually corroborate the claim.
 * Returns { confirmed: boolean, url: string }.
 */
export async function verifySecondSourceConfirmsClaim(sentence, wikibaseItem) {
  if (!wikibaseItem) return { confirmed: false, url: '' };
  const url = `https://www.wikidata.org/wiki/${wikibaseItem}`;
  try {
    const res = await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${wikibaseItem}.json`, {
      headers: { 'User-Agent': USER_AGENT }
    });
    if (!res.ok) return { confirmed: false, url };
    const data = await res.json();
    const entity = data?.entities?.[wikibaseItem];
    const label = entity?.labels?.en?.value || '';
    const desc = entity?.descriptions?.en?.value || '';
    const combined = `${label} ${desc}`.toLowerCase();
    const claimTokens = (String(sentence || '').toLowerCase().match(new RegExp(RECORD_CLAIM_RE.source, 'g')) || []);
    const confirmed = claimTokens.some((tok) => combined.includes(tok));
    return { confirmed, url };
  } catch {
    return { confirmed: false, url };
  }
}

/**
 * Build a TRUE or FALSE Telugu variant strictly from a translated Telugu fact.
 * Returns null for FALSE if the district name does not literally appear in fact_te or text doesn't change.
 */
export function buildTrueFalseVariant(fact, allDistricts, makeFalse) {
  const distTe = DISTRICT_TE[fact.district] || fact.district;
  const baseTe = String(fact.fact_te || '').trim();
  if (!baseTe || !validatePureTeluguScript(baseTe, 'fact_te').ok || !validateTeluguMajority(baseTe, 'fact_te').ok) return null;

  if (!makeFalse) {
    return {
      statement_te: baseTe,
      is_true: true,
      answer_te: 'నిజం!',
      explanation_te: `${distTe} జిల్లా గురించిన ఈ విషయం నిజమే. మూలం: ${fact.source_label}.`
    };
  }

  // Only create a FALSE variant when the Telugu district name REALLY appears in the sentence
  if (!baseTe.includes(distTe)) return null;
  const otherEn = allDistricts.find((d) => d !== fact.district && DISTRICT_TE[d] && DISTRICT_TE[d] !== distTe);
  if (!otherEn) return null;
  const otherTe = DISTRICT_TE[otherEn];
  const swapped = baseTe.replace(distTe, otherTe);
  if (swapped === baseTe) return null;

  return {
    statement_te: swapped,
    swapped_district_te: otherTe,
    is_true: false,
    answer_te: 'అబద్ధం!',
    explanation_te: `ఇది ${otherTe} జిల్లా కాదు — సరైన సమాధానం ${distTe} జిల్లా.`
  };
}

function loadFactBank() {
  try {
    if (!fs.existsSync(FACT_BANK_PATH)) return { facts: [], updated_at: '' };
    return JSON.parse(fs.readFileSync(FACT_BANK_PATH, 'utf-8'));
  } catch {
    return { facts: [], updated_at: '' };
  }
}

async function fetchWikiFullExtract(title) {
  try {
    const [sumRes, extRes] = await Promise.all([
      fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
        headers: { 'User-Agent': USER_AGENT }
      }),
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&redirects=1&titles=${encodeURIComponent(title)}&prop=extracts&explaintext=1&exchars=4500&format=json`,
        { headers: { 'User-Agent': USER_AGENT } }
      )
    ]);
    if (!sumRes.ok) return null;
    const sumData = await sumRes.json();
    if (!sumData?.extract || sumData.type === 'disambiguation') return null;

    let fullExtract = sumData.extract;
    if (extRes.ok) {
      const extData = await extRes.json();
      const page = Object.values(extData?.query?.pages || {})[0];
      if (page?.extract && page.extract.length > fullExtract.length) {
        fullExtract = page.extract;
      }
    }

    const wikibaseItem = sumData.wikibase_item || '';
    return {
      title: sumData.title || title,
      extract: fullExtract,
      sourceUrl: sumData.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      wikibaseItem
    };
  } catch {
    return null;
  }
}

/** Translate verified English sentence into pure Telugu via Gemini with retry/fallback. Returns null on failure (never returns English). */
async function translateAndVerifyWithGemini(sentence, district, town, apiKey) {
  if (!apiKey) return null;
  const distTe = DISTRICT_TE[district] || district;
  const prompt = [
    'Translate this single verified English sentence into crisp, natural, engaging Telugu.',
    `Use Telugu district name "${distTe}" when referring to "${district}" district.`,
    'Rules: Do NOT add any new names, numbers, dates, or superlatives. Output 100% pure Telugu script (Unicode U+0C00-U+0C7F); only short proper names and digits allowed.',
    'Return ONLY JSON: { "fact_te": "...", "numbers_match": true, "names_match": true }',
    `District: ${district} (${distTe}), Topic: ${town}`,
    `Sentence: ${sentence}`
  ].join('\n');

  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 }
  });

  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        });
        if (!res.ok) {
          if ([429, 500, 503].includes(res.status)) {
            await new Promise((r) => setTimeout(r, 2000 * attempt));
            continue;
          }
          break;
        }
        const payload = await res.json();
        const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!raw) break;
        const parsed = JSON.parse(raw);
        const te = String(parsed.fact_te || '').trim();
        if (parsed.numbers_match !== true || parsed.names_match !== true) return null;
        if (!validatePureTeluguScript(te, 'fact_te').ok || !validateTeluguMajority(te, 'fact_te').ok) return null;
        return te;
      } catch {
        // try next attempt/model
      }
    }
  }
  return null;
}

/** Batch translate up to 12 verified English sentences into pure Telugu in a single Gemini call. */
async function batchTranslateWithGemini(items, apiKey) {
  if (!apiKey || items.length === 0) return new Map();
  const inputList = items.map((it) => ({
    id: it.id,
    district: it.district,
    district_te: DISTRICT_TE[it.district] || it.district,
    topic: it.town,
    sentence: it.sentence
  }));
  const prompt = [
    'Translate each verified English sentence into crisp, natural, engaging Telugu.',
    'Use the provided district_te whenever the English district name appears.',
    'Rules: Do NOT add any new names, numbers, dates, or superlatives. Output 100% pure Telugu script (Unicode U+0C00-U+0C7F); only short proper names and digits allowed.',
    'Return ONLY a JSON array of objects: [{ "id": "...", "fact_te": "...", "numbers_match": true, "names_match": true }]',
    JSON.stringify(inputList)
  ].join('\n');

  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 }
  });

  const out = new Map();
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        });
        if (!res.ok) {
          if ([429, 500, 503].includes(res.status)) {
            await new Promise((r) => setTimeout(r, 2000 * attempt));
            continue;
          }
          break;
        }
        const payload = await res.json();
        const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!raw) break;
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) break;
        for (const row of arr) {
          const te = String(row?.fact_te || '').trim();
          if (
            row?.id &&
            row.numbers_match === true &&
            row.names_match === true &&
            validatePureTeluguScript(te, 'fact_te').ok &&
            validateTeluguMajority(te, 'fact_te').ok
          ) {
            out.set(row.id, te);
          }
        }
        return out;
      } catch {
        // try next attempt/model
      }
    }
  }
  return out;
}

async function main() {
  const series = JSON.parse(fs.readFileSync(SERIES_PATH, 'utf-8'));
  const allDistrictNames = series.districts.map((d) => d.name_en);
  const bank = loadFactBank();
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const today = new Date().toISOString().slice(0, 10);

  // Step 1: Filter existing facts (drop dull / sensitive / district-conflicting)
  const kept = [];
  const needTranslation = [];
  const existingIds = new Set();

  for (const fact of bank.facts || []) {
    const srcSentence = fact.supporting_sentence || fact.fact_en;
    if (!isCleanFactSentence(srcSentence)) continue;
    if (hasDistrictConflict(srcSentence, fact.district, allDistrictNames)) continue;
    const cat = classifyFactCategory(srcSentence);
    const cleaned = {
      ...fact,
      district_te: DISTRICT_TE[fact.district] || fact.district,
      category: cat,
      surprise_score: scoreSurprise(srcSentence, cat)
    };
    existingIds.add(cleaned.id);
    if (validateTeluguMajority(cleaned.fact_te || '', 'fact_te').ok) {
      cleaned.true_false_variant = buildTrueFalseVariant(cleaned, allDistrictNames, kept.length % 2 === 1);
      kept.push(cleaned);
    } else if (apiKey) {
      needTranslation.push({ base: cleaned, id: cleaned.id, district: cleaned.district, town: cleaned.town, sentence: srcSentence });
    }
  }

  // Step 2: Gather additional clean candidates from expanded Wikipedia sections if below TARGET_GOOD_FACTS
  let potentialCount = kept.length + needTranslation.length;
  if (apiKey && potentialCount < TARGET_GOOD_FACTS + 20) {
    const targets = [
      ...EXTRA_TOPIC_SEEDS.map(([district, topic]) => ({ district, topic })),
      ...series.districts.map((d) => ({ district: d.name_en, topic: `${d.name_en} district` }))
    ];
    for (const { district, topic } of targets) {
      if (potentialCount >= TARGET_GOOD_FACTS + 30) break;
      const page = await fetchWikiFullExtract(topic);
      if (!page) continue;

      const sentences = page.extract
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => isCleanFactSentence(s) && !hasDistrictConflict(s, district, allDistrictNames))
        .sort((a, b) => scoreSurprise(b, classifyFactCategory(b)) - scoreSurprise(a, classifyFactCategory(a)));

      for (const sentence of sentences.slice(0, 4)) {
        if (potentialCount >= TARGET_GOOD_FACTS + 30) break;
        if (!verifySupportingSentence(sentence, page.extract)) continue;
        const id = crypto.createHash('sha256').update(`${district}|${sentence}`).digest('hex').slice(0, 12);
        if (existingIds.has(id)) continue;

        let isRecord = RECORD_CLAIM_RE.test(sentence);
        let secondaryUrl = '';
        if (isRecord) {
          const check = await verifySecondSourceConfirmsClaim(sentence, page.wikibaseItem);
          if (check.confirmed && hasTwoIndependentSources(page.sourceUrl, check.url)) {
            secondaryUrl = check.url;
          } else {
            isRecord = false;
          }
        }

        const cat = classifyFactCategory(sentence);
        const base = {
          id,
          district,
          district_te: DISTRICT_TE[district] || district,
          town: page.title,
          category: cat,
          surprise_score: scoreSurprise(sentence, cat),
          fact_en: sentence,
          fact_te: '',
          supporting_sentence: sentence,
          source_url: page.sourceUrl,
          secondary_source_url: secondaryUrl,
          source_label: secondaryUrl ? 'Wikipedia + Wikidata' : 'Wikipedia',
          is_record_claim: isRecord,
          used: false,
          fetched_at: today
        };
        existingIds.add(id);
        needTranslation.push({ base, id, district, town: page.title, sentence });
        potentialCount++;
      }
    }
  }

  // Sort candidates by highest surprise first before translating
  needTranslation.sort((a, b) => (b.base.surprise_score || 0) - (a.base.surprise_score || 0));

  // Step 3: Batch-translate in groups of 12 (never saves English as fact_te!)
  let translated = 0;
  for (let i = 0; i < needTranslation.length; i += 12) {
    if (kept.filter((f) => !f.used).length >= TARGET_GOOD_FACTS) break;
    const chunk = needTranslation.slice(i, i + 12);
    const results = await batchTranslateWithGemini(chunk, apiKey);
    for (const item of chunk) {
      const te = results.get(item.id);
      if (!te) continue;
      item.base.fact_te = te;
      item.base.true_false_variant = buildTrueFalseVariant(item.base, allDistrictNames, kept.length % 2 === 1);
      kept.push(item.base);
      translated++;
    }
    console.log(`Batch ${Math.floor(i / 12) + 1}: translated=${results.size}/${chunk.length}, total_clean_telugu=${kept.length}`);
  }

  // Sort best / highest-surprise unused facts first
  kept.sort((a, b) => (b.surprise_score || 0) - (a.surprise_score || 0));

  const outBank = { updated_at: new Date().toISOString(), facts: kept };
  fs.mkdirSync(path.dirname(FACT_BANK_PATH), { recursive: true });
  fs.writeFileSync(FACT_BANK_PATH, `${JSON.stringify(outBank, null, 2)}\n`);

  const finalUnused = kept.filter((f) => !f.used).length;
  const tfFalse = kept.filter((f) => f.true_false_variant?.is_true === false).length;
  console.log(
    `Fact Bank ready: translated=${translated}, unused=${finalUnused}, total=${kept.length}, valid_false_variants=${tfFalse}.`
  );

  if (finalUnused < MIN_UNUSED_FACTS) {
    await sendOpsAlert(
      `⚠️ Public Punch Fact Bank low: ${finalUnused} clean Telugu unused facts (target: ${TARGET_GOOD_FACTS}, alert floor: ${MIN_UNUSED_FACTS}).`
    );
  }
}

if (process.argv[1]?.endsWith('collect_facts.mjs')) {
  await main();
}
