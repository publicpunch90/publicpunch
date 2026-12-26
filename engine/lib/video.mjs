import { spawnSync } from 'node:child_process';

function run(bin, args) {
  const r = spawnSync(bin, args, { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${bin} is needed for this check: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${bin} could not read the video: ${r.stderr.slice(-200)}`);
  return r;
}

/** Measure a finished file: size, sound level, silent gaps and frozen pictures. */
export function measureVideo(file) {
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).stdout);
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  if (!v) throw new Error('The file has no picture.');
  const filters = ['-hide_banner', '-nostats', '-i', file, '-vf', 'scale=320:-2,freezedetect=n=-60dB:d=2'];
  const log = run('ffmpeg', [...filters, ...(a ? ['-af', 'silencedetect=n=-35dB:d=0.8,ebur128=peak=true'] : []), '-f', 'null', '-']).stderr;
  const all = (re) => [...log.matchAll(re)].map((m) => Number(m[1]));
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const num = (re) => { const m = re.exec(summary); return m ? Number(m[1]) : null; };
  const [n, d] = String(v.avg_frame_rate).split('/').map(Number);
  return {
    width: v.width, height: v.height, codec: v.codec_name, pixels: v.pix_fmt, fps: d ? Math.round((n / d) * 100) / 100 : 0,
    seconds: Number(info.format.duration), audio: Boolean(a), sampleRate: a ? Number(a.sample_rate) : 0,
    loudness: a ? num(/I:\s+(-?[\d.]+) LUFS/) : null, peak: a ? num(/Peak:\s+(-?[\d.]+) dBFS/) : null,
    silences: all(/silence_duration: ([\d.]+)/g), freezes: all(/freeze_duration: ([\d.]+)/g)
  };
}

/** Measure a voice recording: length, level and how noisy the quiet parts are. */
export function measureVoice(file) {
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', file]).stdout);
  const log = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'highpass=f=80,ebur128=peak=true,astats=metadata=0:measure_perchannel=none:measure_overall=RMS_trough', '-f', 'null', '-']).stderr;
  const num = (re, text = log) => { const m = re.exec(text); return m ? Number(m[1]) : null; };
  const summary = log.slice(log.lastIndexOf('Summary:'));
  return { seconds: Number(info.format.duration), loudness: num(/I:\s+(-?[\d.]+) LUFS/, summary), peak: num(/Peak:\s+(-?[\d.]+) dBFS/, summary), quiet: num(/RMS trough dB:\s+(-?[\d.]+)/) };
}

export function checkVoice(m, expectedSeconds) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  add('voice_clip', 'fix', m.peak === null || m.peak <= -0.5, 'The voice is too loud and crackles in places. Move the phone back and record again.');
  add('voice_level', 'improve', m.loudness >= -34, `The voice is very quiet (${m.loudness} LUFS). Move closer. Raising it later also raises the noise.`);
  add('voice_noise', 'improve', m.quiet === null || m.loudness - m.quiet >= 25, 'The room is noisy. Turn off the fan and hang cloth behind you.');
  if (expectedSeconds) add('voice_length', 'improve', Math.abs(m.seconds - expectedSeconds) <= expectedSeconds * 0.35, `The recording is ${Math.round(m.seconds)} seconds and the script needs about ${expectedSeconds}. Check for missing or repeated lines.`);
  return items;
}

/** Same shape as checkScript items. */
export function checkVideo(m) {
  const items = [];
  const add = (id, level, ok, message) => items.push({ id, level, ok, message });
  const tall = m.height > m.width;
  const short = tall && m.seconds <= 180;
  add('video_size', 'fix', tall ? m.width >= 1080 && m.height >= 1920 : m.width >= 1920 && m.height >= 1080, `Picture is ${m.width}x${m.height}. Use 1080x1920 or 1920x1080, or larger.`);
  add('video_format', 'improve', m.codec === 'h264' && /^yuvj?420p$/.test(m.pixels) && m.fps >= 24, `${m.codec}, ${m.pixels}, ${m.fps} frames a second. YouTube recommends H.264 at 24 or more.`);
  add('video_sound', 'fix', m.audio, 'There is no sound.');
  if (m.audio && m.loudness !== null) {
    add('video_loudness', m.loudness < -20 ? 'fix' : 'improve', m.loudness >= -17 && m.loudness <= -13, `Sound level is ${m.loudness} LUFS. Aim for -17 to -13, or it will be ${m.loudness < -17 ? 'quieter' : 'louder'} than other videos.`);
    add('video_peak', 'improve', m.peak <= -1, `The loudest moment is ${m.peak} dB. Keep it at -1 or lower to avoid crackle.`);
    const gap = Math.max(0, ...m.silences);
    add('video_silence', 'improve', gap <= (short ? 1.2 : 2.5), `There is a silent gap of ${gap.toFixed(1)} seconds.`);
  }
  const still = Math.max(0, ...m.freezes);
  add('video_still', 'improve', still <= (short ? 3 : 6), `The picture does not move for ${still.toFixed(1)} seconds.`);
  if (tall) add('video_minute', 'improve', m.seconds <= 60, 'Over 60 seconds: YouTube blocks a Short this long if its music gets a copyright claim. Use only licensed music.');
  return items;
}
