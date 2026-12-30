/* Signature "అవ్వ లెక్క" scenes:
 * avva_reaction, avva_slate, avva_punchline.
 * Topic-neutral, data-driven only: conversion formula and unit come strictly from code/config.
 */
(function (root) {
  'use strict';

  const C = root.PP_CORE;
  const CH = root.PP_CHARS;
  const PR = root.PP_PROPS;
  const ST = root.PP_SETTINGS;
  const BG = root.PP_BG;
  const { sTime } = root.PP_SCENE_TIME;

  function drawBgForSetting(K, setting, t, mood = 'normal') {
    if (String(mood || '').toLowerCase() === 'serious') {
      return BG.bgSeriousSlate(K, t);
    }
    if (setting && ST && ST.SETTINGS[setting]) {
      return ST.drawSetting(K, setting, t);
    }
    return BG.bgIndigoRays(K, t);
  }

  function drawSeriesTag(K, data) {
    const tag = data.badge_tag || (data.is_sample ? 'SAMPLE' : '');
    if (!tag) return;
    K.pill(tag, K.safe.left, K.isVert ? 82 : 54, K.isVert ? 34 : 26, K.PALETTE.gold, K.PALETTE.brown, 'left', K.safe.width);
  }

  function titleColorForSetting(K, setting, mood = 'normal') {
    if (String(mood || '').toLowerCase() === 'serious') {
      return '#ECEFF1';
    }
    const bgHex = (setting && ST && ST.SETTING_BG_HEX && ST.SETTING_BG_HEX[setting]) || '#24126A';
    return K.pickContrastColor(bgHex, ['#FFFFFF', '#1C120C', '#FFC22E', '#06343A']);
  }

  function hasText(v) {
    return typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined && String(v).trim().length > 0;
  }

  const A = {};

  // 20. avva_reaction (dignified Avva reaction with chosen expression & setting)
  A.avva_reaction = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, popWrap, isVert, safe } = K;
    const expr = data.mood === 'serious' && data.expression === 'laughing' ? 'sad' : (data.expression || 'shocked');
    const line = data.line || data.reaction_line || '';
    const title = data.title || '';
    const floorY = drawBgForSetting(K, data.setting, t, data.mood);
    drawSeriesTag(K, data);

    const kLine = Math.max(0.88, back(p(t, sTime(cues, 0, dur, 0.05), sTime(cues, 0, dur, 0.05) + 0.35)));
    const titleCol = titleColorForSetting(K, data.setting, data.mood);

    if (isVert) {
      // Do not print the same words twice: when the title is the spoken line, the bubble carries it.
      const showTitle = hasText(title) && title.trim() !== String(line).trim();
      if (showTitle) popWrap(title, safe.cx, 195, 64, titleCol, p(t, 0, 0.35), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(line)) {
        PR.speechBubble(K, safe.cx, showTitle ? 550 : 460, safe.width, showTitle ? 400 : 560, line, { scale: kLine, tail: 'bottom', fontSize: showTitle ? 92 : 112, maxLines: 4, bg: PALETTE.paper, fg: PALETTE.crimsonDark });
      }
      CH.granny(K, safe.cx, floorY + 12, 1.24, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'shocked' && data.mood !== 'serious' ? 1 : 0,
        sari: data.sari || PALETTE.pink,
        bor: PALETTE.gold
      });
    } else {
      if (hasText(title)) popWrap(title, 120, 190, 74, titleCol, p(t, 0, 0.35), 960, 'left', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(line)) {
        PR.speechBubble(K, 680, 560, 1020, 340, line, { scale: kLine, tail: 'right', fontSize: 58, bg: PALETTE.paper, fg: PALETTE.crimsonDark });
      }
      CH.granny(K, 1580, floorY + 12, 1.26, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'shocked' && data.mood !== 'serious' ? 1 : 0,
        sari: data.sari || PALETTE.pink,
        bor: PALETTE.gold
      });
    }
  };

  // 21. avva_slate (traditional Telugu wooden-framed slate పలక animating code-calculated math)
  A.avva_slate = (K, t, dur, data = {}, cues = {}) => {
    const { c, PALETTE, p, out, back, at, rr, ci, popWrap, txFit, isVert, safe } = K;
    const title = data.title || 'అవ్వ లెక్క — పలకపై';
    const formula = String(data.formula || '');
    const resultLabel = String(data.result_label || '');
    const resultVal = C.parseNumeric(data.value);
    const resultDisplay = String(data.result_display || (resultVal !== null ? C.fmt(resultVal, Number.isInteger(resultVal) ? 0 : 1) : ''));
    const unitNote = String(data.unit_note || '');
    const expr = data.mood === 'serious' && data.expression === 'laughing' ? 'worried' : (data.expression || 'proud');

    const floorY = drawBgForSetting(K, data.setting, t, data.mood);
    drawSeriesTag(K, data);

    const tFormula = 0.0;
    const tResult = 0.14;
    const formulaProg = Math.max(0.85, out(p(t, tFormula, 0.5)));
    const resProg = out(p(t, tResult, 0.78));
    const chalkPulse = 1 + 0.03 * Math.sin(t * 4.5);

    // The board hangs and swings a little, so a long sum never looks like a frozen picture.
    const swing = isVert && dur > 5 ? Math.sin(t * 2.4) * 0.012 : 0;
    const drawSlateBoard = (cx, cy, w, h) => {
      at(cx, cy, () => {
        rr(-w / 2 + 12, -h / 2 + 16, w, h, 32, 'rgba(0,0,0,.28)');
        rr(-w / 2, -h / 2, w, h, 32, '#8A522A', '#5B3318', 10);
        rr(-w / 2 + 28, -h / 2 + 28, w - 56, h - 56, 18, '#1A2622');
        for (let i = 0; i < 18; i++) {
          const dx = (C.R(i * 3 + 1) - 0.5) * (w - 110);
          const dy = (C.R(i * 5 + 2) - 0.5) * (h - 110);
          ci(dx, dy, 2 + C.R(i * 7) * 5, 'rgba(255,255,255,.06)');
        }
        rr(-w / 2 + 54, -h / 2 + 74, (w - 108) * formulaProg, 5, 3, 'rgba(255,255,255,.35)');

        if (formulaProg > 0 && hasText(formula)) {
          txFit(formula, 0, -h * 0.14, isVert ? 54 : 56, '#E8F5E9', w - 90, 'center', 'Noto', isVert ? 34 : 24, true);
        }

        if (resProg > 0) {
          rr(-w * 0.36, -h * 0.01, w * 0.72 * resProg, 6, 3, PALETTE.gold);
        }

        if (resProg > 0) {
          const shownNum = resultVal !== null && resProg < 0.96
            ? C.fmt(resultVal * resProg, Number.isInteger(resultVal) ? 0 : 1)
            : resultDisplay;
          at(0, h * 0.19, () => {
            txFit(shownNum, 0, 0, isVert ? 116 : 122, PALETTE.gold, w - 90, 'center', 'Rama', isVert ? 52 : 40, true);
          }, 0, chalkPulse * (0.8 + 0.2 * back(resProg)));
        }

        if (hasText(resultLabel) && resProg > 0.2) {
          txFit(resultLabel, 0, h * 0.35, isVert ? 48 : 44, '#FFFFFF', w - 90, 'center', 'Rama', isVert ? 34 : 24, true);
        }
        if (hasText(unitNote) && resProg > 0.4) {
          txFit(unitNote, 0, h * 0.44, isVert ? 34 : 28, '#A7F3D0', w - 90, 'center', 'Noto', isVert ? 34 : 20);
        }

        if (resProg > 0.05 && resProg < 0.98) {
          const stickX = -w * 0.36 + w * 0.72 * resProg;
          at(stickX, -h * 0.02, () => rr(0, -18, 44, 16, 6, '#FFFFFF'), -0.5);
        }
      }, swing);
    };

    const titleCol = titleColorForSetting(K, data.setting, data.mood);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 64, titleCol, p(t, 0, 0.35), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      drawSlateBoard(safe.cx, 665, safe.width, 670);
      CH.granny(K, safe.cx, floorY + 12, 0.94, t, { expression: expr, sari: PALETTE.teal, bor: PALETTE.gold });
    } else {
      if (hasText(title)) popWrap(title, 110, 175, 74, titleCol, p(t, 0, 0.35), 1180, 'left', 'Rama', { maxLines: 1, trackKey: true });
      drawSlateBoard(730, 565, 1180, 620);
      CH.granny(K, 1640, floorY + 10, 1.12, t, { expression: expr, sari: PALETTE.teal, bor: PALETTE.gold });
    }
  };

  // 22. avva_punchline (Avva's clever dignified punchline)
  A.avva_punchline = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, rr, popWrap, txFit, isVert, safe } = K;
    const expr = data.mood === 'serious' && data.expression === 'laughing' ? 'worried' : (data.expression || 'proud');
    const line = data.line || data.avva_line || '';
    const tag = data.speaker_label || '';
    const floorY = drawBgForSetting(K, data.setting, t, data.mood);
    drawSeriesTag(K, data);

    const kCard = Math.max(0.88, back(p(t, sTime(cues, 0, dur, 0.05), sTime(cues, 0, dur, 0.05) + 0.35)));
    const titleCol = titleColorForSetting(K, data.setting);

    if (isVert) {
      K.at(safe.cx, 540, () => {
        const cardH = String(line).length > 36 ? 520 : 440;
        rr(-safe.width / 2 + 10, -cardH / 2 + 12, safe.width, cardH, 36, 'rgba(0,0,0,.22)');
        rr(-safe.width / 2, -cardH / 2, safe.width, cardH, 36, PALETTE.cream, PALETTE.crimson, 8);
        if (hasText(tag)) K.pill(tag, 0, -cardH / 2 + 48, 34, PALETTE.crimson, PALETTE.white, 'center', 420);
        const textTop = hasText(tag) ? 84 : 0;
        PR.drawCentredText(K, line, 0, textTop / 2, 100, PALETTE.ink, safe.width - 76, cardH - 60 - textTop, 4);
      }, 0, kCard);
      CH.granny(K, safe.cx, floorY + 12, 1.22, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'proud' && data.mood !== 'serious' ? 1 : 0,
        sari: data.sari || PALETTE.crimson,
        bor: PALETTE.gold
      });
    } else {
      if (hasText(tag)) popWrap(tag, 120, 190, 52, titleCol, p(t, 0, 0.35), 600, 'left', 'Rama', { maxLines: 1 });
      K.at(680, 560, () => {
        rr(-560, -250, 1120, 500, 40, 'rgba(0,0,0,.22)');
        rr(-570, -262, 1120, 500, 40, PALETTE.cream, PALETTE.crimson, 9);
        K.txWrap(line, -490, -90, 58, PALETTE.ink, 960, 'left', 'Rama', { maxLines: 4, lineGap: 1.3, minSize: 28, trackKey: true });
        if (hasText(data.sub_note)) txFit(data.sub_note, -490, 175, 32, PALETTE.tealDark, 940, 'left', 'Noto', 20);
      }, 0, kCard);
      CH.granny(K, 1600, floorY + 12, 1.22, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'proud' && data.mood !== 'serious' ? 1 : 0,
        sari: data.sari || PALETTE.crimson,
        bor: PALETTE.gold
      });
    }
  };

  // 23. source_proof: a redrawn source card (never a fake screenshot). Opt-in; needs publisher + exact quote.
  A.source_proof = (K, t, dur, data = {}) => {
    const { c, PALETTE, p, out, back, at, rr, txFit, isVert, safe, W, H } = K;
    c.fillStyle = '#5B3318';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 2 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.03)';
      c.fillRect(0, (H / 14) * i, W, H / 14);
    }
    const w = isVert ? safe.width : 1180;
    const h = isVert ? 900 : 740;
    const cy = isVert ? 720 : H / 2;
    const quote = String(data.quote || '');
    at(safe.cx, cy + 30 * (1 - out(p(t, 0, 0.3))), () => {
      rr(-w / 2 + 14, -h / 2 + 18, w, h, 10, 'rgba(0,0,0,.35)');
      rr(-w / 2, -h / 2, w, h, 10, PALETTE.paper);
      rr(-w / 2, -h / 2, w, 16, 0, PALETTE.crimson);
      txFit(String(data.publisher || ''), -w / 2 + 48, -h / 2 + 100, 58, PALETTE.ink, w - 96, 'left', 'Noto', 36);
      if (hasText(data.date)) txFit(String(data.date), -w / 2 + 48, -h / 2 + 156, 38, '#5B5148', w - 96, 'left', 'Noto', 34);
      rr(-w / 2 + 48, -h / 2 + 190, w - 96, 4, 0, PALETTE.ink);
      const boxH = h - 390;
      rr(-w / 2 + 34, -h / 2 + 226, (w - 68) * out(p(t, 0.25, 0.9)), boxH, 8, 'rgba(255,194,46,.55)');
      PR.drawCentredText(K, quote, 0, -h / 2 + 226 + boxH / 2, isVert ? 78 : 72, PALETTE.ink, w - 120, boxH - 40, 6);
      txFit(String(data.note || 'మూలంలోని మాటలు'), -w / 2 + 48, h / 2 - 86, 40, PALETTE.crimsonDark, w - 96, 'left', 'Noto', 34);
      if (hasText(data.domain)) txFit(String(data.domain), -w / 2 + 48, h / 2 - 34, 36, '#5B5148', w - 96, 'left', 'Noto', 34);
    }, isVert ? -0.018 : -0.012, 0.96 + 0.04 * back(p(t, 0, 0.35)));
    drawSeriesTag(K, data);
  };

  // 24. punch_point: one numbered point of a news "punch" Short. One sentence and, when it has one, one figure.
  // data: { number, total, point, figure, figure_label, expression }
  A.punch_point = (K, t, dur, data = {}, cues = {}) => {
    const { c, PALETTE, p, back, out, rr, tx, at, isVert, safe, W, H } = K;
    const INK = '#120806';
    const HOT = '#FFD21F';
    const serious = String(data.mood || '').toLowerCase() === 'serious';
    const n = Math.max(1, Number(data.number) || 1);
    const total = Math.max(n, Number(data.total) || n);
    const point = String(data.point || data.title || '');
    const figure = hasText(data.figure) ? String(data.figure) : '';
    const expr = serious && data.expression === 'laughing' ? 'worried' : (data.expression || 'angry');

    // Backdrop: near-black with slow red stripes, and a short red flash as the point lands.
    c.fillStyle = serious ? '#1B2430' : '#141010';
    c.fillRect(0, 0, W, H);
    c.save();
    c.globalAlpha = serious ? 0.18 : 0.32;
    c.fillStyle = serious ? '#455A64' : '#B3122B';
    const shift = (t * 40) % 180;
    for (let x = -H; x < W + H; x += 180) {
      c.beginPath();
      c.moveTo(x + shift, 0);
      c.lineTo(x + shift + 70, 0);
      c.lineTo(x + shift + 70 - H * 0.6, H);
      c.lineTo(x + shift - H * 0.6, H);
      c.closePath();
      c.fill();
    }
    c.restore();
    const flash = 1 - out(p(t, 0, 0.22));
    if (flash > 0 && !serious) {
      c.fillStyle = `rgba(207,28,54,${0.55 * flash})`;
      c.fillRect(0, 0, W, H);
    }
    drawSeriesTag(K, data);

    const cx = isVert ? safe.cx : W * 0.38;
    const top = isVert ? 200 : 120;
    // Progress: which point of how many.
    const gap = isVert ? 46 : 38;
    const r = isVert ? 13 : 11;
    for (let i = 1; i <= total; i++) {
      const x = cx + (i - (total + 1) / 2) * gap;
      K.ci(x, top, r, i <= n ? HOT : 'rgba(255,255,255,.18)', i === n ? '#FFFFFF' : null, i === n ? 4 : 0);
    }

    // The number stamps in.
    const kNum = back(p(t, 0.04, 0.42));
    const box = isVert ? 220 : 170;
    at(cx, top + (isVert ? 200 : 150), () => {
      rr(-box / 2 + 12, -box / 2 + 12, box, box, 26, 'rgba(0,0,0,.45)');
      rr(-box / 2, -box / 2, box, box, 26, HOT, INK, 10);
      tx(String(n), 0, box * 0.3, box * 0.78, INK, 'center', 'Rama');
    }, -0.04 * (1 - kNum), 0.6 + 0.4 * kNum);

    // The point, in big white words, with a yellow bar that wipes under it.
    const textTop = top + (isVert ? 360 : 270);
    const textW = isVert ? safe.width - 20 : W * 0.6;
    const size = isVert ? 84 : 66;
    const lines = K.wrapLines(point, size, textW, 'Rama', 3);
    const lineH = size * 1.3;
    const kText = out(p(t, 0.18, 0.55));
    lines.forEach((ln, i) => {
      const y = textTop + size + i * lineH;
      c.save();
      c.globalAlpha = kText;
      K.setFont(size, 'Rama');
      const w = c.measureText(ln).width;
      const x0 = cx - w / 2;
      rr(x0 - 14, y + 14, (w + 28) * out(p(t, 0.3 + i * 0.12, 0.75 + i * 0.12)), 18, 9, serious ? '#90A4AE' : HOT);
      c.lineJoin = 'round';
      c.strokeStyle = INK;
      c.lineWidth = 12;
      c.textAlign = 'left';
      c.strokeText(ln, x0, y + (1 - kText) * 30);
      c.fillStyle = '#FFFFFF';
      c.fillText(ln, x0, y + (1 - kText) * 30);
      c.restore();
    });

    // The figure, when the point has one.
    if (figure) {
      const fy = textTop + lines.length * lineH + (isVert ? 170 : 120);
      const kFig = back(p(t, 0.45, 0.85));
      const fsize = isVert ? 132 : 100;
      at(cx, fy, () => {
        K.setFont(fsize, 'Rama');
        c.lineJoin = 'round';
        c.strokeStyle = INK;
        c.lineWidth = 18;
        c.textAlign = 'center';
        c.strokeText(figure, 0, 0);
        c.fillStyle = serious ? '#ECEFF1' : HOT;
        c.fillText(figure, 0, 0);
        if (hasText(data.figure_label)) K.txFit(String(data.figure_label), 0, fsize * 0.62, isVert ? 44 : 36, '#FFFFFF', textW, 'center', 'Noto', 28);
      }, 0, Math.max(0.01, kFig));
    }

    // Avva watches from the corner and reacts.
    const floorY = isVert ? H - 350 : H - 135;
    CH.granny(K, isVert ? safe.right - 40 : W - 250, floorY + 12, isVert ? 0.74 : 0.8, t, {
      expression: expr,
      talk: data.talk ? 1 : 0,
      sari: data.sari || PALETTE.crimson,
      bor: PALETTE.gold
    });
  };

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, A);
})(window);
