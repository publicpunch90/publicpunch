import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import { ALL_SCENES } from './lib/scene_selector.mjs';
import {
  SCENE_HTML_PATH,
  captureSceneStillPng,
  concatSceneClips,
  renderAnimatedSceneClip
} from './lib/animated_renderer.mjs';
import { estimateSentenceTimings } from './lib/sentence_timing.mjs';

const OUT_ROOT = path.resolve('output/samples');
const SCENES_DIR_LONG = path.join(OUT_ROOT, 'scenes_1920x1080');
const SCENES_DIR_SHORT = path.join(OUT_ROOT, 'scenes_1080x1920');
fs.mkdirSync(SCENES_DIR_LONG, { recursive: true });
fs.mkdirSync(SCENES_DIR_SHORT, { recursive: true });

// Made-up SAMPLE data for every one of the 19 scenes — ZERO pension wording or figures!
export const SAMPLE_SCENE_DATA = {
  coin_counter: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'గ్రామ గ్రంథాలయ నిధి',
    subtitle: 'ఉదాహరణ మొత్తం',
    prefix: '₹',
    value: 12500,
    unit: 'రూపాయలు',
    character: 'student'
  },
  bar_race: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'నీటి ఖర్చు పోలిక',
    prefix: '₹',
    bars: [
      { label: 'పైప్‌లైన్ మరమ్మతు', sub: 'నమూనా', value: 450, display: '₹450', color: '#2F3440' },
      { label: 'ఫిల్టర్ నిర్వహణ', sub: 'నమూనా', value: 620, display: '₹620', color: '#E8336D' }
    ]
  },
  split_card: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'మొత్తం బిల్లులో వాటా ఎంత?',
    prefix: '₹',
    total_value: 1000,
    total_display: '₹1,000',
    left_value: 800,
    right_value: 200,
    left_label: 'ప్రధాన భాగం ₹800',
    right_label: 'ఇతర ఛార్జీ ₹200',
    callout: 'నమూనా విభజన'
  },
  people_grid: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'కార్యక్రమంలో పాల్గొన్న కుటుంబాలు',
    total_value: 24,
    total_icons: 24,
    drop_value: 4,
    unit: 'కుటుంబాలు',
    legend: 'ఒక బొమ్మ = 1 కుటుంబం (SAMPLE)',
    bubble_text: 'ఇలాంటి లెక్కలు సులభంగా చూడండి!',
    character: 'homemaker'
  },
  court_case: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'నోటీసు మరియు అప్పీల్ హక్కు',
    left_label: 'లిఖిత కారణం',
    right_label: 'అప్పీల్ సమయం',
    status_badge: 'నిబంధన',
    subtitle: 'ఉదాహరణ చట్టపరమైన వివరణ',
    character: 'officer'
  },
  checklist: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'భూమి పత్రాల చెక్‌లిస్ట్',
    items: [
      { text: 'ఈసీ (EC) సరిచూడండి', sub: 'తాజా రికార్డు' },
      { text: 'అడంగల్ వివరాలు చూడండి', sub: 'భూమి హక్కు' },
      { text: 'పాస్‌బుక్ నకలు తనిఖీ', sub: 'యజమాని పేరు' },
      { text: 'రశీదు తప్పక తీసుకోండి', sub: 'నమూనా అంశం' }
    ],
    character: 'farmer'
  },
  document_check: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'పత్రం పరిశీలన ఎలా?',
    doc_header: 'నమూనా రికార్డు పత్రం',
    subtitle: 'ముఖ్య అంశాలను సరిచూడండి',
    lines: [
      'సర్వే నంబర్: SAMPLE-104',
      'విస్తీర్ణం: 2 ఎకరాలు (నమూనా)',
      'నమోదు తేదీ: 12 మార్చి 2026',
      'యజమాని పేరు: [గోప్యం]'
    ],
    highlight_index: 1,
    redacted: true,
    stamp_text: 'తనిఖీ చేయండి',
    stamp_ok: true,
    character: 'officer'
  },
  phone_scam: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'ఫోన్ స్కామ్ హెచ్చరిక!',
    caller_label: 'అపరిచిత కాల్',
    alert_sub: 'OTP అడుగుతున్నారు',
    stop_label: 'ఆగండి',
    tips: [
      'తొందరపెడితే వెంటనే కాల్ ఆపండి',
      'OTP ఎవరికీ చెప్పకండి',
      'అధికారిక నంబర్‌లో మాత్రమే తనిఖీ చేయండి'
    ],
    character: 'homemaker'
  },
  bill_breakdown: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'విద్యుత్ బిల్లు విభజన (SAMPLE)',
    header: 'నెలవారీ నమూనా బిల్లు',
    items: [
      { label: 'వినియోగ ఛార్జీ (140 యూనిట్లు)', value: 560, display: '₹560' },
      { label: 'స్థిర ఛార్జీ', value: 120, display: '₹120' },
      { label: 'విద్యుత్ సుంకం', value: 45, display: '₹45' },
      { label: 'ఇతర సర్‌ఛార్జీ', value: 35, display: '₹35' }
    ],
    total_label: 'మొత్తం (SAMPLE)',
    total_display: '₹760'
  },
  map_location: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'ప్రాంతీయ అభివృద్ధి వివరాలు',
    location: 'నమూనా జిల్లా',
    stats: [
      { label: 'తాగునీటి పనులు', value: '12 కేంద్రాలు' },
      { label: 'పాఠశాల మరమ్మతులు', value: '8 భవనాలు' },
      { label: 'స్ట్రీట్ లైట్లు', value: '140 యూనిట్లు' }
    ]
  },
  question_ending: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'మీ అభిప్రాయం ఏమిటి?',
    question: 'మీ ఊరిలో ఏ సమస్యను ముందుగా పరిష్కరించాలి?',
    cta: 'కామెంట్ చేయండి • @publicpunch90',
    character: 'granny'
  },
  big_number: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'ఈ నెల విద్యుత్ వాడకం',
    value: 140,
    unit: 'యూనిట్లు',
    subtitle: 'నమూనా కుటుంబ వినియోగం',
    character: 'shopkeeper'
  },
  before_after: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'విద్యుత్ బిల్లు మార్పు (SAMPLE)',
    before_label: 'గత నెల',
    before_value: '₹480',
    before_sub: '95 యూనిట్లు',
    after_label: 'ఈ నెల',
    after_value: '₹760',
    after_sub: '140 యూనిట్లు'
  },
  timeline: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'దరఖాస్తు ప్రయాణం (SAMPLE)',
    events: [
      { label: 'రోజు 1', title: 'పత్రాలు సేకరణ' },
      { label: 'రోజు 3', title: 'దరఖాస్తు సమర్పణ' },
      { label: 'రోజు 7', title: 'ఫీల్డ్ పరిశీలన' },
      { label: 'రోజు 15', title: 'తుది జవాబు' }
    ]
  },
  step_by_step: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'భూమి కొనుగోలు 3 దశలు',
    steps: [
      { title: 'EC తనిఖీ', sub: 'మునుపటి లావాదేవీలు' },
      { title: 'హద్దుల పరిశీలన', sub: 'సర్వే రికార్డు' },
      { title: 'లిఖిత రశీదు', sub: 'చెల్లింపు రుజువు' }
    ],
    character: 'farmer'
  },
  myth_vs_fact: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'ఫోన్ కాల్స్: అపోహ vs వాస్తవం',
    myth_label: 'అపోహ',
    fact_label: 'వాస్తవం',
    myth: 'బ్యాంక్ వాళ్ళు ఫోన్ చేసి OTP అడుగుతారు.',
    fact: 'ఏ బ్యాంక్ కూడా OTP లేదా పిన్ ఫోన్‌లో అడగదు!'
  },
  question_answer: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'సాధారణ సందేహం',
    question: 'పత్రాలు చూడకుండా అడ్వాన్స్ ఇవ్వవచ్చా?',
    answer: 'వద్దు! ముందుగా EC, పాస్‌బుక్, అడంగల్ సరిచూసుకోండి.',
    character: 'shopkeeper'
  },
  quote_card: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    quote: 'ఎవరైనా తొందరపెడితే, అక్కడే ఆగండి. పత్రాలు చూడకుండా నిర్ణయం తీసుకోకండి.',
    speaker: 'నమూనా సూచన',
    role_label: 'SAMPLE • ప్రజా అవగాహన',
    character: 'granny'
  },
  character_talking: {
    is_sample: true,
    badge_tag: 'SAMPLE',
    title: 'రైతు మాటల్లో...',
    speaker_label: 'నమూనా పాత్ర (farmer)',
    character: 'farmer',
    mood: 1,
    lines: [
      'భూమి కొనే ముందు రికార్డులు చూడటం చాలా ముఖ్యం.',
      'ప్రతి చెల్లింపుకు రశీదు తప్పక భద్రపరుచుకోండి.'
    ]
  }
};

