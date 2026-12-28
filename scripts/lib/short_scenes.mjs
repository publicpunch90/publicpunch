/**
 * Give every scene its speaker, start a vertical Short on the animated cover (cold_open) for its
 * first sentence, and hand the cover to the last scene for the "loop" ending.
 */
export function prepareShortScenes(specs, ep, { vertical = true } = {}) {
  for (const spec of specs) {
    spec.data = { ...(spec.data || {}), voiced_by: String(spec.chapter?.speaker || 'narrator').toLowerCase() };
  }
  const coverBig = String(ep?.cover?.big || '').trim();
  if (vertical && coverBig && ep.cold_open !== false && specs.length > 1 && specs[0].scene !== 'cold_open') {
    const first = specs[0];
    const firstEnd = first.cues?.sentences?.[0]?.endSec ?? 2.0;
    const switchAt = Math.max(1.6, Math.min(3.0, firstEnd + 0.15, first.durationSec - 0.8));
    const d = first.data;
    first.data = {
      cover: ep.cover,
      next_scene: first.scene,
      next_data: d,
      switch_at: Number(switchAt.toFixed(3)),
      voiced_by: d.voiced_by,
      mood: d.mood,
      line: d.line,
      title: d.title,
      question: d.question
    };
    first.scene = 'cold_open';
  }
  const last = specs[specs.length - 1];
  if (vertical && last && last.scene === 'question_ending' && ep?.cover) {
    last.data = { ...last.data, cover: ep.cover };
  }
  return specs;
}
