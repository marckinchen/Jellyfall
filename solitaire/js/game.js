// The game: layout, motion, touch, screens and saving.
(function () {
'use strict';
const $ = id => document.getElementById(id), R = Rules, body = document.body;
const cv = $('gl');
let V = null;
try { V = Gfx.View(cv); } catch (e) { console.error(e); }
if (!V) { $('fail').hidden = false; return; }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const fmt = n => n < 1e6 ? Math.round(n).toLocaleString('en-US') : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 2 : 1) + 'M' : (n / 1e9).toFixed(2) + 'B';
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// ---------------------------------------------------------------- saving
const KEY = 'lanternlight';
const FRESH = { v: 1, stars: 0, deck: 'pearl', set: { sound: 1, music: 1, left: 0, draw: 1 }, best: { sky: 0, score: 0, chain: 0, classic: 0 }, classic: { played: 0, won: 0, run: 0, bestRun: 0, fast: 0 }, daily: {}, game: null, at: 0 };
let save = read();
function read() {
  let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  return blend(FRESH, d);
}
function blend(a, d) { const o = JSON.parse(JSON.stringify(a)); if (d && d.v === 1) for (const k in o) if (d[k] != null) o[k] = o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? { ...o[k], ...d[k] } : d[k]; return o; }
let cloud = null, cloudT = 0;
function store() {
  save.game = mode ? { mode, s, run, clock, sky: skyNow } : null; save.at = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
  if (cloud && !cloudT) cloudT = setTimeout(() => { cloudT = 0; cloud.set({ json: JSON.stringify({ ...save, game: null }) }).catch(() => {}); }, 4000);
}
// Progress also follows the player's account where the page is allowed to keep it.
(async () => {
  try {
    const c = window.claude; if (!c || !c.use) return;
    const [db, user] = await Promise.all([c.use('db'), c.use('user')]); if (!db || !user) return;
    const ref = db.doc('data/users/' + await user.id() + '/save'), snap = await ref.get();
    if (snap.exists) {
      const d = JSON.parse(snap.data().json);
      save.stars = Math.max(save.stars, d.stars || 0);
      for (const g of ['best', 'classic']) for (const k in d[g]) if (k === 'fast') { if (d[g].fast) save[g].fast = save[g].fast ? Math.min(save[g].fast, d[g].fast) : d[g].fast; } else if (k !== 'run') save[g][k] = Math.max(save[g][k] || 0, d[g][k] || 0);
      for (const k in d.daily) { const a = save.daily[k], b = d.daily[k]; save.daily[k] = a ? { score: Math.max(a.score, b.score), clear: a.clear || b.clear } : b; }
      if (!(save.at > (d.at || 0)) && Art.DECKS[d.deck] && d.deck !== save.deck) { save.deck = d.deck; loadDeck(); }
    }
    cloud = ref; store(); if (!mode) homeText();
  } catch (e) {}
})();

// ---------------------------------------------------------------- state
let mode = null, s = null, run = null, hist = [], clock = 0, skyNow = 0, shown = 0;
let W = 0, H = 0, L = null, t = 0, busy = 0, auto = 0, won = 0, stuckT = 0, sheet = 'homeS', deckReady = false;
const sa = { t: 0, r: 0, b: 0, l: 0 };
const C = Array.from({ length: 52 }, (_, id) => ({ id, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, bd: 0, vx: 0, vy: 0, tx: 0, ty: 0, up: false, face: Math.PI, ord: 0, wait: 0, flash: 0, glow: 0, show: 0, home: 0, fly: null, held: false, pile: null, k: 250, scale: 1 }));

// ---------------------------------------------------------------- layout
function measure() {
  const p = getComputedStyle($('probe')); sa.t = parseFloat(p.paddingTop) || 0; sa.r = parseFloat(p.paddingRight) || 0; sa.b = parseFloat(p.paddingBottom) || 0; sa.l = parseFloat(p.paddingLeft) || 0;
  W = innerWidth; H = innerHeight;
  const land = W / H > 1.2 && H < 600; body.classList.toggle('land', land);
  const left = !!save.set.left, coins = s && Object.keys(s.charms).length > 0;
  let cw, ch, gap, x0, y0, cols = [], f = [], stock, waste, wf, bottom;
  if (!land) {
    const aw = Math.min(W - sa.l - sa.r - 12, 980); gap = clamp(aw * .011, 4, 15); cw = (aw - 6 * gap) / 7;
    cw = Math.min(cw, H * .165 / 1.44); ch = cw * 1.44; gap = Math.min((aw - 7 * cw) / 6, cw * .28);
    x0 = (W + sa.l - sa.r - (7 * cw + 6 * gap)) / 2 + cw / 2; y0 = sa.t + 54 + (coins ? 34 : 0) + ch / 2;
    for (let i = 0; i < 7; i++) cols.push(x0 + i * (cw + gap));
    const c = i => cols[left ? 6 - i : i];
    for (let i = 0; i < 4; i++) f.push({ x: left ? cols[3 + i] : cols[i], y: y0 });
    stock = { x: c(6), y: y0 }; wf = cw * .46;
    waste = { x: left ? cols[1] + 2 * wf * .92 : cols[5], y: y0 };
    bottom = H - sa.b - 70; y0 = y0 + ch + Math.max(13, ch * .17);
    L = { land, cw, ch, gap, cols, f, stock, waste, wf, y0, bottom };
  } else {
    ch = Math.min((H - sa.t - sa.b - 12 - 15) / 4, 130); cw = ch / 1.44;
    const aw = W - sa.l - sa.r - 16, need = 7 * cw + cw + 24; let lw = aw - need - 7 * 5; 
    if (lw < 158) { cw = (aw - 158 - 24 - 35) / 8; ch = cw * 1.44; lw = 158; }
    lw = Math.min(lw, 220); gap = clamp((aw - lw - need) / 7, 5, cw * .2);
    const total = lw + 14 + 7 * cw + 6 * gap + 18 + cw, o = sa.l + 8 + Math.max(0, (aw - total) / 2);
    body.style.setProperty('--lw', lw + 'px'); body.style.setProperty('--sl', o - 6 + 'px');
    for (let i = 0; i < 7; i++) cols.push(o + lw + 14 + cw / 2 + i * (cw + gap));
    const fx = cols[6] + cw + 18 + gap * .2, fg = Math.min(8, (H - sa.t - sa.b - 12 - 4 * ch) / 3), fy = (H + sa.t - sa.b - (4 * ch + 3 * fg)) / 2 + ch / 2;
    for (let i = 0; i < 4; i++) f.push({ x: fx, y: fy + i * (ch + fg) });
    const sy = sa.t + 90 + (H - sa.b - 96 - (sa.t + 90)) / 2; wf = Math.min(cw * .32, (lw - 2 * cw - 8) / 2);
    stock = { x: o + cw / 2, y: sy }; waste = { x: o + lw - cw / 2, y: sy };
    if (left === false && false) stock = waste;
    y0 = sa.t + 8 + ch / 2; bottom = H - sa.b - 6;
    L = { land, cw, ch, gap, cols, f, stock, waste, wf: Math.max(0, wf), y0, bottom };
  }
  if (!land) body.style.removeProperty('--sl');
  V.horizon = land ? .24 : clamp(.27 + (H - 700) * .0001, .25, .3);
}
let lastKey = '';
function resize(force) {
  measure();
  let d = Math.min(devicePixelRatio || 1, 3); d = Math.min(d, Math.sqrt(3.6e6 / (W * H)));
  const k = [W, H, d, V.q].join();
  if (force || k !== lastKey) { lastKey = k; V.resize(W, H, d); }
  place(true);
}
function loadDeck() {
  const d = Math.min(devicePixelRatio || 1, 3), cell = clamp(Math.round(Math.max(L.cw * d * 1.15, 200)), 180, 288);
  V.setAtlas(Art.build(cell, save.deck, "'Abril Fatface', Georgia, serif")); deckReady = true;
}

const put = (id, x, y, up, ord, pile) => { const c = C[id]; c.tx = x; c.ty = y; c.up = up; c.ord = ord; c.pile = pile; if (!c.fly) c.show = 1; };
let colY = [];
// Gives every card its resting place for the current state.
function place(snap) {
  if (!s) return;
  const { cw, ch, stock, waste, wf, f, cols, y0, bottom } = L, n = s.deck.length;
  for (let i = 0; i < n; i++) {
    if (i >= s.pos) { const j = Math.min(n - 1 - i, 9); put(s.deck[i], stock.x - j * .28, stock.y - j * .5, false, n - i, 's'); }
    else { const k = Math.min(s.pos - 1 - i, 2); put(s.deck[i], waste.x - k * wf, waste.y, true, 100 + i, 'w'); }
  }
  for (let q = 0; q < 4; q++) for (let i = 0; i < s.f[q]; i++) put(q * 13 + i, f[q].x, f[q].y, true, 200 + q * 20 + i, 'f');
  const glass = R.lv(s, 'glass'), a = L.land ? .105 : .11, b = .305;
  for (let c = 0; c < 7; c++) {
    const col = s.t[c], d = s.down[c], offs = []; let sum = 0;
    for (let i = 0; i < col.length; i++) { offs.push(sum); sum += i < d ? (glass && i === d - 1 ? b * .96 : a) * ch : b * ch; }
    const room = bottom - y0 - ch / 2, last = offs[offs.length - 1] || 0, k = last > room ? room / last : 1;
    colY[c] = offs.map(o => y0 + o * k);
    for (let i = 0; i < col.length; i++) put(col[i], cols[c], colY[c][i], i >= d, 300 + c * 30 + i, c);
  }
  if (snap) for (const c of C) if (!c.fly && !c.wait) { c.x = c.tx; c.y = c.ty; c.vx = c.vy = 0; c.face = c.up ? 0 : Math.PI; }
}

// ---------------------------------------------------------------- sparks and lanterns
const sparks = [];
function spark(x, y, vx, vy, life, size, col, kind, grav, drag) { if (sparks.length < 520) sparks.push({ x, y, vx, vy, t: 0, life, size, col, kind, grav: grav || 0, drag: drag || 1.5, r: Math.random() * 6 }); }
const GOLD = [1.15, .66, .2], ROSE = [1.15, .42, .34];
function burst(x, y, n, power, col, size) {
  if (calm) n = n >> 2;
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = power * (.25 + Math.random()); spark(x, y, Math.cos(a) * v, Math.sin(a) * v - power * .25, .45 + Math.random() * .7, (size || 5) * (.5 + Math.random()), col, i % 4 === 0 ? 1 : 4, 130, 2.4); }
}
const ring = (x, y, size, col, life) => sparks.push({ x, y, vx: 0, vy: 0, t: 0, life: life || .6, size, col, kind: 3, grav: 0, drag: 0, r: 0 });
const lanterns = []; let loose = [];
const frac = v => v - Math.floor(v);
function keepLanterns(n) {
  while (lanterns.length < n) { const i = lanterns.length; lanterns.push({ x: .06 + .88 * frac(.37 + i * .7549 + .05 * Math.sin(i * 7.1)), d: frac(i * .618 + .55), h: .05 + .78 * Math.pow(frac(.61 + i * .5698 + .06 * Math.sin(i * 3.7)), 1.3), ph: frac(i * .33), t: mode ? 0 : 3 + Math.random() * 6, a: 0 }); }
  while (lanterns.length > n) { const l = lanterns.pop(); l.go = 0; loose.push(l); }
}
function freeLanterns() { for (const l of lanterns) { l.go = 0; loose.push(l); } lanterns.length = 0; }
function drawLantern(l, dt) {
  const hy = H * (1 - V.horizon), sh = hy; l.t += dt;
  const rise = 1 - Math.exp(-l.t * .5), u = Math.min(W, H) / 390;
  let y = hy - 4 - l.h * sh * rise - Math.sin(l.t * .5 + l.ph * 9) * 4; const x = l.x * W + Math.sin(l.t * .23 + l.ph * 20) * (5 + 9 * l.d);
  if (l.go != null) { l.go += dt; y -= l.go * l.go * 26 + l.go * 30; }
  const a = Math.min(1, l.t * 1.4) * (l.go != null ? clamp(1 - l.go / 4, 0, 1) : 1), z = (20 + 30 * l.d) * clamp(u, .8, 1.35);
  const warm = l.ph; V.spark(x, y, z * 1.35, z * 1.5, 1.35, lerp(.84, 1, warm), lerp(.4, .56, warm), a, 2, Math.sin(l.t * .6 + l.ph * 8) * .05, l.ph);
  const ry = hy + (hy - y) * .62 + 6; if (ry < H + 20) V.spark(x, ry, z * .5, z * 1.9, 1.1, .6, .24, a * .5 * clamp(1 - (ry - hy) / (H - hy) * .6, 0, 1), 5, 0, l.ph);
  return l.go == null || l.go < 4;
}
const STARS = []; { const r = R.rng(3); for (let i = 0; i < 190; i++) STARS.push([r(), Math.pow(r(), 1.1), .5 + 1.5 * Math.pow(r(), 3), r() * 6.28, r()]); }

