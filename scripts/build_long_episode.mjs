import fs from 'node:fs';
import path from 'node:path';
import { fetchStrictBackgroundImage } from './lib/image_pipeline.mjs';
import { LAYOUT_VARIANTS } from './lib/reel_script.mjs';
import { recordAuditEntry } from './lib/audit_log.mjs';
import { sendOpsAlert } from './lib/ops_alert.mjs';
import { validateCreatorNote } from './lib/validator.mjs';
import {
  CREATOR_NOTES_PATH,
  SCRIPT_HISTORY_PATH,
  findCreatorNote,
  attachCreatorNoteVerbatim,
  validateProofScreens,
  loadScriptHistory,
  checkScriptSimilarity,
  isRepeatedRepProfile,
  getEpisodeFullScript
} from './lib/creator_authenticity.mjs';
import { LONG_FORMATS, pickNextFormat, buildFormatEpisode } from './lib/long_formats.mjs';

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
    title_te: 'ఎంపీ vs ఎమ్మెల్యే vs సర్పంచ్: 95 రెట్లు జీతాల తేడా, ట్యాక్స్ మినహాయింపులు & డబుల్ పెన్షన్ అసలు లెక్క!',
    series_badge: 'జీతభత్యాల లెక్క',
    thumb_pill: '95 రెట్లు తేడా!',
    thumb_num: '₹2,86,000 vs ₹3,000',
    thumb_title: 'ఎంపీ vs సర్పంచ్: మన పన్ను డబ్బు అసలు లెక్క',
    bg_queries: ['Amaravati, Andhra Pradesh', 'Andhra Pradesh Secretariat'],
    layout_variant: 'pay_contrast',
    chapters: [
      {
        chapter_title: '95 రెట్లు జీతాల తేడా',
        title: 'ఎంపీ ₹2,86,000 vs సర్పంచ్ ₹3,000',
        stat_label: 'నెలవారీ వేతన వ్యత్యాసం',
        stat_value: '95x',
        stat_sub: 'సర్పంచ్ గౌరవ వేతనం 11+ ఏళ్లుగా పెరగలేదు',
        bullets: [
          'వార్డు సభ్యుడు ₹0 • సర్పంచ్ ₹3,000/నెల (2015 నుంచి మార్పు లేదు)',
          'ఏపీ సగటు తలసరి ఆదాయం నెలకు ₹22,388 • గ్రామీణ ఉపాధి కూలీ ₹312/రోజు',
          'ఒక పార్లమెంట్ సభ్యుడికి నెలవారీ ఫిక్స్‌డ్ జీతం & భత్యాలు ₹2,86,000'
        ],
        chart_bars: [
          { label: 'ఎంపీ (నెల)', value: 286000, display: '₹2,86,000' },
          { label: 'ఏపీ ఎమ్మెల్యే (నెల)', value: 125000, display: '₹1,25,000' },
          { label: 'ఏపీ తలసరి (నెల)', value: 22388, display: '₹22,388' },
          { label: 'సర్పంచ్ (నెల)', value: 3000, display: '₹3,000' }
        ],
        narration: 'ఆంధ్రప్రదేశ్‌లో ఒక గ్రామ వార్డు సభ్యుడికి నెల గౌరవ వేతనం ఎంతో తెలుసా? సున్నా రూపాయలు. ఒక గ్రామ సర్పంచ్‌కు నెలకు మూడు వేల రూపాయలు — అది కూడా రెండు వేల పదిహేను సెప్టెంబర్ తర్వాత పదకొండు ఏళ్లుగా ఒక్క రూపాయి కూడా పెరగలేదు. కానీ అదే రాష్ట్రం నుంచి ఎన్నికయ్యే ఒక పార్లమెంట్ సభ్యుడికి నెలకు రెండు లక్షల ఎనభై ఆరు వేల రూపాయలు! అంటే సర్పంచ్‌తో పోలిస్తే తొంభై ఐదు రెట్లు ఎక్కువ. మరోవైపు ఏపీలో ఒక సాధారణ పౌరుడి సగటు తలసరి ఆదాయం నెలకు ఇరవై రెండు వేల మూడు వందల ఎనభై ఎనిమిది రూపాయలు మాత్రమే. గ్రామీణ ఉపాధి కూలీకి రోజుకు మూడు వందల పన్నెండు రూపాయలు. ఈరోజు మనం ఏ పార్టీని విమర్శించకుండా, పూర్తిగా అధికారిక చట్టాలు మరియు రికార్డుల ప్రకారం మన ప్రజాప్రతినిధుల జీతాలు, ట్యాక్స్ మినహాయింపులు, పెన్షన్లు, ఆస్తుల లెక్కను స్పష్టంగా చూద్దాం.'
      },
      {
        chapter_title: 'సొంత జీతం & ట్యాక్స్ మినహాయింపు',
        title: 'ఎంపీ పూర్తి ప్యాకేజీ & సెక్షన్ 10(17) నిజం',
        stat_label: 'ప్రత్యక్ష నగదు (ఏడాదికి)',
        stat_value: '₹36+ లక్షలు',
        stat_sub: 'ఫిక్స్‌డ్ ₹34.32 లక్షలు + ₹2,500/రోజు సభా భత్యం',
        bullets: [
          'ఆర్టికల్ 106 & 195: జీతాలు నిర్ణయించుకునే అధికారం చట్టసభలదే',
          'సెక్షన్ 10(17): ఎంపీ/ఎమ్మెల్యే భత్యాలపై 100% ఆదాయపు పన్ను మినహాయింపు',
          '34 ఉచిత విమాన ప్రయాణాలు + 50,000 ఉచిత విద్యుత్ యూనిట్లు + 4,000 కిలోలీటర్ల ఉచిత నీరు'
        ],
        chart_bars: [
          { label: 'బేసిక్ జీతం', value: 124000, display: '₹1,24,000' },
          { label: 'నియోజకవర్గ భత్యం', value: 87000, display: '₹87,000' },
          { label: 'ఆఫీసు ఖర్చు', value: 75000, display: '₹75,000' }
        ],
        narration: 'సాధారణ ప్రభుత్వ ఉద్యోగులు జీతం పెంపు కోసం పదేళ్లకోసారి వచ్చే పే కమిషన్ కోసం ఎదురు చూడాలి. కానీ భారత రాజ్యాంగంలోని ఆర్టికల్ నూట ఆరు, నూట తొంభై ఐదు ప్రకారం ఎంపీలు, ఎమ్మెల్యేలు తమ జీతభత్యాలను చట్టం ద్వారా తామే నిర్ణయించుకుంటారు. రెండు వేల ఇరవై ఐదు మార్చిలో ఎంపీల జీతాలను ఇరవై నాలుగు శాతం పెంచి, రెండు వేల ఇరవై మూడు ఏప్రిల్ నుంచే అమలు చేశారు. ఇప్పుడు ఒక ఎంపీకి బేసిక్ జీతం ఒక లక్ష ఇరవై నాలుగు వేలు, నియోజకవర్గ భత్యం ఎనభై ఏడు వేలు, ఆఫీసు ఖర్చు డెబ్బై ఐదు వేలు — నెలకు మొత్తం రెండు లక్షల ఎనభై ఆరు వేల రూపాయలు. అంటే ఏడాదికి ముప్పై నాలుగు లక్షల ముప్పై రెండు వేలు. దీనికి అదనంగా పార్లమెంట్ లేదా కమిటీ సమావేశాలకు హాజరైతే రోజుకు రెండు వేల ఐదు వందల రూపాయల డైలీ అలవెన్స్ వస్తుంది. ఇంకా చాలా మందికి తెలియని అసలు నిజం ఒకటుంది: ఆదాయపు పన్ను చట్టం సెక్షన్ పది సబ్-సెక్షన్ పదిహేడు ప్రకారం, ఎంపీలు, ఎమ్మెల్యేలకు వచ్చే డైలీ అలవెన్స్, నియోజకవర్గ భత్యంపై వంద శాతం ఆదాయపు పన్ను మినహాయింపు ఉంటుంది. సాధారణ ఉద్యోగికి మాత్రం డెబ్బై ఐదు వేల స్టాండర్డ్ డిడక్షన్ మాత్రమే. వీటికి తోడు ఎంపీలకు ఢిల్లీలో ఉచిత ఫ్లాట్, ఏడాదికి ముప్పై నాలుగు ఉచిత విమాన ప్రయాణాలు, యాభై వేల ఉచిత విద్యుత్ యూనిట్లు, నాలుగు వేల కిలోలీటర్ల ఉచిత నీరు, లక్షా ఇరవై ఐదు వేల ఫర్నిచర్, రెండున్నర లక్షల కంప్యూటర్ పరికరాలు, ఉచిత ఫస్ట్ ఏసీ రైలు ప్రయాణం లభిస్తాయి.'
      },
      {
        chapter_title: 'జీవితకాల & డబుల్ పెన్షన్',
        title: 'ఒక్క రోజు పదవికే జీవితకాల పెన్షన్',
        stat_label: 'కనీస పదవీకాలం',
        stat_value: '1 రోజు',
        stat_sub: 'ఎంపీ ₹31,000/నెల • ఏపీ మాజీ ఎమ్మెల్యే ₹30,000–₹50,000/నెల',
        bullets: [
          'ఎంపీగా ఒక్క రోజు పనిచేసినా నెలకు ₹31,000 పెన్షన్ (+₹2,500 ప్రతి అదనపు ఏడాదికి)',
          'ఏపీ మాజీ ఎమ్మెల్యేకు కనీసం ₹30,000/నెల (గరిష్టం ₹50,000/నెల)',
          'ఏపీ చట్టం సెక్షన్ 11D(2): మాజీ ఎమ్మెల్యేగా, మాజీ ఎంపీగా రెండు పెన్షన్లు పొందే వీలు'
        ],
        chart_bars: [],
        narration: 'సాధారణ ఉద్యోగులకు పాత పెన్షన్ రద్దయి, ఎన్పీఎస్‌లో తమ జీతం నుంచే జమ చేసుకోవాల్సి వస్తోంది. కానీ ఎంపీల పెన్షన్ చట్టం ప్రకారం, ఒక వ్యక్తి ఒక్క రోజు ఎంపీగా పనిచేసినా సరే, జీవితాంతం నెలకు ముప్పై ఒక్క వేల రూపాయల పెన్షన్ వస్తుంది. ఐదేళ్లకు మించి పనిచేసిన ప్రతి అదనపు సంవత్సరానికి నెలకు మరో రెండు వేల ఐదు వందల రూపాయలు కలుస్తాయి. ఆంధ్రప్రదేశ్‌లో మాజీ ఎమ్మెల్యేకు ఒక్క టర్మ్‌లో కొంతకాలం పనిచేసినా నెలకు ముప్పై వేల రూపాయల పెన్షన్, తదుపరి ప్రతి ఏడాదికి రెండు వేల చొప్పున గరిష్టంగా నెలకు యాభై వేల రూపాయల వరకు వస్తుంది. ఇక్కడ ఇంకో ఆసక్తికరమైన చట్టపరమైన అంశం ఉంది. ఏపీ జీతభత్యాలు మరియు పెన్షన్ చట్టం సెక్షన్ పదకొండు డి, వివరణ రెండు ప్రకారం — కేంద్రం నుంచి వచ్చే పెన్షన్‌ను వేతనంగా పరిగణించరు. అంటే ఒక నాయకుడు గతంలో ఎమ్మెల్యేగానూ, ఎంపీగానూ పనిచేసి ఉంటే, చట్టప్రకారం ఆ రెండు పెన్షన్లను ఒకేసారి పొందే అవకాశం ఉంటుంది.'
      },
      {
        chapter_title: 'నో వర్క్ నో పే లేదు & ఆస్తుల పెరుగుదల',
        title: '93% కోటీశ్వరులు • ఏపీ ఎమ్మెల్యేల సగటు ఆస్తి ₹65.07 కోట్లు',
        stat_label: '2024 ఏపీ ఎమ్మెల్యేలు',
        stat_value: '93% కోటీశ్వరులు',
        stat_sub: 'మళ్లీ గెలిచిన ఎమ్మెల్యేల సగటు ఆస్తి ₹120.90 కోట్లు',
        bullets: [
          'సభలు వాయిదా పడినా, 0 ప్రశ్నలు అడిగినా పూర్తి నెలవారీ జీతం వస్తుంది',
          'రోజువారీ భత్యానికి హాజరు రిజిస్టర్‌లో సంతకం చేస్తే సరిపోతుంది',
          'ఏపీ ఎమ్మెల్యేల సగటు ఆస్తి: ₹18.67 కోట్లు (2014) → ₹27.87 కోట్లు (2019) → ₹65.07 కోట్లు (2024)'
        ],
        chart_bars: [
          { label: '2014 సగటు ఆస్తి', value: 18.67, display: '₹18.67 కోట్లు' },
          { label: '2019 సగటు ఆస్తి', value: 27.87, display: '₹27.87 కోట్లు' },
          { label: '2024 సగటు ఆస్తి', value: 65.07, display: '₹65.07 కోట్లు' },
          { label: 'మళ్లీ గెలిచినవారు', value: 120.9, display: '₹120.90 కోట్లు' }
        ],
        narration: 'ప్రైవేట్ ఉద్యోగి లేదా కూలీ పనికి వెళ్లకపోతే జీతం కట్ అవుతుంది. కానీ ప్రజాప్రతినిధులకు నో వర్క్ నో పే నిబంధన లేదు. సభలు వాయిదా పడినా, ఒక్క ప్రశ్న అడగకపోయినా నెలవారీ జీతం, భత్యాలు పూర్తిగా అందుతాయి. రోజువారీ భత్యం రావడానికి హాజరు రిజిస్టర్‌లో సంతకం చేస్తే సరిపోతుంది. అనుమతి లేకుండా అరవై రోజులు గైర్హాజరైతే సీటు రద్దు చేసే అధికారం సభకు ఉన్నా, నాలుగు రోజులకు మించిన వాయిదాలు అందులో లెక్కించరు, పైగా ఆ నిబంధన దేశ చరిత్రలో చాలా అరుదుగా మాత్రమే అమలైంది. మరోవైపు రెండు వేల ఇరవై నాలుగు ఎన్నికల అఫిడవిట్ల ప్రకారం, ఆంధ్రప్రదేశ్‌లో విశ్లేషించిన నూట డెబ్బై నాలుగు మంది ఎమ్మెల్యేలలో తొంభై మూడు శాతం మంది కోటీశ్వరులే. ఏపీ ఎమ్మెల్యేల సగటు ప్రకటిత ఆస్తి రెండు వేల పద్నాలుగులో పద్దెనిమిది కోట్ల అరవై ఏడు లక్షలు ఉండగా, రెండు వేల పంతొమ్మిదిలో ఇరవై ఏడు కోట్ల ఎనభై ఏడు లక్షలకు, రెండు వేల ఇరవై నాలుగు నాటికి అరవై ఐదు కోట్ల ఏడు లక్షలకు చేరింది. మళ్లీ గెలిచిన ఎమ్మెల్యేల సగటు ఆస్తి నూట ఇరవై కోట్ల తొంభై లక్షల రూపాయలు! అంత భారీ సంపద, ప్రభుత్వ జీతభత్యాలు ఉన్నప్పుడు మన నియోజకవర్గాల్లో పనులు ఎంతవరకు జరుగుతున్నాయో అడగడం మన హక్కు.'
      },
      {
        chapter_title: 'స్థానిక సంస్థల పరిస్థితి',
        title: 'గ్రామ పంచాయతీలు ఎందుకు బలహీనంగా ఉన్నాయి?',
        stat_label: 'రాష్ట్ర పన్ను ఆదాయంలో వాటా',
        stat_value: '1.16%',
        stat_sub: '29 అంశాలలో పంచాయతీలకు ఇచ్చినవి 10 మాత్రమే',
        bullets: [
          '5వ రాష్ట్ర ఆర్థిక సంఘం: రాష్ట్ర సొంత పన్ను ఆదాయంలో స్థానిక సంస్థల వాటా 1.16% మాత్రమే',
          'పంచాయతీల సొంత ఆదాయం కేవలం 17.51% మాత్రమే',
          '16వ ఆర్థిక సంఘం (2026–31): ఏపీ స్థానిక సంస్థలకు ₹28,785 కోట్ల సిఫార్సు'
        ],
        chart_bars: [
          { label: '16వ ఆర్థిక సంఘం (గ్రామీణ)', value: 16627, display: '₹16,627 కోట్లు' },
          { label: '16వ ఆర్థిక సంఘం (పట్టణ)', value: 12158, display: '₹12,158 కోట్లు' }
        ],
        narration: 'మన ఇంటి ముందు రోడ్డు, తాగునీరు, డ్రైనేజీ చూడాల్సింది గ్రామ పంచాయతీ, మున్సిపాలిటీలే. కానీ ఆంధ్రప్రదేశ్ ఐదో రాష్ట్ర ఆర్థిక సంఘం నివేదిక ప్రకారం, రాష్ట్ర సొంత పన్ను ఆదాయంలో స్థానిక సంస్థలకు కేటాయించిన వాటా కేవలం ఒక పాయింట్ ఒకటి ఆరు శాతం మాత్రమే. రాజ్యాంగం పదకొండో షెడ్యూల్‌లో పేర్కొన్న ఇరవై తొమ్మిది అధికారాలలో, ఏపీలో పంచాయతీలకు బదిలీ చేసినవి కేవలం పది మాత్రమే. సర్పంచ్‌కు నెలకు మూడు వేల రూపాయలు, వార్డు సభ్యుడికి సున్నా రూపాయలు. కానీ ఇక్కడ ఒక పెద్ద మార్పు వస్తోంది: పదహారో ఆర్థిక సంఘం రెండు వేల ఇరవై ఆరు నుంచి రెండు వేల ముప్పై ఒకటి మధ్య ఏపీ స్థానిక సంస్థలకు ఇరవై ఎనిమిది వేల ఏడు వందల ఎనభై ఐదు కోట్ల రూపాయలు సిఫార్సు చేసింది — ఇందులో గ్రామీణ సంస్థలకు పదహారు వేల ఆరు వందల ఇరవై ఏడు కోట్లు, పట్టణ సంస్థలకు పన్నెండు వేల నూట యాభై ఎనిమిది కోట్లు. ఈ నిధులు నేరుగా మీ గ్రామానికి, మీ వార్డుకు చేరుతున్నాయో లేదో చూడాల్సిన బాధ్యత మనదే.'
      },
      {
        chapter_title: 'ప్రజల చేతిలో 4 చట్టపరమైన ఆయుధాలు',
        title: 'ఓటు వేసే ముందు మీ హక్కులు వాడండి',
        stat_label: 'గ్రామ స్థాయి ఆర్టీఐ ఫీజు',
        stat_value: '₹0',
        stat_sub: '30 రోజుల్లో జవాబు • ఆలస్యానికి ₹25,000 జరిమానా',
        bullets: [
          'ఆర్టీఐ: గ్రామం & తెల్ల కార్డు ₹0 • మండలం ₹5 • రాష్ట్రం ₹10',
          'గ్రామ సభ (సెక్షన్ 6): ప్రతి ఓటరూ సభ్యుడే — ఏడాదికి 2 సార్లు లెక్కలు అడగొచ్చు',
          'ఈ-గ్రామ్ స్వరాజ్ & ఎంపీలాడ్స్ పోర్టల్స్‌లో మీ ఊరి ఖర్చులు నేరుగా చూడండి'
        ],
        chart_bars: [],
        narration: 'ఈ లెక్కలు చూసి కేవలం ఆశ్చర్యపోతే సరిపోదు — రాజ్యాంగం మన చేతిలో నాలుగు స్పష్టమైన ఆయుధాలు ఇచ్చింది. ఒకటి, సమాచార హక్కు చట్టం. ఏపీలో గ్రామ స్థాయిలోనూ, తెల్ల రేషన్ కార్డు ఉన్నవారికీ ఆర్టీఐ ఫీజు సున్నా రూపాయలు. మండల స్థాయిలో ఐదు రూపాయలు, రాష్ట్ర స్థాయిలో పది రూపాయలు మాత్రమే. ముప్పై రోజుల్లో వివరాలు ఇవ్వకపోతే సంబంధిత అధికారికి ఇరవై ఐదు వేల రూపాయల వరకు జరిమానా విధించే అధికారం ఉంది. రెండు, గ్రామ సభ. ఏపీ పంచాయతీ రాజ్ చట్టం సెక్షన్ ఆరు ప్రకారం ఓటు హక్కు ఉన్న ప్రతి ఒక్కరూ గ్రామ సభ సభ్యుడే. ఏడాదికి కనీసం రెండు సార్లు గ్రామ లెక్కలు, ఆడిట్ రిపోర్ట్, పనుల జాబితాను అడిగే హక్కు మీకుంది. మూడు, ఈ-గ్రామ్ స్వరాజ్ పోర్టల్‌లో మీ పంచాయతీ ఖర్చు బిల్లులను నేరుగా చూడొచ్చు. నాలుగు, ఎంపీలాడ్స్ పోర్టల్‌లో మీ ఎంపీ ఏడాదికి ఐదు కోట్ల రూపాయలు ఎక్కడ ఖర్చు చేశారో తనిఖీ చేయొచ్చు. ఎంపీకి రెండు లక్షల ఎనభై ఆరు వేలు, సర్పంచ్‌కు మూడు వేల రూపాయలు — ఈ తేడాపై మీ అభిప్రాయం ఏంటి? కామెంట్ చేయండి. ఈ వీడియోను కనీసం ఇద్దరు మిత్రులకు షేర్ చేసి, పబ్లిక్ పంచ్‌ను సబ్‌స్క్రైబ్ చేయండి.'
      }
    ],
    sources: [
      { label: 'Rajya Sabha Secretariat — Entitlement of Sitting MPs (June 2025)', url: 'https://sansad.in/uploads/Entitlement_of_Sitting_M_Ps_f26b9a63ba.pdf', claims: 'MP basic ₹1,24,000 + constituency ₹87,000 + office ₹75,000 = ₹2,86,000/mo; ₹2,500/day DA; 34 flights, 50,000 electricity units, 4,000 KL water, ₹1.25L furniture, ₹2.5L IT' },
      { label: 'Livemint — MP 24% Pay & Pension Revision (Mar 24, 2025)', url: 'https://www.livemint.com/news/salary-allowance-and-pensions-of-mps-and-ex-mps-to-increase-from-april-1-check-new-pay-here-11742814342710.html', claims: '24% CII-indexed hike w.e.f. Apr 1, 2023; MP lifetime pension ₹31,000/mo + ₹2,500/extra year' },
      { label: 'Income Tax Act, 1961 — Section 10(17) (Indian Kanoon)', url: 'https://indiankanoon.org/doc/200374/', claims: '100% income-tax exemption on MP/MLA daily allowance and constituency allowance' },
      { label: 'AP Payment of Salaries & Pension Act, 1953 (Act 2 of 1954), Sec. 11 & 11D', url: 'https://indiankanoon.org/doc/3699254/', claims: 'AP MLA ₹1,25,000/mo statutory base; ex-MLA pension ₹30,000–₹50,000/mo; Sec. 11D(2) Explanation II dual-pension rule' },
      { label: 'ADR 2024 AP Assembly Winning Candidates Report', url: 'https://adrindia.org/sites/default/files/Andhra_Pradesh_Assembly_Elections_2024_Criminal_and_Financial_background_details_of_Winning_Candidates_Finalver_English.pdf', claims: '93% (162/174) crorepati MLAs; avg assets ₹18.67 Cr (2014) -> ₹27.87 Cr (2019) -> ₹65.07 Cr (2024); re-elected avg ₹120.90 Cr' },
      { label: 'AP G.O.Ms.No. 89 (07.09.2015) — PRI Honorarium', url: 'https://teachernews.in/ap-go-89-enhancement-of-honorarium-to/', claims: 'AP Sarpanch ₹3,000/mo frozen 11+ years; ZP Chair ₹40,000; ZPTC/MPP ₹6,000' },
      { label: 'Samayam Telugu (Nov 4, 2026) — AP Local Body Honorarium', url: 'https://telugu.samayam.com/andhra-pradesh/news/do-you-know-how-much-salary-for-mayor-municipal-chairman-zp-chairman-mpp-sarpanch-get-in-andhra-pradesh/articleshow/135477696.cms', claims: 'AP Ward Member honorarium ₹0' },
      { label: 'AP Socio-Economic Survey 2024–25 (Per Capita Income)', url: 'https://carpediemias.com/nw/ap-socio-economic-survey-2024-25-notes', claims: 'AP Per Capita Income ₹2,68,653/yr (₹22,388/mo)' },
      { label: 'PIB (July 2, 2026) — VB-G RAM G Wage Notification', url: 'https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2280463&reg=6&lang=1', claims: 'AP rural employment daily wage ₹312/day (125 days guaranteed)' },
      { label: 'AP 5th State Finance Commission Report (2025–30)', url: 'https://apfinance.gov.in/images/V_SFC_report_2025_2030.pdf', claims: '1.16% of State Own Tax Revenue devolved to local bodies; 10 of 29 subjects devolved; 17.51% own revenue' },
      { label: 'The Hindu (Aug 20, 2026) — 16th Finance Commission AP Allocation', url: 'https://www.thehindu.com/news/national/andhra-pradesh/local-body-polls-in-andhra-pradesh-a-race-against-time-for-funds-constitutional-compliance-explainer/article71367848.ece', claims: '₹28,785 Cr recommended for AP local bodies (2026–31): ₹16,627 Cr rural + ₹12,158 Cr urban' },
      { label: 'AP Panchayat Raj Act, 1994 — Section 6 (Gram Sabha)', url: 'https://indiacode.ecourtsindia.com/andhra-pradesh-panchayat-raj-act-1994/section/6/', claims: 'Every voter is a Gram Sabha member; 2 mandatory meetings/year to audit accounts & works' },
      { label: 'AP RTI Fee & Penalty Rules (G.O.Ms.No. 454)', url: 'https://filemyrti.com/rti-guide/andhra-pradesh', claims: '₹0 village/White Card, ₹5 mandal, ₹10 state; 30-day deadline; up to ₹25,000 PIO penalty u/s 20' },
      { label: 'PIB — eGramSwaraj (Dec 22, 2026) & MPLADS/eSAKSHI (Aug 11, 2025)', url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2155040', claims: '₹5 Cr/yr MP fund tracking on eSAKSHI; online panchayat vouchers on eGramSwaraj' }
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

function getFlag(name, fallback = '') {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return fallback;
}

function hasFlag(name) {
  return process.argv.slice(2).includes(`--${name}`);
}

function getArgMode() {
  return getFlag('mode', process.env.LONG_MODE || 'format').trim().toLowerCase();
}

async function main() {
  const mode = getArgMode();
  const requestedFormat = getFlag('format', process.env.LONG_FORMAT || '').trim().toLowerCase();
  const outPath = path.resolve(getFlag('out', process.env.LONG_EPISODE_OUT || OUT_PATH));
  const skipBg = hasFlag('skip-bg');
  const isSample = hasFlag('sample');
  const notesPath = process.env.CREATOR_NOTES_PATH ? path.resolve(process.env.CREATOR_NOTES_PATH) : CREATOR_NOTES_PATH;
  const historyPath = process.env.SCRIPT_HISTORY_PATH ? path.resolve(process.env.SCRIPT_HISTORY_PATH) : SCRIPT_HISTORY_PATH;

  const series = readJson(SERIES_PATH, { districts: [] });
  const ent = readJson(ENTITLEMENTS_PATH, {});
  const cursor = readJson(CURSOR_PATH, { districtIndex: 0, deepDiveIndex: 0, postedIds: [], postedRepIds: [], lastFormat: '' });
  const history = loadScriptHistory(historyPath);

  let episode;
  if (mode === 'district' || mode === 'long_district') {
    const idx = Number(cursor.districtIndex || 0) % Math.max(1, series.districts.length);
    const dist = series.districts[idx] || series.districts[0];
    episode = buildDistrictLongEpisode(dist, ent, cursor);
    if (!isSample && isRepeatedRepProfile(episode.episode_id, cursor, history)) {
      console.log(`Blocked repeated MP/MLA district profile video: ${episode.episode_id}`);
      process.exit(1);
    }
  } else if (mode === 'deep_dive' || mode === 'long_deep_dive') {
    const idx = Number(cursor.deepDiveIndex || 0) % DEEP_DIVE_TOPICS.length;
    const topic = DEEP_DIVE_TOPICS[idx];
    const fmt = pickNextFormat(cursor.lastFormat, requestedFormat || topic.layout_variant);
    episode = {
      episode_id: `long_deep_dive:${topic.id}`,
      mode: 'long_deep_dive',
      format: LONG_FORMATS.includes(fmt) ? fmt : 'explainer',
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
  } else {
    const fmt = isSample && requestedFormat && LONG_FORMATS.includes(requestedFormat)
      ? requestedFormat
      : pickNextFormat(cursor.lastFormat, requestedFormat);
    episode = buildFormatEpisode(fmt);
  }

  // Block repeated MP/MLA profile videos if rep_id is set
  if (!isSample && episode.rep_id && isRepeatedRepProfile(episode.rep_id, cursor, history)) {
    console.log(`Blocked repeated MP/MLA profile video: ${episode.rep_id}`);
    process.exit(1);
  }

  // Optional MY VIEW (never blocks): attach verbatim only if present and valid
  const creatorNote = findCreatorNote(episode.episode_id, notesPath);
  if (creatorNote) {
    const noteCheck = validateCreatorNote(creatorNote);
    if (noteCheck.ok) {
      episode = attachCreatorNoteVerbatim(episode, creatorNote);
    } else {
      console.log(`Omitting creator note for ${episode.episode_id} (policy check): ${noteCheck.reason}`);
    }
  }

  // Gate 3: Proof screens (>= 3 required on long format videos)
  if (episode.mode === 'long_format' || !isSample) {
    const proofCheck = validateProofScreens(episode, 3);
    if (!proofCheck.ok) {
      console.error(`Proof screen gate failed for ${episode.episode_id}: ${proofCheck.reason}`);
      process.exit(1);
    }
  }

  // Gate 4: Script similarity vs last 20 scripts (block if > 30% near-identical sentences)
  if (!isSample) {
    const simCheck = checkScriptSimilarity(getEpisodeFullScript(episode), history, {
      maxMatchRatio: 0.3,
      excludeContentId: episode.episode_id
    });
    if (!simCheck.ok) {
      console.error(`Similarity gate failed for ${episode.episode_id}: ${simCheck.reason}`);
      process.exit(1);
    }
  }

  if (!skipBg) {
    fs.rmSync(BG_JPG_PATH, { force: true });
    const bgMeta = await fetchStrictBackgroundImage(episode.bg_queries, BG_JPG_PATH);
    episode.has_bg_photo = Boolean(bgMeta);
    episode.bg_credit = bgMeta?.credit || '';
    episode.bg_path = bgMeta ? BG_JPG_PATH : '';
  } else {
    episode.has_bg_photo = false;
    episode.bg_credit = '';
    episode.bg_path = '';
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(episode, null, 2)}\n`);
  if (!isSample) {
    recordAuditEntry({
      content_id: episode.episode_id,
      format: episode.format || 'youtube_long_16x9',
      title_te: episode.title_te,
      verified_date: new Date().toISOString().slice(0, 10),
      audit_sources: episode.sources
    });
  }
  console.log(`Built long episode (${episode.mode}, format=${episode.format || 'default'}, ${episode.chapters.length} chapters): ${episode.title_te}`);
}

if (process.argv[1]?.endsWith('build_long_episode.mjs')) {
  await main();
}
