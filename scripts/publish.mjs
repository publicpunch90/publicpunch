import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateNotSampleData } from './lib/validator.mjs';
import { checkInstagramTokenExpiry, sendOpsAlert } from './lib/ops_alert.mjs';
import { buildCleanTitleTe } from './lib/cover_meta.mjs';
import { selectBgmTrack } from './lib/bgm.mjs';
import { uploadCaptions } from '../engine/lib/captions.mjs';
import { recordAuditEntry } from './lib/audit_log.mjs';

const DEFAULT_PATHS = {
  coverPath: path.resolve('output/cover.png'),
  captionsPath: path.resolve('output/captions.srt'),
  latestPath: path.resolve('data/latest_go.json'),
  reelPath: path.resolve('output/reel.mp4'),
  statePath: path.resolve('data/publish_state.json'),
  pendingStatePath: path.resolve('data/pending_state.json')
};

export function loadPublishState(contentId, statePath = DEFAULT_PATHS.statePath) {
  const fresh = {
    content_id: contentId,
    platforms: {
      telegram_reel: false,
      instagram_reel: false,
      youtube_short: false
    },
    confirmations: {}
  };
  try {
    if (!fs.existsSync(statePath)) return fresh;
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
    if (saved?.content_id === contentId && saved?.platforms) {
      return {
        content_id: contentId,
        platforms: { ...fresh.platforms, ...saved.platforms },
        confirmations: saved?.confirmations && typeof saved.confirmations === 'object' ? { ...saved.confirmations } : {}
      };
    }
  } catch {
    // Reset to fresh state on unreadable JSON
  }
  return fresh;
}

export function savePublishState(state, statePath = DEFAULT_PATHS.statePath) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

export function buildContentId(data) {
  if (data.content_id) return String(data.content_id);
  const seed = [data.slot || '', data.badge || '', data.headline_te || '', data.summary_te || '', data.source_url || ''].join('|');
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16);
}

/** Verify output/reel.mp4 exists, is non-empty, and belongs to the current run (not stale). */
export function validateCurrentRunReel(reelPath, latestPath, data = {}) {
  if (!fs.existsSync(reelPath)) {
    return { ok: false, reason: `Missing rendered reel: ${reelPath}` };
  }
  const stat = fs.statSync(reelPath);
  if (stat.size < 1024) {
    return { ok: false, reason: `Rendered reel is empty or corrupt (${stat.size} bytes): ${reelPath}` };
  }
  if (data.reel_run_mtime_min && stat.mtimeMs + 1000 < Number(data.reel_run_mtime_min)) {
    return { ok: false, reason: `output/reel.mp4 is stale (older than current run threshold).` };
  }
  if (fs.existsSync(latestPath) && data.require_fresh_reel !== false) {
    const latestStat = fs.statSync(latestPath);
    // Allow 5s skew because run_script_queue may write latest_go.json right after copying reel.mp4
    if (stat.mtimeMs + 5000 < latestStat.mtimeMs && data.rendered_at) {
      const renderedMs = Date.parse(data.rendered_at);
      if (!Number.isFinite(renderedMs) || stat.mtimeMs + 5000 < renderedMs) {
        return { ok: false, reason: `output/reel.mp4 appears stale relative to current run metadata.` };
      }
    }
  }
  return { ok: true, size: stat.size, mtimeMs: stat.mtimeMs };
}

/** Apply data/pending_state.json ONLY after a confirmed publish so cursors never drift on failure. */
function commitPendingState(pendingStatePath = DEFAULT_PATHS.pendingStatePath) {
  if (!fs.existsSync(pendingStatePath)) return;
  try {
    const pending = JSON.parse(fs.readFileSync(pendingStatePath, 'utf-8'));

    if (pending.mla_cursor) {
      fs.writeFileSync(path.resolve('data/mla_cursor.json'), `${JSON.stringify(pending.mla_cursor, null, 2)}\n`);
    }
    if (pending.district_cursor) {
      fs.writeFileSync(path.resolve('data/district_cursor.json'), `${JSON.stringify(pending.district_cursor, null, 2)}\n`);
    }
    if (pending.factId) {
      const bankPath = path.resolve('data/fact_bank.json');
      if (fs.existsSync(bankPath)) {
        const bank = JSON.parse(fs.readFileSync(bankPath, 'utf-8'));
        const f = (bank.facts || []).find((x) => x.id === pending.factId);
        if (f) f.used = true;
        fs.writeFileSync(bankPath, `${JSON.stringify(bank, null, 2)}\n`);
      }
    }
    if (pending.dateKey && pending.district) {
      const slotPath = path.resolve('data/slot_state.json');
      const slotState = fs.existsSync(slotPath)
        ? JSON.parse(fs.readFileSync(slotPath, 'utf-8'))
        : { usedDistrictsByDate: {}, lastDistrictIndex: -1 };
      const list = new Set(slotState.usedDistrictsByDate?.[pending.dateKey] || []);
      list.add(pending.district);
      slotState.usedDistrictsByDate = { ...(slotState.usedDistrictsByDate || {}), [pending.dateKey]: [...list] };
      if (Number.isFinite(pending.lastDistrictIndex)) {
        slotState.lastDistrictIndex = pending.lastDistrictIndex;
      }
      fs.writeFileSync(slotPath, `${JSON.stringify(slotState, null, 2)}\n`);
    }

    fs.rmSync(pendingStatePath, { force: true });
    console.log('Applied pending cursor/fact state after confirmed publish.');
  } catch (err) {
    console.log(`Warning: failed to apply pending state: ${err.message}`);
  }
}