// ---------------------------------------------------------------- sky
let skyA = new Float32Array(Gfx.PACKED[0]), skyB = Gfx.PACKED[0], skyT = 1, skyLen = 2.4, heat = 0, kick = 0;
function goSky(i, secs) { i = ((i % 8) + 8) % 8; if (i === skyNow && skyT >= 1 && secs) return; skyA = new Float32Array(V.sky); skyB = Gfx.PACKED[i]; skyNow = i; skyT = secs ? 0 : 1; skyLen = secs || 1; if (!secs) V.sky.set(skyB); Sound.sky(i); }

// ---------------------------------------------------------------- the frame
let last = 0, slow = 0, seen = 0, tried = 0, fixedQ = false, idle = 0, odd = 0;
const light = { x: 100, y: 80 }; let finger = null;
const order = [];
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  const moving = idle < 20; odd ^= 1;
  if (!moving && odd) return;                 // at rest, half the frames are enough
  let dt = (now - last) / 1000; last = now; if (!(dt > 0)) return;
  if (moving && dt < .2 && t > 3) { slow = slow * .97 + dt * .03; if (++seen > 150 && !fixedQ) {
    if (tried && slow > tried * .9) { V.q /= .82; fixedQ = true; resize(true); }
    else if (slow > .0235 && V.q > .6) { tried = slow; V.q *= .82; seen = 0; slow = .016; resize(true); } else tried = 0;
  } }
  dt = Math.min(dt, .05); t += dt;
  if (mode && !sheet && s && !s.done && s.moves) clock += dt;
  if (!deckReady) return;
  step(dt); draw(dt);
}

