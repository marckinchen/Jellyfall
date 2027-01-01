/* Ties it together: ROM loading and storage, touch / keyboard / gamepad input, sound, timing, menus. */
(() => {
'use strict';
const $ = id => document.getElementById(id), body = document.body, FPS = 3072000 / (264 * 192);
let m = null, hd = null, running = false, paused = false, prefs = { gfx: 'hd', snd: '1', side: 'left' };

// ---------- storage (works without it, just forgets) ----------
const db = { open: null, get(k) { return this.tx('readonly', s => s.get(k)); }, set(k, v) { return this.tx('readwrite', s => s.put(v, k)); }, del(k) { return this.tx('readwrite', s => s.delete(k)); },
  tx(mode, f) { this.open = this.open || new Promise((ok, no) => { const r = indexedDB.open('kong-hd', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); return this.open.then(d => new Promise((ok, no) => { const q = f(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); })); } };
const quiet = f => { try { const p = f(); return p && p.catch ? p.catch(() => undefined) : Promise.resolve(p); } catch (e) { return Promise.resolve(undefined); } };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('kong-hd-prefs') || '{}')); } catch (e) {}
const savePrefs = () => { try { localStorage.setItem('kong-hd-prefs', JSON.stringify(prefs)); } catch (e) {} };

// ---------- sound ----------
const snd = { ctx: null, ring: new Float32Array(16384), r: 0, w: 0, last: 0 };
function startSound() {
  if (snd.ctx) { if (snd.ctx.state !== 'running') quiet(() => snd.ctx.resume()); return; }
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // plays even with the mute switch on
    const c = snd.ctx = new (window.AudioContext || window.webkitAudioContext)(), n = c.createScriptProcessor(1024, 0, 1), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
    hp.type = 'highpass'; hp.frequency.value = 28; lp.type = 'lowpass'; lp.frequency.value = 7000; g.gain.value = .55;
    n.onaudioprocess = e => { const o = e.outputBuffer.getChannelData(0), on = prefs.snd === '1' && running && !paused; for (let i = 0; i < o.length; i++) { if (snd.r < snd.w) snd.last = snd.ring[snd.r++ & 16383]; else snd.last *= .998; o[i] = on ? snd.last : 0; } };
    n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(c.destination); snd.node = n; quiet(() => c.resume()); if (m) m.setRate(c.sampleRate);
  } catch (e) { snd.ctx = null; }
}
function pushSound() {
  if (!snd.ctx || snd.ctx.state !== 'running') return; const a = m.audio, fill = snd.w - snd.r;
  if (fill < 6000) for (let i = 0; i < a.n; i++) snd.ring[snd.w++ & 16383] = a.buf[i];
  m.setRate(snd.ctx.sampleRate * (fill > 3600 ? .992 : fill < 1900 ? 1.008 : 1)); // stay in step with the screen
}

// ---------- input ----------
const touch = { x: 0, y: 0, jump: false }, keys = {}, pulse = []; let jumpHold = 0, skip = false;
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', KeyJ: 'jump', KeyZ: 'jump', Enter: 'start' };
const pressJump = () => { jumpHold = 3; if (opening()) skip = true; };
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (e.code === 'Escape' || e.code === 'KeyP') { if (running) (paused ? resume : pause)(); return; } if (!k || !running || paused) return; e.preventDefault(); body.classList.add('keys'); startSound(); if (k === 'start' && !e.repeat) startGame(); if (k === 'jump' && !e.repeat) pressJump(); keys[k] = true; });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; touch.jump = false; });