const SERIES_LABELS_TE = {
  avva_lekka: 'అవ్వ లెక్క',
  avva_jagratta: 'అవ్వ జాగ్రత్త',
  avva_adigindi: 'అవ్వ అడిగింది',
  avva_punch: 'అవ్వ పంచ్'
};

/**
 * Format a Telugu caption built from:
 * Telugu series name, title, ALL key lines, closing question, and sources (when enabled).
 */
export function buildCaption(data = {}, env = process.env) {
  const includeSources = env.INCLUDE_DESCRIPTION_SOURCES !== 'false';
  const seriesKey = String(data.series || data.format || '').trim();
  const seriesNameTe = String(data.series_label_te || SERIES_LABELS_TE[seriesKey] || '').trim();
  const title = String(data.title_te || data.headline_te || data.title || data.hook_te || '').trim();
  const badgeLine = [
    seriesNameTe,
    data.badge_te || (!SERIES_LABELS_TE[data.badge] ? data.badge : ''),
    data.date_te || data.date
  ]
    .filter((v, i, a) => v && a.indexOf(v) === i)
    .join(' • ');

  // Collect ALL key lines without duplicates
  const seen = new Set();
  const keyLines = [];
  const pushLine = (raw) => {
    const line = String(raw || '').trim();
    if (!line || seen.has(line) || line === title || line === seriesNameTe) return;
    seen.add(line);
    keyLines.push(line);
  };

  if (Array.isArray(data.key_lines)) data.key_lines.forEach(pushLine);
  if (Array.isArray(data.bullets)) data.bullets.forEach(pushLine);
  if (Array.isArray(data.lines)) data.lines.forEach(pushLine);
  if (Array.isArray(data.dialogue)) {
    data.dialogue.forEach((d) => {
      if (d?.line) pushLine(d.line);
    });
  }
  if (Array.isArray(data.caption_extra)) data.caption_extra.forEach(pushLine);
  if (data.summary_te) pushLine(data.summary_te);
  else if (data.summary_en) pushLine(data.summary_en);
  if (data.avva_line) pushLine(data.avva_line);

  const question = String(data.closing_question || data.question || data.cta_te || '').trim();
  if (question) seen.add(question);

  // Build sources list from array or single source/source_url
  const sourceLines = [];
  if (includeSources) {
    if (Array.isArray(data.sources) && data.sources.length > 0) {
      const sSeen = new Set();
      for (const s of data.sources) {
        const label = String(s?.label || s?.text || 'ఆధారం').trim();
        const url = String(s?.url || s?.source_url || '').trim();
        const line = url ? `• ${label}: ${url}` : `• ${label}`;
        if (!sSeen.has(line)) {
          sSeen.add(line);
          sourceLines.push(line);
        }
      }
    } else if (data.source_url || data.source) {
      sourceLines.push(data.source_url ? `• ${data.source || 'ఆధారం'}: ${data.source_url}` : `• ${data.source}`);
    }
  }

  const rawCredit = String(data.bg_credit || '').replace(/^(?:ఫోటో|Photo)\s*:\s*/iu, '').trim();
  const photoCreditLine = rawCredit ? `ఫోటో: ${rawCredit}` : '';
  const bgmCreditLine = selectBgmTrack(data).credit;

  const parts = [
    seriesNameTe && !title.includes(seriesNameTe) ? seriesNameTe : '',
    title,
    badgeLine && badgeLine !== seriesNameTe ? badgeLine : '',
    '',
    ...keyLines,
    question ? '' : '',
    question,
    sourceLines.length > 0 ? '' : '',
    ...(sourceLines.length > 0 ? ['మూలాలు:', ...sourceLines] : []),
    '',
    photoCreditLine,
    bgmCreditLine,
    '@publicpunch90 ను ఫాలో అవ్వండి'
  ];

  return parts
    .filter((line, idx, arr) => {
      if (line !== '') return true;
      return idx > 0 && arr[idx - 1] !== '';
    })
    .join('\n')
    .trim();
}

