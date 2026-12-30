/* 8 General reusable scenes that work for ANY topic:
 * big_number, before_after, timeline, step_by_step,
 * myth_vs_fact, question_answer, quote_card, character_talking.
 * Topic-neutral, data-driven only. Separate 16:9 and 9:16 layouts.
 */
(function (root) {
  'use strict';

  const C = root.PP_CORE;
  const CH = root.PP_CHARS;
  const PR = root.PP_PROPS;
  const BG = root.PP_BG;
  const { sTime, sEnd } = root.PP_SCENE_TIME;

  function hasText(v) {
    return typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined && String(v).trim().length > 0;
  }

  function drawTag(K, data, color) {
    const tag = data && (data.badge_tag || (data.is_sample ? 'SAMPLE' : ''));
    if (!tag) return;
    K.pill(tag, K.safe.left, K.isVert ? 82 : 54, K.isVert ? 34 : 26, color || K.PALETTE.gold, K.PALETTE.brown, 'left', K.safe.width);
  }

  const G = {};

  // 12. big_number (one hero figure, any topic)
  G.big_number = (K, t, dur, data = {}, cues = {}) => {
    const { c, PALETTE, p, out, back, at, ci, popWrap, txFit, isVert, safe } = K;
    const rawVal = C.parseNumeric(data.value ?? data.stat_value);
    const hasVal = rawVal !== null;
    const prefix = data.prefix ?? '';
    const suffix = data.unit || data.suffix || '';
    const decimals = Number.isInteger(data.decimals) ? data.decimals : (rawVal !== null && !Number.isInteger(rawVal) ? Math.min(2, String(rawVal).split('.')[1]?.length || 0) : 0);
    const title = data.title || data.label || '';
    const subtitle = data.subtitle || data.stat_sub || '';
    const isAvva = Boolean(data.is_avva || String(data.series || '').startsWith('avva_'));
    const isSerious = String(data.mood || '').toLowerCase() === 'serious';
    const role = data.character || (isAvva ? 'granny' : 'homemaker');
    const expr = isSerious ? (data.expression === 'sad' ? 'sad' : 'worried') : (data.expression || 'shocked');

    // Requirement 7: Big numbers reach final value within 0.8 seconds
    const tEnd = Math.min(0.75, Math.max(0.45, Math.min(dur * 0.5, 0.72)));
    const k = out(p(t, 0.0, tEnd));
    // After the count-up the ring beats once a second, in step with the row of icons below it.
    const beatEvery = Math.max(0.6, (dur - tEnd - 0.6) / 12);
    const sinceBeat = t > tEnd + 0.3 ? (t - tEnd) % beatEvery : 1;
    const pulse = 1 + 0.04 * Math.sin(p(t, tEnd, tEnd + 0.3) * Math.PI) + (dur > 3.5 ? 0.06 * Math.max(0, 1 - sinceBeat / 0.3) : 0);

    const floorY = isSerious
      ? BG.bgSeriousSlate(K, t)
      : BG.bgIndigoRays(K, t, isVert ? safe.cx : 760, isVert ? 660 : 540);
    drawTag(K, data, isSerious ? '#90A4AE' : PALETTE.gold);

    const displayStr = hasVal
      ? `${prefix}${C.fmt(rawVal * k, decimals)}${suffix ? ' ' + suffix : ''}`
      : String(data.display || '');
    const titleCol = isSerious ? '#ECEFF1' : PALETTE.gold;
    const ringCol = isSerious ? '#CFD8DC' : PALETTE.gold;
    const ringTrack = isSerious ? 'rgba(207,216,220,.3)' : 'rgba(255,194,46,.35)';

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 220, 68, titleCol, p(t, 0, 0.3), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      // Keep the number alive after the count-up: orbiting coins (money) or sparks around the ring.
      if (k >= 1) {
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (t - tEnd) * 0.9;
          const rx = Math.cos(a) * 360;
          const ry = Math.sin(a) * 360;
          const sc = 0.75 + 0.25 * Math.sin(t * 3 + i);
          if (prefix === '₹' && PR.coin) PR.coin(K, safe.cx + rx, 660 + ry, 34 * sc);
          else ci(safe.cx + rx, 660 + ry, 12 * sc, isSerious ? 'rgba(207,216,220,.7)' : PALETTE.gold);
        }
      }
      at(safe.cx, 660, () => {
        ci(0, 0, 290, 'rgba(255,255,255,.06)', ringTrack, 10);
        c.beginPath();
        c.arc(0, 0, 290, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        c.strokeStyle = ringCol;
        c.lineWidth = 22;
        c.lineCap = 'round';
        c.stroke();
        if (hasVal && suffix) {
          // The figure is the story: give it its own line, and put the unit under it.
          txFit(`${prefix}${C.fmt(rawVal * k, decimals)}`, 0, 24, 190, PALETTE.white, 500, 'center', 'Rama', 52, true);
          PR.drawCentredText(K, suffix, 0, 124, 64, PALETTE.gold, 440, 130, 2);
        } else {
          txFit(displayStr, 0, 42, 138, PALETTE.white, 510, 'center', 'Rama', 44, true);
        }
      }, 0, pulse);
      if (hasText(subtitle)) popWrap(subtitle, safe.cx, 1085, 50, PALETTE.cream, p(t, sTime(cues, 1, dur, 0.38), sTime(cues, 1, dur, 0.38) + 0.45), safe.width, 'center', 'Noto', { maxLines: 3, trackKey: true });
      else if (dur > 3.5) {
        // A long figure scene keeps adding to a row of people or coins, one about every second,
        // so the picture never sits still while the narrator explains the number.
        const n = 12;
        const span = Math.max(1, dur - tEnd - 0.6);
        const isMoney = prefix === '₹' || /కోట్లు|లక్ష|రూపాయ/u.test(suffix);
        const gap = Math.min(70, (safe.width - 40) / n);
        const x0 = safe.cx - (gap * (n - 1)) / 2;
        for (let i = 0; i < n; i++) {
          const kk = back(p(t, tEnd + (span * i) / n, tEnd + (span * i) / n + 0.3));
          if (kk <= 0) continue;
          at(x0 + i * gap, 1035, () => {
            if (isMoney && PR.coin) PR.coin(K, 0, 0, 24);
            else {
              const col = isSerious ? '#CFD8DC' : PALETTE.cream;
              ci(0, -24, 13, col);
              K.rr(-15, -8, 30, 36, 12, col);
            }
          }, 0, kk);
        }
      }
      if (data.show_character !== false) {
        if (role === 'granny') {
          CH.granny(K, safe.cx, floorY + 8, 0.88, t, { expression: expr, wave: 0 });
        } else {
          CH.roleCharacter(K, role, safe.cx, floorY + 8, 0.72, t, { mood: isSerious ? -1 : 1, wave: isSerious ? 0 : 1 });
        }
      }
    } else {
      if (hasText(title)) popWrap(title, 120, 215, 78, titleCol, p(t, 0, 0.3), 1100, 'left', 'Rama', { maxLines: 2, trackKey: true });
      at(720, 580, () => {
        ci(0, 0, 295, 'rgba(255,255,255,.06)', ringTrack, 10);
        c.beginPath();
        c.arc(0, 0, 295, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        c.strokeStyle = ringCol;
        c.lineWidth = 22;
        c.lineCap = 'round';
        c.stroke();
        txFit(displayStr, 0, 44, 148, PALETTE.white, 520, 'center', 'Rama', 48, true);
      }, 0, pulse);
      if (hasText(subtitle)) popWrap(subtitle, 1090, 520, 56, PALETTE.cream, p(t, sTime(cues, 1, dur, 0.35), sTime(cues, 1, dur, 0.35) + 0.45), 500, 'left', 'Noto', { maxLines: 4, trackKey: true });
      if (data.show_character !== false) {
        if (role === 'granny') {
          CH.granny(K, 1705, floorY + 10, 1.04, t, { expression: expr, wave: 0 });
        } else {
          CH.roleCharacter(K, role, 1705, floorY + 10, 1.0, t, { mood: isSerious ? -1 : 1, wave: isSerious ? 0 : 1 });
        }
      }
    }
  };

  // 13. before_after
  G.before_after = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, at, rr, pa, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const beforeLabel = data.before_label || 'ముందు';
    const beforeVal = String(data.before_value ?? '');
    const beforeSub = data.before_sub || '';
    const afterLabel = data.after_label || 'తర్వాత';
    const afterVal = String(data.after_value ?? '');
    const afterSub = data.after_sub || '';

    const tAfter = sTime(cues, 1, dur, 0.38);
    BG.bgDeepTealGrid(K, t);
    drawTag(K, data, PALETTE.gold);

    const drawSideCard = (x, y, w, h, label, val, sub, headerBg, accent, k) => {
      if (k <= 0) return;
      at(x + w / 2, y + h / 2 + (1 - K.out(k)) * 50, () => {
        K.c.globalAlpha *= K.cl(k * 3);
        rr(-w / 2 + 10, -h / 2 + 14, w, h, 30, 'rgba(0,0,0,.22)');
        rr(-w / 2, -h / 2, w, h, 30, PALETTE.paper);
        rr(-w / 2, -h / 2, w, 92, 30, headerBg);
        K.c.fillStyle = headerBg;
        K.c.fillRect(-w / 2, -h / 2 + 46, w, 46);
        txFit(label, 0, -h / 2 + 60, 44, PALETTE.white, w - 60, 'center', 'Rama', 24, true);
        txFit(val, 0, 26, isVert ? 104 : 118, accent, w - 70, 'center', 'Rama', 38, true);
        if (hasText(sub)) txFit(sub, 0, h / 2 - 52, 34, PALETTE.ink, w - 68, 'center', 'Noto', 20);
      }, 0, 0.85 + 0.15 * back(k));
    };

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, PALETTE.gold, p(t, 0.05, 0.45), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      drawSideCard(safe.left, 335, safe.width, 350, beforeLabel, beforeVal, beforeSub, PALETTE.road, PALETTE.roadDark, p(t, 0.1, 0.5));
      // Animated downward arrow
      const ak = back(p(t, tAfter - 0.15, tAfter + 0.25));
      if (ak > 0) {
        at(safe.cx, 745 + Math.sin(t * 5) * 6, () => {
          K.ci(0, 0, 48, PALETTE.gold);
          pa('M0 -22 L0 20 M-18 2 L0 22 L18 2', null, PALETTE.brown, 9);
        }, 0, ak);
      }
      drawSideCard(safe.left, 805, safe.width, 350, afterLabel, afterVal, afterSub, PALETTE.crimson, PALETTE.crimsonDark, p(t, tAfter, tAfter + 0.45));
    } else {
      if (hasText(title)) popWrap(title, 960, 175, 82, PALETTE.gold, p(t, 0.05, 0.45), 1560, 'center', 'Rama', { maxLines: 2, trackKey: true });
      drawSideCard(120, 290, 740, 620, beforeLabel, beforeVal, beforeSub, PALETTE.road, PALETTE.roadDark, p(t, 0.1, 0.5));
      const ak = back(p(t, tAfter - 0.15, tAfter + 0.25));
      if (ak > 0) {
        at(960 + Math.sin(t * 5) * 8, 600, () => {
          K.ci(0, 0, 62, PALETTE.gold);
          pa('M-26 0 L24 0 M6 -20 L26 0 L6 20', null, PALETTE.brown, 11);
        }, 0, ak);
      }
      drawSideCard(1060, 290, 740, 620, afterLabel, afterVal, afterSub, PALETTE.crimson, PALETTE.crimsonDark, p(t, tAfter, tAfter + 0.45));
    }
  };

  // 14. timeline
  G.timeline = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, out, back, at, ci, rr, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const events = (Array.isArray(data.events) ? data.events : []).slice(0, 5);
    const n = Math.max(1, events.length);

    BG.bgNavyCourt(K, t);
    drawTag(K, data, PALETTE.gold);

    const prog = p(t, 0.15, Math.max(1.6, dur * 0.78));

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.left, 195, 68, PALETTE.gold, p(t, 0.05, 0.45), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const trackX = safe.left + 58;
      const topY = 390;
      // The last card stays above the captions.
      const span = Math.max(500, safe.bottom - topY - 480);
      const step = n > 1 ? span / (n - 1) : 0;

      // Vertical rail
      rr(trackX - 8, topY, 16, span, 8, 'rgba(255,255,255,.2)');
      rr(trackX - 8, topY, 16, span * out(prog), 8, PALETTE.gold);

      events.forEach((ev, i) => {
        const ey = topY + (n > 1 ? i * step : span * 0.4);
        const st = sTime(cues, i, dur, 0.08 + (i / n) * 0.65);
        const k = back(p(t, st, st + 0.35));
        if (k <= 0) return;
        at(trackX, ey, () => ci(0, 0, 28, PALETTE.gold, PALETTE.white, 6), 0, k);
        K.c.save();
        K.c.globalAlpha = K.cl(k * 2.5);
        rr(trackX + 54, ey - 62, safe.width - 112, 128, 22, PALETTE.paper);
        txFit(ev.label || '', trackX + 82, ey - 16, 30, PALETTE.crimson, safe.width - 170, 'left', 'Noto', 18);
        txFit(ev.title || '', trackX + 82, ey + 34, 40, PALETTE.ink, safe.width - 170, 'left', 'Rama', 22, true);
        K.c.restore();
      });
    } else {
      if (hasText(title)) popWrap(title, 960, 175, 82, PALETTE.gold, p(t, 0.05, 0.45), 1560, 'center', 'Rama', { maxLines: 2, trackKey: true });
      const gutter = 100;
      const cardW = Math.min(520, (1920 - gutter * 2) / Math.max(1, (n + 1) / 2) - 24);
      const leftX = gutter + cardW / 2;
      const span = 1920 - leftX * 2;
      const lineY = 560;
      const step = n > 1 ? span / (n - 1) : 0;

      rr(leftX, lineY - 10, span, 20, 10, 'rgba(255,255,255,.2)');
      rr(leftX, lineY - 10, span * out(prog), 20, 10, PALETTE.gold);

      events.forEach((ev, i) => {
        const ex = leftX + (n > 1 ? i * step : span / 2);
        const st = sTime(cues, i, dur, 0.08 + (i / n) * 0.65);
        const k = back(p(t, st, st + 0.35));
        if (k <= 0) return;
        const above = i % 2 === 0;
        at(ex, lineY, () => ci(0, 0, 30, PALETTE.gold, PALETTE.white, 7), 0, k);
        const cardY = above ? lineY - 282 : lineY + 62;
        K.c.save();
        K.c.globalAlpha = K.cl(k * 2.5);
        rr(ex - cardW / 2, cardY, cardW, 220, 22, PALETTE.paper);
        txFit(ev.label || '', ex, cardY + 60, 44, PALETTE.crimson, cardW - 36, 'center', 'Noto', 18);
        K.txBox(ev.title || '', ex, cardY + 142, 58, PALETTE.ink, cardW - 36, 130, 'center', 'Rama', { maxLines: 2, minSize: 20, trackKey: true });
        K.c.restore();
      });
    }
  };

  // 15. step_by_step
  G.step_by_step = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, at, ci, rr, pa, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const steps = (Array.isArray(data.steps) ? data.steps : []).slice(0, 5);
    const n = Math.max(1, steps.length);
    const role = data.character || 'student';

    BG.bgWarmPaper(K, t);
    drawTag(K, data, PALETTE.crimson);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.left, 195, 68, PALETTE.tealDark, p(t, 0.05, 0.45), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const topY = 345;
      const availH = Math.max(540, 1080 - topY);
      const gap = Math.min(220, availH / n);
      const cardH = Math.min(168, gap - 34);
      steps.forEach((stItem, i) => {
        const titleTxt = typeof stItem === 'string' ? stItem : (stItem.title || stItem.text || '');
        const subTxt = typeof stItem === 'object' ? (stItem.sub || '') : '';
        const st = sTime(cues, i, dur, 0.06 + (i / n) * 0.4);
        const k = p(t, st, st + 0.32);
        if (k <= 0) return;
        const y = topY + i * gap + (1 - K.out(k)) * 30;
        K.c.save();
        K.c.globalAlpha = K.cl(k * 3);
        rr(safe.left, y + 6, safe.width, cardH, 24, 'rgba(0,0,0,.12)');
        rr(safe.left, y, safe.width, cardH, 24, PALETTE.white, PALETTE.teal, 4);
        ci(safe.left + 68, y + cardH / 2, 44, PALETTE.crimson);
        txFit(String(i + 1), safe.left + 68, y + cardH / 2 + 18, 48, PALETTE.white, 64, 'center', 'Noto', 34);
        txFit(titleTxt, safe.left + 136, y + (subTxt ? cardH * 0.44 : cardH * 0.6), 46, PALETTE.ink, safe.width - 166, 'left', 'Rama', 34, true);
        if (subTxt) txFit(subTxt, safe.left + 136, y + cardH * 0.78, 34, PALETTE.tealDark, safe.width - 166, 'left', 'Noto', 30);
        if (i < n - 1) {
          pa(`M${safe.left + 68} ${y + cardH + 6} L${safe.left + 68} ${y + gap - 8}`, null, PALETTE.gold, 8);
        }
        K.c.restore();
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, safe.cx, K.H - 220, 0.94, t, { mood: 1, wave: 1 });
      }
    } else {
      if (hasText(title)) popWrap(title, 120, 175, 80, PALETTE.tealDark, p(t, 0.05, 0.45), 1400, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const leftX = 120;
      const totalW = 1360;
      const cardGap = 36;
      const cardW = (totalW - cardGap * (n - 1)) / n;
      const cardY = 330;
      const cardH = 490;
      steps.forEach((stItem, i) => {
        const titleTxt = typeof stItem === 'string' ? stItem : (stItem.title || stItem.text || '');
        const subTxt = typeof stItem === 'object' ? (stItem.sub || '') : '';
        const st = sTime(cues, i, dur, 0.08 + (i / n) * 0.65);
        const k = back(p(t, st, st + 0.35));
        if (k <= 0) return;
        const cx = leftX + i * (cardW + cardGap) + cardW / 2;
        at(cx, cardY + cardH / 2, () => {
          rr(-cardW / 2 + 8, -cardH / 2 + 12, cardW, cardH, 28, 'rgba(0,0,0,.14)');
          rr(-cardW / 2, -cardH / 2, cardW, cardH, 28, PALETTE.white, PALETTE.teal, 5);
          ci(0, -cardH / 2 + 84, 54, PALETTE.crimson);
          txFit(String(i + 1), 0, -cardH / 2 + 105, 58, PALETTE.white, 80, 'center', 'Noto', 28);
          K.txBox(titleTxt, 0, subTxt ? 10 : 50, 68, PALETTE.ink, cardW - 44, subTxt ? 190 : 270, 'center', 'Rama', { maxLines: 3, minSize: 22, trackKey: true });
          if (subTxt) K.txWrap(subTxt, 0, 145, 28, PALETTE.tealDark, cardW - 44, 'center', 'Noto', { maxLines: 2, lineGap: 1.2, minSize: 18 });
        }, 0, k);
        if (i < n - 1 && k > 0.5) {
          pa(`M${leftX + (i + 1) * cardW + i * cardGap + 4} ${cardY + cardH / 2} L${leftX + (i + 1) * (cardW + cardGap) - 4} ${cardY + cardH / 2}`, null, PALETTE.gold, 10);
        }
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, 1710, 960, 0.94, t, { mood: 1, wave: t > dur * 0.7 ? 1 : 0 });
      }
    }
  };

  // 16. myth_vs_fact
  G.myth_vs_fact = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, at, rr, ci, pa, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const mythLabel = data.myth_label || 'అపోహ';
    const factLabel = data.fact_label || 'వాస్తవం';
    const myth = data.myth || '';
    const fact = data.fact || '';

    const tFact = sTime(cues, 1, dur, 0.42);
    BG.bgCrimsonDots(K, t, false);
    drawTag(K, data, PALETTE.gold);

    const drawMyth = (x, y, w, h, k, strike) => {
      at(x + w / 2, y + h / 2, () => {
        K.c.globalAlpha *= K.cl(k * 3);
        rr(-w / 2 + 10, -h / 2 + 14, w, h, 28, 'rgba(0,0,0,.25)');
        rr(-w / 2, -h / 2, w, h, 28, '#FFF0F0', PALETTE.crimsonDark, 6);
        K.pill(mythLabel, 0, -h / 2 + 56, 36, PALETTE.crimson, PALETTE.white, 'center', w - 60);
        if (isVert) K.txWrap(myth, 0, -8, 54, PALETTE.ink, w - 80, 'center', 'Rama', { maxLines: 3, lineGap: 1.25, minSize: 40, trackKey: true });
        else K.txBox(myth, 0, 30, 96, PALETTE.ink, w - 100, 400, 'center', 'Rama', { trackKey: true });
        if (strike > 0) {
          // Corner X badge so myth text stays readable
          at(w / 2 - 58, -h / 2 + 56, () => {
            ci(0, 0, 34, PALETTE.crimson);
            pa('M-14 -14 L14 14 M14 -14 L-14 14', null, PALETTE.white, 8);
          }, 0, back(K.cl(strike)));
        }
      }, 0, back(k));
    };

    const drawFact = (x, y, w, h, k) => {
      if (k <= 0) return;
      at(x + w / 2, y + h / 2, () => {
        K.c.globalAlpha *= K.cl(k * 3);
        rr(-w / 2 + 10, -h / 2 + 14, w, h, 28, 'rgba(0,0,0,.25)');
        rr(-w / 2, -h / 2, w, h, 28, '#ECFDF5', PALETTE.green, 7);
        K.pill(factLabel, 0, -h / 2 + 56, 36, PALETTE.green, PALETTE.white, 'center', w - 60);
        if (isVert) K.txWrap(fact, 0, -8, 54, PALETTE.ink, w - 80, 'center', 'Rama', { maxLines: 4, lineGap: 1.25, minSize: 40, trackKey: true });
        else K.txBox(fact, 0, 30, 96, PALETTE.ink, w - 100, 400, 'center', 'Rama', { trackKey: true });
        PR.shieldIcon(K, w / 2 - 58, -h / 2 + 54, 0.36 * back(k), PALETTE.green);
      }, 0, back(k));
    };

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, PALETTE.white, p(t, 0.05, 0.45), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      drawMyth(safe.left, 340, safe.width, 470, p(t, 0.06, 0.42), p(t, tFact - 0.1, tFact + 0.25));
      drawFact(safe.left, 880, safe.width, 520, p(t, tFact, tFact + 0.45));
    } else {
      if (hasText(title)) popWrap(title, 960, 175, 82, PALETTE.white, p(t, 0.05, 0.45), 1560, 'center', 'Rama', { maxLines: 2, trackKey: true });
      drawMyth(120, 290, 790, 620, p(t, 0.1, 0.48), p(t, tFact - 0.1, tFact + 0.25));
      drawFact(1010, 290, 790, 620, p(t, tFact, tFact + 0.45));
      txFit('VS', 960, 625, 58, PALETTE.gold, 120, 'center', 'Noto', 30);
    }
  };

  // 17. question_answer
  G.question_answer = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, at, rr, popWrap, isVert, safe } = K;
    const question = data.question || '';
    const answer = data.answer || '';
    const role = data.character || 'shopkeeper';
    const tAns = sTime(cues, 1, dur, 0.4);

    const floorY = BG.bgAmberFloor(K, t);
    drawTag(K, data, PALETTE.crimson);

    if (isVert) {
      PR.questionMarkBurst(K, safe.left + 84, 240, 0.42, t, PALETTE.white);
      if (hasText(question)) {
        rr(safe.left, 330, safe.width, 280, 32, PALETTE.white, PALETTE.brown, 5);
        K.txWrap(question, safe.cx, 445, 52, PALETTE.crimsonDark, safe.width - 72, 'center', 'Rama', { maxLines: 3, lineGap: 1.25, minSize: 24, trackKey: true });
      }
      const ka = p(t, tAns, tAns + 0.42);
      if (ka > 0 && hasText(answer)) {
        at(safe.cx, 880, () => {
          K.c.globalAlpha *= K.cl(ka * 3);
          rr(-safe.width / 2, -180, safe.width, 360, 32, PALETTE.tealDark);
          K.pill('జవాబు', 0, -132, 30, PALETTE.gold, PALETTE.brown, 'center', 240);
          K.txWrap(answer, 0, -32, 48, PALETTE.white, safe.width - 72, 'center', 'Rama', { maxLines: 4, lineGap: 1.25, minSize: 24, trackKey: true });
        }, 0, back(ka));
      }
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, safe.cx, floorY + 8, 0.86, t, { mood: ka > 0 ? 1 : 0, talk: ka > 0 && t < dur * 0.9 ? 1 : 0 });
      }
    } else {
      PR.questionMarkBurst(K, 220, 265, 0.56, t, PALETTE.white);
      if (hasText(question)) popWrap(question, 340, 245, 64, PALETTE.brown, p(t, 0.05, 0.45), 1040, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const ka = p(t, tAns, tAns + 0.45);
      if (ka > 0 && hasText(answer)) {
        at(740, 620, () => {
          K.c.globalAlpha *= K.cl(ka * 3);
          rr(-620, -210, 1240, 420, 38, PALETTE.tealDark);
          K.pill('జవాబు', -460, -145, 32, PALETTE.gold, PALETTE.brown, 'center', 260);
          K.txBox(answer, -540, 45, 96, PALETTE.white, 1080, 270, 'left', 'Rama', { minSize: 26, trackKey: true });
        }, 0, back(ka));
      }
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, 1680, floorY + 10, 1.02, t, { mood: ka > 0 ? 1 : 0, talk: ka > 0 && t < dur * 0.9 ? 1 : 0 });
      }
    }
  };

  // 18. quote_card
  G.quote_card = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, at, rr, tx, txFit, isVert, safe } = K;
    const quote = data.quote || data.text || '';
    const speaker = data.speaker || '';
    const roleLabel = data.role_label || '';
    const charRole = data.character || 'granny';

    const tSpk = sTime(cues, 1, dur, 0.55);
    BG.bgWarmPaper(K, t);
    drawTag(K, data, PALETTE.crimson);

    const pulse = 1 + Math.sin(t * 2.5) * 0.03;

    if (isVert) {
      at(safe.cx, 680, () => {
        rr(-safe.width / 2 + 10, -400, safe.width, 800, 36, 'rgba(0,0,0,.1)');
        rr(-safe.width / 2, -412, safe.width, 800, 36, PALETTE.white, PALETTE.teal, 6);
        at(-safe.width / 2 + 78, -285, () => tx('“', 0, 0, 160, PALETTE.gold, 'center', 'Noto'), 0, pulse);
        K.txWrap(quote, 0, -140, 54, PALETTE.ink, safe.width - 108, 'center', 'Rama', { maxLines: 7, lineGap: 1.32, minSize: 26, trackKey: true });
        if (hasText(speaker)) {
          K.c.globalAlpha = K.cl(p(t, tSpk, tSpk + 0.45) * 2.5);
          rr(-120, 220, 240, 8, 4, PALETTE.crimson);
          txFit(speaker, 0, 290, 40, PALETTE.crimsonDark, safe.width - 100, 'center', 'Rama', 22, true);
          if (hasText(roleLabel)) txFit(roleLabel, 0, 342, 28, PALETTE.tealDark, safe.width - 100, 'center', 'Noto', 18);
        }
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, charRole, safe.cx, K.H - 350, 0.68, t, { mood: 1, talk: t < dur * 0.88 ? 1 : 0 });
      }
    } else {
      at(780, 545, () => {
        rr(-650, -330, 1300, 660, 40, 'rgba(0,0,0,.1)');
        rr(-660, -342, 1300, 660, 40, PALETTE.white, PALETTE.teal, 6);
        at(-560, -200, () => tx('“', 0, 0, 180, PALETTE.gold, 'center', 'Noto'), 0, pulse);
        K.txBox(quote, -490, -20, 100, PALETTE.ink, 1020, 300, 'left', 'Rama', { maxLines: 5, minSize: 28, trackKey: true });
        if (hasText(speaker)) {
          K.c.globalAlpha = K.cl(p(t, tSpk, tSpk + 0.45) * 2.5);
          rr(-490, 165, 220, 8, 4, PALETTE.crimson);
          txFit(speaker, -490, 232, 46, PALETTE.crimsonDark, 960, 'left', 'Rama', 24, true);
          if (hasText(roleLabel)) txFit(roleLabel, -490, 280, 30, PALETTE.tealDark, 960, 'left', 'Noto', 20);
        }
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, charRole, 1690, 965, 1.0, t, { mood: 1, talk: t < dur * 0.88 ? 1 : 0 });
      }
    }
  };

  // 19. character_talking (any role character speaking sentence-synced lines)
  G.character_talking = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, rr, popWrap, txFit, isVert, safe } = K;
    const role = data.character || 'farmer';
    const title = data.title || '';
    const speakerLabel = data.speaker_label || '';
    const lines = Array.isArray(data.lines) && data.lines.length > 0
      ? data.lines
      : (hasText(data.text) ? [data.text] : []);

    // Determine active sentence window from ffprobe sentence timings
    const sArr = cues && Array.isArray(cues.sentences) ? cues.sentences : [];
    let activeIdx = 0;
    let isTalking = true;
    if (sArr.length > 0) {
      isTalking = false;
      for (let i = 0; i < sArr.length; i++) {
        if (t >= sArr[i].startSec && t <= sArr[i].endSec) {
          activeIdx = i;
          isTalking = true;
          break;
        }
        if (t > sArr[i].endSec) activeIdx = i;
      }
    }
    const activeLine = lines.length > 0
      ? lines[Math.min(activeIdx, lines.length - 1)]
      : (sArr[activeIdx]?.text || '');

    const isSerious = String(data.mood || '').toLowerCase() === 'serious';
    const floorY = isSerious
      ? BG.bgSeriousSlate(K, t)
      : BG.bgIndigoRays(K, t, isVert ? safe.cx : 1380, isVert ? 860 : 540);
    drawTag(K, data, PALETTE.gold);
    const charMood = isSerious ? -1 : (typeof data.mood === 'number' ? data.mood : 1);
    const charWave = isSerious ? 0 : (data.wave ?? (t < 2.2 ? 1 : 0));

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, isSerious ? '#ECEFF1' : PALETTE.gold, p(t, 0.05, 0.45), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      const bScale = back(p(t, 0.08, 0.45));
      if (hasText(activeLine)) {
        PR.speechBubble(K, safe.cx, 620, safe.width, 360, activeLine, { scale: bScale, tail: 'bottom', fontSize: 92, maxLines: 4, bg: PALETTE.paper, fg: PALETTE.ink });
      }
      CH.roleCharacter(K, role, safe.cx, floorY + 12, 1.08, t, {
        mood: charMood,
        talk: isTalking ? 1 : 0,
        wave: charWave
      });
      if (hasText(speakerLabel)) {
        rr(safe.cx - 210, floorY + 26, 420, 68, 34, PALETTE.gold);
        txFit(speakerLabel, safe.cx, floorY + 72, 34, PALETTE.brown, 380, 'center', 'Rama', 20);
      }
    } else {
      if (hasText(title)) popWrap(title, 120, 195, 82, isSerious ? '#ECEFF1' : PALETTE.gold, p(t, 0.05, 0.45), 980, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const bScale = back(p(t, 0.08, 0.45));
      if (hasText(activeLine)) {
        PR.speechBubble(K, 680, 565, 1020, 380, activeLine, { scale: bScale, tail: 'right', fontSize: 58, bg: PALETTE.paper, fg: PALETTE.ink });
      }
      CH.roleCharacter(K, role, 1580, floorY + 10, 1.18, t, {
        mood: charMood,
        talk: isTalking ? 1 : 0,
        wave: charWave
      });
      if (hasText(speakerLabel)) {
        rr(1380, floorY + 24, 400, 72, 36, PALETTE.gold);
        txFit(speakerLabel, 1580, floorY + 74, 36, PALETTE.brown, 360, 'center', 'Rama', 22);
      }
    }
  };

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, G);
})(window);