const zone = $('stickZone'), stick = $('stick'), knob = $('knob'); let sid = null, ox = 0, oy = 0;
const R = 48, moveStick = (x, y) => { let dx = x - ox, dy = y - oy; const d = Math.hypot(dx, dy); if (d > R * 1.25) { ox += dx * (1 - R * 1.25 / d); oy += dy * (1 - R * 1.25 / d); place(); dx = x - ox; dy = y - oy; } touch.x = dx / R; touch.y = dy / R; const k = Math.min(1, R / (Math.hypot(dx, dy) || 1)); knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; };
const place = () => { const b = zone.getBoundingClientRect(); stick.style.left = ox - b.left + 'px'; stick.style.top = oy - b.top + 'px'; };
zone.addEventListener('pointerdown', e => { if (sid !== null) return; e.preventDefault(); startSound(); sid = e.pointerId; quiet(() => zone.setPointerCapture(sid)); ox = e.clientX; oy = e.clientY; place(); stick.classList.add('live'); moveStick(ox, oy); body.classList.remove('keys'); });
zone.addEventListener('pointermove', e => { if (e.pointerId === sid) moveStick(e.clientX, e.clientY); });
const dropStick = e => { if (e.pointerId !== sid) return; sid = null; touch.x = touch.y = 0; stick.classList.remove('live'); knob.style.transform = ''; stick.style.left = stick.style.top = ''; };
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, dropStick);
// the whole side of the screen is the Jump button, so there is nothing to aim for
const jz = $('jumpZone'), fingers = new Set(), lift = e => { fingers.delete(e.pointerId); if (!fingers.size) { touch.jump = false; $('jump').classList.remove('down'); } };
jz.addEventListener('pointerdown', e => { e.preventDefault(); startSound(); quiet(() => jz.setPointerCapture(e.pointerId)); fingers.add(e.pointerId); touch.jump = true; pressJump(); $('jump').classList.add('down'); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) jz.addEventListener(t, lift);
for (const t of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.sheet')) e.preventDefault(); }, { passive: false });

const idle = () => !!(m && m.ram[0x007]); // the game's own "nobody is playing" flag
const opening = () => m && !idle() && [7, 8, 0xA].includes(m.ram[0x00A]) && m.ram[0x005] === 3;
function startGame() { if (!m || pulse.length || !idle()) return; pulse.push(['coin', 8], ['', 30], ['p1', 8], ['', 30]); }

// Is there a ladder he could take from here? Same list the game itself uses: x, top, bottom for each one.
let onLevel = false, seek = 0, turns = 0, stall = 0, seekX = 0; // girders slope, and the game only accepts a ladder when his feet are at exactly its height
function ladder(dir, reach) {
  const r = m.ram, x = r[0x203], y = r[0x205] + 8; let best = null, level = false;
  for (let i = 0; i < 21; i++) { const lx = r[0x300 + i]; if (!lx) continue; const end = dir < 0 ? r[0x32A + i] : r[0x315 + i], d = lx - x; if (Math.abs(end - y) <= 3 && Math.abs(d) <= reach && (best === null || Math.abs(d) < Math.abs(best))) { best = d; level = end === y; } }
  onLevel = level; return best;
}
function input() {
  const g = padState(), x = clamp(touch.x + (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + g.x), y = clamp(touch.y + (keys.down ? 1 : 0) - (keys.up ? 1 : 0) + g.y), ax = Math.abs(x), ay = Math.abs(y), r = m.ram; let v = 0;
  const playing = m.ram[0x00A] === 0xC && !idle(), climbing = playing && m.ram[0x215] === 1;
  let h = ax > .3, u = ay > .3;
  if (h && u) { // one direction at a time, and a ladder within reach wins over walking past it
    if (climbing) { if (ay > ax * .6) h = false; else u = false; } else if (playing && ladder(y < 0 ? -1 : 1, 3) !== null && ay > ax * .45) h = false; else if (ay > ax) h = false; else u = false;
  }
  if (h) v |= x > 0 ? 1 : 2;
  if (u) v |= y < 0 ? 4 : 8;
  if (u && playing && !climbing && !r[0x216] && !r[0x217]) { // walk him to a ladder he is close to, and on past its middle if that is where the heights meet
    const d = ladder(y < 0 ? -1 : 1, 11), x0 = r[0x203], belt = r[0x227] === 2; // a conveyor would carry him off again, so there he goes right to the middle
    if (d === null || onLevel && (belt ? Math.abs(d) < 2 : d <= 3 && d >= -4)) seek = 0;
    else if (turns < 3 && stall < 20) { const s = !seek || Math.abs(d) > 5 ? (d > 0 || !d && r[0x207] & 0x80 ? 1 : 2) : seek; if (seek && s !== seek) turns++; seek = s; stall = x0 === seekX ? stall + 1 : 0; seekX = x0; v = s; } // give up if something is in the way
  } else seek = turns = stall = 0;
  if (g.jumped) pressJump();
  if (jumpHold > 0 || touch.jump || keys.jump || g.jump) { v |= 16; if (jumpHold > 0) jumpHold--; }
  let c = 0; if (pulse.length) { const p = pulse[0]; if (p[0] === 'coin') c |= 0x80; if (p[0] === 'p1') c |= 4; if (--p[1] <= 0) pulse.shift(); v = 0; }
  m.in0 = v; m.in2 = c;
}
const clamp = v => Math.max(-1, Math.min(1, v));
let padStart = false, padJump = false;
function padState() {
  const s = { x: 0, y: 0, jump: false, jumped: false }; let list; try { list = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return s; }
  for (const p of list) { if (!p || !p.connected) continue; const B = i => p.buttons[i] && p.buttons[i].pressed; s.x = (Math.abs(p.axes[0]) > .3 ? p.axes[0] : 0) + (B(15) ? 1 : 0) - (B(14) ? 1 : 0); s.y = (Math.abs(p.axes[1]) > .3 ? p.axes[1] : 0) + (B(13) ? 1 : 0) - (B(12) ? 1 : 0); s.jump = B(0) || B(1); s.jumped = s.jump && !padJump; padJump = s.jump; const st = B(9); if (st && !padStart) startGame(); padStart = st; break; }
  return s;
}

// ---------- layout ----------
let quality = 1;
function layout() {
  if (!hd) return; const W = innerWidth, H = innerHeight, probe = $('menuBtn').getBoundingClientRect(), safeTop = Math.max(0, probe.top - 5), port = H > W, cs = getComputedStyle(document.documentElement);
  const sb = parseFloat(getComputedStyle($('load')).paddingBottom) - 16 || 0; let s, x, y;
  if (port) { y = safeTop + 52; s = Math.min(W / 224, (H - y - 176 - sb) / 256); } else { s = (H - 6 - sb * .5) / 256; y = 4; }
  x = (W - 224 * s) / 2; let dpr = Math.min(devicePixelRatio || 1, 3) * quality; const area = W * H * dpr * dpr; if (area > 3.4e6) dpr *= Math.sqrt(3.4e6 / area);
  const root = document.documentElement.style; root.setProperty('--gameEnd', y + 256 * s + 'px'); root.setProperty('--gw', 224 * s + 'px');
  const S = s * dpr, px = Math.round(x * dpr), py = Math.round(y * dpr); hd.layout(W * dpr, H * dpr, { x: px, y: py, s: S });
  const b = $('back').style; b.width = W + 'px'; b.height = H + 'px';
  for (const id of ['main', 'hud']) { const c = $(id); c.style.left = (px - 6 * S) / dpr + 'px'; c.style.top = py / dpr + 'px'; c.style.width = c.width / dpr + 'px'; c.style.height = c.height / dpr + 'px'; c.style.clipPath = port ? `inset(0 ${6 * s}px)` : ''; }
  if (paused) paint();
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250));
function paint() { hd.draw({ classic: prefs.gfx === 'classic' }); const k = hd.shake; $('stage').style.transform = k ? `translateY(${(k / Math.min(devicePixelRatio || 1, 3)).toFixed(2)}px)` : ''; }

// ---------- high scores outlive the power switch ----------
const scores = { a: 0x0B8, b: 0x100, n: 0xAA, last: '' };
const readScores = () => [...m.ram.slice(scores.a, scores.a + 3), ...m.ram.slice(scores.b, scores.b + scores.n)];
function keepScores() { const s = readScores(), k = s.join(); if (k === scores.last) return; scores.last = k; quiet(() => db.set('scores', s)); }

// ---------- main loop ----------
let wasIdle = true, prev = 0, acc = 0, slow = 0, count = 0;
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(100, now - prev); prev = now; if (!running || paused || document.hidden) return;
  if (skip) { for (let i = 0; i < 60 && skip; i++) { m.in0 = 0; m.runFrame(true); if (!opening()) skip = false; } paint(); return; }
  let n; if (Math.abs(dt - 16.67) < 2.4) { n = 1; acc = 0; } else { acc += dt * FPS / 1000; n = Math.min(3, Math.floor(acc + .02)); acc -= n; if (acc > 2) acc = 0; }
  if (!n) return;
  for (let i = 0; i < n; i++) { input(); m.runFrame(false); pushSound(); }
  paint();
  const free = idle(); if (free && !wasIdle) { quiet(() => db.del('state')); keepScores(); } wasIdle = free; $('play').classList.toggle('on', free && !pulse.length); body.classList.toggle('idle', free);
  slow += dt; if (++count === 90) { if (slow / 90 > 21 && quality > .5) { quality *= .82; layout(); } slow = count = 0; }
}

// ---------- power-up ----------
const wait = () => new Promise(r => setTimeout(r, 16)); let looping = false;
async function boot(roms, fresh) {
  $('msg').className = ''; $('msg').textContent = 'Starting the machine…'; $('load').hidden = false; $('menu').hidden = true; body.classList.add('busy', 'loading'); running = false; await wait(); await wait();
  if (!m) m = window.kong = createMachine(roms, { sampleRate: snd.ctx ? snd.ctx.sampleRate : 44100 }); // the chips are checksummed, so any accepted ROM is this same ROM
  pulse.length = 0; skip = false; m.in0 = m.in2 = 0;
  const top = await quiet(() => db.get('scores')), saved = fresh ? undefined : await quiet(() => db.get('state'));
  if (saved && saved.ram && saved.ram.length === 0xC00) m.load(saved);
  else { m.reset(); for (let f = 0; f < 240; f++) m.runFrame(true); if (top && top.length === scores.n + 3) { m.ram.set(top.slice(0, 3), scores.a); m.ram.set(top.slice(3), scores.b); } quiet(() => db.del('state')); }
  scores.last = readScores().join();
  if (!hd) hd = createHD({ back: $('back'), main: $('main'), hud: $('hud') }, m, roms);
  await hd.ready; body.classList.remove('loading', 'busy'); $('load').hidden = true; running = true; paused = false; layout(); paint(); prev = performance.now();
  if (!looping) { looping = true; requestAnimationFrame(loop); }
  if (!idle()) pause();
}
const fail = e => { body.classList.remove('busy'); $('msg').className = 'bad'; $('msg').textContent = e && e.message || 'That did not work.'; };
$('file').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return; startSound();
  try { const bufs = await Promise.all(files.map(f => f.arrayBuffer())); const roms = ROMSet.fromFiles(bufs); quiet(() => db.set('rom', roms)); if (navigator.storage && navigator.storage.persist) quiet(() => navigator.storage.persist()); await boot(roms, true); } catch (err) { fail(err); }
});

