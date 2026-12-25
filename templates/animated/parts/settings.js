/* 6 Original flat-vector animated settings for Avva series:
 * tea_stall, bus_stop, bank, ration_shop, farm, secretariat.
 * Pure functions of time t. No real logos, photos, or CSS animations.
 */
(function (root) {
  'use strict';

  function drawSky(K, topCol, botCol) {
    const { c, W, H } = K;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, topCol);
    g.addColorStop(1, botCol);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }

  function clouds(K, t, yBase, count = 3) {
    const { c, W, el } = K;
    for (let i = 0; i < count; i++) {
      const cx = ((i * 520 + t * (14 + i * 4)) % (W + 380)) - 190;
      const cy = yBase + (i % 2) * 70;
      c.save();
      c.globalAlpha = 0.28;
      el(cx, cy, 86, 28, '#FFFFFF');
      el(cx - 42, cy + 12, 52, 20, '#FFFFFF');
      el(cx + 44, cy + 12, 56, 20, '#FFFFFF');
      c.restore();
    }
  }

  function teaStall(K, t) {
    const { c, W, H, rr, pa, ci, el, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 135;
    drawSky(K, '#FFE6B0', '#FFB86C');
    clouds(K, t, K.isVert ? 190 : 120, 3);

    // Distant warm village buildings
    c.fillStyle = 'rgba(138,75,0,.12)';
    const bw = K.isVert ? 180 : 240;
    for (let x = 0; x < W; x += bw + 30) {
      const bh = 220 + ((x * 7) % 140);
      c.fillRect(x, floorY - bh, bw, bh);
    }

    // Stall frame
    const sx = K.isVert ? 40 : W * 0.08;
    const sw = K.isVert ? W - 80 : W * 0.48;
    const roofY = K.isVert ? 780 : 300;
    // Wooden posts
    rr(sx + 28, roofY + 30, 26, floorY - roofY - 30, 6, '#6B3E1F');
    rr(sx + sw - 54, roofY + 30, 26, floorY - roofY - 30, 6, '#6B3E1F');
    // Striped tea-stall awning
    const stripes = 8;
    const stW = sw / stripes;
    for (let i = 0; i < stripes; i++) {
      c.fillStyle = i % 2 === 0 ? PALETTE.crimson : PALETTE.cream;
      c.fillRect(sx + i * stW, roofY, stW + 1, 74);
      ci(sx + i * stW + stW / 2, roofY + 74, stW / 2, i % 2 === 0 ? PALETTE.crimson : PALETTE.cream);
    }
    // Counter table
    const cy = floorY - 195;
    rr(sx + 10, cy, sw - 20, 32, 8, '#8A522A');
    rr(sx + 24, cy + 30, sw - 48, 165, 8, '#6B3E1F');
    // Brass tea kettle + steaming glasses
    const kx = sx + sw * 0.3;
    rr(kx - 42, cy - 86, 84, 86, 18, '#D97706');
    rr(kx - 28, cy - 102, 56, 20, 8, '#B45309');
    pa(`M${kx + 38} ${cy - 60} L${kx + 74} ${cy - 82}`, null, '#D97706', 14);
    for (let g = 0; g < 2; g++) {
      const gx = sx + sw * (0.58 + g * 0.14);
      rr(gx - 18, cy - 52, 36, 52, 6, 'rgba(255,255,255,.78)');
      rr(gx - 14, cy - 30, 28, 26, 4, '#92400E');
      // Animated steam curl
      const ph = (t * 0.9 + g * 0.45) % 1;
      c.save();
      c.globalAlpha = (1 - ph) * 0.65;
      pa(`M${gx} ${cy - 58 - ph * 55} Q${gx - 12} ${cy - 82 - ph * 55} ${gx + 4} ${cy - 108 - ph * 55}`, null, '#FFFFFF', 5);
      c.restore();
    }
    // Ground
    c.fillStyle = '#5B3A22';
    c.fillRect(0, floorY, W, H - floorY);
    el(W * 0.5, floorY + 28, W * 0.45, 16, 'rgba(0,0,0,.15)');
    return floorY;
  }

  function busStop(K, t) {
    const { c, W, H, rr, ci, PALETTE } = K;
    const roadY = K.isVert ? H - 350 : H - 150;
    drawSky(K, '#0B8F9C', '#A6EDE0');
    clouds(K, t, K.isVert ? 180 : 120, 3);
    ci(K.isVert ? W - 150 : W - 210, K.isVert ? 190 : 155, 68, PALETTE.sun);

    // Shelter silhouette
    const bx = K.isVert ? 60 : W * 0.08;
    const bw = K.isVert ? W - 120 : W * 0.52;
    const roofY = K.isVert ? 810 : 340;
    rr(bx, roofY, bw, 36, 14, PALETTE.navyLight);
    rr(bx + 36, roofY + 36, 20, roadY - roofY - 36, 4, PALETTE.road);
    rr(bx + bw - 56, roofY + 36, 20, roadY - roofY - 36, 4, PALETTE.road);
    // Back glass panel
    rr(bx + 62, roofY + 60, bw - 124, roadY - roofY - 140, 12, 'rgba(255,255,255,.32)');
    // Bench
    rr(bx + 84, roadY - 108, bw - 168, 22, 8, '#D97706');
    rr(bx + 110, roadY - 86, 16, 86, 4, PALETTE.roadDark);
    rr(bx + bw - 126, roadY - 86, 16, 86, 4, PALETTE.roadDark);
    // Bus stop post sign (no logos)
    const px = bx + bw + (K.isVert ? -28 : 42);
    rr(px - 7, roofY + 90, 14, roadY - roofY - 90, 4, PALETTE.road);
    ci(px, roofY + 90, 38, PALETTE.crimson, PALETTE.white, 6);
    rr(px - 18, roofY + 76, 36, 26, 6, PALETTE.white);

    // Subtle passing bus silhouette in background road strip
    const busX = ((t * 140) % (W + 460)) - 260;
    c.save();
    c.globalAlpha = 0.25;
    rr(busX, roadY - 150, 220, 118, 16, PALETTE.indigoDark);
    ci(busX + 48, roadY - 32, 18, PALETTE.wheel);
    ci(busX + 174, roadY - 32, 18, PALETTE.wheel);
    c.restore();

    // Road
    c.fillStyle = PALETTE.road;
    c.fillRect(0, roadY, W, H - roadY);
    c.fillStyle = '#FFFFFF';
    for (let i = -1; i < 12; i++) {
      c.fillRect(i * 180 - (t * 280) % 180, roadY + 60, 96, 10);
    }
    return roadY;
  }

  function bank(K, t) {
    const { c, W, H, rr, ci, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 130;
    drawSky(K, '#102046', '#1E3A78');

    // Soft rotating halo glow
    K.at(K.safe.cx, K.isVert ? 540 : 440, () => {
      for (let i = 0; i < 12; i++) {
        c.rotate(Math.PI / 6);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(1500, -80);
        c.lineTo(1500, 80);
        c.fillStyle = 'rgba(255,255,255,.035)';
        c.fill();
      }
    }, t * 0.05);

    // Grand pediment + columns (generic, logo-free)
    const cx = W / 2;
    const topY = K.isVert ? 700 : 250;
    const bw = K.isVert ? W - 120 : W * 0.72;
    pa(`M${cx - bw / 2 - 20} ${topY} L${cx} ${topY - 120} L${cx + bw / 2 + 20} ${topY} Z`, '#D6DFEE');
    rr(cx - bw / 2, topY, bw, 42, 6, '#C4D0E6');
    const cols = K.isVert ? 4 : 6;
    for (let i = 0; i < cols; i++) {
      const colX = cx - bw / 2 + 36 + (i * (bw - 72)) / (cols - 1);
      rr(colX - 24, topY + 42, 48, floorY - topY - 42, 4, '#E8EEF8');
      rr(colX - 30, topY + 42, 60, 18, 4, '#C4D0E6');
      rr(colX - 30, floorY - 22, 60, 22, 4, '#C4D0E6');
    }
    // Arched teller window accent
    ci(cx, floorY - 190, 96, 'rgba(11,143,156,.35)');
    c.fillStyle = '#0B1633';
    c.fillRect(0, floorY, W, H - floorY);
    rr(cx - bw / 2 - 40, floorY - 12, bw + 80, 24, 6, '#C4D0E6');
    return floorY;
  }

  function rationShop(K, t) {
    const { c, W, H, rr, el, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 130;
    drawSky(K, '#0B5C63', '#0B8F9C');

    // Warm subtle grid
    const sh = (t * 14) % 96;
    c.strokeStyle = 'rgba(255,255,255,.06)';
    c.lineWidth = 2;
    for (let x = -96; x < W + 96; x += 96) {
      c.beginPath();
      c.moveTo(x + sh, 0);
      c.lineTo(x + sh, H);
      c.stroke();
    }

    // Shop awning
    const sx = K.isVert ? 48 : W * 0.08;
    const sw = K.isVert ? W - 96 : W * 0.56;
    const roofY = K.isVert ? 780 : 280;
    rr(sx + 20, roofY + 50, sw - 40, floorY - roofY - 50, 10, '#FFF3D0');
    const stripes = 7;
    const stW = sw / stripes;
    for (let i = 0; i < stripes; i++) {
      c.fillStyle = i % 2 === 0 ? '#15803D' : '#FFFDF5';
      c.fillRect(sx + i * stW, roofY, stW + 1, 66);
    }
    // Stacked grain sacks
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 3 - row; i++) {
        el(sx + 130 + i * 96 + row * 48, floorY - 54 - row * 72, 54, 48, row === 0 ? '#C28E5C' : '#D4A373');
        pa(`M${sx + 100 + i * 96 + row * 48} ${floorY - 76 - row * 72} Q${sx + 130 + i * 96 + row * 48} ${floorY - 62 - row * 72} ${sx + 160 + i * 96 + row * 48} ${floorY - 76 - row * 72}`, null, '#7F4F24', 5);
      }
    }
    // Swaying hanging scale
    const sway = Math.sin(t * 2.2) * 0.08;
    K.at(sx + sw * 0.72, roofY + 84, () => {
      pa('M0 0 L0 110', null, PALETTE.goldShadow, 6);
      pa('M-76 110 L76 110', null, PALETTE.gold, 8);
      pa('M-76 110 L-100 185 M-76 110 L-52 185', null, PALETTE.cream, 3);
      pa('M76 110 L52 185 M76 110 L100 185', null, PALETTE.cream, 3);
      el(-76, 190, 34, 12, PALETTE.gold);
      el(76, 190, 34, 12, PALETTE.gold);
    }, sway);

    c.fillStyle = PALETTE.tealDeep;
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function farm(K, t) {
    const { c, W, H, ci, el, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 140;
    drawSky(K, '#FFB81C', '#FFE999');
    const sunR = (K.isVert ? 85 : 105) * (1 + Math.sin(t * 1.4) * 0.03);
    ci(K.isVert ? W * 0.74 : W * 0.78, K.isVert ? 420 : 280, sunR, '#FFF6C2');
    clouds(K, t, K.isVert ? 190 : 120, 3);

    // Distant rolling green hills
    el(W * 0.25, floorY - 60, W * 0.45, 220, '#16A34A');
    el(W * 0.78, floorY - 40, W * 0.48, 200, '#15803D');
    // Gentle swaying palm tree silhouettes on edges
    for (const side of [0.1, 0.9]) {
      const tx = W * side;
      const sway = Math.sin(t * 1.6 + side * 4) * 0.06;
      K.at(tx, floorY - 20, () => {
        pa('M0 0 Q18 -140 8 -260', null, '#5B3A22', 20);
        K.at(8, -260, () => {
          for (let f = 0; f < 5; f++) {
            K.at(0, 0, () => pa('M0 0 Q60 -28 118 22 Q56 -4 0 0 Z', '#0B5C4C'), -1.8 + f * 0.85);
          }
        }, sway);
      });
    }
    // Crop furrow rows
    c.fillStyle = '#0E6B31';
    c.fillRect(0, floorY, W, H - floorY);
    for (let i = 0; i < 6; i++) {
      const rx = i * (W / 5) - (t * 18) % 60;
      pa(`M${rx} ${floorY} L${rx - 110} ${H}`, null, 'rgba(255,255,255,.12)', 10);
    }
    return floorY;
  }

  function secretariat(K, t) {
    const { c, W, H, rr, ci, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 130;
    drawSky(K, '#24126A', '#4C36A8');
    clouds(K, t, K.isVert ? 190 : 120, 3);

    // Dignified original civic dome & colonnade facade (no real logos/flags)
    const cx = W / 2;
    const bw = K.isVert ? W - 120 : W * 0.72;
    const baseY = floorY - 20;
    const wallH = K.isVert ? 270 : 280;
    // Central dome
    ci(cx, baseY - wallH - 35, K.isVert ? 108 : 135, '#FFF3D0');
    rr(cx - 10, baseY - wallH - (K.isVert ? 185 : 215), 20, 56, 8, PALETTE.gold);
    ci(cx, baseY - wallH - (K.isVert ? 190 : 220), 16, PALETTE.gold);
    // Main facade
    rr(cx - bw / 2, baseY - wallH, bw, wallH, 10, '#FFFDF5');
    rr(cx - bw / 2 - 14, baseY - wallH - 18, bw + 28, 30, 8, PALETTE.gold);
    // Arched windows
    const wins = K.isVert ? 5 : 9;
    const gap = (bw - 80) / wins;
    for (let i = 0; i < wins; i++) {
      const wx = cx - bw / 2 + 40 + i * gap + gap / 2;
      rr(wx - 16, baseY - wallH + 62, 32, 74, 14, '#1E356B');
      rr(wx - 16, baseY - wallH + 162, 32, 74, 14, '#1E356B');
    }
    // Steps
    rr(cx - bw / 2 - 20, baseY - 20, bw + 40, 20, 4, '#E6DEC4');
    rr(cx - bw / 2 - 42, baseY, bw + 84, 22, 4, '#D9CEAE');
    c.fillStyle = PALETTE.indigoDark;
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  const SETTINGS = {
    tea_stall: teaStall,
    bus_stop: busStop,
    bank,
    ration_shop: rationShop,
    farm,
    secretariat
  };

  function drawSetting(K, name, t) {
    const fn = SETTINGS[name];
    if (fn) return fn(K, t);
    return root.PP_BG.bgWarmPaper(K, t);
  }

  root.PP_SETTINGS = {
    SETTINGS,
    SETTING_NAMES: Object.keys(SETTINGS),
    drawSetting
  };
})(window);
