import { sanitizeProofScreen } from './creator_authenticity.mjs';

export const LONG_FORMATS = Object.freeze([
  'explainer',
  'step_by_step',
  'myth_vs_fact',
  'comparison',
  'qa'
]);

export const FORMAT_META = Object.freeze({
  explainer: {
    id: 'explainer',
    label_te: 'వివరణాత్మక విశ్లేషణ',
    layout_variant: 'explainer',
    opening_style: 'problem_context',
    scene_order: ['hook_context', 'official_excerpt', 'data_chart', 'official_portal', 'takeaway_close'],
    ending_style: 'citizen_takeaway'
  },
  step_by_step: {
    id: 'step_by_step',
    label_te: 'దశలవారీ మార్గదర్శి',
    layout_variant: 'step_by_step',
    opening_style: 'goal_checklist',
    scene_order: ['goal_overview', 'form_proof', 'fee_timeline_chart', 'portal_proof', 'mistakes_close'],
    ending_style: 'action_checklist'
  },
  myth_vs_fact: {
    id: 'myth_vs_fact',
    label_te: 'అపోహ vs వాస్తవం',
    layout_variant: 'myth_vs_fact',
    opening_style: 'myth_bust_open',
    scene_order: ['myth_claim', 'order_proof', 'fact_verdict_chart', 'portal_proof', 'summary_close'],
    ending_style: 'verdict_recap'
  },
  comparison: {
    id: 'comparison',
    label_te: 'సంపూర్ణ పోలిక',
    layout_variant: 'comparison',
    opening_style: 'side_by_side_open',
    scene_order: ['contrast_intro', 'order_proof', 'comparison_chart', 'official_page_proof', 'reader_prompt_close'],
    ending_style: 'compare_and_ask'
  },
  qa: {
    id: 'qa',
    label_te: 'ప్రశ్న & సమాధానం',
    layout_variant: 'qa',
    opening_style: 'viewer_question_open',
    scene_order: ['question_one', 'official_page_proof', 'question_two_chart', 'form_proof', 'next_question_close'],
    ending_style: 'invite_next_question'
  }
});

/**
 * Pick the next long-video format, strictly guaranteeing the same format
 * is NEVER selected twice in a row.
 */
export function pickNextFormat(lastFormat = '', preferredFormat = '') {
  const pref = String(preferredFormat || '').trim().toLowerCase();
  const last = String(lastFormat || '').trim().toLowerCase();

  if (pref && LONG_FORMATS.includes(pref) && pref !== last) {
    return pref;
  }

  const lastIdx = LONG_FORMATS.indexOf(last);
  const nextIdx = lastIdx >= 0 ? (lastIdx + 1) % LONG_FORMATS.length : 0;
  return LONG_FORMATS[nextIdx];
}

