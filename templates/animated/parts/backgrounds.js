/* Pure time-based animated backgrounds using the exact animation kit palette.
 * Every background moves subtly over time so no frame sequence stays still > 3 seconds.
 */
(function (root) {
  'use strict';

  function bgIndigoRays(K, t, cx, cy) {
    const { c, W, H, PI, at, PALETTE } = K;
    c.fillStyle = PALETTE.indigo;
    c.fillRect(0, 0, W, H);
    at(cx ?? W * 0.59, cy ?? H * 0.52, () => {
      const rMax = Math.max(W, H) * 1.15;
      for (let i = 0; i < 18; i++) {
        c.rotate(PI / 9);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(rMax, -110);
        c.lineTo(rMax, 110);
        c.fillStyle = PALETTE.indigoRay;
        c.fill();
      }
    }, t * 0.14);
    const floorY = K.isVert ? H - 350 : H - 130;
    c.fillStyle = PALETTE.indigoDark;
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function bgTealHills(K, t, roadYOverride) {
    const { c, W, H, ci, el, rr, PALETTE } = K;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PALETTE.teal);
    g.addColorStop(1, PALETTE.tealMint);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    // Sun gently pulsing
    const sunX = K.isVert ? W - 150 : W - 220;
    const sunY = K.isVert ? 185 : 170;
    const sunR = (K.isVert ? 68 : 80) * (1 + Math.sin(t * 1.4) * 0.03);
    ci(sunX, sunY, sunR, PALETTE.sun);

    // Soft drifting clouds
    for (let i = 0; i < 3; i++) {
      const cx = ((i * 580 + t * (16 + i * 5)) % (W + 400)) - 200;
      const cy = (K.isVert ? 170 : 120) + (i % 2) * 85;
      c.save();
      c.globalAlpha = 0.25;
      el(cx, cy, 90, 30, '#FFFFFF');
      el(cx - 42, cy + 12, 54, 22, '#FFFFFF');
      el(cx + 46, cy + 12, 58, 22, '#FFFFFF');
      c.restore();
    }

    const roadY = roadYOverride ?? (K.isVert ? H - 420 : H - 230);
    for (let i = -1; i < 6; i++) {
      el(i * 560 - (t * 32) % 560 + 200, roadY + 10, 400, 170, PALETTE.hillTeal);
    }
    for (let i = -1; i < 10; i++) {
      const x = i * 280 - (t * 190) % 280;
      rr(x + 92, roadY - 80, 16, 90, 4, PALETTE.trunk);
      ci(x + 100, roadY - 100, 50, PALETTE.treeDark);
      ci(x + 72, roadY - 78, 34, PALETTE.treeMid);
    }
    c.fillStyle = PALETTE.road;
    c.fillRect(0, roadY, W, H - roadY);
    c.fillStyle = '#FFFFFF';
    const dashY = roadY + (K.isVert ? 102 : 108);
    for (let i = -1; i < 14; i++) {
      c.fillRect(i * 180 - (t * 620) % 180, dashY, 100, 12);
    }
    return roadY;
  }

  function bgCrimsonDots(K, t, alertPulse = false) {
    const { c, W, H, ci, PALETTE } = K;
    c.fillStyle = PALETTE.crimson;
    c.fillRect(0, 0, W, H);
    const driftX = (t * 14) % 150;
    const driftY = (t * 8) % 135;
    const cols = Math.ceil(W / 150) + 3;
    const rows = Math.ceil(H / 135) + 3;
    for (let i = -1; i < cols; i++) {
      for (let j = -1; j < rows; j++) {
        ci(i * 150 + (j % 2) * 75 - driftX, j * 135 + 20 - driftY, 9, 'rgba(255,255,255,.09)');
      }
    }
    if (alertPulse) {
      const cx = K.safe.cx;
      const cy = K.isVert ? 560 : 540;
      for (let k = 0; k < 3; k++) {
        const ph = (t * 0.55 + k / 3) % 1;
        c.beginPath();
        c.arc(cx, cy, 120 + ph * (K.isVert ? 420 : 540), 0, Math.PI * 2);
        c.strokeStyle = `rgba(255,194,46,${(1 - ph) * 0.24})`;
        c.lineWidth = 10;
        c.stroke();
      }
    }
  }

  function bgAmberFloor(K, t) {
    const { c, W, H, ci, PALETTE } = K;
    c.fillStyle = PALETTE.amber;
    c.fillRect(0, 0, W, H);
    // Subtle drifting diagonal bokeh dots
    const drift = (t * 22) % 240;
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 8; j++) {
        ci(i * 240 - drift + (j % 2) * 120, j * 240 + 40, 12, 'rgba(255,255,255,.11)');
      }
    }
    const floorY = K.isVert ? H - 350 : H - 130;
    c.fillStyle = PALETTE.amberDark;
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function bgNavyCourt(K, t) {
    const { c, W, H, PI, at, PALETTE } = K;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PALETTE.navy);
    g.addColorStop(1, '#1B2D5C');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // Subtle rotating geometric rays centered high
    at(K.safe.cx, K.isVert ? 540 : 480, () => {
      const rMax = Math.max(W, H) * 1.1;
      for (let i = 0; i < 12; i++) {
        c.rotate(PI / 6);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(rMax, -95);
        c.lineTo(rMax, 95);
        c.fillStyle = 'rgba(255,194,46,.05)';
        c.fill();
      }
    }, t * 0.08);
    // Classical abstract pillars in background
    const pillarAlpha = 'rgba(255,255,255,.045)';
    const n = K.isVert ? 4 : 6;
    const span = W / (n + 1);
    for (let i = 1; i <= n; i++) {
      c.fillStyle = pillarAlpha;
      c.fillRect(i * span - 24, 0, 48, H);
    }
    const floorY = K.isVert ? H - 350 : H - 120;
    c.fillStyle = '#0B1633';
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function bgDeepTealGrid(K, t) {
    const { c, W, H, PALETTE } = K;
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, PALETTE.tealDeep);
    g.addColorStop(1, PALETTE.teal);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const step = 96;
    const shift = (t * 16) % step;
    c.strokeStyle = 'rgba(255,255,255,.065)';
    c.lineWidth = 2;
    for (let x = -step; x < W + step; x += step) {
      c.beginPath();
      c.moveTo(x + shift, 0);
      c.lineTo(x + shift, H);
      c.stroke();
    }
    for (let y = -step; y < H + step; y += step) {
      c.beginPath();
      c.moveTo(0, y + shift * 0.5);
      c.lineTo(W, y + shift * 0.5);
      c.stroke();
    }
  }

  function bgWarmPaper(K, t) {
    const { c, W, H, ci, PALETTE } = K;
    c.fillStyle = PALETTE.cream;
    c.fillRect(0, 0, W, H);
    const drift = (t * 18) % 160;
    for (let i = -1; i < Math.ceil(W / 160) + 2; i++) {
      for (let j = -1; j < Math.ceil(H / 160) + 2; j++) {
        ci(i * 160 + drift + (j % 2) * 80, j * 160 + 40, 8, 'rgba(11,92,99,.07)');
      }
    }
    // Top decorative color strip
    c.fillStyle = PALETTE.tealDark;
    c.fillRect(0, 0, W, K.isVert ? 26 : 18);
  }

  function bgSeriousSlate(K, t) {
    const { c, W, H, ci } = K;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#455A64');
    g.addColorStop(1, '#263238');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // Subtle slow drifting soft light circles so frames stay dignified yet alive
    const drift = (t * 10) % 240;
    for (let i = 0; i < 6; i++) {
      ci((i * 260 + drift) % (W + 120) - 60, (i % 3) * (H * 0.28) + 180, 120 + (i % 2) * 40, 'rgba(236,239,241,0.03)');
    }
    const floorY = K.isVert ? H - 350 : H - 130;
    c.fillStyle = '#1C252A';
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  root.PP_BG = {
    bgIndigoRays,
    bgTealHills,
    bgCrimsonDots,
    bgAmberFloor,
    bgNavyCourt,
    bgDeepTealGrid,
    bgWarmPaper,
    bgSeriousSlate
  };
})(window);