// ---------- menus ----------
function pause() { if (!running || paused) return; paused = true; if (!idle()) { const st = m.save(); quiet(() => db.set('state', st)); } $('menu').hidden = false; $('quit').hidden = idle(); sync(); }
function resume() { paused = false; $('menu').hidden = true; prev = performance.now(); startSound(); }
function sync() { for (const k of ['gfx', 'snd', 'side']) for (const b of document.querySelectorAll(`[data-${k}]`)) { const on = b.dataset[k] === prefs[k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } body.classList.toggle('flip', prefs.side === 'right'); }
for (const k of ['gfx', 'snd', 'side']) for (const b of document.querySelectorAll(`[data-${k}]`)) b.addEventListener('click', () => { prefs[k] = b.dataset[k]; savePrefs(); sync(); if (k === 'gfx' && hd) paint(); });
$('menuBtn').addEventListener('click', pause); $('resume').addEventListener('click', resume); $('play').addEventListener('click', () => { startSound(); startGame(); });
$('quit').addEventListener('click', () => { keepScores(); boot(null, true).catch(fail); });
$('forget').addEventListener('click', () => { quiet(() => db.del('rom')); quiet(() => db.del('state')); running = false; $('menu').hidden = true; $('load').hidden = false; body.classList.add('loading'); $('msg').className = ''; $('msg').textContent = 'ROM removed from this phone. Pick a zip to play again.'; });
document.addEventListener('visibilitychange', () => { if (document.hidden && !idle()) pause(); });
addEventListener('pagehide', () => { if (!idle()) pause(); });

sync(); window.kongDebug = { get hd() { return hd; }, get prefs() { return prefs; }, get paused() { return paused; }, pause, resume, startGame, touch, input, ladder };
quiet(() => db.get('rom')).then(r => { if (r && r.main && r.tiles && r.sound) boot(r).catch(fail); });
if ('serviceWorker' in navigator && window.top === window && /^https?:$/.test(location.protocol)) quiet(() => navigator.serviceWorker.register('sw.js'));
})();