function step(dt) {
  // sky
  if (skyT < 1) { skyT = Math.min(1, skyT + dt / skyLen); const k = smooth(skyT); for (let i = 0; i < V.sky.length; i++) V.sky[i] = lerp(skyA[i], skyB[i], k); }
  const want = mode && s ? 1 - Math.exp(-s.chain / 16) : .12; heat += (want - heat) * Math.min(1, dt * 1.3); kick = Math.max(0, kick - dt * 1.6);
  V.heat = heat + kick * .6; V.dim += ((mode ? .6 : .95) - V.dim) * Math.min(1, dt * 2);
  if (!mode && !sheetIs('deckS') && t > nextDrift) { nextDrift = t + 16; goSky(skyNow + 1, 5); }
  // light follows the finger, otherwise drifts
  const lx = finger ? finger.x : W * (.5 + .42 * Math.sin(t * .31)), ly = finger ? finger.y - 60 : H * (.16 + .1 * Math.sin(t * .23));
  light.x += (lx - light.x) * Math.min(1, dt * 4); light.y += (ly - light.y) * Math.min(1, dt * 4); V.light = [light.x, light.y, Math.max(160, L.cw * 3.2)];
  // cards
  let live = sparks.length > 0 || drag || won ? 1 : 0;
  if (drag) moveDrag(dt);
  for (const c of C) {
    if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 2.6);
    if (c.glow > 0) { c.glow = Math.max(0, c.glow - dt); live = 1; }
    if (c.wait > 0) { c.wait -= dt; live = 1; if (c.wait <= 0) { c.wait = 0; if (c.snd) Sound.card(.35); } continue; }
    if (c.fly) { fly(c, dt); continue; }
    if (!c.show) continue;
    if (!c.held) {
      const n = Math.ceil(dt / .0085), h = dt / n, k = c.k, d = 2 * Math.sqrt(k) * .84;
      for (let i = 0; i < n; i++) { c.vx += (k * (c.tx - c.x) - d * c.vx) * h; c.vy += (k * (c.ty - c.y) - d * c.vy) * h; c.x += c.vx * h; c.y += c.vy * h; }
    }
    const dist = Math.hypot(c.tx - c.x, c.ty - c.y), sp = Math.hypot(c.vx, c.vy);
    if (!c.held && dist < .15 && sp < 3) { c.x = c.tx; c.y = c.ty; c.vx = c.vy = 0; } else live = 1;
    const lift = c.held ? 1 : clamp(dist / 70, 0, 1); c.z += (lift - c.z) * Math.min(1, dt * (c.held ? 18 : 12)); if (c.z < .002) c.z = 0;
    const goal = c.up ? 0 : Math.PI, df = goal - c.face; c.face += clamp(df, -dt * 11, dt * 11);
    if (calm) { c.rx = c.ry = c.rz = c.bd = 0; } else {
      const a = Math.min(1, dt * 14);
      c.ry += (clamp(c.vx * .0005, -.5, .5) - c.ry) * a; c.rx += (clamp(c.vy * .00042, -.45, .45) - c.rx) * a; c.rz += (clamp(c.vx * .00011, -.13, .13) - c.rz) * a;
      c.bd += (clamp(sp * .006, 0, 7) * (L.cw / 50) + Math.sin(c.face) * 5 - c.bd) * a;
    }
    if (c.home && dist < 9) { landHome(c); c.home = 0; }
    else if (c.home && !calm && sparks.length < 160 && Math.random() < .5) spark(c.x + (Math.random() - .5) * L.cw * .6, c.y + (Math.random() - .5) * L.ch * .6, -c.vx * .05, -c.vy * .05, .45, 3 + Math.random() * 3, GOLD, 4, 40, 1);
  }
  for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.t += dt; if (p.t > p.life) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; } const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  idle = live ? 0 : idle + 1;
  // finishing by itself
  if (auto && !sheet && s && !s.done) { auto -= dt; if (auto <= 0) { const m = R.nextHome(s); if (m) { autoN++; act(m, true); auto = Math.max(.055, .17 - autoN * .005); } else auto = 0; } }
  if (won) { won -= dt; if (won <= 0) { won = 0; finish(); } }
  // score rolls up
  if (s) { const d = s.score - shown; shown = Math.abs(d) < 1 ? s.score : shown + d * Math.min(1, dt * 9); const v = fmt(shown); if (v !== ptsV) $('pts').textContent = ptsV = v; if (mode === 'classic') { const c = time(clock); if (c !== sideV) $('side').textContent = sideV = c; } }
}
let ptsV = '', sideV = '', nextDrift = 12, autoN = 0;
const time = v => Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0');

function landHome(c) {
  const red = R.red(c.id); c.flash = .3; if (sparks.length < 130) burst(c.tx, c.ty, 11, 120, red ? ROSE : GOLD, 4.5); ring(c.tx, c.ty, Math.min(L.cw, 70) * 1.15, [.7, .42, .14], .5);
}

// the closing flight: a ribbon of cards over the lake
function fly(c, dt) {
  const f = c.fly; f.t += dt; const u = f.t / f.len; if (u < 0) return;
  if (u >= 1) { c.fly = null; c.show = 0; burst(c.x, c.y, 7, 60, GOLD, 6); return; }
  const m = Math.min(W, H), a = f.a + u * 7.2, r = m * (.16 + .3 * Math.sin(u * 2.6)), cx = W / 2, cy = H * (.5 - .2 * u);
  const k = smooth(u / .22), x = cx + Math.cos(a) * r * (W > H ? 1.5 : 1), y = cy + Math.sin(a * .9) * r * .8 + Math.sin(u * 9) * 14;
  const nx = lerp(f.x, x, k), ny = lerp(f.y, y, k); c.vx = (nx - c.x) / dt; c.vy = (ny - c.y) / dt; c.x = nx; c.y = ny;
  c.z = smooth(u * 5); c.face = u * 15; c.rx = Math.sin(a) * .4; c.rz = Math.cos(a) * .5; c.ry = 0; c.bd = 6; c.scale = lerp(1, .5, smooth((u - .6) / .4)) * (1 + .5 * Math.sin(u * 3.1)); c.alpha = 1 - smooth((u - .86) / .14);
  if (Math.random() < .35) spark(c.x, c.y, 0, 12, .9, 5, GOLD, 4, 20, 1);
}