/** Publish output/reel.mp4 to Telegram via sendVideo (requires confirmed message_id). */
async function publishReelToTelegram({ reelPath, caption = '', env, fetchFn }) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return { skipped: true };

  const form = new FormData();
  const videoBlob = new Blob([fs.readFileSync(reelPath)], { type: 'video/mp4' });
  form.append('chat_id', chatId);
  form.append('video', videoBlob, 'reel.mp4');
  if (caption) form.append('caption', caption);

  const res = await fetchFn(`https://api.telegram.org/bot${token}/sendVideo`, {
    method: 'POST',
    body: form
  });

  if (!res.ok) {
    throw new Error(`Telegram sendVideo failed (HTTP ${res.status}): ${await res.text()}`);
  }
  const json = await res.json();
  if (!json?.ok || !json?.result?.message_id) {
    throw new Error(`Telegram sendVideo returned unconfirmed response: ${JSON.stringify(json).slice(0, 200)}`);
  }
  console.log(`Published reel video to Telegram (message_id=${json.result.message_id}).`);
  return { skipped: false, confirmed: true, id: String(json.result.message_id) };
}

/** Upload MP4 to rolling GitHub Release asset (`latest-reel`) and return public HTTPS URL. */
async function uploadReelToGitHubRelease(videoBuffer, { env, fetchFn }) {
  const ghToken = env.GITHUB_TOKEN?.trim();
  const repo = env.GITHUB_REPOSITORY?.trim();
  if (!ghToken || !repo) {
    throw new Error('GITHUB_TOKEN or GITHUB_REPOSITORY not set for reel hosting.');
  }

  const headers = {
    Authorization: `Bearer ${ghToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PublicPunchCivicBot/1.0'
  };

  let release;
  const getRes = await fetchFn(`https://api.github.com/repos/${repo}/releases/tags/latest-reel`, { headers });
  if (getRes.ok) {
    release = await getRes.json();
  } else if (getRes.status === 404) {
    const createRes = await fetchFn(`https://api.github.com/repos/${repo}/releases`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: 'latest-reel',
        name: 'Latest Reel Asset',
        body: 'Rolling video asset used for automated Instagram Reels publishing.',
        draft: false,
        prerelease: true
      })
    });
    if (!createRes.ok) {
      throw new Error(`GitHub Release create failed (HTTP ${createRes.status}): ${await createRes.text()}`);
    }
    release = await createRes.json();
  } else {
    throw new Error(`GitHub Release lookup failed (HTTP ${getRes.status}): ${await getRes.text()}`);
  }

  for (const asset of release.assets || []) {
    if (asset.name === 'reel.mp4' || (asset.name?.startsWith('reel-') && asset.name?.endsWith('.mp4'))) {
      await fetchFn(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, {
        method: 'DELETE',
        headers
      });
    }
  }

  const uploadBase = String(release.upload_url || '').replace(/\{.*$/, '');
  const assetName = `reel-${Date.now()}.mp4`;
  const uploadRes = await fetchFn(`${uploadBase}?name=${encodeURIComponent(assetName)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ghToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'PublicPunchCivicBot/1.0',
      'Content-Type': 'video/mp4'
    },
    body: videoBuffer
  });
  if (!uploadRes.ok) {
    throw new Error(`GitHub Release upload failed (HTTP ${uploadRes.status}): ${await uploadRes.text()}`);
  }
  const assetJson = await uploadRes.json();
  if (!assetJson.browser_download_url) {
    throw new Error('GitHub Release asset missing browser_download_url.');
  }
  return assetJson.browser_download_url;
}

/** Upload output/cover.png (1080x1920) to imgbb and return public HTTPS URL for cover_url. */
async function uploadCoverToImgbb(coverPath, { env, fetchFn }) {
  const imgbbKey = env.IMGBB_API_KEY?.trim();
  if (!imgbbKey || !fs.existsSync(coverPath)) return '';
  const jpeg = coverPath.replace(/\.png$/, '.jpg');
  const form = new URLSearchParams({
    key: imgbbKey,
    image: fs.readFileSync(fs.existsSync(jpeg) ? jpeg : coverPath).toString('base64')
  });
  const r = await fetchFn('https://api.imgbb.com/1/upload', { method: 'POST', body: form });
  if (!r.ok) throw new Error(`imgbb cover upload failed (HTTP ${r.status}): ${await r.text()}`);
  const j = await r.json();
  return j?.data?.url || '';
}

/** Upload MP4 to rolling GitHub Release asset + 1080x1920 cover_url, publish as Instagram Reel. */
async function publishReelToInstagram(caption, { reelPath, coverPath, env, fetchFn, sleepFn }) {
  const igUserId = env.IG_USER_ID?.trim();
  const igAccessToken = env.IG_ACCESS_TOKEN?.trim();
  if (!igUserId || !igAccessToken) return { skipped: true };

  const videoBuffer = fs.readFileSync(reelPath);
  const publicVideoUrl = await uploadReelToGitHubRelease(videoBuffer, { env, fetchFn });

  let coverUrl = '';
  if (fs.existsSync(coverPath)) {
    coverUrl = await uploadCoverToImgbb(coverPath, { env, fetchFn });
    if (coverUrl) console.log(`Uploaded 1080x1920 Reel cover: ${coverUrl}`);
  }

  const createParams = new URLSearchParams({
    media_type: 'REELS',
    video_url: publicVideoUrl,
    caption,
    share_to_feed: 'true',
    access_token: igAccessToken
  });
  if (coverUrl) createParams.set('cover_url', coverUrl);

  const createRes = await fetchFn(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
    method: 'POST',
    body: createParams
  });
  if (!createRes.ok) {
    throw new Error(`Instagram REELS container failed (HTTP ${createRes.status}): ${await createRes.text()}`);
  }
  const createJson = await createRes.json();
  const creationId = createJson?.id;
  if (!creationId) throw new Error('Instagram REELS container response missing id.');

  let finished = false;
  for (let attempt = 1; attempt <= 24; attempt++) {
    const statusRes = await fetchFn(
      `https://graph.facebook.com/v21.0/${creationId}?fields=status_code&access_token=${encodeURIComponent(igAccessToken)}`
    );
    if (statusRes.ok) {
      const statusJson = await statusRes.json();
      if (statusJson.status_code === 'FINISHED') {
        finished = true;
        break;
      }
      if (statusJson.status_code === 'ERROR') {
        throw new Error('Instagram REELS container processing failed.');
      }
    }
    await sleepFn(5000);
  }
  if (!finished) throw new Error('Timed out waiting for Instagram REELS processing.');

  const publishRes = await fetchFn(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
    method: 'POST',
    body: new URLSearchParams({ creation_id: creationId, access_token: igAccessToken })
  });
  if (!publishRes.ok) {
    throw new Error(`Instagram REELS media_publish failed (HTTP ${publishRes.status}): ${await publishRes.text()}`);
  }
  const publishJson = await publishRes.json();
  if (!publishJson?.id) {
    throw new Error(`Instagram REELS media_publish unconfirmed (missing id): ${JSON.stringify(publishJson).slice(0, 200)}`);
  }
  console.log(`Published reel to Instagram (id=${publishJson.id}, cover_url=${coverUrl ? 'set' : 'none'}).`);
  return { skipped: false, confirmed: true, id: String(publishJson.id), coverUrl };
}

