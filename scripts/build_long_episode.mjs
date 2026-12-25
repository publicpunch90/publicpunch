import fs from 'node:fs';
import path from 'node:path';
import { fetchStrictBackgroundImage } from './lib/image_pipeline.mjs';
import { LAYOUT_VARIANTS } from './lib/reel_script.mjs';

const SERIES_PATH = path.resolve('data/district_series.json');
const ENTITLEMENTS_PATH = path.resolve('data/civic_entitlements.json');
const CURSOR_PATH = path.resolve('data/long_video_cursor.json');
const OUT_PATH = path.resolve('data/long_episode.json');
const BG_JPG_PATH = path.resolve('data/bg_image_long.jpg');

function readJson(p, fallback) {
  try {
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf-8')) : fallback;
  } catch {
    return fallback;
  }
}

export function buildDistrictLongEpisode(district, ent, cursor) {
  const distName = district.name_te || district.name_en;
  const mp = district.mps?.[0];
  const mlas = district.constituencies || [];
  const episodeId = `long_district:${district.name_en.toLowerCase().replace(/\s+/g, '-')}`;
  const layout = LAYOUT_VARIANTS[Number(cursor.districtIndex || 0) % LAYOUT_VARIANTS.length];

  const chapters = [];
  chapters.push({
    chapter_title: 'ముఖ్య అంశాలు',
    title: `${distName} జిల్లా: పూర్తి ప్రజా నివేదిక`,
    stat_label: 'ప్రజా అప్పు (ప్రతి పౌరుడిపై)',
    stat_value: '₹1,32,398',
    stat_sub: `MP ₹2.86 లక్షలు vs సర్పంచ్ ₹3,000`,
    bullets: [
      `ఏపీ మొత్తం ప్రభుత్వ అప్పు ₹7,11,094 కోట్లు.`,
      `${distName} లోక్‌సభ ఎంపీ మరియు ${mlas.length} మంది ఎమ్మెల్యేల వివరాలు.`,
      `ఈ వీడియో చివర్లో మీ గ్రామం, నిధులు అడిగే చట్టపరమైన హక్కు.`
    ],
    chart_bars: [
      { label: 'ఎంపీ నెలవారీ జీతభత్యాలు', value: 286000, display: '₹2,86,000' },
      { label: 'ఏపీ ఎమ్మెల్యే (అంచనా)', value: 125000, display: '₹1,25,000' },
      { label: 'ఏపీ సర్పంచ్ (2015 జీఓ)', value: 3000, display: '₹3,000' }
    ],
    narration: `${distName} జిల్లా పూర్తి ప్రజా నివేదికకు స్వాగతం. ఆంధ్రప్రదేశ్‌లో ప్రతి పౌరుడిపై సుమారు 1,32,398 రూపాయల ప్రభుత్వ అప్పు ఉంది. ఒక ఎంపీకి నెలకు 2,86,000 రూపాయల జీతభత్యాలు వస్తుంటే, గ్రామ సర్పంచ్‌కు 11 ఏళ్లుగా నెలకు 3,000 రూపాయలు మాత్రమే అందుతున్నాయి. ఈరోజు ${distName} జిల్లా ఎంపీ, ${mlas.length} మంది ఎమ్మెల్యేల వివరాలు, స్థానిక సంస్థల నిధులు, మీ సమాచార హక్కు గురించి స్పష్టంగా తెలుసుకుందాం.`
  });

  if (mp) {
    const mpName = mp.name_te || mp.name_en;
    chapters.push({
      chapter_title: `ఎంపీ: ${mpName}`,
      title: `${mp.constituency_en} ఎంపీ: ${mpName}`,
      stat_label: 'ఎంపీ స్థిర జీతభత్యాలు',
      stat_value: '₹2,86,000/నెల',
      stat_sub: `హాజరు DA ₹2,500/రోజు • MPLADS ₹5 కోట్లు/ఏడాది`,
      bullets: [
        `పార్టీ: ${mp.party} • నియోజకవర్గం: ${mp.constituency_no}.`,
        `ఏడాదికి 50,000 ఉచిత విద్యుత్ యూనిట్లు, 34 ఉచిత విమాన ప్రయాణాలు.`,
        `ఏపీలో మొత్తం MPLADS నిధులలో 71.8% ఇంకా ఖర్చు కాలేదు (37 ఎంపీల సగటు).`
      ],
      chart_bars: [
        { label: 'MPLADS విడుదలైనవి', value: 584.67, display: '₹584.67 కోట్లు' },
        { label: 'ఖర్చయినవి', value: 164.81, display: '₹164.81 కోట్లు' }
      ],
      narration: `ముందుగా ${distName} లోక్‌సభ ఎంపీ ${mpName}, పార్టీ ${mp.party}. మార్చి 2025 సవరణ ప్రకారం భారతదేశ ఎంపీలకు నెలకు 2,86,000 రూపాయల స్థిర జీతభత్యాలు, హాజరు సంతకానికి రోజుకు 2,500 రూపాయల అలవెన్స్ అందుతుంది. ప్రతి ఎంపీకి ఏడాదికి 5 కోట్ల రూపాయల MPLADS నిధులు వస్తాయి; అందులో 15 శాతం ఎస్సీ, 7.5 శాతం ఎస్టీ కోటా తప్పనిసరి. డిసెంబర్ 2026 నాటికి ఏపీ వ్యాప్తంగా 37 ఎంపీల నిధులలో 71.8 శాతం ఇంకా ఖర్చు కాలేదు.`
    });
  }

  // Group MLAs into concise chapters (max 2 MLAs per slide so 7-9 MLAs fit crisply in 6-8 min)
  for (let i = 0; i < mlas.length; i += 2) {
    const pair = mlas.slice(i, i + 2);
    const label = pair.map((c) => c.name_te || c.name_en).join(' & ');
    chapters.push({
      chapter_title: `ఎమ్మెల్యేలు: ${label}`,
      title: `${distName} నియోజకవర్గాల ఎమ్మెల్యేలు`,
      stat_label: 'ఏపీ ఎమ్మెల్యే జీతభత్యాలు',
      stat_value: '₹1,25,000/నెల',
      stat_sub: `క్వార్టర్స్ లేకపోతే అదనంగా ₹50,000 HRA`,
      bullets: pair.map(
        (c) => `${c.name_te || c.name_en} (${c.constituency_no}): ${c.mla_te || c.mla_en} — ${c.party}`
      ),
      chart_bars: [],
      narration: `${distName} జిల్లాలోని ${label} నియోజకవర్గాల వివరాలు చూద్దాం. ` +
        pair
          .map(
            (c) =>
              `${c.name_te || c.name_en} నియోజకవర్గం నంబర్ ${c.constituency_no} ఎమ్మెల్యే ${c.mla_te || c.mla_en}, పార్టీ ${c.party}.`
          )
          .join(' ') +
        ` ఆంధ్రప్రదేశ్ ఎమ్మెల్యేలకు నెలకు సుమారు 1,25,000 రూపాయల జీతభత్యాలు, ప్రభుత్వ క్వార్టర్స్ లేకపోతే అదనంగా 50,000 రూపాయల హెచ్‌ఆర్‌ఏ అందుతుంది.`
    });
  }

  chapters.push({
    chapter_title: 'బడ్జెట్ & స్థానిక సంస్థలు',
    title: 'ప్రతి ₹100 లో ఎక్కడికి ఎంత పోతుంది?',
    stat_label: 'అప్పుల వడ్డీ & చెల్లింపులు',
    stat_value: '₹17.89',
    stat_sub: `విద్య (₹10.74) + వైద్యం (₹5.91) కలిపిన దానికంటే ఎక్కువ`,
    bullets: [
      `16వ ఆర్థిక సంఘం (2026–31): ఏపీ స్థానిక సంస్థలకు ₹28,785 కోట్లు.`,
      `జీతాల వాటా: ప్రతి ₹100 లో ₹18.81 • రోడ్ల మూలధన వ్యయం: 0.9%.`,
      `ఏపీ 5వ రాష్ట్ర ఆర్థిక సంఘం: సొంత పన్ను ఆదాయంలో కేవలం 1.16%.`
    ],
    chart_bars: [
      { label: 'జీతాలు', value: 18.81, display: '₹18.81' },
      { label: 'అప్పుల చెల్లింపులు', value: 17.89, display: '₹17.89' },
      { label: 'విద్య', value: 10.74, display: '₹10.74' },
      { label: 'వైద్యం', value: 5.91, display: '₹5.91' }
    ],
    narration: `ఆంధ్రప్రదేశ్ 2026-27 బడ్జెట్ మొత్తం 3,32,205 కోట్ల రూపాయలు. ఇందులో ప్రతి 100 రూపాయలకు 18 రూపాయల 81 పైసలు జీతాలకు, 17 రూపాయల 89 పైసలు అప్పుల వడ్డీ, చెల్లింపులకే వెళ్తున్నాయి. విద్యకు 10 రూపాయల 74 పైసలు, వైద్యానికి 5 రూపాయల 91 పైసలు మాత్రమే కేటాయించారు. మరోవైపు 16వ ఆర్థిక సంఘం ఏపీ స్థానిక సంస్థలకు 28,785 కోట్ల రూపాయలు కేటాయించింది.`
  });

  chapters.push({
    chapter_title: 'మీ చట్టపరమైన హక్కులు',
    title: '₹0 తో మీ ఊరి లెక్క అడిగే హక్కు',
    stat_label: 'సమాచార హక్కు గడువు',
    stat_value: '30 రోజులు',
    stat_sub: `ఆలస్యం చేస్తే PIO కి ₹25,000 వరకు జరిమానా`,
    bullets: [
      `ఆర్టీఐ ఫీజు: రాష్ట్రానికి ₹10, మండలానికి ₹5, గ్రామం & తెల్ల కార్డుకు ₹0.`,
      `ఏపీ పంచాయతీ రాజ్ చట్టం సెక్షన్ 6: ఏడాదికి కనీసం 2 గ్రామ సభలు.`,
      `గ్రామ సభలో లెక్కలు, ఆడిట్, పనులు, లబ్ధిదారుల జాబితా అడిగే హక్కు.`
    ],
    chart_bars: [],
    narration: `ప్రజలుగా మనకు ఉన్న ముఖ్యమైన హక్కులు తెలుసుకుందాం. ఆంధ్రప్రదేశ్‌లో సమాచార హక్కు దరఖాస్తు ఫీజు రాష్ట్రానికి 10 రూపాయలు, మండలానికి 5 రూపాయలు, గ్రామానికి మరియు తెల్ల రేషన్ కార్డుదారులకు పూర్తిగా ఉచితం. 30 రోజుల్లో జవాబు రాకపోతే సెక్షన్ 20 ప్రకారం అధికారికి 25,000 రూపాయల వరకు జరిమానా పడుతుంది. అలాగే ఏడాదికి కనీసం రెండుసార్లు గ్రామ సభ జరిగి లెక్కలు, ఆడిట్, లబ్ధిదారుల జాబితా చెప్పాలి.`
  });

  chapters.push({
    chapter_title: 'మీ అభిప్రాయం & తదుపరి జిల్లా',
    title: `${distName} లో ముందుగా ఏ పని జరగాలి?`,
    stat_label: 'మీ ప్రశ్నను కామెంట్ చేయండి',
    stat_value: '@publicpunch90',
    stat_sub: `తదుపరి వారం మరొక జిల్లా పూర్తి నివేదిక`,
    bullets: [
      `${distName} జిల్లాలో దీర్ఘకాలికంగా పెండింగ్ ఉన్న ఒక సమస్యను కామెంట్ చేయండి.`,
      `ఈ నివేదికను మీ ఊరి స్నేహితులకు, వాట్సాప్ గ్రూపులకు షేర్ చేయండి.`,
      `మరిన్ని ఆంధ్రప్రదేశ్ ప్రజా నివేదికల కోసం సబ్‌స్క్రైబ్ చేసుకోండి.`
    ],
    chart_bars: [],
    narration: `${distName} జిల్లాలో దీర్ఘకాలికంగా పెండింగ్ ఉన్న ఒక ముఖ్య సమస్యను కామెంట్‌లో తెలియజేయండి. ఈ వీడియో మీకు ఉపయోగపడితే మీ ఊరి వాళ్లకు షేర్ చేయండి. వచ్చే వారం మరొక జిల్లా పూర్తి ప్రజా నివేదికతో కలుద్దాం — పబ్లిక్ పంచ్‌ను సబ్‌స్క్రైబ్ చేసుకోండి.`
  });

  return {
    episode_id: episodeId,
    mode: 'long_district',
    layout_variant: layout,
    district: district.name_en,
    district_te: distName,
    bg_queries: [district.name_en, `${district.name_en}, Andhra Pradesh`],
    series_badge: `${distName} పూర్తి నివేదిక`,
    title_te: `${distName} జిల్లా పూర్తి ప్రజా నివేదిక: MP ₹2.86L, MLAలు & బడ్జెట్`,
    thumbnail: {
      pill: `${distName} ప్రజా నివేదిక`,
      big_num: '₹2.86L',
      title: `${distName} MP, MLAలు & మీ హక్కులు`
    },
    chapters,
    sources: [
      'AP Budget 2026-27 & 16th Finance Commission Report',
      'Ministry of Parliamentary Affairs (March 2025 revision) & MPLADS Dashboard (Dec 2026)',
      'G.O.Ms.No. 89 (2015) & AP Panchayat Raj Act Sec. 6',
      'RTI Act Sec. 20 (https://rtionline.ap.gov.in)',
      district.source_url || 'https://en.wikipedia.org/wiki/Andhra_Pradesh'
    ]
  };
}