// ---------------------------------------------------------------- drawing
function draw(dt) {
  const { cw, ch } = L; V.begin();
  const hy = H * (1 - V.horizon), S = V.sky, st = S[23];
  for (const q of STARS) { const y = q[1] * hy * .86, a = st * (.35 + .65 * Math.pow(.5 + .5 * Math.sin(t * (.6 + q[4] * 1.6) + q[3]), 2)) * (1 - q[1] * .7) * (mode ? .75 : 1); if (a > .03) V.spark(q[0] * W, y, q[2] * 5, q[2] * 5, 1.1, 1.05, .95, a, q[2] > 1.5 ? 1 : 0, 0, 0); }
  const nf = calm ? 0 : 9 + Math.round((heat + kick) * 42);
  for (let i = 0; i < nf; i++) { const p = frac(i * .618 + t * .004 * (1 + i % 3)), u = frac(t * .035 * (1 + (i % 5) * .2) + i * .37), x = p * W + Math.sin(t * .7 + i) * 14, y = hy + 24 - u * hy * (.3 + .5 * heat); V.spark(x, y, 7 + i % 4 * 2, 7 + i % 4 * 2, 1.5, .95, .4, Math.sin(u * 3.14) * (.35 + .3 * Math.sin(t * 2 + i * 2)), 4, 0, 0); }
  keepLanterns(mode ? (s && !won ? R.homeCount(s) : lanterns.length) : Math.min(44, 7 + save.stars));
  for (const l of lanterns) drawLantern(l, dt); loose = loose.filter(l => drawLantern(l, dt));
  V.split();
  if (mode && s) table(); else if (!mode) fan();
  for (const p of sparks) { const u = p.t / p.life; if (p.kind === 3) { const z = p.size * (.4 + 1.1 * Math.sqrt(u)); V.spark(p.x, p.y, z * 1.25, z * 1.25, ...p.col, (1 - u) * .7, 3, 0, 0); } else V.spark(p.x, p.y, p.size * 2.4, p.size * 2.4, ...p.col, (1 - u) * (1 - u * .3), p.kind, p.r, 0); }
  V.draw(t, cw, ch, idle < 20);
}
function shape(c, scale, alpha) {
  const z = c.z, hop = Math.sin(clamp(c.face, 0, Math.PI)) * (c.fly ? 0 : 1), k = scale * (1 + z * .07 + hop * .05), u = L.cw / 50;
  const a = alpha == null ? 1 : alpha, thin = Math.abs(Math.cos(c.face));
  if (thin > .2) V.card(c.x + (1 + z * 7) * u, c.y + (2 + z * 13) * u, 0, k, c.rx, 0, c.rz, 0, 0, 1, 0, 0, (4 + z * 11) * u, (.46 - z * .12) * a * thin);
  if (c.glow > 0) V.card(c.x, c.y - z * 5 * u, 0, k, 0, 0, c.rz, 0, 0, 4, 0, 0, 15 * u, Math.min(1, c.glow * 2) * .95);
  const glass = s && !c.up && mode && R.lv(s, 'glass') && typeof c.pile === 'number' && s.t[c.pile][s.down[c.pile] - 1] === c.id ? 1 : 0;
  V.card(c.x, c.y - z * 5 * u, z, k, c.rx, c.ry + c.face, c.rz, c.bd, c.id, 0, s && mode && s.gold.includes(c.id) ? 1 : 0, glass, c.flash, a);
}
function table() {
  const { stock, waste, f, cols, y0, cw } = L, v = won || s.done ? .35 : 1;
  for (let i = 0; i < 4; i++) V.card(f[i].x, f[i].y, 0, 1, 0, 0, 0, 0, 53 + i, 2, 0, 0, dropGlow('f' + i), .95 * v);
  for (let i = 0; i < 7; i++) if (!s.t[i].length || (drag && drag.from === i && drag.i === 0)) V.card(cols[i], y0, 0, 1, 0, 0, 0, 0, -1, 2, 0, 0, dropGlow(i), .8 * v);
  V.card(stock.x, stock.y, 0, 1, 0, 0, 0, 0, s.deck.length ? (s.pos < s.deck.length ? -1 : R.canDraw(s) ? 57 : 58) : -1, 2, 0, 0, stockGlow > 0 ? 1 : 0, (s.deck.length && R.canDraw(s) ? 1 : .55) * v);
  if (stockGlow > 0) { stockGlow -= .016; if (s.pos < s.deck.length) C[s.deck[s.pos]].glow = Math.max(C[s.deck[s.pos]].glow, .1); }
  // trips left through the deck
  if (s.passes && !s.done) for (let i = 0, n = s.passes - s.pass; i < n; i++) V.spark(stock.x + (i - (n - 1) / 2) * 11, stock.y + L.ch / 2 + 7, 15, 15, ...GOLD, .9, 4, 0, 0);
  if (drag) for (const d of drag.legal) { const top = typeof d.to === 'number' && s.t[d.to].length ? C[s.t[d.to][s.t[d.to].length - 1]] : null; if (top) top.glow = Math.max(top.glow, .22); }
  order.length = 0;
  const hide = new Set();
  const cover = ids => { let seenRest = 0; for (let i = ids.length - 1; i >= 0; i--) { const c = C[ids[i]]; if (seenRest >= 1) hide.add(ids[i]); if (!moved(c)) seenRest++; } };
  for (let q = 0; q < 4; q++) cover(Array.from({ length: s.f[q] }, (_, i) => q * 13 + i));
  { let rest = 0; for (let i = s.pos - 1; i >= 0; i--) { const c = C[s.deck[i]]; if (rest > 2) hide.add(c.id); if (!moved(c)) rest++; } rest = 0; for (let i = s.pos; i < s.deck.length; i++) { const c = C[s.deck[i]]; if (rest > 9) hide.add(c.id); if (!moved(c)) rest++; } }
  for (const c of C) if (c.show && (!hide.has(c.id) || c.fly)) { c.o = c.fly ? 40000 - c.fly.t : c.held ? 30000 + c.ord : c.ord + (c.z > .03 && !c.wait ? 10000 : 0) + (c.wait ? 5000 - c.ord * 2 : 0); order.push(c); }
  order.sort((a, b) => a.o - b.o);
  for (const c of order) shape(c, c.fly ? c.scale : 1, c.fly ? c.alpha : 1);
}
const moved = c => c.z > .01 || c.wait > 0 || c.held || Math.abs(c.x - c.tx) + Math.abs(c.y - c.ty) > 1;
const dropGlow = k => drag && drag.legal.some(d => d.to === k) ? 1 : 0;

// Title screen: five cards turning in the light.
const FAN = [9, 23, 37, 51, 0], fanC = FAN.map(id => ({ id }));
function fan() {
  const land = L.land, n = FAN.length, zoom = (land ? Math.min(H * .36, W * .13) / 1.44 : clamp(Math.min(W * .27, H * .15), 60, 150)) / L.cw;
  const cx = land ? W * .27 : W / 2, cy = land ? H * .66 : H * (sheetIs('deckS') ? .36 : .385), open = smooth(t / 1.4), u = L.cw / 50;
  for (let i = 0; i < n; i++) {
    const a = (i - (n - 1) / 2) * .19 * open + Math.sin(t * .5 + i * .5) * .015, r = L.ch * zoom * 2.1, x = cx + Math.sin(a) * r, y = cy + (1 - Math.cos(a)) * r + Math.sin(t * .8 + i * .9) * 3;
    const ry = Math.sin(t * .62 - i * .55) * .3 + (1 - smooth(t * 1.1 - i * .16)) * Math.PI, rx = Math.sin(t * .47 + i * .7) * .12;
    V.card(x + 5 * u, y + 12 * u, 0, zoom, rx, 0, a, 0, 0, 1, 0, 0, 13 * u / zoom * 1.4, .42);
    V.card(x, y, .5, zoom, rx, ry, a, 3, FAN[i], 0, 0, 0, 0, 1);
  }
}

// ---------------------------------------------------------------- playing
let drag = null, press = null, stockGlow = 0;
function hit(x, y) {
  const { cw, ch, gap, cols, stock, waste, f } = L, near = (p, e) => Math.abs(x - p.x) < cw / 2 + e && Math.abs(y - p.y) < ch / 2 + e;
  if (near(stock, 7)) return { p: 's' };
  if (s.pos && near(waste, 6)) return { p: 'w' };
  for (let i = 0; i < 4; i++) if (near(f[i], 3)) return { p: 'f', suit: i };
  for (let c = 0; c < 7; c++) {
    if (Math.abs(x - cols[c]) > cw / 2 + gap / 2 + .5) continue;
    const ys = colY[c]; if (!ys || !ys.length || y < ys[0] - ch / 2 - 8 || y > ys[ys.length - 1] + ch / 2 + 26) return null;
    let i = 0; while (i < ys.length - 1 && y >= ys[i + 1] - ch / 2) i++;
    return { p: c, i };
  }
  return null;
}
const canPlay = () => mode && s && !sheet && !s.done && !auto && !won && !busy;

