import fs from 'node:fs';

const KEYS = ['greeting', 'farewell', 'turn', 'big_unit', 'comparison', 'accusation', 'office', 'election', 'sensitive', 'graphic', 'expert_claim'];

/** Word patterns for one language, or null when nobody has written engine/lang/<code>.json yet. */
export function loadLanguage(code) {
  if (!/^[a-z]{2,3}$/.test(String(code))) return null;
  const file = new URL(`../lang/${code}.json`, import.meta.url);
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
  const patterns = Object.fromEntries(KEYS.map((k) => {
    if (!raw[k]) throw new Error(`engine/lang/${code}.json is missing "${k}".`);
    return [k, new RegExp(raw[k], 'iu')];
  }));
  // Optional: phrases that say nothing, and written words with what people really say.
  return { ...patterns, weak: raw.weak ? new RegExp(raw.weak, 'iu') : null, formal: raw.formal || {} };
}

/** Written words found in a text (matched at the start of a word), as [written, spoken] pairs. */
export function formalWords(text, formal = {}) {
  return Object.entries(formal).filter(([word]) => new RegExp(`(?<![\\p{L}\\p{M}])${word}`, 'iu').test(text));
}
