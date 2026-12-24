import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  STORY_STATUSES,
  loadWorkflowConfig,
  createStory,
  verifyStorySources,
  transitionStoryStatus,
  computeEditorialScore,
  loadStoryQueue,
  saveStoryQueue,
  isDuplicateStory,
  fetchVerifiedEditorialMedia,
  storyToCardPayload,
  createRunStats,
  writeWorkflowReport
} from './lib/editorial_engine.mjs';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];
const NON_TELUGU_INDIC_RE = /[\u0900-\u0BFF\u0C80-\u0DFF\u0F00-\u109F]/u;
const LATEST_GO_PATH = path.resolve('data/latest_go.json');
const BG_JPG_PATH = path.resolve('data/bg_image.jpg');
const BG_PNG_PATH = path.resolve('data/bg_image.png');
const SUPPORTED_SERIES = new Set([
  'know_your_leader',
  'people_should_know',
  'public_money',
  'development_watch'
]);

/** Parse CLI arguments (--series, --district, --dry-run). */
function parseArgs() {
  const args = process.argv.slice(2);
  let series = '';
  let district = '';
  const dryRunFlag = args.includes('--dry-run');

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--series' && args[i + 1]) {
      series = args[i + 1].trim().toLowerCase();
      i++;
    } else if (args[i].startsWith('--series=')) {
      series = args[i].slice('--series='.length).trim().toLowerCase();
    } else if (args[i] === '--district' && args[i + 1]) {
      district = args[i + 1].trim();
      i++;
    } else if (args[i].startsWith('--district=')) {
      district = args[i].slice('--district='.length).trim();
    }
  }

  if (!SUPPORTED_SERIES.has(series)) {
    console.error(
      'Usage: node scripts/run_editorial_workflow.mjs --series <know_your_leader|people_should_know|public_money|development_watch> [--district <name>] [--dry-run]'
    );
    process.exit(1);
  }

  return { series, district, dryRunFlag };
}

/** Decode XML entities from RSS fields. */
function decodeXml(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Safe JSON file loader. */
function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

/** Fetch Google News RSS items for a search query. */
async function fetchGoogleNewsRss(query, limit = 6) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit).map((m) => {
      const block = m[1];
      return {
        title: decodeXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1]),
        link: decodeXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1]),
        pubDate: decodeXml((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1]),
        description: decodeXml((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1]),
        source: decodeXml((block.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1])
      };
    });
  } catch {
    return [];
  }
}

