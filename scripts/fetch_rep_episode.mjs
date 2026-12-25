import fs from 'node:fs';
import path from 'node:path';
import { discoverMediaAssets } from './discover_media.mjs';
import { pickLayoutVariant, ACCOUNTABILITY_CTA_TE } from './lib/reel_script.mjs';

const CIVIC_ENTITLEMENTS_PATH = path.resolve('data/civic_entitlements.json');
function loadCivicEntitlements() {
  try {
    return JSON.parse(fs.readFileSync(CIVIC_ENTITLEMENTS_PATH, 'utf-8'));
  } catch {
    return null;
  }
}

const CONFIG = {
  userAgent: 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)',
  geminiModels: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'],
  latestGoPath: path.resolve('data/latest_go.json'),
  bgImagePngPath: path.resolve('data/bg_image.png'),
  bgImageJpgPath: path.resolve('data/bg_image.jpg'),
  mediaManifestPath: path.resolve('data/media_manifest.json'),
  defaultCtaTe:
    'మీ ఎంపీ లేదా ఎమ్మెల్యే బాగా పని చేస్తున్నారా? లేకపోతే, ఆయన నుండి మీరు ఏమి ఆశిస్తున్నారో కామెంట్ చేయండి 👇'
};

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
  'disclaimer',
  'cta_te'
];

/** Parse CLI arguments (--role mp|mla, --dry-run). */
function parseArgs() {
  const args = process.argv.slice(2);
  let role = '';
  const dryRun = args.includes('--dry-run');

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--role' && args[i + 1]) {
      role = args[i + 1].trim().toLowerCase();
      i++;
    } else if (args[i].startsWith('--role=')) {
      role = args[i].slice('--role='.length).trim().toLowerCase();
    }
  }

  if (role !== 'mp' && role !== 'mla') {
    console.error('Usage: node scripts/fetch_rep_episode.mjs --role <mp|mla> [--dry-run]');
    process.exit(1);
  }

  return { role, dryRun };
}

/** Decode basic XML entities from RSS fields. */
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

/** Format today's date in Telugu (IST). */
function getTeluguDateToday() {
  const months = [
    'జనవరి',
    'ఫిబ్రవరి',
    'మార్చి',
    'ఏప్రిల్',
    'మే',
    'జూన్',
    'జూలై',
    'ఆగస్టు',
    'సెప్టెంబర్',
    'అక్టోబర్',
    'నవంబర్',
    'డిసెంబర్'
  ];
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return `${nowIst.getUTCDate()} ${months[nowIst.getUTCMonth()]} ${nowIst.getUTCFullYear()}`;
}

/** Load JSON file safely. */
function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

/** Fetch Google News RSS items for factual public context. */
async function fetchNewsContext(entry) {
  const roleLabel = entry.role === 'MP' ? 'MP MPLADS' : 'MLA';
  const query = `"${entry.name_en}" ${entry.constituency_en} ${roleLabel}`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;

  try {
    const res = await fetch(url, { headers: { 'User-Agent': CONFIG.userAgent } });
    if (!res.ok) {
      console.log(`Google News RSS HTTP ${res.status} for "${query}"`);
      return [];
    }
    const xml = await res.text();
    const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
    return matches.slice(0, 6).map((m) => {
      const block = m[1];
      return {
        title: decodeXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1]),
        link: decodeXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1]),
        pubDate: decodeXml((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1]),
        description: decodeXml((block.match(/<description>([\s\S]*?)<\/description>/) || [])[1]),
        source: decodeXml((block.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1])
      };
    });
  } catch (err) {
    console.log(`Google News RSS lookup warning: ${err.message}`);
    return [];
  }
}

