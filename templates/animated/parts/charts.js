/* Reusable pure time-based chart components (bars, split cards, people grids, donuts).
 * All numbers are passed dynamically from scene data — zero hardcoded figures.
 */
(function (root) {
  'use strict';

  /** Single animated horizontal bar row matching kit bar_race styling. */
  function animatedBarRow(K, x, y, maxBarW, barH, value, maxVal, color, progress, label, sub, valueStr, labelColor = '#06343A') {
    if (progress <= 0) return;
    const { c, rr, txFit, PALETTE } = K;
    const ease = K.out(progress);
    const ratio = maxVal > 0 ? Math.abs(value) / maxVal : 0;
    const w = Math.max(24, maxBarW * ratio * ease);
    c.save();
    c.globalAlpha = K.cl(progress * 4);
    const labelSize = K.isVert ? 40 : 50;
    const subSize = K.isVert ? 32 : 40;
    const labelEnd = txFit(label, x, y - 18, labelSize, labelColor, maxBarW * 0.72, 'left', 'Rama', 24, true);
    if (sub) {
      txFit(sub, x + labelEnd.width + 16, y - 18, subSize, labelColor, Math.max(120, maxBarW - labelEnd.width - 20), 'left', 'Noto', 20);
    }
    rr(x, y, w, barH, 18, color);
    const valX = K.isVert ? x + 22 : x + w + 24;
    const valMaxW = K.isVert ? Math.max(200, maxBarW - 36) : Math.max(180, K.safe.right - valX);
    const valColor = K.isVert && w > 240 ? PALETTE.white : PALETTE.white;
    if (K.isVert) {
      // On narrow vertical bars place value safely inside or right below so it never clips the right edge
      if (w > 260) {
        txFit(valueStr, x + 24, y + barH * 0.67, Math.min(48, barH * 0.56), valColor, w - 40, 'left', 'Noto', 22);
      } else {
        txFit(valueStr, x + w + 18, y + barH * 0.67, Math.min(44, barH * 0.52), valColor, Math.max(160, K.safe.right - (x + w + 18)), 'left', 'Noto', 22);
      }
    } else {
      txFit(valueStr, valX, y + barH * 0.68, Math.min(58, barH * 0.54), valColor, valMaxW, 'left', 'Noto', 24);
    }
    c.restore();
  }

  /** Split card where the smaller slice is physically proportional to ratio in [0.02, 0.5]. */
  function splitCardVisual(K, cx, cy, w, h, ratio, totalText, en, tear, shakeX = 0) {
    const { c, at, rr, txFit, PALETTE } = K;
    const safeRatio = K.cl(ratio, 0.04, 0.5);
    const sl = w * safeRatio;

    at(cx + shakeX, cy, () => {
      const drawCard = (clipX, clipW) => {
        c.save();
        c.beginPath();
        c.rect(clipX, -h / 2 - 20, clipW, h + 60);
        c.clip();
        rr(-w / 2, -h / 2 + 14, w, h, 26, 'rgba(0,0,0,.25)');
        rr(-w / 2, -h / 2, w, h, 26, PALETTE.cream);
        c.beginPath();
        c.roundRect(-w / 2 + 20, -h / 2 + 20, w - 40, h - 40, 16);
        c.lineWidth = 6;
        c.strokeStyle = PALETTE.teal;
        c.stroke();
        const fontSz = K.isVert ? 128 : 196;
        txFit(totalText, -sl * 0.25, fontSz * 0.34, fontSz, PALETTE.tealDark, w - sl - 72, 'center', 'Rama', 48);
        c.restore();
      };
      drawCard(-w / 2, w - sl);
      at(w / 2 - sl / 2 + tear * 22, K.out(tear) * 30, () => {
        c.translate(-(w / 2 - sl / 2), 0);
        drawCard(w / 2 - sl, sl);
        c.save();
        c.beginPath();
        c.roundRect(-w / 2, -h / 2, w, h, 26);
        c.clip();
        c.fillStyle = `rgba(255,194,46,${tear})`;
        c.fillRect(w / 2 - sl, -h / 2, sl, h);
        c.restore();
      }, tear * 0.05);
    }, 0, en);

    return { sliceWidth: sl };
  }

  /** Animated proportional donut breakdown chart. */
  function donutBreakdown(K, cx, cy, r, items = [], progress = 1) {
    const { c, ci, txFit, PALETTE } = K;
    const total = items.reduce((s, it) => s + Math.max(0, Number(it.value) || 0), 0);
    if (total <= 0) {
      ci(cx, cy, r, 'rgba(255,255,255,.15)');
      return;
    }
    const thick = r * 0.38;
    const drawR = r - thick / 2;
    let start = -Math.PI / 2;
    const maxAngle = Math.PI * 2 * K.out(progress);
    let consumed = 0;

    for (let i = 0; i < items.length; i++) {
      const val = Math.max(0, Number(items[i].value) || 0);
      const slice = (val / total) * Math.PI * 2;
      const drawSlice = Math.min(slice, Math.max(0, maxAngle - consumed));
      if (drawSlice > 0.001) {
        c.beginPath();
        c.arc(cx, cy, drawR, start, start + drawSlice);
        c.strokeStyle = items[i].color || PALETTE.teal;
        c.lineWidth = thick;
        c.lineCap = 'butt';
        c.stroke();
      }
      start += slice;
      consumed += slice;
    }
    ci(cx, cy, r - thick - 4, PALETTE.paper);
    txFit(String(items.length), cx, cy + 4, r * 0.42, PALETTE.tealDark, r, 'center', 'Noto', 28);
    txFit('అంశాలు', cx, cy + Math.max(48, r * 0.25), r * 0.17, PALETTE.ink, r * 0.86, 'center', 'Noto', 18);
  }

  /** Draw animated grid of person figures with optional highlighted drop/exit figures. */
  function peopleGridVisual(K, startX, startY, cols, totalIcons, dropIcons, cellX, cellY, figScale, t, enterStart, dropStart, baseColor = '#3A1200', dropColor = '#C9203B') {
    const { c, p, back, io } = K;
    const person = root.PP_CHARS.person;
    const safeTotal = Math.max(1, Math.min(80, Math.round(totalIcons)));
    const safeDrop = Math.max(0, Math.min(safeTotal, Math.round(dropIcons)));
    const keepCount = safeTotal - safeDrop;

    for (let i = 0; i < safeTotal; i++) {
      const x = startX + (i % cols) * cellX;
      const y = startY + Math.floor(i / cols) * cellY;
      const stagger = enterStart + (i / safeTotal) * 0.35;
      const k = back(p(t, stagger, stagger + 0.12));
      if (k <= 0) continue;
      if (i < keepCount) {
        person(K, x, y, k * figScale, baseColor);
      } else {
        const idx = i - keepCount;
        const q = p(t, dropStart + idx * 0.08, dropStart + 0.28 + idx * 0.08);
        c.save();
        c.globalAlpha = 1 - q * q;
        person(
          K,
          x + q * 60,
          y - io(q) * 260,
          k * figScale * (1 + 0.38 * q),
          q > 0.02 || t > dropStart - 0.06 ? dropColor : baseColor
        );
        c.restore();
      }
    }
  }

  root.PP_CHARTS = {
    animatedBarRow,
    splitCardVisual,
    donutBreakdown,
    peopleGridVisual
  };
})(window);
