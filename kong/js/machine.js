/* The Donkey Kong board: Z80 at 3.072 MHz, 8035 sound CPU at 400 kHz, sprite DMA, three hand-built analog effects, 224 x 256 upright picture.
   createMachine(roms, { sampleRate }) -> { ram, vram, spr, regs, in0, in2, dip, audio, runFrame(silent), ... } */
(function (root) {
'use strict';
const CPU_FRAME = 50688, VBLANK = 46080, SND_FRAME = 6600; // 264 lines of 192 CPU clocks, blanking starts after line 240

// three resistor ladders per colour, straight from the two colour PROMs
root.kongPalette = function (proms) {
  const out = [];
  for (let i = 0; i < 256; i++) {
    const lo = proms[i], hi = proms[256 + i], bit = (v, n) => v >> n & 1;
    out.push(i & 3 ? [255 - (0x21 * bit(hi, 1) + 0x47 * bit(hi, 2) + 0x97 * bit(hi, 3)), 255 - (0x21 * bit(lo, 2) + 0x47 * bit(lo, 3) + 0x97 * bit(hi, 0)), 255 - (0x55 * bit(lo, 0) + 0xAA * bit(lo, 1))] : [0, 0, 0]);
  }
  return out;
};

root.createMachine = function (roms, opt) {
  const ram = new Uint8Array(0xC00), spr = new Uint8Array(0x400), vram = new Uint8Array(0x400);
  const regs = { latch: 0, bits: new Uint8Array(8), nmi: 0, pal: 0, flip: 0, bank: 0, irq: 0 };
  const dma = { addr: new Uint16Array(4), cnt: new Uint16Array(4), ff: 0 };
  const M = { ram, spr, vram, regs, in0: 0, in1: 0, in2: 0, dip: 0x80, frame: 0, audio: { buf: new Float32Array(4096), n: 0 } };
  const hooks = M.hooks = new Map();

  const cpu = createZ80(p => {
    if (p < 0x4000) return roms.main[p];
    if (p < 0x6000) return 0; if (p < 0x6C00) return ram[p - 0x6000];
    if (p < 0x7000) return 0; if (p < 0x7400) return spr[p - 0x7000]; if (p < 0x7800) return vram[p - 0x7400];
    switch (p & 0xFF80) { case 0x7C00: return M.in0; case 0x7C80: return M.in1; case 0x7D00: return M.in2; case 0x7D80: return M.dip; }
    return 0;
  }, (p, v) => {
    if (p < 0x6000) return; if (p < 0x6C00) { ram[p - 0x6000] = v; return; }
    if (p < 0x7000) return; if (p < 0x7400) { spr[p - 0x7000] = v; return; } if (p < 0x7800) { vram[p - 0x7400] = v; return; }
    if (p < 0x7810) { const r = p & 15; if (r === 8) { dma.ff = 0; return; } if (r < 8) { const t = r & 1 ? dma.cnt : dma.addr, c = r >> 1; t[c] = dma.ff ? t[c] & 255 | v << 8 : t[c] & 0xFF00 | v; dma.ff ^= 1; } return; }
    if (p === 0x7C00) { regs.latch = v & 15; return; }
    if (p >= 0x7D00 && p < 0x7D08) { const n = p & 7, on = v & 1; if (on && !regs.bits[n]) effect(n); regs.bits[n] = on; return; }
    switch (p) {
      case 0x7D80: regs.irq = v & 1; snd.setIRQ(v & 1); return; case 0x7D82: regs.flip = ~v & 1; return; case 0x7D83: regs.bank = v & 1; return; case 0x7D84: regs.nmi = v & 1; return;
      case 0x7D85: if (v & 1) { const s = dma.addr[0], d = dma.addr[1], n = (dma.cnt[0] & 0x3FFF) + 1; for (let i = 0; i < n; i++) { const a = s + i; if (a >= 0x6000 && a < 0x6C00 && d + i >= 0x7000 && d + i < 0x7400) spr[d + i - 0x7000] = ram[a - 0x6000]; } } return;
      case 0x7D86: regs.pal = regs.pal & 2 | v & 1; return; case 0x7D87: regs.pal = regs.pal & 1 | (v & 1) << 1; return;
    }
  }, () => 0, () => {});

  // ---------- sound: 8035 program feeding an 8-bit DAC whose level can be let go to fade out ----------
  let dac = 128, p2 = 255;
  const snd = createI8035((() => { const r = new Uint8Array(0x1000); for (let i = 0; i < 0x1000; i++) r[i] = roms.sound[i & 0x7FF]; return r; })(), {
    busR: a => p2 & 0x40 ? regs.latch ^ 15 : roms.sound[0x800 + ((p2 & 7) * 256 + (a < 0 ? 0 : a) & 0x7FF)],
    busW() {}, p1(v) { dac = v; }, p2(v) { p2 = v; }, p2in: () => regs.bits[3] ? 0xDF : 0xFF, t0: () => regs.bits[5] ^ 1, t1: () => regs.bits[4] ^ 1
  });
  // The footstep, jump and stomp came from loose analog parts, not from a chip, so they are synthesised here.
  const fx = { walk: 9, jump: 9, boom: 9, ph: 0, jp: 0, bp: 0, n1: 0, n2: 0, seed: 1, env: 1 };
  function effect(n) { if (n === 0) fx.walk = 0; else if (n === 1) fx.jump = 0; else if (n === 2) fx.boom = 0; }
  let rate = opt && opt.sampleRate || 44100, sAcc = 0, sndAcc = 0, lastRaw = 0;
  function sample() {
    const dt = 1 / rate;
    if (p2 & 0x80) fx.env = Math.min(1, fx.env + dt * 400); else fx.env *= Math.exp(-dt / .11);
    let o = (dac - 128) / 128 * fx.env * .62;
    if (fx.walk < .075) { const t = fx.walk += dt; fx.ph += dt * (300 + 620 * Math.sin(Math.min(1, t / .07) * Math.PI)); o += (fx.ph % 1 < .5 ? 1 : -1) * .16 * Math.min(1, t * 400) * Math.exp(-t * 26); }
    if (fx.jump < .62) { const t = fx.jump += dt; fx.jp += dt * (250 + 760 * t + 130 * Math.sin(t * 2 * Math.PI * 13)); const s = fx.jp % 1; o += ((s < .5 ? s * 4 - 1 : 3 - s * 4) * .7 + (s < .5 ? .3 : -.3)) * .36 * Math.min(1, t * 300) * Math.exp(-t * 4.2); }
    if (fx.boom < .6) { const t = fx.boom += dt; fx.seed = fx.seed * 16807 % 2147483647; const w = fx.seed / 1073741823.5 - 1, k = 1 - Math.exp(-dt * 2 * Math.PI * (160 + 500 * Math.exp(-t * 20))); fx.n1 += (w - fx.n1) * k; fx.n2 += (fx.n1 - fx.n2) * k; fx.bp += dt * (48 + 60 * Math.exp(-t * 22)); o += (fx.n2 * 2.6 + Math.sin(fx.bp * 2 * Math.PI) * .75) * Math.exp(-t * 7.5) * Math.min(1, t * 500); }
    return o;
  }

  M.runFrame = function (silent) {
    const A = M.audio; A.n = 0; let c = 0, nmi = false;
    const per = CPU_FRAME / SND_FRAME, sStep = rate / 400000; 
    while (c < CPU_FRAME) {
      if (hooks.size) { const h = hooks.get(cpu.pc); if (h) h(M); }
      const t = cpu.step(); c += t;
      if (!nmi && c >= VBLANK) { nmi = true; if (regs.nmi) cpu.nmi(); }
      sndAcc += t; while (sndAcc >= per) { const k = snd.step(); sndAcc -= k * per; if (!silent) { sAcc += k * sStep; while (sAcc >= 1) { sAcc--; if (A.n < 4096) A.buf[A.n++] = sample(); } } }
    }
    M.frame++;
  };
  M.setRate = r => { rate = r; };
  M.cpu = cpu; M.snd = snd;
  M.reset = () => { ram.fill(0); spr.fill(0); vram.fill(0); regs.bits.fill(0); Object.assign(regs, { latch: 0, nmi: 0, pal: 0, flip: 0, bank: 0, irq: 0 }); dma.ff = 0; cpu.reset(); snd.reset(); dac = 128; p2 = 255; fx.walk = fx.jump = fx.boom = 9; fx.env = 1; };
  M.save = () => ({ v: 1, ram: ram.slice(), spr: spr.slice(), vram: vram.slice(), regs: { ...regs, bits: regs.bits.slice() }, dma: { addr: dma.addr.slice(), cnt: dma.cnt.slice(), ff: dma.ff }, cpu: cpu.save(), snd: snd.save(), io: [dac, p2] });
  M.load = s => { ram.set(s.ram); spr.set(s.spr); vram.set(s.vram); const b = regs.bits; b.set(s.regs.bits); Object.assign(regs, s.regs, { bits: b }); dma.addr.set(s.dma.addr); dma.cnt.set(s.dma.cnt); dma.ff = s.dma.ff; cpu.load(s.cpu); snd.load(s.snd); [dac, p2] = s.io; };
  M.reset(); return M;
};
})(typeof self !== 'undefined' ? self : globalThis);