function act(m, self) {
  const before = R.copy(s), ev = R.play(s, m);
  if (!ev) return false;
  if (!self || hist.length) hist.push(before); if (hist.length > 300) hist.shift();
  let n = 0, at = 0;
  for (const e of ev) {
    const c = e.card != null ? C[e.card] : null;
    if (e.e === 'draw') { e.cards.forEach((id, i) => { C[id].wait = i * .06; C[id].k = 330; }); Sound.draw(); }
    else if (e.e === 'redeal') { Sound.shuffle(); for (const id of s.deck) { C[id].wait = Math.random() * .12; C[id].k = 260; } }
    else if (e.e === 'move') { for (const id of e.cards) C[id].k = 300; Sound.card(.8); }
    else if (e.e === 'place') { c.k = 300; Sound.card(.8); }
    else if (e.e === 'home') { c.k = self ? 150 : 190; c.home = 1; if (!e.pts) Sound.card(.6); }
    else if (e.e === 'flip') Sound.flip();
    else if (e.e === 'break') { Sound.break(); const el = $('chain'); el.classList.remove('up'); if (!e.chain) { el.classList.add('out'); setTimeout(() => { el.classList.remove('out'); if (!s || !s.chain) el.classList.remove('on'); }, 480); } }
    else if (e.e === 'target') { Sound.goal(); kick = 1; const g = $('goal').getBoundingClientRect(); setTimeout(() => { burst(g.left + g.width / 2, g.top + g.height / 2, 34, 190, GOLD, 7); ring(g.left + g.width / 2, g.top + g.height / 2, 66, [.8, .48, .16], .8); }, 60); }
    else if (e.e === 'sweep') { kick = Math.max(kick, .6); pulse('sweep'); }
    if (e.pts) {
      const from = c, k = n++; Sound.chain(e.chain, e.e, at); at += .085;
      if (e.chain % 10 === 0) { kick = .9; }
      const q = (e.e === 'flip' || e.e === 'place') ? e.col : null;
      setTimeout(() => pop(from, '+' + fmt(e.pts), e), k * 90 + 30);
      charmsFor(e).forEach(pulse);
    }
  }
  place(); hud(ev); store();
  if (s.done) { win(); return true; }
  if (!auto && R.runsOut(s)) { auto = .45; autoN = 0; }
  clearTimeout(stuckT); if (!auto && R.stuck(s)) stuckT = setTimeout(noMoves, 900);
  return true;
}
function charmsFor(e) {
  const o = [], r = R.rank(e.card), home = e.e === 'home';
  if (home) { o.push(R.red(e.card) ? 'ruby' : 'oil', 'twin'); if (r <= 4) o.push('small'); }
  if (e.e === 'flip') o.push('leaf'); else { if (r >= 10) o.push('court'); if (r === 6) o.push('seven'); }
  if (e.gold) o.push('gold'); o.push('fire');
  return o.filter(k => R.lv(s, k));
}
function pulse(k) { const el = $('coins').querySelector(`[data-k=${k}]`); if (el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); } }
function pop(c, text, e) {
  if (!mode) return; const el = document.createElement('div'); el.className = 'pop'; el.textContent = text;
  const size = clamp(15 + Math.log10(Math.max(10, e.pts)) * 4.2, 17, 40), x = clamp(c.tx, 30, W - 30), y = c.ty - L.ch * .1; el.style.fontSize = size + 'px';
  $('fx').appendChild(el); while ($('fx').childElementCount > 14) $('fx').firstChild.remove();
  const p = (dy, z) => `translate(${x}px,${y + dy}px) translate(-50%,-50%) scale(${z})`;
  const a = el.animate([{ transform: p(6, .5), opacity: 0 }, { transform: p(-8, 1.12), opacity: 1, offset: .18 }, { transform: p(-14, 1), opacity: 1, offset: .6 }, { transform: p(-40, .95), opacity: 0 }], { duration: 950, easing: 'ease-out' }); a.onfinish = () => el.remove();
}
function nope(ids) { Sound.no(); for (const id of ids) C[id].vx += 190; idle = 0; }

function undo() {
  if (!mode || !hist.length || sheet || won || s.done || s.undos === 0) return;
  clearTimeout(stuckT); auto = 0;
  const u = s.undos, h = s.hints; s = hist.pop(); s.undos = u > 0 ? u - 1 : u; s.hints = h; shown = Math.min(shown, s.score);
  for (const c of C) { c.home = 0; c.k = 300; } Sound.card(.6); place(); hud(); store();
}
function hint() {
  if (!canPlay() || s.hints === 0) return;
  const r = Solver.solve(s, 5000); let m = r.won ? r.path[0] : R.useful(s)[0] || (R.canDraw(s) ? { k: 'draw' } : null);
  if (!m) return nope([]);
  if (s.hints > 0) s.hints--; Sound.tap(); idle = 0;
  const lit = id => { C[id].glow = 1.7; };
  if (m.k === 'draw') { stockGlow = 1.6; if (s.pos < s.deck.length) lit(s.deck[s.pos]); }
  else if (m.k[0] === 'w') lit(R.waste(s)); else s.t[m.from].slice(-(m.n || 1)).forEach(lit);
  if (m.to != null && s.t[m.to].length) lit(s.t[m.to][s.t[m.to].length - 1]);
  hud(); store();
}

function tap(h) {
  if (!h) return;
  if (h.p === 's') { if (!act({ k: 'draw' })) Sound.no(); return; }
  if (h.p === 'f') return;
  const m = R.best(s, h.p, h.i);
  if (m) act(m); else if (h.p === 'w') nope([R.waste(s)]); else { const col = s.t[h.p]; if (h.i >= s.down[h.p]) nope(col.slice(h.i)); }
}
function pick(h) {
  if (!h || h.p === 's') return null;
  let ids, from = h.p, i = h.i;
  if (h.p === 'w') ids = [R.waste(s)];
  else if (h.p === 'f') { if (!s.f[h.suit]) return null; ids = [h.suit * 13 + s.f[h.suit] - 1]; }
  else { if (h.i < s.down[h.p]) return null; ids = s.t[h.p].slice(h.i); }
  const legal = [], add = (m, to) => { if (R.legal(s, m)) legal.push({ m, to }); };
  for (let c = 0; c < 7; c++) add(h.p === 'w' ? { k: 'wt', to: c } : h.p === 'f' ? { k: 'ft', suit: h.suit, to: c } : { k: 'tt', from, n: ids.length, to: c }, c);
  if (ids.length === 1 && h.p !== 'f') add(h.p === 'w' ? { k: 'wf' } : { k: 'tf', from }, 'f' + R.suit(ids[0]));
  return { ids, from, i, legal };
}
function moveDrag(dt) {
  const d = drag, lead = C[d.ids[0]]; d.up = Math.min(1, d.up + dt * 6);
  const x = d.px - d.ox, y = d.py - d.oy - (d.touch ? 16 * d.up : 0);
  const k = 1 - Math.exp(-dt * 45), nx = lerp(lead.x, x, k), ny = lerp(lead.y, y, k); lead.vx = lerp(lead.vx, (nx - lead.x) / dt, .35); lead.vy = lerp(lead.vy, (ny - lead.y) / dt, .35); lead.x = nx; lead.y = ny;
  for (let i = 1; i < d.ids.length; i++) { const c = C[d.ids[i]], p = C[d.ids[i - 1]], tx = p.x, ty = p.y + L.ch * .3, q = 1 - Math.exp(-dt * 30), ax = lerp(c.x, tx, q), ay = lerp(c.y, ty, q); c.vx = lerp(c.vx, (ax - c.x) / dt, .35); c.vy = lerp(c.vy, (ay - c.y) / dt, .35); c.x = ax; c.y = ay; }
}
function drop() {
  const d = drag, c = C[d.ids[0]]; drag = null; for (const id of d.ids) { C[id].held = false; C[id].k = 300; }
  let b = null, bd = L.cw * 1.25;
  for (const o of d.legal) {
    let dist;
    if (typeof o.to === 'number') { const ys = colY[o.to], y = ys && ys.length ? ys[ys.length - 1] : L.y0, dy = c.y < y - L.ch * .9 ? y - L.ch * .9 - c.y : c.y > y + L.ch * 1.4 ? c.y - y - L.ch * 1.4 : 0; dist = Math.hypot(c.x - L.cols[o.to], dy); }
    else { const f = L.f[+o.to[1]]; dist = Math.min(Math.hypot(c.x - f.x, c.y - f.y), L.land ? Math.abs(c.x - f.x) : c.y < L.f[0].y + L.ch * .55 && Math.abs(c.x - L.f[1].x) < L.cw * 2.6 ? L.cw : 1e9); }
    if (dist < bd) { bd = dist; b = o; }
  }
  if (b) act(b.m); else Sound.card(.4);
}
cv.addEventListener('pointerdown', e => {
  Sound.start(); if (press || e.button > 0) return;
  finger = { x: e.clientX, y: e.clientY }; idle = 0;
  if (won) { if (won > .4 && won < 3.6) won = .01; return; }
  if (!canPlay()) return;
  try { cv.setPointerCapture(e.pointerId); } catch (x) {}
  const h = hit(e.clientX, e.clientY); press = { id: e.pointerId, x: e.clientX, y: e.clientY, h, touch: e.pointerType !== 'mouse' };
  if (h && h.p === 's') { tap(h); press.h = null; }        // the deck answers on touch-down
});
cv.addEventListener('pointermove', e => {
  if (finger) { finger.x = e.clientX; finger.y = e.clientY; } else if (e.pointerType === 'mouse' && !press) { light.x = lerp(light.x, e.clientX, .05); }
  if (!press || press.id !== e.pointerId) return;
  if (drag) { drag.px = e.clientX; drag.py = e.clientY; return; }
  if (press.h && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (press.touch ? 8 : 5)) {
    const d = canPlay() && pick(press.h); if (!d) { press.h = null; return; }
    const c = C[d.ids[0]]; drag = { ...d, px: e.clientX, py: e.clientY, ox: press.x - c.x, oy: press.y - c.y, up: 0, touch: press.touch }; for (const id of d.ids) C[id].held = true; Sound.card(.5);
  }
});
const lift = e => { finger = null; if (!press || press.id !== e.pointerId) return; const p = press; press = null; if (drag) drop(); else if (e.type === 'pointerup' && p.h && canPlay()) tap(p.h); };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
for (const k of ['touchend', 'click', 'keydown']) addEventListener(k, () => Sound.start(), { passive: true });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey && e.key !== 'z' || e.altKey) return; const k = e.key.toLowerCase();
  if (k === 'escape') { if (sheet && sheet !== 'homeS' && sheetClosable()) close(); else if (mode && !sheet) openMenu(); }
  else if (!mode || sheet) return; else if (k === 'z' || k === 'u') undo(); else if (k === 'h') hint(); else if ((k === ' ' || k === 'd') && canPlay()) { e.preventDefault(); act({ k: 'draw' }); }
});

