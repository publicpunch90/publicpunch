import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateQueueSchema,
  loadQueuedScripts,
  loadQueueState,
  markPlatformPosted,
  markScriptSkipped,
  isScriptFullyPosted,
  resolveMyView,
  checkClaimsGroundScript,
  verifyClaimSources,
  runAiFactCheck,
  checkScriptPolicy,
  verifyRenderedMedia,
  getEligibleCandidates,
  daysOfContentRemaining,
  buildEpisodeFromQueuedScript
} from '../scripts/lib/script_queue.mjs';

test('example script content/examples/example_rti_rights.json passes schema and claim checks and is never in live queue', () => {
  const examples = loadQueuedScripts(path.resolve('content/examples'));
  const example = examples.find((s) => s.id === 'example_rti_rights_ap');
  assert.ok(example, 'Example script missing from content/examples');
  assert.equal(validateQueueSchema(example).ok, true);
  assert.equal(checkClaimsGroundScript(example).ok, true);

  const liveQueue = loadQueuedScripts(path.resolve('content/queue'));
  assert.equal(liveQueue.some((s) => s.id === 'example_rti_rights_ap'), false, 'Example script must not live in content/queue');
});

test('claim grounding blocks unmatched numbers, dates, and proper names', () => {
  const badScript = {
    id: 'bad_claims',
    type: 'long',
    format: 'explainer',
    title: 'New grant of ₹500 crore announced on 2026-12-01 by Ramesh Kumar',
    thumbnail_text: '₹500 crore update',
    scenes: [{ narration: 'Grant announced with 99% budget.', on_screen_text: '₹500 crore' }],
    claims: [
      {
        text: 'Grant announced',
        value: '200',
        source_url: 'https://example.gov.in/doc',
        source_quote: 'Grant of 200 crore'
      }
    ]
  };
  const res = checkClaimsGroundScript(badScript);
  assert.equal(res.ok, false);
  assert.ok(res.unmatchedNumbers.includes('500'));
  assert.ok(res.unmatchedNumbers.includes('99'));
  assert.ok(res.unmatchedDates.includes('2026-12-01'));
  assert.ok(res.unmatchedNames.includes('Ramesh Kumar'));
});

test('source URL verifier retries unreachable primary and falls back to second working source', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (url.includes('primary-down')) {
      return { ok: false, status: 503, text: async () => '' };
    }
    return {
      ok: true,
      status: 200,
      text: async () => '<html><body>The official RTI application fee is Rs. 10 and deadline is 30 days.</body></html>'
    };
  };

  // Fails when primary fails and no backup exists
  const failRes = await verifyClaimSources(
    [{ text: 'Fee', value: '10', source_url: 'https://primary-down.example/a', source_quote: 'Rs. 10' }],
    { fetchFn: mockFetch, retries: 1, timeoutMs: 2000 }
  );
  assert.equal(failRes.ok, false);
  assert.equal(calls.filter((u) => u.includes('primary-down')).length, 2); // initial + 1 retry

  // Succeeds when second working source confirms the claim
  const okRes = await verifyClaimSources(
    [
      {
        text: 'Fee',
        value: '10',
        source_url: 'https://primary-down.example/a',
        source_quote: 'Rs. 10',
        backup_source_url: 'https://backup.example/b',
        backup_source_quote: 'Rs. 10'
      }
    ],
    { fetchFn: mockFetch, retries: 1, timeoutMs: 2000 }
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.results[0].fallbackUsed, true);
  assert.equal(okRes.results[0].usedUrl, 'https://backup.example/b');

  // Fails when fetched source does NOT support the claim
  const mismatchRes = await verifyClaimSources(
    [{ text: 'Fee', value: '999', source_url: 'https://backup.example/b', source_quote: 'Rs. 999' }],
    { fetchFn: mockFetch, retries: 0, timeoutMs: 2000 }
  );
  assert.equal(mismatchRes.ok, false);
});

test('separate AI fact check compares script strictly against sources and returns PASS/FAIL', async () => {
  const script = {
    title: 'RTI fee ₹10',
    thumbnail_text: '₹10',
    scenes: [{ narration: 'Standard fee is ₹10.', on_screen_text: '₹10' }]
  };
  const mockPassFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: 'PASS', issues: [] }) }] } }]
    })
  });
  const pass = await runAiFactCheck(script, [{ url: 'https://a.gov.in', excerpt: 'Fee is Rs. 10.' }], {
    apiKey: 'fake-key',
    fetchFn: mockPassFetch
  });
  assert.equal(pass.ok, true);
  assert.equal(pass.verdict, 'PASS');

  const mockFailFetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: 'FAIL', issues: ['₹10 unsupported'] }) }] } }]
    })
  });
  const fail = await runAiFactCheck(script, [{ url: 'https://a.gov.in', excerpt: 'Fee is Rs. 50.' }], {
    apiKey: 'fake-key',
    fetchFn: mockFailFetch
  });
  assert.equal(fail.ok, false);
  assert.equal(fail.verdict, 'FAIL');
});

