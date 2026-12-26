import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  ALL_SCENES,
  assignScenesForEpisode,
  checkSceneDataNumbersGrounded,
  validateSceneData
} from '../scripts/lib/scene_selector.mjs';
import {
  estimateSentenceTimings,
  generateSentenceTimedAudio,
  probeDurationWithFfprobe,
  splitTeluguSentences
} from '../scripts/lib/sentence_timing.mjs';
import {
  checkFrameNotBlank,
  concatSceneClips,
  renderScenesWithFallback
} from '../scripts/lib/animated_renderer.mjs';
import { verifyRenderedMedia } from '../scripts/lib/script_queue.mjs';

test('all 23 animated scenes exist, have no CSS animations, no Math.random(), and zero pension wording/numbers', () => {
  assert.equal(ALL_SCENES.length, 23);
  const expected = [
    'coin_counter', 'bar_race', 'split_card', 'people_grid',
    'court_case', 'checklist', 'document_check', 'phone_scam',
    'bill_breakdown', 'map_location', 'question_ending',
    'big_number', 'before_after', 'timeline', 'step_by_step',
    'myth_vs_fact', 'question_answer', 'quote_card', 'character_talking',
    'avva_reaction', 'avva_slate', 'avva_punchline', 'source_proof'
  ];
  for (const name of expected) {
    assert.ok(ALL_SCENES.includes(name), `Missing scene: ${name}`);
  }

  const partsDir = path.resolve('templates/animated/parts');
  const files = fs.readdirSync(partsDir).filter((f) => f.endsWith('.js')).map((f) => path.join(partsDir, f));
  files.push(path.resolve('templates/animated/scene.html'));

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf-8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    assert.equal(/Math\.random\s*\(/.test(codeOnly), false, `Unseeded Math.random() found in ${path.basename(file)}`);
    assert.equal(/@keyframes|animation\s*:/i.test(codeOnly), false, `CSS animation found in ${path.basename(file)}`);
    assert.equal(/పెన్షన్|pension/i.test(src), false, `Pension wording found in reusable template ${path.basename(file)}`);
    // Ensure old hardcoded kit pension numbers are completely absent from reusable scenes
    for (const num of ['2399', '2707', '3,800', '3800', '65.18', '2.99']) {
      assert.equal(src.includes(num), false, `Hardcoded pension figure "${num}" found in ${path.basename(file)}`);
    }
  }
});

test('data/my_views.json contains all 4 verbatim creator lines and content/queue has no pension scripts', () => {
  const views = JSON.parse(fs.readFileSync('data/my_views.json', 'utf-8'));
  const map = new Map(views.map((v) => [v.id, v.text]));
  assert.equal(map.get('pension'), 'నా అభిప్రాయం ఏంటంటే, ఎవరి పెన్షన్ అయినా ఆపే ముందు కారణం రాసి ఇవ్వాలి. అప్పీల్ చేసుకోవడానికి సమయం కూడా ఇవ్వాలి.');
  assert.equal(map.get('land'), 'నా సలహా ఏంటంటే, పత్రాలు చూడకుండా ఒక్క రూపాయి అడ్వాన్స్ కూడా ఇవ్వకండి.');
  assert.equal(map.get('scam'), 'నా సలహా ఒక్కటే. ఎవరైనా తొందరపెడితే, అక్కడే ఆగండి.');
  assert.equal(map.get('budget'), 'నా అభిప్రాయం ఏంటంటే, ప్రతి ఊరి ఖర్చు ఆ ఊరి వాళ్ళకి అర్థమయ్యే భాషలో కనిపించాలి.');

  const queueFiles = fs.readdirSync('content/queue').filter((f) => f.endsWith('.json'));
  for (const f of queueFiles) {
    const content = fs.readFileSync(path.join('content/queue', f), 'utf-8');
    assert.equal(/pension|పెన్షన్/i.test(content), false, `Pension script found in queue: ${f}`);
  }
});

