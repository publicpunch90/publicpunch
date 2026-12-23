import fs from 'node:fs';
import path from 'node:path';
import { discoverMediaAssets } from './discover_media.mjs';

const CONFIG = {
  rssQueries: [
    'Andhra Pradesh crore sanction OR approved OR released OR allocated OR MPLADS OR budget when:7d'
  ],
  userAgent: 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)',
  geminiModels: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'],
  latestGoPath: path.resolve('data/latest_go.json'),
  bgImagePngPath: path.resolve('data/bg_image.png'),
  bgImageJpgPath: path.resolve('data/bg_image.jpg'),
  seenGosPath: path.resolve('data/seen_gos.json'),
  spendingKeywords: [
    'crore',
    'lakh',
    '₹',
    'rs.',
    'sanction',
    'release',
    'allocat',
    'budget',
    'mplads',
    'fund',
    'grant',
    'approved',
    'project',
    'award'
  ]
};

/** Decode basic XML entities from RSS fields. */
function decodeXml(str = '') {
  return str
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

/** Load previously processed identifiers from data/seen_gos.json. */
function loadSeenGos() {
  try {
    if (!fs.existsSync(CONFIG.seenGosPath)) return new Set();
    const raw = JSON.parse(fs.readFileSync(CONFIG.seenGosPath, 'utf-8'));
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

/** Persist processed identifiers to data/seen_gos.json. */
function saveSeenGos(seenSet) {
  fs.mkdirSync(path.dirname(CONFIG.seenGosPath), { recursive: true });
  fs.writeFileSync(CONFIG.seenGosPath, JSON.stringify([...seenSet], null, 2));
}

/** Fetch and parse Google News RSS items for a search query. */
async function fetchRssItems(query) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
  const res = await fetch(url, { headers: { 'User-Agent': CONFIG.userAgent } });
  if (!res.ok) {
    throw new Error(`RSS HTTP ${res.status} for query: ${query}`);
  }
  const xml = await res.text();
  const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  return matches.map((m) => {
    const block = m[1];
    const title = decodeXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
    const link = decodeXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1]);
    const guid = decodeXml((block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/) || [])[1]);
    const pubDate = decodeXml((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1]);
    const description = decodeXml((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1]);
    const source = decodeXml((block.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1]);
    return { title, link, guid, pubDate, description, source };
  });
}

/** Filter items relevant to Andhra Pradesh public funds/spending. */
function isCandidateItem(item) {
  const text = `${item.title} ${item.description}`.toLowerCase();
  const mentionsAp =
    text.includes('andhra') ||
    text.includes('visakhapatnam') ||
    text.includes('vijayawada') ||
    text.includes('amaravati') ||
    text.includes('tirupati') ||
    text.includes('kurnool') ||
    text.includes('guntur') ||
    text.includes('nellore') ||
    text.includes('kadapa') ||
    text.includes('kakinada') ||
    text.includes('rajahmundry') ||
    text.includes('anantapur') ||
    text.includes('polavaram');
  const hasKeyword = CONFIG.spendingKeywords.some((kw) => text.includes(kw));
  return mentionsAp && hasKeyword;
}

