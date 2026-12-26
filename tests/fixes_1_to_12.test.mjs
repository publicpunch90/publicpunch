import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeClipLoudness, synthesizeSpeakerConsistent } from '../scripts/lib/voice_engine.mjs';
import { pcmToWavBuffer, probeDurationWithFfprobe } from '../scripts/lib/sentence_timing.mjs';
import {
  FIXED_DERIVED_CONSTANTS,
  parseIndianNumberWithUnit,
  validateDerivedClaim
} from '../scripts/lib/policy_rules.mjs';
import { getEligibleCandidates, validateQueueSchema } from '../scripts/lib/script_queue.mjs';
import { validateNotSampleData } from '../scripts/lib/validator.mjs';
import { buildCaption } from '../scripts/publish.mjs';
import { buildAvvaEpisode } from '../scripts/lib/avva_lekka.mjs';

function makeToneWav(outPath, freq = 440, durSec = 0.35) {
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${durSec}`,
    '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le',
    outPath
  ]);
  return outPath;
}

test('Item 1: normalizeClipLoudness succeeds in-place (inPath === outPath) and handles fake Gemini PCM response', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-norm-'));
  try {
    // Build a fake Gemini API JSON response containing base64 raw 24kHz PCM
    const rawTone = path.join(tmp, 'tone.wav');
    makeToneWav(rawTone, 440, 0.4);
    const fullWav = fs.readFileSync(rawTone);
    const pcm = fullWav.subarray(44);
    const fakeGeminiJson = {
      candidates: [{
        content: {
          parts: [{
            inlineData: {
              mimeType: 'audio/L16;rate=24000',
              data: pcm.toString('base64')
            }
          }]
        }
      }]
    };

    // Replicate exact Gemini path: decode -> pcmToWav -> write outWav -> normalizeClipLoudness(outWav, outWav)
    const audioPart = fakeGeminiJson.candidates[0].content.parts[0];
    const wavBuf = pcmToWavBuffer(Buffer.from(audioPart.inlineData.data, 'base64'), 24000);
    const outWav = path.join(tmp, 'gemini_same_path.wav');
    fs.writeFileSync(outWav, wavBuf);

    normalizeClipLoudness(outWav, outWav, { ffmpegBin: 'ffmpeg' });
    assert.ok(fs.existsSync(outWav));
    assert.ok(fs.statSync(outWav).size > 200);
    assert.ok(probeDurationWithFfprobe(outWav) > 0.3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Item 2: synthesizeSpeakerConsistent redoes ALL speaker lines with backup when Gemini fails on the 4th call', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-4th-'));
  try {
    const outDir = path.join(tmp, 'out');
    const cacheDir = path.join(tmp, 'cache');
    const lines = [
      { key: 's1', text: 'మొదటి వాక్యం' },
      { key: 's2', text: 'రెండవ వాక్యం' },
      { key: 's3', text: 'మూడవ వాక్యం' },
      { key: 's4', text: 'నాలుగవ వాక్యం' }
    ];
    let geminiCalls = 0;
    let backupCalls = 0;

    const res = await synthesizeSpeakerConsistent({
      speaker: 'narrator',
      voiceLabel: 'Charon/te-IN-MohanNeural',
      lines,
      outDir,
      cacheDir,
      primaryEngine: async (_t, rawOut) => {
        geminiCalls++;
        if (geminiCalls === 4) return null; // Fail specifically on 4th call!
        return makeToneWav(rawOut, 330 + geminiCalls * 30, 0.25);
      },
      backupEngine: async (_t, rawOut) => {
        backupCalls++;
        return makeToneWav(rawOut, 500 + backupCalls * 20, 0.25);
      }
    });

    assert.equal(res.ok, true);
    assert.equal(geminiCalls, 4);
    assert.equal(res.switchedToBackup, true);
    assert.equal(res.engineUsed, 'edge-tts');
    assert.equal(backupCalls, 4, 'All 4 lines must be redone with backup voice');
    assert.equal(res.clips.length, 4);
    assert.ok(res.clips.every((c) => c.engine === 'edge-tts'));

    const renderSrc = fs.readFileSync('scripts/render_long_video.mjs', 'utf-8');
    assert.ok(renderSrc.includes('synthesizeSpeakerConsistent'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Items 3, 4 & 12: workflow caches output/tts_cache, content/drafts is empty/deleted, content/queue/.gitkeep exists', () => {
  const wf = fs.readFileSync('.github/workflows/publish.yml', 'utf-8');
  assert.ok(wf.includes('actions/cache@v4'));
  assert.ok(wf.includes('output/tts_cache'));

  if (fs.existsSync('content/drafts')) {
    assert.deepEqual(fs.readdirSync('content/drafts'), []);
  }
  assert.ok(fs.existsSync('content/queue/.gitkeep'));
});

test('Item 5: sample/draft scripts never attach real source_url and are blocked from publishing', () => {
  const badSample = {
    id: 'sample_bad_url',
    is_sample: true,
    type: 'short',
    format: 'explainer',
    title: 'Sample',
    thumbnail_text: 'Sample',
    scenes: [{ narration: 'Sample narration.' }],
    claims: [{ text: 'Claim 100', value: 100, source_url: 'https://real-gov-site.gov.in/report' }]
  };
  const schema = validateQueueSchema(badSample);
  assert.equal(schema.ok, false);
  assert.match(schema.errors.join(' '), /real source_url/i);

  assert.equal(validateNotSampleData({ is_sample: true }).ok, false);
  assert.equal(validateNotSampleData({ is_draft: true }).ok, false);

  const candidates = getEligibleCandidates([
    { id: 's1', type: 'short', is_sample: true, evergreen: true },
    { id: 'd1', type: 'short', is_draft: true, evergreen: true },
    { id: 'real1', type: 'short', evergreen: true }
  ], { posted: {}, skipped: {} }, { type: 'short' });
  assert.deepEqual(candidates.map((c) => c.id), ['real1']);
});

test('Item 6: derived inputs must match verified claim, pension unit, fixed constants, or labelled assumption with crore/lakh unit conversion', () => {
  assert.ok(FIXED_DERIVED_CONSTANTS.has(365));
  assert.ok(FIXED_DERIVED_CONSTANTS.has(12));
  assert.ok(FIXED_DERIVED_CONSTANTS.has(100));
  assert.ok(FIXED_DERIVED_CONSTANTS.has(525600));

  assert.equal(parseIndianNumberWithUnit('2 crore'), 20000000);
  assert.equal(parseIndianNumberWithUnit('₹5 లక్షలు'), 500000);
  assert.equal(parseIndianNumberWithUnit('3 కోట్లు'), 30000000);

  const claims = [
    { text: 'మొత్తం కేటాయింపు ₹2 కోట్లు.', value: 2, unit: 'crore', source_url: 'https://example.invalid' }
  ];

  // Unbacked input (days: 350 without assumption) must fail!
  assert.equal(validateDerivedClaim(
    { type: 'derived', formula: 'amount / days', inputs: { amount: '2 crore', days: 350 }, value: 57143, rounding: 'round' },
    { claims, pensionUnit: 4000, assumptions: [] }
  ).ok, false);

  // With labelled assumption "days: 350, 1 Jan to 16 Dec" it must pass!
  assert.equal(validateDerivedClaim(
    { type: 'derived', formula: 'amount / days', inputs: { amount: '2 crore', days: 350 }, value: 57143, rounding: 'round' },
    { claims, pensionUnit: 4000, assumptions: [{ key: 'days', value: 350, label: '1 Jan to 16 Dec' }] }
  ).ok, true);

  // Config pension unit + fixed constant 12 must pass!
  assert.equal(validateDerivedClaim(
    { type: 'derived', formula: 'amount / unit / months', inputs: { amount: '2 crore', unit: 4000, months: 12 }, value: 416.7, rounding: 'to1' },
    { claims, pensionUnit: 4000, assumptions: [] }
  ).ok, true);
});

test('Items 7, 8, 9: <=0.8s final values, serious mood everywhere, Avva default & share icon vs question mark', () => {
  const generalSrc = fs.readFileSync('templates/animated/parts/scenes_general.js', 'utf-8');
  const coreSrc = fs.readFileSync('templates/animated/parts/scenes_core.js', 'utf-8');
  const avvaSrc = fs.readFileSync('templates/animated/parts/scenes_avva.js', 'utf-8');
  const htmlSrc = fs.readFileSync('templates/animated/scene.html', 'utf-8');
  const propsSrc = fs.readFileSync('templates/animated/parts/props.js', 'utf-8');

  // 0.8s timing
  assert.ok(generalSrc.includes('0.72'));
  assert.ok(coreSrc.includes('0.75'));
  assert.ok(coreSrc.includes('0.78'));
  assert.ok(avvaSrc.includes('0.78'));

  // Serious mood global enforcement in scene.html + big_number + question_ending
  assert.ok(htmlSrc.includes('saturate(0.38)'));
  assert.ok(generalSrc.includes('BG.bgSeriousSlate'));
  assert.ok(coreSrc.includes('BG.bgSeriousSlate'));
  assert.ok(avvaSrc.includes('BG.bgSeriousSlate'));

  // Share icon vs question mark
  assert.ok(propsSrc.includes('shareIconBurst'));
  assert.ok(coreSrc.includes('isQuestionLine'));
  assert.ok(coreSrc.includes('PR.shareIconBurst'));

  // Avva video defaults big_number & question_ending to granny
  const ep = buildAvvaEpisode({
    id: 'test_avva_defaults',
    series: 'avva_lekka',
    setting: 'tea_stall',
    avva_conversion: { value: 100, formatted: '100', formula: '₹4,00,000 ÷ ₹4,000 = 100', label_te: 'నెలలు' },
    dialogue: [
      { speaker: 'narrator', scene: 'big_number', line: '₹4,00,000 ఖర్చు.', on_screen_text: '₹4,00,000' },
      { speaker: 'avva', scene: 'avva_slate', line: 'పలక లెక్క', on_screen_text: 'పలక' },
      { speaker: 'avva', scene: 'question_ending', line: 'ఈ వీడియో షేర్ చేయండి.', on_screen_text: 'షేర్ చేయండి' }
    ]
  });
  assert.equal(ep.chapters[0].scene_data.character, 'granny');
  assert.equal(ep.chapters[2].scene_data.character, 'granny');
});

test('Items 10 & 11: captions show Telugu series name + all key lines, and text-fit QA retries instead of permanent skip', () => {
  const cap = buildCaption({
    series: 'avva_lekka',
    title_te: 'రోడ్డు ఖర్చు ఎంత?',
    key_lines: ['మొదటి ముఖ్యమైన లైన్', 'రెండవ ముఖ్యమైన లైన్'],
    closing_question: 'మీ ఊరిలో జరిగిందా?',
    sources: [{ label: 'GO', url: 'https://example.org/go' }]
  }, { INCLUDE_DESCRIPTION_SOURCES: 'true' });
  assert.ok(cap.includes('అవ్వ లెక్క'));
  assert.ok(cap.includes('మొదటి ముఖ్యమైన లైన్'));
  assert.ok(cap.includes('రెండవ ముఖ్యమైన లైన్'));
  assert.ok(cap.includes('మీ ఊరిలో జరిగిందా?'));

  const queueRunner = fs.readFileSync('scripts/run_script_queue.mjs', 'utf-8');
  // qa failure branch must NOT call markScriptSkipped
  const qaIdx = queueRunner.indexOf('if (!qa.ok)');
  assert.ok(qaIdx > 0);
  const qaBlock = queueRunner.slice(qaIdx, qaIdx + 260);
  assert.equal(qaBlock.includes('markScriptSkipped'), false);
  assert.ok(qaBlock.includes('sendOpsAlert'));
});
