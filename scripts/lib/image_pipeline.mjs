import fs from 'node:fs';
import path from 'node:path';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';

// Strictly allowed licenses: CC0, public domain, CC BY, CC BY-SA
export const ALLOWED_STRICT_LICENSE_RE =
  /^(cc0\b|public domain\b|pd\b|pd-|cc[- ]by(?:\s+\d+(?:\.\d+)?(?:\s+\w+)?)?$|cc[- ]by[- ]sa(?:\s+\d+(?:\.\d+)?(?:\s+\w+)?)?$)/i;

const DISALLOWED_LICENSE_RE =
  /non-?free|fair\s*use|all\s*rights\s*reserved|\bnc\b|-nc|non-?commercial|\bnd\b|-nd|no[- ]?derivatives/i;

const REJECT_TERMS_RE =
  /(?:^|[\s_.,-])(logo|map|locator|location|flag|emblem|seal|icon|symbol|chart|graph|diagram|portrait|headshot|selfie|cartoon|painting|sketch|drawing|outline|border|poster|stamp|coin|coat[_ -]?of[_ -]?arms|collage|montage|blueprint|schema|signature|manuscript|certificate|ai[- ]?generated|midjourney|stable[- ]?diffusion|dall[- ]?e|synthetic|rendered)(?:[\s_.,-]|$)/i;

/** Check whether a license string is strictly CC0, Public Domain, CC BY, or CC BY-SA. */
export function isStrictlyAllowedLicense(rawLicense = '') {
  const lic = String(rawLicense || '')
    .replace(/\s+/g, ' ')
    .replace(/\.$/, '')
    .trim();
  if (!lic) return false;
  if (DISALLOWED_LICENSE_RE.test(lic)) return false;
  return ALLOWED_STRICT_LICENSE_RE.test(lic);
}

/** Check whether image title/tags match the target town/landmark and reject logos/maps/portraits/AI. */
export function isImageRelevantAndClean(titleAndTags = '', targetQuery = '') {
  const text = String(titleAndTags || '').toLowerCase();
  if (!text) return false;
  if (REJECT_TERMS_RE.test(text)) return false;

  const stop = new Set(['andhra', 'pradesh', 'india', 'district', 'town', 'city', 'village', 'of', 'the', 'in']);
  const tokens = String(targetQuery || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !stop.has(t));

  if (tokens.length === 0) return false;
  return tokens.some((tok) => text.includes(tok));
}

/** Parse JPEG/PNG header dimensions and verify magic bytes (no extra dependencies). */
export function decodeImageDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) return null;

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return {
      format: 'png',
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20)
    };
  }

  // JPEG signature: FF D8
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const len = buffer.readUInt16BE(offset + 2);
      if (len < 2) break;
      // SOF0..SOF3 contain frame dimensions
      if (marker >= 0xc0 && marker <= 0xc3) {
        return {
          format: 'jpeg',
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7)
        };
      }
      offset += 2 + len;
    }
  }

  return null;
}

function stripHtml(val = '') {
  return String(val || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function downloadAndVerifyImage(url, minWidth, outputPath) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return null;
  const ct = res.headers.get('content-type') || '';
  if (!/^image\/(jpeg|jpg|png)/i.test(ct)) return null;

  const buffer = Buffer.from(await res.arrayBuffer());
  const dims = decodeImageDimensions(buffer);
  if (!dims || dims.width < minWidth) return null;

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, buffer);
  return { path: outputPath, width: dims.width, height: dims.height, format: dims.format };
}

/** Source (a): Wikimedia Commons file search. */
export async function searchWikimediaCommons(query, minWidth, outputPath) {
  const apiUrl =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=12` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&format=json`;
  const res = await fetch(apiUrl, { headers: { 'User-Agent': USER_AGENT } }).catch(() => null);
  if (!res?.ok) return null;

  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {});

  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info || !/^image\/(jpeg|png)$/i.test(info.mime || '')) continue;
    if ((info.width || 0) < minWidth) continue;

    const ext = info.extmetadata || {};
    const title = page.title || '';
    const desc = stripHtml(ext.ImageDescription?.value || '');
    if (!isImageRelevantAndClean(`${title} ${desc}`, query)) continue;

    const rawLicense = stripHtml(ext.LicenseShortName?.value || ext.License?.value || '');
    if (!isStrictlyAllowedLicense(rawLicense)) continue;

    const author = stripHtml(ext.Artist?.value || '') || 'Wikimedia Commons';
    const dlUrl = info.thumbwidth >= minWidth ? info.thumburl : info.url;
    if (!dlUrl) continue;

    const saved = await downloadAndVerifyImage(dlUrl, minWidth, outputPath).catch(() => null);
    if (!saved) continue;

    return {
      ...saved,
      source: 'wikimedia_commons',
      title,
      author,
      license: rawLicense,
      sourceUrl: info.descriptionurl || '',
      credit: `ఫోటో: ${author} (${rawLicense})`
    };
  }
  return null;
}