test('AI fact check receives the passage behind every claim, even near the end of a long article', async () => {
  const page = `<p>Fraudsters swindle ₹815 crore. ${'Unrelated story text. '.repeat(220)}</p>
    <p>Total Amount Lost ₹815 crore Amount Recovered ₹3 crore Amount Frozen in Fraud Accounts ₹98 crore</p>
    <p>${'Footer text. '.repeat(100)} Helpline number for cyber fraud is 1,930.</p>`;
  const url = 'https://news.example/a';
  const claims = [
    { text: 'recovered', value: '3', source_url: url, source_quote: 'Amount Recovered ₹3 crore' },
    { text: 'frozen', value: '98', source_url: url, source_quote: 'Amount Frozen in Fraud Accounts ₹98 crore' },
    { text: 'helpline', value: '1930', source_url: url, source_quote: '', context_keywords: ['helpline', 'cyber'] }
  ];
  const src = await verifyClaimSources(claims, {
    fetchFn: async () => ({ ok: true, status: 200, headers: { get: () => 'text/html' }, text: async () => page })
  });
  assert.equal(src.ok, true);

  let prompt = '';
  await runAiFactCheck({ title: 't', scenes: [] }, src.fetchedSources, {
    apiKey: 'fake-key',
    fetchFn: async (_url, opts) => {
      prompt = JSON.parse(opts.body).contents[0].parts[0].text;
      return { ok: false };
    }
  });
  const sources = prompt.split('SOURCE ').slice(1);
  assert.equal(sources.length, 3);
  assert.match(sources[0], /Amount Recovered ₹3 crore/);
  assert.match(sources[1], /Amount Frozen in Fraud Accounts ₹98 crore/);
  assert.match(sources[2], /Helpline number for cyber fraud is 1,930/);
});

test('AI fact check prompt accepts support from any one source and shows verified calculations', async () => {
  let prompt = '';
  const script = {
    title: 't',
    scenes: [{ narration: 'రోజుకు సుమారు 80 కోట్లు' }],
    claims: [{ type: 'derived', text: 'రోజుకు సుమారు ₹80 కోట్లు.', formula: 'y/365', inputs: { y: 29042 }, value: 80 }],
    assumptions: [{ key: 'days', value: 350, label: 'to 16 Dec' }]
  };
  await runAiFactCheck(script, [{ url: 'https://a', excerpt: 'A' }, { url: 'https://b', excerpt: 'B' }], {
    apiKey: 'fake-key',
    fetchFn: async (_url, opts) => {
      prompt = JSON.parse(opts.body).contents[0].parts[0].text;
      return { ok: false };
    }
  });
  assert.match(prompt, /supported if ANY ONE source supports it/);
  assert.match(prompt, /Mark FAIL if any number, date, name, or factual claim/);
  assert.match(prompt, /still needs support, even inside a joke/);
  assert.match(prompt, /VERIFIED CALCULATIONS:\n- రోజుకు సుమారు ₹80 కోట్లు\. \[y\/365; \{"y":29042\}; result 80\]\n- days = 350/);
});

test('policy blocks expired scripts, party opinions, accusations, and >30% similarity to last 20', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const expired = {
    id: 'exp1',
    title: 'Old update',
    thumbnail_text: 'Old',
    expires_on: '2026-12-01',
    scenes: [{ narration: 'This update expired long ago.', on_screen_text: '' }]
  };
  assert.equal(checkScriptPolicy(expired, [], { now }).ok, false);

  const partisan = {
    id: 'p1',
    title: 'Election note',
    thumbnail_text: 'Vote',
    scenes: [{ narration: 'TDP is better than YSRCP so vote for them.', on_screen_text: '' }]
  };
  assert.equal(checkScriptPolicy(partisan, [], { now }).ok, false);

  const accusation = {
    id: 'a1',
    title: 'Claim',
    thumbnail_text: 'Claim',
    scenes: [{ narration: 'The minister is corrupt and took a bribe.', on_screen_text: '' }]
  };
  assert.equal(checkScriptPolicy(accusation, [], { now }).ok, false);

  const repeatedText = 'First verified civic fact sentence one. Second verified civic fact sentence two. Third verified civic fact sentence three.';
  const simScript = {
    id: 's_new',
    title: 'Repeated script',
    thumbnail_text: 'Repeat',
    scenes: [{ narration: repeatedText, on_screen_text: '' }]
  };
  const history = [{ content_id: 's_old', script_text: repeatedText }];
  assert.equal(checkScriptPolicy(simScript, history, { now }).ok, false);
});

