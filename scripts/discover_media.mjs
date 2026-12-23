import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  evaluateCommonsLicense,
  fetchRelevantBackground,
  isGenericQuery
} from './fetch_city_bg.mjs';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';
const DEFAULT_MANIFEST_PATH = path.resolve('data/media_manifest.json');
const DEFAULT_BG_PATH = path.resolve('data/bg_image.jpg');

const OPEN_LICENSE_RE = /^(cc[- ]by(?:[- ]sa)?|cc0\b|godl|public domain\b|pd\b|pd-|attribution\b)/i;
const AI_OR_FAKE_RE =
  /\b(ai[- ]?generated|midjourney|dall[- ]?e|stable[- ]?diffusion|flux|generated\s+by\s+ai|synthetic|concept\s+art|artist'?s?\s+impression|cgi|3d\s+render)\b/i;

const VIDEO_MIME_RE = /^video\/(mp4|webm|ogg)$/i;

/** Strip HTML tags from Wikimedia metadata strings. */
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

/** Fetch JSON with one polite retry on transient HTTP errors. */
async function fetchJsonWithRetry(url, headers = { 'User-Agent': USER_AGENT }) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.ok) return await res.json();
      if ([429, 500, 502, 503, 504].includes(res.status) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
        continue;
      }
      return null;
    } catch {
      if (attempt >= 2) return null;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  return null;
}

/** Reject any asset whose title/description/credit suggests AI generation or synthetic imagery. */
export function isSyntheticAsset(text = '') {
  return AI_OR_FAKE_RE.test(String(text));
}

/** Evaluate Wikimedia Commons video metadata for license-safe real footage. */
export function evaluateCommonsVideo(imageInfo, title = '') {
  if (!imageInfo) return { ok: false, reason: 'missing imageinfo' };

  const mime = String(imageInfo.mime || '').toLowerCase();
  if (!VIDEO_MIME_RE.test(mime)) {
    return { ok: false, reason: `unsupported video mime: ${mime}` };
  }

  const em = imageInfo.extmetadata || {};
  const descText = `${title} ${stripHtml(em.ImageDescription?.value || '')} ${stripHtml(em.ObjectName?.value || '')}`;
  if (isSyntheticAsset(descText)) {
    return { ok: false, reason: 'synthetic/AI-generated indicator detected' };
  }

  const nonFree = String(em.NonFree?.value || '').trim().toLowerCase();
  if (nonFree === 'true') return { ok: false, reason: 'marked NonFree' };

  const license = stripHtml(em.LicenseShortName?.value || '');
  if (!license || !OPEN_LICENSE_RE.test(license)) {
    return { ok: false, reason: `unlicensed or non-open video: ${license || 'missing'}` };
  }

  if (/(\bnc\b|-nc|non-?commercial|\bnd\b|-nd|no[- ]?derivatives|fair\s*use)/i.test(license)) {
    return { ok: false, reason: `restricted license: ${license}` };
  }

  const rawAuthor = stripHtml(em.Artist?.value || em.Credit?.value || '');
  const author = rawAuthor.length > 52 ? `${rawAuthor.slice(0, 49).trim()}...` : rawAuthor;
  const isPd = /^(cc0\b|public domain\b|pd\b|pd-)/i.test(license);
  const credit = isPd
    ? `Video: Wikimedia Commons (${license})`
    : `Video: ${author || 'Wikimedia Commons'} (${license}) · Wikimedia Commons`;

  return {
    ok: true,
    license,
    author,
    credit,
    mime,
    url: imageInfo.url || '',
    thumbUrl: imageInfo.thumburl || '',
    width: imageInfo.width || 0,
    height: imageInfo.height || 0,
    sourcePageUrl: imageInfo.descriptionurl || ''
  };
}

