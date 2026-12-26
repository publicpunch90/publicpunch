import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCaption, runPublish } from '../scripts/publish.mjs';
import { buildEpisodeFromQueuedScript } from '../scripts/lib/script_queue.mjs';
import {
  buildInstagramCaption,
  buildSearchMeta,
  buildYouTubeDescription,
  checkSearchEntry,
  loadSearchConfig,
  youtubeTagsLength
} from '../scripts/lib/search_tags.mjs';

const config = loadSearchConfig();
const scripts = ['queue', 'ready']
  .map((d) => path.resolve('content', d))
  .filter((d) => fs.existsSync(d))
  .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf-8'))));

test('every script waiting to be posted has search tags that follow the rules', () => {
  for (const s of scripts) assert.deepEqual(checkSearchEntry(s, config), [], s.id);
});

test('real captions stay inside the YouTube and Instagram limits, with credits and hashtags kept', () => {
  for (const s of scripts.filter((x) => x.type === 'short')) {
    const ep = buildEpisodeFromQueuedScript(s);
    const caption = buildCaption({
      content_id: s.id,
      series: s.series,
      title_te: s.title,
      key_lines: [...ep.chapters.map((c) => c.narration), ...(s.caption_extra || [])],
      sources: s.claims.map((c) => ({ label: c.text, url: c.source_url }))
    }, {});
    const meta = buildSearchMeta(s.id, { config });
    const ig = buildInstagramCaption(caption, meta);
    const yt = buildYouTubeDescription(caption, meta);
    assert.ok(ig.length <= 2200, `${s.id} Instagram ${ig.length}`);
    assert.equal((ig.match(/#/g) || []).length, 5, s.id);
    assert.ok(yt.length <= 5000, `${s.id} YouTube ${yt.length}`);
    assert.ok(yt.startsWith(meta.about));
    for (const text of [ig, yt]) {
      assert.ok(text.includes(s.title));
      assert.ok(text.includes('@publicpunch90'));
    }
    assert.ok(youtubeTagsLength(meta.youtubeTags) <= 500);
  }
});

test('bad tags are reported by the check and left out when posting', () => {
  const cfg = {
    ...config,
    scripts: { x: { regions: ['ap'], hashtags: ['Good', 'viral', 'two words'], about_en: 'A sentence about 777 things that is long enough to pass.', tags: ['trending video', 'TDP', 'dog bite', 'Dog bite'] } }
  };
  const problems = checkSearchEntry({ id: 'x', type: 'short', claims: [] }, cfg).join('\n');
  for (const p of ['at least 8 tags', 'Telugu script', 'repeated tag', 'spam word', 'current party name', 'number 777', '"two words"']) {
    assert.ok(problems.includes(p), p);
  }
  const meta = buildSearchMeta('x', { config: cfg });
  assert.deepEqual(meta.youtubeTags, ['dog bite', 'Andhra Pradesh', 'Telugu', 'Public Punch']);
  assert.ok(meta.youtubeHashtags.includes('#Good'));
  assert.ok(!meta.youtubeHashtags.join().includes('viral'));
});

test('a script without an entry, or a missing tags file, still gets channel tags', () => {
  assert.deepEqual(buildSearchMeta('unknown', { config }).youtubeTags, ['Telugu', 'Public Punch']);
  assert.deepEqual(buildSearchMeta('unknown', { config: {} }).youtubeHashtags, ['#Telugu', '#PublicPunch', '#Shorts']);
});

test('a long source list is shortened from the end; many tags stop at 500 characters', () => {
  const sources = Array.from({ length: 200 }, (_, i) => `• source ${i}: https://example.org/${i}`);
  const caption = ['Title', 'Body', '', 'మూలాలు:', ...sources, '', 'ఫోటో: X, CC BY 4.0', '@publicpunch90'].join('\n');
  const ig = buildInstagramCaption(caption, buildSearchMeta('avva_02_cyber', { config }));
  assert.ok(ig.length <= 2200);
  assert.ok(ig.includes('• source 0:') && !ig.includes('• source 199:') && ig.includes('CC BY 4.0'));

  const many = { ...config, scripts: { y: { tags: Array.from({ length: 80 }, (_, i) => `long search tag ${i}`) } } };
  assert.ok(youtubeTagsLength(buildSearchMeta('y', { config: many }).youtubeTags) <= 500);
});

test('publishing sends the tags to YouTube and the hashtags to Instagram', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-tags-'));
  try {
    const p = (f) => path.join(tmp, f);
    fs.writeFileSync(p('reel.mp4'), Buffer.alloc(4096, 7));
    fs.writeFileSync(p('cover.png'), Buffer.alloc(2048, 3));
    fs.writeFileSync(p('latest.json'), JSON.stringify({ content_id: 'avva_02_cyber', title_te: 'శీర్షిక', key_lines: ['లైన్'] }));
    let snippet;
    let igCaption = '';
    const ok = (json, headers = new Map()) => ({ ok: true, status: 200, headers, json: async () => json, text: async () => '' });
    const fetchFn = async (url, opts = {}) => {
      const u = String(url);
      if (u.includes('api.telegram.org')) return ok({ ok: true, result: { message_id: 1 } });
      if (u.includes('/releases/tags/')) return ok({ upload_url: 'https://uploads.github.com/a{?name}', assets: [] });
      if (u.includes('uploads.github.com')) return ok({ browser_download_url: 'https://cdn.example/reel.mp4' });
      if (u.includes('imgbb')) return ok({ data: { url: 'https://i.example/c.png' } });
      if (u.endsWith('/media')) {
        igCaption = opts.body.get('caption');
        return ok({ id: 'c1' });
      }
      if (u.includes('status_code')) return ok({ status_code: 'FINISHED' });
      if (u.endsWith('/media_publish')) return ok({ id: 'p1' });
      if (u.includes('oauth2')) return ok({ access_token: 't' });
      if (u.includes('upload/youtube/v3/videos')) {
        snippet = JSON.parse(opts.body).snippet;
        return ok({}, new Map([['location', 'https://yt.example/s']]));
      }
      return ok({ id: 'v1' });
    };
    const env = Object.fromEntries(
      ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'IG_USER_ID', 'IG_ACCESS_TOKEN', 'IMGBB_API_KEY', 'GITHUB_TOKEN', 'YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'].map((k) => [k, 'x'])
    );
    const res = await runPublish({
      paths: { coverPath: p('cover.png'), latestPath: p('latest.json'), reelPath: p('reel.mp4'), statePath: p('s.json'), pendingStatePath: p('ps.json') },
      env: { ...env, GITHUB_REPOSITORY: 'o/r' },
      fetchFn,
      sleepFn: async () => {},
      alertFn: async () => {},
      recordAuditFn: () => {},
      skipTokenCheck: true
    });
    assert.equal(res.failedPlatforms.length, 0);
    assert.ok(snippet.tags.includes('1930 helpline') && snippet.tags.includes('సైబర్ మోసం'));
    assert.ok(snippet.description.endsWith('#Shorts') && snippet.description.includes('#CyberFraud'));
    assert.ok(igCaption.endsWith('#CyberFraud #CyberCrime #1930Helpline #AndhraPradesh #PublicPunch'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