/** Build a sanitized sample episode for any of the 5 formats (distinct scripts, >=3 proof screens). */
export function buildFormatEpisode(formatId) {
  const fmt = LONG_FORMATS.includes(formatId) ? formatId : 'explainer';
  const meta = FORMAT_META[fmt];

  const builders = {
    explainer: () => ({
      episode_id: 'long_format:explainer_budget_flow',
      mode: 'long_format',
      format: 'explainer',
      layout_variant: meta.layout_variant,
      opening_style: meta.opening_style,
      scene_order: meta.scene_order,
      ending_style: meta.ending_style,
      district_te: 'ఆంధ్రప్రదేశ్',
      series_badge: meta.label_te,
      bg_queries: ['Andhra Pradesh Secretariat', 'Amaravati, Andhra Pradesh'],
      title_te: 'ఏపీ 2026–27 బడ్జెట్: ప్రతి ₹100 ప్రయాణం ఎలా సాగుతుంది?',
      thumbnail: {
        pill: 'వివరణాత్మక విశ్లేషణ',
        big_num: '₹18.81 vs ₹5.91',
        left_tag: 'జీతాలు',
        right_tag: 'వైద్యం',
        title: 'మన పన్ను ₹100 ఎక్కడికి వెళ్తోంది?'
      },
      chapters: [
        {
          chapter_title: 'బడ్జెట్ నేపథ్యం',
          scene_type: 'hook_context',
          title: 'మన ₹100 ప్రయాణం ఎక్కడ మొదలవుతుంది?',
          stat_label: 'మొత్తం బడ్జెట్',
          stat_value: '₹3.32 లక్షల కోట్లు',
          stat_sub: '2026–27 ఆర్థిక సంవత్సరం',
          bullets: [
            'రాష్ట్రం వసూలు చేసే ప్రతి రూపాయి పబ్లిక్ ఖజానాలో చేరుతుంది.',
            'అసెంబ్లీ ఆమోదం తర్వాత వివిధ శాఖలకు నిధులు విభజిస్తారు.',
            'కేటాయింపు, విడుదల, వాస్తవ ఖర్చు — ఇవి మూడు వేర్వేరు దశలు.'
          ],
          chart_bars: [],
          narration:
            'మన జీతం నుంచి కట్టే పన్నులు, రోజువారీ వస్తువులపై పడే జీఎస్టీ — ఇవన్నీ కలిసి ఏపీ ఖజానాలో 3,32,205 కోట్ల రూపాయల వార్షిక బడ్జెట్‌గా మారుతాయి. అయితే ప్రకటించిన సంఖ్యలన్నీ ఒకేరోజున ఖర్చు కావు. ఈ వివరణాత్మక విశ్లేషణలో కేటాయింపు నుంచి వాస్తవ వ్యయం వరకు జరిగే అసలు ప్రయాణాన్ని సరళంగా అర్థం చేసుకుందాం.'
        },
        {
          chapter_title: 'ఆర్థిక పత్రం',
          scene_type: 'official_excerpt',
          title: 'బడ్జెట్ ప్రతి ₹100 విభజన సారాంశం',
          stat_label: 'అప్పుల చెల్లింపుల వాటా',
          stat_value: '₹17.89',
          stat_sub: 'అధికారిక బడ్జెట్ పత్రం భాగం',
          bullets: [
            'అధికారిక డాక్యుమెంట్‌లో జీతాలు, వడ్డీ చెల్లింపులు అతిపెద్ద ఖర్చులు.',
            'వ్యక్తిగత ఖాతా వివరాలు ఏవీ ఇక్కడ చూపలేదు.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'order_excerpt',
            proof_title: 'AP Budget-in-Brief 2026–27 — Expenditure Share',
            proof_source_label: 'apfinance.gov.in (public budget brief)',
            proof_url: 'https://apfinance.gov.in/',
            proof_excerpt:
              'Out of every Rs. 100 spent by the State, Rs. 18.81 goes toward salaries, Rs. 17.89 toward debt servicing, Rs. 10.74 toward education, and Rs. 5.91 toward healthcare.',
            proof_highlight: 'Rs. 18.81 salaries | Rs. 17.89 debt servicing',
            rows: [
              { label: 'Salaries', value: '₹18.81 / ₹100' },
              { label: 'Debt Servicing', value: '₹17.89 / ₹100' }
            ]
          }),
          chart_bars: [],
          narration:
            'ఇప్పుడు మీరు స్క్రీన్ మీద చూస్తున్నది అధికారిక బడ్జెట్ సారాంశం. ప్రతి వంద రూపాయలలో పద్దెనిమిది రూపాయల ఎనభై ఒక్క పైసలు జీతాలకు, పదిహేడు రూపాయల ఎనభై తొమ్మిది పైసలు అప్పుల వడ్డీ చెల్లింపులకే కేటాయించినట్లు స్పష్టంగా నమోదైంది.'
        },
        {
          chapter_title: 'రంగాల వారీ చార్ట్',
          scene_type: 'data_chart',
          title: 'కీలక రంగాల కేటాయింపుల పోలిక',
          stat_label: 'విద్య + వైద్యం మొత్తం',
          stat_value: '₹16.65',
          stat_sub: 'ప్రతి ₹100 ఖర్చులో',
          bullets: [
            'విద్య కోసం ₹10.74 కేటాయింపు.',
            'ప్రజారోగ్యానికి ₹5.91 కేటాయింపు.',
            'జీతాలు మరియు వడ్డీ కలిపితే ₹36.70.'
          ],
          chart_bars: [
            { label: 'జీతాలు', value: 18.81, display: '₹18.81' },
            { label: 'అప్పుల చెల్లింపులు', value: 17.89, display: '₹17.89' },
            { label: 'విద్య', value: 10.74, display: '₹10.74' },
            { label: 'వైద్యం', value: 5.91, display: '₹5.91' }
          ],
          narration:
            'ఈ బార్ చార్ట్ చూస్తే స్పష్టంగా అర్థమవుతుంది. పాఠశాల విద్య మరియు ప్రభుత్వ ఆసుపత్రులు రెండింటికీ కలిపిన మొత్తం పదహారు రూపాయల అరవై ఐదు పైసలు. కానీ అప్పుల చెల్లింపులకు ఒక్కటే దాన్ని మించిపోయింది.'
        },
        {
          chapter_title: 'అధికారిక పోర్టల్ పరిశీలన',
          scene_type: 'official_portal',
          title: 'పౌరులు నేరుగా తనిఖీ చేసే పోర్టల్',
          stat_label: 'ప్రజా పోర్టల్',
          stat_value: 'eGramSwaraj',
          stat_sub: 'గ్రామ పంచాయతీ బిల్లుల ప్రత్యక్ష నమోదు',
          bullets: [
            'ఏ జిల్లా, ఏ గ్రామం పేరు అయినా ఎంచుకుని పనుల జాబితా చూడవచ్చు.',
            'అధికారిక ఖర్చు వోచర్లు ఆన్‌లైన్‌లో ఉచితంగా లభిస్తాయి.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'official_page',
            proof_title: 'eGramSwaraj — Panchayat Works & Voucher Portal',
            proof_source_label: 'egramswaraj.gov.in',
            proof_url: 'https://egramswaraj.gov.in/',
            proof_excerpt:
              'Select State: Andhra Pradesh -> District -> Mandal -> Gram Panchayat -> Financial Year 2026-27 to inspect approved works and payment vouchers.',
            proof_highlight: 'Select District -> Mandal -> Gram Panchayat',
            rows: [
              { label: 'Portal Access', value: 'Free / Public' },
              { label: 'Contact Masking', value: 'Personal mobile 9876543210 hidden' }
            ]
          }),
          chart_bars: [],
          narration:
            'బడ్జెట్ పెద్ద సంఖ్యలే కాదు, మీ సొంత గ్రామానికి ఎంత చేరిందో కూడా ఈ-గ్రామ్ స్వరాజ్ పోర్టల్‌లో ఉచితంగా చూడవచ్చు. రాష్ట్రం, జిల్లా, మండలం, గ్రామం ఎంచుకుంటే ఆమోదించిన పనులు, చెల్లింపు వోచర్లు కనిపిస్తాయి.'
        },
        {
          chapter_title: 'ముగింపు & తదుపరి అడుగు',
          scene_type: 'takeaway_close',
          title: 'బడ్జెట్ సంఖ్యలు అర్థం చేసుకునే 3 సూత్రాలు',
          stat_label: 'కీలక సూత్రం',
          stat_value: '3 దశలు',
          stat_sub: 'కేటాయింపు ≠ విడుదల ≠ వాస్తవ ఖర్చు',
          bullets: [
            'ఎప్పుడూ కేటాయింపుతో పాటు వాస్తవ ఖర్చును కూడా చూడండి.',
            'స్థానిక పనులను ఆన్‌లైన్ పోర్టల్‌లో తనిఖీ చేయండి.',
            'ఏ రంగంపై తర్వాతి విశ్లేషణ కావాలో కామెంట్ చేయండి.'
          ],
          chart_bars: [],
          narration:
            'ముగింపులో గుర్తుంచుకోవాల్సిన విషయం ఒక్కటే. వార్తా పత్రికల్లో వచ్చే కేటాయింపు సంఖ్యలను వాస్తవ ఖర్చుతో పోల్చి చూడండి. తదుపరి వివరణాత్మక విశ్లేషణలో ఏ శాఖ బడ్జెట్ చూడాలో కామెంట్‌లో రాయండి.'
        }
      ],
      sources: [
        { label: 'AP Finance Department — Budget-in-Brief 2026–27', url: 'https://apfinance.gov.in/' },
        { label: 'eGramSwaraj Public Portal', url: 'https://egramswaraj.gov.in/' }
      ]
    }),

    step_by_step: () => ({
      episode_id: 'long_format:step_by_step_rti_guide',
      mode: 'long_format',
      format: 'step_by_step',
      layout_variant: meta.layout_variant,
      opening_style: meta.opening_style,
      scene_order: meta.scene_order,
      ending_style: meta.ending_style,
      district_te: 'ఆంధ్రప్రదేశ్',
      series_badge: meta.label_te,
      bg_queries: ['Amaravati, Andhra Pradesh', 'Andhra Pradesh Secretariat'],
      title_te: 'గ్రామ పనుల లెక్క ₹0 ఫీజుతో ఆర్టీఐ ద్వారా అడగడం ఎలా? (దశలవారీ గైడ్)',
      thumbnail: {
        pill: 'దశలవారీ మార్గదర్శి',
        big_num: '₹0 ఫీజు',
        title: '5 సులభమైన దశల్లో ఆర్టీఐ దరఖాస్తు'
      },
      chapters: [
        {
          chapter_title: 'లక్ష్యం & సిద్ధత',
          scene_type: 'goal_overview',
          title: 'ఇంట్లో నుంచే అధికారిక సమాచారం తెప్పించుకోండి',
          stat_label: 'జవాబు గడువు',
          stat_value: '30 రోజులు',
          stat_sub: 'సమాచార హక్కు చట్టం 2005 ప్రకారం',
          bullets: [
            'మొదట ఏ పని లేదా బిల్లు వివరాలు కావాలో ఒక్క కాగితంపై రాసుకోండి.',
            'సాధారణ పంచాయతీ లేదా తెల్ల రేషన్ కార్డుదారులకు దరఖాస్తు ఉచితం.',
            'అనవసరమైన వ్యక్తిగత విమర్శలు కాకుండా స్పష్టమైన ప్రశ్నలే అడగండి.'
          ],
          chart_bars: [],
          narration:
            'మీ వీధిలో వేసిన రోడ్డు ఖర్చు లేదా తాగునీటి ప్రాజెక్టు బిల్లు తెలుసుకోవాలంటే ఆఫీసుల చుట్టూ తిరగాల్సిన అవసరం లేదు. సమాచార హక్కు చట్టం ద్వారా కేవలం ఐదు నిమిషాల్లో దరఖాస్తు చేయవచ్చు. ఎలాంటి పొరపాట్లు లేకుండా పూర్తి దశలను ఇక్కడ క్రమంగా చూద్దాం.'
        },
        {
          chapter_title: 'నమూనా దరఖాస్తు ఫారమ్',
          scene_type: 'form_proof',
          title: 'ఆర్టీఐ దరఖాస్తులో రాయాల్సిన వివరాలు',
          stat_label: 'గ్రామ స్థాయి ఫీజు',
          stat_value: '₹0',
          stat_sub: 'వ్యక్తిగత వివరాలు దాచి ఉంచబడిన నమూనా',
          bullets: [
            'పని పేరు, మంజూరైన తేదీ, అంచనా వ్యయం — స్పష్టంగా అడగండి.',
            'పోస్టల్ అడ్రస్ లేదా ఆన్‌లైన్ ఖాతా సరిగ్గా నమోదు చేయండి.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'form',
            proof_title: 'RTI Application Sample (Redacted Template)',
            proof_source_label: 'AP RTI Rules — G.O.Ms.No. 454',
            proof_url: 'https://rtionline.ap.gov.in/',
            proof_excerpt:
              'Applicant: [Redacted] | Mobile: 9848012345 | Email: citizen@example.com | Subject: Certified copies of measurement book and final bill for CC road work approved in FY 2026-27.',
            proof_highlight: 'Certified copies of measurement book and final bill',
            rows: [
              { label: 'Step 1', value: 'Address Public Information Officer (PIO)' },
              { label: 'Step 2', value: 'Ask numbered, factual questions' },
              { label: 'Step 3', value: 'Keep acknowledgement slip safe' }
            ]
          }),
          chart_bars: [],
          narration:
            'నమూనా దరఖాస్తులో పౌర సమాచార అధికారిని ఉద్దేశించి సంఖ్యల వారీగా ప్రశ్నలు రాయండి. కొలతల పుస్తకం, తుది బిల్లు సర్టిఫైడ్ కాపీలు కోరండి. దరఖాస్తు రశీదును తప్పకుండా భద్రపరుచుకోండి.'
        },
        {
          chapter_title: 'ఫీజు & సమయ పట్టిక',
          scene_type: 'fee_timeline_chart',
          title: 'స్థాయి వారీగా ఆర్టీఐ ఫీజు వివరాలు',
          stat_label: 'ఆలస్య జరిమానా',
          stat_value: '₹25,000',
          stat_sub: 'సెక్షన్ 20 గరిష్ట జరిమానా (రోజుకు ₹250)',
          bullets: [
            'గ్రామ పంచాయతీ & తెల్ల కార్డుదారులు: పూర్తిగా ఉచితం.',
            'మండల స్థాయి కార్యాలయం: కేవలం ₹5.',
            'రాష్ట్ర స్థాయి శాఖలు: ₹10 మాత్రమే.'
          ],
          chart_bars: [
            { label: 'గ్రామం / తెల్ల కార్డు', value: 0.2, display: '₹0' },
            { label: 'మండల స్థాయి', value: 5, display: '₹5' },
            { label: 'రాష్ట్ర స్థాయి', value: 10, display: '₹10' }
          ],
          narration:
            'చట్టప్రకారం ఫీజు చాలా తక్కువ. గ్రామ స్థాయిలో మరియు తెల్ల రేషన్ కార్డు ఉన్నవారికి ఒక్క రూపాయి కూడా అవసరం లేదు. మండల ఆఫీసుకు ఐదు రూపాయలు, రాష్ట్ర శాఖలకు పది రూపాయలు చెల్లిస్తే సరిపోతుంది. గడువు దాటితే రోజుకు రెండు వందల యాభై రూపాయల చొప్పున గరిష్టంగా ఇరవై ఐదు వేల జరిమానా విధిస్తారు.'
        },
        {
          chapter_title: 'ఆన్‌లైన్ పోర్టల్ దశ',
          scene_type: 'portal_proof',
          title: 'rtionline.ap.gov.in లో స్థితి పరిశీలన',
          stat_label: 'మొదటి అప్పీల్ గడువు',
          stat_value: '30 రోజులు',
          stat_sub: 'జవాబు రాకపోతే నేరుగా ఫస్ట్ అప్పీల్',
          bullets: [
            'రిజిస్ట్రేషన్ నంబర్ ఉపయోగించి స్థితి తనిఖీ చేయవచ్చు.',
            'తప్పు సమాచారం ఇచ్చినా అప్పీల్ దాఖలు చేయవచ్చు.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'official_page',
            proof_title: 'AP RTI Online Portal — Request Tracking',
            proof_source_label: 'rtionline.ap.gov.in',
            proof_url: 'https://rtionline.ap.gov.in/',
            proof_excerpt:
              'Track status using Registration Number. If no reply is received within 30 days, file a First Appeal online at zero additional fee.',
            proof_highlight: 'First Appeal online at zero additional fee',
            rows: [
              { label: 'Reply Window', value: '30 days (48 hrs life/liberty)' },
              { label: 'First Appeal Fee', value: '₹0' }
            ]
          }),
          chart_bars: [],
          narration:
            'దరఖాస్తు సమర్పించాక వచ్చే రిజిస్ట్రేషన్ నంబర్‌తో పోర్టల్‌లోనే స్థితి చూడవచ్చు. ముప్పై రోజుల్లో సమాధానం రాకపోతే ఎలాంటి అదనపు రుసుము లేకుండా మొదటి అప్పీల్ దాఖలు చేయండి.'
        },
        {
          chapter_title: 'తప్పించుకోవాల్సిన పొరపాట్లు',
          scene_type: 'mistakes_close',
          title: 'ఈ 3 పొరపాట్లు చేయకండి',
          stat_label: 'విజయ సూత్రం',
          stat_value: 'స్పష్టమైన ప్రశ్న',
          stat_sub: 'ఉదా: తేదీ + పని పేరు + రికార్డు కాపీ',
          bullets: [
            '“ఎందుకు” అని కాకుండా “ఏ రికార్డు ప్రకారం” అని అడగండి.',
            'ఒకే దరఖాస్తులో పది వేర్వేరు శాఖల ప్రశ్నలు కలపకండి.',
            'తదుపరి మార్గదర్శి ఏ ప్రభుత్వ సేవ మీద కావాలో తెలియజేయండి.'
          ],
          chart_bars: [],
          narration:
            'అభిప్రాయాలు అడిగే ప్రశ్నల కంటే అధికారిక కాపీలు అడిగితే సమాచారం వేగంగా అందుతుంది. ఒకే దరఖాస్తులో ఒకే శాఖ వివరాలు చేర్చండి. తర్వాత ఏ పౌర సేవ మీద దశలవారీ గైడ్ కావాలో కామెంట్ చేయండి.'
        }
      ],
      sources: [
        { label: 'AP RTI Online Portal', url: 'https://rtionline.ap.gov.in/' },
        { label: 'AP RTI Fee & Penalty Rules (G.O.Ms.No. 454)', url: 'https://filemyrti.com/rti-guide/andhra-pradesh' }
      ]
    }),

    myth_vs_fact: () => ({
      episode_id: 'long_format:myth_vs_fact_mplads',
      mode: 'long_format',
      format: 'myth_vs_fact',
      layout_variant: meta.layout_variant,
      opening_style: meta.opening_style,
      scene_order: meta.scene_order,
      ending_style: meta.ending_style,
      district_te: 'ఆంధ్రప్రదేశ్',
      series_badge: meta.label_te,
      bg_queries: ['Polavaram Project', 'Visakhapatnam Port'],
      title_te: 'MPLADS నిధులపై 3 పెద్ద అపోహలు vs అధికారిక వాస్తవాలు!',
      thumbnail: {
        pill: 'అపోహ vs వాస్తవం',
        big_num: '71.8%',
        title: 'MPLADS నిధులు ఎవరు ఖర్చు చేస్తారు?'
      },
      chapters: [
        {
          chapter_title: 'అపోహ #1',
          scene_type: 'myth_claim',
          title: 'అపోహ: ఎంపీలు ఈ డబ్బును నేరుగా తమ ఖాతాలోకి తీసుకుంటారు',
          stat_label: 'వాస్తవ స్థితి',
          stat_value: 'అబద్ధం',
          stat_sub: 'నిధులు నేరుగా జిల్లా కలెక్టర్ నియంత్రణలోనే ఉంటాయి',
          bullets: [
            'ఎంపీ కేవలం పనులను సిఫార్సు మాత్రమే చేస్తారు.',
            'సాంకేతిక అనుమతి, చెల్లింపులు జిల్లా యంత్రాంగమే పూర్తి చేస్తుంది.',
            'వ్యక్తిగత ఖర్చుకు ఈ నిధిలో ఒక్క పైసా కూడా వాడకూడదు.'
          ],
          chart_bars: [],
          narration:
            'చాలా మంది అనుకునే మొదటి అపోహ ఏమిటంటే, పార్లమెంట్ సభ్యుల అభివృద్ధి నిధులను ఎంపీలు నేరుగా జేబులో పెట్టుకుంటారని. కానీ నిబంధనల ప్రకారం అది పూర్తిగా తప్పు. ఎంపీ కేవలం పనుల ప్రతిపాదనలు మాత్రమే పంపుతారు; చెల్లింపులన్నీ జిల్లా కలెక్టర్ ఆమోదంతోనే జరుగుతాయి.'
        },
        {
          chapter_title: 'అధికారిక మార్గదర్శకం',
          scene_type: 'order_proof',
          title: 'ఎస్సీ, ఎస్టీ నిధుల తప్పనిసరి నిబంధన',
          stat_label: 'వార్షిక పరిమితి',
          stat_value: '₹5 కోట్లు/ఏడాది',
          stat_sub: '15% SC • 7.5% ST తప్పనిసరి కేటాయింపు',
          bullets: [
            'ప్రతి ఏడాది విడుదలయ్యే మొత్తం నిధిలో కనీసం 22.5% షెడ్యూల్డ్ వర్గాలకే వెళ్లాలి.',
            'ప్రతిపాదించిన పనులను డిజిటల్ పోర్టల్‌లో నమోదు చేయాలి.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'order_excerpt',
            proof_title: 'MPLADS Guidelines — Fund Release & Mandatory Share',
            proof_source_label: 'mplads.gov.in / eSAKSHI',
            proof_url: 'https://mplads.gov.in/',
            proof_excerpt:
              'Each MP is entitled to recommend works up to Rs. 5 crore per annum. At least 15% of funds must benefit SC areas and 7.5% ST areas.',
            proof_highlight: '15% SC areas and 7.5% ST areas',
            rows: [
              { label: 'Annual Limit', value: '₹5 Crore per MP' },
              { label: 'Implementing Agency', value: 'District Authority' }
            ]
          }),
          chart_bars: [],
          narration:
            'ఇక రెండో వాస్తవం ఈ అధికారిక మార్గదర్శకంలో ఉంది. ప్రతి ఎంపీకి ఏడాదికి ఐదు కోట్ల రూపాయల వరకు పనులు సిఫార్సు చేసే హక్కు ఉంది. అందులో పదిహేను శాతం ఎస్సీ ప్రాంతాలకు, ఏడున్నర శాతం ఎస్టీ ప్రాంతాలకు కచ్చితంగా కేటాయించాలి.'
        },
        {
          chapter_title: 'వాస్తవ గణాంకాల చార్ట్',
          scene_type: 'fact_verdict_chart',
          title: 'డిసెంబర్ 2026 నాటికి ఏపీ MPLADS వినియోగం',
          stat_label: 'ఇంకా ఖర్చు కానిది',
          stat_value: '71.8%',
          stat_sub: 'ఏపీలోని 37 ఎంపీల మొత్తం నిధి',
          bullets: [
            'విడుదలైన నిధులు: ₹584.67 కోట్లు.',
            'వాస్తవంగా ఖర్చయినవి: ₹164.81 కోట్లు.'
          ],
          chart_bars: [
            { label: 'విడుదలైనవి', value: 584.67, display: '₹584.67 కోట్లు' },
            { label: 'ఖర్చయినవి', value: 164.81, display: '₹164.81 కోట్లు' }
          ],
          narration:
            'ఇక్కడే అసలు ఆసక్తికరమైన నిజం కనిపిస్తోంది. డిసెంబర్ రెండు వేల ఇరవై ఆరు నాటికి ఆంధ్రప్రదేశ్ ఎంపీలకు ఐదు వందల ఎనభై నాలుగు కోట్ల అరవై ఏడు లక్షలు విడుదల కాగా, ఖర్చయినవి నూట అరవై నాలుగు కోట్ల ఎనభై ఒక లక్షలు మాత్రమే. అంటే డెబ్బై ఒక పాయింట్ ఎనిమిది శాతం నిధులు ఇంకా ఖాతాల్లోనే ఉన్నాయి.'
        },
        {
          chapter_title: 'eSAKSHI పోర్టల్ సాక్ష్యం',
          scene_type: 'portal_proof',
          title: 'పనులు ఎందుకు ఆలస్యం అవుతున్నాయో మీరే చూడండి',
          stat_label: 'లైవ్ ట్రాకింగ్',
          stat_value: 'eSAKSHI',
          stat_sub: 'అందరికీ అందుబాటులో ఉండే ప్రభుత్వ పోర్టల్',
          bullets: [
            'నియోజకవర్గం వారీగా మంజూరైన పనులు, పూర్తయిన పనులు కనిపిస్తాయి.',
            'ఆన్-లైన్ పోర్టల్‌లో వ్యక్తిగత పౌరుల ఫోన్ నంబర్లు బహిరంగంగా ఉండవు.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'official_page',
            proof_title: 'eSAKSHI — Public Works Dashboard',
            proof_source_label: 'mplads.gov.in (PIB Aug 2025)',
            proof_url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2155040',
            proof_excerpt:
              'Citizens can view constituency-wise recommended, sanctioned, and completed MPLADS works publicly on the eSAKSHI portal.',
            proof_highlight: 'recommended, sanctioned, and completed MPLADS works',
            rows: [
              { label: 'Trackable Status', value: 'Recommended / Sanctioned / Done' },
              { label: 'Public Access', value: 'No login required' }
            ]
          }),
          chart_bars: [],
          narration:
            'ఇది మూడో అపోహను తొలగిస్తుంది — ఈ వివరాలు రహస్యం కాదు. ఈ-సాక్షి పోర్టల్‌లో ఏ పౌరుడైనా లాగిన్ అవసరం లేకుండానే తన నియోజకవర్గ పనుల పురోగతిని తనిఖీ చేయవచ్చు.'
        },
        {
          chapter_title: 'వాస్తవ సారాంశం',
          scene_type: 'summary_close',
          title: 'నిజం ఒక్క వాక్యంలో',
          stat_label: 'తుది తీర్పు',
          stat_value: 'పబ్లిక్ ఆడిట్',
          stat_sub: 'ప్రశ్నించే ప్రజలే నిధుల వినియోగాన్ని పెంచుతారు',
          bullets: [
            'అపోహలను నమ్మకుండా పోర్టల్ గణాంకాలను పరిశీలించండి.',
            'మీరు ఇంకా ఏ ప్రభుత్వ అపోహను పరిశీలించాలనుకుంటున్నారో రాయండి.'
          ],
          chart_bars: [],
          narration:
            'సారాంశం ఏమిటంటే, ఎంపీ నిధులు వ్యక్తిగత డబ్బు కాదు, ప్రతి రూపాయికీ ఆన్‌లైన్ లెక్క ఉంటుంది. తదుపరి అపోహ వర్సెస్ వాస్తవం ఎపిసోడ్‌లో ఏ అంశాన్ని పరీక్షించాలో కామెంట్ చేయండి.'
        }
      ],
      sources: [
        { label: 'MPLADS / eSAKSHI Official Portal', url: 'https://mplads.gov.in/' },
        { label: 'PIB Press Release — eSAKSHI Dashboard (Aug 11, 2025)', url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2155040' }
      ]
    }),

    comparison: () => ({
      episode_id: 'long_format:comparison_rural_vs_urban_grants',
      mode: 'long_format',
      format: 'comparison',
      layout_variant: meta.layout_variant,
      opening_style: meta.opening_style,
      scene_order: meta.scene_order,
      ending_style: meta.ending_style,
      district_te: 'ఆంధ్రప్రదేశ్',
      series_badge: meta.label_te,
      bg_queries: ['Prakasam Barrage', 'Vijayawada'],
      title_te: 'గ్రామ పంచాయతీలు vs మున్సిపాలిటీలు: 16వ ఆర్థిక సంఘం నిధుల పోలిక!',
      thumbnail: {
        pill: 'సంపూర్ణ పోలిక',
        big_num: '₹16,627Cr vs ₹12,158Cr',
        left_tag: 'గ్రామీణ',
        right_tag: 'పట్టణ',
        title: 'మీ పల్లెకు ఎంత? పట్టణానికి ఎంత?'
      },
      chapters: [
        {
          chapter_title: 'పోలిక పరిచయం',
          scene_type: 'contrast_intro',
          title: 'రెండు వ్యవస్థలు — ఒకే ప్రజా లక్ష్యం',
          stat_label: 'మొత్తం సిఫార్సు (2026–31)',
          stat_value: '₹28,785 కోట్లు',
          stat_sub: '16వ ఆర్థిక సంఘం (ఆంధ్రప్రదేశ్ స్థానిక సంస్థలు)',
          bullets: [
            'గ్రామ పంచాయతీలు: తాగునీరు, వీధి దీపాలు, పారిశుధ్యం.',
            'పట్టణ స్థానిక సంస్థలు: డ్రైనేజీ, చెత్త నిర్వహణ, రోడ్లు.',
            'రెండింటికీ సొంత ఆదాయ మార్గాలు పరిమితం.'
          ],
          chart_bars: [],
          narration:
            'పల్లెటూరి రోడ్డు, పట్టణంలో డ్రైనేజీ — ఈ రెండింటినీ చూసుకోవాల్సింది స్థానిక సంస్థలే. పదహారో ఆర్థిక సంఘం రాబోయే ఐదేళ్లకు ఆంధ్రప్రదేశ్ స్థానిక సంస్థలకు ఇరవై ఎనిమిది వేల ఏడు వందల ఎనభై ఐదు కోట్ల రూపాయలు సిఫార్సు చేసింది. ఈరోజు గ్రామీణ, పట్టణ సంస్థల వాటాలను పక్కపక్కనే పెట్టి పోల్చి చూద్దాం.'
        },
        {
          chapter_title: '5వ SFC నివేదిక ఆధారం',
          scene_type: 'order_proof',
          title: 'రాష్ట్ర పన్ను ఆదాయంలో స్థానిక వాటా',
          stat_label: 'ప్రస్తుత వాటా',
          stat_value: '1.16%',
          stat_sub: 'ఆంధ్రప్రదేశ్ 5వ రాష్ట్ర ఆర్థిక సంఘం నివేదిక',
          bullets: [
            '29 రాజ్యాంగ అంశాలలో బదిలీ అయినవి 10 మాత్రమే.',
            'పంచాయతీల సొంత ఆదాయం కేవలం 17.51%.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'order_excerpt',
            proof_title: 'AP 5th State Finance Commission (2025–30) Summary',
            proof_source_label: 'apfinance.gov.in',
            proof_url: 'https://apfinance.gov.in/images/V_SFC_report_2025_2030.pdf',
            proof_excerpt:
              'Local bodies receive 1.16% of State Own Tax Revenue. Only 10 out of 29 Eleventh Schedule functions are fully devolved to Gram Panchayats.',
            proof_highlight: '1.16% of State Own Tax Revenue | 10 out of 29 functions',
            rows: [
              { label: 'Own Revenue Share', value: '17.51%' },
              { label: 'Devolved Functions', value: '10 / 29' }
            ]
          }),
          chart_bars: [],
          narration:
            'ఐదో రాష్ట్ర ఆర్థిక సంఘం పత్రం ఒక ముఖ్యమైన లోటును చూపుతోంది. రాష్ట్ర సొంత పన్ను ఆదాయంలో స్థానిక సంస్థలకు చేరే వాటా కేవలం ఒక పాయింట్ ఒకటి ఆరు శాతం మాత్రమే. ఇరవై తొమ్మిది అధికారాలలో పది మాత్రమే పంచాయతీలకు ఇచ్చారు.'
        },
        {
          chapter_title: 'గ్రామీణ vs పట్టణ చార్ట్',
          scene_type: 'comparison_chart',
          title: '2026–31 కేంద్ర గ్రాంట్ల పంపిణీ',
          stat_label: 'గ్రామీణ వాటా అధికం',
          stat_value: '57.8%',
          stat_sub: 'గ్రామీణ ₹16,627 కోట్లు • పట్టణ ₹12,158 కోట్లు',
          bullets: [
            'గ్రామీణ స్థానిక సంస్థలు: ₹16,627 కోట్లు.',
            'పట్టణ స్థానిక సంస్థలు: ₹12,158 కోట్లు.',
            'రెండు వర్గాలకూ టైడ్ & అన్‌టైడ్ గ్రాంట్లు ఉంటాయి.'
          ],
          chart_bars: [
            { label: 'గ్రామీణ సంస్థలు', value: 16627, display: '₹16,627 కోట్లు' },
            { label: 'పట్టణ సంస్థలు', value: 12158, display: '₹12,158 కోట్లు' }
          ],
          narration:
            'పట్టణాలతో పోలిస్తే గ్రామీణ సంస్థలకు నాలుగు వేల నాలుగు వందల అరవై తొమ్మిది కోట్ల రూపాయలు అధికంగా కేటాయించారు. అంటే మొత్తం నిధులలో దాదాపు యాభై ఎనిమిది శాతం గ్రామాలకు, నలభై రెండు శాతం పట్టణాలకు దక్కుతాయి.'
        },
        {
          chapter_title: '16వ ఆర్థిక సంఘం పోర్టల్',
          scene_type: 'official_page_proof',
          title: 'నిధులు విడుదల కావడానికి షరతులు',
          stat_label: 'ముఖ్య షరతు',
          stat_value: 'సమయానికి ఎన్నికలు',
          stat_sub: 'సకాలంలో ఆడిట్ & స్థానిక ఎన్నికలు తప్పనిసరి',
          bullets: [
            'ఆన్‌లైన్ ఆడిట్ ఖాతాలు పూర్తి చేసిన సంస్థలకే తదుపరి విడత నిధులు.',
            'వ్యక్తిగత లబ్ధిదారుల ఆధార్ సంఖ్యలు (1234 5678 9012) బహిరంగపరచరు.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'official_page',
            proof_title: '16th Finance Commission Local Body Grant Conditions',
            proof_source_label: 'The Hindu (Aug 20, 2026)',
            proof_url: 'https://www.thehindu.com/news/national/andhra-pradesh/local-body-polls-in-andhra-pradesh-a-race-against-time-for-funds-constitutional-compliance-explainer/article71367848.ece',
            proof_excerpt:
              'Release of grants is tied to timely local body elections, audited online accounts, and functional State Finance Commission compliance. Sample ID 1234 5678 9012 masked.',
            proof_highlight: 'timely local body elections, audited online accounts',
            rows: [
              { label: 'Rural Grants', value: '₹16,627 Cr' },
              { label: 'Urban Grants', value: '₹12,158 Cr' }
            ]
          }),
          chart_bars: [],
          narration:
            'ఈ నిధులు రావడానికి ప్రధాన షరతులు ఉన్నాయి. సమయానికి స్థానిక ఎన్నికలు నిర్వహించాలి, ఖాతాల ఆడిట్ ఆన్‌లైన్‌లో ఉంచాలి. అప్పుడే కేంద్రం నుంచి తదుపరి విడత గ్రాంట్లు విడుదలవుతాయి.'
        },
        {
          chapter_title: 'మీ ప్రాంతం పరిస్థితి ఏంటి?',
          scene_type: 'reader_prompt_close',
          title: 'పల్లె లేదా పట్టణం — ఏది ఎక్కువ మెరుగుపడాలి?',
          stat_label: 'మీ సమాధానం',
          stat_value: 'కామెంట్ చేయండి',
          stat_sub: 'తదుపరి పోలిక కోసం మీ సూచనలు',
          bullets: [
            'మీరు గ్రామంలో ఉంటున్నారా లేక పట్టణంలోనా?',
            'మీ ప్రాంతంలో మొదటి ప్రాధాన్యత ఏ సౌకర్యానికి ఇవ్వాలి?'
          ],
          chart_bars: [],
          narration:
            'మీరు ఉంటున్నది గ్రామంలోనా లేక పట్టణంలోనా? అక్కడ నీరు, రోడ్లు, డ్రైనేజీలో ముందు ఏది మారాలో కామెంట్‌లో పంచుకోండి.'
        }
      ],
      sources: [
        { label: 'AP 5th State Finance Commission Report (2025–30)', url: 'https://apfinance.gov.in/images/V_SFC_report_2025_2030.pdf' },
        { label: 'The Hindu — 16th Finance Commission AP Allocation', url: 'https://www.thehindu.com/news/national/andhra-pradesh/local-body-polls-in-andhra-pradesh-a-race-against-time-for-funds-constitutional-compliance-explainer/article71367848.ece' }
      ]
    }),

    qa: () => ({
      episode_id: 'long_format:qa_gram_sabha_and_rights',
      mode: 'long_format',
      format: 'qa',
      layout_variant: meta.layout_variant,
      opening_style: meta.opening_style,
      scene_order: meta.scene_order,
      ending_style: meta.ending_style,
      district_te: 'ఆంధ్రప్రదేశ్',
      series_badge: meta.label_te,
      bg_queries: ['Kurnool', 'Rajahmundry'],
      title_te: 'మీ 3 పెద్ద ప్రశ్నలు: గ్రామ సభలో ఏం అడగాలి? జవాబు రాకపోతే ఏం చేయాలి?',
      thumbnail: {
        pill: 'ప్రశ్న & సమాధానం',
        big_num: '2 సార్లు/ఏడాది',
        title: 'గ్రామ సభ & మీ చట్టపరమైన హక్కులు'
      },
      chapters: [
        {
          chapter_title: 'ప్రశ్న 1',
          scene_type: 'question_one',
          title: 'ప్రశ్న: గ్రామ సభకు నేను హాజరు కావచ్చా?',
          stat_label: 'సూటి సమాధానం',
          stat_value: 'అవును!',
          stat_sub: 'ఓటు హక్కు ఉన్న ప్రతి ఒక్కరూ సభ్యులే',
          bullets: [
            'సెక్షన్ 6 ప్రకారం ప్రత్యేక ఆహ్వానం అవసరం లేదు.',
            'ఏడాదికి కనీసం 2 సార్లు గ్రామ సభ జరగడం తప్పనిసరి.',
            'ఆదాయ వ్యయాలు, కొత్త పనులు, లబ్ధిదారుల జాబితాలపై ప్రశ్నించవచ్చు.'
          ],
          chart_bars: [],
          narration:
            'మొదటి ప్రశ్న మన ప్రేక్షకులలో చాలా మంది అడిగారు. సాధారణ పౌరుడిగా నేను గ్రామ సభకు వెళ్లి ప్రశ్నించవచ్చా? సమాధానం స్పష్టంగా అవును. మీకు ఆ గ్రామంలో ఓటు హక్కు ఉంటే, మీరు అధికారికంగా గ్రామ సభ సభ్యులే. ఎలాంటి ప్రత్యేక ఆహ్వానం లేకుండా హాజరు కావచ్చు.'
        },
        {
          chapter_title: 'చట్టపరమైన ఆధారం',
          scene_type: 'official_page_proof',
          title: 'ఏపీ పంచాయతీ రాజ్ చట్టం — సెక్షన్ 6',
          stat_label: 'తప్పనిసరి సమావేశాలు',
          stat_value: '2 / ఏడాది',
          stat_sub: 'ఆడిట్, పనుల జాబితా చర్చించాలి',
          bullets: [
            'గ్రామ సభలో వార్షిక ఆడిట్ నివేదికను తప్పనిసరిగా ఉంచాలి.',
            'ముఖ్య తీర్మానాలపై మీ సూచనలు నమోదు చేయించవచ్చు.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'official_page',
            proof_title: 'AP Panchayat Raj Act, 1994 — Section 6 (Gram Sabha)',
            proof_source_label: 'indiacode.ecourtsindia.com',
            proof_url: 'https://indiacode.ecourtsindia.com/andhra-pradesh-panchayat-raj-act-1994/section/6/',
            proof_excerpt:
              'There shall be a Gram Sabha for every village consisting of persons registered in the electoral rolls. The Gram Sabha shall meet at least twice every year to review annual statement of accounts and audit notes.',
            proof_highlight: 'meet at least twice every year to review annual statement of accounts',
            rows: [
              { label: 'Eligibility', value: 'Registered Village Voter' },
              { label: 'Key Agenda', value: 'Accounts, Audit & Works' }
            ]
          }),
          chart_bars: [],
          narration:
            'ఆంధ్రప్రదేశ్ పంచాయతీ రాజ్ చట్టం సెక్షన్ ఆరు ఈ హక్కును రక్షిస్తోంది. ఓటర్ల జాబితాలో పేరు ఉన్న ప్రతి పౌరుడూ ఏడాదికి కనీసం రెండుసార్లు జరిగే గ్రామ సభలో లెక్కలు, ఆడిట్ నోట్స్ అడగవచ్చు.'
        },
        {
          chapter_title: 'ప్రశ్న 2 & పోలిక',
          scene_type: 'question_two_chart',
          title: 'ప్రశ్న: సర్పంచ్ గౌరవ వేతనం ఎంత? ఎప్పటినుంచి మారలేదు?',
          stat_label: 'మార్పు లేని కాలం',
          stat_value: '11+ ఏళ్లు',
          stat_sub: '2015 సెప్టెంబర్ జీఓ ప్రకారం ₹3,000/నెల',
          bullets: [
            'వార్డు సభ్యుడికి నెలవారీ గౌరవ వేతనం: ₹0.',
            'సర్పంచ్‌కు నెలవారీ గౌరవ వేతనం: ₹3,000.',
            'జెడ్పీ చైర్‌పర్సన్ గౌరవ వేతనం: ₹40,000.'
          ],
          chart_bars: [
            { label: 'జెడ్పీ చైర్‌పర్సన్', value: 40000, display: '₹40,000' },
            { label: 'ఎంపీపీ / జెడ్పీటీసీ', value: 6000, display: '₹6,000' },
            { label: 'సర్పంచ్', value: 3000, display: '₹3,000' }
          ],
          narration:
            'రెండో ప్రశ్న: మన గ్రామ సర్పంచ్‌కు ప్రభుత్వం ఎంత వేతనం ఇస్తుంది? రెండు వేల పదిహేను సెప్టెంబర్ ఉత్తర్వు ప్రకారం నెలకు మూడు వేల రూపాయలే. పదకొండు ఏళ్లుగా అది పెరగలేదు. వార్డు సభ్యుడికైతే సున్నా రూపాయలు.'
        },
        {
          chapter_title: 'ప్రశ్న 3 — చర్య ఫారమ్',
          scene_type: 'form_proof',
          title: 'ప్రశ్న: గ్రామ సభలో సమాధానం రాకపోతే ఏం చేయాలి?',
          stat_label: 'పరిష్కార మార్గం',
          stat_value: '3 మార్గాలు',
          stat_sub: 'ఆన్‌లైన్ ఫిర్యాదు • ఆర్టీఐ • ఆడిట్',
          bullets: [
            'మొదట లిఖితపూర్వకంగా దరఖాస్తు చేసి రశీదు తీసుకోండి.',
            'అర్హత లేని ఫీజులు అడగకూడదు; అవసరమైతే ఉచిత ఆర్టీఐ వాడండి.'
          ],
          proof_screen: sanitizeProofScreen({
            proof_type: 'form',
            proof_title: 'Citizen Escalation Checklist (Redacted)',
            proof_source_label: 'AP Public Grievance & RTI',
            proof_url: 'https://rtionline.ap.gov.in/',
            proof_excerpt:
              '1. Written request at Gram Panchayat office. 2. Check eGramSwaraj vouchers. 3. File free RTI if unanswered. Contact PAN ABCDE1234F masked.',
            proof_highlight: 'Written request -> eGramSwaraj -> Free RTI',
            rows: [
              { label: 'Option A', value: 'Gram Sabha Minutes Copy' },
              { label: 'Option B', value: 'eGramSwaraj Online Check' },
              { label: 'Option C', value: 'Free RTI Application (₹0)' }
            ]
          }),
          chart_bars: [],
          narration:
            'మూడో ప్రశ్నకు సూటి సమాధానం ఈ చెక్‌లిస్ట్‌లో ఉంది. గ్రామ సభలో జవాబు దొరక్కపోతే లిఖితపూర్వక దరఖాస్తు ఇవ్వండి, ఈ-గ్రామ్ స్వరాజ్ బిల్లులు చూడండి, అయినా స్పందన లేకపోతే ఉచిత ఆర్టీఐ వేయండి.'
        },
        {
          chapter_title: 'మీ తర్వాతి ప్రశ్న',
          scene_type: 'next_question_close',
          title: 'తదుపరి Q&A లో మీ ప్రశ్న రావాలంటే?',
          stat_label: 'కామెంట్ చేయండి',
          stat_value: '#AskPublicPunch',
          stat_sub: 'ఎంపికైన ప్రశ్నలకు ఆధారాలతో సమాధానం',
          bullets: [
            'రోడ్లు, పించన్లు, బడ్జెట్, హక్కులు — ఏ ప్రశ్న అయినా అడగండి.',
            'వ్యక్తిగత ఫోన్ నంబర్లు, ఆధార్ వివరాలు కామెంట్‌లో రాయకండి.'
          ],
          chart_bars: [],
          narration:
            'మీ గ్రామ సమస్యలు లేదా ప్రభుత్వ హక్కులపై ఏ ప్రశ్న ఉన్నా కామెంట్‌లో అడగండి. వచ్చే ప్రశ్న & సమాధానం వీడియోలో మీ ప్రశ్నకు ఆధారాలతో జవాబు ఇస్తాం.'
        }
      ],
      sources: [
        { label: 'AP Panchayat Raj Act, 1994 — Section 6', url: 'https://indiacode.ecourtsindia.com/andhra-pradesh-panchayat-raj-act-1994/section/6/' },
        { label: 'AP G.O.Ms.No. 89 (07.09.2015) — PRI Honorarium', url: 'https://teachernews.in/ap-go-89-enhancement-of-honorarium-to/' },
        { label: 'AP RTI Online Portal', url: 'https://rtionline.ap.gov.in/' }
      ]
    })
  };

  return builders[fmt]();
}
