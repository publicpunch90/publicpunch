/* "subject_view": the thing being talked about fills the screen from the first frame.
 *
 * Why this exists: in 256 Shorts from 32 small Telugu explainer channels, openings that showed a
 * drawn character did worse than openings that showed the place, object or map
 * (docs/research/2026-12-telugu-shorts-study.md).
 *
 * data.shots  2-4 pictures shown one after another while the line is spoken:
 *   { kind: 'photo', asset, credit, focus_x, focus_y, zoom }        licensed photo, slow push-in
 *   { kind: 'map', to: [lon, lat, span], from, highlight: ['AP'], pin: [lon, lat], label, state_labels }
 *   { kind: 'sign', text, mark }                                    road name board; `mark` is the part to highlight
 *   { kind: 'flags', from: 'FR', to: 'IN' }                         one flag comes down, the other goes up
 *   { kind: 'crowd', count, flag }                                  people walking together
 *   Any shot may also carry { big, sub }: a short headline over the picture.
 * data.spoken  the spoken line, shown as short captions in time with the voice
 * data.inset   true to show Avva small in the corner (she reacts, the subject stays on screen)
 */
(function (root) {
  'use strict';

  const CH = root.PP_CHARS;
  const { sTime, sEnd } = root.PP_SCENE_TIME;
  const MAP = root.PP_TELUGU_MAP || { states: {}, rivers: {} };
  const S = {};
  const images = new Map();

  const STATE_TE = { AP: 'ఆంధ్రప్రదేశ్', TG: 'తెలంగాణ', KA: 'కర్ణాటక', TN: 'తమిళనాడు', OD: 'ఒడిశా', CG: 'ఛత్తీస్‌గఢ్', MH: 'మహారాష్ట్ర' };
  const STATE_AT = { AP: [79.35, 15.35], TG: [79.05, 17.95], KA: [76.2, 14.6], TN: [78.6, 11.95], OD: [84.2, 20.2], CG: [81.7, 19.9], MH: [76.6, 19.4] };

  function hasText(v) {
    return typeof v === 'string' && v.trim().length > 0;
  }

  /** Decode every photo before drawing starts, because draw() must stay synchronous. */
  root.PP_PRELOAD_SHOTS = async function (...datas) {
    const uris = datas.flatMap((d) => (Array.isArray(d?.shots) ? d.shots : [])).map((s) => s?.src).filter(Boolean);
    await Promise.all([...new Set(uris)].filter((u) => !images.has(u)).map(async (u) => {
      const img = new Image();
      img.src = u;
      await img.decode();
      images.set(u, img);
    }));
  };

  /** Which shot is on screen, and how far through it we are. Shots change on sentence starts when counts match. */
  function shotAt(shots, t, dur, cues) {
    const n = shots.length;
    const sents = Array.isArray(cues?.sentences) ? cues.sentences : [];
    const starts = shots.map((s, i) => {
      if (typeof s.at === 'number') return s.at * dur;
      return sents.length === n ? sTime(cues, i, dur, i / n) : (i / n) * dur;
    });
    starts[0] = 0;
    let i = 0;
    while (i + 1 < n && t >= starts[i + 1]) i++;
    const end = i + 1 < n ? starts[i + 1] : dur;
    return { i, local: t - starts[i], len: Math.max(0.3, end - starts[i]) };
  }

  function drawPhoto(K, shot, q) {
    const { c, W, H } = K;
    const img = images.get(shot.src);
    if (!img) throw new Error(`subject_view photo was not loaded: ${shot.asset || 'no asset'}`);
    const z = 1 + (shot.zoom ?? 0.1) * q;
    const k = Math.max(W / img.width, H / img.height) * z;
    const w = img.width * k;
    const h = img.height * k;
    c.drawImage(img, -(w - W) * (shot.focus_x ?? 0.5), -(h - H) * (shot.focus_y ?? 0.5), w, h);
  }

  function drawMap(K, shot, t, q) {
    const { c, W, H, PALETTE, setFont } = K;
    const to = shot.to || [80, 16, 9];
    const from = shot.from || [to[0], to[1], to[2] * 1.5];
    const e = K.io(K.cl(q * 1.7));
    const span = Math.exp(Math.log(from[2]) + (Math.log(to[2]) - Math.log(from[2])) * e);
    const lon = from[0] + (to[0] - from[0]) * e;
    const lat = from[1] + (to[1] - from[1]) * e;
    const k = W / span;
    const kx = Math.cos((lat * Math.PI) / 180);
    const cy = H * 0.5;
    const P = ([x, y]) => [W / 2 + (x - lon) * k, cy - ((y - lat) * k) / kx];
    const trace = (pts, close) => {
      c.beginPath();
      pts.forEach((p, i) => {
        const [x, y] = P(p);
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      if (close) c.closePath();
    };

    c.fillStyle = '#0E7C9B';
    c.fillRect(0, 0, W, H);
    const lit = new Set(shot.highlight || []);
    const order = Object.keys(MAP.states).sort((a, b) => lit.has(a) - lit.has(b));
    for (const id of order) {
      for (const ring of MAP.states[id]) {
        trace(ring, true);
        c.fillStyle = lit.has(id) ? (id === 'PY' ? PALETTE.crimson : PALETTE.gold) : '#E9DDC3';
        c.fill();
        c.strokeStyle = lit.has(id) ? '#5B2C06' : '#A8926B';
        c.lineWidth = lit.has(id) ? 5 : 3;
        c.lineJoin = 'round';
        c.stroke();
      }
    }
    c.strokeStyle = '#1E93B4';
    c.lineWidth = Math.min(16, 5 + 10 / span);
    c.lineCap = 'round';
    for (const lines of Object.values(MAP.rivers)) for (const l of lines) { trace(l, false); c.stroke(); }

    for (const id of shot.state_labels || []) {
      if (!STATE_AT[id]) continue;
      const [x, y] = P(STATE_AT[id]);
      setFont(46, 'Noto');
      c.textAlign = 'center';
      c.lineWidth = 10;
      c.strokeStyle = 'rgba(255,253,246,.9)';
      c.strokeText(STATE_TE[id], x, y);
      c.fillStyle = PALETTE.brown;
      c.fillText(STATE_TE[id], x, y);
    }
    if (shot.pin) {
      const [x, y] = P(shot.pin);
      const pulse = (t * 0.9) % 1;
      K.ci(x, y, 24 + pulse * 90, null, `rgba(201,32,59,${0.7 * (1 - pulse)})`, 8);
      K.at(x, y, () => {
        K.pa('M0 0 C-26 -36 -38 -62 -38 -82 A38 38 0 1 1 38 -82 C38 -62 26 -36 0 0 Z', PALETTE.crimson, PALETTE.white, 6);
        K.ci(0, -82, 14, PALETTE.gold);
      }, 0, 1.25);
      if (hasText(shot.label)) K.pill(shot.label, Math.max(K.safe.left + 160, Math.min(K.safe.right - 160, x)), y - 200, 54, '#FFFDF6', PALETTE.brown, 'center', K.safe.width);
    }
  }

  function drawLandscape(K) {
    const { c, W, H } = K;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#5FB4DE');
    g.addColorStop(0.62, '#DDF1F4');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    K.pa(`M0 ${H * 0.6} Q${W * 0.22} ${H * 0.5} ${W * 0.5} ${H * 0.585} T${W} ${H * 0.55} V${H} H0 Z`, '#7FAE74');
    K.pa(`M0 ${H * 0.66} Q${W * 0.4} ${H * 0.6} ${W} ${H * 0.655} V${H} H0 Z`, '#5C9152');
    K.pa(`M${W * 0.36} ${H * 0.64} L${W * 0.62} ${H * 0.64} L${W * 1.05} ${H} L${-W * 0.05} ${H} Z`, '#4B4F57');
    for (let i = 0; i < 5; i++) {
      const y = H * (0.66 + i * i * 0.017 + i * 0.018);
      K.rr(W * 0.49 - (4 + i * 2), y, 8 + i * 4, 22 + i * 12, 3, '#F4E9C8');
    }
  }

  function drawSign(K, shot, q) {
    const { c, W, H, txFit, PALETTE, setFont } = K;
    drawLandscape(K);
    const grow = 0.95 + 0.07 * K.out(K.cl(q * 1.4));
    K.at(W * 0.46, H * 0.4, () => {
      K.rr(-300, 90, 26, H * 0.32, 6, '#8C9299');
      K.rr(274, 90, 26, H * 0.32, 6, '#8C9299');
      K.rr(-400, -150, 800, 270, 26, '#0B6B3A', '#FFFFFF', 12);
      const text = String(shot.text || '');
      const mark = String(shot.mark || '');
      if (mark && text.startsWith(mark) && text !== mark) {
        // Same word, two colours: the part being asked about is yellow.
        let z = 128;
        setFont(z, 'Noto');
        while (z > 56 && c.measureText(text).width > 700) { z -= 4; setFont(z, 'Noto'); }
        const total = c.measureText(text).width;
        const first = c.measureText(mark).width;
        c.textAlign = 'left';
        c.fillStyle = PALETTE.gold;
        c.fillText(mark, -total / 2, z * 0.24);
        c.fillStyle = 'rgba(255,255,255,.92)';
        c.fillText(text.slice(mark.length), -total / 2 + first, z * 0.24);
      } else {
        txFit(text, 0, 30, 128, '#FFFFFF', 700, 'center', 'Noto', 56, true);
      }
      if (shot.crossed) {
        c.strokeStyle = PALETTE.crimson;
        c.lineWidth = 22;
        c.lineCap = 'round';
        const w = 800 * K.out(K.cl((q - 0.25) * 2.4));
        if (w > 4) { c.beginPath(); c.moveTo(-400, 118); c.lineTo(-400 + w, 118 - (268 * w) / 800); c.stroke(); }
      }
    }, 0, grow);
  }

  function drawFlag(K, id, x, y, w, t) {
    const h = w * 0.66;
    const wave = Math.sin(t * 3) * 5;
    if (id === 'FR') {
      ['#1F3E94', '#FFFFFF', '#D3273E'].forEach((col, i) => K.rr(x + (i * w) / 3, y + (wave * i) / 2, w / 3 + 1, h, 0, col));
    } else {
      ['#FF9933', '#FFFFFF', '#138808'].forEach((col, i) => K.rr(x, y + (i * h) / 3, w, h / 3 + 1, 0, col));
      const r = h * 0.14;
      K.ci(x + w / 2, y + h / 2, r, null, '#000080', 3);
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        K.pa(`M${x + w / 2} ${y + h / 2} l${Math.cos(a) * r} ${Math.sin(a) * r}`, null, '#000080', 1.4);
      }
    }
  }

  function drawFlags(K, shot, t, q) {
    const { W, H } = K;
    drawLandscape(K);
    const bx = W * 0.44;
    const by = H * 0.63;
    // A plain white administration building with arches and a flagpole.
    K.rr(bx - 360, by - 270, 720, 330, 8, '#F7EFDD', '#B79F74', 6);
    K.rr(bx - 390, by - 306, 780, 44, 8, '#E4D5B2', '#B79F74', 5);
    for (let i = 0; i < 5; i++) K.rr(bx - 312 + i * 134, by - 200, 86, 260, 43, i === 2 ? '#6B3F1D' : '#8FB3BF', '#B79F74', 5);
    const px = bx;
    const top = H * 0.2;
    K.rr(px - 7, top, 14, by - 306 - top, 5, '#6D7278');
    K.ci(px, top, 14, '#D9A521');
    const down = K.io(K.cl(q / 0.42));
    const up = K.io(K.cl((q - 0.45) / 0.4));
    const low = by - 520;
    if (shot.from && down < 1) drawFlag(K, shot.from, px + 7, top + 12 + (low - top) * down, 300, t);
    if (shot.to && up > 0) drawFlag(K, shot.to, px + 7, low - (low - top - 12) * up, 300, t);
  }

  function drawCrowd(K, shot, t) {
    const { W, H } = K;
    drawLandscape(K);
    const roles = ['farmer', 'student', 'shopkeeper', 'homemaker'];
    const n = Math.min(14, Math.max(5, shot.count || 11));
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 4);
      const s = 0.62 + row * 0.16;
      const x = (((i % 4) + (row % 2) * 0.5) * W * 0.29 + W * 0.04 + t * (18 + row * 9)) % (W * 1.15);
      const y = H * (0.665 + row * 0.055) + Math.abs(Math.sin(t * 6 + i)) * -9;
      if (shot.flag && i % 3 === 0) {
        K.rr(x + 78 * s, y - 610 * s, 9, 420 * s, 3, '#7A5230');
        drawFlag(K, shot.flag, x + 84 * s, y - 610 * s, 170 * s, t + i);
      }
      CH.roleCharacter(K, roles[i % roles.length], x, y, s, t + i * 0.7, { mood: 1 });
    }
  }

  /** Split the spoken line into captions of up to 3 words, timed inside each measured sentence. */
  function captionAt(spoken, t, dur, cues) {
    const measured = Array.isArray(cues?.sentences) ? cues.sentences.filter((s) => hasText(s?.text)) : [];
    const parts = measured.length
      ? measured.map((s, i) => ({ text: s.text, a: sTime({ sentences: measured }, i, dur, 0), b: sEnd({ sentences: measured }, i, dur, 1) }))
      : [{ text: spoken, a: 0, b: dur }];
    for (const [i, part] of parts.entries()) {
      const until = i + 1 < parts.length ? parts[i + 1].a : dur;
      if (t >= until) continue;
      const words = part.text.trim().split(/\s+/);
      const chunks = [];
      for (const w of words) {
        const last = chunks[chunks.length - 1];
        if (last && last.length < 3 && [...last.join(' ')].length + [...w].length < 22 && !/[.!?]$/.test(last[last.length - 1])) last.push(w);
        else chunks.push([w]);
      }
      const total = chunks.reduce((n, ch) => n + ch.join(' ').length, 0);
      let at = part.a;
      for (const [k, ch] of chunks.entries()) {
        at += ((part.b - part.a) * ch.join(' ').length) / total;
        if (t < at || k === chunks.length - 1) return ch.join(' ');
      }
    }
    return '';
  }

  S.subject_view = (K, t, dur, data = {}, cues = {}) => {
    const { c, W, H, PALETTE, safe, isVert, txFit, popWrap } = K;
    const shots = (Array.isArray(data.shots) ? data.shots : []).slice(0, 4);
    const { i, local, len } = shotAt(shots, t, dur, cues);
    const shot = shots[i];
    const q = K.cl(local / len);

    if (shot.kind === 'photo') drawPhoto(K, shot, q);
    else if (shot.kind === 'map') drawMap(K, shot, t, q);
    else if (shot.kind === 'sign') drawSign(K, shot, q);
    else if (shot.kind === 'flags') drawFlags(K, shot, t, q);
    else drawCrowd(K, shot, t);

    // Shade only where text sits, so the picture stays bright.
    const shade = c.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(8,10,20,.55)');
    shade.addColorStop(0.3, 'rgba(8,10,20,0)');
    shade.addColorStop(0.55, 'rgba(8,10,20,0)');
    shade.addColorStop(1, 'rgba(8,10,20,.6)');
    c.fillStyle = shade;
    c.fillRect(0, 0, W, H);

    if (hasText(data.badge_tag)) K.pill(data.badge_tag, safe.left, isVert ? 82 : 54, isVert ? 34 : 26, PALETTE.gold, PALETTE.brown, 'left', safe.width);

    if (hasText(shot.big)) {
      const z = isVert ? 118 : 104;
      const y = isVert ? 300 : 210;
      const pop = 0.9 + 0.1 * K.back(K.cl(local / 0.28));
      K.at(isVert ? safe.cx : W / 2, y, () => {
        c.shadowColor = 'rgba(0,0,0,.75)';
        c.shadowBlur = 22;
        txFit(shot.big, 0, 0, z, PALETTE.gold, safe.width, 'center', 'Rama', 60, true);
        if (hasText(shot.sub)) txFit(shot.sub, 0, 92, 56, '#FFFFFF', safe.width, 'center', 'Noto', 52, true);
        c.shadowBlur = 0;
      }, 0, pop);
    }

    if (hasText(shot.credit)) txFit(shot.credit, safe.left, isVert ? safe.bottom - 8 : H - 24, 24, 'rgba(255,255,255,.85)', safe.width, 'left', 'Noto', 18);

    if (data.inset) {
      // Avva reacts from the corner; the subject stays the main picture.
      const r = isVert ? 158 : 150;
      const x = safe.left + r;
      const y = isVert ? 1070 : H - 210;
      c.save();
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = '#FFE9B8';
      c.fill();
      c.clip();
      CH.granny(K, x, y + 448, 1.06, t, { expression: data.expression || 'doubtful', talk: data.talk === false ? 0 : 1, sari: PALETTE.pink, bor: PALETTE.gold });
      c.restore();
      K.ci(x, y, r, null, PALETTE.gold, 10);
    }

    const cap = captionAt(data.spoken || '', t, dur, cues);
    if (cap) {
      const y = isVert ? 1330 : H - 120;
      K.setFont(66, 'Noto');
      const w = Math.min(safe.width, c.measureText(cap).width + 76);
      K.rr((isVert ? safe.cx : W / 2) - w / 2, y - 78, w, 116, 26, 'rgba(10,12,22,.82)');
      txFit(cap, isVert ? safe.cx : W / 2, y + 2, 66, '#FFFFFF', w - 56, 'center', 'Noto', 52, true);
    }
  };

  root.PP_SCENES = Object.assign(root.PP_SCENES || {}, S);
})(window);