/** Ask Gemini to verify and convert the news item into strictly neutral Telugu JSON. */
async function summarizeWithGemini(item, apiKey) {
  const prompt = [
    'You are a strictly neutral, non-partisan public finance analyst for Andhra Pradesh.',
    'Analyze this news item about public funds, sanctions, budget allocations, grants, or MPLADS spending.',
    'Rules:',
    '- Strictly neutral, factual tone. Zero political opinion or praise/criticism.',
    '- NEVER invent, estimate, or change any numbers, dates, cities, or department names.',
    '- If the item does NOT state a clear rupee amount related to Andhra Pradesh public funds/projects/allocations, set "is_spending_order" to false and "amount_display" to "".',
    '- Use 100% PURE Telugu script (Unicode U+0C00–U+0C7F) for all Telugu text fields. NEVER mix in Hindi/Devanagari (e.g. प्रस्ताव), Tamil, Kannada, Malayalam, or any other Indian script characters. Digits (0-9), ₹, punctuation, and minimal proper nouns are allowed.',
    '- Return ONLY valid JSON with these exact keys:',
    '  is_spending_order (boolean),',
    '  city (string, English name of the specific AP city/town/district mentioned, e.g. "Visakhapatnam", "Kurnool", "Vijayawada", "Tirupati", "Amaravati", or "" if none specified — do NOT put "Andhra Pradesh"),',
    '  bg_queries (array of 2-4 concise English Wikipedia article titles/search terms for a strictly RELEVANT background photo of the exact project, landmark, infrastructure, building, or place in this news item, ordered MOST specific first. Examples: Polavaram story -> ["Polavaram Project", "Polavaram Dam"]; Bhogapuram airport -> ["Alluri Sitarama Raju International Airport", "Bhogapuram"]; Amaravati capital -> ["Andhra Pradesh Secretariat", "Amaravati"]; Visakhapatnam port -> ["Visakhapatnam Port", "Visakhapatnam"]; Tirumala/TTD story ONLY -> ["Venkateswara Temple, Tirumala", "Tirupati"]. NEVER include "Andhra Pradesh" alone. NEVER suggest Tirumala Temple unless the item is actually about Tirumala/TTD. Avoid politicians, logos, maps, or abstract words like "budget" or "funds"),',
    '  hook_te (string, ALWAYS exactly "ఇది మీకు తెలుసా?"),',
    '  badge (string, concise Telugu badge e.g. "ఏపీ నిధులు" or "MPLADS నిధులు"),',
    '  date (string, Telugu date from pubDate e.g. "23 డిసెంబర్ 2026"),',
    '  go_number (string, concise Telugu category/tag e.g. "ప్రభుత్వ ప్రాజెక్టు" or "కేంద్ర/రాష్ట్ర నిధులు"),',
    '  department (string, concise Telugu location or department e.g. "విశాఖపట్నం"),',
    '  order_type (string, Telugu label e.g. "ప్రకటించిన/మంజూరు చేసిన మొత్తం"),',
    '  amount_display (string, Telugu exact amount e.g. "₹300 కోట్లు", empty string if none),',
    '  sub_stat_te (string, optional short Telugu context line or empty string),',
    '  headline_te (string, short 5-8 word punchy Telugu title ONLY — do NOT repeat hook_te or summary_te),',
    '  summary_te (string, 1-2 crisp, neat, non-repetitive neutral Telugu sentences giving ONLY key facts and context; do NOT repeat hook_te or copy headline_te word-for-word, and avoid unnecessary parenthetical English acronyms),',
    '  disclaimer (string, e.g. "ఇది ప్రకటించిన/అభ్యర్థించిన మొత్తం; ఖర్చు దశలవారీగా మారవచ్చు.")',
    '',
    `Title: ${item.title}`,
    `Source: ${item.source}`,
    `Published: ${item.pubDate}`,
    `Description: ${item.description}`
  ].join('\n');

  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1
    }
  });

  let lastError;
  for (const model of CONFIG.geminiModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });

      if (response.ok) {
        const payload = await response.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          throw new Error(`Gemini API (${model}) returned an empty response.`);
        }
        return JSON.parse(rawText);
      }

      const errText = await response.text();
      lastError = new Error(`Gemini API (${model}) HTTP ${response.status}: ${errText}`);
      if ([429, 500, 503].includes(response.status)) {
        console.log(`Retrying after transient error on ${model} (HTTP ${response.status}, attempt ${attempt}/2)...`);
        await new Promise((r) => setTimeout(r, 3000 * attempt));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError;
}

const NON_TELUGU_INDIC_RE = /[\u0900-\u0BFF\u0C80-\u0DFF\u0F00-\u109F]/u;
const TELUGU_FIELDS = [
  'hook_te',
  'badge',
  'date',
  'go_number',
  'department',
  'order_type',
  'amount_display',
  'sub_stat_te',
  'headline_te',
  'summary_te',
  'disclaimer'
];

/** Return field names that contain non-Telugu Indic characters (e.g. Devanagari/Hindi) which render as boxes. */
function findForeignScriptFields(summary) {
  return TELUGU_FIELDS.filter((key) => NON_TELUGU_INDIC_RE.test(String(summary?.[key] || '')));
}

