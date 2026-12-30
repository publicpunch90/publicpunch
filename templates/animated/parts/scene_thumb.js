/* Thumbnail concepts (still image). One idea per picture, readable at the size of a stamp.
 * Works at 1280x720 (long videos) and 1080x1920 (Shorts covers).
 * data: { concept, big, palette, expression, ...concept fields }
 *   number   { big: "₹98,073\nకోట్లు" }                      the figure fills the picture, Avva reacts
 *   pair     { left: {label, value}, right: {label, value} }  two stacks drawn to true scale
 *   slice    { percent, big }                                 a ₹100 note with the real share pulled out
 *   missing  { have, need, big }                              filled and empty places, one per unit
 *   document { source, quote, big }                           the exact words of a real source
 *   object   { object, label, big }                           one everyday thing
 * Text boxes are reported in window.PP_THUMB_REPORT so the engine can check size and position.
 */
(function (root) {
  'use strict';

  const CH = root.PP_CHARS;
  const PR = root.PP_PROPS;
  const INK = '#120806';
  // How the main words are drawn: outlined (default) or "boxed" (yellow box per line, for news punch covers).
  const STYLE = { boxed: false };
  const PALETTES = {
    red: { a: '#B3122B', b: '#CF1C36', hot: '#FFD21F', pop: '#FFC22E' },
    teal: { a: '#064E57', b: '#0B6672', hot: '#FFD21F', pop: '#FFE08A' },
    amber: { a: '#F5A800', b: '#FFBE2E', hot: '#FFFFFF', pop: '#FFF1C4' },
    navy: { a: '#14213D', b: '#1D2F55', hot: '#FFD21F', pop: '#5B7BB8' },
    slate: { a: '#1B2430', b: '#243140', hot: '#FF7A6E', pop: '#74879A' }
  };

  function backdrop(K, p, cx, cy, r) {
    const { c, W, H, ci } = K;
    c.fillStyle = p.a;
    c.fillRect(0, 0, W, H);
    c.fillStyle = p.b;
    c.beginPath();
    c.moveTo(W * 0.42, 0);
    c.lineTo(W, 0);
    c.lineTo(W, H);
    c.lineTo(W * 0.2, H);
    c.closePath();
    c.fill();
    if (r) ci(cx, cy, r, p.pop);
  }

  /** Largest size at which these lines fit, wrapping only between words. */
  function fit(K, parts, box, start) {
    for (let size = start; size > 60; size -= 4) {
      const lines = parts.flatMap((s) => K.wrapLines(s, size, box.w, 'Rama', 6));
      K.setFont(size, 'Rama');
      if (lines.every((l) => K.c.measureText(l).width <= box.w) && lines.length * size * 1.18 <= box.h && lines.length <= Math.max(3, parts.length)) return { size, lines };
    }
    return { size: 60, lines: parts };
  }

  /** Main words. Keeps the writer's line breaks unless one line would be larger. */
  function hero(K, text, box, start, colours, report) {
    const { c } = K;
    const parts = String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const kept = fit(K, parts, box, start);
    const joined = fit(K, [parts.join(' ')], box, start);
    const { size, lines } = joined.size > kept.size * 1.1 ? joined : kept;
    if (size <= 60) K.recordOverflow('cover_text', text, 0, 0, box.w * 2, box.w);
    const top = box.y + (box.h - lines.length * size * 1.18) * (box.v ?? 0.5);
    lines.forEach((ln, i) => {
      const y = top + size * 0.95 + i * size * 1.18;
      K.setFont(size, 'Rama');
      c.textAlign = box.al || 'left';
      c.textBaseline = 'alphabetic';
      c.lineJoin = 'round';
      const w = c.measureText(ln).width;
      const x0 = box.al === 'center' ? box.x - w / 2 : box.x;
      if (STYLE.boxed) {
        // News-alert look: black words on a yellow box with a thick black edge, one box per line.
        const padX = size * 0.22;
        K.rr(x0 - padX, y - size * 0.92, w + padX * 2, size * 1.14, size * 0.08, i === 0 ? '#FFD21F' : '#FFFFFF', INK, Math.max(8, size * 0.07));
        c.fillStyle = INK;
        c.fillText(ln, box.x, y);
      } else {
        c.strokeStyle = INK;
        c.lineWidth = Math.max(14, size * 0.17);
        c.strokeText(ln, box.x, y + size * 0.04);
        c.fillStyle = i === 0 ? colours[0] : colours[1];
        c.fillText(ln, box.x, y);
      }
      report.texts.push({ text: ln, size, x0, x1: x0 + w, y0: y - size * 0.85, y1: y + size * 0.3 });
    });
  }

  const granny = (K, x, headY, s, data) => CH.granny(K, x, headY + 507 * s, s, 0.3, {
    expression: data.expression || 'shocked', wave: 0, sari: K.PALETTE.pink, bor: K.PALETTE.gold
  });

  /** A banknote seen from the front. Plain on purpose: it must not look like a copy of real currency. */
  function note(K, x, y, w, h, label) {
    K.rr(x, y, w, h, h * 0.08, '#CDE7C8', '#1F5A3A', h * 0.035);
    K.rr(x + h * 0.09, y + h * 0.09, w - h * 0.18, h * 0.82, h * 0.05, null, '#4B8B63', h * 0.014);
    K.ci(x + w * 0.5, y + h * 0.5, h * 0.27, '#A9D3A8', '#1F5A3A', h * 0.018);
    K.tx(label, x + w * 0.5, y + h * 0.58, h * 0.24, '#123B26', 'center');
  }

  /** Stack of notes, height true to value. */
  function stack(K, cx, base, w, h, colour) {
    const { c, rr } = K;
    rr(cx - w / 2 - 8, base - h + 8, w, h, Math.min(8, h / 2), 'rgba(0,0,0,.3)');
    rr(cx - w / 2, base - h, w, h, Math.min(8, h / 2), colour, INK, Math.min(6, Math.max(2, h / 6)));
    if (h > 40) {
      c.strokeStyle = 'rgba(0,0,0,.28)';
      c.lineWidth = 3;
      for (let y = base - h + 22; y < base - 10; y += 22) {
        c.beginPath();
        c.moveTo(cx - w / 2 + 8, y);
        c.lineTo(cx + w / 2 - 8, y);
        c.stroke();
      }
    }
  }

  /** Everyday things, drawn around 0,0 in a box about 400 wide and 440 high. */
  const OBJECTS = {
    passbook: (K, label) => {
      K.rr(-150, -200, 300, 400, 22, '#0F5C8C', INK, 10);
      K.rr(-150, -200, 46, 400, 18, '#0A3F61');
      K.rr(-78, -130, 200, 110, 12, '#F3E7C6', INK, 5);
      K.txFit(label || '₹', 22, -52, 70, INK, 176, 'center');
      for (let i = 0; i < 4; i++) K.rr(-78, 30 + i * 38, i % 2 ? 150 : 200, 14, 7, 'rgba(255,255,255,.55)');
    },
    helmet: (K) => {
      K.pa('M-190 60 C-200 -150 -90 -210 10 -210 C130 -210 200 -120 200 30 L200 90 C200 120 180 130 150 130 L60 130 L30 60 Z', '#D7263D', INK, 12);
      K.pa('M30 60 L200 30 L200 -20 C190 -60 170 -90 140 -105 L20 -70 C5 -30 10 20 30 60 Z', '#9ED8F0', INK, 10);
      K.pa('M-160 -60 C-140 -130 -80 -170 -20 -178', null, 'rgba(255,255,255,.65)', 20);
    },
    bottle: (K) => {
      K.pa('M-45 -210 L45 -210 L45 -110 C45 -70 95 -60 95 0 L95 190 C95 205 85 210 75 210 L-75 210 C-85 210 -95 205 -95 190 L-95 0 C-95 -60 -45 -70 -45 -110 Z', '#5B7F3A', INK, 12);
      K.rr(-52, -232, 104, 46, 10, '#C99A2E', INK, 8);
      K.rr(-78, 20, 156, 120, 10, '#F3E7C6', INK, 6);
      K.tx('₹', 0, 110, 96, INK, 'center');
    },
    road: (K) => {
      K.pa('M-60 -210 L60 -210 L210 210 L-210 210 Z', '#3A3F47', INK, 12);
      for (const [y, h, w] of [[-190, 40, 9], [-110, 60, 14], [-5, 80, 20], [120, 80, 28]]) K.rr(-w / 2, y, w, h, 4, '#FFD21F');
    },
    pot: (K) => {
      K.pa('M-90 -170 L90 -170 L70 -120 C190 -70 200 130 80 210 L-80 210 C-200 130 -190 -70 -70 -120 Z', '#B9602E', INK, 12);
      K.rr(-110, -205, 220, 44, 20, '#D27A43', INK, 10);
      K.pa('M-120 20 C-60 50 60 50 120 20', null, '#F3C9A2', 12);
    },
    plate: (K) => {
      K.el(0, 40, 215, 120, INK);
      K.el(0, 28, 206, 112, '#DDE3E8');
      K.el(0, 28, 150, 78, '#C3CCD3');
      K.pa('M-95 20 C-80 -70 80 -70 95 20 C60 45 -60 45 -95 20 Z', '#FFFDF5', '#B9B29A', 5);
      K.ci(88, 52, 26, '#D98E1F');
    },
    school: (K) => {
      K.rr(-190, -60, 380, 260, 8, '#F3E7C6', INK, 12);
      K.pa('M-225 -50 L0 -205 L225 -50 Z', '#C2452D', INK, 12);
      K.rr(-45, 60, 90, 140, 6, '#6B3F22', INK, 8);
      for (const x of [-150, 80]) K.rr(x, 0, 70, 70, 6, '#7FC4DE', INK, 8);
      K.ci(0, -110, 26, '#FFD21F', INK, 6);
    },
    chilli: (K) => {
      K.pa('M-60 -120 C-190 -20 -160 170 90 215 C120 220 125 205 105 192 C10 130 30 0 70 -100 Z', '#D7263D', INK, 12);
      K.pa('M-95 -10 C-115 60 -70 120 -10 155', null, 'rgba(255,255,255,.6)', 16);
      K.pa('M-75 -105 C-50 -165 50 -165 85 -90 C50 -70 -30 -80 -75 -105 Z', '#3E8E41', INK, 10);
      K.pa('M10 -145 C10 -185 40 -210 80 -215', null, INK, 34);
      K.pa('M10 -145 C10 -185 40 -210 80 -215', null, '#3E8E41', 16);
    },
    drowned_pillar: (K) => {
      K.rr(-70, -200, 140, 330, 8, '#EADFC4', INK, 12);
      K.rr(-105, -220, 210, 46, 8, '#D8C9A3', INK, 10);
      for (const x of [-34, 0, 34]) K.rr(x - 5, -160, 10, 260, 5, '#B9A87C');
      K.pa('M-215 20 C-160 -15 -110 55 -55 20 C0 -15 50 55 105 20 C150 -10 185 15 215 20 L215 210 L-215 210 Z', 'rgba(23,122,166,.88)', INK, 10);
      K.pa('M-170 95 C-120 65 -80 125 -30 95 C20 65 70 125 170 95', null, 'rgba(255,255,255,.7)', 12);
    },
    land_plot: (K) => {
      K.pa('M-215 60 L0 -70 L215 60 L0 200 Z', '#9A6236', INK, 12);
      for (const o of [-60, 0, 60]) K.pa(`M${-130 + o} ${72 + o * 0.6} L${30 + o} ${-24 + o * 0.6}`, null, '#6E4222', 10);
      K.rr(-14, -190, 28, 230, 6, '#F3E7C6', INK, 8);
      K.rr(-120, -215, 240, 110, 12, '#FFFFFF', INK, 10);
      K.tx('?', 0, -128, 96, '#B3122B', 'center');
    },
    job_form: (K) => {
      K.rr(-160, -205, 320, 410, 12, '#FBF6E6', INK, 12);
      K.rr(80, -175, 60, 74, 6, '#C3CCD3', INK, 6);
      for (let i = 0; i < 4; i++) K.rr(-130, -150 + i * 58, i < 2 ? 180 : 260, 16, 8, '#CFC3A2');
      K.ci(50, 120, 66, null, '#C2452D', 12);
      K.pa('M10 158 L90 82', null, '#C2452D', 14);
    },
    clapper: (K) => {
      K.rr(-200, -70, 400, 270, 14, '#1B2430', INK, 12);
      for (const y of [10, 80]) K.rr(-170, y, 340, 10, 5, '#74879A');
      K.at(-200, -70, () => {
        K.rr(0, -74, 400, 66, 8, '#FFFFFF', INK, 10);
        for (let x = 24; x < 380; x += 96) K.pa(`M${x} -12 L${x + 40} -70 L${x + 78} -70 L${x + 38} -12 Z`, INK);
      }, -0.2);
      K.tx('?', 0, 172, 90, '#FFD21F', 'center');
    },
    phone: (K, label) => PR.smartphone(K, 0, 0, 250, 430, { t: 0, title: label, sub: '' }),
    coins: (K) => { for (const [x, y, r] of [[-110, 130, 80], [70, 150, 80], [-20, 20, 92], [120, 10, 70], [-130, -60, 68], [40, -120, 96]]) PR.coin(K, x, y, r); }
  };

  const CONCEPTS = {
    number(K, d, p, rep) {
      const { W, H, isVert } = K;
      if (isVert) {
        backdrop(K, p, W * 0.5, H * 0.72, 470);
        granny(K, W * 0.5, 1240, 1.9, d);
        hero(K, d.big, { x: W / 2, y: 400, w: 960, h: 560, al: 'center' }, 300, [p.hot, '#FFFFFF'], rep);
      } else {
        backdrop(K, p, 1060, 400, 320);
        granny(K, 1070, 300, 1.75, d);
        hero(K, d.big, { x: 52, y: 40, w: 800, h: 640 }, 290, [p.hot, '#FFFFFF'], rep);
      }
      rep.elements = 2;
    },
    pair(K, d, p, rep) {
      const { W, H, isVert, rr } = K;
      const a = Math.max(0, Number(d.left?.value) || 0);
      const b = Math.max(0, Number(d.right?.value) || 0);
      const top = Math.max(a, b) || 1;
      const maxH = isVert ? 620 : 520;
      const base = isVert ? 1420 : 560;
      const sw = isVert ? 300 : 250;
      const xs = isVert ? [300, 780] : [262, 830];
      // Sideways, the words go over the shorter stack so that nothing overlaps.
      const wordsX = a > b ? 400 : 52;
      backdrop(K, p);
      rr(0, base, W, H - base, 0, 'rgba(0,0,0,.35)');
      [a, b].forEach((v, i) => {
        const h = Math.max(6, (v / top) * maxH);
        stack(K, xs[i], base, sw, h, i ? '#7BC47F' : '#FFD21F');
        const side = i ? d.right : d.left;
        const fs = isVert ? 100 : 104;
        hero(K, side?.label, { x: xs[i], y: base + 16, w: isVert ? 460 : 430, h: 142, al: 'center' }, fs, ['#FFFFFF', '#FFFFFF'], rep);
      });
      hero(K, d.big, isVert ? { x: W / 2, y: 400, w: 940, h: 330, al: 'center' } : { x: wordsX, y: 36, w: a > b ? 820 : 620, h: 270, v: 0 }, 210, [p.hot, '#FFFFFF'], rep);
      rep.scale = { ratio: Math.min(a, b) ? top / Math.min(a, b) : 0, drawn: maxH / Math.max(6, (Math.min(a, b) / top) * maxH) };
      rep.elements = 2;
    },
    slice(K, d, p, rep) {
      const { c, W, H, isVert } = K;
      const pct = Math.min(95, Math.max(1, Number(d.percent) || 0));
      const w = isVert ? 900 : 1010;
      const h = isVert ? 400 : 300;
      const x = isVert ? 90 : 80;
      const y = isVert ? 940 : 372;
      const cut = (w * pct) / 100;
      backdrop(K, p);
      c.save();
      c.beginPath();
      c.rect(x + cut, y - 60, w, h + 120);
      c.clip();
      c.globalAlpha = 0.95;
      note(K, x, y, w, h, '₹100');
      c.restore();
      c.save();
      c.translate(-10, isVert ? 90 : 36);
      c.rotate(-0.05);
      c.beginPath();
      c.rect(x - 30, y - 60, cut + 30, h + 120);
      c.clip();
      note(K, x, y, w, h, '₹100');
      c.fillStyle = 'rgba(255,60,40,.38)';
      c.fillRect(x, y, cut, h);
      c.restore();
      hero(K, d.big, isVert ? { x: W / 2, y: 420, w: 940, h: 430, al: 'center' } : { x: 52, y: 22, w: 1170, h: 330 }, 240, [p.hot, '#FFFFFF'], rep);
      rep.elements = 1;
    },
    missing(K, d, p, rep) {
      const { c, W, isVert } = K;
      const need = Math.min(40, Math.max(1, Math.round(Number(d.need) || 1)));
      const have = Math.min(need, Math.max(0, Math.round(Number(d.have) || 0)));
      const area = isVert ? { x: 90, y: 1000, w: 900, h: 560 } : { x: 60, y: 385, w: 1010, h: 300 };
      let cols = 1;
      let cell = 0;
      for (let n = 1; n <= need; n++) {
        const s = Math.min(area.w / n, area.h / Math.ceil(need / n) / 1.35);
        if (s > cell) { cell = s; cols = n; }
      }
      backdrop(K, p);
      const rows = Math.ceil(need / cols);
      const x0 = area.x + (area.w - cols * cell) / 2;
      const y0 = area.y + (area.h - rows * cell * 1.35) / 2;
      for (let i = 0; i < need; i++) {
        const cx = x0 + (i % cols) * cell + cell / 2;
        const cy = y0 + Math.floor(i / cols) * cell * 1.35;
        const r = cell * 0.17;
        const on = i < have;
        c.setLineDash(on ? [] : [cell * 0.09, cell * 0.07]);
        c.lineWidth = Math.max(5, cell * 0.05);
        c.strokeStyle = on ? INK : '#FFFFFF';
        c.fillStyle = p.hot;
        c.beginPath();
        c.arc(cx, cy + r * 1.35, r, 0, Math.PI * 2);
        if (on) c.fill();
        c.stroke();
        c.beginPath();
        c.roundRect(cx - cell * 0.27, cy + r * 2.6, cell * 0.54, cell * 0.72, [cell * 0.22, cell * 0.22, cell * 0.06, cell * 0.06]);
        if (on) c.fill();
        c.stroke();
      }
      c.setLineDash([]);
      hero(K, d.big, isVert ? { x: W / 2, y: 420, w: 940, h: 500, al: 'center' } : { x: 52, y: 22, w: 1170, h: 340 }, 250, [p.hot, '#FFFFFF'], rep);
      rep.elements = 1;
    },
    document(K, d, p, rep) {
      const { W, isVert, at, rr } = K;
      backdrop(K, p);
      const w = isVert ? 860 : 660;
      const h = isVert ? 640 : 560;
      at(isVert ? W / 2 : 900, isVert ? 1270 : 380, () => {
        rr(-w / 2 + 16, -h / 2 + 16, w, h, 10, 'rgba(0,0,0,.35)');
        rr(-w / 2, -h / 2, w, h, 10, '#FBF6E6', INK, 6);
        K.txFit(d.source, -w / 2 + 40, -h / 2 + 74, 44, '#6B3F22', w - 80, 'left', 'Noto', 24);
        for (const y of [-h / 2 + 118, h / 2 - 90, h / 2 - 52]) rr(-w / 2 + 40, y, w - 80, 14, 7, '#D9CFB4');
        rr(-w / 2 + 24, -h / 2 + 156, w - 48, h - 280, 8, '#FFE45C');
        PR.drawCentredText(K, d.quote, 0, -h / 2 + 156 + (h - 280) / 2, 70, INK, w - 90, h - 300, 4);
      }, isVert ? -0.03 : 0.045);
      hero(K, d.big, isVert ? { x: W / 2, y: 420, w: 940, h: 440, al: 'center' } : { x: 52, y: 60, w: 500, h: 600 }, 210, [p.hot, '#FFFFFF'], rep);
      rep.elements = 1;
    },
    object(K, d, p, rep) {
      const { W, H, isVert, at } = K;
      const draw = OBJECTS[d.object];
      if (!draw) throw new Error(`Unknown thumbnail object "${d.object}". Use one of: ${Object.keys(OBJECTS).join(', ')}.`);
      if (isVert) {
        backdrop(K, p, W / 2, 1290, 430);
        at(W / 2, 1290, () => draw(K, d.label), 0.06, 1.65);
        hero(K, d.big, { x: W / 2, y: 410, w: 940, h: 440, al: 'center' }, 230, [p.hot, '#FFFFFF'], rep);
      } else {
        backdrop(K, p, 960, H / 2 + 10, 300);
        at(960, H / 2 + 10, () => draw(K, d.label), 0.08, 1.32);
        hero(K, d.big, { x: 52, y: 40, w: 610, h: 640 }, 230, [p.hot, '#FFFFFF'], rep);
      }
      rep.elements = 1;
    }
  };

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, {
    thumb_concept: (K, t, dur, data = {}) => {
      const draw = CONCEPTS[data.concept];
      if (!draw) throw new Error(`Unknown thumbnail concept "${data.concept}".`);
      const report = { texts: [], elements: 0, W: K.W, H: K.H };
      STYLE.boxed = data.style === 'boxed';
      draw(K, data, PALETTES[data.palette] || PALETTES.red, report);
      root.PP_THUMB_REPORT = report;
    }
  });
})(window);
