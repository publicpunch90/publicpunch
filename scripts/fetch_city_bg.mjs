import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';

const GENERIC_QUERIES = new Set([
  'andhra pradesh',
  'andhra',
  'ap',
  'india',
  'government',
  'government of andhra pradesh',
  'state government',
  'state',
  'telugu',
  'public funds',
  'budget',
  'mplads',
  'unknown',
  'none',
  'n/a'
]);

const STOP_WORDS = new Set([
  'of',
  'the',
  'in',
  'on',
  'at',
  'for',
  'to',
  'a',
  'an',
  'and',
  'or',
  'by',
  'with',
  'from',
  'near',
  'andhra',
  'pradesh',
  'india',
  'indian',
  'state',
  'govt',
  'government',
  'scheme',
  'funds',
  'fund',
  'budget',
  'crore',
  'crores',
  'lakh',
  'lakhs',
  'district',
  'city',
  'town',
  'village'
]);

const OTHER_STATES = [
  'telangana',
  'gujarat',
  'karnataka',
  'tamil nadu',
  'maharashtra',
  'kerala',
  'odisha',
  'orissa',
  'madhya pradesh',
  'uttar pradesh',
  'rajasthan',
  'punjab',
  'haryana',
  'bihar',
  'west bengal',
  'assam',
  'jharkhand',
  'chhattisgarh',
  'uttarakhand',
  'himachal pradesh',
  'goa',
  'delhi',
  'jammu',
  'kashmir',
  'hyderabad'
];

const BAD_IMAGE_EXT_RE = /\.(svg|gif|pdf|tif|tiff|djvu|webm|ogv|ogg|mp4|webp)$/i;
const BAD_IMAGE_NAME_RE =
  /(?:^|[\s_.-])(map|locator|location|flag|emblem|seal|logo|icon|symbol|chart|graph|diagram|sign|banner|poster|stamp|coin|manuscript|document|certificate|signature|cartoon|painting|sketch|drawing|outline|border|route|network|schematic|plan|layout|blueprint|highlighted|constituencies)(?:[\s_.-]|$)|collage|montage|coat[_ -]?of[_ -]?arms|name[_ -]?board/i;

const TIRUMALA_IMAGE_RE = /tirumala|venkateswara|\bttd\b/i;
const TIRUMALA_QUERY_RE = /tirumala|tirupati|\bttd\b|venkateswara|devasthanam/i;

const RELIGIOUS_IMAGE_RE = /temple|gopuram|shrine|mosque|church|dargah|cathedral|stupa|swamy/i;
const RELIGIOUS_QUERY_RE =
  /temple|gopuram|shrine|mosque|church|dargah|cathedral|stupa|tirumala|tirupati|\bttd\b|devalayam|endowment|pilgrim|devasthanam|tourism|heritage/i;

const INFRA_QUERY_RE =
  /\b(project|dam|barrage|canal|irrigation|lift|reservoir|port|seaport|airport|runway|metro|rail|railway|station|highway|expressway|road|flyover|bridge|hospital|medical|college|university|school|solar|power|plant|park|factory|industry|industrial|corridor|secretariat|high court|assembly|court|building|stadium|bus|rtc|water|pipeline|housing|harbour|harbor)\b/i;

const BAD_PAGE_DESC_RE =
  /\b(politician|minister|chief minister|mla|mp|actor|actress|film|movie|director|cricketer|player|author|poet|singer|musician|entrepreneur|businessman|businesswoman|journalist|artist|writer|zamindar|maharaja|raja|british raj|activist|freedom fighter|television|song|album|novel|election|protest|constituency|list of|disambiguation|son of|daughter of|wife of|husband of|president|prime minister|governor)\b|\bborn \d{4}\b|\(\d{4}\s*[–-]\s*\d{4}\)/i;

