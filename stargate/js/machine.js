/* The Williams 1st-generation arcade board: memory map, PIAs, interrupts, palette, sound board. */
(function (root) {
'use strict';
const LINES = 260, CYC_LINE = 64, SND_RATIO = 3579545 / 4 / 1e6;

function PIA(onA, onB) { // Motorola 6821, as much of it as this board uses
  const p = { inA: 0, inB: 0, oA: 0, oB: 0, dA: 0, dB: 0, cA: 0, cB: 0, a1: 0, b1: 0, irqA: false, irqB: false };
  const upd = () => { p.irqA = !!(p.cA & 0x80 && p.cA & 1); p.irqB = !!(p.cB & 0x80 && p.cB & 1); };
  p.read = r => {
    switch (r & 3) {
      case 0: if (!(p.cA & 4)) return p.dA; p.cA &= 0x3F; upd(); return p.inA & ~p.dA & 255 | p.oA & p.dA;
      case 1: return p.cA;
      case 2: if (!(p.cB & 4)) return p.dB; p.cB &= 0x3F; upd(); return p.inB & ~p.dB & 255 | p.oB & p.dB;
      default: return p.cB;
    }
  };
  p.write = (r, v) => {
    switch (r & 3) {
      case 0: if (p.cA & 4) { p.oA = v; if (onA) onA(v & p.dA); } else p.dA = v; break;
      case 1: p.cA = p.cA & 0xC0 | v & 0x3F; upd(); break;
      case 2: if (p.cB & 4) { p.oB = v; if (onB) onB(v & p.dB); } else p.dB = v; break;
      default: p.cB = p.cB & 0xC0 | v & 0x3F; upd();
    }
  };
  p.ca1 = v => { if (v !== p.a1) { p.a1 = v; if (!!(p.cA & 2) === !!v) { p.cA |= 0x80; upd(); } } };
  p.cb1 = v => { if (v !== p.b1) { p.b1 = v; if (!!(p.cB & 2) === !!v) { p.cB |= 0x80; upd(); } } };
  p.save = () => [p.inA, p.inB, p.oA, p.oB, p.dA, p.dB, p.cA, p.cB, p.a1, p.b1];
  p.load = s => { [p.inA, p.inB, p.oA, p.oB, p.dA, p.dB, p.cA, p.cB, p.a1, p.b1] = s; upd(); };
  return p;
}

root.createMachine = function (roms, opts) {
  opts = opts || {};
  const ram = new Uint8Array(0xC000), pal = new Uint8Array(16), nv = new Uint8Array(0x400).fill(0xF0);
  const main = roms.main, bank = roms.bank, srom = roms.sound, sram = new Uint8Array(128);
  let bankOn = 0, scan = 0, sndDebt = 0, dac = 128, rate = opts.sampleRate || 44100;
  let acc = 0, accN = 0, phase = 0; const audio = { buf: new Float32Array(4096), n: 0 };
  let muteSound = false;
  const m = { ram, pal, nv, hooks: null, frame: 0, audio, nvDirty: false };

  const spia = PIA(v => { dac = v; }, null);
  const pia0 = PIA(), pia1 = PIA(null, v => { const d = v | 0xC0; spia.inB = d; spia.cb1(d === 0xFF ? 0 : 1); });

  const readHi = p => {
    if (p >= 0xD000) return main[p];
    if (p < 0xC400) return pal[p & 15];
    if (p >= 0xCC00) return nv[p & 0x3FF];
    if (p >= 0xC800 && p < 0xC900) { if ((p & 12) === 4) return pia0.read(p); if ((p & 12) === 12) return pia1.read(p); return 0; }
    if (p >= 0xCB00 && p < 0xCC00) return scan < 256 ? scan & 0xFC : 0xFC;
    return 0;
  };
  const read = p => p < 0x9000 ? (bankOn ? bank[p] : ram[p]) : p < 0xC000 ? ram[p] : readHi(p);
  const write = (p, v) => {
    if (p < 0xC000) { ram[p] = v; return; }
    if (p < 0xC400) { pal[p & 15] = v; return; }
    if (p >= 0xCC00 && p < 0xD000) { v |= 0xF0; if (nv[p & 0x3FF] !== v) { nv[p & 0x3FF] = v; m.nvDirty = true; } return; }
    if (p >= 0xC800 && p < 0xC900) { if ((p & 12) === 4) pia0.write(p, v); else if ((p & 12) === 12) pia1.write(p, v); return; }
    if (p >= 0xC900 && p < 0xCA00) bankOn = v & 1;
  };
  const cpu = createCPU6809(read, write);

  const sread = p => { if (p >= 0xB000) return srom[p & 0x7FF]; if (p < 128) return sram[p]; if ((p & 0xFC00) === 0x400) return spia.read(p); return 0xFF; };
  const swrite = (p, v) => { if (p < 128) sram[p] = v; else if ((p & 0xFC00) === 0x400) spia.write(p, v); };
  const snd = createCPU6808(sread, swrite);

  let spc = 894886.25 / rate;
  function runSound(cyc) {
    sndDebt += cyc * SND_RATIO;
    while (sndDebt > 0) {
      snd.setIRQ(spia.irqA || spia.irqB);
      const c = snd.step(); sndDebt -= c;
      if (muteSound) continue;
      acc += dac * c; accN += c; phase += c;
      if (phase >= spc) { phase -= spc; if (audio.n < audio.buf.length) audio.buf[audio.n++] = acc / accN / 128 - 1; acc = accN = 0; }
    }
  }

  let over = 0;
  m.cpu = cpu; m.snd = snd; m.read = read; m.write = write; m.pia0 = pia0; m.pia1 = pia1; m.bankROM = bank;
  m.setRate = r => { rate = r; spc = 894886.25 / r; };
  m.reset = () => { bankOn = 0; cpu.reset(); snd.reset(); };
  m.onLine = null;
  m.runFrame = function (silent) {
    muteSound = !!silent; audio.n = 0;
    const hooks = m.hooks;
    for (let line = 0; line < LINES; line++) {
      scan = line;
      if ((line & 31) === 0) pia1.cb1(line & 32 && line < 256 ? 1 : 0);
      if (line === 240) pia1.ca1(1); else if (line === 0) pia1.ca1(0);
      if (m.onLine) m.onLine(line);
      let n = CYC_LINE - over;
      while (n > 0) {
        cpu.setIRQ(pia1.irqA || pia1.irqB);
        if (hooks) { const h = hooks.get(cpu.pc); if (h) h(cpu, bankOn); }
        n -= cpu.step();
      }
      over = -n;
      runSound(CYC_LINE);
    }
    m.frame++;
  };
  m.save = () => ({ ram: ram.slice(), pal: pal.slice(), nv: nv.slice(), sram: sram.slice(), bankOn, over, cpu: cpu.save(), snd: snd.save(), p: [pia0.save(), pia1.save(), spia.save()] });
  m.load = s => { ram.set(s.ram); pal.set(s.pal); nv.set(s.nv); sram.set(s.sram); bankOn = s.bankOn; over = s.over; cpu.load(s.cpu); snd.load(s.snd); pia0.load(s.p[0]); pia1.load(s.p[1]); spia.load(s.p[2]); };
  return m;
};
root.WILLIAMS_PALETTE = (() => { // BBGGGRRR through the board's resistor ladder
  const out = []; for (let v = 0; v < 256; v++) { const w3 = n => Math.round(255 * ((n & 1) * 0.1463 + (n >> 1 & 1) * 0.3134 + (n >> 2 & 1) * 0.5403)), w2 = n => Math.round(255 * ((n & 1) * 0.3708 + (n >> 1 & 1) * 0.6292)); out.push([w3(v & 7), w3(v >> 3 & 7), w2(v >> 6)]); } return out;
})();
})(typeof self !== 'undefined' ? self : globalThis);
