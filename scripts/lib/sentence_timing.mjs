import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

export const DEFAULT_SENTENCE_PAUSE_SEC = 0.25;

/**
 * Split Telugu/Latin narration cleanly into sentences without breaking
 * decimal numbers (12.50), abbreviations, or Telugu/Latin initials (టి. జి., G.O.Rt.).
 */
export function splitTeluguSentences(text = '') {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];

  const sentences = [];
  let buf = '';
  const tokens = raw.split(' ');
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    buf = buf ? `${buf} ${tok}` : tok;
    const endsSentence = /[.?!।]+["”’)]*$/u.test(tok);
    if (!endsSentence) continue;

    // Protect initials & common abbreviations like "G.O.Rt.", "Rs.", "Dr.", "టి.", "జి."
    const stripped = tok.replace(/[.?!।"'”’)]+$/gu, '');
    const isInitial = stripped.length <= 2 && /^[\p{L}\p{M}]+$/u.test(stripped);
    const isCommonAbbr = /^(rs|dr|mr|mrs|ms|no|gov|g\.o|g\.o\.rt|st|rd|sr|jr)$/i.test(stripped);
    const isLast = i === tokens.length - 1;

    if (!isLast && (isInitial || isCommonAbbr)) {
      continue;
    }
    sentences.push(buf.trim());
    buf = '';
  }
  if (buf.trim()) sentences.push(buf.trim());
  return sentences.filter(Boolean);
}

/**
 * Join a turn's sentences into as few voice requests as possible (the free Gemini quota is 10 a day per model).
 * Very long turns are split at sentence ends so the voice does not drift.
 */
export function groupSentencesForSpeech(sentences = [], maxChars = 350) {
  const units = [];
  for (const s of sentences) {
    const last = units.length - 1;
    if (last >= 0 && units[last].length + 1 + s.length <= maxChars) units[last] += ` ${s}`;
    else units.push(s);
  }
  return units;
}

/** Turn measured per-request timings back into per-sentence timings for the scene animations. */
export function expandUnitTimings(unitTimings = []) {
  return unitTimings
    .flatMap((u) =>
      estimateSentenceTimings(u.text, u.durationSec).map((t) => ({
        ...t,
        startSec: Number((u.startSec + t.startSec).toFixed(3)),
        endSec: Number(Math.min(u.endSec, u.startSec + t.endSec).toFixed(3))
      }))
    )
    .map((t, index) => ({ ...t, index }));
}

/**
 * Group scene indexes that share one voice request: a scene with `join_previous` continues the
 * previous scene's audio when the speaker is the same, so visuals can change without extra TTS quota.
 */
export function groupScenesForSpeech(chapters = []) {
  const groups = [];
  chapters.forEach((ch, i) => {
    const sameSpeaker = i > 0 && (ch.speaker || 'narrator') === (chapters[i - 1].speaker || 'narrator');
    if (ch.join_previous && sameSpeaker) groups[groups.length - 1].push(i);
    else groups.push([i]);
  });
  return groups;
}

/**
 * Cut one shared audio track into per-scene spans at sentence starts.
 * Spans always add up to totalSec, so picture and voice stay the same length.
 */
export function splitTimingsByScene(sentenceCounts = [], timings = [], totalSec = 0) {
  const total = sentenceCounts.reduce((a, b) => a + b, 0);
  if (total !== timings.length || sentenceCounts.some((n) => n < 1)) {
    throw new Error(`Cannot split voice by scene: ${timings.length} timed sentences for ${total} script sentences.`);
  }
  let first = 0;
  return sentenceCounts.map((count, i) => {
    const startSec = i === 0 ? 0 : timings[first].startSec;
    const next = first + count;
    const endSec = i === sentenceCounts.length - 1 ? totalSec : timings[next].startSec;
    const sentences = timings.slice(first, next).map((t, index) => ({
      ...t,
      index,
      startSec: Number((t.startSec - startSec).toFixed(3)),
      endSec: Number((t.endSec - startSec).toFixed(3))
    }));
    first = next;
    return { durationSec: endSec - startSec, sentences };
  });
}

/** Probe media duration in seconds using ffprobe. */
export function probeDurationWithFfprobe(mediaPath, ffprobeBin = 'ffprobe') {
  if (!mediaPath || !fs.existsSync(mediaPath)) return 0;
  const res = spawnSync(
    ffprobeBin,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mediaPath],
    { encoding: 'utf-8' }
  );
  if (res.status !== 0) return 0;
  const val = Number((res.stdout || '').trim().split('\n')[0]);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

/**
 * Fallback proportional sentence timings when rendering silent previews (no TTS available).
 * Mirrors exact sentence structure with natural pauses.
 */
export function estimateSentenceTimings(text = '', totalDurationSec = 6, pauseSec = DEFAULT_SENTENCE_PAUSE_SEC) {
  const sentences = splitTeluguSentences(text);
  const safeTotal = Math.max(1.0, Number(totalDurationSec) || 6);
  if (sentences.length === 0) {
    return [{ index: 0, text: '', startSec: 0, endSec: safeTotal, durationSec: safeTotal }];
  }
  if (sentences.length === 1) {
    return [{ index: 0, text: sentences[0], startSec: 0, endSec: safeTotal, durationSec: safeTotal }];
  }

  const totalPause = Math.min(safeTotal * 0.25, pauseSec * (sentences.length - 1));
  const speechBudget = Math.max(0.5, safeTotal - totalPause);
  const weights = sentences.map((s) => Math.max(6, s.length));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const perPause = totalPause / (sentences.length - 1);

  const timings = [];
  let cursor = 0;
  for (let i = 0; i < sentences.length; i++) {
    const dur = (weights[i] / weightSum) * speechBudget;
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number(Math.min(safeTotal, cursor + dur).toFixed(3));
    timings.push({
      index: i,
      text: sentences[i],
      startSec,
      endSec,
      durationSec: Number((endSec - startSec).toFixed(3))
    });
    cursor += dur + (i < sentences.length - 1 ? perPause : 0);
  }
  return timings;
}

/** Convert raw 24kHz 16-bit mono PCM buffer into a standard WAV buffer. */
export function pcmToWavBuffer(pcmBuffer, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Join already-synthesized, already-normalized sentence clips with natural silence pauses,
 * measuring each clip and final joined WAV with ffprobe.
 */
export function joinMeasuredClips(
  items = [], // [{ text, audioPath }]
  {
    outPath,
    pauseSec = DEFAULT_SENTENCE_PAUSE_SEC,
    ffmpegBin = 'ffmpeg',
    ffprobeBin = ''
  } = {}
) {
  const probeBin = ffprobeBin || (ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe|-win64\.exe|-linux|-mac)?$/, 'ffprobe$1'));
  const valid = (items || []).filter((it) => it && it.audioPath && fs.existsSync(it.audioPath));
  if (valid.length === 0) {
    return { audioPath: null, totalDurationSec: 0, sentenceTimings: [] };
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const sentenceTimings = [];
  let cursor = 0;
  for (let i = 0; i < valid.length; i++) {
    const dur = probeDurationWithFfprobe(valid[i].audioPath, probeBin);
    if (!(dur > 0)) {
      return { audioPath: null, totalDurationSec: 0, sentenceTimings: [], failedSentenceIndex: i };
    }
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + dur).toFixed(3));
    sentenceTimings.push({
      index: i,
      text: valid[i].text || '',
      audioPath: valid[i].audioPath,
      startSec,
      endSec,
      durationSec: Number(dur.toFixed(3))
    });
    cursor += dur + (i < valid.length - 1 ? pauseSec : 0);
  }

  const clips = valid.map((v) => v.audioPath);
  if (clips.length === 1) {
    execFileSync(
      ffmpegBin,
      ['-y', '-loglevel', 'error', '-i', clips[0], '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath],
      { stdio: 'inherit' }
    );
  } else {
    const args = ['-y', '-loglevel', 'error'];
    const normInputs = [];
    let inputIdx = 0;
    for (let i = 0; i < clips.length; i++) {
      args.push('-i', clips[i]);
      normInputs.push(`[${inputIdx}:a]aresample=24000,aformat=sample_fmts=s16:channel_layouts=mono[a${i}]`);
      inputIdx++;
    }
    args.push('-f', 'lavfi', '-t', String(pauseSec), '-i', 'anullsrc=r=24000:cl=mono');
    const silenceIdx = inputIdx;

    const gaps = clips.length - 1;
    let concatInputs = '';
    if (gaps === 1) {
      concatInputs = `[a0][${silenceIdx}:a][a1]`;
    } else {
      const splitLabels = Array.from({ length: gaps }, (_, g) => `[sil${g}]`).join('');
      normInputs.push(`[${silenceIdx}:a]asplit=${gaps}${splitLabels}`);
      for (let i = 0; i < clips.length; i++) {
        concatInputs += `[a${i}]`;
        if (i < gaps) concatInputs += `[sil${i}]`;
      }
    }
    const totalParts = clips.length + gaps;
    normInputs.push(`${concatInputs}concat=n=${totalParts}:v=0:a=1[outa]`);
    args.push('-filter_complex', normInputs.join(';'), '-map', '[outa]', '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath);
    execFileSync(ffmpegBin, args, { stdio: 'inherit' });
  }

  const measuredTotal = probeDurationWithFfprobe(outPath, probeBin) || cursor;
  return {
    audioPath: outPath,
    totalDurationSec: Number(measuredTotal.toFixed(3)),
    sentenceTimings
  };
}

/**
 * Generate voice ONE sentence at a time, measure each clip with ffprobe,
 * concatenate with natural silence pauses, and return exact sentenceTimings.
 * Voice settings are passed strictly via generateSentenceClip(sentence, outWav, outMp3).
 */
export async function generateSentenceTimedAudio(
  scriptText,
  {
    outDir,
    prefix = 'scene',
    pauseSec = DEFAULT_SENTENCE_PAUSE_SEC,
    ffmpegBin = 'ffmpeg',
    ffprobeBin = '',
    generateSentenceClip
  }
) {
  const sentences = splitTeluguSentences(scriptText);
  if (sentences.length === 0 || typeof generateSentenceClip !== 'function') {
    return { audioPath: null, totalDurationSec: 0, sentenceTimings: [] };
  }

  const probeBin = ffprobeBin || (ffmpegBin === 'ffmpeg' ? 'ffprobe' : ffmpegBin.replace(/ffmpeg(\.exe|-win64\.exe|-linux|-mac)?$/, 'ffprobe$1'));
  fs.mkdirSync(outDir, { recursive: true });

  const items = [];
  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i];
    const wavPath = path.join(outDir, `${prefix}_s${i + 1}.wav`);
    const mp3Path = path.join(outDir, `${prefix}_s${i + 1}.mp3`);
    fs.rmSync(wavPath, { force: true });
    fs.rmSync(mp3Path, { force: true });

    const produced = await generateSentenceClip(sentence, wavPath, mp3Path, i);
    if (!produced || !fs.existsSync(produced)) {
      return { audioPath: null, totalDurationSec: 0, sentenceTimings: [], failedSentenceIndex: i };
    }
    const dur = probeDurationWithFfprobe(produced, probeBin);
    if (!(dur > 0)) {
      return { audioPath: null, totalDurationSec: 0, sentenceTimings: [], failedSentenceIndex: i };
    }
    items.push({ text: sentence, audioPath: produced });
  }

  return joinMeasuredClips(items, {
    outPath: path.join(outDir, `${prefix}_joined.wav`),
    pauseSec,
    ffmpegBin,
    ffprobeBin: probeBin
  });
}
