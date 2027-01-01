import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { probeDurationWithFfprobe, splitTeluguSentences } from './sentence_timing.mjs';

/**
 * Long videos need one voice request per scene, but the free Gemini quota is 10 requests a day per model.
 * These helpers join neighbouring lines into a few requests, then cut the audio back into one clip per
 * line, using the pauses between sentences.
 */
export const BATCH_BREAK = '\n\n';

/** Join neighbouring lines into at most maxBatches requests of similar length. Order never changes. */
export function planVoiceBatches(lines = [], { maxBatches = 6 } = {}) {
  const total = lines.reduce((n, l) => n + l.text.length, 0);
  const batches = Array.from({ length: Math.min(maxBatches, lines.length) }, () => []);
  let done = 0;
  lines.forEach((l) => {
    const middle = done + l.text.length / 2;
    batches[Math.min(batches.length - 1, Math.floor((middle / total) * batches.length))].push(l);
    done += l.text.length;
  });
  return batches.filter((b) => b.length);
}

/** Rough speaking length: Telugu syllables, with digits counted as the words they are read as. */
export function syllables(text = '') {
  const count = (re) => (String(text).match(re) || []).length;
  return Math.max(1, count(/\p{L}/gu) - count(/\u0C4D/gu) + 2.5 * count(/\d/g));
}

/**
 * Find where each line ends in a joined recording. The voice does not always rest longer between lines,
 * so this lines up every sentence end with a pause, keeping one steady reading speed, and then returns
 * only the pauses between lines. Returns null when the fit is poor: a badly cut voice is never published.
 * lines: [[sentence, sentence], [sentence], ...]
 */
export function pickCuts(lines = [], pauses = [], durationSec = 0, { maxError = 0.45 } = {}) {
  const sentences = lines.flatMap((l, line) => l.map((text, i) => ({ size: syllables(text), line, last: i === l.length - 1 })));
  if (lines.length < 2) return [];
  const need = sentences.length - 1;
  // Speaking time only: pauses inside a sentence do not count towards its length.
  const spokenBefore = [0];
  pauses.forEach((p, k) => spokenBefore.push(spokenBefore[k] + p.start - (k ? pauses[k - 1].end : 0)));
  const spokenAll = spokenBefore.at(-1) + durationSec - (pauses.at(-1)?.end ?? 0);
  const perSize = spokenAll / sentences.reduce((n, x) => n + x.size, 0);
  const cost = (spoken, size) => ((spoken - size * perSize) / (0.18 * size * perSize + 0.35)) ** 2;
  let row = pauses.map((p, k) => ({ value: cost(spokenBefore[k + 1], sentences[0].size) - (p.end - p.start), path: [k] }));
  for (let j = 1; j < need; j++) {
    const prev = row;
    row = pauses.map((p, k) => {
      let best = { value: Infinity, path: [] };
      for (let i = 0; i < k; i++) {
        const value = prev[i].value + cost(spokenBefore[k + 1] - spokenBefore[i + 1], sentences[j].size) - (p.end - p.start);
        if (value < best.value) best = { value, from: i };
      }
      return Number.isFinite(best.value) ? { value: best.value, path: [...prev[best.from].path, k] } : best;
    });
  }
  let top = null;
  row.forEach((r, k) => {
    const value = r.value + cost(spokenAll - spokenBefore[k + 1], sentences[need].size);
    if (Number.isFinite(value) && (!top || value < top.value)) top = { value, path: r.path };
  });
  if (!top) return null;
  const ends = top.path.filter((_, j) => sentences[j].last);
  // Each line must take about as long as its words need, or a cut landed in the wrong place.
  const spokenAt = [0, ...ends.map((k) => spokenBefore[k + 1]), spokenAll];
  const fits = lines.every((l, i) => {
    const wanted = l.reduce((n, t) => n + syllables(t), 0) * perSize;
    return Math.abs(spokenAt[i + 1] - spokenAt[i] - wanted) <= wanted * maxError;
  });
  return fits ? ends.map((k) => (pauses[k].start + pauses[k].end) / 2) : null;
}

