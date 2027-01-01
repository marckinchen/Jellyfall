/* Ties it together: ROM loading and storage, touch / keyboard / gamepad input, sound, timing, menus. */
(() => {
'use strict';
const $ = id => document.getElementById(id), body = document.body, FPS = 1e6 / (260 * 64);
let m = null, hd = null, running = false, paused = false, prefs = { gfx: 'hd', snd: '1', side: 'left' };

// ---------- storage (works without it, just forgets) ----------
const db = { open: null, get(k) { return this.tx('readonly', s => s.get(k)); }, set(k, v) { return this.tx('readwrite', s => s.put(v, k)); }, del(k) { return this.tx('readwrite', s => s.delete(k)); },
  tx(mode, f) { this.open = this.open || new Promise((ok, no) => { const r = indexedDB.open('stargate-hd', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); return this.open.then(d => new Promise((ok, no) => { const q = f(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); })); } };
const quiet = f => { try { const p = f(); return p && p.catch ? p.catch(() => undefined) : Promise.resolve(p); } catch (e) { return Promise.resolve(undefined); } };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('stargate-hd-prefs') || '{}')); } catch (e) {}
const savePrefs = () => { try { localStorage.setItem('stargate-hd-prefs', JSON.stringify(prefs)); } catch (e) {} };

// ---------- sound ----------
const snd = { ctx: null, ring: new Float32Array(16384), r: 0, w: 0, last: 0 };
function startSound() {
  if (snd.ctx) { if (snd.ctx.state !== 'running') quiet(() => snd.ctx.resume()); return; }
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // plays even with the mute switch on
    const c = snd.ctx = new (window.AudioContext || window.webkitAudioContext)(), n = c.createScriptProcessor(1024, 0, 1), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
    hp.type = 'highpass'; hp.frequency.value = 28; lp.type = 'lowpass'; lp.frequency.value = 9500; g.gain.value = .55;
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
const held = {}, touch = { x: 0, y: 0 }, keys = {}, pulse = []; let revT = 0, fireT = 0;
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', KeyJ: 'fire', KeyB: 'bomb', KeyK: 'bomb', KeyI: 'inviso', KeyL: 'inviso', KeyH: 'hyper', Enter: 'start' };
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (e.code === 'Escape' || e.code === 'KeyP') { if (running) (paused ? resume : pause)(); return; } if (!k || !running || paused) return; e.preventDefault(); body.classList.add('keys'); startSound(); if (k === 'start' && !e.repeat) startGame(); keys[k] = true; });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; for (const k in held) held[k] = false; });

const zone = $('stickZone'), stick = $('stick'), knob = $('knob'); let sid = null, ox = 0, oy = 0;
const R = 48, moveStick = (x, y) => { let dx = x - ox, dy = y - oy; const d = Math.hypot(dx, dy); if (d > R * 1.25) { ox += dx * (1 - R * 1.25 / d); oy += dy * (1 - R * 1.25 / d); place(); dx = x - ox; dy = y - oy; } touch.x = dx / R; touch.y = dy / R; const k = Math.min(1, R / (Math.hypot(dx, dy) || 1)); knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; };
const place = () => { const b = zone.getBoundingClientRect(); stick.style.left = ox - b.left + 'px'; stick.style.top = oy - b.top + 'px'; };
zone.addEventListener('pointerdown', e => { if (sid !== null) return; e.preventDefault(); startSound(); sid = e.pointerId; quiet(() => zone.setPointerCapture(sid)); ox = e.clientX; oy = e.clientY; place(); stick.classList.add('live'); moveStick(ox, oy); body.classList.remove('keys'); });
zone.addEventListener('pointermove', e => { if (e.pointerId === sid) moveStick(e.clientX, e.clientY); });
const dropStick = e => { if (e.pointerId !== sid) return; sid = null; touch.x = touch.y = 0; stick.classList.remove('live'); knob.style.transform = ''; stick.style.left = stick.style.top = ''; };
zone.addEventListener('pointerup', dropStick); zone.addEventListener('pointercancel', dropStick);
for (const b of document.querySelectorAll('.act')) { // capture-free, so a thumb can roll from Fire onto Bomb
  const k = b.dataset.k, on = v => { held[k] = v; b.classList.toggle('down', v); };
  b.addEventListener('pointerdown', e => { e.preventDefault(); startSound(); quiet(() => b.setPointerCapture(e.pointerId)); on(true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => on(false));
}
for (const t of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('.sheet')) e.preventDefault(); }, { passive: false });

