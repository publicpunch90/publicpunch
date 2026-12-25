import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

function getFlag(name, fallback = '') {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return fallback;
}

function parseTimestampSec(ts = '00:00') {
  const parts = String(ts || '0:0').split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function findFfmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return probe.status === 0 ? 'ffmpeg' : null;
}

function buildUniqueHook(ch, idx) {
  const statVal = String(ch.stat_value || '').trim();
  const title = String(ch.title || ch.chapter_title || '').trim();
  if (idx === 0) {
    return statVal ? `ఈ ఒక్క అంకె చూడండి: ${statVal} — ${title}` : `ఇది మీకు తెలుసా? ${title}`;
  }
  if (idx === 1) {
    return statVal ? `అసలు లెక్క ఇదే: ${statVal} ఎందుకు ముఖ్యం?` : `చాలా మంది తప్పుగా అర్థం చేసుకునే అంశం: ${title}`;
  }
  return statVal ? `సామాన్యుడికి ఉపయోగపడే పాయింట్: ${statVal}` : `మీరు తెలుసుకోవాల్సిన ముఖ్య పాయింట్: ${title}`;
}

/**
 * Derive 2–3 distinct Shorts specs from a long episode.
 * Each Short has its own unique hook, single point, timestamps, and link back to the parent video.
 */
export function buildShortsPlan(episode = {}, chaptersMeta = [], { longVideoUrl = '', maxShorts = 3 } = {}) {
  const chapters = Array.isArray(episode.chapters) ? episode.chapters : [];
  const eligible = [];
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    if (!ch || ch.is_creator_note) continue;
    // Prefer proof screens, charts, and substantive middle chapters
    const score = (ch.proof_screen ? 3 : 0) + (ch.chart_bars?.length ? 2 : 0) + (ch.stat_value ? 1 : 0);
    eligible.push({ index: i, ch, score });
  }

  // Sort by evidence richness, then restore chronological order for up to 3 Shorts
  const targetCount = Math.min(Math.max(2, Math.min(3, maxShorts)), eligible.length);
  const picked = eligible
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, targetCount)
    .sort((a, b) => a.index - b.index);

  const usedHooks = new Set();
  const shorts = [];

  for (let sIdx = 0; sIdx < picked.length; sIdx++) {
    const { index, ch } = picked[sIdx];
    const startSec = chaptersMeta[index]?.timestamp ? parseTimestampSec(chaptersMeta[index].timestamp) : index * 30;
    const nextStartSec =
      chaptersMeta[index + 1]?.timestamp ? parseTimestampSec(chaptersMeta[index + 1].timestamp) : startSec + 30;
    const durationSec = Math.max(8, Math.min(58, nextStartSec - startSec || 30));

    let hook = buildUniqueHook(ch, sIdx);
    if (usedHooks.has(hook)) {
      hook = `${ch.chapter_title}: ${ch.title}`;
    }
    usedHooks.add(hook);

    const point = String(ch.bullets?.[0] || ch.stat_sub || ch.title || '').trim();
    const linkLine = longVideoUrl
      ? `పూర్తి వీడియో చూడండి: ${longVideoUrl}`
      : `పూర్తి విశ్లేషణ కోసం ఛానల్‌లో "${episode.title_te || episode.episode_id}" చూడండి.`;

    shorts.push({
      short_id: `${episode.episode_id}:short_${sIdx + 1}`,
      parent_episode_id: episode.episode_id,
      parent_format: episode.format || episode.mode || '',
      parent_title: episode.title_te || '',
      long_video_url: longVideoUrl || '',
      short_index: sIdx + 1,
      total_shorts: picked.length,
      chapter_index: index,
      chapter_title: ch.chapter_title || '',
      start_sec: startSec,
      duration_sec: durationSec,
      timestamp: chaptersMeta[index]?.timestamp || `00:${String(Math.floor(startSec)).padStart(2, '0')}`,
      hook_te: hook,
      point_te: point,
      caption_te: `${hook}\n\n${point}\n\n${linkLine}\n#PublicPunch #Telugu #AndhraPradesh #Shorts`,
      clip_path: ''
    });
  }

  return shorts;
}

function main() {
  const episodePath = path.resolve(getFlag('episode', 'data/long_episode.json'));
  const chaptersPath = path.resolve(getFlag('chapters', 'data/long_chapters.json'));
  const videoPath = path.resolve(getFlag('video', 'output/long_video.mp4'));
  const outDir = path.resolve(getFlag('out-dir', 'output/shorts'));
  const manifestPath = path.resolve(getFlag('manifest', 'data/long_shorts_queue.json'));
  const longVideoUrl = getFlag('long-video-url', process.env.LONG_VIDEO_URL || '');

  if (!fs.existsSync(episodePath)) {
    console.log(`Skipping shorts cut: ${episodePath} not found.`);
    return;
  }

  const episode = JSON.parse(fs.readFileSync(episodePath, 'utf-8'));
  const chaptersMeta = fs.existsSync(chaptersPath) ? JSON.parse(fs.readFileSync(chaptersPath, 'utf-8')) : [];
  const shorts = buildShortsPlan(episode, chaptersMeta, { longVideoUrl, maxShorts: 3 });

  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });

  const ffmpegBin = findFfmpeg();
  const canSlice = Boolean(ffmpegBin && fs.existsSync(videoPath));

  for (const s of shorts) {
    if (!canSlice) continue;
    const safeName = `short_${s.short_index}.mp4`;
    const clipOut = path.join(outDir, safeName);
    execFileSync(
      ffmpegBin,
      [
        '-y',
        '-ss', String(s.start_sec),
        '-i', videoPath,
        '-t', String(s.duration_sec),
        '-vf', 'split[bg][fg];[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[bgb];[fg]scale=1080:-2[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2,format=yuv420p',
        '-c:v', 'libx264',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        clipOut
      ],
      { stdio: 'inherit' }
    );
    s.clip_path = clipOut;
  }

  fs.writeFileSync(manifestPath, `${JSON.stringify(shorts, null, 2)}\n`);
  console.log(`Prepared ${shorts.length} Shorts from ${episode.episode_id} -> ${manifestPath} (sliced=${canSlice})`);
}

if (process.argv[1]?.endsWith('cut_shorts_from_long.mjs')) {
  main();
}
