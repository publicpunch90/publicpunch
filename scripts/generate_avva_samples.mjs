import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  buildAvvaEpisode,
  calculateAvvaConversion,
  loadAvvaConfig,
  validateAvvaScript
} from './lib/avva_lekka.mjs';
import {
  SCENE_HTML_PATH,
  concatSceneClips,
  renderAnimatedSceneClip
} from './lib/animated_renderer.mjs';
import { estimateSentenceTimings } from './lib/sentence_timing.mjs';

const OUT_ROOT = path.resolve('output/samples');
fs.mkdirSync(OUT_ROOT, { recursive: true });

async function renderAvvaShowcases(page) {
  // 1. All 5 Avva expressions side-by-side
  await page.evaluate(() => {
    const canvas = document.getElementById('c');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    const K = window.PP_CORE.createDrawKit(ctx, 1920, 1080, null);
    window.PP_BG.bgWarmPaper(K, 1.0);
    K.pill('SAMPLE • AVVA EXPRESSIONS', 88, 58, 28, K.PALETTE.crimson, K.PALETTE.white, 'left', 560);
    K.txFit('అవ్వ 5 భావ వ్యక్తీకరణలు — తెలివైన, గౌరవప్రదమైన అవ్వ', 960, 175, 68, K.PALETTE.tealDark, 1740, 'center', 'Rama', 34);

    const list = [
      ['shocked', 'ఆశ్చర్యం (shocked)', 240, '#E8336D'],
      ['doubtful', 'సందేహం (doubtful)', 600, '#0B8F9C'],
      ['laughing', 'నవ్వు (laughing)', 960, '#FF7A1A'],
      ['angry', 'ధైర్యం/కోపం (angry)', 1320, '#C9203B'],
      ['proud', 'గర్వం (proud)', 1680, '#1E356B']
    ];
    for (const [expr, label, x, sari] of list) {
      window.PP_CHARS.granny(K, x, 895, 0.78, 1.15, { expression: expr, sari, bor: K.PALETTE.gold });
      K.pill(label, x, 965, 24, K.PALETTE.tealDark, K.PALETTE.white, 'center', 330);
    }
  });
  await page.screenshot({ path: path.join(OUT_ROOT, 'avva_expressions_showcase.png'), type: 'png' });
  console.log('Saved output/samples/avva_expressions_showcase.png');

  // 2. All 6 Avva settings contact sheet (3x2 grid)
  await page.evaluate(() => {
    const canvas = document.getElementById('c');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    const names = [
      ['tea_stall', 'టీ కొట్టు (tea_stall)'],
      ['bus_stop', 'బస్ స్టాప్ (bus_stop)'],
      ['bank', 'బ్యాంక్ (bank)'],
      ['ration_shop', 'రేషన్ షాప్ (ration_shop)'],
      ['farm', 'పొలం (farm)'],
      ['secretariat', 'సెక్రటేరియట్ (secretariat)']
    ];
    const cw = 640;
    const ch = 540;
    names.forEach(([key, label], i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      ctx.save();
      ctx.beginPath();
      ctx.rect(col * cw, row * ch, cw, ch);
      ctx.clip();
      ctx.translate(col * cw, row * ch);
      ctx.scale(cw / 1920, ch / 1080);
      const K = window.PP_CORE.createDrawKit(ctx, 1920, 1080, null);
      window.PP_SETTINGS.drawSetting(K, key, 1.4);
      window.PP_CHARS.granny(K, 1520, 960, 0.92, 1.4, { expression: 'proud', sari: '#E8336D', bor: '#FFC22E' });
      K.pill(label, 90, 95, 48, '#FFFFFF', '#0B5C63', 'left', 1100);
      ctx.restore();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.strokeRect(col * cw, row * ch, cw, ch);
    });
  });
  await page.screenshot({ path: path.join(OUT_ROOT, 'avva_settings_showcase.png'), type: 'png' });
  console.log('Saved output/samples/avva_settings_showcase.png');
}