/** Tier 1: Real, openly licensed portrait of an MP or MLA from Wikipedia / Wikimedia Commons. */
export async function discoverRepresentativePortrait({ name, wikiTitle }, outputPath = DEFAULT_BG_PATH) {
  const candidates = [wikiTitle, name].filter((s) => typeof s === 'string' && s.trim());
  const seen = new Set();

  for (const title of candidates) {
    const clean = title.trim();
    if (seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());

    const apiUrl =
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(clean)}` +
      `&prop=pageimages&pithumbsize=1280&piprop=thumbnail|original|name&redirects=1&format=json`;
    const data = await fetchJsonWithRetry(apiUrl);
    const page = Object.values(data?.query?.pages || {}).find(
      (p) => p?.missing === undefined && p?.pageimage
    );
    if (!page?.pageimage) continue;
    if (/\.(svg|gif)$/i.test(page.pageimage)) continue;

    const imgUrl = page.thumbnail?.source || page.original?.source;
    if (!imgUrl) continue;

    const commonsUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(`File:${page.pageimage}`)}` +
      `&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
    const commonsData = await fetchJsonWithRetry(commonsUrl);
    const commonsPage = Object.values(commonsData?.query?.pages || {}).find(
      (p) => p?.missing === undefined
    );
    const info = commonsPage?.imageinfo?.[0];
    const em = info?.extmetadata || {};
    if (isSyntheticAsset(`${page.pageimage} ${stripHtml(em.ImageDescription?.value || '')}`)) {
      continue;
    }

    const licenseCheck = evaluateCommonsLicense(info);
    if (!licenseCheck.ok || !OPEN_LICENSE_RE.test(licenseCheck.license || '')) {
      console.log(
        `Portrait skipped (${page.pageimage}): ${licenseCheck.reason || licenseCheck.license}`
      );
      continue;
    }

    const downloaded = await downloadAsset(imgUrl, outputPath, 'image/');
    if (!downloaded) continue;

    console.log(
      `[media:rep_portrait] Saved licensed portrait "${page.title}" (${page.pageimage}, ${licenseCheck.license})`
    );
    return {
      tier: 'rep_portrait',
      media_type: 'image',
      title: page.title,
      filename: page.pageimage,
      local_path: outputPath,
      url: imgUrl,
      width: page.thumbnail?.width || page.original?.width || info?.width || 0,
      height: page.thumbnail?.height || page.original?.height || info?.height || 0,
      mime: info?.mime || 'image/jpeg',
      license: licenseCheck.license,
      author: licenseCheck.author,
      credit: licenseCheck.credit,
      source_provider: 'wikimedia_commons',
      source_page_url: licenseCheck.sourceUrl,
      verified_real: true,
      ai_generated: false
    };
  }

  return null;
}

/** Search Wikimedia Commons for authentic, openly licensed video footage (best effort). */
export async function searchCommonsVideos(query, tier = 'project_infra', limit = 4) {
  if (!query?.trim() || isGenericQuery(query)) return [];

  const searchQuery = `filetype:video ${query.trim()}`;
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
    `&gsrsearch=${encodeURIComponent(searchQuery)}&gsrlimit=${limit}` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=640&format=json`;

  const data = await fetchJsonWithRetry(url);
  if (!data || data.error) {
    return [];
  }

  const pages = Object.values(data?.query?.pages || {}).sort(
    (a, b) => (a.index || 0) - (b.index || 0)
  );
  const results = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const check = evaluateCommonsVideo(info, page.title || '');
    if (!check.ok) continue;

    results.push({
      tier,
      media_type: 'video',
      title: page.title?.replace(/^File:/i, '') || query,
      filename: page.title?.replace(/^File:/i, '') || '',
      local_path: null,
      url: check.url,
      thumb_url: check.thumbUrl,
      width: check.width,
      height: check.height,
      mime: check.mime,
      license: check.license,
      author: check.author,
      credit: check.credit,
      source_provider: 'wikimedia_commons',
      source_page_url: check.sourcePageUrl,
      verified_real: true,
      ai_generated: false
    });
  }

  return results;
}

