/**
 * Pace of the picture. Every scene is cut into short shots, so something changes every 2 to 3 seconds:
 * the wide view, a close view, or a "punch" card with 1 to 3 big words at the moment they are spoken.
 *
 * Words come from the script's own `punch` list. Without one, spoken figures are used ("972 కోట్లు").
 */
const UNITS = 'వేల|వేలు|లక్ష|లక్షా|లక్షల|లక్షలు|కోటి|కోట్ల|కోట్లు|కోట్లకి|శాతం|ఏళ్ళు|ఏళ్లు|ఏళ్ళ|ఏళ్ల|ఎకరాలు|ఎకరాల|పేజీలు|పేజీల|మంది|కిలోలు|కిలోల|రూపాయలు|రోజులు|నిమిషాలు|టన్నులు|గ్రామాలు|కుటుంబాలు|ఊళ్లు|ఊళ్ళు';
// Telugu words often run together with their ending, so a unit only counts when the word stops there.
const FIGURE = new RegExp(`₹?\\d[\\d,.]*\\d*(?:\\s+(?:${UNITS})(?![\\p{L}\\p{M}])){1,3}`, 'gu');
const norm = (s) => String(s || '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export const punchWordCount = (s) => norm(s.replace(/(\d)[,.](?=\d)/g, '$1')).split(' ').filter(Boolean).length;

/** Figures said aloud, each short enough for a card. */
export function figuresIn(text = '') {
  return [...String(text).matchAll(FIGURE)].map((m) => m[0].trim()).filter((s) => punchWordCount(s) <= 3);
}

/** When a phrase is spoken, from the sentence timings. Null when it is not in the narration. */
export function spokenAt(phrase, sentences = [], after = -1) {
  const want = String(phrase).trim();
  for (const s of sentences) {
    const text = String(s.text || '');
    for (let i = text.indexOf(want); want && i >= 0; i = text.indexOf(want, i + 1)) {
      const span = (s.endSec ?? s.startSec + 1) - s.startSec;
      const start = s.startSec + (span * i) / text.length;
      if (start > after) return { start, end: s.startSec + (span * (i + want.length)) / text.length };
    }
  }
  return null;
}

/** Words the scene itself already shows: a card would only repeat them. */
function shownIn(data) {
  if (!data || typeof data !== 'object') return '';
  return norm(Object.entries(data).filter(([k]) => !['cover', 'next_data', 'badge_tag'].includes(k))
    .map(([, v]) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v))).join(' '));
}

/**
 * Plan the shots of one scene: [{ at, kind: 'wide'|'close'|'punch', text?, tint? }], first shot at 0.
 * `from` keeps the opening untouched (a Short's cover).
 */
export function planShots({ sentences = [], durationSec = 0, data = {}, punch = null, vertical = true, from = 0, first = 0, still = false } = {}) {
  const dur = Number(durationSec) || 0;
  if (still || dur <= 0) return [];
  const maxGap = vertical ? 2.6 : 3.6;
  const minGap = vertical ? 0.9 : 1.2;
  const cardGap = vertical ? 2.2 : 6;
  const lastCut = dur - minGap;
  const explicit = Array.isArray(punch);
  const narration = sentences.map((s) => s.text || '').join(' ');
  const shown = explicit ? '' : shownIn(data);

  const cards = [];
  let after = -1;
  for (const text of explicit ? punch : figuresIn(narration)) {
    const hit = spokenAt(text, sentences, after);
    if (!hit) continue;
    after = hit.start;
    if (shown.includes(norm(text))) continue;
    const at = Math.max(from, hit.start - 0.08);
    const end = Math.min(dur, at + Math.max(1.1, Math.min(1.9, hit.end - hit.start + 0.45)));
    const prev = cards.at(-1);
    if (at > lastCut || (prev && at < prev.at + (explicit ? prev.end - prev.at : cardGap))) continue;
    cards.push({ at, end: dur - end < minGap ? dur : end, text });
  }

  // Cut at sentence starts first, then split whatever is still too long.
  const inCard = (t) => cards.some((c) => t > c.at - minGap && t < c.end + minGap);
  const marks = [{ at: 0 }, ...cards.flatMap((c) => [{ at: c.at, card: c }, ...(c.end < dur ? [{ at: c.end }] : [])])];
  for (const s of sentences) {
    if (s.startSec > Math.max(from, minGap) && s.startSec < lastCut && !inCard(s.startSec)
      && marks.every((m) => Math.abs(m.at - s.startSec) >= minGap)) marks.push({ at: s.startSec });
  }
  marks.sort((a, b) => a.at - b.at || (a.card ? 1 : -1));
  const cuts = [];
  marks.forEach((m, i) => {
    if (m.card && cuts.length && cuts.at(-1).at === m.at) cuts.pop();
    cuts.push(m);
    if (m.card) return;
    const start = Math.max(m.at, from);
    const gap = (marks[i + 1]?.at ?? dur) - start;
    const parts = Math.ceil(gap / maxGap);
    for (let k = 1; k < parts; k++) cuts.push({ at: start + (gap * k) / parts });
  });

  let close = first % 2 === 1;
  let tint = first;
  return cuts.map((c) => {
    const at = Number(c.at.toFixed(3));
    if (c.card) return { at, kind: 'punch', text: c.card.text, tint: tint++ % 3 };
    const kind = at < from ? 'wide' : close ? 'close' : 'wide';
    if (at >= from) close = !close;
    return { at, kind };
  });
}

/** Give every scene of a video its shots. */
export function addShots(specs, { vertical = true } = {}) {
  specs.forEach((spec, i) => {
    const d = spec.data || {};
    const opening = spec.scene === 'cold_open';
    spec.cues = {
      ...spec.cues,
      shots: planShots({
        sentences: spec.cues?.sentences,
        durationSec: spec.durationSec,
        data: opening ? d.next_data : d,
        punch: spec.chapter?.punch,
        vertical,
        from: opening ? d.switch_at || 0 : 0,
        first: i,
        still: d.camera === false || d.ending_style === 'loop'
      })
    };
  });
  return specs;
}

/** Longest time one picture stays, in seconds. A Short's cover gives way to the first scene: that is a change too. */
export function longestShot(specs = []) {
  return Math.max(0, ...specs.flatMap((s) => {
    const cuts = (s.cues?.shots || []).map((x) => x.at);
    if (!cuts.length) return [];
    if (s.scene === 'cold_open' && s.data?.switch_at > 0) cuts.push(s.data.switch_at);
    return [...cuts, s.durationSec].sort((a, b) => a - b).map((at, i, all) => at - (all[i - 1] ?? 0));
  }));
}