const idle = () => !!(m && m.ram[0x9C91] & 0x80); // the ROM's own "no game in progress" flag
function startGame() { if (!m || pulse.length || !idle()) return; pulse.push(['coin', 8], ['', 26], ['p1', 8], ['', 30]); }
function input() {
  const g = padState(), want = k => !!(held[k] || keys[k] || g[k]);
  let x = touch.x + (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + g.x, y = touch.y + (keys.down ? 1 : 0) - (keys.up ? 1 : 0) + g.y, a = 0, b = 0;
  const right = x > .36, left = x < -.36, facingLeft = !!(m.ram[0x9C92] & 0x80);
  if (y < -.3) b |= 1; if (y > .3) a |= 0x80;
  if ((right && facingLeft) || (left && !facingLeft)) { if (revT++ % 8 < 4) a |= 0x40; } else { revT = 0; if (right || left) a |= 2; }
  if (idle() || !(right || left)) a &= ~0x42;
  if (want('fire')) { if (fireT++ % 8 < 4) a |= 1; } else fireT = 0;
  if (want('bomb')) a |= 4; if (want('hyper')) a |= 8; if (want('inviso')) b |= 2;
  let c = 0; if (pulse.length) { const p = pulse[0]; if (p[0] === 'coin') c |= 0x10; if (p[0] === 'p1') a |= 0x20; if (--p[1] <= 0) pulse.shift(); }
  m.pia0.inA = a; m.pia0.inB = b; m.pia1.inA = c;
}
let padStart = false;
function padState() {
  const s = { x: 0, y: 0 }; let list; try { list = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return s; }
  for (const p of list) { if (!p || !p.connected) continue; const B = i => p.buttons[i] && p.buttons[i].pressed; s.x = (Math.abs(p.axes[0]) > .3 ? p.axes[0] : 0) + (B(15) ? 1 : 0) - (B(14) ? 1 : 0); s.y = (Math.abs(p.axes[1]) > .3 ? p.axes[1] : 0) + (B(13) ? 1 : 0) - (B(12) ? 1 : 0); s.fire = B(0) || B(7); s.bomb = B(1); s.inviso = B(2) || B(6); s.hyper = B(3); const st = B(9); if (st && !padStart) startGame(); padStart = st; break; }
  return s;
}

// ---------- layout ----------
let quality = 1;
function layout() {
  if (!hd) return; const W = innerWidth, H = innerHeight, cs = getComputedStyle(document.documentElement), c = $('screen'), probe = $('menuBtn').getBoundingClientRect(), top = Math.max(0, probe.top - 8), port = H > W;
  let dpr = Math.min(devicePixelRatio || 1, 3) * quality, w = W, h = H, y = 0;
  if (port) { y = top + 52; h = Math.min(Math.round(W * .84), H - 260); document.documentElement.style.setProperty('--gameEnd', y + h + 'px'); }
  const area = w * h * dpr * dpr; if (area > 3.1e6) dpr *= Math.sqrt(3.1e6 / area);
  c.style.top = y + 'px'; c.style.height = h + 'px'; hd.resize(w * dpr, h * dpr, port ? 0 : Math.round(Math.min(8, H * .02) * dpr));
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250));