/** Optional Tier 5: Licensed stock photo/video via Pexels API (only if PEXELS_API_KEY is set). */
export async function searchPexelsStock(query, { type = 'both', limit = 3 } = {}) {
  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey || !query?.trim()) return [];

  const headers = { Authorization: apiKey, 'User-Agent': USER_AGENT };
  const assets = [];

  if (type === 'photo' || type === 'both') {
    const data = await fetchJsonWithRetry(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${limit}`,
      headers
    );
    for (const p of data?.photos || []) {
      const alt = p.alt || '';
      if (isSyntheticAsset(alt)) continue;
      assets.push({
        tier: 'licensed_stock',
        media_type: 'image',
        title: alt || query,
        url: p.src?.large2x || p.src?.large || p.src?.original || '',
        thumb_url: p.src?.medium || '',
        width: p.width || 0,
        height: p.height || 0,
        mime: 'image/jpeg',
        license: 'Pexels License',
        author: p.photographer || 'Pexels Contributor',
        credit: `Photo: ${p.photographer || 'Contributor'} · Pexels`,
        source_provider: 'pexels',
        source_page_url: p.url || '',
        verified_real: true,
        ai_generated: false
      });
    }
  }

  if (type === 'video' || type === 'both') {
    const data = await fetchJsonWithRetry(
      `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=${limit}`,
      headers
    );
    for (const v of data?.videos || []) {
      const file =
        (v.video_files || []).find((f) => f.quality === 'hd' && f.width >= 720) ||
        (v.video_files || [])[0];
      if (!file?.link) continue;
      assets.push({
        tier: 'licensed_stock',
        media_type: 'video',
        title: `${query} (stock video)`,
        url: file.link,
        thumb_url: v.image || '',
        width: file.width || v.width || 0,
        height: file.height || v.height || 0,
        mime: file.file_type || 'video/mp4',
        license: 'Pexels License',
        author: v.user?.name || 'Pexels Contributor',
        credit: `Video: ${v.user?.name || 'Contributor'} · Pexels`,
        source_provider: 'pexels',
        source_page_url: v.url || '',
        verified_real: true,
        ai_generated: false
      });
    }
  }

  return assets;
}

/** Optional Tier 5: Licensed stock photo/video via Pixabay API (only if PIXABAY_API_KEY is set). */
export async function searchPixabayStock(query, { type = 'both', limit = 3 } = {}) {
  const apiKey = process.env.PIXABAY_API_KEY?.trim();
  if (!apiKey || !query?.trim()) return [];

  const assets = [];

  if (type === 'photo' || type === 'both') {
    const data = await fetchJsonWithRetry(
      `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&image_type=photo&safesearch=true&per_page=${limit}`
    );
    for (const hit of data?.hits || []) {
      if (isSyntheticAsset(hit.tags || '')) continue;
      assets.push({
        tier: 'licensed_stock',
        media_type: 'image',
        title: hit.tags || query,
        url: hit.largeImageURL || hit.webformatURL || '',
        thumb_url: hit.previewURL || '',
        width: hit.imageWidth || 0,
        height: hit.imageHeight || 0,
        mime: 'image/jpeg',
        license: 'Pixabay Content License',
        author: hit.user || 'Pixabay Contributor',
        credit: `Photo: ${hit.user || 'Contributor'} · Pixabay`,
        source_provider: 'pixabay',
        source_page_url: hit.pageURL || '',
        verified_real: true,
        ai_generated: false
      });
    }
  }

  if (type === 'video' || type === 'both') {
    const data = await fetchJsonWithRetry(
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(query)}&safesearch=true&per_page=${limit}`
    );
    for (const hit of data?.hits || []) {
      if (isSyntheticAsset(hit.tags || '')) continue;
      const file = hit.videos?.large || hit.videos?.medium || hit.videos?.small;
      if (!file?.url) continue;
      assets.push({
        tier: 'licensed_stock',
        media_type: 'video',
        title: hit.tags || query,
        url: file.url,
        thumb_url: '',
        width: file.width || 0,
        height: file.height || 0,
        mime: 'video/mp4',
        license: 'Pixabay Content License',
        author: hit.user || 'Pixabay Contributor',
        credit: `Video: ${hit.user || 'Contributor'} · Pixabay`,
        source_provider: 'pixabay',
        source_page_url: hit.pageURL || '',
        verified_real: true,
        ai_generated: false
      });
    }
  }

  return assets;
}

