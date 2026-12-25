/**
 * Pure metadata, title truncation, and validation helpers for
 * 1280x720 long thumbnails and 1080x1920 vertical Reel/Short covers.
 */

export const COVER_MODES = Object.freeze(['number_contrast', 'landmark_photo', 'abc_boxes']);

/** Build a clean Telugu title under maxLen characters, NEVER cutting mid-word. */
export function buildCleanTitleTe(text = '', maxLen = 60) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'పబ్లిక్ పంచ్';
  if (cleaned.length <= maxLen) return cleaned;

  const words = cleaned.split(' ');
  let out = '';
  for (const w of words) {
    const candidate = out ? `${out} ${w}` : w;
    if (candidate.length <= maxLen) {
      out = candidate;
    } else {
      break;
    }
  }
  return out || cleaned.slice(0, maxLen).trim();
}

/** Trim cover headline to at most maxWords words. */
export function capWords(text = '', maxWords = 5) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.slice(0, maxWords).join(' ');
}

/** Count words in cover text. */
export function countWords(text = '') {
  return String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
}

/**
 * Validate cover rules:
 * - max 5 words
 * - town/district name present
 * - thumbnail text differs from title_te
 * - no red arrows or fake reactions
 */
export function validateCoverRules(cover = {}, titleTe = '') {
  const errors = [];
  const headline = String(cover.headline || '').trim();
  if (!headline) errors.push('Cover headline is empty.');
  if (countWords(headline) > 5) {
    errors.push(`Cover headline exceeds 5 words (${countWords(headline)}): "${headline}".`);
  }
  if (!String(cover.town || '').trim()) {
    errors.push('Town/district name is required on cover.');
  }
  if (titleTe && headline && headline.toLowerCase() === String(titleTe).trim().toLowerCase()) {
    errors.push('Thumbnail text must differ from title_te.');
  }
  if (/[➡➔➜➝➞➤►]|SHOCKING|OMG|UNBELIEVABLE|షాక్|నమ్మలేరు/i.test(headline)) {
    errors.push('Fake reactions or arrows are forbidden on covers.');
  }
  return { ok: errors.length === 0, errors };
}

/** Derive vertical cover metadata automatically from a Reel/Short payload. */
export function buildCoverDataFromPayload(data = {}) {
  const town = String(data.district_te || data.city || 'ఆంధ్రప్రదేశ్').replace(/\s*జిల్లా\s*$/u, '').trim() || 'ఆంధ్రప్రదేశ్';
  const slot = String(data.slot || '').toLowerCase();
  const titleTe = buildCleanTitleTe(data.title_te || data.headline_te || data.hook_te || town, 60);

  if (slot === 'mla_vote') {
    return {
      mode: 'abc_boxes',
      town,
      headline: capWords('ఒక కోటి ఏ పని?', 5),
      big_num: '₹1 కోటి',
      contrast_num: '',
      boxes: ['A రోడ్లు', 'B నీరు', 'C స్కూళ్లు'],
      accent: '#FFD166',
      accent2: '#2ECC71',
      has_bg_photo: Boolean(data.has_bg_photo),
      title_te: titleTe
    };
  }

  if (data.is_true_false || slot === 'true_false') {
    return {
      mode: 'landmark_photo',
      town,
      headline: capWords('నిజమా లేక అబద్ధమా?', 5),
      big_num: '?',
      contrast_num: '',
      boxes: [],
      accent: '#FFD166',
      accent2: '#2ECC71',
      has_bg_photo: Boolean(data.has_bg_photo),
      title_te: titleTe
    };
  }

  if (slot === 'meet_mp') {
    return {
      mode: 'number_contrast',
      town,
      headline: capWords('నెలకు ఎంపీ జీతభత్యాలు', 5),
      big_num: '₹2.86L',
      contrast_num: '₹3,000',
      boxes: [],
      accent: '#FFD166',
      accent2: '#FF6B6B',
      // Never put politician faces beside pay/debt figures
      allow_portrait: false,
      has_bg_photo: false,
      title_te: titleTe
    };
  }

  if (slot === 'meet_mla' || slot === 'mla_queue') {
    return {
      mode: 'number_contrast',
      town,
      headline: capWords('ఎమ్మెల్యే జీతం vs సర్పంచ్', 5),
      big_num: '₹1.25L',
      contrast_num: '₹3,000',
      boxes: [],
      accent: '#FFD166',
      accent2: '#FF6B6B',
      allow_portrait: false,
      has_bg_photo: false,
      title_te: titleTe
    };
  }

  const rawNum = String(data.amount_display || '').trim();
  const hasDigit = /\d/.test(rawNum);
  const textForNums = `${data.headline_te || ''} ${data.summary_te || ''}`;
  const foundNums = [...new Set((textForNums.match(/\d[\d,]*(?:\.\d+)?/g) || []).slice(0, 2))];

  if (foundNums.length >= 2) {
    return {
      mode: 'number_contrast',
      town,
      headline: capWords(data.cover_headline_te || `${town} అరుదైన వాస్తవం`, 5),
      big_num: foundNums[0],
      contrast_num: foundNums[1],
      left_tag: 'సంఖ్య 1',
      right_tag: 'సంఖ్య 2',
      impact_text: 'అసలు నిజం!',
      boxes: [],
      accent: '#FFE500',
      accent2: '#E50914',
      has_bg_photo: Boolean(data.has_bg_photo),
      title_te: titleTe
    };
  }

  return {
    mode: hasDigit || foundNums.length === 1 ? 'number_contrast' : 'landmark_photo',
    town,
    headline: capWords(data.cover_headline_te || (hasDigit ? 'మీ పన్ను లెక్క ఇదే' : 'ఇది మీకు తెలుసా?'), 5),
    big_num: hasDigit ? rawNum.slice(0, 14) : foundNums[0] || town,
    contrast_num: '',
    left_tag: town,
    impact_text: 'అసలు నిజం!',
    boxes: [],
    accent: '#FFE500',
    accent2: '#E50914',
    has_bg_photo: Boolean(data.has_bg_photo),
    title_te: titleTe
  };
}