/** Fetch Wikipedia REST summary API for the representative. */
async function fetchWikiSummary(wikiTitle) {
  if (!wikiTitle?.trim()) return null;
  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle.trim())}`;
    const res = await fetch(url, { headers: { 'User-Agent': CONFIG.userAgent } });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.type === 'disambiguation') return null;
    return {
      title: data.title || wikiTitle,
      description: data.description || '',
      extract: data.extract || '',
      pageUrl: data.content_urls?.desktop?.page || ''
    };
  } catch (err) {
    console.log(`Wikipedia summary lookup warning for "${wikiTitle}": ${err.message}`);
    return null;
  }
}

/** Return Telugu field names containing non-Telugu Indic script characters. */
function findForeignScriptFields(summary) {
  return TELUGU_FIELDS.filter((key) => NON_TELUGU_INDIC_RE.test(String(summary?.[key] || '')));
}

/** Ask Gemini to repair any stray non-Telugu Indic script characters into pure Telugu. */
async function fixForeignScriptWithGemini(summary, badFields, apiKey) {
  const payload = Object.fromEntries(badFields.map((k) => [k, summary[k]]));
  const prompt = [
    'Rewrite these JSON field values in 100% PURE Telugu script (Unicode U+0C00-U+0C7F), digits, ₹, and punctuation.',
    'Do NOT leave any Hindi/Devanagari, Tamil, Kannada, Malayalam, or other Indian script characters.',
    'Preserve all facts, names, and numbers accurately. Return ONLY valid JSON with the exact same keys:',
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

/** Ask Gemini to generate strictly neutral, factual Telugu profile JSON for the representative. */
async function generateProfileWithGemini(entry, wikiSummary, newsItems, bgMeta, apiKey) {
  const isMp = entry.role === 'MP';
  const roleTe = isMp ? 'ఎంపీ' : 'ఎమ్మెల్యే';
  const entitlements = loadCivicEntitlements();
  const badge = `${entry.district_te} జిల్లా ${entry.role} సిరీస్ • Ep ${entry.episode}/${entry.total_episodes}`;
  const hookTe = isMp
    ? `నెలకు ₹2,86,000 జీతభత్యాలు + ₹5 కోట్ల MPLADS — ${entry.constituency_te} ఎంపీ వివరాలు తెలుసా?`
    : `నెలకు ₹1,25,000 జీతభత్యాలు + ₹50,000 HRA — ${entry.constituency_te} ఎమ్మెల్యే వివరాలు తెలుసా?`;
  const goNumber = `${entry.constituency_te} ${roleTe} • ${entry.party}`;
  const sourceNote = 'మూలం: Wikipedia & అధికారిక ప్రజా రికార్డులు';
  const disclaimer = bgMeta?.credit ? bgMeta.credit : '';
  const dateTe = getTeluguDateToday();
  const layoutVariant = pickLayoutVariant({ content_id: `${entry.role}:${entry.episode}:${entry.name_en}` });
  const roleCtaTe = `${ACCOUNTABILITY_CTA_TE} 👇`;

  const entitlementBlock = entitlements
    ? JSON.stringify(isMp ? { mp_india: entitlements.mp_india, ap_mplads: entitlements.ap_budget_2026_27 } : { mla_ap: entitlements.mla_ap, local_bodies_ap: entitlements.local_bodies_ap })
    : '';

  const newsBlock =
    newsItems.length > 0
      ? newsItems.map((n, i) => `${i + 1}. [${n.source || 'News'} | ${n.pubDate}] ${n.title} — ${n.description}`).join('\n')
      : 'No recent news RSS items returned.';

  const wikiBlock = wikiSummary
    ? `Title: ${wikiSummary.title}\nDescription: ${wikiSummary.description}\nExtract: ${wikiSummary.extract}`
    : 'No Wikipedia summary found.';

  const prompt = [
    'You are a strictly neutral, non-partisan, BNS Section 356 safe civic transparency journalist creating a Telugu profile card and 28-38s Reel.',
    `Role: ${entry.role} (${entry.constituency_en}, ${entry.constituency_no}) in ${entry.district_en} District, Andhra Pradesh.`,
    `Representative: ${entry.name_en} (${entry.name_te}) | Party: ${entry.party}.`,
    '3-Fact Accountability Formula (MANDATORY):',
    '- 0-3s Hook: ALWAYS lead with the concrete taxpayer pay/entitlement/MPLADS number provided in hook_te — NEVER open with "most people don\'t know [Name] is the MLA/MP of [Place]".',
    '- 3-20s Proof: Pack 2-3 DISTINCT concrete verified facts (1: official taxpayer salary/DA/pension/MPLADS from Verified Civic Entitlements below, 2: verified party/constituency/Minister role/education/terms from sources below, 3: ECI declared assets/liabilities labeled explicitly as "ప్రకటించిన" / declared ONLY if present in sources; distinguish pending cases from convictions).',
    '- Closing CTA: Use the exact local accountability + DM-share CTA provided in cta_te.',
    '- NEVER speak or write any source website URL or "ఆధారం:" / "మూలం:" inside summary_te or hook_te.',
    '- NEVER invent numbers, assets, rankings, or subjective ratings. Strictly neutral, non-partisan.',
    '- Use 100% PURE Telugu script (Unicode U+0C00–U+0C7F) for all Telugu text fields. Digits (0-9), ₹, punctuation, and party abbreviation (TDP/YSRCP/BJP/JSP) are allowed.',
    '- Return ONLY valid JSON with these exact keys:',
    `  layout_variant (string, ALWAYS exactly "${layoutVariant}"),`,
    `  badge (string, ALWAYS exactly "${badge}"),`,
    `  date (string, ALWAYS exactly "${dateTe}"),`,
    `  hook_te (string, ALWAYS exactly "${hookTe}"),`,
    `  go_number (string, ALWAYS exactly "${goNumber}"),`,
    `  department (string, "${entry.name_te}" plus "మంత్రి" if currently a verified Minister),`,
    '  order_type (string, ALWAYS exactly "ప్రజా పన్ను & ప్రతినిధి వివరాలు"),',
    `  amount_display (string, "${isMp ? '₹2,86,000/నెల' : '₹1,25,000/నెల'}"),`,
    `  sub_stat_te (string, "${isMp ? 'రోజువారీ DA ₹2,500 • MPLADS ₹5 కోట్లు/ఏడాది' : 'అదనపు HRA ₹50,000 • మాజీ ఎమ్మెల్యే పెన్షన్ ₹30,000'}"),`,
    '  headline_te (string, crisp neutral Telugu headline containing concrete rupee/allowance numbers + leader name),',
    '  summary_te (string, 3 crisp, conversational Telugu sentences (~55-75 words for a 28-38s Reel) strictly following the 3-Fact Accountability Formula above; NO source URLs or "ఆధారం:" inside summary_te),',
    `  disclaimer (string, ALWAYS exactly "${disclaimer}"),`,
    `  cta_te (string, ALWAYS exactly "${roleCtaTe}")`,
    '',
    '=== Verified Civic Entitlements (Official, Dec 2026) ===',
    entitlementBlock,
    '',
    '=== Wikipedia Context ===',
    wikiBlock,
    '',
    '=== Google News RSS Context ===',
    newsBlock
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
    for (let attempt = 1; attempt <= 2; attempt++) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });

      if (response.ok) {
        const payload = await response.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .replace(/,\s*([}\]])/g, '$1');
        let parsed;
        try {
          parsed = JSON.parse(cleaned);
        } catch (parseErr) {
          const start = cleaned.indexOf('{');
          const end = cleaned.lastIndexOf('}');
          if (start >= 0 && end > start) {
            try {
              parsed = JSON.parse(cleaned.slice(start, end + 1));
            } catch (err2) {
              lastError = new Error(`Gemini API (${model}) returned invalid JSON: ${err2.message}`);
              console.log(`Retrying after invalid JSON on ${model} (attempt ${attempt}/2)...`);
              continue;
            }
          } else {
            lastError = new Error(`Gemini API (${model}) returned invalid JSON: ${parseErr.message}`);
            console.log(`Retrying after invalid JSON on ${model} (attempt ${attempt}/2)...`);
            continue;
          }
        }
        // Lock deterministic series metadata fields so formatting stays 100% consistent
        return {
          ...parsed,
          badge,
          date: dateTe,
          hook_te: hookTe,
          go_number: goNumber,
          order_type: 'అధికారిక ప్రొఫైల్ & వివరాలు',
          disclaimer,
          cta_te: roleCtaTe
        };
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

async function main() {
  const { role, dryRun } = parseArgs();
  const queuePath = path.resolve(`data/${role}_queue.json`);
  const cursorPath = path.resolve(`data/${role}_cursor.json`);

  // Always clear stale artifacts before starting a fresh fetch
  fs.rmSync(CONFIG.latestGoPath, { force: true });
  fs.rmSync(CONFIG.bgImagePngPath, { force: true });
  fs.rmSync(CONFIG.bgImageJpgPath, { force: true });

  const queue = readJson(queuePath, []);
  if (!Array.isArray(queue) || queue.length === 0) {
    console.log(`Queue (${queuePath}) is empty. Exiting cleanly.`);
    return;
  }

  const cursor = readJson(cursorPath, { nextIndex: 0 });
  const envIdxRaw = process.env.EPISODE_INDEX?.trim();
  const hasEnvOverride = envIdxRaw !== undefined && envIdxRaw !== '';
  const targetIndex = hasEnvOverride ? Number.parseInt(envIdxRaw, 10) : Number(cursor.nextIndex ?? 0);

  if (Number.isNaN(targetIndex) || targetIndex < 0) {
    throw new Error(`Invalid episode index: ${hasEnvOverride ? envIdxRaw : cursor.nextIndex}`);
  }

  if (targetIndex >= queue.length) {
    console.log('Queue completed. Exiting cleanly.');
    return;
  }

  const entry = queue[targetIndex];
  console.log(
    `Processing ${role.toUpperCase()} Ep ${entry.episode}/${entry.total_episodes} (index ${targetIndex}): ${entry.name_en} — ${entry.constituency_en} (${entry.party})${dryRun ? ' [DRY RUN]' : ''}`
  );

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY is not set.');
    process.exit(1);
  }

  try {
    const [wikiSummary, newsItems, manifest] = await Promise.all([
      fetchWikiSummary(entry.wiki_title || entry.name_en),
      fetchNewsContext(entry),
      discoverMediaAssets({
        repName: entry.name_en,
        wikiTitle: entry.wiki_title,
        role: entry.role,
        city: entry.city,
        context: `${entry.name_en} ${entry.constituency_en} ${entry.district_en}`,
        outputPath: CONFIG.bgImageJpgPath,
        manifestPath: CONFIG.mediaManifestPath
      })
    ]);
    const bgMeta = manifest.selected_image;

    let profile = await generateProfileWithGemini(entry, wikiSummary, newsItems, bgMeta, apiKey);

    const badFields = findForeignScriptFields(profile);
    if (badFields.length > 0) {
      console.log(`Detected non-Telugu Indic script in [${badFields.join(', ')}]; auto-fixing via Gemini...`);
      profile = await fixForeignScriptWithGemini(profile, badFields, apiKey);
      const remainingBad = findForeignScriptFields(profile);
      if (remainingBad.length > 0) {
        throw new Error(`Non-Telugu script remained in [${remainingBad.join(', ')}] after repair.`);
      }
    }

    const sourceLabel = 'Wikipedia';
    const outputData = {
      ...profile,
      city: entry.city,
      district_en: entry.district_en,
      district_te: entry.district_te,
      role: entry.role,
      episode: entry.episode,
      total_episodes: entry.total_episodes,
      constituency_no: entry.constituency_no,
      constituency_en: entry.constituency_en,
      constituency_te: entry.constituency_te,
      name_en: entry.name_en,
      name_te: entry.name_te,
      party: entry.party,
      bg_checked: true,
      bg_credit: bgMeta?.credit || '',
      bg_license: bgMeta?.license || '',
      bg_author: bgMeta?.author || '',
      bg_source_url: bgMeta?.source_page_url || '',
      media_manifest: 'data/media_manifest.json',
      source: sourceLabel,
      source_url: wikiSummary?.pageUrl || newsItems[0]?.link || ''
    };

    fs.mkdirSync(path.dirname(CONFIG.latestGoPath), { recursive: true });
    fs.writeFileSync(CONFIG.latestGoPath, JSON.stringify(outputData, null, 2));
    console.log(`Saved ${role.toUpperCase()} episode payload to ${CONFIG.latestGoPath}`);

    if (!dryRun) {
      const nextCursor = Math.max(Number(cursor.nextIndex ?? 0), targetIndex + 1);
      fs.writeFileSync(cursorPath, `${JSON.stringify({ nextIndex: nextCursor }, null, 2)}\n`);
      console.log(`Updated ${cursorPath} -> nextIndex: ${nextCursor}`);
    } else {
      console.log('Dry run enabled; cursor file was not incremented.');
    }
  } catch (error) {
    console.error(`Fetch failed: ${error.message}`);
    process.exitCode = 1;
  }
}

await main();