/** Download a verified image URL to disk, rejecting HTML/SVG/tiny responses. */
async function downloadAsset(url, outputPath, expectedMimePrefix = 'image/') {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith(expectedMimePrefix) || /svg|gif/i.test(contentType)) {
      return false;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 15_000) return false;
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, buf);
    return true;
  } catch {
    return false;
  }
}

/** Save media manifest JSON for auditability and downstream rendering/editing. */
export function saveMediaManifest(manifest, manifestPath = DEFAULT_MANIFEST_PATH) {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifestPath;
}

/**
 * Real-World Media Discovery & Asset Collection Engine.
 * Strictly prioritizes authentic, openly licensed real photos and real videos:
 *   1. Real MP / MLA portrait (if repName / wikiTitle provided)
 *   2. Real government infrastructure / project photo & video footage
 *   3. Real Indian city / town / village photo & video footage
 *   4. Real government events / parliamentary proceedings (when relevant)
 *   5. Licensed stock footage (Pexels / Pixabay, ONLY when API keys exist & local media unavailable)
 *
 * NEVER generates or substitutes AI-generated images.
 */
export async function discoverMediaAssets({
  repName = '',
  wikiTitle = '',
  role = '',
  queries = [],
  city = '',
  context = '',
  stockQuery = '',
  outputPath = DEFAULT_BG_PATH,
  manifestPath = DEFAULT_MANIFEST_PATH,
  includeVideos = true,
  saveManifest = true
} = {}) {
  const discovered = [];
  let selectedImage = null;

  // Tier 1: Real MP/MLA portrait
  if (repName || wikiTitle) {
    const portrait = await discoverRepresentativePortrait({ name: repName, wikiTitle }, outputPath);
    if (portrait) {
      discovered.push(portrait);
      selectedImage = portrait;
    }
  }

  // Tier 2 & 3: Real government infrastructure / project / city / town / village photo
  const wikiQueries = [
    ...(Array.isArray(queries) ? queries : []),
    city
  ].filter((q) => typeof q === 'string' && q.trim() && !isGenericQuery(q));

  if (!selectedImage && wikiQueries.length > 0) {
    const bgMeta = await fetchRelevantBackground(
      { queries, city, context },
      outputPath
    );
    if (bgMeta && !isSyntheticAsset(`${bgMeta.title} ${bgMeta.pageimage}`)) {
      const tier =
        queries && queries.length > 0 && queries.some((q) => q && q !== city)
          ? 'project_infra'
          : 'place_landmark';
      const asset = {
        tier,
        media_type: 'image',
        title: bgMeta.title,
        filename: bgMeta.pageimage,
        local_path: bgMeta.path,
        url: bgMeta.sourceUrl,
        mime: bgMeta.pageimage?.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
        license: bgMeta.license,
        author: bgMeta.author,
        credit: bgMeta.credit,
        source_provider: 'wikimedia_commons',
        source_page_url: bgMeta.sourceUrl,
        verified_real: true,
        ai_generated: false
      };
      discovered.push(asset);
      selectedImage = asset;
    }
  }

  // Tier 4: Real government / parliamentary venue photo when role is MP/MLA and still no image
  if (!selectedImage && (role === 'MP' || role === 'MLA')) {
    const govQuery =
      role === 'MP' ? 'Sansad Bhavan New Delhi' : 'Andhra Pradesh Secretariat';
    const govMeta = await fetchRelevantBackground({ queries: [govQuery], context: govQuery }, outputPath);
    if (govMeta) {
      const govAsset = {
        tier: 'gov_event_parliament',
        media_type: 'image',
        title: govMeta.title,
        filename: govMeta.pageimage,
        local_path: govMeta.path,
        url: govMeta.sourceUrl,
        mime: govMeta.pageimage?.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
        license: govMeta.license,
        author: govMeta.author,
        credit: govMeta.credit,
        source_provider: 'wikimedia_commons',
        source_page_url: govMeta.sourceUrl,
        verified_real: true,
        ai_generated: false
      };
      discovered.push(govAsset);
      selectedImage = govAsset;
    }
  }

  // Real video footage discovery (Wikimedia Commons open-licensed videos)
  if (includeVideos) {
    const videoTargets = [...new Set(wikiQueries)].slice(0, 2);
    for (const q of videoTargets) {
      const videos = await searchCommonsVideos(q, q === city ? 'place_landmark' : 'project_infra', 3);
      discovered.push(...videos);
      if (videos.length > 0) break;
    }
  }

  // Tier 5: Licensed stock footage fallback ONLY when authentic local media is unavailable
  const hasRealVideo = discovered.some((a) => a.media_type === 'video');
  const effectiveStockQuery = (stockQuery || wikiQueries[0] || city || '').trim();
  if ((!selectedImage || (includeVideos && !hasRealVideo)) && effectiveStockQuery) {
    const needType = !selectedImage && includeVideos && !hasRealVideo
      ? 'both'
      : !selectedImage
        ? 'photo'
        : 'video';

    const pexelsAssets = await searchPexelsStock(effectiveStockQuery, { type: needType, limit: 3 });
    const pixabayAssets =
      pexelsAssets.length === 0
        ? await searchPixabayStock(effectiveStockQuery, { type: needType, limit: 3 })
        : [];
    const stockAssets = [...pexelsAssets, ...pixabayAssets];

    if (stockAssets.length > 0) {
      discovered.push(...stockAssets);
      if (!selectedImage) {
        const stockImg = stockAssets.find((a) => a.media_type === 'image' && a.url);
        if (stockImg && (await downloadAsset(stockImg.url, outputPath, 'image/'))) {
          stockImg.local_path = outputPath;
          selectedImage = stockImg;
          console.log(`[media:licensed_stock] Saved stock photo (${stockImg.source_provider}) to ${outputPath}`);
        }
      }
    }
  }

  const manifest = {
    generated_at: new Date().toISOString(),
    policy: 'real_world_only_no_ai_substitutes',
    query_context: { repName, wikiTitle, role, queries, city, stockQuery: effectiveStockQuery },
    selected_image: selectedImage,
    video_count: discovered.filter((a) => a.media_type === 'video').length,
    image_count: discovered.filter((a) => a.media_type === 'image').length,
    assets: discovered
  };

  if (saveManifest) {
    saveMediaManifest(manifest, manifestPath);
  }

  return manifest;
}