test('auto-selector maps comparison -> bar_race, steps -> step_by_step, one figure -> big_number, never repeats consecutively, and varies order', () => {
  const ep = {
    episode_id: 'auto_test_alpha',
    title_te: 'నమూనా విశ్లేషణ',
    chapters: [
      {
        chapter_title: 'పోలిక',
        title: 'రెండు ఖర్చుల మధ్య పోలిక',
        chart_bars: [{ label: 'A', value: 120 }, { label: 'B', value: 240 }],
        narration: 'ఈ రెండు ఖర్చుల పోలిక చూడండి.'
      },
      {
        chapter_title: 'దశలు',
        title: 'దరఖాస్తు విధానం దశలు',
        bullets: ['ముందు పత్రం చూడండి', 'తర్వాత ఫారం నింపండి', 'చివరికి రశీదు తీసుకోండి'],
        narration: 'ఈ దశలు వరుసగా పాటించండి.'
      },
      {
        chapter_title: 'ఒక అంకె',
        title: 'సాధారణ గడువు',
        stat_value: '30',
        stat_sub: 'రోజులు',
        narration: 'గడువు 30 రోజులు మాత్రమే.'
      },
      {
        chapter_title: 'ఒక అంకె మళ్ళీ',
        title: 'దరఖాస్తు ఫీజు',
        stat_value: '10',
        stat_sub: 'రూపాయలు',
        narration: 'ఫీజు 10 రూపాయలు.'
      }
    ]
  };
  const assigned = assignScenesForEpisode(ep);
  assert.equal(assigned[0].scene, 'bar_race');
  assert.equal(assigned[1].scene, 'step_by_step');
  assert.equal(assigned[2].scene, 'big_number');
  // Must NEVER use same scene twice in a row
  for (let i = 1; i < assigned.length; i++) {
    assert.notEqual(assigned[i].scene, assigned[i - 1].scene, `Repeated consecutive scene ${assigned[i].scene} at index ${i}`);
  }

  // Different video IDs should vary order when topics are open-ended
  const genericEp = (id) => ({
    episode_id: id,
    chapters: [
      { title: 'అంశం ఒకటి', bullets: ['సమాచారం ఒకటి'], narration: 'ఇది ఒక సాధారణ వివరణ.' },
      { title: 'అంశం రెండు', bullets: ['సమాచారం రెండు'], narration: 'ఇది మరో సాధారణ వివరణ.' },
      { title: 'అంశం మూడు', bullets: ['సమాచారం మూడు'], narration: 'ఇది మూడవ సాధారణ వివరణ.' }
    ]
  });
  const orders = new Set();
  for (let k = 0; k < 12; k++) {
    orders.add(assignScenesForEpisode(genericEp(`video_${k}`)).map((x) => x.scene).join(','));
  }
  assert.ok(orders.size >= 3, `Expected varied scene orders across videos, got ${orders.size}`);
});

test('missing scene data is rejected and ungrounded numbers in scene_data are blocked', () => {
  assert.equal(validateSceneData('coin_counter', {}).ok, false);
  assert.equal(validateSceneData('bar_race', { bars: [] }).ok, false);
  assert.equal(validateSceneData('split_card', {}).ok, false);
  assert.equal(validateSceneData('checklist', { items: [] }).ok, false);
  assert.equal(validateSceneData('bill_breakdown', { items: [] }).ok, false);
  assert.equal(validateSceneData('unknown_scene', { title: 'x' }).ok, false);
  assert.equal(validateSceneData('big_number', { value: 140, title: 'SAMPLE' }).ok, true);

  const badScript = {
    scenes: [{ scene: 'big_number', scene_data: { value: 9999 } }],
    claims: [{ text: 'Verified amount is 140', value: '140', source_quote: '140' }]
  };
  const g = checkSceneDataNumbersGrounded(badScript);
  assert.equal(g.ok, false);
  assert.ok(g.unmatched.includes('9999'));
});