// ---------- main loop ----------
let wasIdle = true, prev = 0, acc = 0, slow = 0, count = 0, nvTimer = 0;
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(100, now - prev); prev = now; if (!running || paused || document.hidden) return;
  let n; if (Math.abs(dt - 16.67) < 2.4) { n = 1; acc = 0; } else { acc += dt * FPS / 1000; n = Math.min(3, Math.floor(acc + .02)); acc -= n; if (acc > 2) acc = 0; }
  if (!n) return;
  for (let i = 0; i < n; i++) { input(); m.runFrame(false); pushSound(); }
  hd.draw({ classic: prefs.gfx === 'classic' });
  const free = idle(); if (free && !wasIdle) quiet(() => db.del('state')); wasIdle = free; $('play').classList.toggle('on', free && !pulse.length);
  if (m.nvDirty && ++nvTimer > 90) { nvTimer = 0; m.nvDirty = false; const nv = m.nv.slice(); quiet(() => db.set('nv', nv)); }
  slow += dt; if (++count === 90) { if (slow / 90 > 21 && quality > .5) { quality *= .82; layout(); } slow = count = 0; }
}

// ---------- power-up ----------
const wait = () => new Promise(r => setTimeout(r, 16)); let looping = false;
async function boot(roms, fresh) {
  $('msg').className = ''; $('msg').textContent = 'Powering up the board and running its self-test…'; $('load').hidden = false; $('menu').hidden = true; body.classList.add('busy', 'loading'); running = false; await wait(); await wait();
  if (!m) m = window.stargate = createMachine(roms, { sampleRate: snd.ctx ? snd.ctx.sampleRate : 44100 }); // the chips are checksummed, so any accepted ROM is this same ROM
  pulse.length = 0; m.pia0.inA = m.pia0.inB = m.pia1.inA = 0;
  const nv = await quiet(() => db.get('nv')), saved = fresh ? undefined : await quiet(() => db.get('state')); if (nv && nv.length === 0x400) m.nv.set(nv);
  if (saved && saved.ram && saved.ram.length === 0xC000) m.load(saved);
  else {
    m.reset(); const live = () => m.ram[0x9C91] & 0x80;
    // run the self-test at full speed; a board with blank settings memory asks for the Advance button once
    for (let f = 0; f < 2400; f++) { m.pia1.inA = f > 760 && f % 120 < 12 && !live() ? 2 : 0; m.runFrame(true); if (live() && f > 400) { m.pia1.inA = 0; for (let k = 0; k < 30; k++) m.runFrame(true); break; } if (f % 200 === 199) await wait(); }
    m.pia1.inA = 0; quiet(() => db.del('state'));
  }
  if (!hd) hd = createHD($('screen'), m);
  body.classList.remove('loading', 'busy'); $('load').hidden = true; running = true; paused = false; layout(); hd.draw({ classic: prefs.gfx === 'classic' }); prev = performance.now();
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
for (const k of ['gfx', 'snd', 'side']) for (const b of document.querySelectorAll(`[data-${k}]`)) b.addEventListener('click', () => { prefs[k] = b.dataset[k]; savePrefs(); sync(); if (k === 'gfx' && hd) hd.draw({ classic: prefs.gfx === 'classic' }); });
$('menuBtn').addEventListener('click', pause); $('resume').addEventListener('click', resume); $('play').addEventListener('click', () => { startSound(); startGame(); });
$('quit').addEventListener('click', () => { boot(null, true).catch(fail); });
$('forget').addEventListener('click', () => { quiet(() => db.del('rom')); quiet(() => db.del('state')); running = false; $('menu').hidden = true; $('load').hidden = false; body.classList.add('loading'); $('msg').className = ''; $('msg').textContent = 'ROM removed from this phone. Pick a zip to play again.'; });
document.addEventListener('visibilitychange', () => { if (document.hidden && !idle()) pause(); });
addEventListener('pagehide', () => { if (!idle()) pause(); });
$('screen').addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });

sync(); window.stargateDebug = { get hd() { return hd; }, get prefs() { return prefs; }, pause, resume, startGame, touch, held };
quiet(() => db.get('rom')).then(r => { if (r && r.main && r.bank && r.sound) boot(r).catch(fail); });
if ('serviceWorker' in navigator && window.top === window && /^https?:$/.test(location.protocol)) quiet(() => navigator.serviceWorker.register('sw.js'));
})();
