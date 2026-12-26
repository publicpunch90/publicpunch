import fs from 'node:fs';
import path from 'node:path';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { selectBgmTrack } from './lib/bgm.mjs';
import { recordAuditEntry } from './lib/audit_log.mjs';
import { uploadCaptions } from '../engine/lib/captions.mjs';
import { withChapters } from '../engine/lib/post_text.mjs';
import { recordScriptHistory, getEpisodeFullScript } from './lib/creator_authenticity.mjs';

const EPISODE_PATH = path.resolve('data/long_episode.json');
const CHAPTERS_PATH = path.resolve('data/long_chapters.json');
const CURSOR_PATH = path.resolve('data/long_video_cursor.json');
const VIDEO_PATH = path.resolve('output/long_video.mp4');
const CAPTIONS_PATH = path.resolve('output/captions.srt');
const THUMB_PATH = path.resolve('output/thumbnail.png');

function readJson(p, fallback) {
  try {
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf-8')) : fallback;
  } catch {
    return fallback;
  }
}

async function getAccessToken() {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) return null;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });
  if (!res.ok) throw new Error(`YouTube OAuth refresh failed (HTTP ${res.status}): ${await res.text()}`);
  const { access_token: token } = await res.json();
  return token || null;
}

async function main() {
  if (process.env.PAUSE_POSTING === 'true') {
    console.log('Skipping long YouTube upload: PAUSE_POSTING=true.');
    return;
  }
  if (!fs.existsSync(EPISODE_PATH) || !fs.existsSync(VIDEO_PATH)) {
    console.log('Skipping long YouTube upload: missing data/long_episode.json or output/long_video.mp4.');
    return;
  }

  const episode = readJson(EPISODE_PATH, {});
  const cursor = readJson(CURSOR_PATH, { districtIndex: 0, deepDiveIndex: 0, postedIds: [] });
  if (cursor.postedIds?.includes(episode.episode_id)) {
    console.log(`Skipping long YouTube upload: ${episode.episode_id} already posted.`);
    return;
  }

  const accessToken = await getAccessToken();
  if (!accessToken) {
    console.log('Skipping long YouTube upload: missing YOUTUBE_* credentials.');
    return;
  }

  const chapters = readJson(CHAPTERS_PATH, []);
  const chapterLines = chapters.map((c) => `${c.timestamp} ${c.title}`).join('\n');
  const includeSources = process.env.INCLUDE_DESCRIPTION_SOURCES !== 'false';
  const sourceLines = includeSources
    ? (episode.sources || []).map((s) => `• ${typeof s === 'string' ? s : `${s.label} — ${s.url}`}`).join('\n')
    : '';
  const post = episode.post_text?.youtube;
  const description = post ? withChapters(post.description, chapters) : [
    episode.title_te,
    '',
    '📌 చాప్టర్లు:',
    chapterLines,
    includeSources && sourceLines ? '' : '',
    includeSources && sourceLines ? 'ఆధారాలు / Public Sources:' : '',
    includeSources && sourceLines ? sourceLines : '',
    '',
    episode.bg_credit ? `ఫోటో క్రెడిట్: ${episode.bg_credit}` : '',
    selectBgmTrack(episode).credit,
    '',
    '#PublicPunch #AndhraPradesh #Telugu #CivicTransparency @publicpunch90'
  ]
    .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n')
    .trim();

  const privacyStatus = process.env.YOUTUBE_PRIVACY_STATUS?.trim() || 'private';
  const videoBuffer = fs.readFileSync(VIDEO_PATH);
  const title = String(post?.title || episode.title_te || 'Public Punch Report').slice(0, 100);

  const initRes = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status${post?.localizations ? ',localizations' : ''}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuffer.length),
        'X-Upload-Content-Type': 'video/mp4'
      },
      body: JSON.stringify({
        snippet: {
          title,
          description,
          tags: post?.tags || [],
          categoryId: '25',
          defaultLanguage: 'te',
          defaultAudioLanguage: 'te'
        },
        status: { privacyStatus, selfDeclaredMadeForKids: false },
        ...(post?.localizations ? { localizations: post.localizations } : {})
      })
    }
  );
  if (!initRes.ok) throw new Error(`YouTube long init failed (HTTP ${initRes.status}): ${await initRes.text()}`);
  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube long init missing Location header.');

  const upRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length)
    },
    body: videoBuffer
  });
  if (!upRes.ok) throw new Error(`YouTube long PUT failed (HTTP ${upRes.status}): ${await upRes.text()}`);
  const videoJson = await upRes.json();
  const videoId = videoJson.id;
  console.log(`Published long YouTube video: https://youtube.com/watch?v=${videoId} (${privacyStatus})`);

  // Upload the custom thumbnail
  if (fs.existsSync(THUMB_PATH)) {
    const thumbBuf = fs.readFileSync(THUMB_PATH);
    const thRes = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'image/png',
          'Content-Length': String(thumbBuf.length)
        },
        body: thumbBuf
      }
    );
    if (thRes.ok) {
      console.log(`Uploaded custom thumbnail for ${videoId}.`);
    } else {
      console.log(`Thumbnail upload warning (HTTP ${thRes.status}): ${await thRes.text()}`);
    }
  }

  if (post && fs.existsSync(CAPTIONS_PATH)) {
    const res = await uploadCaptions({ token: accessToken, videoId, srt: fs.readFileSync(CAPTIONS_PATH, 'utf-8'), language: 'te' });
    console.log(`Subtitles: ${res.ok ? 'added' : res.reason}`);
  }

  // Record internal audit entry + advance cursor ONLY after successful upload
  recordAuditEntry({
    content_id: episode.episode_id,
    format: 'youtube_long_16x9',
    title_te: episode.title_te,
    published_at: new Date().toISOString(),
    audit_sources: episode.sources
  });
  const nextCursor = {
    districtIndex: episode.mode === 'long_district' ? Number(cursor.districtIndex || 0) + 1 : Number(cursor.districtIndex || 0),
    deepDiveIndex: episode.mode === 'long_deep_dive' ? Number(cursor.deepDiveIndex || 0) + 1 : Number(cursor.deepDiveIndex || 0),
    formatIndex: episode.mode === 'long_format' ? Number(cursor.formatIndex || 0) + 1 : Number(cursor.formatIndex || 0),
    lastFormat: episode.format || cursor.lastFormat || '',
    postedIds: [...new Set([...(cursor.postedIds || []), episode.episode_id])],
    postedRepIds: episode.rep_id
      ? [...new Set([...(cursor.postedRepIds || []), String(episode.rep_id)])]
      : cursor.postedRepIds || []
  };
  fs.writeFileSync(CURSOR_PATH, `${JSON.stringify(nextCursor, null, 2)}\n`);
  recordScriptHistory(episode, getEpisodeFullScript(episode));
  await sendOpsAlert(`🎬 Public Punch long video published: https://youtube.com/watch?v=${videoId} (${episode.mode})`);
}

main().catch(async (err) => {
  console.error(err.message);
  await sendOpsAlert(`❌ Public Punch long video upload failed: ${err.message}`);
  process.exit(1);
});
