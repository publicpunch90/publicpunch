import fs from 'node:fs';
import path from 'node:path';

const words = (text = '') => String(text).trim().split(/\s+/).filter(Boolean);
const PROOF_SCENES = new Set(['source_proof', 'document_check']);

/** Normalise dialogue scripts and scene scripts to one list of spoken beats. */
export function beatsOf(script = {}) {
  const list = Array.isArray(script.dialogue) && script.dialogue.length ? script.dialogue : script.scenes || [];
  return list.map((b) => ({
    line: String(b.line || b.narration || '').trim(),
    scene: String(b.scene || b.visual || ''),
    proof: PROOF_SCENES.has(b.scene) || Boolean(b.proof_screen)
  }));
}

export function estimateSeconds(script, wordsPerMinute) {
  const n = beatsOf(script).reduce((sum, b) => sum + words(b.line).length, 0);
  return Math.round((n / wordsPerMinute) * 60);
}

/** Share of the scene order two scripts have in common (longest common subsequence), 0 to 1. */
export function sceneOrderOverlap(a, b) {
  const x = beatsOf(a).map((s) => s.scene);
  const y = beatsOf(b).map((s) => s.scene);
  if (!x.length || !y.length) return 0;
  let prev = new Array(y.length + 1).fill(0);
  for (const xi of x) {
    const row = [0];
    for (let j = 1; j <= y.length; j++) row[j] = xi === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], row[j - 1]);
    prev = row;
  }
  return prev[y.length] / Math.max(x.length, y.length);
}

/**
 * Editorial check of one script. These are rules of thumb, not a prediction of views.
 * level "fix" = do not release yet; "improve" = worth doing.
 */
export function checkScript(script, profile, { others = [], voiceDir = path.resolve('assets/voice') } = {}) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  const beats = beatsOf(script);
  const isLong = script.type === 'long';
  const title = String(script.title || '').trim();
  const first = beats[0]?.line || '';
  const seconds = estimateSeconds(script, profile.words_per_minute);

  add('title_length', 'fix', title.length > 0 && title.length <= (isLong ? 70 : 50),
    `Title is ${title.length} characters. Keep it within ${isLong ? 70 : 50} so phones do not cut it.`);
  add('title_tension', 'fix', /[?!0-9]|\.\.|…/u.test(title) && !/[^.]\.$/u.test(title),
    'Title should ask, contrast or count something. A plain statement ending in a full stop reads like an encyclopedia.');

  const hookSeconds = (words(first).length / profile.words_per_minute) * 60;
  add('hook_length', 'improve', words(first).length > 0 && hookSeconds <= (isLong ? 15 : 8),
    `First line takes about ${hookSeconds.toFixed(0)} seconds. Reach the surprise within ${isLong ? 15 : 8}.`);

  if (isLong) {
    add('length', 'improve', seconds >= profile.long_minutes_min * 60,
      `About ${(seconds / 60).toFixed(1)} minutes of speech. Mid-video ads need ${profile.long_minutes_min} minutes; add story, never filler.`);
  } else {
    const { min, max } = profile.short_seconds;
    add('length', 'fix', seconds >= min && seconds <= max, `About ${seconds} seconds of speech. Target ${min} to ${max}.`);
  }

  add('proof', 'improve', beats.some((b) => b.proof),
    'No source is shown on screen. A source_proof scene shows the publisher and the exact quote.');
  const real = (script.claims || []).filter((c) => /^https?:\/\//i.test(c.source_url || ''));
  const hosts = new Set(real.map((c) => new URL(c.source_url).hostname.replace(/^www\./, '')));
  add('two_sources', 'improve', hosts.size >= 2, `Claims rest on ${hosts.size} website(s). Two independent ones are safer.`);

  const voice = ['mp3', 'wav', 'm4a'].some((ext) => fs.existsSync(path.join(voiceDir, `${script.id}.${ext}`)));
  add('own_voice', 'improve', voice, `No human recording at assets/voice/${script.id}.mp3. The renderer reads mp3 only.`);

  const last = beats[beats.length - 1]?.line || '';
  add('ending_question', 'improve', /\?|కామెంట్|comment/iu.test(last), 'End on one question viewers can answer from their own life.');

  let closest = { id: '', overlap: 0 };
  for (const other of others) {
    if (other.id === script.id) continue;
    const overlap = sceneOrderOverlap(script, other);
    if (overlap > closest.overlap) closest = { id: other.id, overlap };
  }
  add('fresh_structure', 'improve', closest.overlap < 0.8,
    `Scene order is ${Math.round(closest.overlap * 100)}% the same as "${closest.id}". Change the order so videos do not look like one template.`);

  const failed = items.filter((i) => !i.ok);
  return { id: script.id, title, seconds, items, blocking: failed.filter((i) => i.level === 'fix'), improvements: failed.filter((i) => i.level === 'improve') };
}
