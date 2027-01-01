/* HD artwork. Every sprite is drawn here as vectors (1 unit = 1 arcade pixel) and baked into one texture atlas.
   All art is original; none of it is copied from the ROM. */
(function (root) {
'use strict';
const S = 14, M = 3, SIZE = 2048; // pixels per arcade pixel, glow margin (arcade px), atlas size

root.buildAtlas = function () {
  const cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
  const g = cv.getContext('2d'), map = {};
  let cx = 2, cy = 2, rowH = 0;

  function def(key, w, h, draw) {
    const pw = Math.ceil((w + 2 * M) * S), ph = Math.ceil((h + 2 * M) * S);
    if (cx + pw + 2 > SIZE) { cx = 2; cy += rowH + 2; rowH = 0; }
    if (cy + ph > SIZE) throw new Error('atlas full at ' + key);
    g.save(); g.beginPath(); g.rect(cx, cy, pw, ph); g.clip();
    g.translate(cx + M * S, cy + M * S); g.scale(S, S); g.lineJoin = g.lineCap = 'round';
    draw(g); g.restore();
    map[key] = { u0: cx / SIZE, v0: cy / SIZE, u1: (cx + pw) / SIZE, v1: (cy + ph) / SIZE, w: w + 2 * M, h: h + 2 * M, cw: w, ch: h };
    cx += pw + 2; if (ph > rowH) rowH = ph;
  }

  // ---- drawing helpers ----
  const lg = (x0, y0, x1, y1, ...st) => { const q = g.createLinearGradient(x0, y0, x1, y1); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
  const rg = (x, y, r, ...st) => { const q = g.createRadialGradient(x, y, 0, x, y, r); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
  const poly = (pts, fill, stroke, lw) => { g.beginPath(); pts.forEach((p, i) => p.length === 2 ? (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])) : g.quadraticCurveTo(p[0], p[1], p[2], p[3])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || .25; g.stroke(); } };
  const ell = (x, y, rx, ry, fill, stroke, lw, rot) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || .25; g.stroke(); } };
  const line = (pts, col, lw) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
  const glow = (col, r, f) => { g.save(); g.shadowColor = col; g.shadowBlur = r * S; f(); g.restore(); };
  const light = (x, y, r, col, core) => { glow(col, 1.3, () => ell(x, y, r, r, col)); ell(x, y, r * .55, r * .55, core || '#fff'); };
  const rr = (x, y, w, h, r, fill, stroke, lw) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || .25; g.stroke(); } };

  // ---- generic pieces ----
  def('white', 2, 2, () => { g.fillStyle = '#fff'; g.fillRect(-M, -M, 8, 8); });
  def('glow', 10, 10, () => { g.fillStyle = rg(5, 5, 8, 'rgba(255,255,255,1)', 'rgba(255,255,255,.42)', 'rgba(255,255,255,.14)', 'rgba(255,255,255,.04)', 'rgba(255,255,255,0)'); g.fillRect(-M, -M, 16, 16); });
  def('spark', 4, 4, () => { g.fillStyle = rg(2, 2, 2.4, '#fff', 'rgba(255,255,255,.9)', 'rgba(255,255,255,.25)', 'rgba(255,255,255,0)'); g.fillRect(-M, -M, 10, 10); });
  def('ring', 12, 12, () => { const q = g.createRadialGradient(6, 6, 0, 6, 6, 8); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.72, 'rgba(255,255,255,0)'); q.addColorStop(.88, 'rgba(255,255,255,.85)'); q.addColorStop(.94, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-M, -M, 18, 18); });
  def('flame', 10, 5, () => { // points left, root at right edge
    g.fillStyle = lg(0, 0, 10, 0, 'rgba(60,110,255,0)', 'rgba(90,150,255,.55)', 'rgba(160,225,255,.95)', '#fff');
    g.filter = 'none'; g.beginPath(); g.moveTo(10, 1.1); g.quadraticCurveTo(5, .1, -1, 2.5); g.quadraticCurveTo(5, 4.9, 10, 3.9); g.closePath(); glow('#58a8ff', 1.6, () => g.fill());
    g.fillStyle = lg(4, 0, 10, 0, 'rgba(255,255,255,0)', '#fff'); g.beginPath(); g.moveTo(10, 1.8); g.quadraticCurveTo(7, 1.7, 4, 2.5); g.quadraticCurveTo(7, 3.3, 10, 3.2); g.closePath(); g.fill();
  });

  // ---- player ship, 16 x 6, facing right ----
  const ship = (hull, edge) => {
    poly([[3.2, 1.9], [.9, -.9], [2.6, -.9], [6.6, 1.6], [7.4, 2.4]], hull ? lg(0, -1, 0, 2.4, '#ffb36b', '#ff6a1a', '#8f2a05') : null, edge || '#ffd0a0', .14); // tail fin
    poly([[.6, 2.3], [2.2, 1.5], [7.8, 1.5], [11, 2.5, 16.6, 4.05], [11.5, 4.9], [8.2, 5.3, 2, 5], [.6, 4.3]], hull ? lg(0, 1.4, 0, 5.2, '#f4f8ff', '#b7c4d8', '#66748f', '#2c3347') : null, edge || '#e9f2ff', .14);
    if (hull) {
      poly([[1.4, 2.0], [2.4, 1.55], [7.6, 1.55], [9.2, 2.05], [1.2, 2.5]], lg(0, 1.5, 0, 2.5, '#ff9b4a', '#ff5a14'));
      poly([[11.4, 3.1], [16.9, 4.08], [11.5, 4.5]], lg(11, 0, 17, 0, '#ffd45c', '#fff3c0'));
      poly([[3.8, 4.6], [8.8, 4.7], [7.6, 5.9], [4.6, 5.9]], lg(0, 4.6, 0, 6, '#ffcf4a', '#a8620a'));
      line([[2, 3.5], [11, 3.6]], 'rgba(25,35,60,.45)', .16); line([[5.4, 2.6], [5.4, 4.7]], 'rgba(25,35,60,.35)', .13);
      glow('#39c8ff', .8, () => poly([[7.6, 2.45], [8.6, 1.35, 10.6, 2.5], [12, 3.05], [8.2, 3.05]], lg(8, 1.6, 11, 3.1, '#e6fbff', '#3fb4ff', '#1247b8')));
      glow('#8fe6ff', 1, () => ell(.75, 3.3, .45, .8, '#d8f7ff'));
    }
  };
  def('ship', 16, 6, () => ship(true));
  def('shipGhost', 16, 6, () => glow('#7df', 1, () => ship(false, 'rgba(160,240,255,.95)')));

  // ---- lander, 10 x 8, four frames ----
  for (let f = 0; f < 4; f++) def('lander' + f, 10, 8, () => {
    const k = [0, .35, 0, -.35][f], leg = c => { line([[3.2, 5], [1.7 - k, 6.5], [.5 - k, 8]], c, .55); line([[5, 5.2], [5 + k * .4, 8.1]], c, .55); line([[6.8, 5], [8.3 + k, 6.5], [9.5 + k, 8]], c, .55); };
    leg('#0c3a17'); g.save(); g.translate(-.1, -.1); g.globalAlpha = .9; line([[3.2, 5], [1.7 - k, 6.5], [.5 - k, 8]], '#4fe07a', .26); line([[5, 5.2], [5 + k * .4, 8.1]], '#4fe07a', .26); line([[6.8, 5], [8.3 + k, 6.5], [9.5 + k, 8]], '#4fe07a', .26); g.restore();
    ell(5, 2.5, 3.1, 2.9, rg(4, .9, 4.6, '#d8ffc8', '#52e06f', '#138a3a', '#053617'), '#9dffb4', .12);
    ell(5, 4.1, 4.9, 1.35, lg(0, 2.8, 0, 5.4, '#b9ffc3', '#1fa84a', '#053516'), '#8fffaa', .12);
    glow('#ffb52e', .9, () => poly([[2.5, 2.5], [5, 1.5, 7.5, 2.5], [5, 3.5, 2.5, 2.5]], '#ffc640')); ell(5, 2.5, .62, .78, '#3b0a00'); ell(4.8, 2.25, .22, .22, '#fff');
    for (let i = 0; i < 4; i++) { const on = (i + f) % 2 === 0, x = 1.5 + i * 2.33; if (on) light(x, 4.3, .5, '#ff3b2e', '#ffd9c9'); else ell(x, 4.3, .36, .36, '#64130d'); }
  });

  // ---- mutant, 10 x 8 ----
  for (let f = 0; f < 2; f++) def('mutant' + f, 10, 8, () => {
    const s = f ? 1 : -1;
    for (const [x0, x1, x2] of [[3, .9, .2], [5, 5.5, 4.6], [7, 9.1, 9.8]]) { line([[x0, 4.8], [x1 + .5 * s, 6], [x2, 8.2]], '#3d0a5c', .7); line([[x0, 4.8], [x1 + .5 * s, 6], [x2, 8.2]], '#5ff0ff', .26); }
    poly([[.3, 4.2], [.2, 1], [2.3, 1.3], [3.4, -.6], [5, .7], [6.8, -.8], [7.8, 1.3], [9.9, .8], [9.7, 4.2], [7.6, 5.7, 5, 5.5], [2.4, 5.7, .3, 4.2]], rg(4.4, 1.6, 6, '#ffb6ff', '#c32be8', '#5a0f99', '#220544'), '#f4a8ff', .14);
    poly([[1, 3.9], [.9, 2], [2.6, 2.4], [2.2, 4.3]], '#ffc53a'); poly([[9, 3.9], [9.1, 2], [7.4, 2.4], [7.8, 4.3]], '#ffc53a');
    glow('#9dff3a', 1, () => { ell(3.7, 2.7, .95, .7, '#c9ff4a', null, 0, .35); ell(6.3, 2.7, .95, .7, '#c9ff4a', null, 0, -.35); });
    ell(3.9, 2.75, .32, .5, '#12210a'); ell(6.1, 2.75, .32, .5, '#12210a');
    poly([[3.3, 4.2], [4, 4.7], [4.6, 4.1], [5.3, 4.7], [6, 4.1], [6.7, 4.5], [5, 5.4, 3.3, 4.2]], '#ff2d6b');
  });

  // ---- baiter, 12 x 4, seven frames ----
  for (let f = 0; f < 7; f++) def('baiter' + f, 12, 4, () => {
    ell(6, 1.5, 3.4, 1.7, rg(5, .2, 4, '#eaffff', '#68ffd0', '#0c7a5a'), '#c8fff0', .12);
    poly([[-.3, 2.2], [3, .9, 6, .9], [9, .9, 12.3, 2.2], [9, 3.9, 6, 3.9], [3, 3.9, -.3, 2.2]], lg(0, .8, 0, 4, '#c8ffd0', '#22c455', '#0a6a2c', '#032812'), '#a8ffbe', .13);
    rr(2.2, 1.65, 7.6, 1.05, .5, '#02140c'); const x = 2.9 + f * 1.03;
    glow('#35f0ff', 1.3, () => rr(x - .7, 1.75, 1.5, .85, .4, '#9ffaff'));
  });

  // ---- bomber, 8 x 8, four frames ----
  for (let f = 0; f < 4; f++) def('bomber' + f, 8, 8, () => {
    const t = f * Math.PI / 8, a = Math.cos(t), b = Math.sin(t), px = (x, y) => [3.9 + (x - 3.9), y];
    poly([[0, 1.4], [1.4, 0], [8, 0], [6.6, 1.4]], lg(0, 0, 0, 1.4, `hsl(300 100% ${72 - f * 8}%)`, `hsl(310 90% ${46 - f * 5}%)`), '#ffc2ff', .1);
    poly([[6.6, 1.4], [8, 0], [8, 6.6], [6.6, 8]], lg(6.6, 0, 8, 8, `hsl(300 90% ${38 + f * 7}%)`, `hsl(290 90% ${20 + f * 5}%)`), '#ff9bff', .1);
    rr(0, 1.4, 6.6, 6.6, .5, lg(0, 1.4, 6.6, 8, '#6a7cff', '#2a2fd0', '#0e0f5c'), '#aab6ff', .16);
    line([[.9, 2.3], [2, 3.4]], '#98a6ff', .2); line([[5.7, 2.3], [4.6, 3.4]], '#98a6ff', .2); line([[.9, 7.1], [2, 6]], '#98a6ff', .2); line([[5.7, 7.1], [4.6, 6]], '#98a6ff', .2);
    ell(3.3, 4.7, 1.9, 1.9, '#090a33', '#7f8dff', .16); glow('#ffb02e', 1.4, () => ell(3.3, 4.7, 1.0 + .12 * f, 1.0 + .12 * f, rg(3.1, 4.4, 1.5, '#fff6c8', '#ffb83a', '#ff6a00')));
  });

  // ---- pod, 8 x 8 ----
  def('pod', 8, 8, () => {
    const star = (r1, r2, fill, st) => { const p = []; for (let i = 0; i < 16; i++) { const r = i % 2 ? r2 : r1, a = i * Math.PI / 8; p.push([4 + Math.cos(a) * r, 4 + Math.sin(a) * r]); } poly(p, fill, st, .12); };
    glow('#9a4bff', 1.4, () => star(4.3, 2.4, rg(4, 4, 4.3, '#ff9bff', '#b23bff', '#4b12b8')));
    star(4.3, 2.4, null, '#e6c0ff'); ell(4, 4, 2.3, 2.3, rg(3.4, 3.3, 2.6, '#fff', '#ff8bff', '#a11be0', '#3b0a7a'), '#ffd6ff', .12);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; light(4 + Math.cos(a) * 3.9, 4 + Math.sin(a) * 3.9, .36, '#ffc53a'); }
  });

  // ---- swarmer, 6 x 4 ----
  def('swarmer', 6, 4, () => {
    poly([[3, -.4], [4.4, 1.2], [6.3, 2.2], [4.8, 2.9], [4.4, 4.2], [3, 3.6], [1.6, 4.2], [1.2, 2.9], [-.3, 2.2], [1.6, 1.2]], lg(0, -.4, 0, 4, '#ffb49a', '#ff3323', '#7a0606'), '#ffd0c2', .12);
    light(2.1, 2.1, .42, '#7dff3a'); light(3.9, 2.1, .42, '#7dff3a');
  });

  // ---- Yllabian space guppy, 10 x 7, five wing poses, facing right ----
  for (let f = 0; f < 5; f++) def('guppy' + f, 10, 7, () => {
    const t = [3.1, 2.1, .9, 2.1, 3.1][f], up = f < 3, c1 = up ? ['#c8ffb0', '#37d84a', '#0b6a22'] : ['#fff0b0', '#ffb02e', '#a34a00'], c2 = up ? ['#fff0b0', '#ffb02e', '#a34a00'] : ['#c8ffb0', '#37d84a', '#0b6a22'];
    poly([[.9, 3.5], [2, 3.5 - t, 4, 3.5 - t], [5.6, 3.5 - t, 6.4, 3.5]], lg(0, 3.5 - t, 0, 3.5, ...c1), '#e8ffe0', .1);
    poly([[.9, 3.5], [2, 3.5 + t, 4, 3.5 + t], [5.6, 3.5 + t, 6.4, 3.5]], lg(0, 3.5, 0, 3.5 + t, c2[2], c2[1], c2[0]), '#fff3d0', .1);
    poly([[-.2, 2.5], [1.6, 3.3], [1.6, 3.7], [-.2, 4.5]], lg(0, 0, 2, 0, '#8d98ad', '#dfe7f5'));
    ell(4.3, 3.5, 3.1, .95, lg(0, 2.5, 0, 4.5, '#f4f8ff', '#9aa6bd', '#3c465c'), '#f0f5ff', .1);
    glow('#3fe6ff', 1, () => poly([[6.8, 2.9], [10.2, 3.5], [6.8, 4.1]], '#7df2ff')); light(5.6, 3.3, .45, '#ff3ad0'); light(3.4, 3.5, .34, '#ff4433');
  });

  // ---- firebomber, 10 x 9, drawn upright; the renderer spins it ----
  def('firebomber', 10, 10, () => {
    for (const s of [1, -1]) { g.save(); g.translate(5, 5); g.scale(1, s); glow('#26d8ff', 1, () => poly([[-3.6, -3.4], [0, -6, 3.6, -3.4], [1, -1], [-1, -1]], lg(0, -5, 0, -1, '#eaffff', '#3fdcff', '#0b5aa8')));
      poly([[-3.6, -3.4], [0, -6, 3.6, -3.4], [1, -1], [-1, -1]], null, '#d8fbff', .14); poly([[-1.9, -3.1], [0, -4, 1.9, -3.1], [.5, -1.6], [-.5, -1.6]], 'rgba(255,255,255,.75)'); g.restore(); }
    glow('#4dff6a', 1.4, () => ell(5, 5, 1.35, 1.35, rg(4.7, 4.6, 1.6, '#f4ffe0', '#5dff6a', '#0a8a30')));
  });
  // ---- fireball, 8 x 6 ----
  for (let f = 0; f < 2; f++) def('fireball' + f, 8, 8, () => {
    const n = 9, p = []; for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, r = i % 2 ? 1.5 : 2.5 + 1.3 * Math.abs(Math.sin(i * 2.7 + f * 1.9)); p.push([4 + Math.cos(a) * r, 4 + Math.sin(a) * r]); }
    glow('#ff3a10', 1.8, () => poly(p, rg(4, 4, 3.8, '#fff', '#ffe05a', '#ff7a1a', 'rgba(230,30,0,.75)'))); ell(4, 4, 1.1, 1.1, '#fffbe0');
  });

  // ---- dynamo (spun by the renderer) and space hum ----
  const gem = (x, y, r, red) => { glow(red ? '#ff3030' : '#dff4ff', .9, () => poly([[x, y - r], [x + r, y], [x, y + r], [x - r, y]], red ? lg(0, y - r, 0, y + r, '#ffb0a0', '#ff2a2a', '#7a0000') : lg(0, y - r, 0, y + r, '#fff', '#bfe2ff', '#5f86b8'))); };
  def('dynamo', 10, 10, () => { line([[5, .6], [7, 2.8], [3, 7.2], [5, 9.4], [7, 7.2], [3, 2.8], [5, .6]], 'rgba(150,200,255,.9)', .28); gem(5, 5, 1.5, true); gem(5, .6, .95); gem(5, 9.4, .95); gem(3, 2.8, .9, true); gem(7, 2.8, .9); gem(3, 7.2, .9); gem(7, 7.2, .9, true); });
  def('hum0', 6, 6, () => { gem(3, .9, .9); gem(3, 5.1, .9); gem(.9, 3, .9); gem(5.1, 3, .9); gem(3, 3, 1.05, true); });
  def('hum1', 6, 6, () => { glow('#dff4ff', 1, () => poly([[3, -.1], [6.1, 3], [3, 6.1], [-.1, 3]], null, '#f4fbff', .55)); gem(3, 3, .7); });
  def('hum2', 6, 6, () => { glow('#ff3030', 1.1, () => { line([[3, .2], [3, 5.8]], '#ff5a48', .95); line([[.2, 3], [5.8, 3]], '#ff5a48', .95); }); gem(3, 3, 1.05); });

  // ---- Phred, Big Red, Munchie: snapping boxes. 0 shut, 1 wide, 2 half; facing right ----
  const chomper = (key, w, h, shell, face, eye) => { for (let f = 0; f < 3; f++) def(key + f, w, h, () => {
    const o = [0, 1, .5][f] * h * .33, mx = w * .36, my = h / 2;
    const jaw = [[.9, 0], [w - .5, 0], [w, .5], [w, my - o - .12], [mx, my - .1], [mx, my + .1], [w, my + o + .12], [w, h - .5], [w - .5, h], [.9, h], [0, h, 0, h - .9], [0, .9], [0, 0, .9, 0]];
    glow(shell[1], .9, () => poly(jaw, lg(0, 0, w * .4, h, ...shell)));
    g.save(); poly(jaw); g.clip(); const i = w > 7 ? 1.1 : .8; rr(i, i, w - i * 2, h - i * 2, .5, lg(0, i, 0, h - i, ...face)); if (f) poly([[mx - .5, my], [w + 1, my - o - .6], [w + 1, my + o + .6]], '#10061a'); g.restore();
    poly(jaw, null, '#fff', .13);
    if (f) for (let t = 0; t < 3; t++) { const q = .42 + t * .2, x = w * q + .5, s = (x - mx) / (w - mx) * o; poly([[x - .42, my - s - .15], [x + .42, my - s - .32], [x, my - s + .75]], '#fff'); poly([[x - .42, my + s + .15], [x + .42, my + s + .32], [x, my + s - .75]], '#fff'); }
    else line([[mx, my], [w, my]], '#10061a', .22);
    const ey = h * .24; ell(w * .46, ey, w * .13, h * .12, '#fff'); ell(w * .5, ey, w * .06, h * .08, eye);
  }); };
  chomper('phred', 7.5, 7, ['#fff', '#e8f0ff', '#8f9cc0'], ['#ff8bff', '#d81be0', '#6a0a8a'], '#3a005a');
  chomper('bigred', 7.5, 7, ['#ffe08a', '#ffae1a', '#a85a00'], ['#ff9a5a', '#ff4a10', '#8a1800'], '#4a0a00');
  chomper('munch', 5.5, 5, ['#c8ffb0', '#22c83a', '#07601a'], ['#7dff7a', '#14a030', '#045018'], '#02300c');
  chomper('munchR', 5.5, 5, ['#ffc8b0', '#ff3a2a', '#7a0808'], ['#ff8a6a', '#e01c10', '#6a0404'], '#3a0000');

  // ---- humanoid, 4 x 8, two walking poses, facing right ----
  for (let f = 0; f < 2; f++) def('human' + f, 4, 8, () => {
    const k = f ? .75 : -.1;
    line([[1.9, 5], [1.5 - k, 6.6], [1.3 - k, 7.8]], '#a7662a', .78); line([[2.1, 5], [2.5 + k, 6.5], [2.6 + k, 7.8]], '#d08a42', .78);
    rr(.1, 2.9, 1.1, 2.4, .4, lg(0, 2.9, 0, 5.3, '#ffe28a', '#e09a1a')); rr(.85, 2.55, 2.3, 2.9, .7, lg(.8, 0, 3.2, 0, '#ff9bf4', '#f02ad8', '#8a0f88'), '#ffd0fa', .1);
    line([[2.1, 3.4], [3.5, 4.1 - k * .5]], '#ff7bea', .62);
    glow('#7dffb0', .7, () => ell(2, 1.25, 1.3, 1.3, rg(1.6, .8, 1.6, '#e8ffee', '#4be08a', '#0b7a44'))); ell(2.45, 1.3, .75, .62, lg(1.8, .8, 3, 1.9, '#fff3b0', '#ffb52e'));
  });

  // ---- enemy shells / mines, 4 x 3 ----
  def('mine0', 4, 4, () => { glow('#ffd23a', 1.2, () => { line([[.4, .4], [3.6, 3.6]], '#ffe680', .6); line([[3.6, .4], [.4, 3.6]], '#ffe680', .6); }); ell(2, 2, .95, .95, rg(1.8, 1.7, 1, '#fff', '#fff3b0', '#ff9a2e')); });
  def('mine1', 4, 4, () => { glow('#ffd23a', 1.2, () => { line([[2, -.1], [2, 4.1]], '#ffe680', .6); line([[-.1, 2], [4.1, 2]], '#ffe680', .6); }); ell(2, 2, .95, .95, rg(1.8, 1.7, 1, '#fff', '#fff3b0', '#ff9a2e')); });

  def('shot', 4, 4, () => { glow('#ff7a1a', 1.5, () => ell(2, 2, 1.5, 1.05, '#ffae3a')); ell(2, 2, .95, .62, '#fffbe6'); });

  // ---- stargate: one square ring, tinted and nested by the renderer ----
  def('gate', 16, 12, () => { glow('#fff', 1.5, () => rr(.5, .5, 15, 11, 1.4, null, '#fff', .8)); rr(.5, .5, 15, 11, 1.4, null, 'rgba(255,255,255,.9)', .4); });

  // ---- bonus numbers ----
  for (const [t, w, a, b] of [['250', 12, '#d8fbff', '#1ec8ff'], ['500', 12, '#fff6c0', '#ffb020'], ['1000', 14, '#d8fbff', '#1ec8ff'], ['1500', 14, '#f0d8ff', '#a04bff'], ['2000', 16, '#fff6c0', '#ffb020']])
    def('n' + t, w, 6, () => { g.font = '900 7px ui-rounded, "SF Pro Rounded", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; glow(b, 1.1, () => { g.fillStyle = lg(0, 0, 0, 6, '#fff', a, b); g.fillText(t, w / 2, 3.2, w + 2); }); });

  return { canvas: cv, map, S, M, size: SIZE, used: cy + rowH };
};

/* ROM picture address -> [sprite, options]. Options: fx mirrors, rot turns (quarter steps), dy/dx offsets. */
root.PICTURES = (() => {
  const P = {}; const add = (a, k, o) => { P[a] = Object.assign({ k }, o || {}); };
  [0x4D2A, 0x4D34, 0x4D3E, 0x4D48].forEach((a, i) => add(a, 'lander' + i));
  add(0x1FF2, 'mutant0', { anim: 2, base: 'mutant', jit: .35 });
  [0x439F, 0x43A9, 0x43B3, 0x43BD, 0x43C7, 0x43D1, 0x43DB].forEach((a, i) => add(a, 'baiter' + i));
  [0x204D, 0x2057, 0x2061, 0x206B].forEach((a, i) => add(a, 'bomber' + i));
  add(0x201B, 'pod', { pulse: .08, halo: [.6, .2, 1] });
  add(0x209F, 'swarmer', { jit: .15 });
  [0x5401, 0x540B, 0x5415, 0x541F, 0x5429].forEach((a, i) => add(a, 'guppy' + i));
  [0x5433, 0x543D, 0x5447, 0x5451, 0x545B].forEach((a, i) => add(a, 'guppy' + i, { fx: 1 }));
  add(0x573F, 'firebomber', { rot: 0 }); add(0x5721, 'firebomber', { rot: 1 }); add(0x572B, 'firebomber', { rot: 2 }); add(0x5735, 'firebomber', { rot: 3 });
  [0x58E8, 0x58F2, 0x58FC, 0x5906, 0x5910, 0x591A, 0x5924, 0x592E].forEach((a, i) => add(a, 'fireball' + (i & 1), { spin: i * .8, halo: [1, .35, .05] }));
  add(0x5D2E, 'dynamo', { rot: 0 }); add(0x5D4C, 'dynamo', { rot: 1 }); add(0x5D42, 'dynamo', { rot: 2 }); add(0x5D38, 'dynamo', { rot: 3 });
  add(0x5EF5, 'hum0'); add(0x5EFF, 'hum1'); add(0x5F09, 'hum2');
  for (const [b, k] of [[0x3DFB, 'phred'], [0x3F45, 'bigred'], [0x3D33, 'munch'], [0x3BA3, 'munch'], [0x3C6B, 'munchR']]) { add(b, k + 0); add(b + 10, k + 1); add(b + 20, k + 2); add(b + 30, k + 1, { fx: 1 }); add(b + 40, k + 2, { fx: 1 }); }
  add(0x2025, 'human0'); add(0x202F, 'human1'); add(0x2039, 'human0', { fx: 1 }); add(0x2043, 'human1', { fx: 1 });
  add(0x207F, 'mine0', { halo: [1, .75, .2] }); add(0x2089, 'mine1', { halo: [1, .75, .2] });
  add(0x17AA, 'shot', { halo: [1, .55, .12], pulse: .18 });
  add(0x20C1, 'n250'); add(0x20CB, 'n500'); add(0x20D5, 'n1000'); add(0x20DF, 'n1500'); add(0x20E9, 'n2000');
  return P;
})();
})(self);
