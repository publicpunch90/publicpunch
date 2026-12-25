import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { validateNotSampleData } from './lib/validator.mjs';
import { checkInstagramTokenExpiry, sendOpsAlert } from './lib/ops_alert.mjs';
import { buildCleanTitleTe } from './lib/cover_meta.mjs';
import { selectBgmTrack } from './lib/bgm.mjs';
import { recordAuditEntry } from './lib/audit_log.mjs';

const coverPath = path.resolve('output/cover.png');

const latestPath = path.resolve('data/latest_go.json');
const imagePath = path.resolve('output/card.png');
const reelPath = path.resolve('output/reel.mp4');
const statePath = path.resolve('data/publish_state.json');

function loadPublishState(contentId) {
  const fresh = {
    content_id: contentId,
    platforms: {
      telegram_card: false,
      instagram_card: false,
      telegram_reel: false,
      instagram_reel: false,
      youtube_short: false
    }
  };
  try {
    if (!fs.existsSync(statePath)) return fresh;
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
    if (saved?.content_id === contentId && saved?.platforms) {
      return { content_id: contentId, platforms: { ...fresh.platforms, ...saved.platforms } };
    }
  } catch {
    // Reset to fresh state on unreadable JSON
  }
  return fresh;
}

function savePublishState(state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

function buildContentId(data) {
  if (data.content_id) return String(data.content_id);
  const seed = [data.slot || '', data.badge || '', data.headline_te || '', data.summary_te || '', data.source_url || ''].join('|');
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16);
}

/** Apply data/pending_state.json ONLY after a successful publish so cursors never drift on failure. */
function commitPendingState() {
  const pendingPath = path.resolve('data/pending_state.json');
  if (!fs.existsSync(pendingPath)) return;
  try {
    const pending = JSON.parse(fs.readFileSync(pendingPath, 'utf-8'));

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

    fs.rmSync(pendingPath, { force: true });
    console.log('Applied pending cursor/fact state after successful publish.');
  } catch (err) {
    console.log(`Warning: failed to apply pending state: ${err.message}`);
  }
}

/** Load the active GO JSON from data/latest_go.json. */
function loadActiveGoData() {
  return JSON.parse(fs.readFileSync(latestPath, 'utf-8'));
}

/** Format a Telugu-only engaging caption (Internal-Audit-Only: hides source URLs unless INCLUDE_DESCRIPTION_SOURCES=true). */
function buildCaption(data) {
  const includeSources = process.env.INCLUDE_DESCRIPTION_SOURCES === 'true';
  const sourceLine = includeSources
    ? data.source_url
      ? `మూలం: ${data.source || 'Wikipedia'} (${data.source_url})`
      : `మూలం: ${data.source || ''}`
    : '';
  const rawCredit = String(data.bg_credit || '').replace(/^(?:ఫోటో|Photo)\s*:\s*/iu, '').trim();
  const photoCreditLine = rawCredit ? `ఫోటో: ${rawCredit}` : '';
  const bgmCreditLine = selectBgmTrack(data).credit;
  const headline = String(data.headline_te || data.headline_en || '').trim();
  const summary = String(data.summary_te || data.summary_en || '').trim();
  const bodyLines = headline && summary && headline === summary ? [headline] : [headline, summary];

  const parts = [
    data.hook_te || 'ఇది మీకు తెలుసా?',
    [data.badge_te || data.badge, data.date_te || data.date].filter(Boolean).join(' • '),
    '',
    ...bodyLines,
    data.cta_te || '',
    '',
    sourceLine,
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

/** Publish the rendered PNG card to Telegram via sendPhoto (image-only, no caption). */
async function publishToTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!token || !chatId) {
    console.log('Skipping Telegram: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set.');
    return;
  }

  const form = new FormData();
  const imageBlob = new Blob([fs.readFileSync(imagePath)], { type: 'image/png' });
  form.append('chat_id', chatId);
  form.append('photo', imageBlob, 'card.png');

  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    body: form
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Telegram sendPhoto failed (HTTP ${res.status}): ${errText}`);
  }

  console.log('Published card image to Telegram (no caption).');
}

/** Upload PNG to imgbb and publish to Instagram via Graph API v21.0. */
async function publishToInstagram(caption) {
  const igUserId = process.env.IG_USER_ID?.trim();
  const igAccessToken = process.env.IG_ACCESS_TOKEN?.trim();
  const imgbbKey = process.env.IMGBB_API_KEY?.trim();

  if (!igUserId || !igAccessToken || !imgbbKey) {
    console.log('Skipping Instagram: IG_USER_ID, IG_ACCESS_TOKEN, or IMGBB_API_KEY not set.');
    return;
  }

  const base64Image = fs.readFileSync(imagePath).toString('base64');
  const uploadForm = new URLSearchParams({
    key: imgbbKey,
    image: base64Image
  });

  const imgbbRes = await fetch('https://api.imgbb.com/1/upload', {
    method: 'POST',
    body: uploadForm
  });

  if (!imgbbRes.ok) {
    const errText = await imgbbRes.text();
    throw new Error(`imgbb upload failed (HTTP ${imgbbRes.status}): ${errText}`);
  }

  const imgbbJson = await imgbbRes.json();
  const publicImageUrl = imgbbJson?.data?.url;
  if (!publicImageUrl) {
    throw new Error('imgbb response did not include data.url.');
  }

  const createParams = new URLSearchParams({
    image_url: publicImageUrl,
    caption,
    access_token: igAccessToken
  });

  const createRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
    method: 'POST',
    body: createParams
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Instagram media container failed (HTTP ${createRes.status}): ${errText}`);
  }

  const createJson = await createRes.json();
  const creationId = createJson?.id;
  if (!creationId) {
    throw new Error('Instagram media container response missing id.');
  }

  // Wait for Meta to finish processing larger images before publishing
  for (let attempt = 1; attempt <= 6; attempt++) {
    const statusRes = await fetch(
      `https://graph.facebook.com/v21.0/${creationId}?fields=status_code&access_token=${encodeURIComponent(igAccessToken)}`
    );
    if (statusRes.ok) {
      const statusJson = await statusRes.json();
      if (statusJson.status_code === 'FINISHED') break;
      if (statusJson.status_code === 'ERROR') {
        throw new Error('Instagram media container processing failed.');
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }

  const publishParams = new URLSearchParams({
    creation_id: creationId,
    access_token: igAccessToken
  });

  const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
    method: 'POST',
    body: publishParams
  });

  if (!publishRes.ok) {
    const errText = await publishRes.text();
    throw new Error(`Instagram media_publish failed (HTTP ${publishRes.status}): ${errText}`);
  }

  console.log('Published card to Instagram.');
}