// ---------------------------------------------------------------- heads-up display
function hud(ev) {
  if (!s) return;
  const goal = $('goal'), chain = $('chain'), up = ev && ev.some(e => e.pts || e.e === 'sweep');
  $('where').textContent = mode === 'journey' ? `Sky ${run.n}: ${Gfx.SKIES[(run.n - 1) % 8].name}` : mode === 'daily' ? 'Daily deal' : s.draw === 3 ? 'Classic, draw three' : 'Classic';
  if (mode !== 'classic') $('side').textContent = sideV = mode === 'daily' && save.daily[run.day] ? 'Best ' + fmt(save.daily[run.day].score) : '';
  const badge = (b, n, off) => { b.querySelector('i').textContent = n < 0 ? '' : n; b.disabled = off; };
  badge($('undoB'), s.undos, !hist.length || s.undos === 0); badge($('hintB'), s.hints, s.hints === 0);
  if (s.chain > 0) { chain.classList.add('on'); chain.classList.remove('out'); chain.firstElementChild.textContent = '×' + s.chain; if (up) { chain.classList.remove('up'); void chain.offsetWidth; chain.classList.add('up'); } }
  else if (!ev || !ev.some(e => e.e === 'break')) chain.classList.remove('on');
  const n = R.pipsMax(s), p = $('pips'); if (p.childElementCount !== n) p.innerHTML = Flame.repeat(n); [...p.children].forEach((x, i) => x.classList.toggle('off', i >= s.pips));
  Sound.heat(1 - Math.exp(-s.chain / 16));
  goal.hidden = !s.target; if (s.target) { goal.classList.toggle('go', s.hit); goal.firstElementChild.style.width = clamp(s.score / s.target * 100, 0, 100) + '%'; goal.lastElementChild.textContent = s.hit ? 'Next sky' : 'Goal ' + fmt(s.target); goal.setAttribute('aria-label', s.hit ? 'Travel to the next sky' : `Goal: ${s.target} points`); }
}
function coins() {
  const list = s ? Object.keys(s.charms) : [];
  $('coins').innerHTML = list.map(k => `<i class="t${R.CHARMS[k].tier}" data-k="${k}">${Icon(k)}</i>`).join('');
}

// ---------------------------------------------------------------- dealing
function begin(opts) {
  clearTimeout(stuckT); s = R.deal(opts); hist = []; auto = won = 0; drag = press = null; shown = 0; clock = 0; ptsV = '';
  body.classList.remove('home', 'fly'); freeLanterns(); open(null); coins(); measure(); hud();
  for (const c of C) { c.fly = null; c.home = 0; c.held = false; c.glow = c.flash = 0; c.face = Math.PI; c.x = L.stock.x; c.y = L.stock.y; c.vx = c.vy = 0; c.z = 0; c.k = 210; c.scale = 1; c.alpha = 1; c.snd = 0; }
  place();
  let i = 0; for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) if (r < s.t[c].length) { const k = C[s.t[c][r]]; k.wait = .12 + i++ * .034; k.snd = 1; }
  for (let q = 0; q < 4; q++) if (s.f[q]) C[q * 13].wait = 1.2;
  Sound.shuffle(); busy = 1; setTimeout(() => { busy = 0; }, calm ? 200 : 1250); idle = 0; store();
}
function dealSky() {
  const r = R.rng(run.seed + run.n * 101), b = Deals.journey; goSky(run.n - 1, 2.4);
  begin({ seed: b[R.pickDeal(run.n, r, b.length)], draw: 1, passes: 2, charms: { ...run.charms }, undos: 5, hints: 3, target: R.target(run.n), strict: run.n > 8 });
}
function startJourney() { mode = 'journey'; run = { n: 1, charms: {}, total: 0, seed: (Math.random() * 1e9) | 0, stars: 0, chain: 0 }; dealSky(); }
const dayNo = k => Math.round(Date.parse(k + 'T12:00:00Z') / 864e5);
function startDaily() {
  const day = today(), n = dayNo(day), b = Deals.journey, r = R.rng(n * 977), charms = {}; for (const k of R.offer({}, r, 2)) charms[k] = 1;
  mode = 'daily'; run = { day, charms }; goSky(n * 5, 2); begin({ seed: b[(r() * b.length * .7) | 0], draw: 1, passes: 2, charms, undos: 5, hints: 3 });
}
function startClassic(same) {
  const b = save.set.draw === 3 ? Deals.three : Deals.one; mode = 'classic'; run = { seed: same || b[(Math.random() * b.length) | 0] }; if (!same) save.classic.played++;
  goSky((Math.random() * 8) | 0, 2); begin({ seed: run.seed, draw: save.set.draw, passes: 0 });
}
function resume() {
  const g = save.game; if (!g || !g.s || !Array.isArray(g.s.t)) return false;
  ({ mode, s, run } = g); clock = g.clock || 0; hist = []; shown = s.score; body.classList.remove('home', 'fly'); freeLanterns(); goSky(g.sky || 0, 1.5); open(null); coins(); measure(); hud();
  for (const c of C) { c.fly = null; c.wait = 0; c.held = false; } place(true); idle = 0;
  if (s.done) finish(); else if (R.runsOut(s)) auto = .6; else if (R.stuck(s)) stuckT = setTimeout(noMoves, 900);
  return true;
}