export const DEEP_DIVE_TOPICS = [
  {
    id: 'mp_mla_sarpanch_pay_gap',
    title_te: 'ఎంపీ vs ఎమ్మెల్యే vs సర్పంచ్: ఏపీలో ఎవరికి ఎంత జీతం? 95 రెట్లు తేడా!',
    series_badge: 'జీతభత్యాల లెక్క',
    thumb_pill: '95 రెట్లు తేడా!',
    thumb_num: '₹2,86,000',
    thumb_title: 'ఎంపీ vs సర్పంచ్ జీతాల అసలు లెక్క',
    bg_queries: ['Amaravati, Andhra Pradesh', 'Andhra Pradesh Secretariat'],
    layout_variant: 'pay_contrast',
    chapters: [
      {
        chapter_title: '95 రెట్లు జీతాల తేడా',
        title: 'ఎంపీ ₹2,86,000 vs సర్పంచ్ ₹3,000',
        stat_label: 'స్థిర జీతాల తేడా',
        stat_value: '95x',
        stat_sub: `2015 జీఓ తర్వాత 11 ఏళ్లుగా సర్పంచ్ గౌరవవేతనం మారలేదు`,
        bullets: [
          `ఎంపీ స్థిర జీతభత్యాలు: నెలకు ₹2,86,000.`,
          `ఏపీ ఎమ్మెల్యే జీతభత్యాలు: నెలకు సుమారు ₹1,25,000.`,
          `ఏపీ సర్పంచ్ గౌరవవేతనం: నెలకు ₹3,000 మాత్రమే.`
        ],
        chart_bars: [
          { label: 'భారతదేశ ఎంపీ', value: 286000, display: '₹2,86,000' },
          { label: 'ఏపీ ముఖ్యమంత్రి', value: 335000, display: '₹3,35,000' },
          { label: 'ఏపీ ఎమ్మెల్యే', value: 125000, display: '₹1,25,000' },
          { label: 'ఏపీ సర్పంచ్', value: 3000, display: '₹3,000' }
        ],
        narration: `ఆంధ్రప్రదేశ్‌లో ప్రజా ప్రతినిధుల జీతభత్యాల మధ్య ఉన్న తేడా మీకు తెలుసా? ఒక ఎంపీకి నెలకు 2,86,000 రూపాయలు వస్తుంటే, గ్రామ సర్పంచ్‌కు 11 ఏళ్లుగా నెలకు 3,000 రూపాయలు మాత్రమే ఇస్తున్నారు. అంటే 95 రెట్లు తేడా. ఈ వీడియోలో ఎంపీ, ఎమ్మెల్యే, సర్పంచ్, వార్డు సభ్యుల పూర్తి లెక్కలను స్పష్టంగా తెలుసుకుందాం.`
      },
      {
        chapter_title: 'ఎంపీ పూర్తి ప్యాకేజీ',
        title: 'ఎంపీలకు నెలకు ₹2,86,000 ఎలా వస్తాయి?',
        stat_label: 'రోజువారీ సమావేశ అలవెన్స్',
        stat_value: '₹2,500/రోజు',
        stat_sub: `50,000 ఉచిత విద్యుత్ యూనిట్లు • 34 ఉచిత విమానాలు`,
        bullets: [
          `బేసిక్ జీతం: ₹1,24,000 • నియోజకవర్గ అలవెన్స్: ₹87,000.`,
          `ఆఫీస్ ఖర్చు: ₹75,000 (మొత్తం ₹2,86,000/నెల).`,
          `మాజీ ఎంపీ పెన్షన్: జీవితాంతం ₹31,000/నెల (+₹2,500/అదనపు ఏడాది).`
        ],
        chart_bars: [
          { label: 'బేసిక్ జీతం', value: 124000, display: '₹1,24,000' },
          { label: 'నియోజకవర్గ అలవెన్స్', value: 87000, display: '₹87,000' },
          { label: 'ఆఫీస్ ఖర్చు', value: 75000, display: '₹75,000' }
        ],
        narration: `మార్చి 2025 సవరణ ప్రకారం ప్రతి ఎంపీకి నెలకు 1,24,000 రూపాయల బేసిక్ జీతం, 87,000 రూపాయల నియోజకవర్గ అలవెన్స్, 75,000 రూపాయల ఆఫీస్ ఖర్చు కలిపి 2,86,000 రూపాయలు అందుతాయి. పార్లమెంట్ రిజిస్టర్‌లో సంతకం చేస్తే రోజుకు 2,500 రూపాయల డీఏ వస్తుంది. ఏడాదికి 50,000 ఉచిత విద్యుత్ యూనిట్లు, 34 విమాన ప్రయాణాలు కూడా ఉంటాయి.`
      },
      {
        chapter_title: 'ఏపీ ఎమ్మెల్యే & పెన్షన్',
        title: 'ఏపీ ఎమ్మెల్యే & క్యాబినెట్ హోదా జీతాలు',
        stat_label: 'అదనపు హెచ్‌ఆర్‌ఏ',
        stat_value: '₹50,000/నెల',
        stat_sub: `ఏపీ సీఎం ₹3,35,000 • జీఓ 7 క్యాబినెట్ హోదా ₹2,00,000`,
        bullets: [
          `ఏపీ ఎమ్మెల్యే: సుమారు ₹1,25,000/నెల + సమావేశ భత్యం.`,
          `మాజీ ఎమ్మెల్యే పెన్షన్: ₹30,000/నెల (₹50k–₹70k ప్రతిపాదన).`,
          `50% కుటుంబ పెన్షన్, ఉచిత వైద్యం, ఉచిత ఆర్టీసీ ప్రయాణం.`
        ],
        chart_bars: [],
        narration: `ఆంధ్రప్రదేశ్ ఎమ్మెల్యేలకు నెలకు సుమారు 1,25,000 రూపాయలు, ప్రభుత్వ క్వార్టర్స్ లేకపోతే అదనంగా 50,000 రూపాయల హెచ్‌ఆర్‌ఏ అందుతుంది. మాజీ ఎమ్మెల్యేలకు నెలకు 30,000 రూపాయల పెన్షన్ ఉంది; దానిని 50 నుంచి 70 వేలకు పెంచాలని సెప్టెంబర్ 2025లో ప్రతిపాదించారు. అలాగే జనవరి 2025 జీఓ నంబర్ 7 ప్రకారం క్యాబినెట్ హోదా పదవులకు నెలకు 2,00,000 రూపాయలు ఇస్తారు.`
      },
      {
        chapter_title: 'స్థానిక సంస్థల పరిస్థితి',
        title: 'వార్డు సభ్యుడు ₹0 • సర్పంచ్ ₹3,000',
        stat_label: '2015 జీఓ తర్వాత మార్పు లేదు',
        stat_value: '11+ ఏళ్లు',
        stat_sub: `16వ ఆర్థిక సంఘం ఏపీకి ₹28,785 కోట్లు కేటాయించింది`,
        bullets: [
          `వార్డు సభ్యుడు: ₹0 • సర్పంచ్ / ఎంపీటీసీ: ₹3,000.`,
          `కార్పొరేటర్ / జెడ్పీటీసీ / ఎంపీపీ: ₹6,000.`,
          `మేయర్: ₹30,000 • జెడ్పీ ఛైర్మన్: ₹40,000.`
        ],
        chart_bars: [
          { label: 'జెడ్పీ ఛైర్మన్', value: 40000, display: '₹40,000' },
          { label: 'మేయర్', value: 30000, display: '₹30,000' },
          { label: 'కార్పొరేటర్', value: 6000, display: '₹6,000' },
          { label: 'సర్పంచ్', value: 3000, display: '₹3,000' }
        ],
        narration: `ఇక స్థానిక సంస్థలను చూస్తే వార్డు సభ్యుడికి నెలకు సున్నా రూపాయలు. సర్పంచ్, ఎంపీటీసీలకు 3,000 రూపాయలు, కార్పొరేటర్లకు 6,000 రూపాయలు మాత్రమే. రాజ్యాంగంలోని ఆర్టికల్ 106, 195 ప్రకారం ఎంపీలు, ఎమ్మెల్యేలు తమ జీతాలను స్వయంగా పెంచుకుంటారు; కానీ సర్పంచ్ గౌరవవేతనం 2015 జీఓ తర్వాత 11 ఏళ్లుగా మారలేదు.`
      },
      {
        chapter_title: 'ప్రజల ప్రశ్న',
        title: 'ఈ తేడా న్యాయమేనా?',
        stat_label: 'మీ అభిప్రాయం రాయండి',
        stat_value: 'కామెంట్ చేయండి',
        stat_sub: `ప్రతి ఆదివారం కొత్త ప్రజా విశ్లేషణ`,
        bullets: [
          `స్థానిక సంస్థల ప్రతినిధుల గౌరవవేతనం పెరగాలా?`,
          `ఎంపీలు, ఎమ్మెల్యేల జీతాలకు స్వతంత్ర పే కమిషన్ ఉండాలా?`,
          `ఈ వీడియోను మీ స్నేహితులకు షేర్ చేసి సబ్‌స్క్రైబ్ చేసుకోండి.`
        ],
        chart_bars: [],
        narration: `ఎంపీలు, ఎమ్మెల్యేల జీతాలను స్వతంత్ర పే కమిషన్ నిర్ణయించాలా? అలాగే గ్రామ సర్పంచ్, వార్డు సభ్యుల గౌరవవేతనాలను సవరించాలా? మీ అభిప్రాయాన్ని కామెంట్‌లో తెలియజేయండి. మరిన్ని లోతైన ప్రజా నివేదికల కోసం పబ్లిక్ పంచ్‌ను సబ్‌స్క్రైబ్ చేసుకోండి.`
      }
    ],
    sources: [
      'Ministry of Parliamentary Affairs Gazette Notification (March 2025)',
      'Constitution of India — Articles 106 & 195',
      'AP Legislative Assembly & G.O. No. 7 (January 2025)',
      'G.O.Ms.No. 89 (2015) & 16th Finance Commission Report'
    ]
  },
  {
    id: 'ap_budget_2026_27_explained',
    title_te: 'ఏపీ బడ్జెట్ 2026–27: ప్రతి ₹100 లో ఎక్కడికి ఎంత పోతుంది?',
    series_badge: 'బడ్జెట్ విశ్లేషణ',
    thumb_pill: 'ఏపీ బడ్జెట్ 2026–27',
    thumb_num: '₹17.89',
    thumb_title: 'ప్రతి ₹100 లో అప్పులకే ఎంత?',
    bg_queries: ['Andhra Pradesh Secretariat', 'Amaravati, Andhra Pradesh'],
    layout_variant: 'budget_bars',
    chapters: [
      {
        chapter_title: 'మొత్తం బడ్జెట్ & అప్పు',
        title: '₹3,32,205 కోట్ల బడ్జెట్ • ₹7,11,094 కోట్ల అప్పు',
        stat_label: 'ప్రతి ఏపీ పౌరుడిపై అప్పు',
        stat_value: '₹1,32,398',
        stat_sub: `గ్యారెంటీలు కలిపితే ₹1,65,414`,
        bullets: [
          `2026–27 ఏపీ మొత్తం బడ్జెట్: ₹3,32,205 కోట్లు.`,
          `ప్రభుత్వ అప్పు: ₹7,11,094 కోట్లు (+ ₹1.77 లక్షల కోట్ల గ్యారెంటీలు).`,
          `ఏప్రిల్–సెప్టెంబర్ 2026 రెవెన్యూ లోటు: ఏడాది అంచనాలో 180.8%.`
        ],
        chart_bars: [
          { label: 'మొత్తం అప్పు', value: 711094, display: '₹7.11 లక్షల కోట్లు' },
          { label: 'వార్షిక బడ్జెట్', value: 332205, display: '₹3.32 లక్షల కోట్లు' }
        ],
        narration: `ఆంధ్రప్రదేశ్ 2026-27 బడ్జెట్ మొత్తం 3,32,205 కోట్ల రూపాయలు. కానీ రాష్ట్ర ప్రభుత్వ అప్పు ఇప్పటికే 7,11,094 కోట్ల రూపాయలకు చేరింది. అంటే ప్రతి పౌరుడిపై 1,32,398 రూపాయల భారం. 1.77 లక్షల కోట్ల గ్యారెంటీలు కలిపితే ఇది 1,65,414 రూపాయలు అవుతుంది.`
      },
      {
        chapter_title: '₹100 లెక్క',
        title: 'అప్పుల వడ్డీ > విద్య + వైద్యం',
        stat_label: 'అప్పుల చెల్లింపుల వాటా',
        stat_value: '₹17.89',
        stat_sub: `విద్య ₹10.74 + వైద్యం ₹5.91 = ₹16.65 మాత్రమే`,
        bullets: [
          `జీతాలు: ప్రతి ₹100 లో ₹18.81.`,
          `అప్పుల వడ్డీ & చెల్లింపులు: ₹17.89.`,
          `రోడ్ల మూలధన వ్యయం: 0.9% (ఇతర రాష్ట్రాల సగటు 4.3%).`
        ],
        chart_bars: [
          { label: 'జీతాలు', value: 18.81, display: '₹18.81' },
          { label: 'అప్పుల చెల్లింపులు', value: 17.89, display: '₹17.89' },
          { label: 'విద్య', value: 10.74, display: '₹10.74' },
          { label: 'వైద్యం', value: 5.91, display: '₹5.91' }
        ],
        narration: `ప్రభుత్వం ఖర్చు చేసే ప్రతి 100 రూపాయలలో 18 రూపాయల 81 పైసలు జీతాలకు, 17 రూపాయల 89 పైసలు అప్పుల చెల్లింపులకే పోతున్నాయి. విద్యకు 10 రూపాయల 74 పైసలు, వైద్యానికి 5 రూపాయల 91 పైసలు కలిపినా 16 రూపాయల 65 పైసలే అవుతుంది. రోడ్ల నిర్మాణానికి కేవలం 0.9 శాతం మాత్రమే వెళ్తోంది.`
      },
      {
        chapter_title: 'MPLADS & పోలవరం వాస్తవం',
        title: 'ఖర్చు కాని నిధులు & ఆలస్యమైన ప్రాజెక్టులు',
        stat_label: 'ఏపీ MPLADS ఖర్చు కానిది',
        stat_value: '71.8%',
        stat_sub: `4 ఎంపీలు ఇంకా ₹0 ఖర్చు (డిసెంబర్ 2026 నాటికి)`,
        bullets: [
          `37 ఎంపీలకు ₹584.67 కోట్లు విడుదల కాగా ₹164.81 కోట్లే ఖర్చు.`,
          `పోలవరం పునరావాసం: 17 ఏళ్ల తర్వాత ~11% (CAG నివేదిక 4/2025).`,
          `పెన్షన్ జాబితా: 9% అనర్హులు, 0.6% మరణించినవారు (16వ ఆర్థిక సంఘం).`
        ],
        chart_bars: [],
        narration: `నిధుల వినియోగం విషయానికి వస్తే డిసెంబర్ 2026 నాటికి ఏపీ ఎంపీల MPLADS నిధులలో 71.8 శాతం ఇంకా ఖర్చు కాలేదు. 17 ఏళ్లు గడిచినా పోలవరం పునరావాసం సుమారు 11 శాతం మాత్రమే పూర్తయిందని CAG నివేదిక తెలిపింది. పెన్షన్ జాబితాలో 9 శాతం అనర్హులు ఉన్నారని 16వ ఆర్థిక సంఘం పేర్కొంది.`
      },
      {
        chapter_title: 'ప్రజలు ఏం చేయాలి?',
        title: 'ప్రతి రూపాయి లెక్క అడగడం మీ హక్కు',
        stat_label: 'RTI దరఖాస్తు ఫీజు',
        stat_value: '₹0 / ₹10',
        stat_sub: `30 రోజుల్లో జవాబు • ఆలస్యం చేస్తే ₹25,000 జరిమానా`,
        bullets: [
          `రాష్ట్ర స్థాయి సమాచారం: ₹10 • మండల స్థాయి: ₹5.`,
          `గ్రామ స్థాయి & తెల్ల కార్డుదారులకు: పూర్తిగా ఉచితం (₹0).`,
          `తదుపరి ఆదివారం మరొక ప్రజా విశ్లేషణ కోసం సబ్‌స్క్రైబ్ చేసుకోండి.`
        ],
        chart_bars: [],
        narration: `ప్రభుత్వ నిధుల వివరాలు తెలుసుకోవడానికి మీ దగ్గర సమాచార హక్కు అనే బలమైన ఆయుధం ఉంది. రాష్ట్ర స్థాయికి 10 రూపాయలు, మండలానికి 5 రూపాయలు, గ్రామానికి మరియు తెల్ల కార్డుదారులకు పూర్తిగా ఉచితంగా దరఖాస్తు చేయవచ్చు. మీ ప్రశ్నను కామెంట్ చేసి, ఈ వీడియోను అందరికీ షేర్ చేయండి.`
      }
    ],
    sources: [
      'AP Budget 2026-27',
      'CAG Report 4 of 2025',
      '16th Finance Commission Report',
      'MPLADS Dashboard (December 2026)'
    ]
  }
];

