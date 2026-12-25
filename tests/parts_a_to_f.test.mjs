import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildCaption, runPublish } from '../scripts/publish.mjs';
import {
  extractTextFromPdfBuffer,
  isPermanentFailure,
  resolveMyView,
  sourceSupportsClaim,
  validateQueueSchema
} from '../scripts/lib/script_queue.mjs';
import { checkSharedNeutralityPolicy, evaluateDerivedFormula, validateDerivedClaim } from '../scripts/lib/policy_rules.mjs';
import { buildAvvaEpisode, calculateAvvaConversion, loadAvvaConfig, validateAvvaScript } from '../scripts/lib/avva_lekka.mjs';
import { selectBgmTrack } from '../scripts/lib/bgm.mjs';
import { buildSceneData, rankScenesForChapter, validateSceneData } from '../scripts/lib/scene_selector.mjs';
import { assertAllScenesHaveAudio, normalizeClipLoudness, synthesizeSpeakerConsistent } from '../scripts/lib/voice_engine.mjs';

function makeFakeFetch({ failInstagramOnce = false, failAll = false } = {}) {
  const hits = { telegram: 0, igCreate: 0, igPublish: 0, igCoverUrl: '', ytInit: 0, ytPut: 0, imgbb: 0, ghUpload: 0 };
  let igAttempts = 0;

  const fetchFn = async (url, opts = {}) => {
    const u = String(url);
    if (failAll) return { ok: false, status: 503, text: async () => 'down', json: async () => ({}), headers: new Map() };

    if (u.includes('api.telegram.org') && u.includes('sendVideo')) {
      hits.telegram++;
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 101 } }) };
    }
    if (u.includes('api.github.com') && u.includes('/releases/tags/latest-reel')) {
      return { ok: true, status: 200, json: async () => ({ upload_url: 'https://uploads.github.com/asset{?name}', assets: [] }) };
    }
    if (u.includes('uploads.github.com')) {
      hits.ghUpload++;
      return { ok: true, status: 201, json: async () => ({ browser_download_url: 'https://cdn.example/reel.mp4' }) };
    }
    if (u.includes('api.imgbb.com/1/upload')) {
      hits.imgbb++;
      return { ok: true, status: 200, json: async () => ({ data: { url: 'https://i.imgbb.example/cover.png' } }) };
    }
    if (u.includes('graph.facebook.com') && u.endsWith('/media')) {
      hits.igCreate++;
      const bodyStr = opts.body?.toString?.() || '';
      const m = bodyStr.match(/cover_url=([^&]+)/);
      if (m) hits.igCoverUrl = decodeURIComponent(m[1]);
      if (failInstagramOnce && ++igAttempts <= 2) {
        return { ok: false, status: 500, text: async () => 'ig down' };
      }
      return { ok: true, status: 200, json: async () => ({ id: 'ig_cont_1' }) };
    }
    if (u.includes('graph.facebook.com') && u.includes('status_code')) {
      return { ok: true, status: 200, json: async () => ({ status_code: 'FINISHED' }) };
    }
    if (u.includes('graph.facebook.com') && u.endsWith('/media_publish')) {
      hits.igPublish++;
      return { ok: true, status: 200, json: async () => ({ id: 'ig_post_555' }) };
    }
    if (u.includes('oauth2.googleapis.com/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'yt_tok' }) };
    }
    if (u.includes('googleapis.com/upload/youtube/v3/videos') && opts.method === 'POST') {
      hits.ytInit++;
      return { ok: true, status: 200, headers: new Map([['location', 'https://yt.upload.example/session1']]), json: async () => ({}) };
    }
    if (u.includes('yt.upload.example/session1')) {
      hits.ytPut++;
      return { ok: true, status: 200, json: async () => ({ id: 'yt_vid_999' }) };
    }
    if (u.includes('thumbnails/set')) {
      return { ok: true, status: 200, json: async () => ({}) };
    }
    throw new Error(`Unexpected fetch URL in fake API test: ${u}`);
  };
  return { fetchFn, hits };
}

