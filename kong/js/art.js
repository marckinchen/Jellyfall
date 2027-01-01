/* HD artwork. Every sprite is drawn here as vectors (1 unit = 1 arcade pixel) and baked into one texture atlas.
   Each picture is drawn around its anchor: 0,0 is the point the renderer places, usually between the feet. */
(function (root) {
'use strict';
const M = 2.5, SIZE_W = 2048, SIZE_H = 4096; // glow margin (arcade px), atlas size
let S = 8; // pixels per arcade pixel; Kong is big, so he gets 6

root.buildAtlas = function () {
  const cv = document.createElement('canvas'); cv.width = SIZE_W; cv.height = SIZE_H;
  const g = cv.getContext('2d'), map = {}; let cx = 2, cy = 2, rowH = 0;

  // box = [left, top, right, bottom] around the anchor
  function def(key, box, draw) {
    const [l, t, r, b] = box, w = r - l + 2 * M, h = b - t + 2 * M, pw = Math.ceil(w * S), ph = Math.ceil(h * S);
    if (cx + pw + 2 > SIZE_W) { cx = 2; cy += rowH + 2; rowH = 0; }
    if (cy + ph > SIZE_H) throw new Error('atlas full at ' + key);
    g.save(); g.beginPath(); g.rect(cx, cy, pw, ph); g.clip(); g.translate(cx + (M - l) * S, cy + (M - t) * S); g.scale(S, S); g.lineJoin = g.lineCap = 'round'; draw(g); g.restore();
    map[key] = { x: cx, y: cy, pw, ph, w: pw / S, h: ph / S, ax: M - l, ay: M - t };
    cx += pw + 2; if (ph > rowH) rowH = ph;
  }

  // ---- drawing helpers ----
  const lg = (x0, y0, x1, y1, ...st) => { const q = g.createLinearGradient(x0, y0, x1, y1); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
  const rg = (x, y, r, ...st) => { const q = g.createRadialGradient(x, y, 0, x, y, r); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
  const glow = (col, r, f) => { g.save(); g.shadowColor = col; g.shadowBlur = r * S; f(); g.restore(); };
  const ell = (x, y, rx, ry, fill, stroke, lw, rot) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || .2; g.stroke(); } };
  const line = (pts, col, lw) => { g.beginPath(); pts.forEach((p, i) => p.length === 2 ? (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])) : g.quadraticCurveTo(p[0], p[1], p[2], p[3])); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
  const poly = (pts, fill, stroke, lw) => { g.beginPath(); pts.forEach((p, i) => p.length === 2 ? (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])) : g.quadraticCurveTo(p[0], p[1], p[2], p[3])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || .2; g.stroke(); } };
  const rr = (x, y, w, h, r, fill, stroke, lw) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || .2; g.stroke(); } };

  // One solid, glossy shape from overlapping pieces. A piece is a limb [x0,y0,r0, x1,y1,r1], an ellipse [x,y,rx,ry,(turn)] or {pts:[...]}.
  const piece = q => {
    const p = new Path2D();
    if (q.pts) { q.pts.forEach((a, i) => a.length === 2 ? (i ? p.lineTo(a[0], a[1]) : p.moveTo(a[0], a[1])) : p.quadraticCurveTo(a[0], a[1], a[2], a[3])); p.closePath(); return p; }
    if (q.length < 6) { p.ellipse(q[0], q[1], q[2], q[3], q[4] || 0, 0, 2 * Math.PI); return p; }
    const [x0, y0, r0, x1, y1, r1] = q, d = Math.hypot(x1 - x0, y1 - y0); if (d <= Math.abs(r0 - r1) + .01) { const k = r0 > r1; p.arc(k ? x0 : x1, k ? y0 : y1, Math.max(r0, r1), 0, 2 * Math.PI); return p; }
    const a = Math.atan2(y1 - y0, x1 - x0), b = Math.acos((r0 - r1) / d); p.arc(x0, y0, r0, a + b, a - b + 2 * Math.PI); p.arc(x1, y1, r1, a - b, a + b); p.closePath(); return p;
  };
  function form(parts, o) { // o: fill (top to bottom), y [top, bottom], edge, ew, glow, shine
    const ps = parts.map(piece), ew = o.ew === undefined ? .3 : o.ew;
    if (ew) { const rim = () => { g.strokeStyle = o.edge; g.lineWidth = 2 * ew; for (const p of ps) g.stroke(p); }; if (o.glow) glow(o.glowCol || o.edge, o.glow, rim); else rim(); }
    g.fillStyle = lg(0, o.y[0], 0, o.y[1], ...o.fill); for (const p of ps) g.fill(p);
    const sh = o.shine === undefined ? 1 : o.shine; if (!sh) return;
    parts.forEach((q, i) => { if (q.pts) return; g.save(); g.clip(ps[i]);
      if (q.length < 6) { const r = Math.max(q[2], q[3]); g.fillStyle = rg(q[0] - q[2] * .32, q[1] - q[3] * .42, r, `rgba(255,255,255,${.42 * sh})`, `rgba(255,235,210,${.14 * sh})`, 'rgba(255,255,255,0)'); g.fillRect(q[0] - r * 2, q[1] - r * 2, r * 4, r * 4); }
      else { const [x0, y0, r0, x1, y1, r1] = q, l = (r0 + r1) / 2; line([[x0 - r0 * .34, y0 - r0 * .4], [x1 - r1 * .34, y1 - r1 * .4]], `rgba(255,225,200,${.16 * sh})`, l * .95); line([[x0 - r0 * .4, y0 - r0 * .48], [x1 - r1 * .4, y1 - r1 * .48]], `rgba(255,255,255,${.2 * sh})`, l * .36); }
      g.restore(); });
  }
  const mix = (a, b, k) => a + (b - a) * k, TAU = 2 * Math.PI;

  // ---- generic pieces ----
  def('white', [0, 0, 2, 2], () => { g.fillStyle = '#fff'; g.fillRect(-4, -4, 12, 12); });
  def('glow', [-8, -8, 8, 8], () => { g.fillStyle = rg(0, 0, 10, 'rgba(255,255,255,1)', 'rgba(255,255,255,.42)', 'rgba(255,255,255,.14)', 'rgba(255,255,255,.04)', 'rgba(255,255,255,0)'); g.fillRect(-12, -12, 24, 24); });
  def('spark', [-2, -2, 2, 2], () => { g.fillStyle = rg(0, 0, 2.4, '#fff', 'rgba(255,255,255,.9)', 'rgba(255,255,255,.25)', 'rgba(255,255,255,0)'); g.fillRect(-5, -5, 10, 10); });
  def('ring', [-6, -6, 6, 6], () => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 8); for (const [a, b] of [[0, 0], [.72, 0], [.88, .85], [.94, .3], [1, 0]]) q.addColorStop(a, `rgba(255,255,255,${b})`); g.fillStyle = q; g.fillRect(-9, -9, 18, 18); });
  def('shade', [-8, -2, 8, 2], () => { g.save(); g.scale(1, .25); g.fillStyle = rg(0, 0, 10, 'rgba(255,255,255,1)', 'rgba(255,255,255,.7)', 'rgba(255,255,255,.2)', 'rgba(255,255,255,0)'); g.fillRect(-12, -12, 24, 24); g.restore(); });

  // =====================================================================
  //  KONG. Deep red with hot orange edges and a tan face, like the original. 0,0 is between his feet.
  // =====================================================================
  S = 6;
  const FUR = ['#e23c1e', '#bd1007', '#7c0506', '#3c0207'], RIM = '#ff8b2e', TAN = ['#fff2cc', '#ffcb78', '#e08a34'];
  const fur = (p, y0, y1, o) => form(p, Object.assign({ fill: FUR, y: [y0, y1], edge: RIM, ew: .34, shine: .55 }, o));
  const tan = (p, y0, y1, o) => form(p, Object.assign({ fill: TAN, y: [y0, y1], edge: '#a8470e', ew: .2, shine: .9 }, o));
  const fist = (x, y, r, s) => { tan([[x, y, r, r * .92]], y - r, y + r, { edge: RIM, ew: .28 }); for (let i = -1; i < 2; i++) line([[x + i * r * .42 - s * .2, y - r * .1], [x + i * r * .46, y + r * .55]], 'rgba(150,64,14,.75)', .28); };
  const foot = (x, s, y = 0) => { tan([{ pts: [[x - s * 4.2, y - 1.6], [x - s * 3, y - 3.6, x, y - 3.2], [x + s * 4.4, y - 2.9, x + s * 5.6, y - 1.5], [x + s * 6, y, x + s * 4.6, y], [x - s * 3.6, y], [x - s * 4.6, y, x - s * 4.2, y - 1.6]] }], y - 3.4, y, { edge: RIM, ew: .26 }); for (const k of [2.1, 3.5, 4.8]) line([[x + s * k, y - 1.5], [x + s * (k + .25), y - .4]], 'rgba(150,64,14,.8)', .26); };

  function face(x, y, o) { // head seen from the front, centred on the brow
    fur([[x, y - .6, 7.3, 6], [x, y - 3.6, 5, 3.4], [x, y + 3, 7.2, 4]], y - 7, y + 7);
    for (const s of [-1, 1]) { tan([[x + s * 7.4, y + .6, 1.7, 2.1]], y - 1.5, y + 3, { edge: RIM, ew: .26 }); ell(x + s * 7.5, y + .7, .8, 1.15, '#a8470e'); }
    tan([[x - 2.55, y - .7, 3.05, 2.7], [x + 2.55, y - .7, 3.05, 2.7]], y - 3.4, y + 3, { ew: 0 });
    tan([[x, y + 4.9, 8, 4.1], [x, y + 2.4, 4.2, 2.4]], y + .4, y + 9, { edge: '#8f3408', ew: .22 });
    poly([[x - 5.9, y - 3.1], [x - 3, y - 3.9, x, y - 1.7], [x + 3, y - 3.9, x + 5.9, y - 3.1], [x + 3.6, y - 1.9, x + .9, y - .2], [x - .9, y - .2], [x - 3.6, y - 1.9, x - 5.9, y - 3.1]], lg(0, y - 4, 0, y, '#c4200c', '#6b0606')); // heavy brow
    for (const s of [-1, 1]) {
      if (o.dizzy) { const big = s > 0, r = big ? 2.2 : 1.35; ell(x + s * 2.4, y - .1, r, r * 1.05, '#fff', '#8f3408', .2); ell(x + s * 2.4 + (big ? .6 : -.2), y - .1 + (o.dizzy > 1 ? .7 : -.5), .62, .7, '#1a0206'); }
      else { ell(x + s * 2.2, y + .1, 1.35, 1.3, '#fff', '#8f3408', .18); ell(x + s * 1.85 + (o.look || 0), y + .3, .62, .78, '#1a0206'); ell(x + s * 1.65 + (o.look || 0), y - .02, .22, .22, '#fff'); poly([[x + s * .5, y - .5], [x + s * 3.8, y - 1.7], [x + s * 4, y - 2.6], [x + s * .5, y - 1.5]], '#7a0808'); }
      ell(x + s * .95, y + 2.5, .55, .42, '#6b1c05', null, 0, s * .4);
    }
    if (o.mouth) { const w = 5.7, h = o.mouth > 1 ? 4.4 : 3.2, t = y + 4.9 - (h - 3.2) * .3; rr(x - w, t - h * .18, w * 2, h, 1.35, '#3a0208', '#8f3408', .22); g.save(); g.beginPath(); g.rect(x - w + .35, t - h * .18 + .25, w * 2 - .7, h - .5); g.clip(); const q = h > 4 ? .36 : .46; for (let i = -3; i < 4; i++) { rr(x + i * 1.56 - .7, t - h * .18 - .3, 1.4, h * q + .25, .25, lg(0, t, 0, t + 2, '#fff', '#e9dcc4')); rr(x + i * 1.56 - .7, t - h * .18 + h * (1 - q), 1.4, h * q + .3, .25, lg(0, t, 0, t + 3, '#fff', '#e0cfae')); } g.restore(); }
    else { line([[x - 5.3, y + 6.3], [x, y + 4.5, x + 5.3, y + 6.3]], '#7a2405', .5); line([[x - 3.6, y + 7.6], [x, y + 6.9, x + 3.6, y + 7.6]], 'rgba(150,64,14,.5)', .24); }
  }
  const belly = (y = 0) => { tan([[0, -8.6 + y, 5.4, 4.6]], -14, -4, { shine: .6 }); tan([[-3.5, -14.6 + y, 3.9, 3.1], [3.5, -14.6 + y, 3.9, 3.1]], -18, -11, { shine: .8 }); ell(-4.2, -13.6 + y, .42, .36, '#a8470e'); ell(4.2, -13.6 + y, .42, .36, '#a8470e'); line([[0, -17 + y], [0, -12 + y]], 'rgba(150,64,14,.6)', .28); line([[-2.6, -9.3 + y], [0, -8.7 + y, 2.6, -9.3 + y]], 'rgba(150,64,14,.45)', .24); ell(0, -6.9 + y, .4, .32, '#a8470e'); };
  const ARMS = { hip: [18.4, -13.8, 11, -8.4], up: [20.2, -22.6, 18.4, -31], hold: [18, -11.6, 9, -3.6], low: [19.4, -13, 20, -4.5] };
  function arm(s, a, lift) { const [ex, ey, hx, hy] = a, y = lift || 0; fur([[11.6 * s, -20 + y, 5.3, ex * s, ey + y, 4.3], [ex * s, ey + y, 4.2, hx * s, hy + y, 3]], -27, -5); fist(hx * s, hy + y, 3, s); }
  const lerpA = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
  function front(o) {
    const b = (o.br || 0) * .35;
    for (const s of [-1, 1]) { const up = s === o.step ? (o.stepK || 0) : 0, x = s * (12 + up * 1.6); fur([[5.5 * s, -8.6, 5.4, 12.4 * s + s * up, -6.4 - up, 4.5], [12.6 * s + s * up, -6.4 - up, 4.2, x, -2.6 - up * 1.6, 3.2]], -14, 0); foot(x + s * 1.4, s, -up * 1.8); }
    fur([[0, -13.4 + b * .4, 10.8, 8.8], [-9, -20 + b, 5.6, 9, -20 + b, 5.6]], -26, -4); belly(b * .5);
    arm(-1, o.L || ARMS.hip, b); arm(1, o.R || ARMS.hip, b); face(0, -25.4 + b * 1.2, o);
  }
  const KBOX = [-25, -38, 25, 1];
  for (let f = 0; f < 4; f++) def('a_fr' + f, KBOX, () => front({ br: Math.sin(f * TAU / 4) }));
  def('a_ro0', KBOX, () => front({ mouth: 1, br: .4 })); def('a_ro1', KBOX, () => front({ mouth: 2, br: 1 }));
  for (let f = 0; f < 4; f++) def('a_bt' + f, KBOX, () => { const k = [.3, .7, 1, 1.05][f]; front({ mouth: 1 + (f > 1), R: lerpA(ARMS.hip, ARMS.up, k), step: 1, stepK: k, br: k }); }); // right fist up; the renderer mirrors it
  def('a_hd0', KBOX, () => front({ L: ARMS.hold, R: ARMS.hold })); def('a_hd1', KBOX, () => front({ L: lerpA(ARMS.hold, ARMS.hip, .12), R: lerpA(ARMS.hold, ARMS.hip, .12), br: .6 }));
  for (let f = 0; f < 2; f++) def('a_fa' + f, [-25, -38, 25, 2], () => { g.translate(0, -32); g.scale(1, -1); front({ mouth: 1, dizzy: f + 1, L: lerpA(ARMS.hip, ARMS.low, .6 + f * .4), R: lerpA(ARMS.hip, ARMS.low, 1 - f * .4) }); });

  // turned to one side (facing left), reaching for a barrel
  for (let f = 0; f < 3; f++) def('a_sd' + f, KBOX, () => {
    const k = f / 2, hx = mix(-15, -19, k), hy = mix(-4, -3, k);
    fur([[3, -9, 5, 1, -5, 4], [1, -5, 3.8, 3.4, -2.4, 3]], -14, 0); foot(2.4, -1);
    fur([[11, -10, 6.2, 15.6, -6, 4.6], [15.6, -6, 4.4, 15, -2.6, 3.2]], -17, 0); foot(13.8, -1);
    fur([[-9, -19, 4.6, -16, -11, 3.9], [-16, -11, 3.7, hx - 3, hy - .5, 2.8]], -24, -4, { fill: ['#c81a0c', '#8e0806', '#4a0308', '#2e0206'] }); fist(hx - 3, hy - .5, 2.7, -1);
    fur([[-4, -18.5, 8.6, 9, -12.4, 7.8], [2, -20, 7.6, 7.6]], -28, -4);
    tan([[1.5, -9.6, 5.2, 2.5, .42]], -13, -6, { shine: .5 });
    const x = mix(-12.6, -14.6, k), y = -23 + k; fur([[x + 1.4, y - .8, 6.8, 6.4], [x + 3.4, y - 3.8, 4.4, 3.2]], y - 8, y + 6);
    tan([[x - 2.4, y - 1, 3.6, 3.1]], y - 4, y + 3, { ew: 0 }); tan([{ pts: [[x - 1, y + .4], [x - 6.4, y - .4, x - 8.2, y + 2.4], [x - 9.2, y + 5.4, x - 6, y + 6.6], [x - 1.6, y + 7.6, x + 1.6, y + 4.6], [x + 1.4, y + 1.6, x - 1, y + .4]] }], y, y + 7, { edge: '#8f3408', ew: .22 });
    poly([[x - 6.2, y - 2], [x - 4, y - 4.4, x + .8, y - 3.4], [x - .6, y - 1.9, x - 5.4, y - .9]], '#8a0a08'); ell(x - 3.6, y - .3, 1.3, 1.25, '#fff', '#8f3408', .18); ell(x - 4.1, y - .1, .6, .75, '#1a0206'); ell(x - 4.3, y - .4, .2, .2, '#fff'); poly([[x - 5.4, y - .9], [x - 1.8, y - 2.2], [x - 1.8, y - 2.9], [x - 5.6, y - 1.6]], '#7a0808');
    ell(x - 7.3, y + 1.7, .5, .4, '#6b1c05'); line([[x - 8, y + 4.6], [x - 5, y + 4.2, x - 1.6, y + 5.2]], '#7a2405', .46); tan([[x + 4.6, y + .4, 1.8, 2.2]], y - 2, y + 3, { edge: RIM, ew: .26 }); ell(x + 4.5, y + .5, .8, 1.2, '#a8470e');
    fur([[-1, -19, 6, -8, -11, 4.8], [-8, -11, 4.6, hx + 2.4, hy, 3.2]], -26, -4); fist(hx + 2, hy + .6, 3.1, -1);
  });

  // climbing, seen from behind; `carry` keeps the right arm wrapped round her
  const back = (k, carry) => {
    const a = Math.sin(k), legs = -a;
    for (const s of [-1, 1]) { const u = s * legs, kx = 13.5 * s, ky = -7.5 - u * 2.4, fx = 8.6 * s, fy = -2.6 - u * 2.6; tan([[fx, fy + 1, 3.6, 1.9, s * -.25]], fy - 1, fy + 3, { edge: RIM, ew: .26 }); fur([[6 * s, -9.5, 5.6, kx, ky, 4.5], [kx, ky, 4.2, fx, fy, 3]], -15, 0); }
    for (const s of [-1, 1]) { const u = s * a;
      if (carry && s > 0) continue; const ex = 18.6 * s, ey = -25 - u * 2.6, hx = 12.4 * s, hy = -32.4 - u * 3.4; fist(hx, hy, 2.9, s); fur([[11 * s, -20.6, 5.4, ex, ey, 4.3], [ex, ey, 4.1, hx - s * .4, hy + 1.8, 2.9]], -34, -14); }
    fur([[0, -14.4, 11.4, 9.6], [-8.6, -20.8, 5.8, 8.6, -20.8, 5.8]], -27, -4); line([[0, -22], [.6, -14, 0, -7]], 'rgba(60,2,6,.55)', .7); for (const s of [-1, 1]) line([[s * 3, -20.5], [s * 7.4, -17, s * 5, -12]], 'rgba(60,2,6,.35)', .6);
    fur([[0, -27.4, 6.5, 5.4], [0, -29.6, 4.6, 3.4]], -33, -21); for (const s of [-1, 1]) tan([[s * 6.6, -26.4, 1.5, 1.9]], -28, -24, { edge: RIM, ew: .26 });
    if (carry) { fur([[11, -20.4, 5.4, 19.4, -15, 4.5], [19.4, -15, 4.2, 15.6, -9.4, 3.2]], -27, -6); fist(14.8, -8.8, 2.9, 1); }
  };
  for (let f = 0; f < 4; f++) { def('a_cl' + f, [-25, -39, 25, 1], () => back(f * TAU / 4)); def('a_cc' + f, [-25, -39, 25, 1], () => back(f * TAU / 4, true)); }

  // =====================================================================
  //  The hero: red cap and overalls, blue shirt. Drawn facing right, 0,0 between his feet, 16 tall.
  // =====================================================================
  S = 8;
  const RED = ['#ff9a86', '#ff2418', '#a80410'], BLU = ['#a9c0ff', '#3f63ff', '#1526a8'], SKIN = ['#fff0d2', '#ffcf8e', '#e39a52'], E1 = '#ffc2b0', E2 = '#b8caff';
  const red = (p, a, b, o) => form(p, Object.assign({ fill: RED, y: [a, b], edge: E1, ew: .13, shine: .8 }, o)), blu = (p, a, b, o) => form(p, Object.assign({ fill: BLU, y: [a, b], edge: E2, ew: .13, shine: .8 }, o)), skin = (p, a, b, o) => form(p, Object.assign({ fill: SKIN, y: [a, b], edge: '#a85a1e', ew: .1, shine: .8 }, o));
  const at = (x, y, a, l) => [x + Math.sin(a) * l, y + Math.cos(a) * l]; // angle 0 hangs straight down, positive swings forward
  function leg(hx, hy, th, kn, dark) { const [kx, ky] = at(hx, hy, th, 2.5), [fx, fy] = at(kx, ky, th - kn, 2.3), f = dark ? { fill: ['#d8402e', '#a80c10', '#5e040a'] } : {}; red([[hx, hy, 1.75, kx, ky, 1.5], [kx, ky, 1.45, fx, fy, 1.2]], hy - 2, hy + 5, f); const t = (th - kn) * .55; g.save(); g.translate(fx, fy); g.rotate(-t); blu([{ pts: [[-1.35, -.9], [-1.6, 1.3], [2.3, 1.3], [2.7, -.2, 1.1, -.6], [.9, -1]] }], -1, 1.4, { fill: dark ? ['#4a63d8', '#22349c', '#0e1860'] : ['#8aa2ff', '#2f4ce8', '#121f8c'] }); g.restore(); }
  function hand(hx, hy, sh, el, dark) { const [ex, ey] = at(hx, hy, sh, 2), [wx, wy] = at(ex, ey, sh + el, 2); blu([[hx, hy, 1.3, ex, ey, 1.1], [ex, ey, 1.05, wx, wy, .9]], hy - 2, hy + 4, dark ? { fill: ['#6a84e8', '#2c44c4', '#101c74'] } : {}); const [gx, gy] = at(wx, wy, sh + el, .7); skin([[gx, gy, 1.05, 1]], gy - 1, gy + 1); return [gx, gy]; }
  function headR(x, y) { // looking right
    blu([[x - 1.9, y + .5, 1.5, 1.9]], y - 1.5, y + 2.4, { fill: ['#4560d8', '#1c2c9c', '#0c1460'], ew: 0 }); skin([[x + .2, y + .4, 2.95, 2.75]], y - 2.4, y + 3.2);
    skin([[x - 1.35, y + .9, .7, .85]], y, y + 1.8); skin([[x + 3.1, y + .85, 1.2, .95]], y, y + 1.8);
    ell(x + 1.55, y - .25, .42, .78, '#16205e'); ell(x + 1.68, y - .5, .14, .2, '#fff'); poly([[x + .5, y + 1.55], [x + 1.6, y + 1.2, x + 3.3, y + 1.75], [x + 3.9, y + 2.2, x + 3.3, y + 2.55], [x + 1.7, y + 2.1, x + .3, y + 2.5]], '#1a2778');
    red([{ pts: [[x - 3.1, y - .9], [x - 3.1, y - 4.1, x + .2, y - 4.1], [x + 2.2, y - 4, x + 2.5, y - 1.9], [x + 4.6, y - 1.9, x + 4.5, y - 1], [x + 2, y - 1.45, x - 3.1, y - .9]] }], y - 4, y - .8); line([[x - 1.9, y - 2.9], [x - .6, y - 3.6, x + .9, y - 3.3]], 'rgba(255,255,255,.65)', .42); ell(x + 1.15, y - 2.6, .72, .72, '#fff'); ell(x + 1.15, y - 2.6, .34, .34, '#ff2418');
  }
  function man(p) {
    const hy = -5.3 + (p.dy || 0), lean = p.lean || 0; g.save(); g.translate(p.dx || 0, 0); const nx = Math.sin(lean) * 4.6, ny = hy - Math.cos(lean) * 4.6;
    if (p.a2) hand(nx - .2, ny + .7, p.a2[0], p.a2[1], true); leg(-.1, hy, p.l2[0], p.l2[1], true);
    blu([[nx * .9, ny + .9, 2.35, nx * .3, hy - 1, 2.3]], ny - 1, hy + 1); leg(.1, hy, p.l1[0], p.l1[1]);
    red([[nx * .55 + .15, ny + 2.3, 1.95, 0, hy - .3, 2.3]], ny, hy + 2); line([[nx - .6, ny - .2], [nx * .6 - .7, ny + 2]], '#e01410', .75); ell(nx * .6 + .55, ny + 1.9, .42, .42, '#ffe26a', '#c88a10', .1);
    headR(nx + .2 + (p.hx || 0), ny - 2.3 + (p.hdy || 0)); let q = null; if (p.a1) q = hand(nx - .1, ny + .9, p.a1[0], p.a1[1]); if (p.after) p.after(q, nx, ny); g.restore();
  }
  const mallet = (x, y, a, k = 1) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k); form([[0, .8, .42, 0, -6, .42]], { fill: ['#ffe9a8', '#e8a23a'], y: [-6, 1], edge: '#8a4a08', ew: .1, shine: .6 }); glow('#ffb02e', 1.1, () => rr(-3.5, -9.4, 7, 4.2, .9, lg(0, -9.4, 0, -5.2, '#ffb27a', '#ff3a14', '#8a0408'), '#ffe0b0', .18)); rr(-3.5, -9.4, 1.35, 4.2, .6, lg(0, -9.4, 0, -5.2, '#fff6c8', '#ffc02e', '#b86a08')); rr(2.15, -9.4, 1.35, 4.2, .6, lg(0, -9.4, 0, -5.2, '#fff6c8', '#ffc02e', '#b86a08')); line([[-1.6, -8.5], [1.5, -8.5]], 'rgba(255,255,255,.7)', .45); g.restore(); };
  const stride = f => { const t = f * TAU / 8, a = Math.sin(t), c = Math.cos(t); return { l1: [a * .95, .25 + Math.max(0, c) * 1.25], l2: [-a * .95, .25 + Math.max(0, -c) * 1.25], a1: [-a * 1.05, .75], a2: [a * 1.05, .75], lean: .16, dy: -.35 * Math.abs(c) + .1 }; };
  const HBOX = [-8, -17, 9, 1], HH = [-13, -26, 17, 2];
  def('h_st', HBOX, () => man({ l1: [.14, .1], l2: [-.16, .05], a1: [.1, .25], a2: [-.12, .3] }));
  for (let f = 0; f < 8; f++) def('h_run' + f, HBOX, () => man(stride(f)));
  def('h_jp', [-9, -18, 10, 2], () => man({ l1: [1.25, 1.5], l2: [-.7, .7], a1: [2.5, .3], a2: [-1, .5], lean: .1, dy: -.4 }));
  def('h_ld', HBOX, () => man({ l1: [.95, 1.5], l2: [.35, 1.35], a1: [.7, .8], a2: [-.6, .6], lean: .3, dy: 1.3 }));
  for (const [n, a, ang, mx] of [['h_hu', 2.75, 0, 0], ['h_hm', 2.05, .8, 0], ['h_hd', 1.35, 1.58, 0]]) for (const r of ['s', 0, 2, 4, 6]) def(n + r, HH, () => { const q = r === 's' ? { l1: [.28, .15], l2: [-.3, .1] } : stride(r); man({ l1: q.l1, l2: q.l2, dy: q.dy || 0, lean: n === 'h_hd' ? .2 : .02, a2: [a - .12, .1], a1: [a, .1], after: h => { mallet(h[0], h[1], ang); skin([[h[0], h[1], 1, .95]], h[1] - 1, h[1] + 1); } }); });
  // from behind, on a ladder
  const rear = (k, up) => { const a = Math.sin(k); for (const s of [-1, 1]) { const u = s * a, fx = s * 2, fy = -1.2 - Math.max(0, -u) * 2.2; red([[s * 1.2, -5.6, 1.85, s * 2.3, -3.6 - Math.max(0, -u) * 1.4, 1.5], [s * 2.3, -3.6 - Math.max(0, -u) * 1.4, 1.45, fx, fy, 1.2]], -8, 0); blu([[fx, fy + .55, 1.35, .95]], fy - .5, fy + 1.5, { fill: ['#8aa2ff', '#2f4ce8', '#121f8c'] }); }
    for (const s of [-1, 1]) { const u = s * a * (up === undefined ? 1 : up), sh = -9.3, hy = up === 0 ? -6.2 : -12.6 - u * 1.9, ex = s * 3.9, ey = up === 0 ? -7.6 : -10.4 - u; blu([[s * 2, sh, 1.35, ex, ey, 1.1], [ex, ey, 1.05, s * 3.2, hy + 1, .9]], sh - 4, sh + 4); skin([[s * 3.1, hy, 1, .95]], hy - 1, hy + 1); }
    blu([[0, -8.9, 2.7, 0, -6.8, 2.5]], -11, -5); red([[0, -6.5, 2.5, 0, -5.6, 2.4]], -9, -4); line([[-1.3, -10.6], [-1, -7.4]], '#e01410', .7); line([[1.3, -10.6], [1, -7.4]], '#e01410', .7);
    blu([[0, -11.6, 2.9, 2]], -13, -9.6, { fill: ['#4560d8', '#1c2c9c', '#0c1460'], ew: 0 }); for (const s of [-1, 1]) skin([[s * 2.9, -12, .6, .8]], -13, -11); red([{ pts: [[-3.1, -12.2], [-3.3, -16.1, 0, -16.1], [3.3, -16.1, 3.1, -12.2], [0, -11.4, -3.1, -12.2]] }], -16, -11.8); line([[-1.9, -14.6], [-.8, -15.5, .7, -15.3]], 'rgba(255,255,255,.6)', .42); };
  for (let f = 0; f < 4; f++) def('h_cl' + f, HBOX, () => rear(f * TAU / 4)); for (let f = 0; f < 3; f++) def('h_mt' + f, HBOX, () => rear(f ? -.9 + f * .5 : 1.2, 1 - f / 2));
  for (let f = 0; f < 3; f++) def('h_hurt' + f, [-11, -18, 11, 2], () => { g.translate(0, -7); g.rotate(-[.35, .8, 1.25][f]); g.translate(0, 7); man({ l1: [.7, .5], l2: [-.3, .4], a1: [2.1 - f * .2, .3], a2: [-1.6, .2], lean: -.15 }); });
  def('h_dead', [-12, -11, 12, 1], () => { g.save(); g.translate(-.6, -2.7); g.rotate(-Math.PI / 2); g.translate(0, 7.6); man({ l1: [.08, .05], l2: [-.1, 0], a1: [.1, .1], a2: [-.1, .2] }); g.restore(); glow('#ffd23a', 1, () => ell(-6, -8.2, 2.6, .85, null, '#ffe680', .42)); });

  // =====================================================================
  //  Pauline: orange hair, pink dress with a white hem, blue shoes. Facing right, 22 tall.
  // =====================================================================
  const PINK = ['#ffd0ec', '#ff4fb4', '#a8126e'], HAIR = ['#ffe08a', '#ff8a1e', '#b83a04'];
  const pink = (p, a, b, o) => form(p, Object.assign({ fill: PINK, y: [a, b], edge: '#ffd6f0', ew: .14, shine: .8 }, o)), pale = (p, a, b, o) => form(p, Object.assign({ fill: ['#fff8ee', '#ffe0c0', '#e8ac80'], y: [a, b], edge: '#b87048', ew: .09, shine: .6 }, o));
  function lady(o) {
    const w = o.w || 0; for (const s of [-1, 1]) { line([[s * 1.1, -6], [s * 1.25 + w * .3 * s, -1.4]], '#ffd9b4', 1.05); blu([{ pts: [[s * 1.2 + w * .3 * s - 1, -1.5], [s * 1.2 + w * .3 * s - .8, 0], [s * 1.2 + w * .3 * s + 1.7, 0], [s * 1.2 + w * .3 * s + 1.5, -.9, s * 1.2 + w * .3 * s + .5, -1.6]] }], -1.6, 0); }
    form([[-2.3, -14.6 + .2, 1.9, 2.4], [-3, -12.2, 1.4, 2.2, .3 + w * .2], [-2.4, -16.8, 2.1, 2.4]], { fill: HAIR, y: [-19, -9], edge: '#ffe3a8', ew: .12, shine: .8 }); // hair falling behind
    const arms = (s, back) => { const a = o.arms[s > 0 ? 1 : 0], ex = s * 3.2, hx = s * a[0], hy = a[1]; pale([[s * 1.7, -12.2, .85, ex, (hy - 12.2) / 2 + a[2], .7], [ex, (hy - 12.2) / 2 + a[2], .7, hx, hy, .6]], hy - 1, -8); pale([[hx, hy, .85, .85]], hy - 1, hy + 1); };
    arms(-1);
    pink([{ pts: [[-1.5, -9.4], [-3.4, -6.4, -5.4 - w * .5, -3.6], [-2.6, -2.4, 0, -2.9], [2.6, -2.4, 5.4 - w * .5, -3.6], [3.4, -6.4, 1.5, -9.4]] }], -10, -2.4); line([[-5.3 - w * .5, -3.5], [-2.6, -2.35, 0, -2.85], [2.6, -2.35, 5.3 - w * .5, -3.5]], '#fff', .85); line([[-1.6, -8], [-2.6, -5.5, -3.2, -4]], 'rgba(255,255,255,.45)', .4); line([[1, -8], [1.8, -5.5, 2.1, -3.8]], 'rgba(130,8,84,.5)', .3);
    pink([[0, -12.1, 2, 0, -10, 1.55]], -14, -8.6); line([[-1.5, -9.3], [0, -8.9, 1.5, -9.3]], '#3a55ff', .75); line([[-1.4, -13.5], [0, -12.5, 1.4, -13.5]], '#fff', .55); pale([[0, -14.2, .75, .9]], -15, -13);
    pale([[.35, -16.9, 2.45, 2.55]], -19, -14.4); ell(1.45, -17, .36, .62, '#1c2878'); ell(1.55, -17.2, .12, .17, '#fff'); if (o.call) ell(1.75, -15.5, .62, .55, '#a8102a'); else line([[1.1, -15.5], [1.7, -15.3, 2.2, -15.7]], '#d81e46', .36); ell(.5, -15.9, .5, .32, 'rgba(255,110,130,.45)');
    form([{ pts: [[-2.5, -15.6], [-3.3, -20.4, .4, -20.2], [3.1, -20.1, 3, -17.6], [1.6, -18.9, -.2, -18.5], [-1, -17.6, -1.2, -15.9]] }], { fill: HAIR, y: [-20.4, -15], edge: '#ffe3a8', ew: .12 }); line([[-1.4, -19], [0, -19.7, 1.4, -19.3]], 'rgba(255,255,255,.7)', .4);
    arms(1);
  }
  for (let f = 0; f < 4; f++) { const t = Math.sin(f * TAU / 4); def('l_wo' + f, [-7, -21, 7, 1], () => lady({ w: t, arms: [[2.9, -7.6 + t * .2, .4], [2.9, -7.6 - t * .2, .4]] })); def('l_ca' + f, [-8, -23, 8, 1], () => lady({ w: t * 1.2, call: true, arms: [[4.6 - t * .9, -18.4 - Math.abs(t), .6], [4.6 + t * .9, -18.4 + Math.abs(t) * .6, .6]] })); }
  for (let f = 0; f < 2; f++) def('l_cr' + f, [-9, -9, 10, 9], () => { const k = f ? 1 : -1; g.rotate(.95); g.scale(.92, .92); g.translate(0, 10.5); lady({ w: k, call: true, arms: [[4.4, -15 - k, .4], [4.6, -15 + k, .4]] }); });

  // =====================================================================
  //  Things
  // =====================================================================
  const barrel = (key, C) => { // end-on, rolling; the renderer spins it
    def(key, [-6, -6, 6, 6], () => { glow(C.glow, .9, () => ell(0, 0, 5.5, 5.5, C.hoop)); ell(0, 0, 5.5, 5.5, rg(-1.6, -2, 8, C.a, C.b, C.c), C.edge, .22); ell(0, 0, 4.2, 4.2, lg(0, -4, 0, 4, C.w1, C.w2, C.w3), C.hoop, .5);
      g.save(); g.beginPath(); g.arc(0, 0, 4, 0, 7); g.clip(); for (const x of [-2.2, 0, 2.2]) line([[x, -5], [x, 5]], C.seam, .26); g.restore(); if (C.mark) { ell(0, 0, 1.9, 1.9, C.hoop); ell(0, 0, 1.2, 1.2, '#fff'); } else { line([[-2.5, -2.5], [2.5, 2.5]], C.hoop, .75); ell(1.1, -1.5, .55, .55, C.hoop); } ell(-1.6, -2.4, 1.7, .85, 'rgba(255,255,255,.4)', null, 0, -.6); });
    for (let f = 0; f < 4; f++) def(key + 's' + f, [-8, -5.5, 8, 5.5], () => { // on its side, staves turning
      const sh = [[-6.6, -4.3], [0, -5.9, 6.6, -4.3], [7.4, 0, 6.6, 4.3], [0, 5.9, -6.6, 4.3], [-7.4, 0, -6.6, -4.3]]; glow(C.glow, .8, () => poly(sh, C.b)); poly(sh, lg(0, -5, 0, 5, C.w1, C.w2, C.w2, C.w3)); g.save(); poly(sh); g.clip(); for (let i = -3; i < 5; i++) { const y = (i - f / 4) * 2.5, q = Math.sin(Math.max(-1.5, Math.min(1.5, y / 5))) * 5; line([[-7.4, q * .86], [0, q * 1.12, 7.4, q * .86]], C.seam, .3); }
      for (const s of [-1, 1]) { line([[s * 5.7, -5.4], [s * 6.5, 0, s * 5.7, 5.4]], C.hoop, 1.15); line([[s * 2.7, -6], [s * 3.1, 0, s * 2.7, 6]], C.hoop, .95); } line([[-6, -3], [0, -4.2, 6, -3]], 'rgba(255,255,255,.5)', .75); g.restore(); poly(sh, null, C.edge, .22); });
  };
  barrel('b_r', { glow: '#ff7a1a', a: '#ffe3a0', b: '#ff8a1e', c: '#a83a04', w1: '#ffdf9a', w2: '#ff9a34', w3: '#b84a08', hoop: '#2f4cff', edge: '#ffe0b0', seam: 'rgba(140,48,4,.7)' });
  barrel('b_b', { glow: '#2ea8ff', a: '#d8ffff', b: '#1ec8ff', c: '#0a2ac0', w1: '#b8f6ff', w2: '#2a8cff', w3: '#0c22b0', hoop: '#1030ff', edge: '#d8fbff', seam: 'rgba(6,20,120,.7)', mark: true });
  def('stack', [-5, -8, 5, 8], () => { const sh = [[-3.7, -7], [-4.9, 0, -3.7, 7], [3.7, 7], [4.9, 0, 3.7, -7]]; glow('#ff7a1a', .6, () => poly(sh, '#ff8a1e')); poly(sh, lg(-4.6, 0, 4.6, 0, '#b84a08', '#ffb04a', '#ffdf9a', '#ff9a34', '#a83a04'), '#ffe0b0', .2); g.save(); poly(sh); g.clip(); for (const x of [-2.4, -.8, .8, 2.4]) line([[x, -7], [x * 1.25, 0, x, 7]], 'rgba(140,48,4,.6)', .26); for (const y of [-6, -3, 3, 6]) line([[-5, y], [5, y]], '#2f4cff', .95); line([[-2.2, -6.6], [-2.8, 0, -2.2, 6.6]], 'rgba(255,255,255,.55)', .6); g.restore(); });

  def('drum', [-8, -16, 8, 0], () => { glow('#2ea8ff', 1, () => rr(-6.9, -15.6, 13.8, 15.6, 1, '#1e5cff')); rr(-6.9, -15.6, 13.8, 15.6, 1, lg(-7, 0, 7, 0, '#0a1a8c', '#2468f0', '#6cc4ff', '#2468f0', '#08146c'), '#c8f6ff', .22); for (const y of [-15, -10.4, -5.2, -.7]) { rr(-7.5, y - .65, 15, 1.3, .6, lg(-7, 0, 7, 0, '#0a5a8c', '#2fd0f0', '#c8fbff', '#2fd0f0', '#0a4a7c')); }
    g.font = '900 4.6px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = .9; g.strokeStyle = '#0a1f9c'; g.strokeText('OIL', 0, -7.7); g.fillStyle = '#fff6d0'; g.fillText('OIL', 0, -7.7); });
  def('hammer', [-5, -6, 5, 7], () => mallet(0, 6, 0, .98));

  // fire: layered tongues, looping
  const tongues = (f, n, w, h, pal, seed) => { const t = f * TAU / 8; for (let l = 0; l < 3; l++) { const k = 1 - l * .28, q = []; const top = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, wob = Math.sin(t + i * 2.1 + seed + l) * .5 + Math.sin(2 * t + i * 3.7 + seed) * .3; top.push([u * w * k + Math.sin(t + i * 1.7 + l) * .5, -(h * k * (1 - u * u * .72) * (i % 2 ? 1 : .55) * (1 + wob * .32))]); }
      q.push([-w * k, 0]); for (let i = 0; i <= n; i++) { const p = top[i], nx = i < n ? (top[i + 1][0] + p[0]) / 2 : w * k, ny = i < n ? Math.max(top[i + 1][1], p[1]) * .62 : 0; if (i % 2) q.push([p[0], p[1]], [nx, ny]); else q.push([p[0], p[1] * .7, nx, ny]); } q.push([w * k * .6, 1.2, 0, 1.3], [-w * k * .6, 1.2, -w * k, 0]); const c = pal[l]; glow(c[0], 1.4 - l * .4, () => poly(q, lg(0, -h * k, 0, 1, ...c))); } };
  const HOT = [['#ff2a08', '#ff4a10', '#ff7a1a'], ['#ff8a1a', '#ffb02e', '#ffd23a'], ['#ffe87a', '#fff6c8', '#fff']], COLD = [['#1a3cff', '#2e6cff', '#3fa0ff'], ['#3fb8ff', '#6ae0ff', '#a8f4ff'], ['#c8fbff', '#eaffff', '#fff']];
  for (let f = 0; f < 8; f++) { def('fire' + f, [-9, -18, 9, 2], () => tongues(f, 5, 6.6, 15, HOT, 1)); for (const [n, P, ring] of [['fb', HOT, '#ff5a10'], ['fbb', COLD, '#2e6cff']]) def(n + f, [-8, -15, 8, 6], () => { g.save(); g.translate(0, 2); tongues(f, 5, 5.6, 14, P, 3); g.restore(); glow(ring, 1.2, () => ell(0, .6, 4.9, 4.6, rg(0, 1.4, 5.2, '#fff', P[2][0], P[1][1], P[0][1]))); for (const s of [-1, 1]) { ell(1 + s * 1.6, .2, .95, 1.5, '#1a0410'); ell(1 + s * 1.6 + .25, -.4, .32, .42, '#fff'); } }); }

  // springs, lifts, motors, belts
  for (let f = 0; f < 4; f++) def('spring' + f, [-8, -16, 8, 0], () => { const h = [14, 11.5, 9, 7][f], m = -h / 2; for (const s of [-1, 1]) { line([[s * 5.6, -1.6], [-s * 1, m], [s * 5.6, -h + 1.6]], '#0a6a9c', 1.5); glow('#35e8ff', .7, () => line([[s * 5.6, -1.6], [-s * 1, m], [s * 5.6, -h + 1.6]], '#7ff4ff', .75)); } ell(0, m, 1.5, 1.5, rg(-.3, m - .4, 1.7, '#fff', '#b8c2ff', '#5a62d8'), '#fff', .14); for (const y of [-1, -h + 1]) { glow('#ff3020', .8, () => rr(-7, y - 1, 14, 2, .9, '#ff2a1e')); rr(-7, y - 1, 14, 2, .9, lg(0, y - 1, 0, y + 1, '#ffb8a0', '#ff2a1e', '#900410'), '#ffd0c0', .14); } });
  def('lift', [-8, -4, 8, 5], () => { glow('#ff2155', 1, () => rr(-8, -3.8, 16, 7.6, .8, '#c81040')); rr(-8, -3.8, 16, 7.6, .8, lg(0, -4, 0, 4, '#5a0424', '#2a0414', '#5a0424')); line([[-7, 2.6], [-3.5, -2.4], [0, 2.6], [3.5, -2.4], [7, 2.6]], '#ff4a78', .7); for (const y of [-3.1, 3.1]) rr(-8, y - .85, 16, 1.7, .7, lg(0, y - .8, 0, y + .8, '#ffd0dc', '#ff2155', '#9c0630')); glow('#35f0ff', .9, () => line([[-7.3, -3.6], [7.3, -3.6]], '#a8fbff', .36)); });
  def('motor', [-8, -16, 8, 0], () => { glow('#ffb02e', .8, () => rr(-7.6, -15.6, 15.2, 15.6, 1.4, '#e08a10')); rr(-7.6, -15.6, 15.2, 15.6, 1.4, lg(0, -16, 0, 0, '#ffe48a', '#ffae1e', '#b04a04'), '#fff0b8', .2); rr(-6, -7.4, 12, 5.6, .8, '#3a0a10', '#ff5a2a', .3); line([[-4.4, -3.2], [-2.6, -6], [-.8, -3.2], [1, -6], [2.8, -3.2], [4.6, -6]], '#ff5a2a', .55); glow('#ff3020', 1, () => ell(0, -11.4, 2.9, 2.9, rg(-.7, -12.2, 3.4, '#ffd0b8', '#ff3a1e', '#8a0408'), '#ffe0b0', .24)); for (const s of [-1, 1]) for (const y of [-14, -1.2]) ell(s * 6.3, y, .55, .55, '#fff3c0', '#a84a04', .14); });
  def('wheel', [-7, -7, 7, 7], () => { glow('#ff4020', .8, () => ell(0, 0, 5.6, 5.6, '#ff3a1e')); ell(0, 0, 5.6, 5.6, rg(-1.5, -2, 8, '#ffc0a8', '#ff3a1e', '#8a0410'), '#ffd8c8', .2); ell(0, 0, 3.5, 3.5, rg(-.8, -1, 4.2, '#eafeff', '#4fd8ff', '#1a5cc0'), '#d8fbff', .18); line([[-2.4, 0], [2.4, 0]], '#5a62ff', 1.2); ell(0, 0, .75, .75, '#fff'); });
  def('belt', [-16, 0, 16, 9], () => { const o = '#ff6a10'; rr(-24, .2, 48, 8.2, .1, lg(0, 0, 0, 8.4, '#3a1204', '#1c0808', '#3a1204')); for (let x = -24; x <= 24; x += 8) { rr(x + 1.2, 2.2, 5.6, 4.4, .7, lg(0, 2, 0, 7, '#ffe8c8', '#ffb060', '#b0500c')); } for (const y of [.9, 7.7]) { glow(o, .8, () => line([[-26, y], [26, y]], o, 1.4)); line([[-26, y - .2], [26, y - .2]], '#ffd0a0', .4); } });
  def('pie', [-9, -7, 9, 0], () => { glow('#ffb04a', .7, () => poly([[-8, -3.4], [8, -3.4], [6.4, 0], [-6.4, 0]], '#ffb04a')); form([[-4, -3.9, 2.2, 1.8], [0, -4.5, 2.7, 2.2], [4, -3.9, 2.2, 1.8]], { fill: ['#8a9cff', '#3a4cff', '#1a1f9c'], y: [-7, -2], edge: '#c8d2ff', ew: .12 }); poly([[-8, -3.4], [8, -3.4], [6.4, 0], [-6.4, 0]], lg(0, -3.4, 0, 0, '#ffe8b8', '#ffb855', '#b86a1e'), '#fff2d8', .18); line([[-7, -2.5], [7, -2.5]], 'rgba(255,255,255,.7)', .4); });
  def('hat', [-8, -9, 8, 0], () => { glow('#ff47aa', .7, () => ell(0, -1.5, 7.2, 1.6, '#ff8acc')); pink([[0, -4.4, 3.7, 3.5]], -8, -1); line([[-3.6, -3], [0, -2.2, 3.6, -3]], '#fff', 1.1); form([[0, -1.5, 7.2, 1.45]], { fill: ['#fff', '#ffc4e6', '#d8589c'], y: [-3, 0], edge: '#fff', ew: .1 }); });
  def('bag', [-6, -12, 6, 0], () => { glow('#ff47aa', .7, () => { g.beginPath(); g.arc(0, -6.6, 3.1, Math.PI, 0); g.strokeStyle = '#ffc4e6'; g.lineWidth = .95; g.stroke(); }); pink([{ pts: [[-4.4, -6.8], [4.4, -6.8], [5.6, -3, 4.8, 0], [-4.8, 0], [-5.6, -3, -4.4, -6.8]] }], -7, 0); rr(-4.5, -7.3, 9, 1.5, .6, lg(0, -7.3, 0, -5.8, '#fff', '#ffb0dc')); glow('#ffd23a', .6, () => ell(0, -5.3, .85, .85, '#ffe680')); line([[-3, -4.4], [-3.4, -1.6]], 'rgba(255,255,255,.55)', .6); });
  def('parasol', [-9, -16, 9, 0], () => { line([[0, -14], [0, -2], [0, -.3, 1.3, -.3], [2.3, -.3, 2.3, -1.6]], '#d8e0ff', .65); glow('#ff47aa', .8, () => poly([[-7.8, -6.8], [-7, -14.4, 0, -14.6], [7, -14.4, 7.8, -6.8], [5.2, -8.6, 2.6, -6.8], [0, -8.6, -2.6, -6.8], [-5.2, -8.6, -7.8, -6.8]], '#ff6abc')); for (let i = -1; i < 2; i++) poly([[0, -14.6], [i * 5.2 - 1.9 + (i ? 0 : -.7), -12, i * 5.2 - 2.6, -6.8], [i * 5.2, -8.6, i * 5.2 + 2.6, -6.8], [i * 5.2 + 1.9 + (i ? 0 : .7), -12, 0, -14.6]], i ? lg(0, -14, 0, -7, '#ffd0ec', '#ff3fae') : lg(0, -14, 0, -7, '#fff', '#ffe0f2')); line([[-5.4, -10], [-4, -13, -1.2, -13.7]], 'rgba(255,255,255,.75)', .5); ell(0, -15, .55, .75, '#ffe680'); });
  const HEART = [[0, 6.3], [-8.4, .4, -7, -3.6], [-5.2, -7.6, -1.6, -5.9], [-.4, -5.2, 0, -3.6], [.4, -5.2, 1.6, -5.9], [5.2, -7.6, 7, -3.6], [8.4, .4, 0, 6.3]];
  def('heart', [-8, -8, 8, 8], () => { glow('#ff47aa', 1.5, () => poly(HEART, '#ff47aa')); poly(HEART, rg(-2, -3, 11, '#ffd0ec', '#ff47aa', '#a80c5c'), '#ffe0f2', .24); ell(-3.5, -3.3, 1.7, 1, 'rgba(255,255,255,.75)', null, 0, -.6); });
  def('heart2', [-9, -8, 9, 9], () => { for (const s of [-1, 1]) { g.save(); g.translate(s * .9, s * .5); g.rotate(s * .12); g.beginPath(); g.moveTo(0, -8); [[-1.4, -3.4], [1.3, -1.2], [-1.2, 1.4], [1, 3.6], [0, 8]].forEach(p => g.lineTo(p[0], p[1])); g.lineTo(s * 12, 8); g.lineTo(s * 12, -8); g.closePath(); g.clip(); poly(HEART, rg(-2, -3, 11, '#ffc0e0', '#e83494', '#7a0844'), '#ffd0ec', .24); g.restore(); } });

  // ---- steel. Patterns repeat every 16 px and run on into the margin, so pieces join without a seam ----
  const girder = (key, c, dk, hot, dots) => def(key, [-16, 0, 16, 8], () => { g.fillStyle = lg(0, 0, 0, 8, dk[0], dk[1], dk[0]); g.fillRect(-20, .4, 40, 7.2); if (dots) for (let x = -20; x <= 20; x += 8) { glow('#35f0ff', .5, () => ell(x + 4, 4, 1.45, 1.45, '#020414', c, .35)); } else for (let x = -24; x < 24; x += 8) { line([[x, 6.6], [x + 4, 1.6], [x + 8, 6.6]], dk[2], 1.25); line([[x, 6.3], [x + 4, 1.3], [x + 8, 6.3]], c, .55); }
    for (const [y, h] of [[0, 2], [6.3, 1.7]]) { g.fillStyle = lg(0, y, 0, y + h, hot, c, dk[2]); g.fillRect(-20, y, 40, h); } glow(c, 1, () => line([[-20, .2], [20, .2]], hot, .34)); });
  girder('g_1', '#ff2155', ['#4a0220', '#1c0210', '#a80834'], '#ffc2d2'); girder('g_2', '#ff6800', ['#4a1802', '#1c0a04', '#a83c00'], '#ffdcae'); girder('g_4', '#2a4cff', ['#0c1468', '#060930', '#1426b8'], '#a8d4ff', true);
  const ladder = (key, c, hot, dk) => def(key, [-5, -8, 5, 8], () => { for (let y = -14; y <= 14; y += 4) { line([[-3.4, y + .25], [3.4, y + .25]], dk, 1.15); line([[-3.4, y], [3.4, y]], hot, .62); } for (const s of [-1, 1]) { glow(c, .8, () => line([[s * 3.9, -14], [s * 3.9, 14]], c, 1.15)); line([[s * 3.9 - .2, -14], [s * 3.9 - .2, 14]], hot, .36); } });
  ladder('ld_1', '#14d8f0', '#d8feff', '#07607c'); ladder('ld_2', '#c8d0ff', '#ffffff', '#4a5090'); ladder('ld_4', '#ffb01e', '#fff0b0', '#8a4a04');
  def('pole', [-2, -8, 2, 8], () => { glow('#35e8ff', .9, () => line([[0, -14], [0, 14]], '#22c8f0', 1.5)); line([[-.3, -14], [-.3, 14]], '#eafeff', .5); });
  def('cable', [-2, -8, 2, 8], () => { line([[0, -14], [0, 14]], '#8a1a3c', 1.3); line([[-.2, -14], [-.2, 14]], '#ff8aa4', .4); });
  def('brace', [-8, -8, 8, 8], () => { for (let i = -3; i < 4; i++) for (const s of [-1, 1]) { line([[i * 8 - 8, s * 8], [i * 8 + 8, -s * 8]], '#a83c00', .9); line([[i * 8 - 8, s * 8 - .2], [i * 8 + 8, -s * 8 - .2]], '#ffb070', .36); } });
  def('rivet', [-5, 0, 5, 9], () => { glow('#ffc02e', 1.2, () => rr(-4, 0, 8, 8.4, 1.5, '#ffb800')); rr(-4, 0, 8, 8.4, 1.5, lg(0, 0, 0, 8.4, '#fff6b8', '#ffc01e', '#b05c00'), '#fff6d0', .2); ell(0, 4.2, 2.1, 2.1, rg(-.5, 3.6, 2.6, '#fff', '#ffd23a', '#c87800'), '#8a4a04', .24); });
  def('bulb', [-4, -4, 4, 4], () => { glow('#fff', 1, () => rr(-3.7, -3.7, 7.4, 7.4, 1.5, '#fff')); rr(-3.7, -3.7, 7.4, 7.4, 1.5, lg(0, -4, 0, 4, '#fff', '#c9c9c9', '#8a8a8a')); rr(-2.5, -2.9, 5, 2, .9, 'rgba(255,255,255,.8)'); });
  def('cursor', [-8, -8, 8, 8], () => { glow('#ffc13a', 1.3, () => rr(-7, -7, 14, 14, 3, null, '#ffd668', .8)); rr(-7, -7, 14, 14, 3, 'rgba(255,190,60,.14)', '#fff0b8', .3); });

  // ---- bonus numbers ----
  for (const [t, a, b] of [['100', '#d8fbff', '#1ec8ff'], ['200', '#d8fbff', '#1ec8ff'], ['300', '#fff6c0', '#ffb020'], ['500', '#fff6c0', '#ffb020'], ['800', '#ffd8f0', '#ff47aa']])
    def('n' + t, [-9, -4.5, 9, 4.5], () => { g.font = '900 8px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 1.1; g.strokeStyle = 'rgba(8,6,30,.85)'; g.strokeText(t, 0, .3, 17); glow(b, 1.2, () => { g.fillStyle = lg(0, -4, 0, 4, '#fff', a, b); g.fillText(t, 0, .3, 17); }); });

  return { canvas: cv, map, M, w: SIZE_W, h: SIZE_H, used: cy + rowH };
};
})(self);
