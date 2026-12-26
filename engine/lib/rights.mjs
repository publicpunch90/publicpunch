import fs from 'node:fs';
import path from 'node:path';

const FOLDERS = ['assets/bgm', 'assets/voice', 'assets/images', 'templates/animated/fonts'];

/** Files used in videos that have no line in assets/rights.json. */
export function missingRights(root = '.') {
  const known = new Set(JSON.parse(fs.readFileSync(path.join(root, 'assets/rights.json'), 'utf-8')).files.filter((f) => f.licence && f.by).map((f) => f.file));
  return FOLDERS.flatMap((dir) => {
    const full = path.join(root, dir);
    return fs.existsSync(full) ? fs.readdirSync(full).filter((f) => /\.(?:mp3|wav|m4a|png|jpe?g|webp|woff2?|ttf|otf)$/i.test(f)).map((f) => `${dir}/${f}`) : [];
  }).filter((f) => !known.has(f));
}