/** Ask Gemini to rewrite leaked foreign-script words into 100% pure Telugu script. */
async function fixForeignScriptWithGemini(summary, badFields, apiKey) {
  const payload = Object.fromEntries(badFields.map((k) => [k, summary[k]]));
  const prompt = [
    'Fix these JSON field values so they use ONLY 100% pure Telugu script (Unicode U+0C00-U+0C7F), digits, ₹, and punctuation.',
    'There are stray non-Telugu characters (such as Hindi/Devanagari like प्रस्ताव). Translate/transliterate those words accurately into natural Telugu (for example, प्रस्तावాలకు -> ప్రతిపాదనలకు).',
    'Do NOT change any numbers, dates, or factual meaning. Return ONLY valid JSON with the exact same keys:',
    JSON.stringify(payload, null, 2)
  ].join('\n');

  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0 }
  });

  for (const model of CONFIG.geminiModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });
      if (!res.ok) continue;
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;
      const fixed = JSON.parse(rawText);
      const merged = { ...summary };
      for (const k of badFields) {
        if (typeof fixed[k] === 'string' && fixed[k].trim()) {
          merged[k] = fixed[k].trim();
        }
      }
      return merged;
    } catch {
      // Try next fallback model
    }
  }
  return summary;
}

async function main() {
  // Always clear stale artifacts before starting a fresh fetch
  fs.rmSync(CONFIG.latestGoPath, { force: true });
  fs.rmSync(CONFIG.bgImagePngPath, { force: true });
  fs.rmSync(CONFIG.bgImageJpgPath, { force: true });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY is not set.');
    process.exit(1);
  }

  try {
    const allItems = [];
    for (const q of CONFIG.rssQueries) {
      try {
        const items = await fetchRssItems(q);
        allItems.push(...items);
      } catch (err) {
        console.log(`RSS query warning: ${err.message}`);
      }
      if (CONFIG.rssQueries.length > 1) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    if (allItems.length === 0) {
      throw new Error('Zero RSS items returned from Google News.');
    }

    const seenGos = loadSeenGos();
    const candidates = allItems.filter((item) => {
      const key = item.guid || item.link || item.title;
      return !seenGos.has(key) && isCandidateItem(item);
    });

    if (candidates.length === 0) {
      console.log('No new AP spending news candidate found. Exiting cleanly.');
      return;
    }

    // Check top unseen candidates until one has a verified spending amount
    for (const candidate of candidates.slice(0, 3)) {
      const key = candidate.guid || candidate.link || candidate.title;
      console.log(`Evaluating: ${candidate.title}`);
      let summary = await summarizeWithGemini(candidate, apiKey);

      if (!summary.is_spending_order || !summary.amount_display?.trim()) {
        console.log('Skipping non-spending item or missing rupee amount.');
        seenGos.add(key);
        saveSeenGos(seenGos);
        continue;
      }

      const badFields = findForeignScriptFields(summary);
      if (badFields.length > 0) {
        console.log(`Detected non-Telugu Indic script in [${badFields.join(', ')}]; auto-fixing via Gemini...`);
        summary = await fixForeignScriptWithGemini(summary, badFields, apiKey);
        const remainingBad = findForeignScriptFields(summary);
        if (remainingBad.length > 0) {
          console.log(`Skipping item: non-Telugu script still present in [${remainingBad.join(', ')}].`);
          continue;
        }
      }

      const manifest = await discoverMediaAssets({
        queries: summary.bg_queries,
        city: summary.city,
        context: `${candidate.title} ${candidate.description}`,
        outputPath: CONFIG.bgImageJpgPath
      });
      const bgMeta = manifest.selected_image;

      const outputData = {
        ...summary,
        bg_checked: true,
        bg_credit: bgMeta?.credit || '',
        bg_license: bgMeta?.license || '',
        bg_author: bgMeta?.author || '',
        bg_source_url: bgMeta?.source_page_url || '',
        media_manifest: 'data/media_manifest.json',
        source: candidate.source || 'Google News (AP)',
        source_url: candidate.link
      };

      fs.mkdirSync(path.dirname(CONFIG.latestGoPath), { recursive: true });
      fs.writeFileSync(CONFIG.latestGoPath, JSON.stringify(outputData, null, 2));

      seenGos.add(key);
      saveSeenGos(seenGos);
      console.log(`Saved latest AP spending story to ${CONFIG.latestGoPath}`);
      return;
    }

    console.log('No verified new spending story found in checked candidates. Exiting cleanly.');
  } catch (error) {
    console.error(`Fetch failed: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();