/** Real start and end of each sentence in a recorded line, from its pauses. Null when they do not line up. */
export function measureSentences(file, sentences = [], durationSec = 0, opts = {}) {
  if (sentences.length < 2) return null;
  const pauses = findPauses(file, { minSec: 0.12, ...opts }).filter((p) => p.start > 0.1 && p.end < durationSec - 0.1);
  const cuts = pickCuts(sentences.map((s) => [s]), pauses, durationSec, { maxError: 0.6 });
  if (!cuts) return null;
  const gap = (c) => pauses.find((p) => p.start <= c && p.end >= c);
  return sentences.map((text, i) => ({
    index: i,
    text,
    startSec: Number((i ? gap(cuts[i - 1]).end : 0).toFixed(3)),
    endSec: Number((i < cuts.length ? gap(cuts[i]).start : durationSec).toFixed(3))
  }));
}

export function findPauses(file, { ffmpegBin = 'ffmpeg', noiseDb = -30, minSec = 0.3 } = {}) {
  const log = spawnSync(ffmpegBin, ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${noiseDb}dB:d=${minSec}`, '-f', 'null', '-'], { encoding: 'utf-8' }).stderr || '';
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((start, i) => ({ start: Math.max(0, start), end: ends[i] })).filter((p) => p.end > p.start);
}

const LISTEN_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

/** Ask Gemini to listen to audio and answer in JSON. Returns null when no model answers. */
async function listen(parts, { apiKey, fetchFn = globalThis.fetch, models = LISTEN_MODELS } = {}) {
  if (!apiKey) return null;
  for (let round = 0; round < 4; round++) {
    for (const model of models) {
      try {
        const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(45000),
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } })
        });
        if (res.ok) return JSON.parse((await res.json()).candidates[0].content.parts.map((x) => x.text || '').join(''));
        console.log(`Voice check (${model}) HTTP ${res.status}`);
        if (res.status === 429 || res.status >= 500) await new Promise((r) => setTimeout(r, 4000));
      } catch (err) {
        console.log(`Voice check (${model}): ${err.message}`);
      }
    }
  }
  return null;
}

function audioPart(file, { from = 0, to = null, ffmpegBin = 'ffmpeg' } = {}) {
  const mp3 = `${file}.${from.toFixed(2)}.listen.mp3`;
  execFileSync(ffmpegBin, ['-y', '-loglevel', 'error', '-ss', from.toFixed(3), ...(to === null ? [] : ['-to', to.toFixed(3)]), '-i', file, '-b:a', '48k', mp3]);
  const data = fs.readFileSync(mp3).toString('base64');
  fs.rmSync(mp3, { force: true });
  return { inlineData: { mimeType: 'audio/mpeg', data } };
}

/** Move each heard start time to the pause just before it. Returns null if one has no pause nearby. */
export function snapToPauses(starts = [], pauses = [], { reach = 1.5 } = {}) {
  const cuts = [];
  for (const t of starts) {
    const near = pauses
      .map((p) => ({ p, off: Math.abs(p.end - t) - 0.5 * Math.min(1, p.end - p.start) }))
      .filter((x) => Math.abs(x.p.end - t) <= reach && x.p.start > (cuts.at(-1) ?? 0))
      .sort((a, b) => a.off - b.off)[0];
    if (!near) return null;
    cuts.push((near.p.start + near.p.end) / 2);
  }
  return cuts;
}

const letters = (s) => String(s || '').replace(/[^\p{L}\p{M}]/gu, '');
/** Share of letter pairs two texts have in common, 0 to 1. */
export function likeness(a, b) {
  const pairs = (s) => new Set([...letters(s)].map((c, i, all) => c + (all[i + 1] || '')));
  const x = pairs(a);
  const y = pairs(b);
  let same = 0;
  for (const g of x) if (y.has(g)) same += 1;
  return (2 * same) / (x.size + y.size || 1);
}

/** Do the words just before and just after this cut belong to these two lines? null when nobody could listen. */
async function checkCut(file, cut, before, after, opts) {
  // Two clips per request only: with more, the transcripts slip onto the wrong clip.
  const heard = await listen([
    { text: 'You get two short Telugu audio clips. Transcribe each in Telugu script, only the words you hear in it. Return a JSON object with the keys "first" and "second".' },
    { text: 'First clip:' }, audioPart(file, { ...opts, from: Math.max(0, cut - 3.5), to: cut }),
    { text: 'Second clip:' }, audioPart(file, { ...opts, from: cut, to: cut + 3.5 })
  ], { ...opts, models: [...LISTEN_MODELS].reverse() });
  if (!heard) return null;
  const end = letters(heard.first).slice(-14);
  const start = letters(heard.second).slice(0, 14);
  const endOk = likeness(end, letters(before).slice(-14));
  const startOk = likeness(start, letters(after).slice(0, 14));
  console.log(`Voice cut ${cut.toFixed(1)}s: end ${endOk.toFixed(2)} "${end}", start ${startOk.toFixed(2)} "${start}"`);
  return endOk >= 0.4 && startOk >= 0.4;
}

/** Short breaths near the guess that were not tried yet, nearest first. */
export function shortBreaths(breaths = [], tried = [], guess = 0, after = 0) {
  return breaths
    .filter((m) => m > after && Math.abs(m - guess) <= 5 && tried.every((t) => Math.abs(t - m) > 0.15))
    .sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))
    .slice(0, 10);
}

/** Find the cuts between lines: listen for where each line starts, then check the words around every cut. */
export async function findCuts(file, lines, opts = {}) {
  const duration = probeDurationWithFfprobe(file, opts.ffprobeBin);
  const pauses = findPauses(file, opts).filter((p) => p.start > 0.5 && p.end < duration - 0.5);
  const starts = await listen([
    { text: `This Telugu audio (${duration.toFixed(1)} seconds) reads these ${lines.length} paragraphs in order. For each paragraph give the time in seconds, with one decimal, at which its first word starts. Return only a JSON array of ${lines.length} numbers.\n\n${lines.map((l, k) => `${k + 1}. ${l.text}`).join('\n\n')}` },
    audioPart(file, opts)
  ], opts);
  const heard = Array.isArray(starts) && starts.length === lines.length ? snapToPauses(starts.slice(1).map(Number), pauses) : null;
  const pace = pickCuts(lines.map((l) => splitTeluguSentences(l.text)), pauses, duration);
  if (!heard && !pace) return null;
  const mids = pauses.map((p) => (p.start + p.end) / 2);
  const breaths = findPauses(file, { ...opts, minSec: 0.08 }).map((p) => (p.start + p.end) / 2);
  const cuts = [];
  for (let k = 0; k < lines.length - 1; k++) {
    const guess = (heard || pace)[k];
    const nearby = mids.filter((m) => Math.abs(m - guess) <= 6).sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess));
    const options = [...new Set([guess, ...(pace ? [pace[k]] : []), ...nearby])].filter((m) => m > (cuts.at(-1) ?? 0)).slice(0, 7);
    // Now and then the voice runs straight into the next line: then look at the short breaths too.
    options.push(...shortBreaths(breaths, options, guess, cuts.at(-1) ?? 0));
    let found = null;
    for (const m of options) {
      const ok = await checkCut(file, m, lines[k].text, lines[k + 1].text, opts);
      if (ok === null) return null;
      if (ok) { found = m; break; }
    }
    if (found === null) return null;
    cuts.push(found);
  }
  return cuts;
}

/** Cut one batch recording into a clip per line. Returns [{ key, text, audioPath, durationSec }] or null. */
export async function splitBatchClip(file, lines, opts = {}) {
  const { outDir, cacheDir = null, ffmpegBin = 'ffmpeg', ffprobeBin = 'ffprobe' } = opts;
  const duration = probeDurationWithFfprobe(file, ffprobeBin);
  // Remember cuts that passed the check, so a second run of the same voice needs no more listening.
  const memo = cacheDir && path.join(cacheDir, `cuts_${crypto.createHash('sha256').update(fs.readFileSync(file)).update(JSON.stringify(lines.map((l) => l.text))).digest('hex').slice(0, 32)}.json`);
  const cuts = memo && fs.existsSync(memo) ? JSON.parse(fs.readFileSync(memo, 'utf-8')) : await findCuts(file, lines, opts);
  if (!cuts) return null;
  if (memo) fs.writeFileSync(memo, JSON.stringify(cuts));
  const edges = [0, ...cuts, duration];
  return lines.map((l, i) => {
    const audioPath = path.join(outDir, `line_${l.key}.wav`);
    // Trim the silence left on both sides of a cut to a short, natural breath.
    const trim = 'silenceremove=start_periods=1:start_threshold=-38dB:start_silence=0.08';
    execFileSync(ffmpegBin, ['-y', '-loglevel', 'error', '-ss', edges[i].toFixed(3), '-to', edges[i + 1].toFixed(3), '-i', file,
      '-af', `${trim},areverse,${trim},areverse`, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', audioPath]);
    return { key: l.key, text: l.text, audioPath, durationSec: probeDurationWithFfprobe(audioPath, ffprobeBin) };
  });
}