test('Part A: full publish run posts to Telegram, Instagram (with cover_url), and YouTube WITHOUT card.png, retries only failed platform, and alerts when nothing posts', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-pub-'));
  try {
    const latestPath = path.join(tmp, 'latest_go.json');
    const reelPath = path.join(tmp, 'reel.mp4');
    const coverPath = path.join(tmp, 'cover.png');
    const statePath = path.join(tmp, 'publish_state.json');
    const pendingStatePath = path.join(tmp, 'pending_state.json');
    // Note: NO card.png created!
    fs.writeFileSync(reelPath, Buffer.alloc(4096, 7));
    fs.writeFileSync(coverPath, Buffer.alloc(2048, 3));
    fs.writeFileSync(latestPath, JSON.stringify({
      content_id: 'pub_test_1',
      title_te: 'శీర్షిక పరీక్ష',
      key_lines: ['ముఖ్య పాయింట్ 1', 'ముఖ్య పాయింట్ 2'],
      closing_question: 'మీ అభిప్రాయం ఏమిటి?',
      sources: [{ label: 'SERP', url: 'https://sspensions.ap.gov.in/' }],
      badge: 'avva_lekka'
    }));

    const env = {
      TELEGRAM_BOT_TOKEN: 't',
      TELEGRAM_CHAT_ID: 'c',
      IG_USER_ID: 'ig',
      IG_ACCESS_TOKEN: 'tok',
      IMGBB_API_KEY: 'im',
      GITHUB_TOKEN: 'gh',
      GITHUB_REPOSITORY: 'owner/repo',
      YOUTUBE_CLIENT_ID: 'yc',
      YOUTUBE_CLIENT_SECRET: 'ys',
      YOUTUBE_REFRESH_TOKEN: 'yr',
      INCLUDE_DESCRIPTION_SOURCES: 'true'
    };

    // 1. Caption includes title, ALL key lines, question, and sources
    const cap = buildCaption(JSON.parse(fs.readFileSync(latestPath, 'utf-8')), env);
    assert.ok(cap.includes('శీర్షిక పరీక్ష'));
    assert.ok(cap.includes('ముఖ్య పాయింట్ 1'));
    assert.ok(cap.includes('ముఖ్య పాయింట్ 2'));
    assert.ok(cap.includes('మీ అభిప్రాయం ఏమిటి?'));
    assert.ok(cap.includes('https://sspensions.ap.gov.in/'));

    // 2. Partial failure: TG & YT succeed, IG fails -> state saved per platform
    const fake1 = makeFakeFetch({ failInstagramOnce: true });
    const alerts1 = [];
    const audits = [];
    const r1 = await runPublish({
      paths: { coverPath, latestPath, reelPath, statePath, pendingStatePath },
      env,
      fetchFn: fake1.fetchFn,
      sleepFn: async () => {},
      alertFn: async (m) => alerts1.push(m),
      recordAuditFn: (e) => audits.push(e),
      skipTokenCheck: true
    });
    assert.equal(r1.ok, true);
    assert.deepEqual(r1.postedPlatforms.sort(), ['telegram_reel', 'youtube_short']);
    assert.equal(r1.failedPlatforms[0].platform, 'instagram_reel');
    assert.equal(audits.length, 1);

    // 3. Second run retries ONLY Instagram (TG & YT hit count stays 0!)
    const fake2 = makeFakeFetch();
    const r2 = await runPublish({
      paths: { coverPath, latestPath, reelPath, statePath, pendingStatePath },
      env,
      fetchFn: fake2.fetchFn,
      sleepFn: async () => {},
      alertFn: async () => {},
      recordAuditFn: () => {},
      skipTokenCheck: true
    });
    assert.equal(r2.ok, true);
    assert.deepEqual(r2.postedPlatforms, ['instagram_reel']);
    assert.equal(fake2.hits.telegram, 0);
    assert.equal(fake2.hits.ytPut, 0);
    assert.equal(fake2.hits.igPublish, 1);
    assert.equal(fake2.hits.igCoverUrl, 'https://i.imgbb.example/cover.png');

    // 4. Clean run confirms ALL THREE platforms receive a post
    fs.rmSync(statePath, { force: true });
    const fake3 = makeFakeFetch();
    const r3 = await runPublish({
      paths: { coverPath, latestPath, reelPath, statePath, pendingStatePath },
      env,
      fetchFn: fake3.fetchFn,
      sleepFn: async () => {},
      alertFn: async () => {},
      recordAuditFn: () => {},
      skipTokenCheck: true
    });
    assert.equal(r3.ok, true);
    assert.equal(fake3.hits.telegram, 1);
    assert.equal(fake3.hits.igPublish, 1);
    assert.equal(fake3.hits.ytPut, 1);

    // 5. All fail -> returns ok: false and sends alert
    fs.rmSync(statePath, { force: true });
    const fakeFail = makeFakeFetch({ failAll: true });
    const failAlerts = [];
    const rFail = await runPublish({
      paths: { coverPath, latestPath, reelPath, statePath, pendingStatePath },
      env,
      fetchFn: fakeFail.fetchFn,
      sleepFn: async () => {},
      alertFn: async (m) => failAlerts.push(m),
      recordAuditFn: () => {},
      skipTokenCheck: true
    });
    assert.equal(rFail.ok, false);
    assert.ok(failAlerts.some((m) => m.includes('No platform confirmed')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Part B: failure classification, shared accusation rule allowing దొంగ పోలీసు, derived claims, proximity+PDF, and topic my_views', () => {
  assert.equal(isPermanentFailure('schema'), true);
  assert.equal(isPermanentFailure('policy'), true);
  assert.equal(isPermanentFailure('source_mismatch'), true);
  assert.equal(isPermanentFailure('sources_network'), false);
  assert.equal(isPermanentFailure('ai_unavailable'), false);
  assert.equal(isPermanentFailure('voice'), false);
  assert.equal(isPermanentFailure('render'), false);

  assert.equal(checkSharedNeutralityPolicy('చిన్నప్పుడు ఆడిన దొంగ పోలీసు ఆట.').ok, true);
  assert.equal(checkSharedNeutralityPolicy('రమేష్ కుమార్ ఒక దొంగ.', { namedEntities: ['రమేష్ కుమార్'] }).ok, false);
  assert.equal(checkSharedNeutralityPolicy('ఆ మంత్రి అవినీతిపరుడు.').ok, false);
  assert.equal(checkSharedNeutralityPolicy('TDP is corrupt').ok, false);

  assert.equal(evaluateDerivedFormula('a / b', { a: 400000, b: 4000 }), 100);
  assert.equal(validateDerivedClaim({ type: 'derived', formula: 'a / b', inputs: { a: 10, b: 3 }, rounding: 'to1', value: 3.3 }).ok, true);
  assert.equal(validateDerivedClaim({ type: 'derived', formula: 'a / b', inputs: { a: 10, b: 3 }, rounding: 'exact', value: 9 }).ok, false);

  // Proximity: number alone NEVER passes; far-apart context fails; close passes
  assert.equal(sourceSupportsClaim('Just random page text with 10 somewhere.', { text: '', value: '10', source_quote: '' }), false);
  const farText = 'RTI application deadline ' + 'x '.repeat(300) + ' 30 days later.';
  assert.equal(sourceSupportsClaim(farText, { text: 'RTI application deadline', value: '30', source_quote: 'RTI application 30' }), false);
  assert.equal(sourceSupportsClaim('Standard RTI application fee is Rs. 10 per request.', { text: 'RTI application fee', value: '10', source_quote: 'Rs. 10' }), true);

  // PDF literal text extraction
  const fakePdf = Buffer.from('%PDF-1.4\n(RTI application fee is Rs. 10 only)\n%%EOF', 'latin1');
  assert.ok(extractTextFromPdfBuffer(fakePdf).includes('Rs. 10'));

  // Topic match on my_views.json
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-mv-topic-'));
  try {
    const mv = path.join(tmp, 'my_views.json');
    fs.writeFileSync(mv, JSON.stringify([{ id: 'scam', text: 'నా సలహా ఒక్కటే.' }]));
    const matched = resolveMyView('some_unique_script_id', { topic: 'scam', myViewsPath: mv, voiceDir: tmp });
    assert.equal(matched.mode, 'text_line');
    assert.equal(matched.text, 'నా సలహా ఒక్కటే.');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Part C: Avva dialogue queue order, unknown setting rejected, no default lines, serious mood enforced', () => {
  const cfg = loadAvvaConfig();
  assert.equal(validateAvvaScript({ series: 'avva_lekka', setting: 'mars_base', dialogue: [{ speaker: 'avva', line: 'x' }] }, cfg).ok, false);

  const deathBad = {
    series: 'avva_adigindi',
    setting: 'roadside',
    title: 'రోడ్డు ప్రమాద మరణాలు',
    mood: 'normal',
    dialogue: [{ speaker: 'avva', line: 'ప్రమాద మరణాలపై సమాధానం కావాలి.', expression: 'laughing' }]
  };
  assert.equal(validateAvvaScript(deathBad, cfg).ok, false);

  const deathGood = {
    series: 'avva_adigindi',
    setting: 'roadside',
    title: 'రోడ్డు ప్రమాద మరణాలు',
    mood: 'serious',
    dialogue: [
      { speaker: 'narrator', line: 'ప్రమాద మరణాలపై స్పష్టమైన నివేదిక అవసరం.', scene: 'character_talking' },
      { speaker: 'avva', line: 'ప్రమాదం జరగకముందే భద్రతా పనులు చేయాలి.', expression: 'sad', scene: 'avva_punchline' }
    ]
  };
  assert.equal(validateAvvaScript(deathGood, cfg).ok, true);
  assert.equal(selectBgmTrack({ mood: 'serious', title_te: 'రోడ్డు ప్రమాదం' }).volume, 0.09);

  const conv = calculateAvvaConversion(400000, { unitAmount: 4000 });
  const dlgLekka = buildAvvaEpisode({
    id: 'dlg_1',
    series: 'avva_lekka',
    setting: 'home',
    title: 'లెక్క',
    avva_conversion: conv,
    dialogue: [
      { speaker: 'narrator', line: 'మొత్తం ₹4,00,000.', scene: 'big_number', on_screen_text: '₹4,00,000' },
      { speaker: 'avva', line: 'ఇది ఎంత అవుతుంది?', scene: 'avva_reaction', expression: 'doubtful' },
      { speaker: 'avva', line: 'ఇప్పుడు అర్థమైంది!', scene: 'avva_punchline', expression: 'proud' }
    ]
  }, { config: cfg });
  assert.ok(dlgLekka.chapters.some((c) => c.scene === 'avva_slate'), 'avva_lekka must include avva_slate');
  assert.equal(validateQueueSchema({
    id: 'q_avva', type: 'short', format: 'avva_adigindi', title: 'T', thumbnail_text: 'TT',
    series: 'avva_adigindi', setting: 'school', mood: 'normal',
    dialogue: [{ speaker: 'avva', line: 'పాఠశాల వివరాలు చూపాలి.', expression: 'doubtful', scene: 'avva_reaction' }],
    claims: [{ type: 'derived', text: '10', formula: '5 + 5', inputs: {}, value: 10 }]
  }).ok, false); // derived missing inputs rejected
});

test('Part D & E: strict no-placeholder scene data, coins only for money, no text squeezing, 4.5:1 contrast & frame-0 hook', () => {
  assert.equal(validateSceneData('bar_race', buildSceneData('bar_race', { bullets: ['A', 'B'] })).ok, false);
  assert.equal(validateSceneData('timeline', buildSceneData('timeline', { bullets: ['A', 'B'] })).ok, false);
  assert.equal(validateSceneData('people_grid', buildSceneData('people_grid', { title: 'x' })).ok, false);
  assert.equal(validateSceneData('step_by_step', { steps: [{ title: 'only one' }] }).ok, false);

  const nonMoneyRank = rankScenesForChapter({ title: 'రోడ్డు భద్రత 30 రోజులు', stat_value: '30', stat_sub: 'రోజులు' });
  assert.equal(nonMoneyRank.includes('coin_counter'), false);

  const bigNum = buildSceneData('big_number', { stat_value: '30 రోజులు', narration: 'ఇది చాలా పొడవైన వాక్యం ఇక్కడ కనిపించకూడదు.' });
  assert.equal(bigNum.subtitle, '');

  const coreSrc = fs.readFileSync('templates/animated/parts/core.js', 'utf-8');
  assert.equal(/fillText\([^)]*,\s*maxW\s*\)/.test(coreSrc), false, 'fillText must never squeeze text with maxWidth');
  assert.ok(coreSrc.includes('contrastRatio'));
  assert.ok(coreSrc.includes('pickContrastColor'));
  assert.ok(coreSrc.includes('Math.max(0.88'));
});

test('Part F: single-engine per speaker restart on partial Gemini failure, cache reuse, loudness match, and no partly silent videos', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-voice-'));
  try {
    const cacheDir = path.join(tmp, 'cache');
    const outDir = path.join(tmp, 'out');
    let primaryCalls = 0;
    let backupCalls = 0;

    const makeWav = (out, freq) => {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=0.4`, '-ar', '24000', '-ac', '1', out]);
      return out;
    };

    // Gemini fails on line 2 -> ALL lines must redo with backup edge-tts!
    const res = await synthesizeSpeakerConsistent({
      speaker: 'avva',
      voiceLabel: 'Aoede',
      lines: [{ key: 'l1', text: 'మొదటి మాట' }, { key: 'l2', text: 'రెండవ మాట' }],
      outDir,
      cacheDir,
      primaryEngine: async (_t, out) => (++primaryCalls === 2 ? null : makeWav(out, 440)),
      backupEngine: async (_t, out) => { backupCalls++; return makeWav(out, 520); }
    });
    assert.equal(res.ok, true);
    assert.equal(res.engineUsed, 'edge-tts');
    assert.equal(res.switchedToBackup, true);
    assert.equal(res.clips.length, 2);
    assert.ok(res.clips.every((c) => c.engine === 'edge-tts'));
    assert.equal(backupCalls, 2);

    // Retry uses cache (0 extra backup calls!)
    const res2 = await synthesizeSpeakerConsistent({
      speaker: 'avva',
      voiceLabel: 'Aoede',
      lines: [{ key: 'l1', text: 'మొదటి మాట' }, { key: 'l2', text: 'రెండవ మాట' }],
      outDir,
      cacheDir,
      primaryEngine: async () => null,
      backupEngine: async () => { backupCalls++; return null; }
    });
    assert.equal(res2.ok, true);
    assert.ok(res2.clips.every((c) => c.fromCache === true));
    assert.equal(backupCalls, 2);

    // Full audio guard rejects partly silent video
    assert.equal(assertAllScenesHaveAudio([{ path: res.clips[0].audioPath }, { path: null }], { silentMode: false }).ok, false);
    assert.equal(assertAllScenesHaveAudio([{ path: res.clips[0].audioPath }, { path: null }], { silentMode: true }).ok, true);

    // Loudness normalizer runs cleanly
    const normOut = path.join(tmp, 'norm.wav');
    normalizeClipLoudness(res.clips[0].audioPath, normOut, { ffmpegBin: 'ffmpeg' });
    assert.ok(fs.existsSync(normOut) && fs.statSync(normOut).size > 200);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
