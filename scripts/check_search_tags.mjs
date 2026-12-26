// npm run tags:check                    check every script that is waiting to be posted
// npm run tags:check -- avva_02_cyber   also print that video's tags, ready to paste into YouTube Studio
import fs from 'node:fs';
import path from 'node:path';
import { buildSearchMeta, checkSearchEntry, loadSearchConfig, youtubeTagsLength } from './lib/search_tags.mjs';

const config = loadSearchConfig();
const showId = process.argv[2];
let bad = 0;
let total = 0;

for (const dir of ['queue', 'ready', 'hold']) {
  const full = path.resolve('content', dir);
  if (!fs.existsSync(full)) continue;
  for (const file of fs.readdirSync(full).filter((f) => f.endsWith('.json')).sort()) {
    const script = JSON.parse(fs.readFileSync(path.join(full, file), 'utf-8'));
    const problems = checkSearchEntry(script, config);
    total++;
    if (problems.length) {
      bad++;
      console.log(`❌ ${dir}/${file}\n   - ${problems.join('\n   - ')}`);
    }
  }
}
console.log(`${total - bad} of ${total} scripts have good search tags.`);

if (showId) {
  const meta = buildSearchMeta(showId, { config, isShort: !showId.startsWith('long_') });
  console.log(`\n${showId}${meta.listed ? '' : ' (no entry: channel tags only)'}`);
  console.log(`\nDescription sentence:\n${meta.about}`);
  console.log(`\nYouTube tags (${youtubeTagsLength(meta.youtubeTags)}/500):\n${meta.youtubeTags.join(', ')}`);
  console.log(`\nYouTube hashtags:\n${meta.youtubeHashtags.join(' ')}`);
  console.log(`\nInstagram hashtags:\n${meta.instagramHashtags.join(' ')}`);
}
process.exitCode = bad ? 1 : 0;