// ---------------------------------------------------------------- endings
function win() {
  auto = 0; clearTimeout(stuckT); Sound.win(); kick = 1.4; body.classList.add('fly');
  const list = []; for (let r = 12; r >= 0; r--) for (let q = 0; q < 4; q++) list.push(q * 13 + r);
  const gap = calm ? .004 : .052; list.forEach((id, i) => { const c = C[id]; c.fly = { t: -.55 - i * gap, len: calm ? .5 : 2.5, a: i * .03, x: c.tx, y: c.ty }; c.home = 0; });
  won = calm ? 1.2 : 5.1;
}
function finish() {
  won = 0; for (const c of C) { c.fly = null; c.show = 0; }
  if (mode === 'journey') { if (s.hit) travel(); else endJourney(); } else if (mode === 'daily') endDaily(); else endClassic();
}
function noMoves() {
  if (!mode || sheet || s.done) return;
  const u = s.undos !== 0 && hist.length, list = [];
  if (mode === 'journey' && s.hit) { travel(); return; }
  if (u) list.push(['Undo the last move', () => { open(null); undo(); }, 1]);
  if (mode === 'journey') list.push(['End the journey', endJourney, !u]); else if (mode === 'daily') list.push(['Finish', endDaily, !u]);
  else list.push(['New deal', () => startClassic(), !u], ['Try this deal again', () => startClassic(s.seed)], ['Home', goHome]);
  result('No moves left', mode === 'journey' ? `${fmt(Math.max(0, s.target - s.score))} points short of the next sky` : mode === 'daily' ? 'The deck has run out.' : 'This one is stuck.', fmt(s.score), [['Cards home', R.homeCount(s)], ['Best chain', '×' + s.best], ['Moves', s.moves]], 0, list);
}
function addStars(n) { const a = save.stars; save.stars += n; return a; }
function travel() {
  const clear = s.done, got = clear ? 3 : 1; run.total += s.score; run.chain = Math.max(run.chain, s.best); run.stars += got; addStars(got); save.best.sky = Math.max(save.best.sky, run.n); save.best.chain = Math.max(save.best.chain, s.best);
  body.classList.add('fly'); freeLanterns(); auto = 0; clearTimeout(stuckT);
  run.n++; run.offer = R.offer(run.charms, R.rng(run.seed + run.n * 577), clear ? 2 : 1); run.cleared = clear; s.left = true; run.pick = true;
  goSky(run.n - 1, 2.8); Sound.goal(); store(); offer();
}
function offer() {
  const name = Gfx.SKIES[(run.n - 1) % 8].name, el = $('pickS'); if (!run.offer.length) { run.pick = false; dealSky(); return; }
  for (const c of C) { c.show = 0; c.fly = null; }
  el.querySelector('h2').textContent = name; el.querySelector('.lead').textContent = run.n === 9 ? `You crossed all eight skies. From here on only points count: goal ${fmt(R.target(run.n))}.` : run.cleared ? `Table cleared: 3 stars and finer charms. Goal ${fmt(R.target(run.n))}.` : `Sky ${run.n}. Goal ${fmt(R.target(run.n))}.`;
  const box = $('cards'), go = $('take'); box.className = ''; go.disabled = true; go.innerHTML = '<b>Choose a charm</b>'; let sel = null;
  box.innerHTML = run.offer.map(k => { const c = R.CHARMS[k], n = (run.charms[k] || 0) + 1; return `<button class="charm t${c.tier}" data-k="${k}"><span class="g">${Icon(k)}</span><b>${c.name}</b><p>${c.text}</p><em>${n > 1 ? 'Level ' + n : c.tier === 3 ? 'Brilliant' : c.tier === 2 ? 'Rare' : ''}</em></button>`; }).join('');
  box.onclick = e => { const b = e.target.closest('.charm'); if (!b) return; if (sel === b) return go.onclick(); sel = b; box.className = 'has'; for (const x of box.children) x.classList.toggle('sel', x === b); go.disabled = false; go.innerHTML = `<b>Take ${R.CHARMS[b.dataset.k].name}</b>`; Sound.tap(); };
  go.onclick = () => { if (!sel) return; const k = sel.dataset.k; sel = null; run.charms[k] = (run.charms[k] || 0) + 1; run.pick = false; run.offer = null; Sound.pick(); dealSky(); };
  open('pickS');
}
function endJourney() {
  const total = run.total + s.score, best = total > save.best.score, far = run.n; save.best.score = Math.max(save.best.score, total); save.best.sky = Math.max(save.best.sky, far - 1); save.best.chain = Math.max(save.best.chain, s.best);
  const chain = Math.max(run.chain, s.best), sky = Gfx.SKIES[(far - 1) % 8].name, got = run.stars; Sound.over(); leave();
  result(best && total ? 'Your best journey yet' : 'The lanterns drift on', `You reached sky ${far}, ${sky}.`, fmt(total), [['Best chain', '×' + chain], ['Stars earned', got], ['Furthest sky', Math.max(save.best.sky + 1, far)]], got, [['New journey', startJourney, 1], ['Home', goHome]]);
}
function endDaily() {
  const d = run.day, old = save.daily[d], first = s.done && !(old && old.clear), score = s.score, clear = s.done; if (first) addStars(3);
  save.daily[d] = { score: Math.max(score, old ? old.score : 0), clear: clear || !!(old && old.clear) };
  const keys = Object.keys(save.daily).sort(); while (keys.length > 60) delete save.daily[keys.shift()];
  const b = save.daily[d].score, ch = s.best, hm = R.homeCount(s); leave();
  result(clear ? 'Daily deal cleared' : 'Daily deal done', !old ? 'First score of the day.' : score >= b ? 'Your best score today.' : `Best today: ${fmt(b)}`, fmt(score), [['Best chain', '×' + ch], ['Cards home', hm], ['Stars earned', first ? 3 : 0]], first ? 3 : 0, [['Play it again', startDaily, 1], ['Home', goHome]]);
}
function endClassic() {
  const c = save.classic, secs = Math.round(clock), best = s.score > save.best.classic; c.won++; c.run++; c.bestRun = Math.max(c.bestRun, c.run); const fast = !c.fast || secs < c.fast; if (fast) c.fast = secs; save.best.classic = Math.max(save.best.classic, s.score); save.best.chain = Math.max(save.best.chain, s.best); addStars(2);
  const score = s.score, ch = s.best, mv = s.moves; leave();
  result('Cleared', best ? 'Your best classic score.' : fast ? 'Your fastest clear.' : `Best score: ${fmt(save.best.classic)}`, fmt(score), [['Time', time(secs)], ['Best chain', '×' + ch], ['Moves', mv]], 2, [['Deal again', () => startClassic(), 1], ['Home', goHome]]);
}
function leave() { clearTimeout(stuckT); auto = won = 0; for (const c of C) { c.show = 0; c.fly = null; } freeLanterns(); body.classList.add('fly'); const keep = s; mode = null; s = null; body.classList.add('home'); store(); return keep; }
function result(title, lead, big, facts, got, btns) {
  const el = $('overS'); el.querySelector('h2').textContent = title; el.querySelector('.lead').textContent = lead; $('big').textContent = big;
  $('facts').innerHTML = facts.map(f => `<div><dt>${f[0]}</dt><dd>${f[1]}</dd></div>`).join('');
  const bar = $('star'), next = Object.values(Art.DECKS).find(d => d.stars > save.stars - got) || null; bar.hidden = !got || !next;
  if (got && next) {
    const prev = Object.values(Art.DECKS).filter(d => d.stars < next.stars).pop().stars, at = v => clamp((v - prev) / (next.stars - prev) * 100, 0, 100), u = bar.querySelector('u'); u.style.width = at(save.stars - got) + '%'; setTimeout(() => { u.style.width = at(save.stars) + '%'; }, 60);
    bar.lastElementChild.textContent = save.stars >= next.stars ? `New deck unlocked: ${next.name}` : `${next.stars - save.stars} more ${next.stars - save.stars === 1 ? 'star' : 'stars'} to unlock the ${next.name} deck`;
    if (save.stars >= next.stars) btns.splice(1, 0, ['See the new deck', () => { goHome(); openDecks(); }]);
  }
  buttons($('overB'), btns); open('overS');
}
function buttons(box, list) { box.innerHTML = ''; for (const [label, fn, main, warn] of list) { const b = document.createElement('button'); b.className = main ? 'main' : 'quiet'; if (main) { const x = document.createElement('b'); x.textContent = label; b.append(x); } else b.textContent = label; b.onclick = () => { if (warn && !b.classList.contains('warn')) { b.classList.add('warn'); b.textContent = warn; return; } Sound.tap(); fn(); }; box.append(b); } }