/** CLI runner: node scripts/discover_media.mjs --query "Polavaram Project" [--city "Polavaram"] [--role mp --name "..."] */
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const getFlag = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : '';
  };

  const query = getFlag('--query');
  const city = getFlag('--city');
  const name = getFlag('--name');
  const role = getFlag('--role').toUpperCase();
  const stockQuery = getFlag('--stock-query');

  if (!query && !city && !name) {
    console.error(
      'Usage: node scripts/discover_media.mjs [--query "Polavaram Project"] [--city "Kurnool"] [--role MP|MLA --name "..."] [--stock-query "..."]'
    );
    process.exit(1);
  }

  const manifest = await discoverMediaAssets({
    repName: name,
    wikiTitle: name,
    role,
    queries: query ? [query] : [],
    city,
    context: [query, city, name].filter(Boolean).join(' '),
    stockQuery
  });

  console.log(
    `Media discovery complete: ${manifest.image_count} image(s), ${manifest.video_count} video(s). Manifest saved to ${DEFAULT_MANIFEST_PATH}.`
  );
  if (manifest.selected_image) {
    console.log(
      `Selected image [${manifest.selected_image.tier}]: ${manifest.selected_image.title} — ${manifest.selected_image.credit}`
    );
  } else {
    console.log('Selected image: none (clean gradient background; zero AI substitutes used).');
  }
}