// 3 Made-up SAMPLE Shorts (Land, Scam, Electricity bill) — kept strictly in output/samples/
const THREE_SAMPLE_SHORTS = [
  {
    file: 'sample_short_land.mp4',
    scenes: [
      {
        scene: 'document_check',
        dur: 4.5,
        narration: 'భూమి కొనే ముందు పత్రాలు సరిచూడండి. ఈ ఉదాహరణలో సర్వే నంబర్ మరియు విస్తీర్ణం చూస్తాము.',
        data: { ...SAMPLE_SCENE_DATA.document_check, title: 'SAMPLE: భూమి పత్రాల తనిఖీ' }
      },
      {
        scene: 'step_by_step',
        dur: 5.0,
        narration: 'మొదట EC తనిఖీ చేయండి. తర్వాత హద్దులు సరిచూడండి. చివరగా రశీదు తీసుకోండి.',
        data: { ...SAMPLE_SCENE_DATA.step_by_step }
      },
      {
        scene: 'quote_card',
        dur: 4.5,
        narration: 'నా సలహా ఏంటంటే, పత్రాలు చూడకుండా ఒక్క రూపాయి అడ్వాన్స్ కూడా ఇవ్వకండి.',
        data: {
          is_sample: true,
          badge_tag: 'SAMPLE',
          quote: 'నా సలహా ఏంటంటే, పత్రాలు చూడకుండా ఒక్క రూపాయి అడ్వాన్స్ కూడా ఇవ్వకండి.',
          speaker: 'SAMPLE • భూమి సూచన',
          role_label: 'అవగాహన ఉదాహరణ',
          character: 'farmer'
        }
      }
    ]
  },
  {
    file: 'sample_short_scam.mp4',
    scenes: [
      {
        scene: 'phone_scam',
        dur: 4.8,
        narration: 'అపరిచిత నంబర్ నుంచి కాల్ వచ్చి OTP అడుగుతున్నారా? వెంటనే కాల్ ఆపండి.',
        data: { ...SAMPLE_SCENE_DATA.phone_scam, title: 'SAMPLE: ఫోన్ స్కామ్ అలర్ట్' }
      },
      {
        scene: 'myth_vs_fact',
        dur: 4.8,
        narration: 'బ్యాంక్ OTP అడుగుతుందని అనుకుంటారు. కానీ వాస్తవం ఏమిటంటే ఏ బ్యాంక్ OTP అడగదు.',
        data: { ...SAMPLE_SCENE_DATA.myth_vs_fact }
      },
      {
        scene: 'quote_card',
        dur: 4.4,
        narration: 'నా సలహా ఒక్కటే. ఎవరైనా తొందరపెడితే, అక్కడే ఆగండి.',
        data: {
          is_sample: true,
          badge_tag: 'SAMPLE',
          quote: 'నా సలహా ఒక్కటే. ఎవరైనా తొందరపెడితే, అక్కడే ఆగండి.',
          speaker: 'SAMPLE • భద్రత సూచన',
          role_label: 'అవగాహన ఉదాహరణ',
          character: 'homemaker'
        }
      }
    ]
  },
  {
    file: 'sample_short_electricity_bill.mp4',
    scenes: [
      {
        scene: 'big_number',
        dur: 4.2,
        narration: 'ఈ నమూనా కుటుంబం ఈ నెల 140 యూనిట్ల విద్యుత్ వాడింది.',
        data: { ...SAMPLE_SCENE_DATA.big_number }
      },
      {
        scene: 'bill_breakdown',
        dur: 5.0,
        narration: 'బిల్లులో వినియోగ ఛార్జీ ₹560, స్థిర ఛార్జీ ₹120, సుంకం ₹45, ఇతర ₹35 ఉన్నాయి.',
        data: { ...SAMPLE_SCENE_DATA.bill_breakdown }
      },
      {
        scene: 'before_after',
        dur: 4.8,
        narration: 'గత నెల ₹480 బిల్లు వచ్చింది. ఈ నెల 140 యూనిట్లకు ₹760 అయింది.',
        data: { ...SAMPLE_SCENE_DATA.before_after }
      }
    ]
  }
];

