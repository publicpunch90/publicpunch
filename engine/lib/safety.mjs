import { beatsOf } from './check.mjs';
import { loadLanguage } from './language.mjs';

/**
 * Things a person must read before a script is recorded. It finds words, not meaning,
 * so a clean result is not legal advice and does not replace a careful reading.
 */
export function checkSafety(script, profile, { lang = loadLanguage(profile.language) } = {}) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  if (!lang) return { ads: 'unknown', items };
  const lines = [script.title, script.thumbnail_text, ...beatsOf(script).map((b) => b.line)].map((l) => String(l || ''));
  const quote = (l) => `"${l.length > 70 ? `${l.slice(0, 70)}…` : l}"`;

  const expert = lines.find((l) => lang.expert_claim.test(l));
  add('safe_persona', 'fix', !expert, `Someone speaks as an expert: ${quote(expert || '')}. Let the document be the authority.`);
  const accused = lines.find((l) => lang.accusation.test(l) && lang.office.test(l));
  add('safe_accusation', 'improve', !accused, `Reads like an accusation against an office holder: ${quote(accused || '')}. Say what the document says and give the reply. Ask a lawyer if a name is used.`);
  const real = (script.claims || []).some((c) => /\.(?:gov|nic)\.in|prsindia\.org|cag\.gov\.in|rbi\.org\.in|who\.int/i.test(c.source_url || ''));
  const election = lines.find((l) => lang.election.test(l));
  add('safe_election', 'improve', !election || real, 'Talks about voting or elections without an official source.');

  const graphic = lines.find((l) => lang.graphic.test(l));
  const sensitive = lines.find((l) => lang.sensitive.test(l));
  add('safe_ads', 'improve', !graphic && !sensitive, `May earn limited ads because of: ${quote(graphic || sensitive || '')}. That can be the right choice. Keep it factual and calm.`);
  return { ads: graphic ? 'at risk' : sensitive ? 'may be limited' : 'likely full', items };
}

/** Lines to listen to twice: letters and figures that voices, human or computer, often read wrongly. */
export function linesToHear(script) {
  return beatsOf(script).map((b, i) => {
    const hard = [
      ...(b.line.match(/[A-Za-z][A-Za-z.&-]*/g) || []),
      ...(b.line.match(/[₹%]?\s?\d[\d,.:/-]*\s?%?/g) || []).map((x) => x.trim())
    ].map((x) => x.replace(/[,.]+$/, '')).filter(Boolean);
    return { beat: i + 1, line: b.line, hard: [...new Set(hard)] };
  }).filter((x) => x.hard.length);
}

/** Text YouTube turns into a "View corrections" card. The word must be in English, after the chapters. */
export function correctionText(entries) {
  return entries.length ? `Corrections:\n${entries.map((e) => `${e.time} ${e.right}`).join('\n')}` : '';
}
