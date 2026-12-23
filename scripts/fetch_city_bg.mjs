import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const USER_AGENT = 'PublicPunchCivicBot/1.0 (https://github.com/publicpunch90/publicpunch)';

/**
 * Fetch a real city/town photo from Wikipedia/Wikimedia Commons (free, $0/month, no API key).
 * Uses Wikipedia's pageimages API first, then falls back to Wikimedia Commons search.
 */
export async function fetchCityBackground(locationQuery, outputPath = path.resolve('data/bg_image.jpg')) {
  if (!locationQuery?.trim()) return null;

  const clean = locationQuery.trim();
  const wikiTitles = [clean, `${clean}, Andhra Pradesh`, 'Andhra Pradesh'];

  for (const title of wikiTitles) {
    try {
      const apiUrl =
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}` +
        `&prop=pageimages&pithumbsize=1280&redirects=1&format=json`;
      const res = await fetch(apiUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) continue;

      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});
      const thumbUrl = pages.find((p) => p?.thumbnail?.source)?.thumbnail?.source;
      if (!thumbUrl) continue;

      const imgRes = await fetch(thumbUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!imgRes.ok) continue;

      const buffer = Buffer.from(await imgRes.arrayBuffer());
      if (buffer.length < 10_000) continue;

      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, buffer);
      console.log(`Saved city background (${title}) to ${outputPath}`);
      return outputPath;
    } catch (err) {
      console.log(`Wikipedia image lookup failed for "${title}": ${err.message}`);
    }
  }

  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const query = process.argv.slice(2).join(' ') || 'Kurnool';
  await fetchCityBackground(query);
}
