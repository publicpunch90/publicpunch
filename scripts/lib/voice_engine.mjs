import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { probeDurationWithFfprobe } from './sentence_timing.mjs';

export const DEFAULT_VOICE_CACHE_DIR = path.resolve('output/tts_cache');

/** Deterministic cache key keyed by engine, voice, rate, pitch, and exact text. */
export function getVoiceCacheKey({ engine = 'gemini', voice = '', text = '', rate = '', pitch = '' }) {
  const payload = [engine, voice, rate, pitch, String(text || '').trim()].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

/** Loudness of a file in LUFS, or null when it cannot be measured (silence, a very short clip). */
export function measureLoudness(file, { ffmpegBin = 'ffmpeg' } = {}) {
  const log = spawnSync(ffmpegBin, ['-hide_banner', '-nostats', '-i', file, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf-8' }).stderr || '';
  const lufs = Number(log.match(/"input_i"\s*:\s*"(-?[\d.]+)"/)?.[1]);
  return Number.isFinite(lufs) && lufs > -60 ? lufs : null;
}

/**
 * One steady gain up to the target, with a limiter for the peaks. FFmpeg's one-pass loudnorm keeps moving the
 * volume, which lifts the quiet words and holds back the strong ones: the punch goes flat.
 */
export function loudnessFilter(file, { targetI = -16, ffmpegBin = 'ffmpeg' } = {}) {
  const lufs = measureLoudness(file, { ffmpegBin });
  if (lufs === null) return `loudnorm=I=${targetI}:TP=-1.5:LRA=11`;
  return `volume=${(targetI - lufs).toFixed(2)}dB,alimiter=limit=0.84:attack=3:release=60:level=false`;
}

/** Normalize any audio clip to target broadcast loudness (-16 LUFS) so narrator and Avva match.
 *  Writes to a temp file first and atomically renames so inPath === outPath is always safe.
 */
export function normalizeClipLoudness(
  inPath,
  outPath,
  { targetI = -16, ffmpegBin = 'ffmpeg' } = {}
) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpOut = `${outPath}.norm.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.wav`;
  try {
    execFileSync(
      ffmpegBin,
      [
        '-y', '-loglevel', 'error',
        '-i', inPath,
        '-af', loudnessFilter(inPath, { targetI, ffmpegBin }),
        '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le',
        tmpOut
      ],
      { stdio: 'inherit' }
    );
    if (!fs.existsSync(tmpOut) || fs.statSync(tmpOut).size < 44) {
      throw new Error(`normalizeClipLoudness produced empty output for ${inPath}`);
    }
    fs.renameSync(tmpOut, outPath);
    return outPath;
  } catch (err) {
    fs.rmSync(tmpOut, { force: true });
    throw err;
  }
}

/**
 * Synthesize ALL lines belonging to ONE speaker using ONE consistent engine for the entire video.
 * - Tries primaryEngine ('gemini') for every line, reading/writing output/tts_cache/<key>.wav.
 * - If primaryEngine fails partway on ANY line, restarts from line 0 using backupEngine ('edge-tts')
 *   so the speaker's voice engine NEVER changes mid-video!
 * - Normalizes every clip to -16 LUFS so Avva and narrator loudness always match.
 */
export async function synthesizeSpeakerConsistent({
  speaker = 'narrator',
  voiceLabel = '',
  lines = [], // [{ key, text, style?, spoken? }]: spoken is the text with pause marks, text is what captions show
  outDir,
  cacheDir = DEFAULT_VOICE_CACHE_DIR,
  ffmpegBin = 'ffmpeg',
  ffprobeBin = 'ffprobe',
  primaryEngine = null, // async (text, outPath) => outPath | null
  backupEngine = null,  // async (text, outPath) => outPath | null
  primaryName = 'gemini',
  backupName = 'edge-tts',
  normalize = true
}) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });

  const runPass = async (engineName, engineFn) => {
    if (typeof engineFn !== 'function') return null;
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const item = lines[i];
      const text = String(item.text || '').trim();
      if (!text) continue;
      const cacheKey = getVoiceCacheKey({ engine: engineName, voice: `${speaker}:${voiceLabel}`, rate: item.style || '', text: item.spoken || text });
      const cachedPath = path.join(cacheDir, `${cacheKey}.wav`);
      const targetPath = path.join(outDir, `${speaker}_${i}_${cacheKey.slice(0, 8)}.wav`);
      let fromCache = false;

      if (fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200) {
        fs.copyFileSync(cachedPath, targetPath);
        fromCache = true;
      } else {
        const rawOut = path.join(outDir, `${speaker}_${i}_raw.wav`);
        const produced = await engineFn(item.spoken || text, rawOut, item);
        if (!produced || !fs.existsSync(produced) || fs.statSync(produced).size < 100) {
          return null; // Fail this entire engine pass so ALL lines switch cleanly to backup!
        }
        if (normalize) {
          normalizeClipLoudness(produced, targetPath, { ffmpegBin });
        } else {
          fs.copyFileSync(produced, targetPath);
        }
        fs.copyFileSync(targetPath, cachedPath);
        fs.rmSync(rawOut, { force: true });
      }

      const dur = probeDurationWithFfprobe(targetPath, ffprobeBin);
      if (!(dur > 0)) return null;
      out.push({ key: item.key, text, audioPath: targetPath, durationSec: dur, fromCache, engine: engineName });
    }
    return out;
  };

  // Try primary engine for ALL lines of this speaker
  const primaryRes = await runPass(primaryName, primaryEngine);
  if (primaryRes && primaryRes.length > 0) {
    return { ok: true, speaker, engineUsed: primaryName, clips: primaryRes, switchedToBackup: false };
  }

  // Primary failed partway -> redo ALL lines of this speaker with backup engine!
  const backupRes = await runPass(backupName, backupEngine);
  if (backupRes && backupRes.length > 0) {
    return { ok: true, speaker, engineUsed: backupName, clips: backupRes, switchedToBackup: true };
  }

  return { ok: false, speaker, engineUsed: 'none', clips: [], reason: `All TTS engines failed for speaker "${speaker}".` };
}

/** Requirement F28: Fail loudly (retryable) if ANY scene lacks audio when not in --silent mode. */
export function assertAllScenesHaveAudio(chapterAudioFiles = [], { silentMode = false } = {}) {
  if (silentMode) return { ok: true };
  const missing = [];
  for (let i = 0; i < chapterAudioFiles.length; i++) {
    const entry = chapterAudioFiles[i];
    if (!entry || !entry.path || !fs.existsSync(entry.path) || fs.statSync(entry.path).size < 100) {
      missing.push(i + 1);
    }
  }
  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      reason: `Refusing to render partly silent video: scene(s) [${missing.join(', ')}] lack audio.`
    };
  }
  return { ok: true };
}