/** Upload output/reel.mp4 as a YouTube Short via Data API v3 resumable upload. */
async function publishReelToYouTube(data, caption, { reelPath, coverPath, captionsPath, env, fetchFn, sleepFn }) {
  const clientId = env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = env.YOUTUBE_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) return { skipped: true };

  const tokenRes = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });
  if (!tokenRes.ok) {
    throw new Error(`YouTube OAuth token refresh failed (HTTP ${tokenRes.status}): ${await tokenRes.text()}`);
  }
  const { access_token: accessToken } = await tokenRes.json();
  if (!accessToken) throw new Error('YouTube OAuth token response missing access_token.');

  const baseTitle = buildCleanTitleTe(data.title_te || data.headline_te || data.hook_te || 'Public Punch', 60);
  // YouTube recognises a Short by its shape and length. It needs no hashtag in the title.
  const shortTitle = data.post_text?.youtube?.title || baseTitle;
  const description = data.post_text?.youtube?.description || `${caption}\n\n#PublicPunch #AndhraPradesh`;
  const privacyStatus = env.YOUTUBE_PRIVACY_STATUS?.trim() || 'private';

  const english = data.post_text?.youtube?.localizations;

  const videoBuffer = fs.readFileSync(reelPath);
  const initRes = await fetchFn(
    `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status${english ? ',localizations' : ''}`,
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
          title: shortTitle,
          description,
          tags: data.post_text?.youtube?.tags || [],
          categoryId: '25',
          defaultLanguage: 'te',
          defaultAudioLanguage: 'te'
        },
        status: {
          privacyStatus,
          selfDeclaredMadeForKids: false
        },
        ...(english ? { localizations: english } : {})
      })
    }
  );
  if (!initRes.ok) {
    throw new Error(`YouTube upload init failed (HTTP ${initRes.status}): ${await initRes.text()}`);
  }
  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube upload init response missing Location header.');

  const uploadRes = await fetchFn(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length)
    },
    body: videoBuffer
  });
  if (!uploadRes.ok) {
    throw new Error(`YouTube video PUT failed (HTTP ${uploadRes.status}): ${await uploadRes.text()}`);
  }
  const videoJson = await uploadRes.json();
  const videoId = videoJson?.id;
  if (!videoId) {
    throw new Error(`YouTube video upload unconfirmed (missing id): ${JSON.stringify(videoJson).slice(0, 200)}`);
  }
  console.log(`Published YouTube Short: https://youtube.com/shorts/${videoId} (${privacyStatus})`);

  if (fs.existsSync(coverPath)) {
    try {
      const thumbBuf = fs.readFileSync(coverPath);
      // YouTube can ignore a Shorts cover that arrives before it has processed the video.
      await sleepFn(120000);
      const thumbRes = await fetchFn(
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
      console.log(`YouTube Short thumbnail: ${thumbRes?.ok ? 'set' : `not accepted (HTTP ${thumbRes?.status})`}.`);
    } catch (err) {
      console.log(`YouTube Short thumbnail upload skipped: ${err.message}`);
    }
  }
  if (data.post_text && captionsPath && fs.existsSync(captionsPath)) {
    const res = await uploadCaptions({ token: accessToken, videoId, srt: fs.readFileSync(captionsPath, 'utf-8'), language: 'te', fetchFn });
    console.log(`YouTube subtitles: ${res.ok ? 'added' : res.reason}`);
  }
  return { skipped: false, confirmed: true, id: String(videoId) };
}