async function main() {
  const cfg = loadAvvaConfig();

  // Sample 1: avva_lekka (calculated strictly in code using ₹4,000 unit from config!)
  const sampleAmount = 400000; // made-up SAMPLE figure
  const conv = calculateAvvaConversion(sampleAmount, {
    unitAmount: cfg.unit.amount_inr,
    unitLabel: cfg.unit.label_te,
    labelTe: 'నెలల విలువ (SAMPLE)'
  });

  const scripts = [
    {
      file: 'sample_avva_lekka.mp4',
      script: {
        id: 'sample_avva_lekka',
        series: 'avva_lekka',
        setting: 'tea_stall',
        is_sample: true,
        title: 'ఈ నమూనా ఖర్చు ఎంత పెద్దది?',
        big_number: '₹4,00,000',
        big_number_value: sampleAmount,
        big_number_prefix: '₹',
        big_number_sub: 'నమూనా ఉదాహరణ మొత్తం',
        opening_narration: 'ఈ నమూనా ఉదాహరణ మొత్తం ₹4,00,000.',
        reaction_expression: 'shocked',
        reaction_line: 'అమ్మా! ఇంత పెద్ద లెక్కా?',
        slate_expression: 'doubtful',
        avva_conversion: conv,
        middle_narration: `${conv.formula}. అంటే ${conv.formatted} నెలల యూనిట్లు.`,
        punchline_expression: 'laughing',
        avva_line: 'పెద్ద అంకెలు చూసి గందరగోళం వద్దు. ఇలా సాధారణ లెక్కల్లో చూడండి!',
        closing_question: 'ఏ పార్టీ అధికారంలో ఉన్నా, ప్రతి ఖర్చును ప్రజలకు అర్థమయ్యే భాషలో చూపాలా?'
      }
    },
    {
      file: 'sample_avva_jagratta.mp4',
      script: {
        id: 'sample_avva_jagratta',
        series: 'avva_jagratta',
        setting: 'bank',
        is_sample: true,
        title: 'అపరిచిత ఫోన్ కాల్ జాగ్రత్త!',
        opening_scene: 'phone_scam',
        opening_data: {
          is_sample: true,
          badge_tag: 'SAMPLE • అవ్వ జాగ్రత్త',
          title: 'OTP అడిగే కాల్ వచ్చిందా?',
          caller_label: 'అపరిచిత కాల్',
          alert_sub: 'తొందరపెడుతున్నారు',
          stop_label: 'ఆగండి',
          tips: ['కాల్ వెంటనే ఆపండి', 'OTP ఎవరికీ చెప్పకండి'],
          show_character: false
        },
        big_number: '0 OTP',
        big_number_value: 0,
        opening_narration: 'ఫోన్‌లో OTP అడుగుతున్నారా? ఒక్క సెకను కూడా ఆలస్యం చేయకండి.',
        reaction_expression: 'angry',
        reaction_line: 'ఎవరైనా తొందరపెడితే అక్కడే ఆగండి!',
        middle_scene: 'checklist',
        middle_data: {
          is_sample: true,
          badge_tag: 'SAMPLE • అవ్వ జాగ్రత్త',
          title: 'ఈ 3 జాగ్రత్తలు పాటించండి',
          items: [
            { text: 'OTP / PIN ఎవరికీ చెప్పకండి' },
            { text: 'తెలియని లింక్‌లు నొక్కకండి' },
            { text: 'బ్యాంక్‌ను నేరుగా సంప్రదించండి' }
          ],
          character: 'homemaker'
        },
        middle_narration: 'OTP చెప్పకండి. తెలియని లింక్‌లు నొక్కకండి. అధికారిక నంబర్‌లో మాత్రమే తనిఖీ చేయండి.',
        punchline_expression: 'proud',
        avva_line: 'నా సలహా ఒక్కటే. తొందరపాటు కంటే జాగ్రత్తే బలం!',
        closing_question: 'ఇలాంటి జాగ్రత్తలను ప్రతి గ్రామంలో అందరికీ అర్థమయ్యేలా చెప్పాలా?'
      }
    },
    {
      file: 'sample_avva_adigindi.mp4',
      script: {
        id: 'sample_avva_adigindi',
        series: 'avva_adigindi',
        setting: 'secretariat',
        is_sample: true,
        title: 'అడిగే హక్కు అందరిదీ!',
        big_number: '30 రోజులు',
        big_number_value: 30,
        big_number_unit: 'రోజులు',
        big_number_sub: 'సమాచార హక్కు నమూనా గడువు',
        opening_narration: 'ప్రజా సమాచారం అడగటానికి గడువు 30 రోజులు.',
        reaction_expression: 'doubtful',
        reaction_line: 'మరి ఆ వివరాలు మనకు ఎందుకు కనిపించవు?',
        slate_expression: 'proud',
        avva_conversion: calculateAvvaConversion(30, { mode: 'divide', divisor: 1, labelTe: 'సమాచారం కోసం గడువు రోజులు' }),
        middle_scene: 'before_after',
        middle_data: {
          is_sample: true,
          badge_tag: 'SAMPLE • అవ్వ అడిగింది',
          title: 'ప్రజలకు తెలిస్తే మార్పు ఎలా?',
          before_label: 'సమాచారం లేకపోతే',
          before_value: 'అనుమానం',
          after_label: 'సమాచారం ఉంటే',
          after_value: 'నమ్మకం'
        },
        middle_narration: 'సమాచారం లేకపోతే అనుమానం. స్పష్టమైన వివరాలు ఉంటే నమ్మకం.',
        punchline_expression: 'angry',
        avva_line: 'అడిగేది ఎవరినైనా ఒకటే — నిజం స్పష్టంగా రాసి చెప్పండి!',
        closing_question: 'ఏ పార్టీ అయినా సరే, ప్రతి ఊరి పనుల ఖర్చును బోర్డుపై పెట్టాలా?'
      }
    }
  ];

  // Validate ALL 3 scripts before rendering
  for (const item of scripts) {
    const check = validateAvvaScript(item.script, cfg);
    if (!check.ok) {
      throw new Error(`Invalid Avva sample ${item.file}: ${check.errors.join('; ')}`);
    }
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const widePage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await widePage.goto('file://' + SCENE_HTML_PATH);
    await widePage.evaluate(() => window.ready);
    await renderAvvaShowcases(widePage);
    await widePage.close();

    const vertPage = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await vertPage.goto('file://' + SCENE_HTML_PATH);
    await vertPage.evaluate(() => window.ready);

    for (const item of scripts) {
      const ep = buildAvvaEpisode(item.script, { config: cfg });
      const workDir = path.join(OUT_ROOT, `_tmp_${item.script.id}`);
      fs.mkdirSync(workDir, { recursive: true });
      const clipPaths = [];
      for (let i = 0; i < ep.chapters.length; i++) {
        const ch = ep.chapters[i];
        const prev = i > 0 ? ep.chapters[i - 1] : null;
        const dur = ch.duration_sec || 4.2;
        const outClip = path.join(workDir, `beat_${i + 1}.mp4`);
        const res = await renderAnimatedSceneClip({
          page: vertPage,
          scene: ch.scene,
          data: ch.scene_data,
          cues: { sentences: estimateSentenceTimings(ch.narration, dur, 0.25) },
          width: 1080,
          height: 1920,
          durationSec: dur,
          fps: 30,
          outPath: outClip,
          transition: i % 2 === 0 ? 'circle_iris' : 'wipe_left',
          prevScene: prev?.scene || null,
          prevData: prev?.scene_data || null,
          prevDuration: prev?.duration_sec || 4.0,
          jpegQuality: 0.85,
          crf: 21
        });
        if (!res.ok) throw new Error(`Avva beat ${i + 1} (${ch.scene}) failed: ${res.reason}`);
        clipPaths.push(outClip);
      }
      const outMp4 = path.join(OUT_ROOT, item.file);
      concatSceneClips(clipPaths, outMp4, 'ffmpeg');
      fs.rmSync(workDir, { recursive: true, force: true });
      console.log(`Saved output/samples/${item.file} (${ep.chapters.length} beats, setting=${ep.setting})`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1]?.endsWith('generate_avva_samples.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