// ---------------------------------------------------------------- screens
const sheetIs = k => sheet === k, sheetClosable = () => ['menuS', 'charmS', 'classicS', 'deckS'].includes(sheet);
function open(id) { for (const e of document.querySelectorAll('.sheet.open')) if (e.id !== id) e.classList.remove('open'); sheet = id; if (id) { $(id).classList.add('open'); $(id).scrollTop = 0; } idle = 0; }
function close() { open(mode ? null : 'homeS'); }
function goHome() { if (mode) { store(); save.game = { mode, s, run, clock, sky: skyNow }; } const g = save.game; mode = null; s = null; clearTimeout(stuckT); auto = won = 0; drag = press = null; for (const c of C) { c.show = 0; c.fly = null; c.held = false; } $('fx').textContent = ''; freeLanterns(); save.game = g; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} body.classList.add('home'); body.classList.remove('fly'); nextDrift = t + 16; measure(); homeText(); open('homeS'); }
function homeText() {
  const g = save.game, on = m => g && g.mode === m, set = (id, v) => { $(id).querySelector('span').textContent = v; };
  set('goJ', on('journey') ? `Continue at sky ${g.run.n}` : save.best.sky ? `Furthest: sky ${save.best.sky + 1}. Best: ${fmt(save.best.score)}` : 'Chain plays, gather charms, cross eight skies');
  const d = save.daily[today()]; set('goD', on('daily') && g.run.day === today() ? 'Continue' : d ? 'Best ' + fmt(d.score) : 'New today');
  set('goC', on('classic') ? 'Continue' : save.classic.won ? `${save.classic.won} won` : 'Draw one or three');
  const next = Object.values(Art.DECKS).find(x => x.stars > save.stars); set('goK', `${save.stars} ${save.stars === 1 ? 'star' : 'stars'}. ${next ? `${next.stars - save.stars} more for the ${next.name} deck` : 'Every deck unlocked'}`);
}
function openMenu() {
  const list = [['Resume', close, 1]];
  if (mode === 'journey') list.push(['Home', goHome], ['End this journey', endJourney, 0, 'Tap again to end it']);
  else if (mode) list.push(['Restart this deal', () => mode === 'daily' ? startDaily() : startClassic(s.seed)], ...(mode === 'classic' ? [['New deal', () => { save.classic.run = 0; startClassic(); }]] : []), ['Home', goHome]);
  $('menuS').querySelector('h2').textContent = 'Paused'; buttons($('menuBtns'), list); open('menuS');
}
function openDecks() {
  const box = $('decks'); box.innerHTML = '';
  for (const [k, d] of Object.entries(Art.DECKS)) {
    const b = document.createElement('button'), ok = save.stars >= d.stars; b.className = (k === save.deck ? 'on ' : '') + (ok ? '' : 'lock'); b.append(Art.sample(k, 150, "'Abril Fatface', Georgia, serif")); b.append(ok ? d.name : d.stars + ' stars');
    b.onclick = () => { if (!ok) { Sound.no(); $('deckL').textContent = `The ${d.name} deck unlocks at ${d.stars} stars.`; return; } save.deck = k; loadDeck(); store0(); Sound.pick(); openDecks(); }; box.append(b);
  }
  $('deckL').textContent = `You have ${save.stars} ${save.stars === 1 ? 'star' : 'stars'}. Earn them by passing skies and clearing tables.`; open('deckS');
}
const store0 = () => { const g = save.game; store(); if (!mode && g) { save.game = g; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} } };
function segs() { for (const g of document.querySelectorAll('.seg')) for (const b of g.children) { const on = +b.dataset.v === +save.set[g.dataset.set]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
document.addEventListener('click', e => {
  const b = e.target.closest('.seg button'); if (b) { const k = b.parentNode.dataset.set; save.set[k] = +b.dataset.v; segs(); Sound.on = !!save.set.sound; Sound.music = !!save.set.music; Sound.apply(); Sound.tap(); if (k === 'left') { measure(); place(); idle = 0; } store0(); }
  if (e.target.closest('[data-close]')) { Sound.tap(); close(); if (!mode) homeText(); }
});
$('menuB').onclick = () => { if (mode && !sheet && !won) openMenu(); };
$('undoB').onclick = undo; $('hintB').onclick = hint;
$('goal').onclick = () => { if (s && s.hit && !won && !sheet && !s.left) travel(); };
$('coins').onclick = () => { if (!mode || sheet || won) return; $('clist').innerHTML = Object.keys(s.charms).map(k => `<div><i>${Icon(k)}</i><p style="margin:0"><b>${R.CHARMS[k].name}${s.charms[k] > 1 ? ', level ' + s.charms[k] : ''}</b><span>${R.CHARMS[k].text}</span></p></div>`).join(''); open('charmS'); };
const cont = m => { const g = save.game; if (!g || g.mode !== m || (m === 'daily' && g.run.day !== today())) return false; if (g.run.pick) { mode = m; run = g.run; s = g.s; body.classList.remove('home'); body.classList.add('fly'); goSky(run.n - 1, 1); offer(); return true; } return resume(); };
$('goJ').onclick = () => { Sound.tap(); cont('journey') || startJourney(); };
$('goD').onclick = () => { Sound.tap(); cont('daily') || startDaily(); };
$('goC').onclick = () => { Sound.tap(); if (cont('classic')) return; const c = save.classic; $('cstats').innerHTML = c.won ? [['Won', c.won], ['Fastest', time(c.fast)], ['Best score', fmt(save.best.classic)]].map(f => `<div><dt>${f[0]}</dt><dd>${f[1]}</dd></div>`).join('') : ''; segs(); open('classicS'); };
$('cGo').onclick = () => { Sound.tap(); startClassic(); };
$('goK').onclick = () => { Sound.tap(); openDecks(); };

// ---------------------------------------------------------------- start
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode) store(); Sound.sleep(); } else { Sound.wake(); last = performance.now(); idle = 0; } });
let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => resize()); });
document.addEventListener('gesturestart', e => e.preventDefault());
Sound.on = !!save.set.sound; Sound.music = !!save.set.music; segs();
if (!Art.DECKS[save.deck] || Art.DECKS[save.deck].stars > save.stars) save.deck = 'pearl';
measure(); resize(true); goSky((Math.random() * 8) | 0); homeText();
const go = () => { loadDeck(); last = performance.now(); requestAnimationFrame(frame); };
Promise.race([document.fonts.load("40px 'Abril Fatface'", 'AKQJ10'), new Promise(r => setTimeout(r, 2500))]).then(go, go);
window.__game = { get s() { return s; }, set s(v) { s = v; }, get run() { return run; }, save, act, hint, undo, travel, place, hud, C, get L() { return L; }, V, get mode() { return mode; }, get sheet() { return sheet; }, get auto() { return auto; }, goSky, store, get won() { return won; } };
})();