/** Main injectable publish runner (never requires output/card.png for Reels!). */
export async function runPublish({
  paths = DEFAULT_PATHS,
  env = process.env,
  fetchFn = globalThis.fetch,
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  alertFn = sendOpsAlert,
  recordAuditFn = recordAuditEntry,
  skipTokenCheck = false
} = {}) {
  if (env.PAUSE_POSTING === 'true') {
    const msg = 'Publishing paused via PAUSE_POSTING=true.';
    console.log(msg);
    await alertFn(`⏸️ Public Punch: ${msg}`);
    return { ok: true, paused: true, postedPlatforms: [], failedPlatforms: [] };
  }

  if (!fs.existsSync(paths.latestPath)) {
    const msg = `Skipping publish: ${paths.latestPath} not found.`;
    console.log(msg);
    return { ok: false, reason: msg, postedPlatforms: [], failedPlatforms: [] };
  }

  const data = JSON.parse(fs.readFileSync(paths.latestPath, 'utf-8'));
  const sampleCheck = validateNotSampleData(data);
  if (!sampleCheck.ok) {
    const msg = `Blocked publish: ${sampleCheck.reason}`;
    await alertFn(`❌ Public Punch: ${msg}`);
    return { ok: false, reason: msg, blocked: true, postedPlatforms: [], failedPlatforms: [] };
  }

  // Requirement A1: Do NOT require output/card.png for Reels — require only output/reel.mp4 from current run!
  const reelCheck = validateCurrentRunReel(paths.reelPath, paths.latestPath, data);
  if (!reelCheck.ok) {
    const msg = `Publish failed: ${reelCheck.reason}`;
    await alertFn(`❌ Public Punch: ${msg}`);
    return { ok: false, reason: msg, postedPlatforms: [], failedPlatforms: [] };
  }

  if (!skipTokenCheck) {
    await checkInstagramTokenExpiry(10);
  }

  const contentId = buildContentId(data);
  const state = loadPublishState(contentId, paths.statePath);
  const caption = data.post_text?.instagram || buildCaption(data, env);

  const postedThisRun = [];
  const failedPlatforms = [];
  const alreadyPosted = [];

  // 1. Telegram Reel
  if (!state.platforms.telegram_reel) {
    try {
      const res = await publishReelToTelegram({ reelPath: paths.reelPath, caption: data.post_text?.telegram, env, fetchFn });
      if (res.confirmed) {
        state.platforms.telegram_reel = true;
        state.confirmations.telegram_reel = res.id;
        savePublishState(state, paths.statePath);
        postedThisRun.push('telegram_reel');
      }
    } catch (err) {
      failedPlatforms.push({ platform: 'telegram_reel', error: err.message });
      await alertFn(`⚠️ Public Punch: Reel Telegram publish failed: ${err.message}`);
    }
  } else {
    alreadyPosted.push('telegram_reel');
  }

  // 2. Instagram Reel (retries only Instagram once on transient failure)
  if (!state.platforms.instagram_reel) {
    let lastErr = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await publishReelToInstagram(caption, {
          reelPath: paths.reelPath,
          coverPath: paths.coverPath,
          env,
          fetchFn,
          sleepFn
        });
        if (res.confirmed) {
          state.platforms.instagram_reel = true;
          state.confirmations.instagram_reel = res.id;
          savePublishState(state, paths.statePath);
          postedThisRun.push('instagram_reel');
        }
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await sleepFn(10000);
      }
    }
    if (lastErr) {
      failedPlatforms.push({ platform: 'instagram_reel', error: lastErr.message });
      await alertFn(`⚠️ Public Punch: Reel Instagram publish failed after 2 attempts: ${lastErr.message}`);
    }
  } else {
    alreadyPosted.push('instagram_reel');
  }

  // 3. YouTube Short
  if (!state.platforms.youtube_short) {
    try {
      const res = await publishReelToYouTube(data, caption, {
        reelPath: paths.reelPath,
        coverPath: paths.coverPath,
        env,
        captionsPath: paths.captionsPath,
        fetchFn,
        sleepFn
      });
      if (res.confirmed) {
        state.platforms.youtube_short = true;
        state.confirmations.youtube_short = res.id;
        savePublishState(state, paths.statePath);
        postedThisRun.push('youtube_short');
      }
    } catch (err) {
      failedPlatforms.push({ platform: 'youtube_short', error: err.message });
      await alertFn(`⚠️ Public Punch: YouTube Shorts publish failed: ${err.message}`);
    }
  } else {
    alreadyPosted.push('youtube_short');
  }

  // Requirement A2: Mark complete & log audit ONLY if at least one platform confirmed the post.
  // If nothing was posted at all, fail loudly and alert!
  const confirmedTotal = postedThisRun.length + alreadyPosted.length;
  if (postedThisRun.length > 0) {
    recordAuditFn({
      content_id: contentId,
      format: 'short_reel_9x16',
      title_te: data.title_te || data.headline_te || data.hook_te || '',
      published_at: new Date().toISOString(),
      audit_sources: Array.isArray(data.sources) && data.sources.length > 0
        ? data.sources.map((s) => ({ label: s.label || s.text || 'Public Record', url: s.url || s.source_url || '', claims: s.claims || '' }))
        : data.source_url
          ? [{ label: data.source || 'Public Record', url: data.source_url, claims: data.headline_te || '' }]
          : []
    });
    if (failedPlatforms.length === 0) {
      commitPendingState(paths.pendingStatePath);
    }
    return { ok: true, postedPlatforms: postedThisRun, alreadyPosted, failedPlatforms, state, caption };
  }

  if (confirmedTotal === 0) {
    const msg = `No platform confirmed posting for "${contentId}". ${failedPlatforms.map((f) => `${f.platform}: ${f.error}`).join(' | ') || 'Missing credentials or API error.'}`;
    await alertFn(`❌ Public Punch: ${msg}`);
    return { ok: false, reason: msg, postedPlatforms: [], alreadyPosted: [], failedPlatforms, state, caption };
  }

  return { ok: failedPlatforms.length === 0, postedPlatforms: [], alreadyPosted, failedPlatforms, state, caption };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runPublish()
    .then((res) => {
      if (!res.ok) {
        console.error(res.reason || 'Publish failed.');
        process.exit(1);
      }
    })
    .catch(async (err) => {
      console.error(err.message);
      await sendOpsAlert(`❌ Public Punch publish error: ${err.message}`);
      process.exit(1);
    });
}