test('post-render QA catches missing slides, blank small slides, and text overflows', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-qa-'));
  try {
    const tinyPng = path.join(tmpDir, 'blank.png');
    fs.writeFileSync(tinyPng, Buffer.alloc(120, 0));
    const blankRes = verifyRenderedMedia({ slidePaths: [tinyPng] });
    assert.equal(blankRes.ok, false);

    const goodPng = path.join(tmpDir, 'good.png');
    fs.writeFileSync(goodPng, Buffer.alloc(12000, 1));
    const overflowRes = verifyRenderedMedia({
      slidePaths: [goodPng],
      fitReport: { overflows: [{ slide: 1, selector: '#chapter_title', bottom: 1120 }] }
    });
    assert.equal(overflowRes.ok, false);

    const okRes = verifyRenderedMedia({
      slidePaths: [goodPng],
      fitReport: { overflows: [] }
    });
    assert.equal(okRes.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MY VIEW prefers voice MP3, then verbatim data/my_views.json, otherwise omits scene without blocking', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-mv-'));
  const voiceDir = path.join(tmpDir, 'voice');
  const viewsPath = path.join(tmpDir, 'my_views.json');
  fs.mkdirSync(voiceDir, { recursive: true });
  try {
    const baseScript = {
      id: 'mv_demo',
      type: 'long',
      format: 'qa',
      title: 'T',
      thumbnail_text: 'Thumb',
      scenes: [{ narration: 'Original queued narration untouched.', on_screen_text: 'Text' }],
      claims: [{ text: 'C', value: '1', source_url: 'https://a.gov.in' }]
    };

    // 1. Neither exists -> omitted, never blocks
    const none = resolveMyView('mv_demo', { voiceDir, myViewsPath: viewsPath });
    assert.equal(none.mode, 'none');
    const epNone = buildEpisodeFromQueuedScript(baseScript, { myView: none });
    assert.equal(epNone.chapters.length, 1);
    assert.equal(epNone.chapters[0].narration, 'Original queued narration untouched.');

    // 2. my_views.json exists -> verbatim scene added
    fs.writeFileSync(viewsPath, JSON.stringify([{ id: 'mv_demo', text: 'నా నిజమైన మాట ఇది.' }]));
    const txt = resolveMyView('mv_demo', { voiceDir, myViewsPath: viewsPath });
    assert.equal(txt.mode, 'text_line');
    const epTxt = buildEpisodeFromQueuedScript(baseScript, { myView: txt });
    assert.equal(epTxt.chapters.length, 2);
    assert.equal(epTxt.chapters[1].narration, 'నా నిజమైన మాట ఇది.');

    // 3. voice MP3 exists -> overrides text line
    const mp3 = path.join(voiceDir, 'mv_demo.mp3');
    fs.writeFileSync(mp3, Buffer.from('mp3'));
    const vf = resolveMyView('mv_demo', { voiceDir, myViewsPath: viewsPath });
    assert.equal(vf.mode, 'voice_file');
    assert.equal(vf.voicePath, mp3);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('queue selection supports evergreen fallback, per-platform state, and <7 day low-stock alert', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-qstate-'));
  const statePath = path.join(tmpDir, 'queue_state.json');
  try {
    const now = new Date('2026-12-25T10:00:00Z');
    const scripts = [
      { id: 'dated_due', type: 'short', publish_date: '2026-12-25', evergreen: false },
      { id: 'ev_1', type: 'short', evergreen: true },
      { id: 'expired_1', type: 'short', expires_on: '2026-12-01', evergreen: true },
      { id: 'long_1', type: 'long', evergreen: true }
    ];
    let state = loadQueueState(statePath);
    const cands = getEligibleCandidates(scripts, state, { type: 'short', now });
    assert.deepEqual(cands.map((c) => c.id), ['dated_due', 'ev_1']);

    // Skip dated_due -> falls back to ev_1 automatically
    state = markScriptSkipped(state, 'dated_due', 'source failed', statePath);
    const fallback = getEligibleCandidates(scripts, state, { type: 'short', now });
    assert.deepEqual(fallback.map((c) => c.id), ['ev_1']);

    // Per-platform state prevents double posting
    state = markPlatformPosted(state, 'ev_1', 'telegram_reel', {}, statePath);
    assert.equal(isScriptFullyPosted(state, 'ev_1', ['telegram_reel', 'instagram_reel']), false);
    state = markPlatformPosted(state, 'ev_1', 'instagram_reel', {}, statePath);
    assert.equal(isScriptFullyPosted(state, 'ev_1', ['telegram_reel', 'instagram_reel']), true);

    // Low stock (<7 days) detection
    const stock = daysOfContentRemaining(scripts, state, { now, thresholdDays: 7 });
    assert.equal(stock.lowStock, true);
    assert.ok(stock.shortDays < 7);
    // One long video a week: a single long script is exactly 7 days of stock.
    assert.equal(stock.longDays, 7);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GitHub Actions publish.yml uses ONLY Saturday 7 PM IST long and daily Short schedules', () => {
  const yml = fs.readFileSync('.github/workflows/publish.yml', 'utf-8');
  assert.ok(yml.includes("cron: '30 13 * * 6'"));
  assert.equal(yml.includes("cron: '30 13 * * 2,6'"), false);
  assert.ok(yml.includes("cron: '30 14 * * *'"));
  assert.equal(yml.includes("cron: '30 7 * * *'"), false);
  assert.equal(yml.includes("cron: '30 12 * * *'"), false);
  assert.equal(yml.includes("cron: '30 22 * * 6'"), false);
  assert.equal(yml.includes("cron: '30 13 * * 4'"), false);
  assert.equal(yml.includes("cron: '30 5 * * 0'"), false);
  assert.ok(yml.includes('PAUSE_POSTING'));
  assert.ok(yml.includes('data/queue_state.json'));
});
