import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { probeDurationWithFfprobe } from './sentence_timing.mjs';

/**
 * Long videos need one voice request per scene, but the free Gemini quota is 10 requests a day per model.
 * These helpers join neighbouring lines into a few requests, then cut the audio back into one clip per
 * line at the pauses between them.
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

/**
 * Pick one pause for each join between lines: long pauses near the expected place win.
 * Returns null when the pauses do not fit, so the caller never publishes a badly cut voice.
 */
export function pickCuts(lengths = [], pauses = [], durationSec = 0, { maxDrift = 0.45 } = {}) {
  const need = lengths.length - 1;
  if (need <= 0) return [];
  const total = lengths.reduce((a, b) => a + b, 0);
  let sum = 0;
  const expected = lengths.slice(0, -1).map((n) => { sum += n; return (sum / total) * durationSec; });
  const score = (j, k) => {
    const near = (Math.min(lengths[j], lengths[j + 1]) / total) * durationSec;
    const off = Math.abs((pauses[k].start + pauses[k].end) / 2 - expected[j]) / near;
    return off > maxDrift * 2 ? -Infinity : Math.min(1.5, pauses[k].end - pauses[k].start) * 2 - off;
  };
  let best = pauses.map((_, k) => ({ value: score(0, k), path: [k] }));
  for (let j = 1; j < need; j++) {
    const prev = best;
    best = pauses.map((_, k) => {
      let from = null;
      for (let i = 0; i < k; i++) if (!from || prev[i].value > from.value) from = prev[i];
      return from ? { value: from.value + score(j, k), path: [...from.path, k] } : { value: -Infinity, path: [] };
    });
  }
  const top = best.reduce((a, b) => (b.value > (a?.value ?? -Infinity) ? b : a), null);
  if (!top || !Number.isFinite(top.value)) return null;
  const cuts = top.path.map((k) => (pauses[k].start + pauses[k].end) / 2);
  // Every line must be read at a similar speed, or a cut landed in the wrong place.
  const edges = [0, ...cuts, durationSec];
  const speeds = lengths.map((n, i) => n / (edges[i + 1] - edges[i]));
  const middle = [...speeds].sort((a, b) => a - b)[Math.floor(speeds.length / 2)];
  return speeds.every((s) => s > middle * (1 - maxDrift) && s < middle * (1 + maxDrift)) ? cuts : null;
}

export function findPauses(file, { ffmpegBin = 'ffmpeg', noiseDb = -38, minSec = 0.22 } = {}) {
  const log = spawnSync(ffmpegBin, ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${noiseDb}dB:d=${minSec}`, '-f', 'null', '-'], { encoding: 'utf-8' }).stderr || '';
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((start, i) => ({ start: Math.max(0, start), end: ends[i] })).filter((p) => p.end > p.start);
}

/** Cut one batch recording into a clip per line. Returns [{ key, text, audioPath, durationSec }] or null. */
export function splitBatchClip(file, lines, { outDir, ffmpegBin = 'ffmpeg', ffprobeBin = 'ffprobe' } = {}) {
  const duration = probeDurationWithFfprobe(file, ffprobeBin);
  const pauses = findPauses(file, { ffmpegBin }).filter((p) => p.start > 0.5 && p.end < duration - 0.5);
  const cuts = pickCuts(lines.map((l) => l.text.length), pauses, duration);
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