function getArgMode() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--mode' && args[i + 1]) return args[i + 1].trim().toLowerCase();
    if (args[i].startsWith('--mode=')) return args[i].slice('--mode='.length).trim().toLowerCase();
  }
  return (process.env.LONG_MODE || 'deep_dive').trim().toLowerCase();
}

async function main() {
  const mode = getArgMode();
  const series = readJson(SERIES_PATH, { districts: [] });
  const ent = readJson(ENTITLEMENTS_PATH, {});
  const cursor = readJson(CURSOR_PATH, { districtIndex: 0, deepDiveIndex: 0, postedIds: [] });

  let episode;
  if (mode === 'district' || mode === 'long_district') {
    const idx = Number(cursor.districtIndex || 0) % Math.max(1, series.districts.length);
    const dist = series.districts[idx] || series.districts[0];
    episode = buildDistrictLongEpisode(dist, ent, cursor);
  } else {
    const idx = Number(cursor.deepDiveIndex || 0) % DEEP_DIVE_TOPICS.length;
    const topic = DEEP_DIVE_TOPICS[idx];
    episode = {
      episode_id: `long_deep_dive:${topic.id}`,
      mode: 'long_deep_dive',
      layout_variant: topic.layout_variant,
      bg_queries: topic.bg_queries,
      series_badge: topic.series_badge,
      title_te: topic.title_te,
      thumbnail: {
        pill: topic.thumb_pill,
        big_num: topic.thumb_num,
        title: topic.thumb_title
      },
      chapters: topic.chapters,
      sources: topic.sources
    };
  }

  fs.rmSync(BG_JPG_PATH, { force: true });
  const bgMeta = await fetchStrictBackgroundImage(episode.bg_queries, BG_JPG_PATH);
  episode.has_bg_photo = Boolean(bgMeta);
  episode.bg_credit = bgMeta?.credit || '';
  episode.bg_path = bgMeta ? BG_JPG_PATH : '';

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(episode, null, 2)}\n`);
  console.log(`Built long episode (${episode.mode}, ${episode.chapters.length} chapters): ${episode.title_te}`);
}

if (process.argv[1]?.endsWith('build_long_episode.mjs')) {
  await main();
}
