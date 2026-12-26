/* Channel cover / thumbnail (still image, not a video scene).
 * Works at 1080x1920 (Shorts/Reels) and 1280x720 (long videos).
 * data: { top, big, prop, prop_label, prop_sub, expression, tone: 'normal'|'serious', badge }
 * On vertical covers everything that matters stays inside the central square,
 * because Instagram crops the profile grid.
 */
(function (root) {
  'use strict';

  const CH = root.PP_CHARS;
  const PR = root.PP_PROPS;

  function rays(K, cx, cy, colA, colB) {
    const { c, W, H } = K;
    c.fillStyle = colA;
    c.fillRect(0, 0, W, H);
    c.fillStyle = colB;
    const R = Math.hypot(W, H) * 1.1;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      c.lineTo(cx + Math.cos(a + Math.PI / n) * R, cy + Math.sin(a + Math.PI / n) * R);
      c.closePath();
      c.fill();
    }
  }

  /** Split on explicit newlines, then find the largest size at which everything fits. */
  function fitBlock(K, text, maxW, maxH, startSize, maxLines) {
    const parts = String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
    for (let size = startSize; size >= 60; size -= 4) {
      const lines = parts.flatMap((p) => K.wrapLines(p, size, maxW, 'Rama', 6));
      K.setFont(size, 'Rama');
      const wide = lines.some((l) => K.c.measureText(l).width > maxW);
      if (!wide && lines.length <= Math.max(maxLines, parts.length) && lines.length * size * 1.22 <= maxH) return { lines, size };
    }
    K.recordOverflow('cover_text', text, 0, 0, maxW * 2, maxW);
    return { lines: parts, size: 60 };
  }

  function outlined(K, str, x, y, size, fill, align) {
    const { c } = K;
    K.setFont(size, 'Rama');
    c.textAlign = align;
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.strokeStyle = '#120806';
    c.lineWidth = Math.max(14, size * 0.2);
    c.strokeText(str, x, y + size * 0.05);
    c.fillStyle = fill;
    c.fillText(str, x, y);
  }

  function drawProp(K, data, x, y, s) {
    const { at, PALETTE } = K;
    const label = data.prop_label || '';
    const sub = data.prop_sub || '';
    switch (data.prop) {
      case 'phone':
        at(x, y, () => {
          PR.smartphone(K, 0, 0, 330, 560, { t: 0, title: label, sub });
        }, -0.13, s);
        break;
      case 'coins':
        at(x, y, () => {
          for (const [cx, cy, r] of [[-120, 170, 84], [60, 190, 84], [-40, 60, 92], [120, 40, 76], [-130, -60, 72], [40, -110, 100]]) PR.coin(K, cx, cy, r);
        }, 0, s);
        break;
      case 'document':
        at(x, y, () => {
          PR.documentPage(K, 0, 0, 380, 500, [], { header: label });
          if (sub) PR.stampMark(K, 0, 110, sub, PALETTE.crimson, 1, -0.2);
        }, -0.1, s);
        break;
      case 'shield':
        at(x, y, () => PR.shieldIcon(K, 0, 0, 2.1, '#16A34A', label), 0.08, s);
        break;
      case 'question':
        at(x, y, () => PR.questionMarkBurst(K, 0, 0, 1.45, 0), 0, s);
        break;
      default:
        break;
    }
  }

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, {
    channel_cover: (K, t, dur, data = {}) => {
      const { c, W, H, ci, isVert, PALETTE } = K;
      const serious = data.tone === 'serious';
      const colA = serious ? '#1B2430' : '#B3122B';
      const colB = serious ? '#243140' : '#CF1C36';
      const hot = serious ? '#FF5A4F' : '#FFD21F';
      const glow = serious ? '#5B6B7C' : '#FFC22E';
      const expr = data.expression || (serious ? 'worried' : 'shocked');

      const L = isVert
        ? { ax: 735, ay: 2120, as: 2.05, gx: 640, gy: 1330, gr: 520, px: 285, py: 1290, ps: 1.12, tx: W / 2, tw: 940, topY: 505, topS: 84, bigY: 560, bigH: 420, bigS: 190, al: 'center' }
        : { ax: 1030, ay: 900, as: 1.36, gx: 1010, gy: 420, gr: 330, px: 735, py: 520, ps: 0.52, tx: 50, tw: 690, topY: 118, topS: 64, bigY: 150, bigH: 420, bigS: 150, al: 'left' };

      rays(K, L.gx, L.gy, colA, colB);
      ci(L.gx, L.gy, L.gr, glow);
      ci(L.gx, L.gy, L.gr * 0.82, serious ? '#74879A' : '#FFE08A');

      CH.granny(K, L.ax, L.ay, L.as, 0.3, {
        expression: expr,
        wave: expr === 'shocked' && !serious ? 1 : 0,
        sari: serious ? '#4A6572' : PALETTE.pink,
        bor: PALETTE.gold
      });
      drawProp(K, data, L.px, L.py, L.ps);

      const block = fitBlock(K, data.big, L.tw, L.bigH, L.bigS, 2);
      const step = block.size * 1.22;
      if (data.top) {
        K.setFont(L.topS, 'Rama');
        let ts = L.topS;
        while (c.measureText(data.top).width > L.tw - 60 && ts > 44) { ts -= 2; K.setFont(ts, 'Rama'); }
        if (c.measureText(data.top).width > L.tw) K.recordOverflow('cover_top', data.top, 0, 0, L.tw * 2, L.tw);
        outlined(K, data.top, L.tx, L.topY, ts, '#FFFFFF', L.al);
      }
      block.lines.forEach((ln, i) => {
        outlined(K, ln, L.tx, L.bigY + block.size + i * step, block.size, i === 0 ? hot : '#FFFFFF', L.al);
      });

      if (data.badge) K.pill(data.badge, isVert ? W / 2 : 50, isVert ? 372 : H - 52, isVert ? 40 : 30, '#120806', '#FFD21F', isVert ? 'center' : 'left', 600);
    }
  });
})(window);
