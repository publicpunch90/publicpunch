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

export function findPauses(file, { ffmpegBin = 'ffmpeg', noiseDb = -30, minSec = 0.3 } = {}) {
  const log = spawnSync(ffmpegBin, ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${noiseDb}dB:d=${minSec}`, '-f', 'null', '-'], { encoding: 'utf-8' }).stderr || '';
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((start, i) => ({ start: Math.max(0, start), end: ends[i] })).filter((p) => p.end > p.start);
}

/** Cut one batch recording into a clip per line. Returns [{ key, text, audioPath, durationSec }] or null. */
export function splitBatchClip(file, lines, { outDir, ffmpegBin = 'ffmpeg', ffprobeBin = 'ffprobe' } = {}) {
  const duration = probeDurationWithFfprobe(file, ffprobeBin);
  const pauses = findPauses(file, { ffmpegBin }).filter((p) => p.start > 0.5 && p.end < duration - 0.5);
  const cuts = pickCuts(lines.map((l) => splitTeluguSentences(l.text)), pauses, duration);
  if (!cuts) return null;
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
