/* First 11 reusable pure-time scenes:
 * coin_counter, bar_race, split_card, people_grid,
 * court_case, checklist, document_check, phone_scam, bill_breakdown, map_location, question_ending.
 * Topic-neutral, data-driven only. Separate 16:9 and 9:16 layouts with Shorts safe zones.
 */
(function (root) {
  'use strict';

  const C = root.PP_CORE;
  const CH = root.PP_CHARS;
  const PR = root.PP_PROPS;
  const CT = root.PP_CHARTS;
  const BG = root.PP_BG;

  /** Get start time (seconds) for sentence index idx from measured ffprobe sentence timings. */
  function sTime(cues, idx, dur, fallbackFrac) {
    const arr = cues && Array.isArray(cues.sentences) ? cues.sentences : null;
    if (arr && arr[idx] && typeof arr[idx].startSec === 'number') {
      return Math.max(0, Math.min(dur * 0.9, arr[idx].startSec));
    }
    return dur * fallbackFrac;
  }

  /** Get end time (seconds) for sentence index idx. */
  function sEnd(cues, idx, dur, fallbackFrac) {
    const arr = cues && Array.isArray(cues.sentences) ? cues.sentences : null;
    if (arr && arr[idx] && typeof arr[idx].endSec === 'number') {
      return Math.max(0.2, Math.min(dur, arr[idx].endSec));
    }
    return dur * fallbackFrac;
  }

  /** Optional small top badge (used for SAMPLE tag or series tag). */
  function drawTag(K, data, fallbackColor) {
    const tag = data && (data.badge_tag || (data.is_sample ? 'SAMPLE' : ''));
    if (!tag) return;
    const x = K.safe.left;
    const y = K.isVert ? 82 : 54;
    K.pill(tag, x, y, K.isVert ? 34 : 26, fallbackColor || K.PALETTE.gold, K.PALETTE.brown, 'left', K.safe.width);
  }

  function hasText(v) {
    return typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined && String(v).trim().length > 0;
  }

  // Deterministic coin pile builder
  function makePile(cx, baseY, startRow, spacingX, spacingY) {
    const pile = [];
    let r = 0;
    let row = startRow;
    let y = baseY;
    while (row > 0) {
      for (let i = 0; i < row; i++) {
        pile.push([cx + (i - (row - 1) / 2) * spacingX + (C.R(r) * 12 - 6), y, r++]);
      }
      y -= spacingY;
      row -= 2;
    }
    return pile;
  }

  const SCENES = {};

  // 1. coin_counter
  SCENES.coin_counter = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, out, bounce, at, pop, popWrap, txFit, isVert, safe } = K;
    const val = C.parseNumeric(data.value ?? data.stat_value);
    const hasVal = val !== null;
    const prefix = data.prefix ?? '₹';
    const unit = data.unit || data.stat_sub || '';
    const title = data.title || data.label || '';
    const subtitle = data.subtitle || '';
    const decimals = Number.isInteger(data.decimals) ? data.decimals : (val !== null && !Number.isInteger(val) ? 2 : 0);
    const isAvva = Boolean(data.is_avva || String(data.series || '').startsWith('avva_'));
    const isSerious = String(data.mood || '').toLowerCase() === 'serious';
    const role = data.character || (isAvva ? 'granny' : 'granny');

    // Requirement 7: Reach final value within 0.8 seconds
    const countStart = 0.0;
    const countEnd = Math.min(0.75, Math.max(0.4, dur * 0.45));

    if (isVert) {
      const floorY = isSerious ? BG.bgSeriousSlate(K, t) : BG.bgIndigoRays(K, t, safe.cx, 920);
      drawTag(K, data, isSerious ? '#90A4AE' : PALETTE.gold);
      if (hasText(title)) popWrap(title, safe.left, 195, 64, isSerious ? '#ECEFF1' : PALETTE.gold, p(t, 0, 0.35), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(subtitle)) popWrap(subtitle, safe.left, 345, 76, PALETTE.white, p(t, 0.08, 0.45), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      if (hasVal) {
        const k = out(p(t, countStart, countEnd));
        const b = 1 + 0.05 * Math.sin(p(t, countEnd, countEnd + 0.3) * Math.PI);
        at(safe.left, 565, () => txFit(prefix + C.fmt(val * k, decimals), 0, 0, 178, PALETTE.white, safe.width, 'left', 'Rama', 54, true), 0, b);
      }
      if (hasText(unit)) popWrap(unit, safe.left, 690, 86, isSerious ? '#CFD8DC' : PALETTE.gold, p(t, 0.25, 0.72), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });

      if (!isSerious) {
        const pile = makePile(safe.cx - 80, floorY - 22, 11, 56, 34);
        for (const [x, y, i] of pile) {
          const s = 0.08 + (i / pile.length) * Math.min(dur * 0.45, 1.8) + C.R(i + 9) * 0.08;
          const k = p(t, s, s + 0.55);
          if (k > 0) PR.coin(K, x, -70 + (y + 70) * bounce(k), 34, k < 0.7 ? Math.cos(k * 14) : 1);
        }
      }
      if (data.show_character !== false) {
        if (role === 'granny') {
          CH.granny(K, safe.right - 65, floorY + 8, 0.9, t, { expression: isSerious ? 'worried' : (data.expression || 'shocked'), wave: 0 });
        } else {
          CH.roleCharacter(K, role, safe.right - 65, floorY + 8, 0.88, t, { wave: isSerious ? 0 : 1, mood: isSerious ? -1 : 1 });
        }
      }
    } else {
      const floorY = isSerious ? BG.bgSeriousSlate(K, t) : BG.bgIndigoRays(K, t, 1130, 560);
      drawTag(K, data, isSerious ? '#90A4AE' : PALETTE.gold);
      if (!isSerious) {
        const pile = makePile(1130, floorY - 20, 15, 62, 38);
        for (const [x, y, i] of pile) {
          const s = 0.08 + (i / pile.length) * Math.min(dur * 0.45, 1.8) + C.R(i + 9) * 0.1;
          const k = p(t, s, s + 0.6);
          if (k > 0) PR.coin(K, x, -80 + (y + 80) * bounce(k), 38, k < 0.7 ? Math.cos(k * 14) : 1);
        }
      }
      if (data.show_character !== false) {
        if (role === 'granny') {
          CH.granny(K, 1730, floorY + 5, 1.04, t, { expression: isSerious ? 'worried' : (data.expression || 'shocked'), wave: 0 });
        } else {
          CH.roleCharacter(K, role, 1730, floorY + 5, 1.02, t, { wave: isSerious ? 0 : 1, mood: isSerious ? -1 : 1 });
        }
      }
      if (hasText(title)) popWrap(title, 120, 260, 78, isSerious ? '#ECEFF1' : PALETTE.gold, p(t, 0, 0.35), 880, 'left', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(subtitle)) pop(subtitle, 120, 420, 96, PALETTE.white, p(t, 0.08, 0.45), 'left', 'Rama', 880);
      if (hasVal) {
        const k = out(p(t, countStart, countEnd));
        const b = 1 + 0.05 * Math.sin(p(t, countEnd, countEnd + 0.3) * Math.PI);
        at(120, 640, () => txFit(prefix + C.fmt(val * k, decimals), 0, 0, 230, PALETTE.white, 860, 'left', 'Rama', 64, true), 0, b);
      }
      if (hasText(unit)) popWrap(unit, 120, 810, 120, isSerious ? '#CFD8DC' : PALETTE.gold, p(t, 0.25, 0.72), 860, 'left', 'Rama', { maxLines: 2, trackKey: true });
    }
  };

  // 2. bar_race
  SCENES.bar_race = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, io, popWrap, isVert, safe } = K;
    const bars = (Array.isArray(data.bars) ? data.bars : [])
      .filter((b) => b && hasText(b.label) && C.parseNumeric(b.value) !== null)
      .slice(0, 4);
    const title = data.title || '';
    const maxVal = Math.max(...bars.map((b) => Math.abs(C.parseNumeric(b.value) || 0)), 1);
    const isSerious = String(data.mood || '').toLowerCase() === 'serious';
    const colors = isSerious
      ? ['#546E7A', '#78909C', '#90A4AE', '#455A64']
      : [PALETTE.road, PALETTE.pink, PALETTE.orange, PALETTE.indigo];
    const unitPrefix = data.prefix ?? '';
    const unitSuffix = data.unit ?? '';

    const roadY = isSerious ? BG.bgSeriousSlate(K, t) : BG.bgTealHills(K, t);
    drawTag(K, data, isSerious ? '#90A4AE' : PALETTE.gold);
    const labelCol = isSerious ? '#ECEFF1' : PALETTE.tealDeep;

    if (!isSerious) {
      const truckX = isVert ? -260 + io(p(t, 0.1, dur * 0.55)) * 760 : -420 + io(p(t, 0.15, Math.min(dur * 0.65, 3.2))) * 880;
      PR.truck(K, truckX, roadY + (isVert ? 68 : 80), t, isVert ? 0.72 : 1.0);
    }

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.left, 200, 74, PALETTE.white, p(t, 0, 0.3), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const topStart = 420;
      const availH = Math.max(420, roadY - topStart - 110);
      const step = Math.min(250, availH / Math.max(1, bars.length));
      const barH = Math.min(110, step * 0.54);
      bars.forEach((b, i) => {
        const val = Math.abs(C.parseNumeric(b.value) || 0);
        // Requirement 7: Bars reach final value within 0.8 seconds
        const start = Math.min(0.18, i * 0.05);
        const end = 0.78;
        const prog = p(t, start, end);
        const disp = b.display && prog >= 0.96
          ? String(b.display)
          : `${unitPrefix}${C.fmt(val * K.out(prog))}${unitSuffix}`;
        CT.animatedBarRow(K, safe.left, topStart + i * step, safe.width, barH, val, maxVal, b.color || colors[i % colors.length], prog, b.label, b.sub || '', disp, labelCol);
      });
    } else {
      if (hasText(title)) popWrap(title, 120, 185, 92, PALETTE.white, p(t, 0, 0.3), 1400, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const topStart = 320;
      const availH = Math.max(360, roadY - topStart - 70);
      const step = Math.min(220, availH / Math.max(1, bars.length));
      const barH = Math.min(116, step * 0.56);
      bars.forEach((b, i) => {
        const val = Math.abs(C.parseNumeric(b.value) || 0);
        const start = Math.min(0.18, i * 0.05);
        const end = 0.78;
        const prog = p(t, start, end);
        const disp = b.display && prog >= 0.96
          ? String(b.display)
          : `${unitPrefix}${C.fmt(val * K.out(prog))}${unitSuffix}`;
        CT.animatedBarRow(K, 120, topStart + i * step, 1200, barH, val, maxVal, b.color || colors[i % colors.length], prog, b.label, b.sub || '', disp, labelCol);
      });
    }
  };

  // 3. split_card (exact proportional slice)
  SCENES.split_card = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, out, io, back, at, pa, rr, popWrap, txFit, isVert, safe } = K;
    const leftVal = C.parseNumeric(data.left_value);
    const rightVal = C.parseNumeric(data.right_value);
    const totalVal = C.parseNumeric(data.total_value) ?? ((leftVal || 0) + (rightVal || 0));
    const ratio = totalVal > 0 && rightVal !== null ? rightVal / totalVal : 0.2;
    const totalDisplay = data.total_display || (totalVal > 0 ? `${data.prefix ?? '₹'}${C.fmt(totalVal)}` : '');
    const title = data.title || '';
    const leftLabel = data.left_label || '';
    const rightLabel = data.right_label || '';
    const callout = data.callout || data.note || '';
    const yearFrom = C.parseNumeric(data.year_from);
    const yearTo = C.parseNumeric(data.year_to);

    const tTear = sTime(cues, 1, dur, 0.32);
    const tCallout = sTime(cues, 2, dur, 0.65);

    BG.bgCrimsonDots(K, t, false);
    drawTag(K, data, PALETTE.gold);

    const en = back(p(t, 0.05, 0.45));
    const tear = p(t, tTear, tTear + 0.65);
    const shake = t > tTear - 0.25 && t < tTear + 0.08 ? Math.sin(t * 90) * 5 : 0;

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 200, 68, PALETTE.white, p(t, 0.08, 0.55), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      const cardW = safe.width;
      const cardH = 260;
      const cy = 620;
      const { sliceWidth } = CT.splitCardVisual(K, safe.cx, cy, cardW, cardH, ratio, totalDisplay, en, tear, shake);
      const a = p(t, tTear + 0.4, tTear + 0.9);
      if (a > 0) {
        const bx1 = safe.cx - cardW / 2 + 16;
        const bx2 = bx1 + (cardW - sliceWidth - 28) * out(a);
        K.c.save();
        K.c.globalAlpha = K.cl(a * 3);
        pa(`M${bx1} ${cy + 165} L${bx1} ${cy + 195} L${bx2} ${cy + 195} L${bx2} ${cy + 165}`, null, PALETTE.white, 7);
        K.c.restore();
      }
      if (hasText(leftLabel)) popWrap(leftLabel, safe.left, cy + 290, 56, PALETTE.white, p(t, tTear + 0.45, tTear + 0.95), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      if (hasText(rightLabel)) popWrap(rightLabel, safe.left, cy + 405, 56, PALETTE.gold, p(t, tTear + 0.65, tTear + 1.15), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });

      const kc = p(t, tCallout, tCallout + 0.45);
      if (kc > 0 && (hasText(callout) || (yearFrom !== null && yearTo !== null))) {
        at(safe.cx, cy + 610, () => {
          rr(-safe.width / 2, -72, safe.width, 132, 64, PALETTE.crimsonDark);
          if (yearFrom !== null && yearTo !== null) {
            const yr = Math.round(yearFrom + (yearTo - yearFrom) * io(p(t, tCallout + 0.2, Math.min(dur, tCallout + 1.2))));
            txFit(String(yr), -safe.width / 2 + 40, 22, 62, PALETTE.gold, 190, 'left', 'Noto', 30);
            txFit(callout, safe.width / 2 - 40, 20, 48, PALETTE.white, safe.width - 270, 'right', 'Rama', 24, true);
          } else {
            txFit(callout, 0, 18, 48, PALETTE.white, safe.width - 72, 'center', 'Rama', 24, true);
          }
        }, 0, back(kc));
      }
    } else {
      if (hasText(title)) popWrap(title, 960, 185, 82, PALETTE.white, p(t, 0.08, 0.55), 1560, 'center', 'Rama', { maxLines: 2, trackKey: true });
      const cardW = 1500;
      const cardH = 330;
      const cy = 465;
      const { sliceWidth } = CT.splitCardVisual(K, 960, cy, cardW, cardH, ratio, totalDisplay, en, tear, shake);
      const a = p(t, tTear + 0.35, tTear + 0.85);
      if (a > 0) {
        const bx1 = 230;
        const bx2 = bx1 + (cardW - sliceWidth - 40) * out(a);
        K.c.save();
        K.c.globalAlpha = K.cl(a * 3);
        pa(`M${bx1} 672 L${bx1} 700 L${bx2} 700 L${bx2} 672`, null, PALETTE.white, 8);
        K.c.restore();
      }
      if (hasText(leftLabel)) popWrap(leftLabel, 760, 800, 82, PALETTE.white, p(t, tTear + 0.45, tTear + 0.95), 980, 'center', 'Rama', { maxLines: 1, trackKey: true });
      if (hasText(rightLabel)) popWrap(rightLabel, 1800, 804, 72, PALETTE.gold, p(t, tTear + 0.65, tTear + 1.15), 620, 'right', 'Rama', { maxLines: 1, trackKey: true });

      const kc = p(t, tCallout, tCallout + 0.45);
      if (kc > 0 && (hasText(callout) || (yearFrom !== null && yearTo !== null))) {
        at(960, 955, () => {
          rr(-620, -74, 1240, 134, 67, PALETTE.crimsonDark);
          if (yearFrom !== null && yearTo !== null) {
            const yr = Math.round(yearFrom + (yearTo - yearFrom) * io(p(t, tCallout + 0.25, Math.min(dur, tCallout + 1.3))));
            txFit(String(yr), -555, 26, 86, PALETTE.gold, 260, 'left', 'Noto', 40);
            txFit(callout, 560, 22, 72, PALETTE.white, 820, 'right', 'Rama', 30, true);
          } else {
            txFit(callout, 0, 22, 72, PALETTE.white, 1140, 'center', 'Rama', 30, true);
          }
        }, 0, back(kc));
      }
    }
  };

  // 4. people_grid
  SCENES.people_grid = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, io, back, at, popWrap, txFit, isVert, safe } = K;
    const totalVal = C.parseNumeric(data.total_value ?? data.total_count) ?? 40;
    const dropVal = C.parseNumeric(data.drop_value ?? data.drop_count) ?? 0;
    const totalIcons = Math.max(1, Math.min(65, Math.round(C.parseNumeric(data.total_icons) ?? Math.min(65, Math.max(10, totalVal)))));
    const dropIcons = totalVal > 0 && dropVal > 0
      ? Math.max(1, Math.min(totalIcons - 1, Math.round((dropVal / totalVal) * totalIcons)))
      : 0;
    const decimals = Number.isInteger(data.decimals) ? data.decimals : (Number.isInteger(totalVal) && Number.isInteger(dropVal) ? 0 : 2);
    const unit = data.unit || '';
    const title = data.title || '';
    const legend = data.legend || '';
    const bubble = data.bubble_text || '';
    const role = data.character || 'granny';

    const tDrop = sTime(cues, 1, dur, 0.45);
    const tBubble = sTime(cues, 2, dur, 0.68);
    const g = io(p(t, tDrop, tDrop + Math.min(1.4, dur * 0.3)));

    const floorY = BG.bgAmberFloor(K, t);
    drawTag(K, data, PALETTE.crimson);

    const curVal = totalVal - dropVal * g;
    const numStr = `${C.fmt(curVal, decimals)}${unit ? ' ' + unit : ''}`;

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.left, 190, 68, PALETTE.brown, p(t, 0.05, 0.45), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      at(safe.left, 345, () => txFit(numStr, 0, 0, 110, g > 0.05 ? PALETTE.crimson : PALETTE.brown, safe.width, 'left', 'Rama', 44, true), 0, p(t, 0.12, 0.42) > 0 ? 1 : 0);

      const cols = Math.min(8, Math.max(5, Math.ceil(Math.sqrt(totalIcons))));
      const cellX = safe.width / cols;
      const cellY = 88;
      CT.peopleGridVisual(K, safe.left + cellX * 0.45, 480, cols, totalIcons, dropIcons, cellX, cellY, 0.88, t, 0.25, tDrop, PALETTE.brown, PALETTE.crimson);

      if (hasText(legend)) txFit(legend, safe.left, floorY - 24, 34, PALETTE.brown, safe.width - 250, 'left', 'Noto', 22);
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, safe.right - 95, floorY + 8, 0.85, t, { mood: dropIcons > 0 && g > 0.1 ? -1 : 1, sari: PALETTE.teal, bor: PALETTE.white });
      }
      if (hasText(bubble)) {
        const bk = back(p(t, tBubble, tBubble + 0.4));
        PR.speechBubble(K, safe.left + 260, floorY - 240, 440, 130, bubble, { scale: bk, tail: 'right', fontSize: 40 });
      }
    } else {
      if (hasText(title)) popWrap(title, 110, 178, 84, PALETTE.brown, p(t, 0.05, 0.45), 1180, 'left', 'Rama', { maxLines: 1, trackKey: true });
      at(110, 345, () => txFit(numStr, 0, 0, 144, g > 0.05 ? PALETTE.crimson : PALETTE.brown, 1180, 'left', 'Rama', 54, true), 0, p(t, 0.12, 0.42) > 0 ? 1 : 0);

      const cols = totalIcons <= 24 ? 8 : 13;
      const cellX = cols === 13 ? 92 : 140;
      const cellY = cols === 13 ? 94 : 112;
      CT.peopleGridVisual(K, 150, 495, cols, totalIcons, dropIcons, cellX, cellY, cols === 13 ? 1.0 : 1.18, t, 0.25, tDrop, PALETTE.brown, PALETTE.crimson);

      if (hasText(legend)) txFit(legend, 110, 1020, 44, PALETTE.brown, 1200, 'left', 'Noto', 24);
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, 1620, floorY + 10, 1.04, t, { mood: dropIcons > 0 && g > 0.1 ? -1 : 1, sari: PALETTE.teal, bor: PALETTE.white });
      }
      if (hasText(bubble)) {
        const bk = back(p(t, tBubble, tBubble + 0.4));
        PR.speechBubble(K, 1590, 215, 500, 166, bubble, { scale: bk, tail: 'bottom', fontSize: 54 });
      }
    }
  };

  // 5. court_case
  SCENES.court_case = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, out, back, rr, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const leftLabel = data.left_label || '';
    const rightLabel = data.right_label || '';
    const stamp = data.status_badge || '';
    const sub = data.subtitle || '';
    const role = data.character || 'officer';

    const tGavel = sTime(cues, 1, dur, 0.45);
    const tStamp = sTime(cues, 2, dur, 0.65);

    const floorY = BG.bgNavyCourt(K, t);
    drawTag(K, data, PALETTE.gold);

    const tilt = Math.sin(t * 2.2) * 0.08 + (t > tGavel ? -0.06 * out(p(t, tGavel, tGavel + 0.4)) : 0);
    const gavelStrike = p(t, tGavel, tGavel + 0.18);
    const gavelAngle = gavelStrike <= 0 ? -0.55 + Math.sin(t * 3) * 0.04 : -0.55 + 0.68 * K.io(gavelStrike) - 0.14 * K.out(p(t, tGavel + 0.18, tGavel + 0.36));
    const glow = p(t, tGavel + 0.16, tGavel + 0.65);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, PALETTE.gold, p(t, 0.05, 0.5), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      PR.scalesOfJustice(K, safe.cx, 540, 1.05, tilt);

      if (hasText(leftLabel)) {
        rr(safe.left, 760, safe.width * 0.47, 118, 22, PALETTE.navyLight, PALETTE.gold, 4);
        txFit(leftLabel, safe.left + safe.width * 0.235, 832, 36, PALETTE.white, safe.width * 0.42, 'center', 'Rama', 20, true);
      }
      if (hasText(rightLabel)) {
        rr(safe.right - safe.width * 0.47, 760, safe.width * 0.47, 118, 22, PALETTE.crimsonDark, PALETTE.gold, 4);
        txFit(rightLabel, safe.right - safe.width * 0.235, 832, 36, PALETTE.white, safe.width * 0.42, 'center', 'Rama', 20, true);
      }
      PR.gavel(K, safe.cx - 80, 1060, 0.92, gavelAngle, glow > 0 && glow < 1 ? glow : 0);
      if (hasText(stamp)) PR.stampMark(K, safe.cx, 1270, stamp, PALETTE.gold, p(t, tStamp, tStamp + 0.32), -0.06);
      if (hasText(sub)) popWrap(sub, safe.cx, 1410, 42, PALETTE.cream, p(t, 0.25, 0.75), safe.width, 'center', 'Noto', { maxLines: 2, trackKey: true });
      if (data.show_character !== false) CH.roleCharacter(K, role, safe.right - 90, floorY + 8, 0.72, t, { mood: 0 });
    } else {
      if (hasText(title)) popWrap(title, 110, 175, 82, PALETTE.gold, p(t, 0.05, 0.5), 1160, 'left', 'Rama', { maxLines: 2, trackKey: true });
      PR.scalesOfJustice(K, 540, 520, 1.32, tilt);

      if (hasText(leftLabel)) {
        rr(140, 770, 360, 114, 22, PALETTE.navyLight, PALETTE.gold, 4);
        txFit(leftLabel, 320, 840, 40, PALETTE.white, 320, 'center', 'Rama', 22, true);
      }
      if (hasText(rightLabel)) {
        rr(580, 770, 360, 114, 22, PALETTE.crimsonDark, PALETTE.gold, 4);
        txFit(rightLabel, 760, 840, 40, PALETTE.white, 320, 'center', 'Rama', 22, true);
      }
      PR.gavel(K, 1270, 495, 1.18, gavelAngle, glow > 0 && glow < 1 ? glow : 0);
      if (hasText(stamp)) PR.stampMark(K, 1260, 730, stamp, PALETTE.crimson, p(t, tStamp, tStamp + 0.32), -0.1);
      if (hasText(sub)) popWrap(sub, 1260, 895, 42, PALETTE.cream, p(t, 0.25, 0.7), 620, 'center', 'Noto', { maxLines: 2, trackKey: true });
      if (data.show_character !== false) CH.roleCharacter(K, role, 1710, floorY + 8, 1.0, t, { mood: 0 });
    }
  };

  // 6. checklist
  SCENES.checklist = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, popWrap, isVert, safe } = K;
    const title = data.title || '';
    const items = (Array.isArray(data.items) ? data.items : []).slice(0, 5);
    const role = data.character || 'homemaker';

    BG.bgDeepTealGrid(K, t);
    drawTag(K, data, PALETTE.gold);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.left, 195, 68, PALETTE.gold, p(t, 0.05, 0.5), safe.width, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const topY = 340;
      const availH = Math.max(540, 1080 - topY);
      const rowGap = Math.min(220, availH / Math.max(1, items.length));
      const rowH = Math.min(168, rowGap - 28);
      items.forEach((it, i) => {
        const label = typeof it === 'string' ? it : (it.text || it.title || '');
        const sub = typeof it === 'object' ? (it.sub || '') : '';
        const st = sTime(cues, i, dur, 0.06 + (i / Math.max(1, items.length)) * 0.42);
        PR.checklistRow(K, safe.left, topY + i * rowGap, safe.width, rowH, label, sub, p(t, st, st + 0.35), p(t, st + 0.2, st + 0.52));
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, safe.cx, K.H - 220, 0.94, t, { mood: 1, wave: 1 });
      }
    } else {
      if (hasText(title)) popWrap(title, 120, 180, 82, PALETTE.gold, p(t, 0.05, 0.5), 1220, 'left', 'Rama', { maxLines: 2, trackKey: true });
      const topY = 275;
      const rowGap = Math.min(156, 700 / Math.max(1, items.length));
      const rowH = Math.min(122, rowGap - 22);
      items.forEach((it, i) => {
        const label = typeof it === 'string' ? it : (it.text || it.title || '');
        const sub = typeof it === 'object' ? (it.sub || '') : '';
        const st = sTime(cues, i, dur, 0.1 + (i / Math.max(1, items.length)) * 0.62);
        PR.checklistRow(K, 120, topY + i * rowGap, 1220, rowH, label, sub, p(t, st, st + 0.35), p(t, st + 0.22, st + 0.58));
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, 1650, 960, 1.04, t, { mood: 1, wave: t > dur * 0.65 ? 1 : 0 });
      }
    }
  };

  // 7. document_check
  SCENES.document_check = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, io, popWrap, isVert, safe } = K;
    const title = data.title || '';
    const docHeader = data.doc_header || title || '';
    const rawLines = Array.isArray(data.lines) && data.lines.length > 0
      ? data.lines
      : (Array.isArray(data.items) ? data.items.map((x) => (typeof x === 'string' ? x : x?.title || x?.text || '')) : []);
    const lines = rawLines.filter(Boolean);
    const stampText = data.stamp_text || '';
    const stampColor = data.stamp_ok ? PALETTE.green : PALETTE.crimson;
    const hiIdx = Number.isInteger(data.highlight_index) ? data.highlight_index : Math.min(1, Math.max(0, lines.length - 1));
    const role = data.character || 'officer';

    const tScan = sTime(cues, 1, dur, 0.3);
    const tStamp = sTime(cues, 2, dur, 0.68);

    BG.bgWarmPaper(K, t);
    drawTag(K, data, PALETTE.crimson);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, PALETTE.tealDark, p(t, 0.05, 0.5), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      const docW = safe.width * 0.96;
      const docH = 740;
      const docX = safe.cx;
      const docY = 740 + (1 - K.out(p(t, 0.05, 0.45))) * 100;
      PR.documentPage(K, docX, docY, docW, docH, lines, {
        header: docHeader,
        redacted: Boolean(data.redacted),
        highlightIdx: hiIdx,
        highlightP: p(t, tScan, tScan + 0.5)
      });
      const magProg = io(p(t, 0.2, Math.max(1.8, tStamp)));
      const magX = docX - 160 + Math.sin(magProg * Math.PI * 2) * 140;
      const magY = docY - 120 + Math.cos(t * 1.4) * 32 + magProg * 140;
      PR.magnifyingGlass(K, magX, magY, 82, 0.72);
      if (hasText(stampText)) PR.stampMark(K, docX + 70, docY + 230, stampText, stampColor, p(t, tStamp, tStamp + 0.3), -0.14);
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, safe.cx, K.H - 220, 0.92, t, { mood: data.stamp_ok ? 1 : 0 });
      }
    } else {
      if (hasText(title)) popWrap(title, 110, 185, 80, PALETTE.tealDark, p(t, 0.05, 0.5), 760, 'left', 'Rama', { maxLines: 3, trackKey: true });
      if (hasText(data.subtitle)) popWrap(data.subtitle, 110, 420, 46, PALETTE.ink, p(t, 0.2, 0.65), 620, 'left', 'Noto', { maxLines: 3, trackKey: true });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, 340, 990, 0.92, t, { mood: data.stamp_ok ? 1 : 0 });
      }
      const docX = 1230;
      const docY = 550 + (1 - K.out(p(t, 0.05, 0.45))) * 120;
      PR.documentPage(K, docX, docY, 820, 820, lines, {
        header: docHeader,
        redacted: Boolean(data.redacted),
        highlightIdx: hiIdx,
        highlightP: p(t, tScan, tScan + 0.5)
      });
      const magProg = io(p(t, 0.25, Math.max(2.0, tStamp)));
      const magX = docX - 180 + magProg * 280;
      const magY = docY - 140 + Math.sin(t * 2.1) * 44;
      PR.magnifyingGlass(K, magX, magY, 96, 0.72);
      if (hasText(stampText)) PR.stampMark(K, docX + 120, docY + 245, stampText, stampColor, p(t, tStamp, tStamp + 0.3), -0.14);
    }
  };

  // 8. phone_scam
  SCENES.phone_scam = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, back, rr, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const caller = data.caller_label || '';
    const alertSub = data.alert_sub || '';
    const stopLabel = data.stop_label || '';
    const tips = (Array.isArray(data.tips) ? data.tips : []).slice(0, 3);
    const role = data.character || 'granny';

    const tStop = sTime(cues, 1, dur, 0.5);
    const blocked = t >= tStop;

    BG.bgCrimsonDots(K, t, true);
    drawTag(K, data, PALETTE.gold);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 70, PALETTE.gold, p(t, 0.05, 0.45), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      PR.smartphone(K, safe.cx, 585, 360, 540, { t, ringing: !blocked, blocked, title: caller, sub: alertSub, alertColor: blocked ? PALETTE.green : PALETTE.crimson });
      if (blocked) {
        PR.shieldIcon(K, safe.cx + 145, 390, back(p(t, tStop, tStop + 0.38)) * 0.9, PALETTE.green, stopLabel);
      } else {
        CH.shadowCaller(K, safe.right - 95, 385, 0.62, t);
      }
      tips.forEach((tip, i) => {
        const st = 0.08 + i * 0.16;
        const k = p(t, st, st + 0.32);
        if (k <= 0) return;
        const y = 905 + i * 140;
        K.c.save();
        K.c.globalAlpha = K.cl(k * 3);
        rr(safe.left, y, safe.width, 124, 26, PALETTE.crimsonDark, PALETTE.gold, 4);
        txFit(String(tip), safe.left + 36, y + 80, 54, PALETTE.white, safe.width - 72, 'left', 'Rama', 44, true);
        K.c.restore();
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, safe.cx, K.H - 140, 0.66, t, { mood: blocked ? 1 : -1 });
      }
    } else {
      if (hasText(title)) popWrap(title, 120, 185, 82, PALETTE.gold, p(t, 0.05, 0.45), 980, 'left', 'Rama', { maxLines: 2, trackKey: true });
      PR.smartphone(K, 540, 585, 410, 680, { t, ringing: !blocked, blocked, title: caller, sub: alertSub, alertColor: blocked ? PALETTE.green : PALETTE.crimson });
      if (blocked) {
        PR.shieldIcon(K, 760, 360, back(p(t, tStop, tStop + 0.38)) * 1.0, PALETTE.green, stopLabel);
      } else {
        CH.shadowCaller(K, 815, 360, 0.78, t);
      }
      tips.forEach((tip, i) => {
        const st = sTime(cues, i, dur, 0.2 + i * 0.22);
        const k = p(t, st, st + 0.35);
        if (k <= 0) return;
        const y = 340 + i * 150;
        K.c.save();
        K.c.globalAlpha = K.cl(k * 3);
        rr(930, y, 760, 118, 24, PALETTE.crimsonDark, PALETTE.gold, 3);
        txFit(String(tip), 970, y + 72, 44, PALETTE.white, 680, 'left', 'Rama', 24, true);
        K.c.restore();
      });
      if (data.show_character !== false) {
        CH.roleCharacter(K, role, 1745, 975, 0.88, t, { mood: blocked ? 1 : -1 });
      }
    }
  };

  // 9. bill_breakdown
  SCENES.bill_breakdown = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, popWrap, isVert, safe } = K;
    const title = data.title || '';
    const header = data.header || '';
    const items = (Array.isArray(data.items) ? data.items : []).slice(0, 6);
    const paletteCycle = [PALETTE.teal, PALETTE.pink, PALETTE.orange, PALETTE.indigo, PALETTE.green, PALETTE.crimson];
    const colored = items.map((it, i) => ({
      ...it,
      value: C.parseNumeric(it.value) ?? 0,
      color: it.color || paletteCycle[i % paletteCycle.length]
    }));
    const totalLabel = data.total_label || '';
    const totalDisplay = data.total_display || '';
    const revealStart = sTime(cues, 0, dur, 0.08);
    const revealEnd = Math.max(revealStart + 1.2, Math.min(dur * 0.82, sEnd(cues, Math.max(0, (cues.sentences?.length || 1) - 1), dur, 0.78)));
    const revealP = p(t, revealStart, revealEnd);

    BG.bgIndigoRays(K, t, isVert ? safe.cx : 1320, isVert ? 540 : 540);
    drawTag(K, data, PALETTE.gold);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, PALETTE.gold, p(t, 0.05, 0.45), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      CT.donutBreakdown(K, safe.cx, 490, 150, colored, p(t, 0.15, Math.min(dur * 0.7, 2.6)));
      PR.receiptBill(K, safe.cx, 1085, safe.width, 760, colored, { header, totalLabel, totalDisplay, revealP });
    } else {
      if (hasText(title)) popWrap(title, 120, 170, 74, PALETTE.gold, p(t, 0.05, 0.45), 1600, 'left', 'Rama', { maxLines: 1, trackKey: true });
      PR.receiptBill(K, 560, 635, 800, 700, colored, { header, totalLabel, totalDisplay, revealP });
      CT.donutBreakdown(K, 1410, 585, 255, colored, p(t, 0.2, Math.min(dur * 0.7, 2.8)));
    }
  };

  // 10. map_location
  SCENES.map_location = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, rr, popWrap, txFit, isVert, safe } = K;
    const title = data.title || '';
    const location = data.location || '';
    const stats = (Array.isArray(data.stats) ? data.stats : []).slice(0, 3);
    const tPin = sTime(cues, 0, dur, 0.15);

    BG.bgTealHills(K, t, K.H - (isVert ? 260 : 120));
    drawTag(K, data, PALETTE.gold);

    if (isVert) {
      if (hasText(title)) popWrap(title, safe.cx, 195, 68, PALETTE.white, p(t, 0.05, 0.45), safe.width, 'center', 'Rama', { maxLines: 2, trackKey: true });
      PR.abstractRegionMap(K, safe.cx, 620, 1.18, t, { pinX: data.pin_x ?? 24, pinY: data.pin_y ?? -20, pinP: p(t, tPin, tPin + 0.65) });
      if (hasText(location)) K.pill(location, safe.cx, 960, 42, PALETTE.crimson, PALETTE.white, 'center', safe.width);
      stats.forEach((stItem, i) => {
        const st = sTime(cues, i, dur, 0.25 + i * 0.2);
        const k = p(t, st, st + 0.35);
        if (k <= 0) return;
        const y = 1040 + i * 142;
        K.c.save();
        K.c.globalAlpha = K.cl(k * 3);
        rr(safe.left, y, safe.width, 118, 22, PALETTE.paper);
        txFit(stItem.label || '', safe.left + 32, y + 48, 30, PALETTE.tealDark, safe.width - 64, 'left', 'Noto', 20);
        txFit(String(stItem.value || ''), safe.left + 32, y + 96, 46, PALETTE.crimsonDark, safe.width - 64, 'left', 'Rama', 24, true);
        K.c.restore();
      });
    } else {
      if (hasText(title)) popWrap(title, 120, 180, 82, PALETTE.white, p(t, 0.05, 0.45), 980, 'left', 'Rama', { maxLines: 2, trackKey: true });
      PR.abstractRegionMap(K, 540, 610, 1.4, t, { pinX: data.pin_x ?? 24, pinY: data.pin_y ?? -20, pinP: p(t, tPin, tPin + 0.65) });
      if (hasText(location)) K.pill(location, 540, 955, 42, PALETTE.crimson, PALETTE.white, 'center', 540);
      stats.forEach((stItem, i) => {
        const st = sTime(cues, i, dur, 0.25 + i * 0.2);
        const k = p(t, st, st + 0.35);
        if (k <= 0) return;
        const y = 270 + i * 205;
        K.c.save();
        K.c.globalAlpha = K.cl(k * 3);
        rr(1020, y, 760, 162, 26, PALETTE.paper);
        txFit(stItem.label || '', 1064, y + 60, 34, PALETTE.tealDark, 672, 'left', 'Noto', 22);
        txFit(String(stItem.value || ''), 1064, y + 128, 60, PALETTE.crimsonDark, 672, 'left', 'Rama', 28, true);
        K.c.restore();
      });
    }
  };

  /** Detect whether ending text is actually a question. */
  function isQuestionLine(txt = '') {
    const s = String(txt || '').trim();
    if (!s) return true;
    if (s.includes('?')) return true;
    return /(ఏమిటి|ఎందుకు|ఎలా|ఎవరు|ఎక్కడ|ఎప్పుడు|ఎంత|ఏది|ఏవి|(?:ందా|న్నారా|తారా|డారా|వచ్చా|గలరా|లేదా|కాదా|ఉందా)\s*[.?!]*$)/u.test(s);
  }

  // 11. question_ending
  SCENES.question_ending = (K, t, dur, data = {}, cues = {}) => {
    const { PALETTE, p, io, back, rr, popWrap, txFit, isVert, safe, W } = K;
    const question = data.question || data.title || '';
    const cta = data.cta || '';
    const isAvva = Boolean(data.is_avva || String(data.series || '').startsWith('avva_'));
    const isSerious = String(data.mood || '').toLowerCase() === 'serious';
    const role = data.character || (isAvva ? 'granny' : 'granny');
    const expr = isSerious ? (data.expression === 'sad' ? 'sad' : 'worried') : (data.expression || 'proud');
    const isQ = isQuestionLine(question);
    const tCta = sTime(cues, 1, dur, 0.45);

    const floorY = isSerious ? BG.bgSeriousSlate(K, t) : BG.bgAmberFloor(K, t);
    drawTag(K, data, isSerious ? '#90A4AE' : PALETTE.crimson);
    const textCol = isSerious ? '#ECEFF1' : PALETTE.brown;
    const ctaBg = isSerious ? '#546E7A' : PALETTE.crimson;

    const drawTopBadge = (x, y, s) => {
      if (isQ) {
        PR.questionMarkBurst(K, x, y, s, t, PALETTE.white);
      } else {
        PR.shareIconBurst(K, x, y, s, t, PALETTE.white);
      }
    };

    const drawEndingChar = (x, y, s) => {
      if (role === 'granny') {
        CH.granny(K, x, y, s, t, {
          expression: expr,
          wave: isSerious ? 0 : 1,
          sari: isSerious ? '#546E7A' : (data.sari || PALETTE.indigo),
          bor: PALETTE.gold
        });
      } else {
        CH.roleCharacter(K, role, x, y, s, t, {
          wave: isSerious ? 0 : 1,
          mood: isSerious ? -1 : 1,
          sari: isSerious ? '#546E7A' : PALETTE.indigo,
          bor: PALETTE.gold
        });
      }
    };

    if (isVert) {
      // Four endings, so a run of Shorts never ends the same way (see engine/rules/archetypes.json).
      const style = ['freeze', 'walk_off', 'stamp', 'loop'].includes(data.ending_style) ? data.ending_style : 'freeze';
      const ST = root.PP_SETTINGS;
      const S = root.PP_SCENES;
      let floor = floorY;
      if (style === 'loop' && data.cover && S.channel_cover) {
        // Ends on the same close-up the Short opened with, so the replay feels continuous.
        S.channel_cover(K, t, dur, { ...data.cover, top: '', big: '', badge: '', __anim: true }, cues);
      } else if (!isSerious && data.setting && ST && ST.SETTINGS && ST.SETTINGS[data.setting]) {
        floor = ST.drawSetting(K, data.setting, t);
        drawTag(K, data, PALETTE.crimson);
      }

      const qSize = 70;
      const qLines = hasText(question) ? K.wrapLines(question, qSize, safe.width - 70, 'Rama', 4) : [];
      const cardY = style === 'loop' ? 230 : 300;
      const cardH = Math.max(1, qLines.length) * qSize * 1.24 + 96;
      const kCard = back(p(t, 0, 0.35));
      if (qLines.length) {
        K.at(safe.cx, cardY + cardH / 2, () => {
          rr(-safe.width / 2, -cardH / 2, safe.width, cardH, 36, isSerious ? '#ECEFF1' : PALETTE.paper, PALETTE.gold, 6);
        }, 0, Math.max(0.9, kCard));
        popWrap(question, safe.cx, cardY + 48 + qSize * 0.95, qSize, isSerious ? '#263238' : PALETTE.crimsonDark, p(t, 0, 0.35), safe.width - 70, 'center', 'Rama', { maxLines: 4, trackKey: true });
        drawTopBadge(safe.right - 40, cardY - 10, 0.55);
      }
      const kc = p(t, tCta, tCta + 0.4);
      if (kc > 0 && hasText(cta)) {
        K.at(safe.cx, cardY + cardH + 110, () => {
          rr(-safe.width / 2, -62, safe.width, 124, 62, ctaBg);
          txFit(cta, 0, 18, 46, PALETTE.white, safe.width - 72, 'center', 'Rama', 34, true);
        }, 0, back(kc));
      }

      if (style === 'stamp') {
        const tStamp = Math.max(0.6, Math.min(dur - 0.8, dur * 0.4));
        const ks = p(t, tStamp, tStamp + 0.22);
        if (ks > 0) {
          const jolt = t < tStamp + 0.3 ? Math.sin(t * 80) * 8 * (1 - p(t, tStamp, tStamp + 0.3)) : 0;
          K.at(safe.cx + jolt, cardY + cardH + 200, () => PR.stampMark(K, 0, 0, data.stamp_text || 'మీ జవాబు?', PALETTE.crimson, ks, -0.14), 0, 1.3);
        }
      }

      if (data.show_character !== false && style !== 'loop') {
        let ax = safe.cx;
        let ay = floor + 8;
        if (style === 'walk_off') {
          const kw = io(p(t, dur * 0.45, dur));
          ax = safe.cx + kw * (W - safe.cx + 260);
          ay = floor + 8 - Math.abs(Math.sin(t * 9)) * 10 * (kw > 0 && kw < 1 ? 1 : 0);
        }
        drawEndingChar(ax, ay, 1.06);
      }
      if (style === 'freeze') {
        const kf = p(t, dur - 0.5, dur - 0.35);
        if (kf > 0 && kf < 1) {
          K.c.fillStyle = `rgba(255,255,255,${(0.55 * (1 - Math.abs(kf * 2 - 1))).toFixed(3)})`;
          K.c.fillRect(0, 0, W, K.H);
        }
      }
    } else {
      drawTopBadge(380, 480, 1.28);
      if (hasText(question)) popWrap(question, 660, 360, 82, textCol, p(t, 0, 0.35), 820, 'left', 'Rama', { maxLines: 3, trackKey: true });
      const kc = p(t, tCta, tCta + 0.4);
      if (kc > 0 && hasText(cta)) {
        K.at(1070, 740, () => {
          rr(-410, -70, 820, 140, 70, ctaBg);
          txFit(cta, 0, 22, 54, PALETTE.white, 740, 'center', 'Rama', 26, true);
        }, 0, back(kc));
      }
      if (data.show_character !== false) {
        drawEndingChar(1690, floorY + 10, 1.08);
      }
    }
  };

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, SCENES);
  root.PP_SCENE_TIME = { sTime, sEnd };
})(window);
