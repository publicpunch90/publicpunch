import fs from 'node:fs';
import path from 'node:path';

const latestPath = path.resolve('data/latest_go.json');
const samplePath = path.resolve('data/sample_data.json');
const imagePath = path.resolve('output/card.png');

/** Load the active GO JSON (latest_go.json if present, else sample_data.json). */
function loadActiveGoData() {
  const dataPath = fs.existsSync(latestPath) ? latestPath : samplePath;
  return JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
}

/** Format a Telugu-only engaging caption from the active JSON. */
function buildCaption(data) {
  const parts = [
    data.hook_te || 'మీకు తెలుసా?',
    [data.badge_te || data.badge, data.date_te || data.date].filter(Boolean).join(' • '),
    data.amount_display_te || data.amount_display
      ? `మొత్తం: ${data.amount_display_te || data.amount_display}`
      : '',
    data.sub_stat_te || '',
    '',
    data.headline_te || data.headline_en || '',
    data.summary_te || data.summary_en || '',
    '',
    data.go_number_te || data.go_number || '',
    data.department_te || data.department || '',
    data.source_url ? `ఆధారం: ${data.source_url}` : `ఆధారం: ${data.source || 'goir.ap.gov.in'}`,
    data.disclaimer_te || data.disclaimer || ''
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

async function main() {
  if (!fs.existsSync(imagePath)) {
    console.log(`Skipping publish: ${imagePath} not found.`);
    return;
  }

  const data = loadActiveGoData();
  const caption = buildCaption(data);

  await publishToTelegram();
  await publishToInstagram(caption);
}

await main();
