// All sound is made here: plucked notes that climb with the chain, paper snaps, and a slow pad with water.
(function (root) {
'use strict';
let ac = null, master, wet, sfx, mus, padF, noise, timer = 0, rootNote = 196, mood = 0, lastChord = -1;
const A = { on: true, music: true };
const SCALE = [0, 2, 4, 7, 9];
const ROOTS = [196, 174.61, 164.81, 185, 146.83, 207.65, 196, 155.56];
const CHORDS = [[0, 7, 12, 16], [-3, 4, 9, 16], [-7, 5, 9, 12], [-5, 2, 11, 14], [-3, 9, 12, 19], [-7, 0, 9, 16]];
const st = n => Math.pow(2, n / 12);

A.start = () => {
  if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
  const C = root.AudioContext || root.webkitAudioContext; if (!C) return;
  try { ac = new C({ latencyHint: 'interactive' }); } catch (e) { return; }
  build(ac); ac.resume().catch(() => {});
  timer = setInterval(pad, 9000); pad();
};
function build(ctx) {
  master = ctx.createGain(); master.gain.value = .9;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = .004; lim.release.value = .2;
  master.connect(lim).connect(ctx.destination);
  const sr = ctx.sampleRate, n = sr * 2.8 | 0, ir = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (.5 - .4 * t); d[i] = lp * Math.pow(1 - t, 2.6); } }
  const conv = ctx.createConvolver(); conv.buffer = ir;
  wet = ctx.createGain(); wet.gain.value = .5; wet.connect(conv).connect(master);
  sfx = ctx.createGain(); sfx.connect(master); mus = ctx.createGain(); mus.gain.value = 0; mus.connect(master);
  const mw = ctx.createGain(); mw.gain.value = .5; mus.connect(mw).connect(conv);
  padF = ctx.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 520; padF.Q.value = .4; padF.connect(mus);
  noise = ctx.createBuffer(1, sr * 2, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  // lapping water
  const w = ctx.createBufferSource(); w.buffer = noise; w.loop = true; w.playbackRate.value = .35;
  const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = .5;
  const wg = ctx.createGain(); wg.gain.value = .035; const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = .13; lg.gain.value = .02; lfo.connect(lg).connect(wg.gain); lfo.start();
  w.connect(wf).connect(wg).connect(mus); w.start();
  A.apply();
}
A.apply = () => { if (!ac) return; const t = ac.currentTime; sfx.gain.setTargetAtTime(A.on ? 1 : 0, t, .03); wet.gain.setTargetAtTime(A.on ? .5 : 0, t, .03); mus.gain.setTargetAtTime(A.music ? .5 : 0, t, .6); };
A.sky = i => { rootNote = ROOTS[i % ROOTS.length]; };
A.heat = h => { mood = h; if (ac) padF.frequency.setTargetAtTime(420 + h * 1500, ac.currentTime, .8); };
A.sleep = () => { if (ac && ac.state === 'running') ac.suspend().catch(() => {}); };
A.wake = () => { if (ac && ac.state !== 'running') ac.resume().catch(() => {}); };

function pad() {
  if (!ac || ac.state !== 'running' || !A.music) return;
  let k; do k = (Math.random() * CHORDS.length) | 0; while (k === lastChord); lastChord = k;
  const t = ac.currentTime + .05;
  for (const s of CHORDS[k]) for (const det of [-5, 4]) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = rootNote * st(s) * (s > 7 ? 1 : .5) ; o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + 4); g.gain.setValueAtTime(.05, t + 7); g.gain.linearRampToValueAtTime(0, t + 13);
    o.connect(g).connect(padF); o.start(t); o.stop(t + 13.1);
  }
}
// a struck-metal tongue, like a kalimba
function pluck(f, v, at = 0, len = 1.3, bright = 1) {
  const t = ac.currentTime + at;
  for (const [m, a, d] of [[1, 1, len], [2, .22 * bright, len * .5], [3.01, .1 * bright, len * .28], [5.42, .07 * bright, .09]]) {
    if (f * m > 9000) continue;
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + .004); g.gain.exponentialRampToValueAtTime(.0004, t + d);
    o.connect(g); g.connect(sfx); g.connect(wet); o.start(t); o.stop(t + d + .02);
  }
}
function hiss(f, q, v, len, at = 0, f2) {
  const t = ac.currentTime + at, s = ac.createBufferSource(); s.buffer = noise;
  const b = ac.createBiquadFilter(), g = ac.createGain(); b.type = 'bandpass'; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + len); b.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .003); g.gain.exponentialRampToValueAtTime(.0005, t + len);
  s.connect(b).connect(g).connect(sfx); s.start(t, Math.random() * 1.5, len + .05);
}
function thump(f, v, len) { const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .5, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0005, t + len); o.connect(g).connect(sfx); o.start(t); o.stop(t + len + .02); }
const note = n => rootNote * 1.5 * Math.pow(2, Math.floor(n / 5)) * st(SCALE[((n % 5) + 5) % 5]);
const ok = () => ac && A.on && ac.state === 'running';

A.chain = (n, kind, at = 0) => {
  if (!ok()) return;
  const i = n - 1, k = i < 15 ? i : 10 + (i % 5) + (Math.floor(i / 5) % 2 ? 1 : 0), v = kind === 'home' ? .24 : .2;
  pluck(note(k), v, at); if (kind === 'home') pluck(note(k + 2), v * .55, at + .05); if (n % 5 === 0) { pluck(note(k + 4), .1, at + .1); pluck(note(k - 5), .12, at, 1.8, .4); }
};
A.card = v => { if (ok()) { hiss(2600 + Math.random() * 700, .9, .75 * (v || 1), .05); thump(150, .22 * (v || 1), .055); } };
A.draw = () => { if (ok()) hiss(1700, .7, .62, .1, 0, 3600); };
A.flip = () => { if (ok()) hiss(1400, .8, .45, .11, 0, 4200); };
A.no = () => { if (ok()) thump(120, .16, .09); };
A.shuffle = () => { if (ok()) for (let i = 0; i < 9; i++) hiss(1900 + i * 160, 1, .34, .05, i * .028); };
A.break = () => { if (ok()) { pluck(rootNote * st(3), .13, 0, 1.1, .3); pluck(rootNote * st(-2), .14, .13, 1.5, .2); hiss(1200, .5, .07, .5, 0, 200); } };
A.goal = () => { if (ok()) [0, 2, 4, 5, 7, 9].forEach((n, i) => pluck(note(n), .17, i * .075, 1.9)); };
A.win = () => { if (ok()) { for (let i = 0; i < 22; i++) pluck(note(i % 2 ? i * .5 + 4 | 0 : i * .5 | 0), .13, i * .11, 1.8); [0, 4, 7, 12].forEach(n => pluck(rootNote * st(n), .12, 2.5, 4, .5)); } };
A.pick = () => { if (ok()) [4, 6, 9].forEach((n, i) => pluck(note(n), .15, i * .06, 1.6)); };
A.tap = () => { if (ok()) pluck(note(5), .07, 0, .35, .4); };
A.over = () => { if (ok()) [7, 4, 2, 0].forEach((n, i) => pluck(note(n) * .5, .15, i * .2, 2, .3)); };
A.test = { build, set: c => { ac = c; }, pad };
root.Sound = A;
})(typeof globalThis !== 'undefined' ? globalThis : this);