/** Fetch Wikipedia REST summary for a representative or topic. */
async function fetchWikiSummary(wikiTitle) {
  if (!wikiTitle?.trim()) return null;
  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle.trim())}`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.type === 'disambiguation') return null;
    return {
      title: data.title || wikiTitle,
      description: data.description || '',
      extract: data.extract || '',
      pageUrl: data.content_urls?.desktop?.page || '',
      timestamp: data.timestamp || new Date().toISOString()
    };
  } catch {
    return null;
  }
}

/** Call Gemini JSON endpoint with fallback chain; returns null if GEMINI_API_KEY is absent. */
async function callGeminiJson(prompt) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
  });

  let lastError;
  for (const model of GEMINI_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        });
        if (res.ok) {
          const payload = await res.json();
          const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!rawText) throw new Error(`Empty response from ${model}`);
          return JSON.parse(rawText);
        }
        lastError = new Error(`Gemini (${model}) HTTP ${res.status}`);
        if ([429, 500, 503].includes(res.status)) {
          await new Promise((r) => setTimeout(r, 2000 * attempt));
          continue;
        }
        break;
      } catch (err) {
        lastError = err;
      }
    }
  }
  console.log(`Gemini unavailable (${lastError?.message || 'unknown error'}); using factual fallback.`);
  return null;
}

/** Ensure Telugu fields contain no leaked Devanagari/Tamil/Kannada/Malayalam characters. */
function hasForeignIndicScript(fields) {
  return fields.some((val) => NON_TELUGU_INDIC_RE.test(String(val || '')));
}

/** Check if a story passes district filter (allows statewide stories and multi-district tags). */
function matchesDistrictFilter(storyDistrict, filterList) {
  if (!filterList || filterList.length === 0) return true;
  const target = String(storyDistrict || '').toLowerCase();
  if (!target || target === 'statewide' || target === 'andhra pradesh' || target === 'all') {
    return true;
  }
  return filterList.some((d) => target.includes(String(d).toLowerCase()));
}

/** Invoke existing pipeline script without duplicating rendering or publishing logic. */
function runExistingScript(scriptPath, args = []) {
  const res = spawnSync('node', [scriptPath, ...args], { stdio: 'inherit' });
  return res.status === 0;
}

/**
 * Workflow 4: know_your_leader
 * Reuses data/mp_queue.json & data/mla_queue.json + public Wikipedia/RSS context.
 */
async function discoverKnowYourLeaderCandidates(activeDistricts, limit) {
  const mpQueue = readJson(path.resolve('data/mp_queue.json'), []);
  const mlaQueue = readJson(path.resolve('data/mla_queue.json'), []);
  const combined = [...mpQueue, ...mlaQueue];

  const filtered = combined.filter((entry) =>
    matchesDistrictFilter(entry.district_en || entry.city, activeDistricts)
  );

  const candidates = [];
  for (const entry of filtered.slice(0, Math.max(limit * 2, 3))) {
    const [wiki, news] = await Promise.all([
      fetchWikiSummary(entry.wiki_title || entry.name_en),
      fetchGoogleNewsRss(`"${entry.name_en}" ${entry.constituency_en} ${entry.role} affidavit OR ECI OR Sansad`, 4)
    ]);

    const sourceUrls = [];
    const sourceDates = [];
    if (wiki?.pageUrl) {
      sourceUrls.push(wiki.pageUrl);
      sourceDates.push(wiki.timestamp || new Date().toISOString());
    }
    for (const item of news) {
      if (item.link) sourceUrls.push(item.link);
      if (item.pubDate) sourceDates.push(item.pubDate);
    }

    // Ensure at least one verifiable official portal link if RSS/wiki had no live result
    if (sourceUrls.length === 0) {
      sourceUrls.push(
        entry.role === 'MP' ? 'https://sansad.in/ls' : 'https://affidavit.eci.gov.in/'
      );
      sourceDates.push(new Date().toISOString().slice(0, 10));
    }

    candidates.push({ entry, wiki, news, sourceUrls, sourceDates });
  }
  return candidates;
}

/** Build a strictly neutral Telugu Know Your Leader story from verified sources. */
async function buildKnowYourLeaderStory(candidate) {
  const { entry, wiki, news, sourceUrls, sourceDates } = candidate;
  const roleTe = entry.role === 'MP' ? 'ఎంపీ' : 'ఎమ్మెల్యే';
  const wikiText = wiki ? `${wiki.title}: ${wiki.description}. ${wiki.extract}` : 'No Wikipedia page found.';
  const newsText = news.map((n, i) => `${i + 1}. [${n.source || 'News'}] ${n.title}`).join('\n') || 'None';

  const prompt = [
    'You are a strictly neutral, non-partisan Telugu civic journalist writing a "Know Your Leader" profile.',
    `Leader: ${entry.name_en} (${entry.name_te}) | Role: ${entry.role} | Constituency: ${entry.constituency_en} (${entry.constituency_no}) | Party: ${entry.party} | District: ${entry.district_en}.`,
    'Editorial flow in natural conversational Telugu:',
    'As part of this series -> introduce who the leader is & constituency -> party they were elected from -> if currently a verified Minister (State/Union), clearly state they are a Minister (and portfolio if verified) -> any verified facts present in sources -> ask if they are doing well, and if not, what viewers are looking for from their MP/MLA.',
    'STRICT RULES:',
    '- Zero political propaganda, praise, criticism, or synthetic rankings.',
    '- Clearly distinguish ECI affidavit-declared figures from verified public records.',
    '- NEVER invent numbers, assets, margins, education, portfolios, or attendance if not present in the provided sources.',
    '- If expenditure / MPLADS / CDF details are NOT available in the provided sources, DO NOT mention that those details are unavailable.',
    '- Use 100% pure Telugu script (Unicode U+0C00-U+0C7F); NO Hindi/Devanagari/Tamil/Kannada characters.',
    'Return ONLY JSON with keys:',
    '  headline_telugu (string, crisp 6-10 word Telugu headline),',
    '  summary (string, 1-2 crisp neutral Telugu sentences introducing the leader, their party, and Minister role if verified),',
    '  detailed_content (string, factual Telugu breakdown using only verified/declared info from sources),',
    '  script_telugu (string, conversational 3-4 sentence Telugu narration following the editorial flow),',
    '  hook_variants (array of 3 short engaging neutral Telugu hooks),',
    '  key_figures (array of 1-2 objects {label, value} containing ONLY verified source facts, or constituency label if none),',
    '  scoring (object with 0-100 numbers: public_interest, local_relevance, shareability, practical_usefulness, novelty, visual_potential)',
    '',
    '=== Wikipedia ===',
    wikiText,
    '=== News RSS ===',
    newsText
  ].join('\n');

  const generated = await callGeminiJson(prompt);
  const media = await fetchVerifiedEditorialMedia({
    subject: entry.wiki_title || entry.name_en,
    queries: [entry.city, entry.district_en],
    city: entry.city,
    outputPath: BG_JPG_PATH
  });

  const fallbackHeadline = `${entry.constituency_te} ${roleTe} ${entry.name_te} పూర్తి వివరాలు`;
  const fallbackSummary = `ఈ సిరీస్‌లో భాగంగా ${entry.district_te} జిల్లా ${entry.constituency_te} (${entry.constituency_no}) ${roleTe}గా ${entry.party} తరఫున ఎన్నికైన ${entry.name_te} గురించి తెలుసుకుందాం. మీ ${entry.constituency_te} ${roleTe} బాగా పని చేస్తున్నారా? లేకపోతే మీరు ఏమి ఆశిస్తున్నారో కామెంట్ చేయండి.`;
  const fallbackHooks = [
    `మీ ${entry.constituency_te} ${roleTe} గురించి మీకు ఎంత తెలుసు?`,
    `${entry.district_te} జిల్లా సిరీస్: ${entry.name_te}`,
    `${entry.constituency_te} నియోజకవర్గ ప్రజాప్రతినిధి ప్రొఫైల్`
  ];

  const useAi =
    generated &&
    !hasForeignIndicScript([
      generated.headline_telugu,
      generated.summary,
      generated.script_telugu,
      ...(generated.hook_variants || [])
    ]);

  const editorialScore = computeEditorialScore(
    useAi && generated.scoring
      ? generated.scoring
      : {
          public_interest: 82,
          local_relevance: 90,
          shareability: 78,
          practical_usefulness: 75,
          novelty: 70,
          visual_potential: media ? 80 : 60
        }
  );

  return createStory({
    workflow_type: 'know_your_leader',
    editorial_series: 'మీ నాయకుడిని తెలుసుకోండి',
    title: `${entry.name_en} — ${entry.constituency_en} (${entry.role}, ${entry.party})`,
    headline_telugu: useAi ? generated.headline_telugu : fallbackHeadline,
    summary: useAi ? generated.summary : fallbackSummary,
    detailed_content: useAi ? generated.detailed_content || fallbackSummary : fallbackSummary,
    script_telugu: useAi ? generated.script_telugu : fallbackSummary,
    hook_variants: useAi && generated.hook_variants?.length ? generated.hook_variants : fallbackHooks,
    state: 'Andhra Pradesh',
    district: entry.district_en,
    constituency: `${entry.constituency_en} (${entry.constituency_no})`,
    locality: entry.city,
    category: `${entry.role} Profile • ${entry.party}`,
    entities: [entry.name_te, entry.party, `${entry.constituency_te} ${roleTe}`],
    key_figures:
      useAi && Array.isArray(generated.key_figures) && generated.key_figures.length > 0
        ? generated.key_figures
        : [{ label: `${entry.constituency_te} నియోజకవర్గం`, value: `${entry.role} • ${entry.constituency_no}` }],
    source_urls: sourceUrls,
    source_dates: sourceDates,
    verification_status: STORY_STATUSES.DISCOVERED,
    media_assets: media ? [media] : [],
    editorial_score: editorialScore
  });
}

/**
 * Workflow 7: people_should_know
 * Reuses existing GO data (data/latest_go.json / data/seen_gos.json) + AP scheme/PIB/recruitment RSS feeds.
 */
async function discoverPeopleShouldKnowCandidates(activeDistricts, limit) {
  const candidates = [];

  // 1. Reuse existing GO payload if present on disk
  const existingGo = readJson(LATEST_GO_PATH, null);
  if (existingGo && existingGo.source_url && existingGo.workflow_type !== 'know_your_leader') {
    const goDistrict = existingGo.city || 'Statewide';
    if (matchesDistrictFilter(goDistrict, activeDistricts)) {
      candidates.push({
        type: 'go',
        title: existingGo.headline_en || existingGo.headline_te || 'AP Government Order Update',
        description: existingGo.summary_en || existingGo.summary_te || '',
        source: existingGo.source || 'goir.ap.gov.in',
        link: existingGo.source_url,
        pubDate: existingGo.date || new Date().toISOString().slice(0, 10),
        district: goDistrict,
        rawGo: existingGo
      });
    }
  }

  // 2. Cloud-safe AP official scheme / PIB / recruitment RSS feeds
  const rssQueries = [
    '"Andhra Pradesh" scheme OR eligibility OR apply OR deadline OR notification OR PIB when:7d',
    'APPSC OR "Andhra Pradesh" recruitment OR scholarship OR welfare benefit when:7d'
  ];

  const seenUrls = new Set(readJson(path.resolve('data/seen_gos.json'), []));
  for (const q of rssQueries) {
    const items = await fetchGoogleNewsRss(q, 5);
    for (const item of items) {
      if (!item.link || seenUrls.has(item.link)) continue;
      const distMatch = activeDistricts.find((d) =>
        `${item.title} ${item.description}`.toLowerCase().includes(String(d).toLowerCase())
      );
      const itemDistrict = distMatch || 'Statewide';
      if (!matchesDistrictFilter(itemDistrict, activeDistricts)) continue;
      candidates.push({
        type: 'rss',
        title: item.title,
        description: item.description,
        source: item.source || 'Google News (AP)',
        link: item.link,
        pubDate: item.pubDate || new Date().toISOString(),
        district: itemDistrict
      });
    }
  }

  return candidates.slice(0, Math.max(limit * 3, 4));
}

/** Build a strictly factual Telugu People Should Know utility story. */
async function buildPeopleShouldKnowStory(candidate) {
  const verifiedDate = new Date().toISOString().slice(0, 10);
  const prompt = [
    'You are a strictly neutral, helpful Telugu civic utility editor creating a "People Should Know" explainer.',
    'Extract ONLY facts explicitly stated below. Distinguish proposals/GOs from active open schemes.',
    'Fields to extract clearly inside detailed_content:',
    '- Scheme/announcement name',
    '- Department',
    '- Eligibility (write "అధికారిక ప్రకటనలో స్పష్టంగా పేర్కొనలేదు" if not stated — NEVER invent)',
    '- Benefit',
    '- Required documents (only if stated)',
    '- How to apply (only if stated)',
    '- Official URL',
    '- Start date / Deadline (NEVER invent deadlines)',
    `- Last verified date: ${verifiedDate}`,
    'Use 100% pure Telugu script (Unicode U+0C00-U+0C7F); NO Hindi/Devanagari/Tamil/Kannada characters.',
    'Return ONLY JSON with keys:',
    '  headline_telugu (string, crisp 6-10 word Telugu utility headline),',
    '  summary (string, 1-2 crisp neutral Telugu sentences),',
    '  detailed_content (string, clear Telugu breakdown distinguishing proposal/GO vs active scheme),',
    '  script_telugu (string, crisp conversational Telugu narration mentioning official link & last verified date),',
    '  hook_variants (array of 3 practical neutral Telugu hooks),',
    '  category (string, concise Telugu category e.g. "ప్రభుత్వ పథకం" / "ఉద్యోగ నోటిఫికేషన్" / "ప్రజా సేవ"),',
    '  key_figures (array of 1-2 objects {label, value} containing ONLY verified numbers/dates, or status label),',
    '  scoring (object with 0-100 numbers: public_interest, local_relevance, shareability, practical_usefulness, novelty, visual_potential)',
    '',
    `Title: ${candidate.title}`,
    `Source: ${candidate.source}`,
    `Published: ${candidate.pubDate}`,
    `URL: ${candidate.link}`,
    `Description: ${candidate.description}`
  ].join('\n');

  const generated = await callGeminiJson(prompt);
  const cityHint = candidate.district !== 'Statewide' ? candidate.district : 'Amaravati';
  const media = await fetchVerifiedEditorialMedia({
    subject: candidate.district !== 'Statewide' ? candidate.district : 'Andhra Pradesh Secretariat',
    queries: [cityHint, 'Andhra Pradesh Secretariat'],
    city: cityHint,
    outputPath: BG_JPG_PATH
  });

  const fallbackHeadline = `ప్రజలు తెలుసుకోవాల్సిన ముఖ్య ప్రకటన`;
  const fallbackSummary = `${candidate.title}. ఇది అధికారిక మూలం (${candidate.source}) నుండి సేకరించిన సమాచారం; చివరిగా ధృవీకరించిన తేదీ: ${verifiedDate}.`;
  const fallbackDetail = [
    `ప్రకటన: ${candidate.title}`,
    `మూలం: ${candidate.source}`,
    `అర్హత / గడువు: అధికారిక నోటిఫికేషన్‌లో పరిశీలించండి (ఊహించి చెప్పలేదు).`,
    `చివరిగా ధృవీకరించిన తేదీ: ${verifiedDate}`,
    `అధికారిక లింక్: ${candidate.link}`
  ].join('\n');
  const fallbackHooks = [
    'ఇది మీకు ఉపయోగపడే ముఖ్య సమాచారం!',
    'ప్రజలు తప్పకుండా తెలుసుకోవాల్సిన అప్‌డేట్',
    'అర్హత, గడువు వివరాలు తెలుసుకోండి'
  ];

  const useAi =
    generated &&
    !hasForeignIndicScript([
      generated.headline_telugu,
      generated.summary,
      generated.script_telugu,
      ...(generated.hook_variants || [])
    ]);

  const editorialScore = computeEditorialScore(
    useAi && generated.scoring
      ? generated.scoring
      : {
          public_interest: 85,
          local_relevance: candidate.district === 'Statewide' ? 75 : 90,
          shareability: 84,
          practical_usefulness: 90,
          novelty: 72,
          visual_potential: media ? 70 : 55
        }
  );

  return createStory({
    workflow_type: 'people_should_know',
    editorial_series: 'ప్రజలు తెలుసుకోవాల్సినవి',
    title: candidate.title,
    headline_telugu: useAi ? generated.headline_telugu : fallbackHeadline,
    summary: useAi ? generated.summary : fallbackSummary,
    detailed_content: useAi ? generated.detailed_content || fallbackDetail : fallbackDetail,
    script_telugu: useAi ? generated.script_telugu : fallbackSummary,
    hook_variants: useAi && generated.hook_variants?.length ? generated.hook_variants : fallbackHooks,
    state: 'Andhra Pradesh',
    district: candidate.district,
    constituency: candidate.district === 'Statewide' ? 'Statewide' : candidate.district,
    locality: cityHint,
    category: useAi && generated.category ? generated.category : 'ప్రజా సేవ',
    entities: [candidate.source],
    key_figures:
      useAi && Array.isArray(generated.key_figures) && generated.key_figures.length > 0
        ? generated.key_figures
        : [{ label: 'ధృవీకరణ తేదీ', value: verifiedDate }],
    source_urls: [candidate.link],
    source_dates: [candidate.pubDate || verifiedDate],
    verification_status: STORY_STATUSES.DISCOVERED,
    media_assets: media ? [media] : [],
    editorial_score: editorialScore
  });
}

/**
 * Workflow 6: public_money
 * Sources: AP Budget/Finance, CAG, MPLADS, e-procurement/tender updates, data.gov.in, AP public finance RSS feeds.
 */
async function discoverPublicMoneyCandidates(activeDistricts, limit) {
  const candidates = [];
  const queries = [
    '"Andhra Pradesh" (budget OR allocation OR expenditure OR CAG OR MPLADS OR tender) (crore OR lakh) when:14d',
    '"Andhra Pradesh" "financial year" OR "revised estimate" OR "data.gov.in" OR "e-procurement" when:30d'
  ];

  for (const q of queries) {
    const items = await fetchGoogleNewsRss(q, 5);
    for (const item of items) {
      if (!item.link) continue;
      const distMatch = activeDistricts.find((d) =>
        `${item.title} ${item.description}`.toLowerCase().includes(String(d).toLowerCase())
      );
      const district = distMatch || 'Statewide';
      if (!matchesDistrictFilter(district, activeDistricts)) continue;
      candidates.push({
        title: item.title,
        description: item.description,
        source: item.source || 'Google News (AP Finance)',
        link: item.link,
        pubDate: item.pubDate || new Date().toISOString(),
        district
      });
    }
  }
  return candidates.slice(0, Math.max(limit * 3, 4));
}

/** Build a strictly neutral Telugu Public Money story with optional comparative chart_bars. */
async function buildPublicMoneyStory(candidate) {
  const prompt = [
    'You are a strictly neutral, non-partisan public finance analyst creating a Telugu "Public Money" explainer.',
    'STRICT RULES:',
    '- Explicitly distinguish ORIGINAL ALLOCATION vs. REVISED ALLOCATION vs. ACTUAL EXPENDITURE vs. TENDER VALUE.',
    '- Always include the financial year (e.g., 2025-26 or 2026-27) if stated; never invent it.',
    '- NEVER imply corruption without verified evidence; represent CAG findings accurately and neutrally.',
    '- NEVER invent numbers, utilization %, or previous-year figures.',
    '- Use 100% pure Telugu script (Unicode U+0C00-U+0C7F); NO Hindi/Devanagari/Tamil/Kannada characters.',
    'Return ONLY JSON with keys:',
    '  financial_year (string, e.g. "2026-27" or ""),',
    '  headline_telugu (string, crisp 6-10 word neutral Telugu headline),',
    '  summary (string, 1-2 crisp neutral Telugu sentences distinguishing allocation vs expenditure vs tender),',
    '  detailed_content (string, factual Telugu breakdown: FY, department, scheme, allocation, revised, expenditure, utilization %, prev-year comparison, district, source URL, pub date),',
    '  script_telugu (string, conversational neutral Telugu narration),',
    '  hook_variants (array of 3 neutral Telugu hooks),',
    '  category (string, e.g. "బడ్జెట్ కేటాయింపు" / "CAG నివేదిక" / "MPLADS" / "టెండర్"),',
    '  key_figures (array of 1-2 objects {label, value}),',
    '  chart_bars (optional array of 2-4 objects {label, value, display} ONLY when verified comparative numeric figures exist, otherwise []),',
    '  scoring (object with 0-100 numbers: public_interest, local_relevance, shareability, practical_usefulness, novelty, visual_potential)',
    '',
    `Title: ${candidate.title}`,
    `Source: ${candidate.source}`,
    `Published: ${candidate.pubDate}`,
    `URL: ${candidate.link}`,
    `Description: ${candidate.description}`
  ].join('\n');

  const generated = await callGeminiJson(prompt);
  const cityHint = candidate.district !== 'Statewide' ? candidate.district : 'Amaravati';
  const media = await fetchVerifiedEditorialMedia({
    subject: cityHint === 'Amaravati' ? 'Andhra Pradesh Secretariat' : cityHint,
    queries: [cityHint, 'Andhra Pradesh Secretariat'],
    city: cityHint,
    outputPath: BG_JPG_PATH
  });

  // Extract a clean rupee figure if present for deterministic fallback
  const amountMatch = `${candidate.title} ${candidate.description}`.match(
    /(?:₹|Rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:lakh\s+crore|crore|cr|lakh)/i
  );
  const fallbackFigure = amountMatch ? amountMatch[0].replace(/^Rs\.?\s*/i, '₹') : 'అధికారిక గణాంకాలు';
  const fyMatch = `${candidate.title} ${candidate.description}`.match(/\b20\d{2}-\d{2}\b/);
  const fyLabel = fyMatch ? `FY ${fyMatch[0]}` : 'ప్రస్తుత ఆర్థిక నివేదిక';

  const fallbackHeadline = `ప్రజా ధనం: ${candidate.source} తాజా నివేదిక`;
  const fallbackSummary = `${candidate.title}. ఇది అధికారిక మూలం (${candidate.source}) ప్రకారం ప్రచురించిన సమాచారం (${fyLabel}); కేటాయింపు మరియు వాస్తవ ఖర్చు వేర్వేరుగా పరిగణించాలి.`;
  const fallbackHooks = [
    'ప్రజా ధనం ఎక్కడ ఖర్చు అవుతోంది?',
    `${fyLabel}: అధికారిక నిధుల వివరాలు`,
    'కేటాయింపు వర్సెస్ వాస్తవ ఖర్చు'
  ];

  const useAi =
    generated &&
    !hasForeignIndicScript([
      generated.headline_telugu,
      generated.summary,
      generated.script_telugu,
      ...(generated.hook_variants || [])
    ]);

  const chartBars =
    useAi && Array.isArray(generated.chart_bars)
      ? generated.chart_bars
          .filter((b) => b && b.label && Number.isFinite(Number(b.value)))
          .map((b) => ({
            label: String(b.label),
            value: Number(b.value),
            display: String(b.display || b.value)
          }))
          .slice(0, 4)
      : [];

  const editorialScore = computeEditorialScore(
    useAi && generated.scoring
      ? generated.scoring
      : {
          public_interest: 88,
          local_relevance: candidate.district === 'Statewide' ? 76 : 88,
          shareability: 80,
          practical_usefulness: 78,
          novelty: 72,
          visual_potential: chartBars.length > 0 ? 85 : media ? 72 : 55
        }
  );

  return {
    ...createStory({
      workflow_type: 'public_money',
      editorial_series: 'ప్రజా ధనం',
      title: candidate.title,
      headline_telugu: useAi ? generated.headline_telugu : fallbackHeadline,
      summary: useAi ? generated.summary : fallbackSummary,
      detailed_content: useAi ? generated.detailed_content || fallbackSummary : fallbackSummary,
      script_telugu: useAi ? generated.script_telugu : fallbackSummary,
      hook_variants: useAi && generated.hook_variants?.length ? generated.hook_variants : fallbackHooks,
      state: 'Andhra Pradesh',
      district: candidate.district,
      constituency: candidate.district === 'Statewide' ? 'Statewide' : candidate.district,
      locality: cityHint,
      category: useAi && generated.category ? generated.category : `ప్రజా ధనం • ${fyLabel}`,
      entities: [candidate.source],
      key_figures:
        useAi && Array.isArray(generated.key_figures) && generated.key_figures.length > 0
          ? generated.key_figures
          : [{ label: fyLabel, value: fallbackFigure }],
      source_urls: [candidate.link],
      source_dates: [candidate.pubDate],
      verification_status: STORY_STATUSES.DISCOVERED,
      media_assets: media ? [media] : [],
      editorial_score: editorialScore
    }),
    chart_bars: chartBars
  };
}

/**
 * Workflow 5: development_watch
 * Sources: AP infrastructure updates via PIB, I&PR, government projects, AP infra RSS feeds.
 */
async function discoverDevelopmentWatchCandidates(activeDistricts, limit) {
  const candidates = [];
  const queries = [
    '"Andhra Pradesh" (highway OR bridge OR irrigation OR railway OR airport OR port OR hospital OR "drinking water" OR "industrial park") (approved OR foundation OR inaugurated OR completed OR tender OR project) when:14d',
    '"Andhra Pradesh" (Polavaram OR Bhogapuram OR Amaravati OR Visakhapatnam OR Kurnool) project OR infrastructure when:14d'
  ];

  for (const q of queries) {
    const items = await fetchGoogleNewsRss(q, 5);
    for (const item of items) {
      if (!item.link) continue;
      const distMatch = activeDistricts.find((d) =>
        `${item.title} ${item.description}`.toLowerCase().includes(String(d).toLowerCase())
      );
      const district = distMatch || 'Statewide';
      if (!matchesDistrictFilter(district, activeDistricts)) continue;
      candidates.push({
        title: item.title,
        description: item.description,
        source: item.source || 'Google News (AP Infra)',
        link: item.link,
        pubDate: item.pubDate || new Date().toISOString(),
        district
      });
    }
  }
  return candidates.slice(0, Math.max(limit * 3, 4));
}

/** Build a strictly neutral Telugu Development Watch story. */
async function buildDevelopmentWatchStory(candidate) {
  const prompt = [
    'You are a strictly neutral, factual Telugu civic journalist creating a "Development Watch" project update.',
    'STRICT RULES:',
    '- NEVER invent project status, completion dates, or call a project delayed without documented evidence.',
    '- Clearly distinguish announcements/proposals from active implementation or completed works.',
    '- Extract: project name, district, constituency, locality, department/agency, estimated/sanctioned cost, announcement date, expected completion, latest documented progress/status, source URL, publication date.',
    '- Provide 2-3 specific English Wikipedia search terms in bg_queries for a real project/landmark photo (never "Andhra Pradesh" alone, never Tirumala unless about Tirumala/TTD).',
    '- Use 100% pure Telugu script (Unicode U+0C00-U+0C7F); NO Hindi/Devanagari/Tamil/Kannada characters.',
    'Return ONLY JSON with keys:',
    '  headline_telugu (string, crisp 6-10 word neutral Telugu headline),',
    '  summary (string, 1-2 crisp neutral Telugu sentences distinguishing announcement vs implementation),',
    '  detailed_content (string, factual Telugu project status breakdown),',
    '  script_telugu (string, conversational neutral Telugu narration),',
    '  hook_variants (array of 3 neutral Telugu hooks),',
    '  category (string, e.g. "రహదారులు" / "నీటిపారుదల" / "విమానాశ్రయం" / "ఆరోగ్యం" / "తాగునీరు"),',
    '  locality (string, specific English city/town/project location or ""),',
    '  bg_queries (array of 2-3 specific English Wikipedia terms for real photo),',
    '  key_figures (array of 1-2 objects {label, value} containing ONLY verified numbers/status),',
    '  scoring (object with 0-100 numbers: public_interest, local_relevance, shareability, practical_usefulness, novelty, visual_potential)',
    '',
    `Title: ${candidate.title}`,
    `Source: ${candidate.source}`,
    `Published: ${candidate.pubDate}`,
    `URL: ${candidate.link}`,
    `Description: ${candidate.description}`
  ].join('\n');

  const generated = await callGeminiJson(prompt);
  const cityHint =
    (generated?.locality && generated.locality.trim()) ||
    (candidate.district !== 'Statewide' ? candidate.district : 'Amaravati');

  const knownProjectQueries = [];
  const hay = `${candidate.title} ${candidate.description}`.toLowerCase();
  if (hay.includes('polavaram')) knownProjectQueries.push('Polavaram Project');
  if (hay.includes('bhogapuram')) knownProjectQueries.push('Alluri Sitarama Raju International Airport');
  if (hay.includes('visakhapatnam port') || hay.includes('vizag port')) knownProjectQueries.push('Visakhapatnam Port');
  if (hay.includes('srisailam')) knownProjectQueries.push('Srisailam Dam');
  if (hay.includes('prakasam barrage')) knownProjectQueries.push('Prakasam Barrage');
  if (hay.includes('amaravati')) knownProjectQueries.push('Andhra Pradesh Secretariat');

  const queries = [
    ...(Array.isArray(generated?.bg_queries) ? generated.bg_queries : []),
    ...knownProjectQueries,
    cityHint
  ].filter(Boolean);

  const media = await fetchVerifiedEditorialMedia({
    subject: queries[0] || cityHint,
    queries,
    city: cityHint,
    outputPath: BG_JPG_PATH
  });

  const fallbackHeadline = `అభివృద్ధి పరిశీలన: తాజా ప్రాజెక్టు అప్‌డేట్`;
  const fallbackSummary = `${candidate.title}. ఇది అధికారిక/వార్తా మూలం (${candidate.source})లో నమోదైన తాజా స్థితి; ప్రకటనలు మరియు అమలు దశలను వేర్వేరుగా చూడాలి.`;
  const fallbackHooks = [
    'మీ ప్రాంతంలో అభివృద్ధి పనుల స్థితి ఇదే!',
    'ప్రకటన వర్సెస్ వాస్తవ పురోగతి',
    'తాజా మౌలిక సదుపాయాల అప్‌డేట్'
  ];

  const useAi =
    generated &&
    !hasForeignIndicScript([
      generated.headline_telugu,
      generated.summary,
      generated.script_telugu,
      ...(generated.hook_variants || [])
    ]);

  const editorialScore = computeEditorialScore(
    useAi && generated.scoring
      ? generated.scoring
      : {
          public_interest: 84,
          local_relevance: candidate.district === 'Statewide' ? 75 : 90,
          shareability: 82,
          practical_usefulness: 80,
          novelty: 76,
          visual_potential: media ? 85 : 60
        }
  );

  return createStory({
    workflow_type: 'development_watch',
    editorial_series: 'అభివృద్ధి పరిశీలన',
    title: candidate.title,
    headline_telugu: useAi ? generated.headline_telugu : fallbackHeadline,
    summary: useAi ? generated.summary : fallbackSummary,
    detailed_content: useAi ? generated.detailed_content || fallbackSummary : fallbackSummary,
    script_telugu: useAi ? generated.script_telugu : fallbackSummary,
    hook_variants: useAi && generated.hook_variants?.length ? generated.hook_variants : fallbackHooks,
    state: 'Andhra Pradesh',
    district: candidate.district,
    constituency: candidate.district === 'Statewide' ? 'Statewide' : candidate.district,
    locality: cityHint,
    category: useAi && generated.category ? generated.category : 'మౌలిక సదుపాయాలు',
    entities: [candidate.source],
    key_figures:
      useAi && Array.isArray(generated.key_figures) && generated.key_figures.length > 0
        ? generated.key_figures
        : [{ label: 'స్థితి మూలం', value: candidate.source }],
    source_urls: [candidate.link],
    source_dates: [candidate.pubDate],
    verification_status: STORY_STATUSES.DISCOVERED,
    media_assets: media ? [media] : [],
    editorial_score: editorialScore
  });
}

async function discoverCandidatesBySeries(series, activeDistricts, limit) {
  switch (series) {
    case 'know_your_leader':
      return discoverKnowYourLeaderCandidates(activeDistricts, limit);
    case 'people_should_know':
      return discoverPeopleShouldKnowCandidates(activeDistricts, limit);
    case 'public_money':
      return discoverPublicMoneyCandidates(activeDistricts, limit);
    case 'development_watch':
      return discoverDevelopmentWatchCandidates(activeDistricts, limit);
    default:
      throw new Error(`Unsupported editorial series: ${series}`);
  }
}

async function buildStoryBySeries(series, candidate) {
  switch (series) {
    case 'know_your_leader':
      return buildKnowYourLeaderStory(candidate);
    case 'people_should_know':
      return buildPeopleShouldKnowStory(candidate);
    case 'public_money':
      return buildPublicMoneyStory(candidate);
    case 'development_watch':
      return buildDevelopmentWatchStory(candidate);
    default:
      throw new Error(`Unsupported editorial series: ${series}`);
  }
}

async function main() {
  const { series, district, dryRunFlag } = parseArgs();
  const cfg = loadWorkflowConfig(series);
  const isDryRun = dryRunFlag || Boolean(cfg.dryRun);
  const activeDistricts = district ? [district] : cfg.districtFilter || [];
  const stats = createRunStats(series);

  console.log(
    `Running editorial workflow "${series}" (enabled=${cfg.enabled}, dryRun=${isDryRun}, requireApproval=${cfg.requireApproval}, minScore=${cfg.minEditorialScore}, districts=[${activeDistricts.join(', ') || 'ALL'}])`
  );

  if (!cfg.enabled && !dryRunFlag) {
    console.log(`Workflow "${series}" is disabled in config/workflows.json. Exiting cleanly.`);
    writeWorkflowReport(series, stats);
    return;
  }

  try {
    const queue = loadStoryQueue();
    const candidates = await discoverCandidatesBySeries(series, activeDistricts, cfg.maxStoriesPerRun);

    stats.discovered = candidates.length;
    if (candidates.length === 0) {
      console.log(`No candidates found for "${series}".`);
      writeWorkflowReport(series, stats);
      return;
    }

    let selectedCount = 0;

    for (const candidate of candidates) {
      if (selectedCount >= cfg.maxStoriesPerRun) break;

      let story = await buildStoryBySeries(series, candidate);

      if (isDuplicateStory(story, queue)) {
        console.log(`Skipping duplicate story: ${story.title}`);
        continue;
      }

      const verify = verifyStorySources(story);
      if (!verify.ok) {
        story = transitionStoryStatus(story, STORY_STATUSES.REJECTED, {
          rejectionReason: verify.reason
        });
        queue.push(story);
        stats.rejected++;
        console.log(`Rejected "${story.title}": ${verify.reason}`);
        continue;
      }

      story = transitionStoryStatus(story, STORY_STATUSES.VERIFIED);
      stats.verified++;

      if (story.editorial_score < cfg.minEditorialScore) {
        story = transitionStoryStatus(story, STORY_STATUSES.REJECTED, {
          rejectionReason: `Editorial score ${story.editorial_score} < minEditorialScore ${cfg.minEditorialScore}`
        });
        queue.push(story);
        stats.rejected++;
        console.log(`Rejected "${story.title}": score ${story.editorial_score} below threshold.`);
        continue;
      }

      story = transitionStoryStatus(story, STORY_STATUSES.SELECTED);
      story = transitionStoryStatus(story, STORY_STATUSES.GENERATED);
      stats.generated++;
      selectedCount++;

      // Write adapter payload so existing render_card.mjs / render_reel.mjs / publish.mjs work unchanged
      const cardPayload = storyToCardPayload(story);
      fs.mkdirSync(path.dirname(LATEST_GO_PATH), { recursive: true });
      fs.writeFileSync(LATEST_GO_PATH, `${JSON.stringify(cardPayload, null, 2)}\n`);

      // Render card via existing script (no duplicated render logic)
      const cardOk = runExistingScript('scripts/render_card.mjs');
      if (!cardOk) {
        stats.errors.push(`render_card.mjs failed for ${story.story_id}`);
      }

      if (cfg.requireApproval && story.approval_status !== 'APPROVED') {
        stats.pending_approval++;
        queue.push(story);
        console.log(
          `Story "${story.title}" saved as GENERATED (pending approval). Skipping publish.`
        );
        continue;
      }

      if (isDryRun) {
        stats.pending_approval++;
        queue.push(story);
        console.log(`[DRY RUN] Rendered preview card for "${story.title}". Skipping publish.`);
        continue;
      }

      // Render reel & publish via existing scripts without duplicating logic
      runExistingScript('scripts/render_reel.mjs');
      const publishedOk = runExistingScript('scripts/publish.mjs');
      if (publishedOk) {
        story = transitionStoryStatus(story, STORY_STATUSES.PUBLISHED);
        stats.published++;
      } else {
        stats.errors.push(`publish.mjs failed for ${story.story_id}`);
      }

      queue.push(story);
    }

    saveStoryQueue(queue);
    const reportPath = writeWorkflowReport(series, stats);
    console.log(`Saved story queue (${queue.length} total) and report: ${reportPath}`);
  } catch (error) {
    stats.errors.push(error.message);
    writeWorkflowReport(series, stats);
    console.error(`Editorial workflow "${series}" failed: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();
