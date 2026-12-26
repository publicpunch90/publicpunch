/** Scoring ideas before anyone writes. Points are 0 to 3 and a person enters them, except demand. */

export const CRITERIA = Object.freeze({
  stake: { weight: 20, ask: "Does it touch the viewer's own money, home, school or rights?" },
  proof: { weight: 15, ask: 'Is there an official document? 3 = opened, with the page noted.' },
  visual: { weight: 15, ask: 'Is there one real object that carries the story?' },
  demand: { weight: 15, ask: 'Do people already look for it? The radar can fill this in.' },
  promise: { weight: 15, ask: 'Is the title and picture clear in 2 seconds?' },
  gap: { weight: 10, ask: 'Is a good Telugu video on this missing?' },
  shelf_life: { weight: 10, ask: 'Will it still matter in a year?' }
});

const KILL = {
  accuses_without_record: 'Accuses a named person without a court, audit or official record',
  blames_community: 'Blames a caste or religion',
  personal_advice: 'Gives personal medical, legal or investment advice',
  harms_child: 'Shows an identifiable child in a harmful way'
};
const HOLD = {
  court: 'A court or tribunal is still deciding',
  election: 'An election is near',
  police: 'There is an open police case',
  death: 'It is about a death or disaster'
};

/** Short, long or both. Fairness comes first: some stories mislead when cut down. */
export function chooseFormat(t) {
  if (t.misleads_when_short) return 'long';
  const ideas = Number(t.ideas || 1);
  if (ideas >= 3) return t.has_single_shock ? 'both' : 'long';
  return 'short';
}

export function scoreTopic(topic) {
  const points = topic.points || {};
  for (const [k, v] of Object.entries(points)) {
    if (!CRITERIA[k]) throw new Error(`${topic.id}: unknown criterion "${k}".`);
    if (v !== null && !(Number.isInteger(v) && v >= 0 && v <= 3)) throw new Error(`${topic.id}: "${k}" must be 0, 1, 2, 3 or null.`);
  }
  const known = Object.keys(CRITERIA).filter((k) => Number.isInteger(points[k]));
  const weight = known.reduce((s, k) => s + CRITERIA[k].weight, 0);
  // An unknown answer is left out, never counted as zero.
  const score = weight ? Math.round((known.reduce((s, k) => s + (CRITERIA[k].weight * points[k]) / 3, 0) / weight) * 100) : null;
  const flags = topic.flags || [];
  const kills = flags.filter((f) => KILL[f]).map((f) => KILL[f]);
  if (points.stake === 0) kills.push('Nobody has a personal stake in it');
  if (points.proof === 0) kills.push('It rests on rumour');
  const holds = flags.filter((f) => HOLD[f]).map((f) => HOLD[f]);
  const verdict = kills.length ? 'drop' : score === null ? 'unscored' : score >= 70 ? 'make' : score >= 55 ? 'rework' : 'park';
  return {
    ...topic, score, kills, holds, verdict, format: chooseFormat(topic),
    missing: Object.keys(CRITERIA).filter((k) => !known.includes(k)),
    ready_to_write: verdict === 'make' && points.proof === 3 && !holds.length
  };
}

const ORDER = ['make', 'rework', 'unscored', 'park', 'drop'];
export const rankTopics = (topics) => topics.map(scoreTopic)
  .sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || (b.score ?? 0) - (a.score ?? 0));

/** Demand points from radar results: 3 needs two hits and one from a small channel. */
export function demandFromRadar(topic, rows) {
  const words = (topic.search_terms || []).flatMap((t) => t.toLowerCase().split(/\s+/)).filter((w) => w.length > 3 && w !== 'telugu');
  if (!rows.length || !words.length) return null;
  const hits = rows.filter((r) => r.outlier >= 1 && words.some((w) => String(r.title).toLowerCase().includes(w)));
  if (!hits.length) return 0;
  return hits.length >= 2 ? (hits.some((r) => r.subscribers < 50000) ? 3 : 2) : 1;
}
