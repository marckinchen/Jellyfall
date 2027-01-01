/* Motorola 6808 (6800 core) – runs the Williams sound board program. */
(function (root) {
'use strict';
root.createCPU6808 = function (read, write) {
  let a = 0, b = 0, x = 0, s = 0, pc = 0;
  let fH = 0, fI = 1, fN = 0, fZ = 0, fV = 0, fC = 0, irq = false, wai = false;
  const C = new Uint8Array([
    2,2,2,2,2,2,2,2,4,4,2,2,2,2,2,2, 2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,
    4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4, 4,4,4,4,4,4,4,4,4,5,4,10,4,4,9,12,
    2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2, 2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,
    7,7,7,7,7,7,7,7,7,7,7,7,7,7,4,7, 6,6,6,6,6,6,6,6,6,6,6,6,6,6,3,6,
    2,2,2,2,2,2,2,2,2,2,2,2,3,8,3,3, 3,3,3,3,3,3,3,4,3,3,3,3,4,6,4,5,
    5,5,5,5,5,5,5,6,5,5,5,5,6,8,6,7, 4,4,4,4,4,4,4,5,4,4,4,4,5,9,5,6,
    2,2,2,2,2,2,2,2,2,2,2,2,3,2,3,3, 3,3,3,3,3,3,3,4,3,3,3,3,4,6,4,5,
    5,5,5,5,5,5,5,6,5,5,5,5,6,8,6,7, 4,4,4,4,4,4,4,5,4,4,4,4,5,9,5,6]);
  const getCC = () => 0xC0 | fH << 5 | fI << 4 | fN << 3 | fZ << 2 | fV << 1 | fC;
  const setCC = v => { fH = v >> 5 & 1; fI = v >> 4 & 1; fN = v >> 3 & 1; fZ = v >> 2 & 1; fV = v >> 1 & 1; fC = v & 1; };
  const r16 = p => read(p) << 8 | read(p + 1 & 65535);
  const im8 = () => { const v = read(pc); pc = pc + 1 & 65535; return v; };
  const im16 = () => { const h = im8(); return h << 8 | im8(); };
  const s8 = v => v << 24 >> 24;
  const push = v => { write(s, v); s = s - 1 & 65535; };
  const pull = () => { s = s + 1 & 65535; return read(s); };
  const push16 = v => { push(v & 255); push(v >> 8); };
  const pull16 = () => { const h = pull(); return h << 8 | pull(); };
  const nz = v => { fN = v >> 7 & 1; fZ = v === 0 ? 1 : 0; };
  const nz16 = v => { fN = v >> 15 & 1; fZ = v === 0 ? 1 : 0; fV = 0; return v; };
  const add = (p, q, c) => { const r = p + q + c; fH = (p ^ q ^ r) >> 4 & 1; fC = r >> 8 & 1; fV = ((p ^ r) & (q ^ r)) >> 7 & 1; nz(r & 255); return r & 255; };
  const sub = (p, q, c) => { const r = p - q - c; fC = r < 0 ? 1 : 0; fV = ((p ^ q) & (p ^ r)) >> 7 & 1; nz(r & 255); return r & 255; };
  const log = v => { nz(v); fV = 0; return v; };
  function rmw(op, v) {
    let r;
    switch (op) {
      case 0: return sub(0, v, 0);
      case 3: r = ~v & 255; nz(r); fV = 0; fC = 1; return r;
      case 4: fC = v & 1; r = v >> 1; nz(r); fV = fN ^ fC; return r;
      case 6: r = v >> 1 | fC << 7; fC = v & 1; nz(r); fV = fN ^ fC; return r;
      case 7: fC = v & 1; r = v >> 1 | v & 128; nz(r); fV = fN ^ fC; return r;
      case 8: fC = v >> 7; r = v << 1 & 255; nz(r); fV = fN ^ fC; return r;
      case 9: r = (v << 1 | fC) & 255; fC = v >> 7; nz(r); fV = fN ^ fC; return r;
      case 10: r = v - 1 & 255; fV = v === 128 ? 1 : 0; nz(r); return r;
      case 12: r = v + 1 & 255; fV = v === 127 ? 1 : 0; nz(r); return r;
      case 13: nz(v); fV = 0; fC = 0; return v;
      case 15: fN = fV = fC = 0; fZ = 1; return 0;
    }
    return v;
  }
  function alu(op, p, q) {
    switch (op) {
      case 0: return sub(p, q, 0); case 1: sub(p, q, 0); return p; case 2: return sub(p, q, fC);
      case 4: return log(p & q); case 5: log(p & q); return p; case 6: return log(q);
      case 8: return log(p ^ q); case 9: return add(p, q, fC); case 10: return log(p | q); case 11: return add(p, q, 0);
    }
    return p;
  }
  function cond(n) {
    switch (n) {
      case 0: return true; case 2: return !(fC | fZ); case 3: return !!(fC | fZ); case 4: return !fC; case 5: return !!fC;
      case 6: return !fZ; case 7: return !!fZ; case 8: return !fV; case 9: return !!fV; case 10: return !fN; case 11: return !!fN;
      case 12: return fN === fV; case 13: return fN !== fV; case 14: return fN === fV && !fZ; case 15: return fN !== fV || !!fZ;
    }
    return false;
  }
  const pushAll = () => { push16(pc); push16(x); push(a); push(b); push(getCC()); };
  function step() {
    if (irq && !fI) { if (!wai) pushAll(); wai = false; fI = 1; pc = r16(0xFFF8); return 12; }
    if (irq && wai) wai = false;
    if (wai) return 4;
    const op = im8(), hi = op >> 4, lo = op & 15, cyc = C[op];
    if (op >= 0x80) {
      const mode = hi & 3, useB = op >= 0xC0; let ea;
      if (mode === 0) {
        if (op === 0x8D) { const o = s8(im8()); push16(pc); pc = pc + o & 65535; return cyc; }
        ea = pc; pc = pc + (lo === 12 || lo === 14 ? 2 : 1) & 65535;
      } else if (mode === 1) ea = im8(); else if (mode === 2) ea = x + im8() & 65535; else ea = im16();
      switch (lo) {
        case 7: write(ea, log(useB ? b : a)); return cyc;
        case 12: if (!useB) { const r = x - r16(ea); nz16(r & 65535); fV = ((x ^ r16(ea)) & (x ^ r)) >> 15 & 1; } return cyc;
        case 13: if (!useB) { push16(pc); pc = ea; } return cyc;
        case 14: if (useB) x = nz16(r16(ea)); else s = nz16(r16(ea)); return cyc;
        case 15: { const v = nz16(useB ? x : s); write(ea, v >> 8); write(ea + 1 & 65535, v & 255); return cyc; }
      }
      if (useB) b = alu(lo, b, read(ea)); else a = alu(lo, a, read(ea));
      return cyc;
    }
    if (hi === 4) { a = rmw(lo, a); return cyc; }
    if (hi === 5) { b = rmw(lo, b); return cyc; }
    if (hi === 6 || hi === 7) {
      const ea = hi === 6 ? x + im8() & 65535 : im16();
      if (lo === 14) { pc = ea; return cyc; }
      if (lo === 13) { rmw(13, read(ea)); return cyc; }
      write(ea, rmw(lo, lo === 15 ? 0 : read(ea)));
      return cyc;
    }
    if (hi === 2) { const o = s8(im8()); if (cond(lo)) pc = pc + o & 65535; return cyc; }
    switch (op) {
      case 0x06: setCC(a); break; case 0x07: a = getCC(); break;
      case 0x08: x = x + 1 & 65535; fZ = x === 0 ? 1 : 0; break;
      case 0x09: x = x - 1 & 65535; fZ = x === 0 ? 1 : 0; break;
      case 0x0A: fV = 0; break; case 0x0B: fV = 1; break; case 0x0C: fC = 0; break; case 0x0D: fC = 1; break; case 0x0E: fI = 0; break; case 0x0F: fI = 1; break;
      case 0x10: a = sub(a, b, 0); break; case 0x11: sub(a, b, 0); break;
      case 0x16: b = log(a); break; case 0x17: a = log(b); break;
      case 0x19: { let c = 0; const m = a & 0xF0, l = a & 15; if (l > 9 || fH) c |= 6; if (m > 0x80 && l > 9) c |= 0x60; if (m > 0x90 || fC) c |= 0x60; const r = a + c; if (r & 256) fC = 1; a = r & 255; nz(a); break; }
      case 0x1B: a = add(a, b, 0); break;
      case 0x30: x = s + 1 & 65535; break; case 0x31: s = s + 1 & 65535; break;
      case 0x32: a = pull(); break; case 0x33: b = pull(); break;
      case 0x34: s = s - 1 & 65535; break; case 0x35: s = x - 1 & 65535; break;
      case 0x36: push(a); break; case 0x37: push(b); break;
      case 0x39: pc = pull16(); break;
      case 0x3B: setCC(pull()); b = pull(); a = pull(); x = pull16(); pc = pull16(); break;
      case 0x3E: pushAll(); wai = true; break;
      case 0x3F: pushAll(); fI = 1; pc = r16(0xFFFA); break;
    }
    return cyc;
  }
  return {
    step, reset() { a = b = x = s = 0; setCC(0x10); irq = wai = false; pc = r16(0xFFFE); }, setIRQ(v) { irq = v; },
    get pc() { return pc; }, get waiting() { return wai; },
    save() { return [a, b, x, s, pc, getCC(), irq ? 1 : 0, wai ? 1 : 0]; },
    load(r) { [a, b, x, s, pc] = r; setCC(r[5]); irq = !!r[6]; wai = !!r[7]; }
  };
};
})(typeof self !== 'undefined' ? self : globalThis);
