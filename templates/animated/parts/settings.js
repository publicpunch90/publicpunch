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

  function home(K, t) {
    const { c, W, H, rr, ci, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 135;
    drawSky(K, '#FCE8C8', '#F2D2A4');
    // Warm interior wall stripe
    c.fillStyle = 'rgba(138,75,0,.06)';
    c.fillRect(0, 0, W, floorY * 0.45);
    // Window with soft daylight
    const wx = K.isVert ? W * 0.62 : W * 0.14;
    const wy = K.isVert ? 620 : 220;
    rr(wx, wy, 220, 260, 14, '#BFEFFF', '#7F4F24', 14);
    pa(`M${wx + 110} ${wy} L${wx + 110} ${wy + 260} M${wx} ${wy + 130} L${wx + 220} ${wy + 130}`, null, '#7F4F24', 8);
    // Subtle sunbeam drift
    const beamShift = Math.sin(t * 0.6) * 14;
    c.save();
    c.globalAlpha = 0.14;
    pa(`M${wx} ${wy + 260} L${wx + 220} ${wy + 260} L${wx + 310 + beamShift} ${floorY} L${wx - 40 + beamShift} ${floorY} Z`, '#FFFFFF');
    c.restore();
    // Shelf with brass pots
    rr(K.isVert ? 90 : W * 0.42, K.isVert ? 740 : 300, 280, 18, 6, '#6B3E1F');
    ci(K.isVert ? 160 : W * 0.42 + 70, (K.isVert ? 740 : 300) - 24, 24, '#D97706');
    ci(K.isVert ? 260 : W * 0.42 + 180, (K.isVert ? 740 : 300) - 28, 28, '#B45309');
    c.fillStyle = '#7C5335';
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function doorstep(K, t) {
    const { c, W, H, rr, ci, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 135;
    drawSky(K, '#9BE0D8', '#E9FBF7');
    clouds(K, t, 170, 2);
    // House front wall & pitched eaves
    const hx = K.isVert ? 48 : W * 0.08;
    const hw = K.isVert ? W - 96 : W * 0.56;
    const roofY = K.isVert ? 720 : 260;
    rr(hx, roofY, hw, floorY - roofY, 10, '#FFF3D0', '#D9B98B', 4);
    pa(`M${hx - 24} ${roofY + 12} L${hx + hw / 2} ${roofY - 96} L${hx + hw + 24} ${roofY + 12} Z`, '#C2410C');
    // Traditional wooden door
    const dx = hx + hw * 0.28;
    rr(dx, floorY - 380, 180, 380, 10, '#6B3E1F', '#4A2B14', 8);
    ci(dx + 148, floorY - 190, 10, PALETTE.gold);
    // Rangoli-inspired geometric welcome dots on threshold
    for (let i = -2; i <= 2; i++) {
      ci(dx + 90 + i * 28, floorY + 34, 6, i % 2 === 0 ? PALETTE.white : PALETTE.gold);
    }
    c.fillStyle = '#9A6B4A';
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function villageStreet(K, t) {
    const { c, W, H, rr, ci, el, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 140;
    drawSky(K, '#7FD1D9', '#E6F8F2');
    clouds(K, t, 160, 3);
    // Row of small colorful tiled homes
    const houses = [
      { x: 0.06, w: 220, h: 210, col: '#FDE68A' },
      { x: 0.3, w: 240, h: 235, col: '#FECACA' },
      { x: 0.58, w: 220, h: 205, col: '#BFDBFE' },
      { x: 0.82, w: 200, h: 220, col: '#BBF7D0' }
    ];
    for (const h of houses) {
      const hx = W * h.x;
      rr(hx, floorY - h.h, h.w, h.h, 8, h.col);
      pa(`M${hx - 14} ${floorY - h.h} L${hx + h.w / 2} ${floorY - h.h - 76} L${hx + h.w + 14} ${floorY - h.h} Z`, '#B45309');
      rr(hx + h.w / 2 - 26, floorY - 108, 52, 108, 6, '#6B3E1F');
    }
    // Swaying neem tree accent
    const sway = Math.sin(t * 1.4) * 5;
    rr(W * 0.52 - 12, floorY - 220, 24, 220, 6, '#5B3A22');
    ci(W * 0.52 + sway, floorY - 260, 76, '#15803D');
    ci(W * 0.52 - 52 + sway, floorY - 230, 52, '#16A34A');
    // Street path
    c.fillStyle = '#A8896C';
    c.fillRect(0, floorY, W, H - floorY);
    el(W * 0.5, floorY + 60, W * 0.42, 14, 'rgba(255,255,255,.16)');
    return floorY;
  }

  function school(K, t) {
    const { c, W, H, rr, pa, ci, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 135;
    drawSky(K, '#38BDF8', '#E0F2FE');
    clouds(K, t, 170, 3);
    // Clean school building facade (no real logos)
    const sx = K.isVert ? 60 : W * 0.1;
    const sw = K.isVert ? W - 120 : W * 0.62;
    const topY = K.isVert ? 780 : 300;
    rr(sx, topY, sw, floorY - topY, 10, '#FFFDF5', '#CBD5E1', 4);
    rr(sx - 18, topY - 22, sw + 36, 30, 8, PALETTE.crimson);
    // Triangular gable with simple clock circle
    pa(`M${sx + sw / 2 - 130} ${topY - 22} L${sx + sw / 2} ${topY - 120} L${sx + sw / 2 + 130} ${topY - 22} Z`, '#FFF3D0');
    ci(sx + sw / 2, topY - 58, 28, '#FFFFFF', PALETTE.navy, 5);
    pa(`M${sx + sw / 2} ${topY - 58} L${sx + sw / 2} ${topY - 76} M${sx + sw / 2} ${topY - 58} L${sx + sw / 2 + 12} ${topY - 54}`, null, PALETTE.navy, 4);
    // Windows
    const wins = K.isVert ? 4 : 6;
    const gap = (sw - 64) / wins;
    for (let i = 0; i < wins; i++) {
      rr(sx + 32 + i * gap + 12, topY + 72, Math.max(40, gap - 28), 96, 8, '#7DD3FC', '#0B5C63', 4);
    }
    c.fillStyle = '#15803D';
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  function roadside(K, t) {
    const { c, W, H, rr, el, ci, PALETTE } = K;
    const roadY = K.isVert ? H - 350 : H - 150;
    drawSky(K, '#64748B', '#CBD5E1');
    clouds(K, t, 170, 3);
    // Low horizon hills
    el(W * 0.25, roadY, W * 0.5, 160, '#475569');
    el(W * 0.78, roadY, W * 0.5, 140, '#334155');
    // Milestone marker stone (generic, no numbers)
    const mx = K.isVert ? 120 : W * 0.16;
    rr(mx - 42, roadY - 120, 84, 120, 38, '#F8FAFC', '#334155', 4);
    rr(mx - 42, roadY - 120, 84, 48, 34, PALETTE.gold);
    // Soft moving headlamp/traffic dots in distance
    const dotX = ((t * 110) % (W + 200)) - 100;
    c.save();
    c.globalAlpha = 0.25;
    ci(dotX, roadY - 16, 10, '#FDE047');
    c.restore();
    // Asphalt road
    c.fillStyle = '#1F2937';
    c.fillRect(0, roadY, W, H - roadY);
    c.fillStyle = '#E2E8F0';
    for (let i = -1; i < 12; i++) {
      c.fillRect(i * 180 - (t * 210) % 180, roadY + 64, 96, 10);
    }
    return roadY;
  }

  function officeQueue(K, t) {
    const { c, W, H, rr, ci, pa, PALETTE } = K;
    const floorY = K.isVert ? H - 350 : H - 135;
    drawSky(K, '#1E293B', '#334155');
    // Counter window
    const cx = K.isVert ? 60 : W * 0.1;
    const cw = K.isVert ? W - 120 : W * 0.56;
    const winY = K.isVert ? 660 : 280;
    rr(cx, winY, cw, floorY - winY, 14, '#E2E8F0');
    rr(cx + 34, winY + 52, cw - 68, 220, 10, '#BAE6FD', '#0F172A', 6);
    // Stanchion posts & velvet queue rope
    const posts = K.isVert ? 3 : 4;
    const pGap = cw / posts;
    for (let i = 0; i < posts; i++) {
      const px = cx + 30 + i * pGap;
      rr(px - 8, floorY - 150, 16, 150, 4, PALETTE.gold);
      ci(px, floorY - 154, 14, PALETTE.goldShadow);
      if (i < posts - 1) {
        const nx = px + pGap;
        pa(`M${px} ${floorY - 124} Q${(px + nx) / 2} ${floorY - 82 + Math.sin(t * 2 + i) * 4} ${nx} ${floorY - 124}`, null, PALETTE.crimson, 10);
      }
    }
    c.fillStyle = '#0F172A';
    c.fillRect(0, floorY, W, H - floorY);
    return floorY;
  }

  const SETTINGS = {
    tea_stall: teaStall,
    bus_stop: busStop,
    bank,
    ration_shop: rationShop,
    farm,
    secretariat,
    home,
    doorstep,
    village_street: villageStreet,
    school,
    roadside,
    office_queue: officeQueue
  };

  /** Unknown setting is an explicit error (NEVER silently falls back to plain background!). */
  function drawSetting(K, name, t) {
    if (!name) return root.PP_BG.bgWarmPaper(K, t);
    const fn = SETTINGS[name];
    if (!fn) {
      throw new Error(`Unknown Avva setting: "${name}". Expected one of: ${Object.keys(SETTINGS).join(', ')}`);
    }
    return fn(K, t);
  }

  const SETTING_BG_HEX = {
    tea_stall: '#FFE6B0',
    bus_stop: '#0B8F9C',
    bank: '#102046',
    ration_shop: '#0B5C63',
    farm: '#FFB81C',
    secretariat: '#24126A',
    home: '#FCE8C8',
    doorstep: '#9BE0D8',
    village_street: '#7FD1D9',
    school: '#38BDF8',
    roadside: '#64748B',
    office_queue: '#1E293B'
  };

  root.PP_SETTINGS = {
    SETTINGS,
    SETTING_BG_HEX,
    SETTING_NAMES: Object.keys(SETTINGS),
    drawSetting
  };
})(window);
