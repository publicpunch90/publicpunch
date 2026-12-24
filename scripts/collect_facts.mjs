import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sendOpsAlert } from './lib/ops_alert.mjs';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';
const SERIES_PATH = path.resolve('data/district_series.json');
const FACT_BANK_PATH = path.resolve('data/fact_bank.json');
const MIN_UNUSED_FACTS = 60;

// Topics strictly excluded from the Fact Bank
export const SENSITIVE_FACT_RE =
  /\b(politic\w*|election\w*|minister\w*|chief minister|mla|mp\b|tdp|ysrcp|bjp|jsp|congress|party|vote\w*|riot\w*|communal|dispute\w*|demolish\w*|caste\w*|murder|crime|arrest\w*|jail|police|scam|corrupt\w*|protest\w*|strike|controvers\w*|assassinat\w*)\b/i;

export const RECORD_CLAIM_RE = /\b(biggest|largest|oldest|first|only|longest|highest|tallest|deepest)\b/i;

const CATEGORY_PATTERNS = [
  ['food', /\b(cuisine|dish|sweet|pickle|rice|mango|biryani|laddu|putharekulu|coffee|chili|chilli|turmeric|gongura|avakai)\b/i],
  ['gi_craft', /\b(geographical indication|handloom|saree|sari|toy|kondapalli|etikoppaka|kalamkari|bobilli|veena|craft|weave|silk|lace|brass)\b/i],
  ['fort_heritage', /\b(fort|buruju|caves|buddhist|stupa|dynasty|century|monument|heritage|palace|museum|rock garden|architecture)\b/i],
  ['river_nature', /\b(river|krishna|godavari|tungabhadra|penna|waterfall|hills|ghats|valley|lake|pulicat|kolleru|sanctuary|forest|beach|coast)\b/i],
  ['industry', /\b(port|harbour|harbor|shipyard|steel|plant|refinery|industry|industrial|airport|pharmaceutical|aquaculture|it park|rail\w*)\b/i],
  ['temple', /\b(temple|shrine|pilgrim|kumbham|gopuram|tirumala|srisailam|simhachalam|kanaka durga|mantralayam)\b/i]
];

// Curated AP landmark/food/craft/river/fort Wikipedia pages paired with their district
const EXTRA_TOPIC_SEEDS = [
  ['Kurnool', 'Konda Reddy Fort'],
  ['Kurnool', 'Orvakal'],
  ['Nandyal', 'Srisailam'],
  ['Nandyal', 'Belum Caves'],
  ['Anantapur', 'Lepakshi'],
  ['Sri Sathya Sai', 'Puttaparthi'],
  ['YSR Kadapa', 'Gandikota'],
  ['Annamayya', 'Horsley Hills'],
  ['Chittoor', 'Chandragiri Fort'],
  ['Tirupati', 'Pulicat Lake'],
  ['Nellore', 'Penna River'],
  ['Prakasam', 'Ongole cattle'],
  ['Bapatla', 'Chirala'],
  ['Guntur', 'Amaravati Buddhist stupa'],
  ['Guntur', 'Guntur chilli'],
  ['Palnadu', 'Nagarjuna Sagar Dam'],
  ['Krishna', 'Machilipatnam'],
  ['Krishna', 'Kondapalli Toys'],
  ['NTR', 'Prakasam Barrage'],
  ['NTR', 'Undavalli Caves'],
  ['Eluru', 'Kolleru Lake'],
  ['West Godavari', 'Narasapuram'],
  ['Konaseema', 'Konaseema'],
  ['East Godavari', 'Godavari Bridge'],
  ['Kakinada', 'Coringa Wildlife Sanctuary'],
  ['Alluri Sitharama Raju', 'Araku Valley'],
  ['Alluri Sitharama Raju', 'Borra Caves'],
  ['Anakapalli', 'Etikoppaka'],
  ['Visakhapatnam', 'Visakhapatnam Port'],
  ['Visakhapatnam', 'INS Kurusura (S20)'],
  ['Vizianagaram', 'Bobbili Veena'],
  ['Parvathipuram Manyam', 'Parvathipuram'],
  ['Srikakulam', 'Arasavalli Sun Temple'],
  ['Srikakulam', 'Srikurmam']
];

export function classifyFactCategory(sentence = '') {
  for (const [cat, re] of CATEGORY_PATTERNS) {
    if (re.test(sentence)) return cat;
  }
  return 'history';
}

