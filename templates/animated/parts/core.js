/* Pure time-based drawing primitives, easing, seeded RNG, palette, typography & safe-zone helpers.
 * No CSS animations, no unseeded Math.random(), every function is deterministic for a given t.
 */
(function (root) {
  'use strict';

  const PI = Math.PI;
  const TAU = PI * 2;

  const PALETTE = Object.freeze({
    indigoDark: '#170A4A',
    indigo: '#24126A',
    indigoRay: 'rgba(120,84,255,.16)',
    tealDeep: '#06343A',
    tealDark: '#0B5C63',
    teal: '#0B8F9C',
    tealMint: '#7FE0D0',
    hillTeal: '#0F7A72',
    treeDark: '#0B5C4C',
    treeMid: '#0E6E5A',
    crimson: '#C9203B',
    crimsonDark: '#7E0F22',
    amber: '#FFB81C',
    amberDark: '#F09A00',
    gold: '#FFC22E',
    goldShadow: '#B86E00',
    goldRing: '#E09200',
    goldInk: '#8A4B00',
    sun: '#FFE27A',
    cream: '#FFF3D0',
    paper: '#FFFDF5',
    pink: '#E8336D',
    orange: '#FF7A1A',
    road: '#2F3440',
    roadDark: '#1E222B',
    wheel: '#15181F',
    hub: '#C9CED8',
    brown: '#3A1200',
    trunk: '#5B3A22',
    cane: '#6B3E1F',
    skin: '#A9683F',
    skinShade: '#935632',
    hairGrey: '#D9DCE3',
    browGrey: '#B9BDC7',
    ink: '#1C120C',
    glasses: '#2B1B12',
    mouth: '#5E1B12',
    bindi: '#D3122A',
    green: '#16A34A',
    greenDark: '#0E6B31',
    navy: '#102046',
    navyLight: '#1E356B',
    white: '#FFFFFF',
    windshield: '#CFF5FF'
  });

  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const p = (t, a, b) => (b <= a ? (t >= a ? 1 : 0) : cl((t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;

  const out = (x) => 1 - (1 - cl(x)) ** 3;
  const io = (x) => {
    const v = cl(x);
    return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2;
  };
  const back = (x) => {
    const v = cl(x);
    return v <= 0 ? 0 : 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2;
  };
  const bounce = (x) => {
    let v = cl(x);
    const n = 7.5625;
    const d = 2.75;
    if (v < 1 / d) return n * v * v;
    if (v < 2 / d) return n * (v -= 1.5 / d) * v + 0.75;
    if (v < 2.5 / d) return n * (v -= 2.25 / d) * v + 0.9375;
    return n * (v -= 2.625 / d) * v + 0.984375;
  };

  /** Deterministic seeded pseudo-random value in [0, 1). */
  const R = (i, seed = 11.7) => {
    const s = Math.sin(i * 127.1 + seed) * 43758.5453;
    return s - Math.floor(s);
  };

  /** Safe Indian-locale number formatter. */
  const fmt = (n, decimals = 0) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return '0';
    return num.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  };

  /** Compute platform-safe text area bounds.
   * For Shorts/Reels (1080x1920), keep key text clear of bottom UI (400px) and right action bar (170px).
   */
  function getSafeBounds(W, H) {
    const isVert = H > W;
    if (isVert) {
      return {
        isVert: true,
        left: 72,
        right: W - 172,
        top: 110,
        bottom: H - 400,
        width: W - 72 - 172,
        height: H - 110 - 400,
        cx: 72 + (W - 72 - 172) / 2,
        cy: 110 + (H - 110 - 400) / 2
      };
    }
    return {
      isVert: false,
      left: 88,
      right: W - 88,
      top: 72,
      bottom: H - 72,
      width: W - 176,
      height: H - 144,
      cx: W / 2,
      cy: H / 2
    };
  }

  /** Helper returning a context-bound drawing API + overflow tracking. */
  function createDrawKit(c, W, H, overflowLog) {
    const safe = getSafeBounds(W, H);

    const at = (x, y, f, r = 0, s = 1, sy = s) => {
      c.save();
      c.translate(x, y);
      if (r) c.rotate(r);
      if (s !== 1 || sy !== 1) c.scale(s, sy);
      f();
      c.restore();
    };

    const rr = (x, y, w, h, r, f, stroke, sw = 0) => {
      const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
      c.beginPath();
      c.roundRect(x, y, w, h, Math.max(0, rad));
      if (f) {
        c.fillStyle = f;
        c.fill();
      }
      if (stroke && sw > 0) {
        c.strokeStyle = stroke;
        c.lineWidth = sw;
        c.stroke();
      }
    };

    const ci = (x, y, r, f, stroke, sw = 0) => {
      c.beginPath();
      c.arc(x, y, Math.max(0, r), 0, TAU);
      if (f) {
        c.fillStyle = f;
        c.fill();
      }
      if (stroke && sw > 0) {
        c.strokeStyle = stroke;
        c.lineWidth = sw;
        c.stroke();
      }
    };

    const el = (x, y, a, b, f) => {
      c.beginPath();
      c.ellipse(x, y, Math.max(0, a), Math.max(0, b), 0, 0, TAU);
      c.fillStyle = f;
      c.fill();
    };

    const pa = (d, f, s, w = 4) => {
      const q = new Path2D(d);
      if (f) {
        c.fillStyle = f;
        c.fill(q);
      }
      if (s) {
        c.strokeStyle = s;
        c.lineWidth = w;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.stroke(q);
      }
    };

    const fontStr = (z, fam = 'Rama') => {
      const sz = Math.max(12, z);
      return `800 ${sz}px ${fam === 'Noto' ? 'Noto, Rama' : 'Rama, Noto'}`;
    };

    const setFont = (z, fam = 'Rama') => {
      c.font = fontStr(z, fam);
    };

    const recordOverflow = (kind, text, x, y, width, maxW, bounds = safe) => {
      if (!overflowLog) return;
      if (maxW && width > maxW + 4) {
        overflowLog.push({ kind, text: String(text).slice(0, 60), width: Math.round(width), maxW: Math.round(maxW), x: Math.round(x), y: Math.round(y) });
      } else if (x < -4 || y < -4 || x > W + 4 || y > H + 4) {
        overflowLog.push({ kind: `${kind}_oob`, text: String(text).slice(0, 60), x: Math.round(x), y: Math.round(y), W, H });
      } else if (safe.isVert && bounds && (y > safe.bottom + 24 && kind === 'key_text')) {
        overflowLog.push({ kind: 'safe_bottom', text: String(text).slice(0, 60), y: Math.round(y), safeBottom: safe.bottom });
      }
    };

    const tx = (s, x, y, z, f, al = 'left', fam = 'Rama', maxW = 0) => {
      const str = String(s ?? '');
      if (!str) return 0;
      setFont(z, fam);
      c.textAlign = al;
      c.textBaseline = 'alphabetic';
      c.fillStyle = f;
      if (maxW > 0) {
        const w = c.measureText(str).width;
        if (w > maxW) {
          c.fillText(str, x, y, maxW);
          return maxW;
        }
        c.fillText(str, x, y);
        return w;
      }
      c.fillText(str, x, y);
      return c.measureText(str).width;
    };

    /** Fit single-line text within maxW by shrinking font size down to minSize. */
    const txFit = (s, x, y, z, f, maxW, al = 'left', fam = 'Rama', minSize = 24, trackKey = false) => {
      const str = String(s ?? '');
      if (!str) return { size: z, width: 0 };
      let sz = z;
      setFont(sz, fam);
      let w = c.measureText(str).width;
      while (w > maxW && sz > minSize) {
        sz = Math.max(minSize, sz - 2);
        setFont(sz, fam);
        w = c.measureText(str).width;
      }
      c.textAlign = al;
      c.textBaseline = 'alphabetic';
      c.fillStyle = f;
      if (w > maxW) {
        c.fillText(str, x, y, maxW);
        recordOverflow(trackKey ? 'key_text' : 'fit_overflow', str, x, y, w, maxW);
      } else {
        c.fillText(str, x, y);
        if (trackKey) {
          const leftEdge = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x;
          const rightEdge = leftEdge + w;
          const m = typeof c.getTransform === 'function' ? c.getTransform() : { a: 1, d: 1, e: 0, f: 0 };
          const gl = leftEdge * m.a + m.e;
          const gr = rightEdge * m.a + m.e;
          const gy = y * m.d + m.f;
          if (gl < safe.left - 12 || gr > safe.right + 12 || gy < safe.top - 48 || gy > safe.bottom + 28) {
            recordOverflow('safe_zone', str, gr, gy, w, maxW);
          }
        }
      }
      return { size: sz, width: Math.min(w, maxW) };
    };

    /** Wrap text into multiple lines preserving Telugu/space word boundaries. */
    const wrapLines = (s, z, maxW, fam = 'Rama', maxLines = 3) => {
      const str = String(s ?? '').trim();
      if (!str) return [];
      setFont(z, fam);
      const words = str.split(/\s+/).filter(Boolean);
      const lines = [];
      let cur = '';
      for (const word of words) {
        const test = cur ? `${cur} ${word}` : word;
        if (c.measureText(test).width <= maxW || !cur) {
          cur = test;
        } else {
          lines.push(cur);
          cur = word;
        }
      }
      if (cur) lines.push(cur);
      if (lines.length > maxLines) {
        const head = lines.slice(0, maxLines - 1);
        const tail = lines.slice(maxLines - 1).join(' ');
        head.push(tail);
        return head;
      }
      return lines;
    };

    /** Draw wrapped text block, auto-shrinking font slightly if needed so all lines fit maxLines. */
    const txWrap = (s, x, y, z, f, maxW, al = 'left', fam = 'Rama', opts = {}) => {
      const maxLines = opts.maxLines ?? 3;
      const lineGap = opts.lineGap ?? 1.24;
      const minSize = opts.minSize ?? 24;
      const trackKey = opts.trackKey ?? false;
      const str = String(s ?? '').trim();
      if (!str) return { lines: [], size: z, endY: y };

      let sz = z;
      let lines = wrapLines(str, sz, maxW, fam, maxLines);
      const fitsAll = () => {
        setFont(sz, fam);
        if (lines.length > maxLines) return false;
        return lines.every((ln) => c.measureText(ln).width <= maxW);
      };
      while (!fitsAll() && sz > minSize) {
        sz = Math.max(minSize, sz - 2);
        lines = wrapLines(str, sz, maxW, fam, maxLines + 1);
        if (lines.length > maxLines) {
          lines = wrapLines(str, sz, maxW, fam, maxLines);
        }
      }
      // If still too many words for maxLines at minSize, fit last line cleanly
      const step = sz * lineGap;
      let curY = y;
      for (let i = 0; i < lines.length; i++) {
        txFit(lines[i], x, curY, sz, f, maxW, al, fam, minSize, trackKey);
        curY += step;
      }
      return { lines, size: sz, endY: curY };
    };

    const pop = (s, x, y, z, f, k, al = 'left', fam = 'Rama', maxW = 0) => {
      if (k <= 0) return;
      const str = String(s ?? '');
      if (!str) return;
      at(x, y + 40 * (1 - out(k)), () => {
        c.globalAlpha *= cl(k * 3);
        if (maxW > 0) txFit(str, 0, 0, z, f, maxW, al, fam, Math.min(26, z * 0.6), false);
        else tx(str, 0, 0, z, f, al, fam);
      }, 0, 0.7 + 0.3 * back(k));
    };

    const popWrap = (s, x, y, z, f, k, maxW, al = 'left', fam = 'Rama', opts = {}) => {
      if (k <= 0) return;
      const str = String(s ?? '').trim();
      if (!str) return;
      at(x, y + 36 * (1 - out(k)), () => {
        c.globalAlpha *= cl(k * 3);
        txWrap(str, 0, 0, z, f, maxW, al, fam, opts);
      }, 0, 0.8 + 0.2 * back(k));
    };

    /** Subtle top progress hairline for scene playback continuity. */
    const drawProgressBar = (progress, color = PALETTE.gold) => {
      const h = safe.isVert ? 10 : 8;
      c.fillStyle = 'rgba(0,0,0,.22)';
      c.fillRect(0, 0, W, h);
      c.fillStyle = color;
      c.fillRect(0, 0, W * cl(progress), h);
    };

    /** Subtle pill badge helper. */
    const pill = (s, x, y, z, bg, fg, al = 'left', maxW = 0) => {
      const str = String(s ?? '').trim();
      if (!str) return 0;
      setFont(z, 'Noto');
      const padX = z * 0.75;
      const padY = z * 0.42;
      const rawW = c.measureText(str).width;
      const txtW = maxW > 0 ? Math.min(rawW, maxW - padX * 2) : rawW;
      const bw = txtW + padX * 2;
      const bh = z + padY * 1.9;
      const bx = al === 'center' ? x - bw / 2 : al === 'right' ? x - bw : x;
      rr(bx, y - bh / 2, bw, bh, bh / 2, bg);
      txFit(str, bx + bw / 2, y + z * 0.34, z, fg, bw - padX * 1.6, 'center', 'Noto', 18);
      return bw;
    };

    return {
      c,
      W,
      H,
      safe,
      isVert: safe.isVert,
      PI,
      TAU,
      PALETTE,
      cl,
      p,
      lerp,
      out,
      io,
      back,
      bounce,
      R,
      fmt,
      at,
      rr,
      ci,
      el,
      pa,
      tx,
      txFit,
      txWrap,
      wrapLines,
      pop,
      popWrap,
      pill,
      drawProgressBar,
      setFont,
      recordOverflow
    };
  }

  /** Extract a normalized cue fraction in [0.05, 0.92] from cues map with fallback. */
  function cueAt(cues, key, fallback) {
    if (cues && typeof cues[key] === 'number' && Number.isFinite(cues[key])) {
      return cl(cues[key], 0, 1);
    }
    return fallback;
  }

  /** Parse numeric value safely from strings like "₹1,000", "140 యూనిట్లు", "25,000". Returns null if none. */
  function parseNumeric(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (val === null || val === undefined) return null;
    const m = String(val).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    const n = Number(m[0]);
    return Number.isFinite(n) ? n : null;
  }

  root.PP_CORE = {
    PI,
    TAU,
    PALETTE,
    cl,
    p,
    lerp,
    out,
    io,
    back,
    bounce,
    R,
    fmt,
    getSafeBounds,
    createDrawKit,
    cueAt,
    parseNumeric
  };
})(window);