test('sentence-by-sentence splitter preserves decimals/initials and ffprobe measures real joined WAV clips', async () => {
  const sents = splitTeluguSentences('టి. జి. భరత్ 65.18 లక్షల గురించి చెప్పారు. ఇది రెండవ వాక్యం! మూడవ ప్రశ్న?');
  assert.equal(sents.length, 3);
  assert.ok(sents[0].includes('65.18'));

  const est = estimateSentenceTimings('మొదటి వాక్యం. రెండవ వాక్యం.', 6.0, 0.25);
  assert.equal(est.length, 2);
  assert.equal(est[0].startSec, 0);
  assert.ok(est[1].startSec > est[0].endSec);

  const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  if (!hasFfmpeg) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-stts-'));
  try {
    const res = await generateSentenceTimedAudio('మొదటి వాక్యం. రెండవ వాక్యం.', {
      outDir: tmp,
      prefix: 'test',
      pauseSec: 0.25,
      ffmpegBin: 'ffmpeg',
      ffprobeBin: 'ffprobe',
      generateSentenceClip: async (_text, outWav, _outMp3, idx) => {
        const dur = idx === 0 ? 1.2 : 1.5;
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=${idx === 0 ? 440 : 660}:duration=${dur}`, '-ar', '24000', '-ac', '1', outWav]);
        return outWav;
      }
    });
    assert.equal(res.sentenceTimings.length, 2);
    assert.ok(Math.abs(res.sentenceTimings[0].durationSec - 1.2) < 0.08);
    assert.ok(Math.abs(res.sentenceTimings[1].durationSec - 1.5) < 0.08);
    assert.ok(Math.abs(res.totalDurationSec - (1.2 + 0.25 + 1.5)) < 0.12);
    const probed = probeDurationWithFfprobe(res.audioPath, 'ffprobe');
    assert.ok(probed > 2.8);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('blank frame detector catches solid black frames and fallback triggers Telegram alert while preserving full video', async () => {
  const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  if (!hasFfmpeg) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-fb-'));
  try {
    // 1. Blank frame detection
    const blankPng = path.join(tmp, 'blank.png');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=1', '-frames:v', '1', blankPng]);
    const blankCheck = checkFrameNotBlank(blankPng, 'ffprobe');
    assert.equal(blankCheck.ok, false);

    // 2. Fallback + Telegram alert when scene 2 fails
    const alerts = [];
    const results = await renderScenesWithFallback({
      sceneSpecs: [
        { index: 0, scene: 'big_number', data: { title: 'SAMPLE', value: 10 }, durationSec: 1.0 },
        { index: 1, scene: 'big_number', data: { title: 'FAIL TEST', value: 20 }, durationSec: 1.0, forceFail: true }
      ],
      width: 640,
      height: 360,
      fps: 30,
      outDir: tmp,
      workers: 1,
      alertFn: async (msg) => { alerts.push(msg); return true; },
      renderFallbackSlide: async (spec, segOut) => {
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=navy:s=640x360:d=${spec.durationSec}`, '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', segOut]);
        return true;
      }
    });
    assert.equal(results[0].usedFallback, false);
    assert.equal(results[1].usedFallback, true);
    assert.equal(alerts.length, 1);
    assert.ok(alerts[0].includes('Falling back to text slide'));

    // 3. Concat + full audio verification
    const joined = path.join(tmp, 'joined.mp4');
    concatSceneClips(results.map((r) => r.videoPath), joined, 'ffmpeg');
    const wav = path.join(tmp, 'audio.wav');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2.0', '-ar', '44100', '-ac', '2', wav]);
    const finalMp4 = path.join(tmp, 'final.mp4');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', joined, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', finalMp4]);
    const qa = verifyRenderedMedia({ videoPath: finalMp4, expectedAudioSec: 2.0, toleranceSec: 0.35 });
    assert.equal(qa.ok, true, qa.reason);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('adjustable character system exposes farmer, officer, shopkeeper, student, homemaker presets', () => {
  const src = fs.readFileSync('templates/animated/parts/characters.js', 'utf-8');
  for (const role of ['drawCharacter', 'farmer', 'officer', 'shopkeeper', 'student', 'homemaker', 'granny']) {
    assert.ok(src.includes(role), `Missing character role/helper: ${role}`);
  }
});