const BIO_EXTRACT_RE =
  /\(\s*(?:born\s+)?(?:\d{1,2}\s+[a-z]+\s+\d{4}|[a-z]+\s+\d{1,2},?\s+\d{4}|\d{4}\s*[–-]\s*\d{4})\b|\bborn\s+\d{1,2}\s+[a-z]+\s+\d{4}\b/i;

const INFRA_PAGE_RE =
  /\b(project|dam|barrage|canal|irrigation|reservoir|port|seaport|airport|metro|railway|station|highway|expressway|bridge|hospital|university|solar|power station|power plant|industrial|secretariat|high court|courthouse|building|stadium|harbour|harbor)\b/i;

const ALLOWED_LICENSE_RE =
  /^(cc0\b|public domain\b|pd\b|pd-|cc[- ]by(?:[- ]sa)?(?:\s+\d+(?:\.\d+)?(?:\s+\w+)?)?$|godl[- ]india\b|attribution\b)/i;

const DISALLOWED_LICENSE_RE =
  /non-?free|fair\s*use|all\s*rights\s*reserved|permission|copyrighted\s*free\s*use|\bnc\b|-nc|non-?commercial|\bnd\b|-nd|no[- ]?derivatives/i;

const BAD_RESTRICTIONS_RE = /trademark|personality|insignia|copyright|watermark|non-?free/i;

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png']);

/** Normalize text for token comparisons. */
function normalizeText(value = '') {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strip HTML tags and collapse whitespace in Wikimedia extmetadata fields. */
function stripHtml(value = '') {
  return String(value)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Fetch JSON with one polite retry on transient Wikimedia rate-limit/server errors. */
async function fetchJsonWithRetry(url) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) return await res.json();
    if ([429, 500, 502, 503, 504].includes(res.status) && attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 * attempt));
      continue;
    }
    return null;
  }
  return null;
}

/** Extract meaningful search tokens from a query (excluding stop words & generic state names). */
function getDistinctiveTokens(query = '') {
  const words = normalizeText(query).split(' ').filter(Boolean);
  const filtered = words.filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return filtered.length > 0 ? filtered : words.filter((w) => w.length >= 3);
}

/** Check whether a query string is too generic to fetch a relevant photo. */
export function isGenericQuery(query = '') {
  const norm = normalizeText(query);
  if (!norm || norm.length < 3) return true;
  if (GENERIC_QUERIES.has(norm)) return true;
  return getDistinctiveTokens(norm).length === 0;
}

