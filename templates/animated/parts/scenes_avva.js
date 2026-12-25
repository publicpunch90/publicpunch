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

  function drawBgForSetting(K, setting, t) {
    if (setting && ST && ST.SETTINGS[setting]) {
      return ST.drawSetting(K, setting, t);
    }
    return BG.bgIndigoRays(K, t);
  }

  function drawSeriesTag(K, data) {
    const tag = data.badge_tag || (data.is_sample ? 'SAMPLE' : '');
    if (!tag) return;
    K.pill(tag, K.safe.left, K.isVert ? 80 : 54, K.isVert ? 26 : 24, K.PALETTE.gold, K.PALETTE.brown, 'left', 400);
  }

  function hasText(v) {
    return typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined && String(v).trim().length > 0;
  }

  const A = {};

  // 20. avva_reaction (dignified Avva reaction with chosen expression & setting)
  A.avva_reaction = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, popWrap, isVert, safe } = K;
    const expr = data.expression || 'shocked';
    const line = data.line || data.reaction_line || '';
    const title = data.title || '';
    const floorY = drawBgForSetting(K, data.setting, t);
    drawSeriesTag(K, data);

    const kLine = back(p(t, sTime(cues, 0, dur, 0.08), sTime(cues, 0, dur, 0.08) + 0.4));
    const darkBg = data.setting === 'bank' || data.setting === 'secretariat' || data.setting === 'ration_shop' || !data.setting;
    const titleCol = darkBg ? PALETTE.gold : PALETTE.brown;

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 62, titleCol, p(t, 0.05, 0.42), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(line)) {
        PR.speechBubble(K, safe.cx, 540, safe.width, 320, line, { scale: kLine, tail: 'bottom', fontSize: 52, bg: PALETTE.paper, fg: PALETTE.crimsonDark });
      }
      CH.granny(K, safe.cx, floorY + 12, 1.24, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'shocked' ? 1 : 0,
        sari: data.sari || PALETTE.pink,
        bor: PALETTE.gold
      });
    } else {
      if (hasText(title)) popWrap(title, 120, 190, 74, titleCol, p(t, 0.05, 0.42), 960, 'left', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(line)) {
        PR.speechBubble(K, 680, 560, 1020, 340, line, { scale: kLine, tail: 'right', fontSize: 58, bg: PALETTE.paper, fg: PALETTE.crimsonDark });
      }
      CH.granny(K, 1580, floorY + 12, 1.26, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'shocked' ? 1 : 0,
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
    const expr = data.expression || 'proud';

    const floorY = drawBgForSetting(K, data.setting, t);
    drawSeriesTag(K, data);

    const tFormula = sTime(cues, 0, dur, 0.12);
    const tResult = sTime(cues, 1, dur, 0.44);
    const formulaProg = out(p(t, tFormula, tFormula + 0.9));
    const resProg = out(p(t, tResult, tResult + 0.75));
    const chalkPulse = 1 + 0.04 * Math.sin(t * 5);

    const drawSlateBoard = (cx, cy, w, h) => {
      at(cx, cy, () => {
        // Wooden frame shadow & border
        rr(-w / 2 + 12, -h / 2 + 16, w, h, 32, 'rgba(0,0,0,.28)');
        rr(-w / 2, -h / 2, w, h, 32, '#8A522A', '#5B3318', 10);
        // Dark slate chalkboard surface
        rr(-w / 2 + 28, -h / 2 + 28, w - 56, h - 56, 18, '#1A2622');
        // Subtle chalk dust texture (seeded)
        for (let i = 0; i < 18; i++) {
          const dx = (C.R(i * 3 + 1) - 0.5) * (w - 110);
          const dy = (C.R(i * 5 + 2) - 0.5) * (h - 110);
          ci(dx, dy, 2 + C.R(i * 7) * 5, 'rgba(255,255,255,.06)');
        }
        // Top chalk rule
        rr(-w / 2 + 54, -h / 2 + 74, (w - 108) * formulaProg, 5, 3, 'rgba(255,255,255,.35)');

        // Step 1: formula chalk line
        if (formulaProg > 0 && hasText(formula)) {
          c.save();
          c.globalAlpha = K.cl(formulaProg * 2.5);
          txFit(formula, 0, -h * 0.12, isVert ? 46 : 56, '#E8F5E9', w - 110, 'center', 'Noto', 22, true);
          c.restore();
        }

        // Chalk divider line
        if (resProg > 0) {
          rr(-w * 0.36, -h * 0.01, w * 0.72 * resProg, 6, 3, PALETTE.gold);
        }

        // Step 2: calculated result popping in chalk gold
        if (resProg > 0) {
          const shownNum = resultVal !== null && resProg < 0.96
            ? C.fmt(resultVal * resProg, Number.isInteger(resultVal) ? 0 : 1)
            : resultDisplay;
          at(0, h * 0.19, () => {
            txFit(shownNum, 0, 0, isVert ? 102 : 122, PALETTE.gold, w - 110, 'center', 'Rama', 40, true);
          }, 0, chalkPulse * (0.8 + 0.2 * back(resProg)));
        }

        if (hasText(resultLabel) && resProg > 0.2) {
          txFit(resultLabel, 0, h * 0.34, isVert ? 38 : 44, '#FFFFFF', w - 110, 'center', 'Rama', 22, true);
        }
        if (hasText(unitNote) && resProg > 0.4) {
          txFit(unitNote, 0, h * 0.42, isVert ? 26 : 28, '#A7F3D0', w - 110, 'center', 'Noto', 18);
        }

        // Animated tiny chalk stick riding the divider line
        if (resProg > 0.05 && resProg < 0.98) {
          const stickX = -w * 0.36 + w * 0.72 * resProg;
          at(stickX, -h * 0.02, () => rr(0, -18, 44, 16, 6, '#FFFFFF'), -0.5);
        }
      });
    };

    const darkBg = data.setting === 'bank' || data.setting === 'secretariat' || data.setting === 'ration_shop' || !data.setting;
    const titleCol = darkBg ? PALETTE.gold : PALETTE.brown;

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 62, titleCol, p(t, 0.05, 0.42), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      drawSlateBoard(safe.cx, 660, safe.width, 590);
      CH.granny(K, safe.cx, floorY + 12, 0.92, t, { expression: expr, sari: PALETTE.teal, bor: PALETTE.gold });
    } else {
      if (hasText(title)) popWrap(title, 110, 175, 74, titleCol, p(t, 0.05, 0.42), 1180, 'left', 'Rama', { maxLines: 1, trackKey: true });
      drawSlateBoard(730, 565, 1180, 620);
      CH.granny(K, 1640, floorY + 10, 1.12, t, { expression: expr, sari: PALETTE.teal, bor: PALETTE.gold });
    }
  };

  // 22. avva_punchline (Avva's clever dignified punchline)
  A.avva_punchline = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, rr, popWrap, txFit, isVert, safe } = K;
    const expr = data.expression || 'laughing';
    const line = data.line || data.avva_line || '';
    const tag = data.speaker_label || 'అవ్వ మాట';
    const floorY = drawBgForSetting(K, data.setting, t);
    drawSeriesTag(K, data);

    const kCard = back(p(t, sTime(cues, 0, dur, 0.06), sTime(cues, 0, dur, 0.06) + 0.42));
    const darkBg = data.setting === 'bank' || data.setting === 'secretariat' || data.setting === 'ration_shop' || !data.setting;

    if (isVert) {
      K.at(safe.cx, 540, () => {
        rr(-safe.width / 2 + 10, -240, safe.width, 480, 36, 'rgba(0,0,0,.22)');
        rr(-safe.width / 2, -252, safe.width, 480, 36, PALETTE.cream, PALETTE.crimson, 8);
        K.pill(tag, 0, -198, 30, PALETTE.crimson, PALETTE.white, 'center', 340);
        K.txWrap(line, 0, -56, 52, PALETTE.ink, safe.width - 80, 'center', 'Rama', { maxLines: 5, lineGap: 1.28, minSize: 26, trackKey: true });
      }, 0, kCard);
      CH.granny(K, safe.cx, floorY + 12, 1.18, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'proud' ? 1 : 0,
        sari: data.sari || PALETTE.crimson,
        bor: PALETTE.gold
      });
    } else {
      if (hasText(tag)) popWrap(tag, 120, 190, 52, darkBg ? PALETTE.gold : PALETTE.brown, p(t, 0.05, 0.35), 600, 'left', 'Rama', { maxLines: 1 });
      K.at(680, 560, () => {
        rr(-560, -250, 1120, 500, 40, 'rgba(0,0,0,.22)');
        rr(-570, -262, 1120, 500, 40, PALETTE.cream, PALETTE.crimson, 9);
        K.txWrap(line, -490, -90, 58, PALETTE.ink, 960, 'left', 'Rama', { maxLines: 4, lineGap: 1.3, minSize: 28, trackKey: true });
        if (hasText(data.sub_note)) txFit(data.sub_note, -490, 175, 32, PALETTE.tealDark, 940, 'left', 'Noto', 20);
      }, 0, kCard);
      CH.granny(K, 1600, floorY + 12, 1.22, t, {
        expression: expr,
        talk: data.talk ? 1 : 0,
        wave: expr === 'proud' ? 1 : 0,
        sari: data.sari || PALETTE.crimson,
        bor: PALETTE.gold
      });
    }
  };

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, A);
})(window);