async function renderSequenceToMp4(page, scenes, width, height, outMp4, workDir) {
  fs.mkdirSync(workDir, { recursive: true });
  const clipPaths = [];
  const report = [];
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const prev = i > 0 ? scenes[i - 1] : null;
    const clipOut = path.join(workDir, `seq_${i + 1}.mp4`);
    const cues = { sentences: estimateSentenceTimings(s.narration || '', s.dur, 0.25) };
    const res = await renderAnimatedSceneClip({
      page,
      scene: s.scene,
      data: s.data,
      cues,
      width,
      height,
      durationSec: s.dur,
      fps: 30,
      outPath: clipOut,
      transition: i % 2 === 0 ? 'circle_iris' : 'wipe_left',
      prevScene: prev?.scene || null,
      prevData: prev?.data || null,
      prevDuration: prev?.dur || 4,
      jpegQuality: 0.85,
      crf: 21
    });
    if (!res.ok) throw new Error(`Sample scene ${s.scene} failed: ${res.reason}`);
    clipPaths.push(clipOut);
    report.push({ scene: s.scene, dur: s.dur, elapsedSec: Number(res.elapsedSec.toFixed(2)), overflows: res.overflows.length, hasMotion: res.hasMotion });
  }
  concatSceneClips(clipPaths, outMp4, 'ffmpeg');
  return report;
}