/** Build ordered, deduplicated list of specific background queries. */
export function buildBackgroundQueries(queryOrOptions) {
  const raw = [];
  if (typeof queryOrOptions === 'string') {
    raw.push(queryOrOptions);
  } else if (queryOrOptions && typeof queryOrOptions === 'object') {
    if (Array.isArray(queryOrOptions.queries)) {
      raw.push(...queryOrOptions.queries);
    }
    if (queryOrOptions.topic) raw.push(queryOrOptions.topic);
    if (queryOrOptions.city) raw.push(queryOrOptions.city);
  }

  const seen = new Set();
  const result = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    const key = normalizeText(clean);
    if (!clean || !key || seen.has(key) || isGenericQuery(clean)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

/** Validate Wikimedia Commons extmetadata to ensure copyright-safe free/public reuse. */
export function evaluateCommonsLicense(imageInfo) {
  if (!imageInfo) return { ok: false, reason: 'missing imageinfo' };

  const mime = (imageInfo.mime || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    return { ok: false, reason: `unsupported mime: ${mime}` };
  }

  const em = imageInfo.extmetadata || {};
  const nonFree = String(em.NonFree?.value || '').trim().toLowerCase();
  if (nonFree === 'true') {
    return { ok: false, reason: 'marked NonFree' };
  }

  const restrictions = stripHtml(em.Restrictions?.value || '');
  if (restrictions && BAD_RESTRICTIONS_RE.test(restrictions)) {
    return { ok: false, reason: `restricted: ${restrictions}` };
  }

  const shortName = stripHtml(em.LicenseShortName?.value || '');
  const usageTerms = stripHtml(em.UsageTerms?.value || '');
  const combined = `${shortName} ${usageTerms}`.trim();

  if (!shortName) {
    return { ok: false, reason: 'missing license' };
  }
  if (DISALLOWED_LICENSE_RE.test(combined)) {
    return { ok: false, reason: `disallowed license: ${shortName}` };
  }
  if (!ALLOWED_LICENSE_RE.test(shortName)) {
    return { ok: false, reason: `unrecognized license: ${shortName}` };
  }

  const rawAuthor = stripHtml(em.Artist?.value || em.Credit?.value || '');
  const author = rawAuthor.length > 52 ? `${rawAuthor.slice(0, 49).trim()}...` : rawAuthor;
  const isPublicDomain = /^(cc0\b|public domain\b|pd\b|pd-)/i.test(shortName);
  const credit = isPublicDomain
    ? `Photo: Wikimedia Commons (${shortName})`
    : `Photo: ${author || 'Wikimedia Commons'} (${shortName}) · Wikimedia Commons`;

  return {
    ok: true,
    license: shortName,
    author,
    isPublicDomain,
    sourceUrl: imageInfo.descriptionurl || '',
    credit
  };
}

/** Batch-verify Wikimedia Commons license metadata for candidate pageimage filenames. */
async function fetchCommonsLicenses(pageimages = []) {
  const unique = [...new Set(pageimages.filter(Boolean))];
  const map = new Map();
  if (unique.length === 0) return map;

  const titlesParam = unique.map((name) => `File:${name}`).join('|');
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(titlesParam)}` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;

  try {
    const data = await fetchJsonWithRetry(url);
    const pages = Object.values(data?.query?.pages || {});
    const normalizedLookup = new Map();
    for (const p of pages) {
      if (p.missing !== undefined || !p.title) continue;
      const key = p.title.replace(/^File:/i, '').replace(/ /g, '_').toLowerCase();
      normalizedLookup.set(key, p.imageinfo?.[0] || null);
    }

    for (const name of unique) {
      const key = name.replace(/ /g, '_').toLowerCase();
      const info = normalizedLookup.get(key) || null;
      map.set(name, evaluateCommonsLicense(info));
    }
  } catch (err) {
    console.log(`Wikimedia Commons license check failed: ${err.message}`);
  }

  return map;
}

/** Check whether a Wikipedia page and its lead image are genuinely relevant to the query. */
export function isRelevantWikiPage(page, query, contextText = '') {
  if (!page || page.missing !== undefined || !page.title) return false;

  const imgUrl = page.thumbnail?.source || page.original?.source;
  const imgName = page.pageimage || '';
  if (!imgUrl) return false;

  // Reject non-photo formats and maps/logos/emblems/collages/diagrams
  const fileCheck = `${imgName} ${imgUrl.split('?')[0]}`;
  if (BAD_IMAGE_EXT_RE.test(imgName) || BAD_IMAGE_EXT_RE.test(imgUrl.split('?')[0])) {
    return false;
  }
  if (BAD_IMAGE_NAME_RE.test(fileCheck)) {
    return false;
  }

  // Reject tiny thumbnails or extreme banner aspect ratios
  const width = page.thumbnail?.width || page.original?.width || 0;
  const height = page.thumbnail?.height || page.original?.height || 0;
  if (width && height) {
    if (width < 500 || height < 300) return false;
    const ratio = width / height;
    if (ratio > 3.2 || ratio < 0.35) return false;
  }

  const title = page.title || '';
  const desc = page.description || '';
  const extract = page.extract || '';
  const pageText = `${title} ${desc} ${extract}`.toLowerCase();
  const queryLower = query.toLowerCase();
  const contextLower = `${query} ${contextText}`.toLowerCase();

  // Reject non-place/non-infrastructure articles (politicians, biographies, films, lists, constituencies)
  if (
    BAD_PAGE_DESC_RE.test(desc) ||
    BIO_EXTRACT_RE.test(extract) ||
    /^list of\b/i.test(title) ||
    /\bconstituency\b/i.test(title)
  ) {
    return false;
  }
  if (/^department of\b/i.test(title) && !/\bdepartment of\b/i.test(queryLower)) {
    return false;
  }

  // Strictly block Tirumala / Venkateswara Temple photos unless the query is actually about them
  if (TIRUMALA_IMAGE_RE.test(fileCheck) && !TIRUMALA_QUERY_RE.test(queryLower)) {
    return false;
  }

  // Avoid unrelated religious photos for infrastructure/project queries
  if (
    RELIGIOUS_IMAGE_RE.test(fileCheck) &&
    !RELIGIOUS_QUERY_RE.test(queryLower) &&
    INFRA_QUERY_RE.test(queryLower)
  ) {
    return false;
  }

  // Reject articles belonging to another Indian state (check title/desc/image name so historical
  // mentions of Andhra Pradesh in the extract cannot let Telangana/Gujarat pages slip through)
  const mentionsAp = /\b(andhra|ap|apsrtc|apcrda|amaravati|visakhapatnam|vizag|vijayawada|kurnool|guntur|nellore|kadapa|kakinada|rajahmundry|anantapur|tirupati|polavaram|bhogapuram|srisailam|machilipatnam|ramayapatnam)\b/i.test(
    contextLower
  );
  const titleDescImg = `${title} ${desc} ${imgName}`.toLowerCase();
  const titleOrDescHasAp = /\bandhra pradesh\b/i.test(`${title} ${desc}`);
  if (mentionsAp && !titleOrDescHasAp) {
    for (const st of OTHER_STATES) {
      if (titleDescImg.includes(st) && !queryLower.includes(st)) {
        return false;
      }
    }
    // Also prevent foreign namesakes (e.g. non-India people/places) when context is Andhra Pradesh
    if (!/\b(andhra pradesh|india|indian)\b/i.test(pageText)) {
      return false;
    }
  }

  // Require meaningful token overlap between the query's distinctive words and the page
  const tokens = getDistinctiveTokens(query);
  const pageNorm = normalizeText(pageText);
  const titleNorm = normalizeText(title);
  const matchedInPage = tokens.filter((t) => pageNorm.includes(t));
  const matchedInTitle = tokens.filter((t) => titleNorm.includes(t));

  if (tokens.length === 1) {
    if (matchedInPage.length < 1) return false;
  } else if (tokens.length >= 2) {
    // Either all distinctive tokens appear in the page text (handles redirects like
    // "Bhogapuram Airport" -> "Alluri Sitarama Raju International Airport"),
    // or the majority of tokens match the page title.
    const required = Math.ceil(tokens.length * 0.6);
    if (matchedInPage.length < tokens.length && matchedInTitle.length < required) {
      return false;
    }
  }

  return true;
}

/** Rank valid, licensed Wikipedia pages (prefer exact matches, infrastructure, and PD/CC0 licenses). */
function scoreWikiPage(page, query, rankIndex = 0, licenseInfo = null) {
  const titleNorm = normalizeText(page.title);
  const queryNorm = normalizeText(query);
  const queryLower = query.toLowerCase();
  const titleAndDesc = `${page.title} ${page.description || ''}`;
  let score = Math.max(0, 10 - rankIndex * 2);

  if (titleNorm === queryNorm) score += 20;
  if (INFRA_PAGE_RE.test(titleAndDesc)) score += 6;
  if (/\bdistrict\b/i.test(page.title) && !/\bdistrict\b/i.test(queryLower)) score -= 5;
  if ((page.thumbnail?.width || 0) >= 1000) score += 2;
  if (licenseInfo?.isPublicDomain) score += 4;
  else if (/^cc[- ]by\b/i.test(licenseInfo?.license || '')) score += 2;

  if (TIRUMALA_IMAGE_RE.test(page.pageimage || '') && !TIRUMALA_QUERY_RE.test(queryLower)) {
    score -= 100;
  }
  return score;
}

/** Fetch Wikipedia exact title candidates. */
async function lookupExactWiki(query) {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(query)}` +
    `&prop=pageimages|description|extracts&exintro=1&exsentences=2&explaintext=1` +
    `&pithumbsize=1280&piprop=thumbnail|original|name&redirects=1&format=json`;
  try {
    const data = await fetchJsonWithRetry(url);
    return Object.values(data?.query?.pages || {}).map((page) => ({ page, rank: 0 }));
  } catch (err) {
    console.log(`Wikipedia exact lookup failed for "${query}": ${err.message}`);
    return [];
  }
}

/** Fetch Wikipedia search candidates. */
async function lookupSearchWiki(query) {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
    `&gsrlimit=6&pilimit=max&exlimit=6&prop=pageimages|description|extracts` +
    `&exintro=1&exsentences=2&explaintext=1&pithumbsize=1280&piprop=thumbnail|original|name&format=json`;
  try {
    const data = await fetchJsonWithRetry(url);
    return Object.values(data?.query?.pages || {})
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map((page) => ({ page, rank: page.index || 1 }));
  } catch (err) {
    console.log(`Wikipedia search lookup failed for "${query}": ${err.message}`);
    return [];
  }
}

/** Filter candidates for relevance and verified copyright-safe Wikimedia Commons licensing. */
async function verifyAndDownload(rawCandidates, query, contextText, outputPath) {
  const seenTitles = new Set();
  const relevant = rawCandidates.filter(({ page }) => {
    if (!page?.title || seenTitles.has(page.title)) return false;
    seenTitles.add(page.title);
    return isRelevantWikiPage(page, query, contextText);
  });
  if (relevant.length === 0) return null;

  const licenses = await fetchCommonsLicenses(relevant.map(({ page }) => page.pageimage));
  const licensed = relevant
    .map((entry) => ({
      ...entry,
      licenseInfo: licenses.get(entry.page.pageimage) || { ok: false, reason: 'unchecked' }
    }))
    .filter((entry) => entry.licenseInfo.ok)
    .sort(
      (a, b) =>
        scoreWikiPage(b.page, query, b.rank, b.licenseInfo) -
        scoreWikiPage(a.page, query, a.rank, a.licenseInfo)
    );

  for (const { page, licenseInfo } of licensed) {
    const imgUrl = page.thumbnail?.source || page.original?.source;
    if (!imgUrl) continue;

    try {
      const imgRes = await fetch(imgUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!imgRes.ok) continue;

      const contentType = imgRes.headers.get('content-type') || '';
      if (!contentType.startsWith('image/') || /svg|gif/i.test(contentType)) continue;

      const buffer = Buffer.from(await imgRes.arrayBuffer());
      if (buffer.length < 15_000) continue;

      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, buffer);
      console.log(
        `Saved licensed background [query="${query}" -> "${page.title}" (${page.pageimage}, ${licenseInfo.license})] to ${outputPath}`
      );
      return {
        path: outputPath,
        title: page.title,
        pageimage: page.pageimage,
        license: licenseInfo.license,
        author: licenseInfo.author,
        sourceUrl: licenseInfo.sourceUrl,
        credit: licenseInfo.credit
      };
    } catch (err) {
      console.log(`Failed downloading background "${page.title}": ${err.message}`);
    }
  }

  return null;
}