/** Publish the rendered MP4 reel to Telegram via sendVideo (no caption). */
async function publishReelToTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!token || !chatId || !fs.existsSync(reelPath)) {
    return;
  }

  const form = new FormData();
  const videoBlob = new Blob([fs.readFileSync(reelPath)], { type: 'video/mp4' });
  form.append('chat_id', chatId);
  form.append('video', videoBlob, 'reel.mp4');

  const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
    method: 'POST',
    body: form
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Telegram sendVideo failed (HTTP ${res.status}): ${errText}`);
  }

  console.log('Published reel video to Telegram (no caption).');
}

/** Upload MP4 to a rolling GitHub Release asset (`latest-reel`) and return its public HTTPS URL. */
async function uploadReelToGitHubRelease(videoBuffer) {
  const ghToken = process.env.GITHUB_TOKEN?.trim();
  const repo = process.env.GITHUB_REPOSITORY?.trim();
  if (!ghToken || !repo) {
    throw new Error('GITHUB_TOKEN or GITHUB_REPOSITORY not set for reel hosting.');
  }

  const headers = {
    Authorization: `Bearer ${ghToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PublicPunchCivicBot/1.0'
  };

  let release;
  const getRes = await fetch(`https://api.github.com/repos/${repo}/releases/tags/latest-reel`, {
    headers
  });

  if (getRes.ok) {
    release = await getRes.json();
  } else if (getRes.status === 404) {
    const createRes = await fetch(`https://api.github.com/repos/${repo}/releases`, {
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

  // Delete previous reel.mp4 asset so storage never bloats
  const existing = (release.assets || []).find((a) => a.name === 'reel.mp4');
  if (existing) {
    await fetch(`https://api.github.com/repos/${repo}/releases/assets/${existing.id}`, {
      method: 'DELETE',
      headers
    });
  }

  const uploadBase = release.upload_url.replace(/\{.*$/, '');
  const assetName = `reel-${Date.now()}.mp4`;
  // Delete any older reel-*.mp4 assets too
  for (const asset of release.assets || []) {
    if (asset.id !== existing?.id && asset.name.startsWith('reel-') && asset.name.endsWith('.mp4')) {
      await fetch(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, {
        method: 'DELETE',
        headers
      });
    }
  }

  const uploadRes = await fetch(`${uploadBase}?name=${encodeURIComponent(assetName)}`, {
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

/** Upload MP4 to the rolling GitHub Release asset and publish as an Instagram Reel. */
async function publishReelToInstagram(caption) {
  const igUserId = process.env.IG_USER_ID?.trim();
  const igAccessToken = process.env.IG_ACCESS_TOKEN?.trim();

  if (!igUserId || !igAccessToken || !fs.existsSync(reelPath)) {
    return;
  }

  const videoBuffer = fs.readFileSync(reelPath);
  const publicVideoUrl = await uploadReelToGitHubRelease(videoBuffer);
  console.log(`Uploaded reel to GitHub Release: ${publicVideoUrl}`);

  // Optional custom vertical cover (output/cover.png -> imgbb -> cover_url)
  let coverUrl = '';
  const imgbbKey = process.env.IMGBB_API_KEY?.trim();
  if (imgbbKey && fs.existsSync(coverPath)) {
    try {
      const form = new URLSearchParams({
        key: imgbbKey,
        image: fs.readFileSync(coverPath).toString('base64')
      });
      const r = await fetch('https://api.imgbb.com/1/upload', { method: 'POST', body: form });
      if (r.ok) {
        const j = await r.json();
        coverUrl = j?.data?.url || '';
        if (coverUrl) console.log(`Uploaded Reel cover: ${coverUrl}`);
      }
    } catch (err) {
      console.log(`Reel cover upload skipped: ${err.message}`);
    }
  }

  const createParams = new URLSearchParams({
    media_type: 'REELS',
    video_url: publicVideoUrl,
    caption,
    share_to_feed: 'true',
    access_token: igAccessToken
  });
  if (coverUrl) {
    createParams.set('cover_url', coverUrl);
  }

  const createRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
    method: 'POST',
    body: createParams
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Instagram REELS container failed (HTTP ${createRes.status}): ${errText}`);
  }

  const createJson = await createRes.json();
  const creationId = createJson?.id;
  if (!creationId) {
    throw new Error('Instagram REELS container response missing id.');
  }

  // Video processing typically takes 15-60 seconds on Meta servers
  let finished = false;
  for (let attempt = 1; attempt <= 24; attempt++) {
    const statusRes = await fetch(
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
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }

  if (!finished) {
    throw new Error('Timed out waiting for Instagram REELS processing.');
  }

  const publishParams = new URLSearchParams({
    creation_id: creationId,
    access_token: igAccessToken
  });

  const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
    method: 'POST',
    body: publishParams
  });

  if (!publishRes.ok) {
    const errText = await publishRes.text();
    throw new Error(`Instagram REELS media_publish failed (HTTP ${publishRes.status}): ${errText}`);
  }

  console.log('Published reel to Instagram.');
}

/** Upload output/reel.mp4 as a YouTube Short via Data API v3 resumable upload. */
async function publishReelToYouTube(data, caption) {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken || !fs.existsSync(reelPath)) {
    console.log('Skipping YouTube Shorts: missing YOUTUBE_* credentials or output/reel.mp4.');
    return false;
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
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
  if (!accessToken) {
    throw new Error('YouTube OAuth token response missing access_token.');
  }

  const baseTitle = buildCleanTitleTe(data.title_te || data.headline_te || data.hook_te || 'Public Punch', 60);
  const shortTitle = `${baseTitle} #Shorts`;
  const description = `${caption}\n\n#Shorts #PublicPunch #AndhraPradesh`;
  const privacyStatus = process.env.YOUTUBE_PRIVACY_STATUS?.trim() || 'private';

  const videoBuffer = fs.readFileSync(reelPath);
  const metadata = {
    snippet: {
      title: shortTitle,
      description,
      categoryId: '25',
      defaultLanguage: 'te',
      defaultAudioLanguage: 'te'
    },
    status: {
      privacyStatus,
      selfDeclaredMadeForKids: false
    }
  };

  // Step 1: Initiate resumable upload session
  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuffer.length),
        'X-Upload-Content-Type': 'video/mp4'
      },
      body: JSON.stringify(metadata)
    }
  );

  if (!initRes.ok) {
    throw new Error(`YouTube upload init failed (HTTP ${initRes.status}): ${await initRes.text()}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube upload init response missing Location header.');
  }

  // Step 2: Upload the MP4 buffer
  const uploadRes = await fetch(uploadUrl, {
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
  const videoId = videoJson.id;
  console.log(`Published YouTube Short: https://youtube.com/shorts/${videoId} (${privacyStatus})`);

  // Attempt custom vertical cover via YouTube thumbnail API for Shorts (non-fatal if unsupported)
  if (fs.existsSync(coverPath)) {
    try {
      const thumbBuf = fs.readFileSync(coverPath);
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
        console.log(`Uploaded custom YouTube Short thumbnail for ${videoId}.`);
      } else {
        console.log(`YouTube Short custom thumbnail not applied (HTTP ${thRes.status}); channel/API default used.`);
      }
    } catch (err) {
      console.log(`YouTube Short thumbnail upload skipped: ${err.message}`);
    }
  }
  return true;
}

async function main() {
  if (process.env.PAUSE_POSTING === 'true') {
    const msg = 'Publishing paused via PAUSE_POSTING=true.';
    console.log(msg);
    await sendOpsAlert(`⏸️ Public Punch: ${msg}`);
    return;
  }

  if (!fs.existsSync(latestPath)) {
    console.log(`Skipping publish: ${latestPath} not found.`);
    return;
  }

  if (!fs.existsSync(imagePath)) {
    console.log(`Skipping publish: ${imagePath} not found.`);
    return;
  }

  const data = loadActiveGoData();
  const sampleCheck = validateNotSampleData(data);
  if (!sampleCheck.ok) {
    const msg = `Blocked publish: ${sampleCheck.reason}`;
    console.error(msg);
    await sendOpsAlert(`❌ Public Punch: ${msg}`);
    process.exit(1);
  }

  await checkInstagramTokenExpiry(10);

  const contentId = buildContentId(data);
  const state = loadPublishState(contentId);
  const caption = buildCaption(data);

  // Image card publishing commented out — posting Reels only.
  // Uncomment these two blocks to re-enable image card posting.
  // if (!state.platforms.telegram_card) {
  //   await publishToTelegram();
  //   if (process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim()) {
  //     state.platforms.telegram_card = true;
  //     savePublishState(state);
  //   }
  // } else {
  //   console.log('Skipping Telegram card: already published for this content.');
  // }
  //
  // if (!state.platforms.instagram_card) {
  //   await publishToInstagram(caption);
  //   if (process.env.IG_USER_ID?.trim() && process.env.IG_ACCESS_TOKEN?.trim() && process.env.IMGBB_API_KEY?.trim()) {
  //     state.platforms.instagram_card = true;
  //     savePublishState(state);
  //   }
  // } else {
  //   console.log('Skipping Instagram card: already published for this content.');
  // }

  let publishedAnyThisRun = false;

  if (!state.platforms.telegram_reel) {
    try {
      await publishReelToTelegram();
      if (process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim() && fs.existsSync(reelPath)) {
        state.platforms.telegram_reel = true;
        savePublishState(state);
        publishedAnyThisRun = true;
      }
    } catch (err) {
      console.log(`Reel Telegram publish skipped: ${err.message}`);
      await sendOpsAlert(`⚠️ Public Punch: Reel Telegram publish failed: ${err.message}`);
    }
  } else {
    console.log('Skipping Telegram reel: already published for this content.');
  }

  if (!state.platforms.instagram_reel) {
    let lastErr;
    let published = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await publishReelToInstagram(caption);
        if (process.env.IG_USER_ID?.trim() && process.env.IG_ACCESS_TOKEN?.trim() && fs.existsSync(reelPath)) {
          state.platforms.instagram_reel = true;
          savePublishState(state);
          published = true;
          publishedAnyThisRun = true;
        }
        break;
      } catch (err) {
        lastErr = err;
        console.log(`Reel Instagram attempt ${attempt}/2 failed: ${err.message}`);
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 10000));
        }
      }
    }
    if (!published && lastErr) {
      await sendOpsAlert(`⚠️ Public Punch: Reel Instagram publish failed after 2 attempts: ${lastErr.message}`);
    }
  } else {
    console.log('Skipping Instagram reel: already published for this content.');
  }

  if (!state.platforms.youtube_short) {
    try {
      const uploaded = await publishReelToYouTube(data, caption);
      if (uploaded) {
        state.platforms.youtube_short = true;
        savePublishState(state);
        publishedAnyThisRun = true;
      }
    } catch (err) {
      console.log(`YouTube Shorts publish skipped: ${err.message}`);
      await sendOpsAlert(`⚠️ Public Punch: YouTube Shorts publish failed: ${err.message}`);
    }
  } else {
    console.log('Skipping YouTube Short: already published for this content.');
  }

  // Advance cursors / mark fact used & log internal audit trail ONLY if at least one reel platform published
  if (publishedAnyThisRun) {
    recordAuditEntry({
      content_id: contentId,
      format: 'short_reel_9x16',
      title_te: data.title_te || data.headline_te || data.hook_te || '',
      published_at: new Date().toISOString(),
      audit_sources: data.source_url
        ? [{ label: data.source || 'Public Record', url: data.source_url, claims: data.headline_te || '' }]
        : []
    });
    commitPendingState();
  } else {
    console.log('No reel platform published in this run; leaving pending cursor/fact state untouched.');
  }
}

await main();