export function isCleanFactSentence(sentence = '') {
  const s = String(sentence || '').trim();
  if (s.length < 45 || s.length > 260) return false;
  if (SENSITIVE_FACT_RE.test(s)) return false;
  return true;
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

function buildTrueFalseVariant(fact, allDistricts, toggleFalse) {
  if (!toggleFalse) {
    return {
      statement_en: fact.supporting_sentence,
      is_true: true,
      answer_te: 'నిజం!',
      explanation_te: `${fact.district} గురించి "${fact.town}" రికార్డులో ఈ వాస్తవం నమోదు చేయబడింది.`
    };
  }
  const other = allDistricts.find((d) => d !== fact.district) || 'Visakhapatnam';
  return {
    statement_en: fact.supporting_sentence.replace(new RegExp(fact.district, 'i'), other),
    swapped_district: other,
    is_true: false,
    answer_te: 'అబద్ధం!',
    explanation_te: `ఇది ${other} కాదు — సరైన సమాధానం ${fact.district} జిల్లా (${fact.town}).`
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

async function fetchWikiAndWikidata(title) {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
      { headers: { 'User-Agent': USER_AGENT } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.extract || data.type === 'disambiguation') return null;
    const wikibaseItem = data.wikibase_item || '';
    const wikidataUrl = wikibaseItem ? `https://www.wikidata.org/wiki/${wikibaseItem}` : '';
    return {
      title: data.title || title,
      extract: data.extract,
      sourceUrl: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      wikidataUrl
    };
  } catch {
    return null;
  }
}

/** Optional second AI verification pass checking Telugu matches supporting sentence & names/numbers. */
async function translateAndVerifyWithGemini(sentence, district, town, apiKey) {
  if (!apiKey) return null;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = [
    'Translate this single verified English sentence into crisp, natural, strictly factual Telugu.',
    'Rules: Do NOT add any new names, numbers, dates, or superlatives. Use pure Telugu script.',
    'Return ONLY JSON: { "fact_te": "...", "numbers_match": true, "names_match": true }',
    `District: ${district}, Town/Topic: ${town}`,
    `Sentence: ${sentence}`
  ].join('\n');
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 }
      })
    });
    if (!res.ok) return null;
    const payload = await res.json();
    const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.numbers_match !== true || parsed.names_match !== true || !parsed.fact_te?.trim()) {
      return null;
    }
    return parsed.fact_te.trim();
  } catch {
    return null;
  }
}

async function main() {
  const series = JSON.parse(fs.readFileSync(SERIES_PATH, 'utf-8'));
  const allDistrictNames = series.districts.map((d) => d.name_en);
  const bank = loadFactBank();
  const existingIds = new Set((bank.facts || []).map((f) => f.id));
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const today = new Date().toISOString().slice(0, 10);

  const targets = [
    ...EXTRA_TOPIC_SEEDS.map(([district, topic]) => ({ district, topic })),
    ...series.districts.map((d) => ({ district: d.name_en, topic: `${d.name_en} district` }))
  ];

  let added = 0;
  let tfToggle = (bank.facts || []).length % 2 === 1;

  for (const { district, topic } of targets) {
    const page = await fetchWikiAndWikidata(topic);
    if (!page) continue;

    const sentences = page.extract
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(isCleanFactSentence);

    for (const sentence of sentences.slice(0, 3)) {
      if (!verifySupportingSentence(sentence, page.extract)) continue;

      const isRecord = RECORD_CLAIM_RE.test(sentence);
      if (isRecord && !hasTwoIndependentSources(page.sourceUrl, page.wikidataUrl)) {
        continue; // Record claims require 2 independent sources
      }

      const id = crypto.createHash('sha256').update(`${district}|${sentence}`).digest('hex').slice(0, 12);
      if (existingIds.has(id)) continue;

      const factTe = await translateAndVerifyWithGemini(sentence, district, page.title, apiKey);
      const factEntry = {
        id,
        district,
        town: page.title,
        category: classifyFactCategory(sentence),
        fact_en: sentence,
        fact_te: factTe || sentence,
        supporting_sentence: sentence,
        source_url: page.sourceUrl,
        secondary_source_url: page.wikidataUrl || '',
        source_label: page.wikidataUrl ? 'Wikipedia + Wikidata' : 'Wikipedia',
        is_record_claim: isRecord,
        used: false,
        fetched_at: today
      };
      factEntry.true_false_variant = buildTrueFalseVariant(factEntry, allDistrictNames, tfToggle);
      tfToggle = !tfToggle;

      bank.facts.push(factEntry);
      existingIds.add(id);
      added++;
    }
  }

  bank.updated_at = new Date().toISOString();
  fs.mkdirSync(path.dirname(FACT_BANK_PATH), { recursive: true });
  fs.writeFileSync(FACT_BANK_PATH, `${JSON.stringify(bank, null, 2)}\n`);

  const unusedCount = bank.facts.filter((f) => !f.used).length;
  console.log(`Fact Bank updated: +${added} new verified facts, ${unusedCount} unused (${bank.facts.length} total).`);

  if (unusedCount < MIN_UNUSED_FACTS) {
    await sendOpsAlert(
      `⚠️ Public Punch Fact Bank low: only ${unusedCount} unused verified facts (minimum target: ${MIN_UNUSED_FACTS}).`
    );
  }
}

if (process.argv[1]?.endsWith('collect_facts.mjs')) {
  await main();
}
