/* Original reusable props matching the animation kit style.
 * Zero real logos, real people, or copyrighted marks.
 */
(function (root) {
  'use strict';

  /** Original gold rupee coin from kit (supports horizontal flip spin). */
  function coin(K, x, y, r, spin = 1) {
    const { c, PI, at, ci, tx, PALETTE } = K;
    at(x, y, () => {
      ci(0, r * 0.1, r, PALETTE.goldShadow);
      ci(0, 0, r, PALETTE.gold);
      c.beginPath();
      c.arc(0, 0, r * 0.78, 0, PI * 2);
      c.lineWidth = r * 0.09;
      c.strokeStyle = PALETTE.goldRing;
      c.stroke();
      tx('₹', 0, r * 0.36, r * 1.02, PALETTE.goldInk, 'center', 'Noto');
    }, 0, spin, 1);
  }

  /** Original cargo truck from kit bar_race scene. */
  function truck(K, x, y, t, s = 1) {
    const { c, PI, at, rr, ci, PALETTE } = K;
    const bounceY = Math.sin(t * 22) * 3;
    at(x, y + bounceY, () => {
      rr(-10, -150, 250, 140, 14, PALETTE.orange);
      for (let i = 0; i < 4; i++) ci(30 + i * 60, -152, 34, '#8B6B4E');
      rr(-10, -150, 250, 140, 14, PALETTE.orange);
      rr(248, -128, 120, 118, 18, PALETTE.gold);
      rr(292, -112, 60, 48, 8, PALETTE.windshield);
      rr(-20, -16, 400, 18, 6, PALETTE.roadDark);
      for (const w of [45, 190, 315]) {
        at(w, 8 - bounceY, () => {
          ci(0, 0, 36, PALETTE.wheel);
          ci(0, 0, 16, PALETTE.hub);
          for (let q = 0; q < 4; q++) {
            c.rotate(PI / 2);
            c.fillStyle = PALETTE.wheel;
            c.fillRect(4, -2, 12, 4);
          }
        }, t * 17);
      }
    }, 0, s);
  }

  /** Speech bubble with optional tail side ('bottom', 'left', 'right'). */
  /** Largest wrapped text that fits a box, vertically centred (phone-readable captions). */
  function drawCentredText(K, text, x, y, maxSize, fg, w, h, maxLines = 4) {
    const gap = 1.22;
    let size = maxSize;
    let lines = K.wrapLines(text, size, w, 'Rama', 20);
    const fits = () => lines.length <= maxLines && lines.length * size * gap <= h && lines.every((l) => {
      K.setFont(size, 'Rama');
      return K.c.measureText(l).width <= w;
    });
    while (!fits() && size > 52) {
      size -= 2;
      lines = K.wrapLines(text, size, w, 'Rama', 20);
    }
    const startY = y - ((lines.length - 1) * size * gap) / 2 + size * 0.3;
    K.txWrap(text, x, startY, size, fg, w, 'center', 'Rama', { maxLines, lineGap: gap, minSize: 52, trackKey: true });
  }

  function speechBubble(K, x, y, w, h, text, o = {}) {
    const { at, rr, pa, txWrap, PALETTE } = K;
    const k = o.scale ?? 1;
    if (k <= 0) return;
    const bg = o.bg || PALETTE.white;
    const fg = o.fg || PALETTE.crimson;
    const tail = o.tail || 'bottom';
    const fontSize = o.fontSize || 54;
    at(x, y, () => {
      rr(-w / 2, -h / 2 + 8, w, h, Math.min(44, h / 2), 'rgba(0,0,0,.18)');
      rr(-w / 2, -h / 2, w, h, Math.min(44, h / 2), bg);
      if (tail === 'bottom') {
        pa(`M20 ${h / 2 - 4} L48 ${h / 2 + 48} L86 ${h / 2 - 4} Z`, bg);
      } else if (tail === 'left') {
        pa(`M${-w / 2 + 4} -14 L${-w / 2 - 42} 14 L${-w / 2 + 4} 28 Z`, bg);
      } else if (tail === 'right') {
        pa(`M${w / 2 - 4} -14 L${w / 2 + 42} 14 L${w / 2 - 4} 28 Z`, bg);
      }
      const maxTextW = w - 56;
      if (o.maxLines > 2) {
        drawCentredText(K, text, 0, 0, fontSize, fg, maxTextW, h - 56, o.maxLines);
        return;
      }
      const lines = K.wrapLines(text, fontSize, maxTextW, 'Rama', 2);
      const lineH = fontSize * 1.15;
      const startY = lines.length === 2 ? -lineH * 0.2 : fontSize * 0.24;
      txWrap(text, 0, startY, fontSize, fg, maxTextW, 'center', 'Rama', { maxLines: 2, lineGap: 1.15, minSize: 28, trackKey: true });
    }, 0, k);
  }

  /** Original courtroom gavel + strike block. */
  function gavel(K, x, y, s, angle = -0.35, strikeGlow = 0) {
    const { at, rr, el, ci, PALETTE } = K;
    at(x, y, () => {
      // Sound block base
      rr(-110, 62, 220, 32, 12, '#6B3E1F');
      rr(-92, 40, 184, 28, 10, '#8A522A');
      if (strikeGlow > 0) {
        const g = strikeGlow;
        el(0, 42, 110 + g * 80, 16 + g * 18, `rgba(255,194,46,${(1 - g) * 0.7})`);
      }
      // Rotating mallet pivoted from handle end
      at(-110, 28, () => {
        // Handle
        rr(0, -14, 175, 28, 12, '#9A5E37');
        rr(0, -14, 175, 10, 6, '#B87547');
        // Hammer head
        at(170, 0, () => {
          rr(-32, -62, 64, 124, 14, '#5B3318');
          rr(-36, -68, 72, 20, 8, PALETTE.gold);
          rr(-36, 48, 72, 20, 8, PALETTE.gold);
          ci(0, 0, 12, PALETTE.goldShadow);
        }, -0.05);
      }, angle);
    }, 0, s);
  }

  /** Original scales of justice. tilt in radians. */
  function scalesOfJustice(K, x, y, s, tilt = 0) {
    const { at, rr, ci, pa, PALETTE } = K;
    at(x, y, () => {
      // Base pedestal
      rr(-110, 150, 220, 28, 12, PALETTE.goldShadow);
      rr(-78, 124, 156, 30, 10, PALETTE.gold);
      rr(-16, -155, 32, 286, 10, PALETTE.gold);
      ci(0, -162, 24, PALETTE.gold);
      // Crossbeam
      at(0, -140, () => {
        rr(-190, -12, 380, 24, 12, PALETTE.gold);
        ci(0, 0, 18, PALETTE.goldShadow);
        for (const side of [-1, 1]) {
          at(side * 168, 4, () => {
            // Chains hang vertically regardless of beam tilt
            pa('M0 0 L-54 118 M0 0 L54 118', null, PALETTE.cream, 5);
            pa('M-70 118 Q0 162 70 118 Z', PALETTE.gold);
            rr(-74, 112, 148, 14, 7, PALETTE.goldShadow);
          }, -tilt);
        }
      }, tilt);
    }, 0, s);
  }

  /** Stylized official document sheet with optional redacted bar & highlight band. */
  function documentPage(K, x, y, w, h, lines = [], o = {}) {
    const { c, at, rr, ci, pa, txFit, PALETTE } = K;
    const highlightIdx = o.highlightIdx ?? -1;
    const highlightP = o.highlightP ?? 0;
    const header = o.header || '';
    const redacted = Boolean(o.redacted);
    const fold = Math.min(48, w * 0.11);

    at(x, y, () => {
      // Drop shadow
      rr(-w / 2 + 12, -h / 2 + 16, w, h, 20, 'rgba(0,0,0,.22)');
      // Main paper with folded corner
      c.beginPath();
      c.moveTo(-w / 2 + 20, -h / 2);
      c.lineTo(w / 2 - fold, -h / 2);
      c.lineTo(w / 2, -h / 2 + fold);
      c.lineTo(w / 2, h / 2 - 20);
      c.quadraticCurveTo(w / 2, h / 2, w / 2 - 20, h / 2);
      c.lineTo(-w / 2 + 20, h / 2);
      c.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - 20);
      c.lineTo(-w / 2, -h / 2 + 20);
      c.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + 20, -h / 2);
      c.closePath();
      c.fillStyle = PALETTE.paper;
      c.fill();
      c.strokeStyle = PALETTE.teal;
      c.lineWidth = 5;
      c.stroke();
      // Fold triangle
      pa(`M${w / 2 - fold} ${-h / 2} L${w / 2 - fold} ${-h / 2 + fold} L${w / 2} ${-h / 2 + fold} Z`, '#E6DEC4');

      // Header bar
      rr(-w / 2 + 30, -h / 2 + 30, w - fold - 50, 64, 12, PALETTE.tealDark);
      if (header) {
        txFit(header, -w / 2 + 52, -h / 2 + 73, K.isVert ? 36 : 32, PALETTE.white, w - fold - 94, 'left', 'Noto', K.isVert ? 30 : 20);
      }

      // Lines
      const topY = -h / 2 + 150;
      const rowStep = Math.min(K.isVert ? 118 : 76, (h - 210) / Math.max(4, lines.length));
      const innerW = w - 84;
      const count = Math.max(4, lines.length);
      for (let i = 0; i < count; i++) {
        const ly = topY + i * rowStep;
        if (i === highlightIdx && highlightP > 0) {
          rr(-w / 2 + 32, ly - 38, (innerW + 20) * K.out(highlightP), Math.max(62, rowStep - 16), 10, 'rgba(255,194,46,.42)');
        }
        const lineText = lines[i];
        if (typeof lineText === 'string' && lineText.trim()) {
          ci(-w / 2 + 50, ly - 8, 10, i === highlightIdx ? PALETTE.crimson : PALETTE.teal);
          txFit(lineText, -w / 2 + 76, ly + 6, K.isVert ? Math.min(44, rowStep * 0.48) : Math.min(34, rowStep * 0.48), PALETTE.ink, innerW - 36, 'left', 'Noto', K.isVert ? 34 : 20);
        } else {
          const bw = innerW * (0.58 + K.R(i * 7 + 3) * 0.36);
          rr(-w / 2 + 42, ly - 16, bw, 18, 9, 'rgba(11,92,99,.18)');
        }
      }

      // Redacted PII bar if requested
      if (redacted) {
        const ry = h / 2 - 74;
        rr(-w / 2 + 42, ry, innerW * 0.56, 30, 8, PALETTE.roadDark);
        txFit('PII గోప్యం', -w / 2 + 58, ry + 22, 20, PALETTE.gold, innerW * 0.48, 'left', 'Noto', 16);
      }
    });
  }

  /** Animated magnifying glass prop. */
  function magnifyingGlass(K, x, y, r, angle = 0.72) {
    const { at, ci, rr, pa, PALETTE } = K;
    at(x, y, () => {
      at(0, 0, () => {
        rr(r * 0.75, -r * 0.16, r * 1.15, r * 0.32, r * 0.16, PALETTE.roadDark);
        rr(r * 1.0, -r * 0.16, r * 0.25, r * 0.32, 4, PALETTE.gold);
      }, angle);
      ci(0, 0, r, 'rgba(207,245,255,.35)', PALETTE.navy, Math.max(10, r * 0.18));
      // Glass glint
      pa(`M${-r * 0.5} ${-r * 0.35} Q${-r * 0.15} ${-r * 0.65} ${r * 0.25} ${-r * 0.42}`, null, 'rgba(255,255,255,.78)', Math.max(6, r * 0.1));
    });
  }

  /** Rubber stamp badge that slams onto a surface. */
  function stampMark(K, x, y, text, color, k = 1, angle = -0.16) {
    if (k <= 0) return;
    const { at, rr, txFit, PALETTE } = K;
    const scale = 1.9 - 0.9 * K.out(Math.min(1, k));
    const alpha = K.cl(k * 2.6);
    at(x, y, () => {
      K.c.globalAlpha *= alpha;
      const bw = Math.max(220, Math.min(460, String(text).length * 26 + 70));
      const bh = 92;
      rr(-bw / 2, -bh / 2, bw, bh, 16, 'rgba(255,255,255,.94)', color, 9);
      rr(-bw / 2 + 12, -bh / 2 + 12, bw - 24, bh - 24, 10, null, color, 3.5);
      txFit(text, 0, 14, 42, color || PALETTE.crimson, bw - 44, 'center', 'Rama', 22);
    }, angle, scale);
  }

  /** Stylized smartphone prop with ringing shake and screen alert UI. */
  function smartphone(K, x, y, w, h, o = {}) {
    const { at, rr, ci, el, pa, txFit, PALETTE } = K;
    const shake = o.ringing ? Math.sin(o.t * 48) * 9 : 0;
    const screenBg = o.screenBg || '#FFF3D0';
    const title = o.title || '';
    const sub = o.sub || '';
    const alertColor = o.alertColor || PALETTE.crimson;

    at(x + shake, y, () => {
      rr(-w / 2 + 10, -h / 2 + 14, w, h, 38, 'rgba(0,0,0,.28)');
      rr(-w / 2, -h / 2, w, h, 38, PALETTE.roadDark, '#4A5164', 5);
      // Screen
      rr(-w / 2 + 16, -h / 2 + 44, w - 32, h - 88, 22, screenBg);
      // Speaker slot
      rr(-32, -h / 2 + 18, 64, 8, 4, '#565F73');
      // Home bar
      rr(-46, h / 2 - 26, 92, 8, 4, '#565F73');
      // Warning badge on screen
      const wy = -h * 0.12;
      const pulse = 1 + Math.sin((o.t || 0) * 6) * 0.05;
      at(0, wy, () => {
        pa('M0 -72 L78 58 L-78 58 Z', alertColor);
        rr(-9, -32, 18, 52, 9, PALETTE.white);
        ci(0, 38, 10, PALETTE.white);
      }, 0, pulse);
      if (title) {
        txFit(title, 0, h * 0.16, 38, PALETTE.ink, w - 64, 'center', 'Rama', 20);
      }
      if (sub) {
        txFit(sub, 0, h * 0.28, 28, alertColor, w - 64, 'center', 'Noto', 18);
      }
      // Red/green action buttons at bottom of screen
      ci(-w * 0.2, h * 0.37, 22, PALETTE.crimson);
      el(-w * 0.2, h * 0.37, 10, 4, PALETTE.white);
      ci(w * 0.2, h * 0.37, 22, o.blocked ? '#9CA3AF' : PALETTE.green);
    }, shake * 0.004);
  }

  /** Shield icon (STOP / safety shield). */
  function shieldIcon(K, x, y, s, color = '#16A34A', label = '') {
    const { at, pa, txFit, PALETTE } = K;
    at(x, y, () => {
      pa('M0 -110 L92 -72 L82 28 C72 82 36 116 0 132 C-36 116 -72 82 -82 28 L-92 -72 Z', 'rgba(0,0,0,.2)');
      pa('M0 -118 L92 -80 L82 20 C72 74 36 108 0 124 C-36 108 -72 74 -82 20 L-92 -80 Z', color, PALETTE.white, 10);
      if (label) {
        txFit(label, 0, 18, 48, PALETTE.white, 134, 'center', 'Rama', 24);
      } else {
        // Checkmark
        pa('M-34 4 L-8 32 L40 -26', null, PALETTE.white, 18);
      }
    }, 0, s);
  }

  /** Receipt / bill sheet with zigzag bottom edge and animated line items. */
  function receiptBill(K, x, y, w, h, rows = [], o = {}) {
    const { c, at, rr, txFit, PALETTE } = K;
    const header = o.header || '';
    const totalLabel = o.totalLabel || '';
    const totalDisplay = o.totalDisplay || '';
    const revealP = o.revealP ?? 1;

    at(x, y, () => {
      // Zigzag polygon path
      const drawZig = (ox, oy, fill) => {
        c.beginPath();
        c.moveTo(-w / 2 + ox, -h / 2 + oy);
        c.lineTo(w / 2 + ox, -h / 2 + oy);
        c.lineTo(w / 2 + ox, h / 2 - 22 + oy);
        const teeth = 12;
        const tw = w / teeth;
        for (let i = teeth; i >= 0; i--) {
          const txPos = -w / 2 + i * tw + ox;
          const tyPos = (i % 2 === 0 ? h / 2 : h / 2 - 22) + oy;
          c.lineTo(txPos, tyPos);
        }
        c.closePath();
        c.fillStyle = fill;
        c.fill();
      };
      drawZig(12, 14, 'rgba(0,0,0,.22)');
      drawZig(0, 0, PALETTE.paper);

      // Header band
      c.fillStyle = PALETTE.tealDark;
      c.fillRect(-w / 2, -h / 2, w, 84);
      if (header) {
        txFit(header, 0, -h / 2 + 54, 40, PALETTE.white, w - 48, 'center', 'Rama', 24);
      }

      // Line items
      const startY = -h / 2 + 148;
      const maxRows = Math.min(6, rows.length || 1);
      const step = Math.min(82, (h - 280) / maxRows);
      for (let i = 0; i < rows.length && i < 6; i++) {
        const row = rows[i];
        const k = K.cl((revealP - i * 0.14) / 0.25);
        if (k <= 0) continue;
        const ry = startY + i * step + (1 - K.out(k)) * 22;
        c.save();
        c.globalAlpha *= k;
        if (row.color) {
          rr(-w / 2 + 34, ry - 26, 16, 36, 8, row.color);
        }
        txFit(row.label || '', -w / 2 + 64, ry, 34, PALETTE.ink, w * 0.56, 'left', 'Noto', 20);
        txFit(String(row.display ?? row.value ?? ''), w / 2 - 36, ry, 36, row.color || PALETTE.tealDark, w * 0.34, 'right', 'Noto', 20);
        c.fillStyle = 'rgba(0,0,0,.09)';
        c.fillRect(-w / 2 + 36, ry + 20, w - 72, 2);
        c.restore();
      }

      // Total bar
      if (totalDisplay || totalLabel) {
        const ty = h / 2 - 110;
        rr(-w / 2 + 24, ty, w - 48, 74, 14, PALETTE.gold);
        if (totalLabel) txFit(totalLabel, -w / 2 + 48, ty + 48, 34, PALETTE.brown, w * 0.44, 'left', 'Rama', 20);
        if (totalDisplay) txFit(totalDisplay, w / 2 - 48, ty + 50, 42, PALETTE.crimsonDark, w * 0.48, 'right', 'Noto', 22);
      }
    });
  }

  /** Original abstract regional map silhouette inspired by coastal Andhra geometry (not a copyrighted map tile). */
  function abstractRegionMap(K, x, y, s, t, o = {}) {
    const { c, at, ci, pa, PALETTE } = K;
    const pinX = o.pinX ?? 18;
    const pinY = o.pinY ?? -10;
    const pinP = o.pinP ?? 1;

    at(x, y, () => {
      // Soft shadow
      at(14, 18, () => {
        pa('M-190 -40 C-170 -105 -110 -128 -55 -110 C5 -140 85 -180 155 -220 C215 -245 255 -200 220 -138 C178 -72 135 -18 92 48 C58 106 32 185 -12 222 C-58 242 -118 205 -132 142 C-152 82 -215 35 -190 -40 Z', 'rgba(0,0,0,.22)');
      });
      // Main stylized region polygon
      pa('M-190 -40 C-170 -105 -110 -128 -55 -110 C5 -140 85 -180 155 -220 C215 -245 255 -200 220 -138 C178 -72 135 -18 92 48 C58 106 32 185 -12 222 C-58 242 -118 205 -132 142 C-152 82 -215 35 -190 -40 Z', PALETTE.cream, PALETTE.tealDark, 9);

      // Subtle internal district grid dots (seeded)
      c.save();
      const clipPath = new Path2D('M-190 -40 C-170 -105 -110 -128 -55 -110 C5 -140 85 -180 155 -220 C215 -245 255 -200 220 -138 C178 -72 135 -18 92 48 C58 106 32 185 -12 222 C-58 242 -118 205 -132 142 C-152 82 -215 35 -190 -40 Z');
      c.clip(clipPath);
      for (let i = -3; i <= 3; i++) {
        for (let j = -3; j <= 3; j++) {
          ci(i * 68, j * 68, 4, 'rgba(11,143,156,.22)');
        }
      }
      // Coastal wave band on east
      pa('M160 -250 C110 -130 55 -20 -5 110 C-30 165 -20 220 20 260 L300 260 L300 -250 Z', 'rgba(11,143,156,.12)');
      c.restore();

      // Animated dashed locator arc
      c.save();
      c.setLineDash([12, 10]);
      c.lineDashOffset = -t * 36;
      pa(`M-110 -10 Q-40 -90 ${pinX} ${pinY}`, null, PALETTE.teal, 5);
      c.restore();

      // Radar pulse rings around pin
      if (pinP > 0) {
        for (let k = 0; k < 2; k++) {
          const ph = (t * 0.8 + k * 0.5) % 1;
          c.beginPath();
          c.arc(pinX, pinY, 16 + ph * 86, 0, Math.PI * 2);
          c.strokeStyle = `rgba(201,32,59,${(1 - ph) * 0.65 * K.cl(pinP)})`;
          c.lineWidth = 6;
          c.stroke();
        }
        // Location pin dropping in
        const dropY = (1 - K.bounce(K.cl(pinP))) * -160;
        at(pinX, pinY + dropY, () => {
          pa('M0 0 C-26 -36 -38 -62 -38 -82 A38 38 0 1 1 38 -82 C38 -62 26 -36 0 0 Z', PALETTE.crimson, PALETTE.white, 5);
          ci(0, -82, 14, PALETTE.gold);
        });
      }
    }, 0, s);
  }

  /** Animated checkbox row card for checklist scene. */
  function checklistRow(K, x, y, w, h, label, sub, enterP, checkP) {
    if (enterP <= 0) return;
    const { c, at, rr, pa, txFit, PALETTE } = K;
    at(x, y + (1 - K.out(enterP)) * 34, () => {
      c.globalAlpha *= K.cl(enterP * 2.5);
      rr(0, 8, w, h, 20, 'rgba(0,0,0,.16)');
      rr(0, 0, w, h, 20, PALETTE.paper);
      // Checkbox box
      const bx = 26;
      const boxSz = Math.min(64, h - 32);
      const by = (h - boxSz) / 2;
      rr(bx, by, boxSz, boxSz, 14, checkP > 0 ? PALETTE.green : '#E5E7EB', checkP > 0 ? PALETTE.greenDark : '#9CA3AF', 4);
      if (checkP > 0) {
        const k = K.back(K.cl(checkP));
        at(bx + boxSz / 2, by + boxSz / 2, () => {
          pa('M-16 0 L-4 14 L18 -14', null, PALETTE.white, 8);
        }, 0, k);
      }
      const txX = bx + boxSz + 26;
      const availW = w - txX - 28;
      if (sub) {
        txFit(label, txX, h * 0.44, K.isVert ? Math.min(46, h * 0.34) : Math.min(38, h * 0.34), PALETTE.ink, availW, 'left', 'Rama', K.isVert ? 34 : 22, true);
        txFit(sub, txX, h * 0.78, K.isVert ? Math.min(34, h * 0.24) : Math.min(26, h * 0.23), PALETTE.tealDark, availW, 'left', 'Noto', K.isVert ? 30 : 18);
      } else {
        txFit(label, txX, h * 0.62, K.isVert ? Math.min(48, h * 0.36) : Math.min(40, h * 0.36), PALETTE.ink, availW, 'left', 'Rama', K.isVert ? 34 : 22, true);
      }
    });
  }

  /** Pulsing giant question mark burst. */
  function questionMarkBurst(K, x, y, s, t, color = '#FFC22E') {
    const { at, ci, tx, PALETTE } = K;
    const pulse = 1 + Math.sin(t * 4.2) * 0.05;
    const wobble = Math.sin(t * 2.7) * 0.06;
    at(x, y, () => {
      // Orbiting dots
      for (let i = 0; i < 8; i++) {
        const ang = i * (Math.PI / 4) + t * 0.55;
        const dist = 148 + Math.sin(t * 3 + i) * 14;
        ci(Math.cos(ang) * dist, Math.sin(ang) * dist, 10 + (i % 2) * 6, 'rgba(255,255,255,.35)');
      }
      ci(0, 12, 122, 'rgba(0,0,0,.22)');
      ci(0, 0, 122, color, PALETTE.white, 10);
      tx('?', 0, 56, 175, PALETTE.brown, 'center', 'Noto');
    }, wobble, s * pulse);
  }

  /** Original animated share icon badge for non-question endings. */
  function shareIconBurst(K, x, y, s, t, color = '#FFFFFF') {
    const { at, ci, pa, PALETTE } = K;
    const pulse = 1 + Math.sin(t * 3.2) * 0.04;
    at(x, y, () => {
      for (let i = 0; i < 8; i++) {
        const ang = i * (Math.PI / 4) + t * 0.45;
        const dist = 148 + Math.sin(t * 2.4 + i) * 10;
        ci(Math.cos(ang) * dist, Math.sin(ang) * dist, 9 + (i % 2) * 5, 'rgba(255,255,255,.32)');
      }
      ci(0, 12, 122, 'rgba(0,0,0,.22)');
      ci(0, 0, 122, color, PALETTE.white, 10);
      // Clean geometric share-node glyph (3 dots + 2 connector lines)
      pa('M-34 0 L32 -36 M-34 0 L32 36', null, PALETTE.tealDark, 14);
      ci(-34, 0, 20, PALETTE.crimson);
      ci(32, -36, 20, PALETTE.tealDark);
      ci(32, 36, 20, PALETTE.tealDark);
    }, 0, s * pulse);
  }

  root.PP_PROPS = {
    coin,
    truck,
    speechBubble,
    drawCentredText,
    gavel,
    scalesOfJustice,
    documentPage,
    magnifyingGlass,
    stampMark,
    smartphone,
    shieldIcon,
    receiptBill,
    abstractRegionMap,
    checklistRow,
    questionMarkBurst,
    shareIconBurst
  };
})(window);
