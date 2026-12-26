import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/** Load KEY=VALUE pairs from .env if present (without overriding existing env vars). */
function loadDotEnv() {
  const envPath = path.resolve('.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eqIdx = line.indexOf('=');
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
const redirectUri = 'http://localhost:3456/callback';
// upload: publish videos. readonly + analytics: let "npm run engine -- learn" read this channel's own numbers.
const scope = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl', // needed to add subtitles
  'https://www.googleapis.com/auth/yt-analytics.readonly'
].join(' ');

if (!clientId || !clientSecret) {
  console.error('Error: Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in env or .env first.');
  process.exit(1);
}

const authUrl =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope,
    access_type: 'offline',
    prompt: 'consent'
  }).toString();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost:3456');
  if (url.pathname !== '/callback') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const code = url.searchParams.get('code');
  const errParam = url.searchParams.get('error');
  if (errParam || !code) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end(`OAuth error: ${errParam || 'missing code'}`);
    server.close();
    process.exit(1);
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      })
    });

    const data = await tokenRes.json();
    if (!tokenRes.ok || !data.refresh_token) {
      throw new Error(
        `Token exchange failed (HTTP ${tokenRes.status}): ${JSON.stringify(data)}`
      );
    }

    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Success! You can close this tab and copy YOUTUBE_REFRESH_TOKEN from your terminal.');

    console.log('\n========================================');
    console.log('YOUTUBE_REFRESH_TOKEN:');
    console.log(data.refresh_token);
    console.log('========================================\n');
    console.log('Add this as a GitHub Actions Secret named YOUTUBE_REFRESH_TOKEN.');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(err.message);
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

server.listen(3456, () => {
  console.log('\n1. Open this URL in your browser and approve YouTube upload access:\n');
  console.log(authUrl);
  console.log('\n2. Waiting for callback on http://localhost:3456/callback ...\n');
});