async function generateCharacterShowcase(page, outPng) {
  await page.evaluate(() => {
    const canvas = document.getElementById('c');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    const K = window.PP_CORE.createDrawKit(ctx, 1920, 1080, null);
    window.PP_BG.bgWarmPaper(K, 1.2);
    K.pill('SAMPLE • CHARACTER SYSTEM', 88, 58, 28, K.PALETTE.crimson, K.PALETTE.white, 'left', 560);
    K.txFit('ఒకే సర్దుబాటు పాత్ర — 6 అవతారాలు', 960, 175, 76, K.PALETTE.tealDark, 1700, 'center', 'Rama', 36);
    const roles = [
      ['granny', 'బామ్మ (Original)', 210],
      ['farmer', 'రైతు', 510],
      ['officer', 'అధికారి', 810],
      ['shopkeeper', 'దుకాణదారు', 1110],
      ['student', 'విద్యార్థి', 1410],
      ['homemaker', 'గృహిణి', 1710]
    ];
    for (const [role, label, x] of roles) {
      window.PP_CHARS.roleCharacter(K, role, x, 895, 0.72, 1.2, { mood: 1, wave: role === 'granny' || role === 'student' ? 1 : 0 });
      K.pill(label, x, 965, 28, K.PALETTE.tealDark, K.PALETTE.white, 'center', 260);
    }
  });
  await page.screenshot({ path: outPng, type: 'png' });
}