/**
 * Fetch a strictly relevant, copyright-safe (Public Domain / CC0 / CC BY / CC BY-SA)
 * photo from Wikimedia Commons via Wikipedia (free, $0/month, no API key).
 * Never falls back to generic "Andhra Pradesh" (Tirumala Temple) or non-free/fair-use images.
 *
 * Returns { path, title, pageimage, license, author, sourceUrl, credit } or null.
 */
export async function fetchRelevantBackground(
  queryOrOptions,
  outputPath = path.resolve('data/bg_image.jpg')
) {
  const queries = buildBackgroundQueries(queryOrOptions);
  const contextText =
    queryOrOptions && typeof queryOrOptions === 'object' ? queryOrOptions.context || '' : '';

  if (queries.length === 0) {
    console.log('No specific background query provided; skipping background photo.');
    return null;
  }

  for (const query of queries) {
    // 1. Try exact Wikipedia title first (faster and more accurate)
    const exactCandidates = await lookupExactWiki(query);
    const exactResult = await verifyAndDownload(exactCandidates, query, contextText, outputPath);
    if (exactResult) return exactResult;

    // 2. Fall back to Wikipedia article search, still verified for relevance & free license
    const searchCandidates = await lookupSearchWiki(query);
    const searchResult = await verifyAndDownload(searchCandidates, query, contextText, outputPath);
    if (searchResult) return searchResult;
  }

  console.log(
    `No relevant copyright-safe background found for queries [${queries.join(', ')}]; leaving background empty.`
  );
  return null;
}

/** Backward-compatible wrapper returning only the saved file path or null. */
export async function fetchCityBackground(
  queryOrOptions,
  outputPath = path.resolve('data/bg_image.jpg')
) {
  const result = await fetchRelevantBackground(queryOrOptions, outputPath);
  return result ? result.path : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const query = process.argv.slice(2).join(' ').trim();
  if (!query) {
    console.error('Usage: node scripts/fetch_city_bg.mjs "<specific topic or place>"');
    process.exit(1);
  }
  const result = await fetchRelevantBackground(query);
  if (result) {
    console.log(`Attribution: ${result.credit}`);
  }
}
