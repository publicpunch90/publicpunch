/* Original vector characters matching the kit's exact proportions, colors, and flat-vector line style.
 * Includes the original grandmother plus ONE unified adjustable character (age, gender, clothes,
 * hair, props, mood, talk, wave) used for farmer, officer, shopkeeper, student, and homemaker.
 * No real people, no logos, no copyrighted characters.
 */
(function (root) {
  'use strict';

  /** Original grandmother character from animation kit (exact geometry & palette).
   * opts: { mood: 1 | 0 | -1, expression: 'shocked'|'doubtful'|'laughing'|'angry'|'proud', wave: 0|1, talk: 0|1, sari, bor }
   */
  function granny(K, x, y, s, t, o = {}) {
    const { c, PI, at, rr, ci, el, pa, PALETTE } = K;
    const expr = String(o.expression || '').toLowerCase();
    const m = o.mood ?? (expr === 'angry' || expr === 'doubtful' || expr === 'sad' || expr === 'worried' ? -1 : 1);
    // Breathing keeps her alive even when she is not speaking.
    const breath = Math.sin(t * 2.6) * 3;
    const bob = breath + (expr === 'laughing' ? Math.sin(t * 14) * 5 : (expr === 'shocked' ? Math.sin(t * 18) * 2 : 0));
    const sway = Math.sin(t * 2.2) * (expr === 'sad' ? 0.008 : 0.02) + (expr === 'proud' ? -0.025 : 0);
    const wave = o.wave && expr !== 'sad' ? Math.sin(t * 9) * 0.28 : (expr === 'angry' ? Math.sin(t * 7) * 0.08 : 0);
    const blinking = (t % 2.9) < 0.11;
    const blink = expr === 'laughing' ? 0.35 : (blinking ? 0.12 : (expr === 'proud' ? 0.95 : 1));
    const talkOpen = o.talk ? Math.abs(Math.sin(t * 14)) * 10 : 0;
    const sari = o.sari || PALETTE.pink;
    const bor = o.bor || PALETTE.gold;
    const sk = o.skin || PALETTE.skin;
    const headTilt = expr === 'doubtful' ? 0.1 : (expr === 'proud' ? -0.05 : (expr === 'sad' ? 0.04 : 0));

    at(x, y + bob, () => {
      // Subtle dignified aura for proud
      if (expr === 'proud') {
        ci(0, -320, 225, 'rgba(255,194,46,.16)');
      }
      el(0, 6 - bob, 170, 20, 'rgba(0,0,0,.22)');
      at(0, 0, () => {
        pa('M-95 0 C-120 -190 -92 -330 -62 -385 L62 -385 C92 -330 120 -190 95 0 Z', sari);
        pa('M-101 -38 L101 -38 L96 0 L-95 0 Z', bor);
        for (let i = -2; i < 3; i++) {
          pa(`M${i * 17} -215 L${i * 25} -42`, null, 'rgba(0,0,0,.14)', 5);
        }
        pa('M-66 -300 C-126 -270 -132 -200 -104 -160', null, sk, 32);
        pa('M-104 -160 L-140 0', null, PALETTE.cane, 13);
        pa('M-104 -160 C-98 -196 -128 -200 -132 -176', null, PALETTE.cane, 13);
        ci(-105, -163, 19, sk);
        pa('M-62 -385 C-30 -300 40 -230 104 -190 L112 -120 C30 -170 -70 -260 -84 -330 Z', 'rgba(0,0,0,.13)');
        pa('M-60 -388 C-20 -310 40 -250 100 -216 L104 -176 C30 -215 -54 -290 -76 -350 Z', bor);
        at(64, -335, () => {
          if (o.wave || expr === 'shocked') {
            pa('M0 0 C46 10 74 -34 84 -92', null, sk, 32);
            ci(85, -100, 24, sk);
          } else if (expr === 'angry') {
            // Dignified raised advising finger
            pa('M0 0 C54 -4 80 -46 82 -102', null, sk, 32);
            rr(74, -142, 16, 44, 8, sk);
            ci(82, -102, 20, sk);
          } else {
            pa('M0 0 C54 34 62 84 40 128', null, sk, 32);
            ci(39, 131, 20, sk);
          }
        }, wave);
        rr(-22, -425, 44, 60, 12, PALETTE.skinShade);
        at(0, -480, () => {
          ci(66, -22, 38, PALETTE.hairGrey);
          ci(0, -8, 82, PALETTE.hairGrey);
          el(0, 8, 70, 74, sk);
          pa('M-72 -8 C-56 -66 -8 -72 0 -62 C8 -72 56 -66 72 -8 C48 -40 18 -50 0 -50 C-18 -50 -48 -40 -72 -8Z', PALETTE.hairGrey);
          ci(0, -24, 7, PALETTE.bindi);
          for (const e of [-28, 28]) {
            c.beginPath();
            c.arc(e, 6, expr === 'shocked' ? 24 : 22, 0, PI * 2);
            c.fillStyle = 'rgba(255,255,255,.88)';
            c.fill();
            c.lineWidth = 5;
            c.strokeStyle = PALETTE.glasses;
            c.stroke();
            const pxOff = expr === 'doubtful' ? 6 : 0;
            const pyOff = expr === 'proud' ? -2 : 0;
            if (expr === 'laughing') {
              pa(`M${e - 10} 8 Q${e} -2 ${e + 10} 8`, null, PALETTE.ink, 5.5);
            } else {
              el(e + pxOff, 8 + pyOff, expr === 'shocked' ? 8.5 : 7, (expr === 'shocked' ? 10 : 8) * blink, PALETTE.ink);
            }
            // Expressive eyebrows (dignified & unmistakable)
            if (expr === 'shocked') {
              pa(`M${e - 16} -34 Q${e} -44 ${e + 16} -34`, null, PALETTE.browGrey, 6);
            } else if (expr === 'doubtful') {
              const lift = e < 0 ? 0 : -11;
              pa(`M${e - 15} ${-24 + lift} L${e + 15} ${-26 - lift * 0.35}`, null, PALETTE.browGrey, 6.5);
            } else if (expr === 'angry') {
              pa(`M${e - 15} ${e < 0 ? -30 : -18} L${e + 15} ${e < 0 ? -18 : -30}`, null, PALETTE.browGrey, 7);
            } else if (expr === 'proud') {
              pa(`M${e - 14} -26 Q${e} -34 ${e + 14} -26`, null, PALETTE.browGrey, 6);
            } else {
              pa(`M${e - 14} ${-24 - (m < 0 ? (e < 0 ? -4 : 6) : 0)} L${e + 14} ${-24 - (m < 0 ? (e < 0 ? 6 : -4) : 0)}`, null, PALETTE.browGrey, 6);
            }
          }
          pa('M-6 6 L6 6', null, PALETTE.glasses, 5);
          pa('M0 18 C-7 30 -2 34 6 32', null, '#7F4725', 5);
          if (talkOpen > 2) {
            el(0, 46, 18, 6 + talkOpen * 0.7, PALETTE.mouth);
          } else if (expr === 'shocked') {
            el(0, 48, 12, 16, PALETTE.mouth);
            el(0, 50, 7, 9, '#C94B4B');
          } else if (expr === 'laughing') {
            pa('M-28 40 C-18 70 18 70 28 40 Z', PALETTE.mouth);
            pa('M-22 44 L22 44', null, '#FFFFFF', 5);
          } else if (expr === 'doubtful') {
            pa('M-20 50 Q0 46 22 42', null, PALETTE.mouth, 7);
          } else if (expr === 'angry') {
            pa('M-22 54 L22 54', null, PALETTE.mouth, 7.5);
          } else if (expr === 'proud') {
            pa('M-24 44 C-10 60 10 60 24 44', null, PALETTE.mouth, 7);
          } else if (m === 0) {
            pa('M-22 48 L22 48', null, PALETTE.mouth, 7);
          } else {
            pa(m > 0 ? 'M-26 44 C-12 62 12 62 26 44' : 'M-22 56 C-10 42 10 42 22 56', null, PALETTE.mouth, 7);
          }
          ci(-70, 22, 7, PALETTE.gold);
          ci(70, 22, 7, PALETTE.gold);
        }, sway * 2 + headTilt);
      }, sway);
    }, 0, s);
  }

  /** Original minimalist crowd/grid person figure from animation kit. */
  function person(K, x, y, s, f) {
    K.at(x, y, () => {
      K.ci(0, -46, 17, f);
      K.pa('M-26 22 C-26 -30 26 -30 26 22 Z', f);
    }, 0, s);
  }

  /** Unified adjustable character matching the grandmother's exact proportions, line style, and detail.
   * Config:
   *  - age: 'young' | 'adult' | 'senior'
   *  - gender: 'female' | 'male'
   *  - mood: 1 (happy) | 0 (calm) | -1 (worried)
   *  - wave: boolean/0/1
   *  - talk: boolean/0/1
   *  - skin: hex color
   *  - clothes: { style: 'sari'|'kurta'|'uniform'|'shirt'|'apron', primary, accent, bottom }
   *  - hair: { style: 'bun'|'braid'|'short'|'turban'|'parted', color }
   *  - props: string[] ('glasses','cane','notebook','folder','badge','bag','towel','bindi','earrings','moustache')
   */
  function drawCharacter(K, x, y, s, t, cfg = {}) {
    const { c, PI, at, rr, ci, el, pa, PALETTE } = K;
    const age = cfg.age || 'adult';
    const gender = cfg.gender || 'male';
    const mood = cfg.mood ?? 1;
    const wave = cfg.wave ? Math.sin(t * 9) * 0.28 : 0;
    const talkOpen = cfg.talk ? Math.abs(Math.sin(t * 14 + 0.6)) * 11 : 0;
    const sway = Math.sin(t * 2.15 + (cfg.phase || 0)) * 0.02;
    const blink = ((t + (cfg.phase || 0)) % 2.8) < 0.12 ? 0.1 : 1;

    const sk = cfg.skin || (age === 'senior' ? PALETTE.skin : '#B27147');
    const skShade = '#8F5531';
    const clothes = cfg.clothes || {};
    const cStyle = clothes.style || (gender === 'female' ? 'sari' : 'kurta');
    const primary = clothes.primary || PALETTE.teal;
    const accent = clothes.accent || PALETTE.gold;
    const bottom = clothes.bottom || PALETTE.road;

    const hair = cfg.hair || {};
    const hStyle = hair.style || (gender === 'female' ? 'bun' : 'short');
    const hColor = hair.color || (age === 'senior' ? PALETTE.hairGrey : '#241B17');
    const browColor = age === 'senior' ? PALETTE.browGrey : '#241B17';

    const props = new Set(Array.isArray(cfg.props) ? cfg.props : []);
    const headScale = age === 'young' ? 1.05 : 1.0;

    at(x, y, () => {
      // Ground shadow matching granny
      el(0, 6, cStyle === 'sari' ? 168 : 138, 20, 'rgba(0,0,0,.22)');

      at(0, 0, () => {
        // ---- BODY / CLOTHES ----
        if (cStyle === 'sari') {
          pa('M-95 0 C-118 -190 -90 -330 -62 -385 L62 -385 C90 -330 118 -190 95 0 Z', primary);
          pa('M-100 -38 L100 -38 L95 0 L-95 0 Z', accent);
          for (let i = -2; i < 3; i++) {
            pa(`M${i * 17} -215 L${i * 24} -42`, null, 'rgba(0,0,0,.14)', 5);
          }
          // Pallu drape
          pa('M-62 -385 C-30 -300 40 -230 104 -190 L110 -122 C30 -170 -70 -260 -84 -330 Z', 'rgba(0,0,0,.12)');
          pa('M-60 -388 C-20 -310 40 -250 98 -216 L102 -176 C30 -215 -54 -290 -76 -350 Z', accent);
        } else {
          // Legs / trousers or dhoti
          if (cStyle === 'kurta' && clothes.dhoti) {
            pa('M-76 -190 L76 -190 L88 0 L-88 0 Z', bottom, 'rgba(58,18,0,.22)', 5);
            pa('M-84 -24 L84 -24 L88 0 L-88 0 Z', accent);
            pa('M0 -180 L0 -10', null, 'rgba(58,18,0,.16)', 5);
          } else {
            rr(-56, -168, 44, 168, 14, bottom);
            rr(12, -168, 44, 168, 14, bottom);
            el(-36, -3, 30, 12, '#1E222B');
            el(36, -3, 30, 12, '#1E222B');
          }

          // Upper garment matching granny shoulder/torso width
          const hemY = cStyle === 'kurta' ? -125 : -156;
          pa(`M-84 ${hemY} L-78 -356 C-76 -384 -52 -390 0 -390 C52 -390 76 -384 78 -356 L84 ${hemY} Z`, primary);

          if (cStyle === 'apron') {
            // Shopkeeper apron over shirt
            rr(-58, -328, 116, 198, 16, accent);
            pa('M-40 -384 L-40 -326 M40 -384 L40 -326', null, accent, 10);
            rr(-34, -238, 68, 44, 10, 'rgba(0,0,0,.12)');
          } else if (cStyle === 'uniform') {
            // Belt, buttons, pocket flap
            rr(-84, -196, 168, 22, 6, '#3B281B');
            rr(-18, -200, 36, 30, 6, PALETTE.gold);
            pa('M-26 -388 L0 -344 L26 -388', null, '#FFFFFF', 7);
            rr(20, -330, 42, 34, 6, 'rgba(0,0,0,.14)');
            rr(20, -330, 42, 10, 4, 'rgba(255,255,255,.28)');
          } else if (cStyle === 'shirt') {
            pa('M-26 -388 L0 -344 L26 -388', null, 'rgba(255,255,255,.78)', 7);
            if (accent) {
              // Backpack straps for student or accent collar stripe
              if (props.has('bag')) {
                pa('M-52 -384 L-58 -190 M52 -384 L58 -190', null, accent, 14);
              } else {
                pa('M0 -342 L0 -170', null, accent, 8);
              }
            }
          } else {
            // Kurta placket
            pa('M-24 -388 L0 -346 L24 -388', null, 'rgba(255,255,255,.4)', 6);
            pa('M0 -346 L0 -252', null, accent, 6);
          }

          // Shoulder towel for farmer
          if (props.has('towel')) {
            pa('M-76 -388 C-56 -340 -42 -260 -46 -170 L-10 -170 C-6 -260 -20 -340 -44 -388 Z', accent);
            pa('M-46 -200 L-10 -200', null, PALETTE.crimson, 7);
          }

          // Officer badge
          if (props.has('badge')) {
            rr(-56, -334, 34, 24, 6, PALETTE.gold);
            ci(-39, -322, 6, PALETTE.crimsonDark);
          }
        }

        // ---- LEFT ARM & LEFT-HAND PROPS ----
        const hasFolder = props.has('folder');
        const hasNotebook = props.has('notebook');
        const hasCane = props.has('cane');
        pa('M-68 -305 C-122 -274 -128 -206 -102 -164', null, sk, 30);
        if (hasCane) {
          pa('M-104 -160 L-138 0', null, PALETTE.cane, 13);
          pa('M-104 -160 C-98 -196 -128 -200 -132 -176', null, PALETTE.cane, 13);
        }
        ci(-103, -166, 18, sk);
        if (hasFolder) {
          at(-116, -210, () => {
            rr(-44, -56, 88, 112, 10, '#E09200');
            rr(-38, -50, 76, 100, 8, PALETTE.cream);
            rr(-24, -26, 48, 8, 4, PALETTE.tealDark);
            rr(-24, -8, 40, 8, 4, 'rgba(0,0,0,.22)');
          }, -0.14);
        } else if (hasNotebook) {
          at(-112, -206, () => {
            rr(-38, -52, 76, 104, 10, PALETTE.crimson);
            rr(-30, -44, 60, 88, 6, PALETTE.paper);
            rr(-20, -24, 40, 7, 3, PALETTE.teal);
            rr(-20, -6, 36, 7, 3, 'rgba(0,0,0,.2)');
          }, -0.12);
        }

        // ---- RIGHT ARM (waving or resting) ----
        at(66, -335, () => {
          if (cfg.wave) {
            pa('M0 0 C46 10 74 -34 84 -92', null, sk, 30);
            ci(85, -100, 22, sk);
          } else {
            pa('M0 0 C50 34 58 84 38 128', null, sk, 30);
            ci(37, 131, 19, sk);
          }
        }, wave);

        // ---- NECK ----
        rr(-22, -425, 44, 60, 12, skShade);

        // ---- HEAD ----
        at(0, -480, () => {
          // Hair behind head
          if (hStyle === 'bun') {
            ci(64, -20, 36, hColor);
            ci(0, -8, 80, hColor);
          } else if (hStyle === 'braid') {
            ci(0, -8, 80, hColor);
            rr(38, 12, 26, 118, 13, hColor);
            ci(51, 132, 14, accent);
          } else if (hStyle === 'turban') {
            ci(0, -24, 86, hair.turbanColor || PALETTE.cream);
          } else {
            ci(0, -14, 78, hColor);
          }

          // Face oval matching granny
          el(0, 8, 70, 74, sk);

          // Hair front / headwear
          if (hStyle === 'turban') {
            pa('M-84 -10 C-78 -78 -36 -108 0 -108 C36 -108 78 -78 84 -10 C56 -36 24 -46 0 -46 C-24 -46 -56 -36 -84 -10 Z', hair.turbanColor || PALETTE.cream);
            pa('M-76 -30 Q0 -76 76 -30', null, 'rgba(0,0,0,.12)', 7);
            pa('M-64 -58 Q0 -96 64 -58', null, accent, 8);
          } else if (hStyle === 'parted' || hStyle === 'short') {
            pa('M-72 -8 C-60 -70 -16 -76 8 -70 C48 -68 68 -42 72 -8 C46 -42 12 -48 -18 -46 C-42 -44 -60 -28 -72 -8 Z', hColor);
          } else {
            pa('M-72 -8 C-56 -66 -8 -72 0 -62 C8 -72 56 -66 72 -8 C48 -40 18 -50 0 -50 C-18 -50 -48 -40 -72 -8Z', hColor);
          }

          // Bindi
          if (props.has('bindi')) ci(0, -24, 7, PALETTE.bindi);

          // Eyes + optional glasses
          for (const e of [-28, 28]) {
            if (props.has('glasses')) {
              c.beginPath();
              c.arc(e, 6, 22, 0, PI * 2);
              c.fillStyle = 'rgba(255,255,255,.88)';
              c.fill();
              c.lineWidth = 5;
              c.strokeStyle = PALETTE.glasses;
              c.stroke();
            }
            el(e, 8, 7, 8 * blink, PALETTE.ink);
            const browTilt = mood < 0 ? (e < 0 ? -5 : 6) : mood === 0 ? 0 : 0;
            pa(`M${e - 14} ${-24 - browTilt} L${e + 14} ${-24 + browTilt}`, null, browColor, 6);
          }
          if (props.has('glasses')) {
            pa('M-6 6 L6 6', null, PALETTE.glasses, 5);
          }

          // Nose
          pa('M0 18 C-7 30 -2 34 6 32', null, '#7F4725', 5);

          // Optional moustache
          if (props.has('moustache')) {
            pa('M-24 38 Q0 28 24 38', null, hColor, 6);
          }

          // Mouth (talk / happy / neutral / worried)
          if (talkOpen > 2.2) {
            el(0, 48, 17, 5 + talkOpen * 0.65, PALETTE.mouth);
          } else if (mood === 0) {
            pa('M-20 48 L20 48', null, PALETTE.mouth, 6.5);
          } else {
            pa(mood > 0 ? 'M-26 44 C-12 62 12 62 26 44' : 'M-22 56 C-10 42 10 42 22 56', null, PALETTE.mouth, 7);
          }

          // Earrings
          if (props.has('earrings')) {
            ci(-70, 22, 7, PALETTE.gold);
            ci(70, 22, 7, PALETTE.gold);
          }
        }, sway * 2, headScale);
      }, sway);
    }, 0, s);
  }

  // Named role presets built strictly on top of drawCharacter
  const PRESETS = {
    farmer: (o = {}) => ({
      age: o.age || 'adult',
      gender: 'male',
      clothes: { style: 'kurta', primary: o.primary || '#15803D', accent: '#FFC22E', bottom: '#FFF3D0', dhoti: true },
      hair: { style: 'turban', turbanColor: '#FFF3D0', color: '#241B17' },
      props: ['towel', 'moustache'],
      mood: o.mood ?? 1,
      wave: o.wave,
      talk: o.talk
    }),
    officer: (o = {}) => ({
      age: o.age || 'adult',
      gender: o.gender || 'male',
      clothes: { style: 'uniform', primary: o.primary || '#1E356B', accent: '#FFC22E', bottom: '#152242' },
      hair: { style: 'parted', color: '#1F1B18' },
      props: ['glasses', 'badge', 'folder', ...(o.gender === 'female' ? ['bindi'] : ['moustache'])],
      mood: o.mood ?? 0,
      wave: o.wave,
      talk: o.talk
    }),
    shopkeeper: (o = {}) => ({
      age: o.age || 'adult',
      gender: 'male',
      clothes: { style: 'apron', primary: o.primary || '#0B8F9C', accent: '#FFC22E', bottom: '#2F3440' },
      hair: { style: 'short', color: '#241B17' },
      props: ['notebook', 'moustache'],
      mood: o.mood ?? 1,
      wave: o.wave,
      talk: o.talk
    }),
    student: (o = {}) => ({
      age: 'young',
      gender: o.gender || 'female',
      clothes: { style: 'shirt', primary: o.primary || '#FF7A1A', accent: '#1E356B', bottom: '#2F3440' },
      hair: { style: o.gender === 'male' ? 'short' : 'braid', color: '#1E1815' },
      props: ['bag', 'notebook', ...(o.gender === 'male' ? [] : ['bindi', 'earrings'])],
      mood: o.mood ?? 1,
      wave: o.wave,
      talk: o.talk
    }),
    homemaker: (o = {}) => ({
      age: o.age || 'adult',
      gender: 'female',
      clothes: { style: 'sari', primary: o.primary || '#0B8F9C', accent: '#FFC22E' },
      hair: { style: 'bun', color: '#231A16' },
      props: ['bindi', 'earrings'],
      mood: o.mood ?? 1,
      wave: o.wave,
      talk: o.talk
    })
  };

  function roleCharacter(K, role, x, y, s, t, o = {}) {
    if (role === 'granny' || role === 'grandmother') {
      return granny(K, x, y, s, t, o);
    }
    if (role === 'shadow_caller' || role === 'scammer') {
      return shadowCaller(K, x, y, s, t);
    }
    const presetFn = PRESETS[role] || PRESETS.homemaker;
    return drawCharacter(K, x, y, s, t, { ...presetFn(o), ...(o.override || {}) });
  }

  /** Original citizen helper preserved for compatibility. */
  function citizen(K, x, y, s, t, o = {}) {
    return drawCharacter(K, x, y, s, t, {
      age: o.age || 'adult',
      gender: o.gender || 'male',
      clothes: { style: 'kurta', primary: o.shirt || K.PALETTE.teal, accent: K.PALETTE.gold, bottom: o.pants || K.PALETTE.road },
      hair: { style: 'short', color: '#231A16' },
      props: ['moustache'],
      mood: o.mood ?? 1,
      wave: o.wave,
      talk: o.talk
    });
  }

  /** Original generic silhouetted caller/scammer icon (stylized, non-identifiable). */
  function shadowCaller(K, x, y, s, t) {
    const { at, ci, pa, el } = K;
    const pulse = 1 + Math.sin(t * 5.2) * 0.03;
    at(x, y, () => {
      ci(0, 0, 118 * pulse, 'rgba(0,0,0,.28)');
      ci(0, 0, 96, '#23131A');
      pa('M-64 78 C-62 12 -32 -12 0 -12 C32 -12 62 12 64 78 Z', '#0E0A14');
      pa('M-40 -10 C-42 -58 -24 -78 0 -78 C24 -78 42 -58 40 -10 C22 4 -22 4 -40 -10 Z', '#0E0A14');
      el(-14, -30, 8, 4.5, '#FFC22E');
      el(14, -30, 8, 4.5, '#FFC22E');
    }, 0, s);
  }

  root.PP_CHARS = {
    granny,
    person,
    citizen,
    drawCharacter,
    roleCharacter,
    shadowCaller,
    PRESET_NAMES: Object.keys(PRESETS),
    PRESETS
  };
})(window);