async function main() {
  const startAll = Date.now();
  const report = { scenes_1920x1080: [], scenes_1080x1920: [], shorts: [], long: [], errors: [] };

  const browser = await chromium.launch({ headless: true });
  try {
    // 1. Character showcase
    const charPage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await charPage.goto('file://' + SCENE_HTML_PATH);
    await charPage.evaluate(() => window.ready);
    await generateCharacterShowcase(charPage, path.join(OUT_ROOT, 'characters_showcase.png'));
    console.log('Saved output/samples/characters_showcase.png');

    // 2. Render EVERY scene (all 19) in 1920x1080 (PNG still + 3.5s 30fps MP4)
    for (const scene of ALL_SCENES) {
      const data = SAMPLE_SCENE_DATA[scene];
      const cues = { sentences: estimateSentenceTimings(data.title || '', 3.5, 0.25) };
      const pngPath = path.join(SCENES_DIR_LONG, `${scene}.png`);
      const mp4Path = path.join(SCENES_DIR_LONG, `${scene}.mp4`);
      const still = await captureSceneStillPng({ scene, data, cues, width: 1920, height: 1080, durationSec: 3.5, atSec: 2.8, outPath: pngPath, page: charPage });
      const vid = await renderAnimatedSceneClip({ page: charPage, scene, data, cues, width: 1920, height: 1080, durationSec: 3.5, fps: 30, outPath: mp4Path, jpegQuality: 0.84, crf: 21 });
      report.scenes_1920x1080.push({ scene, ok: vid.ok, overflows: Math.max(still.overflows.length, vid.overflows?.length || 0), hasMotion: vid.hasMotion, elapsedSec: Number((vid.elapsedSec || 0).toFixed(2)) });
      if (!vid.ok) report.errors.push(`1920x1080 ${scene}: ${vid.reason}`);
      console.log(`  [16:9] ${scene}: ok=${vid.ok}, overflows=${vid.overflows?.length || 0}, motion=${vid.hasMotion}, time=${(vid.elapsedSec || 0).toFixed(2)}s`);
    }

    // 3. Render silent long sample (1920x1080)
    const longScenes = [
      { scene: 'character_talking', dur: 4.5, narration: 'నమస్కారం. ఈ ఉదాహరణ వీడియో పూర్తిగా యానిమేటెడ్ దృశ్యాలతో తయారైంది.', data: SAMPLE_SCENE_DATA.character_talking },
      { scene: 'big_number', dur: 4.5, narration: 'ఈ నెల నమూనా వినియోగం 140 యూనిట్లు.', data: SAMPLE_SCENE_DATA.big_number },
      { scene: 'bar_race', dur: 5.0, narration: 'రెండు ఖర్చుల మధ్య పోలిక చూద్దాం. పైప్‌లైన్ ₹450, ఫిల్టర్ ₹620.', data: SAMPLE_SCENE_DATA.bar_race },
      { scene: 'step_by_step', dur: 5.0, narration: 'మొదట EC తనిఖీ. తర్వాత హద్దులు. చివరగా రశీదు.', data: SAMPLE_SCENE_DATA.step_by_step },
      { scene: 'question_ending', dur: 4.5, narration: 'మీ అభిప్రాయం ఏమిటి? కామెంట్‌లో తెలియజేయండి.', data: SAMPLE_SCENE_DATA.question_ending }
    ];
    report.long = await renderSequenceToMp4(charPage, longScenes, 1920, 1080, path.join(OUT_ROOT, 'sample_long.mp4'), path.join(OUT_ROOT, '_tmp_long'));
    console.log('Saved output/samples/sample_long.mp4');

    // 4. Switch to vertical 1080x1920 page
    const vertPage = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await vertPage.goto('file://' + SCENE_HTML_PATH);
    await vertPage.evaluate(() => window.ready);

    // Render EVERY scene (all 19) in 1080x1920 (PNG still + 3.5s 30fps MP4)
    for (const scene of ALL_SCENES) {
      const data = SAMPLE_SCENE_DATA[scene];
      const cues = { sentences: estimateSentenceTimings(data.title || '', 3.5, 0.25) };
      const pngPath = path.join(SCENES_DIR_SHORT, `${scene}.png`);
      const mp4Path = path.join(SCENES_DIR_SHORT, `${scene}.mp4`);
      const still = await captureSceneStillPng({ scene, data, cues, width: 1080, height: 1920, durationSec: 3.5, atSec: 2.8, outPath: pngPath, page: vertPage });
      const vid = await renderAnimatedSceneClip({ page: vertPage, scene, data, cues, width: 1080, height: 1920, durationSec: 3.5, fps: 30, outPath: mp4Path, jpegQuality: 0.84, crf: 21 });
      report.scenes_1080x1920.push({ scene, ok: vid.ok, overflows: Math.max(still.overflows.length, vid.overflows?.length || 0), hasMotion: vid.hasMotion, elapsedSec: Number((vid.elapsedSec || 0).toFixed(2)) });
      if (!vid.ok) report.errors.push(`1080x1920 ${scene}: ${vid.reason}`);
      console.log(`  [9:16] ${scene}: ok=${vid.ok}, overflows=${vid.overflows?.length || 0}, motion=${vid.hasMotion}, time=${(vid.elapsedSec || 0).toFixed(2)}s`);
    }

    // 5. Render silent generic Short sample
    const genericShort = [
      { scene: 'big_number', dur: 4.0, narration: 'ఈ నెల నమూనా వినియోగం 140 యూనిట్లు.', data: SAMPLE_SCENE_DATA.big_number },
      { scene: 'split_card', dur: 4.5, narration: 'మొత్తం ₹1,000 లో ₹800 ప్రధాన భాగం, ₹200 ఇతర ఛార్జీ.', data: SAMPLE_SCENE_DATA.split_card },
      { scene: 'question_ending', dur: 4.0, narration: 'మీ అభిప్రాయం కామెంట్ చేయండి.', data: SAMPLE_SCENE_DATA.question_ending }
    ];
    await renderSequenceToMp4(vertPage, genericShort, 1080, 1920, path.join(OUT_ROOT, 'sample_short.mp4'), path.join(OUT_ROOT, '_tmp_short'));
    console.log('Saved output/samples/sample_short.mp4');

    // 6. Render the 3 requested made-up SAMPLE topic Shorts: land, scam, electricity bill
    for (const sTopic of THREE_SAMPLE_SHORTS) {
      const rep = await renderSequenceToMp4(
        vertPage,
        sTopic.scenes,
        1080,
        1920,
        path.join(OUT_ROOT, sTopic.file),
        path.join(OUT_ROOT, `_tmp_${sTopic.file.replace('.mp4', '')}`)
      );
      report.shorts.push({ file: sTopic.file, scenes: rep });
      console.log(`Saved output/samples/${sTopic.file}`);
    }

    // Clean temp sequence dirs
    for (const entry of fs.readdirSync(OUT_ROOT)) {
      if (entry.startsWith('_tmp_')) fs.rmSync(path.join(OUT_ROOT, entry), { recursive: true, force: true });
    }
  } finally {
    await browser.close();
  }

  report.totalElapsedSec = Number(((Date.now() - startAll) / 1000).toFixed(2));
  fs.writeFileSync(path.join(OUT_ROOT, 'samples_report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nALL SAMPLES DONE in ${report.totalElapsedSec}s | errors=${report.errors.length}`);
  if (report.errors.length > 0) {
    console.error(report.errors.join('\n'));
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith('generate_animation_samples.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