/** Source (b): Wikipedia page image. */
export async function searchWikipediaPageImage(query, minWidth, outputPath) {
  const apiUrl =
    `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(query)}` +
    `&prop=pageimages&piprop=thumbnail|original|name&pithumbsize=1280&redirects=1&format=json`;
  const res = await fetch(apiUrl, { headers: { 'User-Agent': USER_AGENT } }).catch(() => null);
  if (!res?.ok) return null;

  const data = await res.json();
  const page = Object.values(data?.query?.pages || {}).find((p) => p?.pageimage);
  if (!page?.pageimage) return null;

  const fileTitle = `File:${page.pageimage}`;
  const metaUrl =
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(fileTitle)}` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&format=json`;
  const metaRes = await fetch(metaUrl, { headers: { 'User-Agent': USER_AGENT } }).catch(() => null);
  if (!metaRes?.ok) return null;

  const metaData = await metaRes.json();
  const info = Object.values(metaData?.query?.pages || {})[0]?.imageinfo?.[0];
  if (!info || !/^image\/(jpeg|png)$/i.test(info.mime || '')) return null;
  if ((info.width || 0) < minWidth) return null;

  const ext = info.extmetadata || {};
  const desc = stripHtml(ext.ImageDescription?.value || '');
  if (!isImageRelevantAndClean(`${page.title} ${fileTitle} ${desc}`, query)) return null;

  const rawLicense = stripHtml(ext.LicenseShortName?.value || ext.License?.value || '');
  if (!isStrictlyAllowedLicense(rawLicense)) return null;

  const author = stripHtml(ext.Artist?.value || '') || 'Wikimedia Commons';
  const dlUrl = info.thumbwidth >= minWidth ? info.thumburl : info.url;
  if (!dlUrl) return null;

  const saved = await downloadAndVerifyImage(dlUrl, minWidth, outputPath).catch(() => null);
  if (!saved) return null;

  return {
    ...saved,
    source: 'wikipedia',
    title: page.title,
    author,
    license: rawLicense,
    sourceUrl: info.descriptionurl || '',
    credit: `ఫోటో: ${author} (${rawLicense})`
  };
}

/** Source (c): Openverse API (no API key required). */
export async function searchOpenverse(query, minWidth, outputPath) {
  const apiUrl =
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}` +
    `&license=cc0,pdm,by,by-sa&size=large&page_size=10`;
  const res = await fetch(apiUrl, { headers: { 'User-Agent': USER_AGENT } }).catch(() => null);
  if (!res?.ok) return null;

  const data = await res.json();
  for (const item of data?.results || []) {
    if ((item.width || 0) < minWidth) continue;
    const tagStr = (item.tags || []).map((t) => t.name || t).join(' ');
    if (!isImageRelevantAndClean(`${item.title || ''} ${tagStr}`, query)) continue;

    const rawLicense =
      item.license === 'pdm'
        ? 'Public Domain'
        : `${String(item.license || '').toUpperCase()} ${item.license_version || ''}`.trim();
    if (!isStrictlyAllowedLicense(rawLicense)) continue;

    const saved = await downloadAndVerifyImage(item.url, minWidth, outputPath).catch(() => null);
    if (!saved) continue;

    const author = item.creator || 'Openverse contributor';
    return {
      ...saved,
      source: 'openverse',
      title: item.title || query,
      author,
      license: rawLicense,
      sourceUrl: item.foreign_landing_url || item.url,
      credit: `ఫోటో: ${author} (${rawLicense})`
    };
  }
  return null;
}

/**
 * Resolve a real, strictly licensed (>= 1000px wide) photo in exact order:
 * (a) Wikimedia Commons file search -> (b) Wikipedia page image -> (c) Openverse API.
 * Returns metadata object or null (caller renders designed illustrated template).
 */
export async function fetchStrictBackgroundImage(
  queries = [],
  outputPath = path.resolve('data/bg_image.jpg'),
  options = {}
) {
  const minWidth = Number(options.minWidth ?? 1000);
  const providers = options.providers || {
    commons: searchWikimediaCommons,
    wikipedia: searchWikipediaPageImage,
    openverse: searchOpenverse
  };
  const list = (Array.isArray(queries) ? queries : [queries])
    .map((q) => String(q || '').trim())
    .filter(Boolean);

  for (const query of list) {
    const fromCommons = await providers.commons(query, minWidth, outputPath);
    if (fromCommons) return fromCommons;

    const fromWiki = await providers.wikipedia(query, minWidth, outputPath);
    if (fromWiki) return fromWiki;

    const fromOpenverse = await providers.openverse(query, minWidth, outputPath);
    if (fromOpenverse) return fromOpenverse;
  }

  return null;
}
