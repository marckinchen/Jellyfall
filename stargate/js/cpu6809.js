/* Motorola 6809 – the main CPU on the Williams board.
   createCPU6809(read, write) -> { reset, step, irq, regs } ; step() returns cycles used. */
(function (root) {
'use strict';
root.createCPU6809 = function (read, write) {
  let a = 0, b = 0, x = 0, y = 0, u = 0, s = 0, pc = 0, dp = 0;
  let fE = 0, fF = 1, fH = 0, fI = 1, fN = 0, fZ = 0, fV = 0, fC = 0;
  let cyc = 0, irqLine = false, waiting = 0; // waiting: 1 = SYNC, 2 = CWAI

  const C0 = new Uint8Array([
    6,6,6,6,6,6,6,6,6,6,6,6,6,6,3,6, 0,0,2,4,4,4,5,9,4,2,3,4,3,2,8,6,
    3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3, 4,4,4,4,5,5,5,5,4,5,3,6,20,11,4,19,
    2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2, 2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,
    6,6,6,6,6,6,6,6,6,6,6,6,6,6,3,6, 7,7,7,7,7,7,7,7,7,7,7,7,7,7,4,7,
    2,2,2,4,2,2,2,2,2,2,2,2,4,7,3,3, 4,4,4,6,4,4,4,4,4,4,4,4,6,7,5,5,
    4,4,4,6,4,4,4,4,4,4,4,4,6,7,5,5, 5,5,5,7,5,5,5,5,5,5,5,5,7,8,6,6,
    2,2,2,4,2,2,2,2,2,2,2,2,3,2,3,3, 4,4,4,6,4,4,4,4,4,4,4,4,5,5,5,5,
    4,4,4,6,4,4,4,4,4,4,4,4,5,5,5,5, 5,5,5,7,5,5,5,5,5,5,5,5,6,6,6,6]);

  const getCC = () => fE << 7 | fF << 6 | fH << 5 | fI << 4 | fN << 3 | fZ << 2 | fV << 1 | fC;
  const setCC = v => { fE = v >> 7 & 1; fF = v >> 6 & 1; fH = v >> 5 & 1; fI = v >> 4 & 1; fN = v >> 3 & 1; fZ = v >> 2 & 1; fV = v >> 1 & 1; fC = v & 1; };
  const r16 = p => read(p) << 8 | read(p + 1 & 65535);
  const w16 = (p, v) => { write(p, v >> 8 & 255); write(p + 1 & 65535, v & 255); };
  const im8 = () => { const v = read(pc); pc = pc + 1 & 65535; return v; };
  const im16 = () => { const v = r16(pc); pc = pc + 2 & 65535; return v; };
  const s8 = v => v << 24 >> 24;
  const pushS = v => { s = s - 1 & 65535; write(s, v); };
  const pushU = v => { u = u - 1 & 65535; write(u, v); };
  const pullS = () => { const v = read(s); s = s + 1 & 65535; return v; };
  const pullU = () => { const v = read(u); u = u + 1 & 65535; return v; };
  const pushS16 = v => { pushS(v & 255); pushS(v >> 8); };
  const pushU16 = v => { pushU(v & 255); pushU(v >> 8); };
  const pullS16 = () => { const h = pullS(); return h << 8 | pullS(); };
  const pullU16 = () => { const h = pullU(); return h << 8 | pullU(); };
  const nz8 = v => { fN = v >> 7 & 1; fZ = v === 0 ? 1 : 0; };
  const nz16 = v => { fN = v >> 15 & 1; fZ = v === 0 ? 1 : 0; };

  function idx() {
    const pb = im8();
    if (!(pb & 128)) { // 5-bit offset
      cyc += 1;
      const o = (pb & 31) << 27 >> 27;
      switch (pb >> 5 & 3) { case 0: return x + o & 65535; case 1: return y + o & 65535; case 2: return u + o & 65535; default: return s + o & 65535; }
    }
    const rr = pb >> 5 & 3;
    let base = rr === 0 ? x : rr === 1 ? y : rr === 2 ? u : s, ea = 0;
    const put = v => { v &= 65535; if (rr === 0) x = v; else if (rr === 1) y = v; else if (rr === 2) u = v; else s = v; };
    switch (pb & 15) {
      case 0: ea = base; put(base + 1); cyc += 2; break;
      case 1: ea = base; put(base + 2); cyc += 3; break;
      case 2: ea = base - 1; put(ea); cyc += 2; break;
      case 3: ea = base - 2; put(ea); cyc += 3; break;
      case 4: ea = base; break;
      case 5: ea = base + s8(b); cyc += 1; break;
      case 6: ea = base + s8(a); cyc += 1; break;
      case 8: ea = base + s8(im8()); cyc += 1; break;
      case 9: ea = base + im16(); cyc += 4; break;
      case 11: ea = base + (a << 8 | b); cyc += 4; break;
      case 12: { const o = s8(im8()); ea = pc + o; cyc += 1; break; }
      case 13: { const o = im16(); ea = pc + o; cyc += 5; break; }
      case 15: ea = im16(); cyc += 2; break;
      default: ea = base;
    }
    ea &= 65535;
    if (pb & 16) { ea = r16(ea); cyc += 3; }
    return ea;
  }
  const dir = () => dp << 8 | im8();

  const add8 = (p, q, c) => { const r = p + q + c; fH = (p ^ q ^ r) >> 4 & 1; fC = r >> 8 & 1; fV = ((p ^ r) & (q ^ r)) >> 7 & 1; nz8(r & 255); return r & 255; };
  const sub8 = (p, q, c) => { const r = p - q - c; fC = r < 0 ? 1 : 0; fV = ((p ^ q) & (p ^ r)) >> 7 & 1; nz8(r & 255); return r & 255; };
  const add16 = (p, q) => { const r = p + q; fC = r >> 16 & 1; fV = ((p ^ r) & (q ^ r)) >> 15 & 1; nz16(r & 65535); return r & 65535; };
  const sub16 = (p, q) => { const r = p - q; fC = r < 0 ? 1 : 0; fV = ((p ^ q) & (p ^ r)) >> 15 & 1; nz16(r & 65535); return r & 65535; };
  const log8 = v => { nz8(v); fV = 0; return v; };
  const log16 = v => { nz16(v); fV = 0; return v; };

  function rmw(op, v) { // shared by direct/A/B/indexed/extended groups
    let r;
    switch (op) {
      case 0: case 1: r = sub8(0, v, 0); return r;
      case 3: case 2: r = ~v & 255; nz8(r); fV = 0; fC = 1; return r;
      case 4: fC = v & 1; r = v >> 1; nz8(r); return r;
      case 6: r = v >> 1 | fC << 7; fC = v & 1; nz8(r); return r;
      case 7: fC = v & 1; r = v >> 1 | v & 128; nz8(r); return r;
      case 8: fC = v >> 7; r = v << 1 & 255; fV = (v ^ v << 1) >> 7 & 1; nz8(r); return r;
      case 9: r = (v << 1 | fC) & 255; fC = v >> 7; fV = (v ^ v << 1) >> 7 & 1; nz8(r); return r;
      case 10: case 11: r = v - 1 & 255; fV = v === 128 ? 1 : 0; nz8(r); return r;
      case 12: r = v + 1 & 255; fV = v === 127 ? 1 : 0; nz8(r); return r;
      case 13: nz8(v); fV = 0; return v;
      case 15: fN = fV = fC = 0; fZ = 1; return 0;
    }
    return v;
  }
  function alu8(op, p, q) {
    switch (op) {
      case 0: return sub8(p, q, 0);
      case 1: sub8(p, q, 0); return p;
      case 2: return sub8(p, q, fC);
      case 4: return log8(p & q);
      case 5: log8(p & q); return p;
      case 6: return log8(q);
      case 8: return log8(p ^ q);
      case 9: return add8(p, q, fC);
      case 10: return log8(p | q);
      case 11: return add8(p, q, 0);
    }
    return p;
  }
  function cond(n) {
    switch (n) {
      case 0: return true; case 1: return false;
      case 2: return !(fC | fZ); case 3: return !!(fC | fZ);
      case 4: return !fC; case 5: return !!fC;
      case 6: return !fZ; case 7: return !!fZ;
      case 8: return !fV; case 9: return !!fV;
      case 10: return !fN; case 11: return !!fN;
      case 12: return fN === fV; case 13: return fN !== fV;
      case 14: return fN === fV && !fZ; default: return fN !== fV || !!fZ;
    }
  }
  const getR = n => { switch (n) { case 0: return a << 8 | b; case 1: return x; case 2: return y; case 3: return u; case 4: return s; case 5: return pc; case 8: return 0xFF00 | a; case 9: return 0xFF00 | b; case 10: return 0xFF00 | getCC(); case 11: return 0xFF00 | dp; } return 65535; };
  const setR = (n, v) => { switch (n) { case 0: a = v >> 8; b = v & 255; break; case 1: x = v; break; case 2: y = v; break; case 3: u = v; break; case 4: s = v; break; case 5: pc = v; break; case 8: a = v & 255; break; case 9: b = v & 255; break; case 10: setCC(v & 255); break; case 11: dp = v & 255; } };
  const pushAll = () => { pushS16(pc); pushS16(u); pushS16(y); pushS16(x); pushS(dp); pushS(b); pushS(a); pushS(getCC()); };

  function page2() {
    let op = im8();
    if (op >= 0x21 && op <= 0x2F) { const o = im16(); cyc += 5; if (cond(op & 15)) { pc = pc + o & 65535; cyc++; } return; }
    if (op === 0x3F) { fE = 1; pushAll(); pc = r16(0xFFF4); cyc += 20; return; }
    const mode = op >> 4 & 3, lo = op & 15;
    let ea;
    if (mode === 0) { ea = pc; pc = pc + 2 & 65535; cyc += lo === 14 ? 4 : 5; }
    else if (mode === 1) { ea = dir(); cyc += lo >= 14 ? 6 : 7; }
    else if (mode === 2) { ea = idx(); cyc += lo >= 14 ? 6 : 7; }
    else { ea = im16(); cyc += lo >= 14 ? 7 : 8; }
    if (op < 0xC0) switch (lo) {
      case 3: sub16(a << 8 | b, r16(ea)); return;
      case 12: sub16(y, r16(ea)); return;
      case 14: y = log16(r16(ea)); return;
      case 15: w16(ea, log16(y)); return;
    } else switch (lo) {
      case 14: s = log16(r16(ea)); return;
      case 15: w16(ea, log16(s)); return;
    }
  }
  function page3() {
    const op = im8();
    if (op === 0x3F) { fE = 1; pushAll(); pc = r16(0xFFF2); cyc += 20; return; }
    const mode = op >> 4 & 3, lo = op & 15;
    let ea;
    if (mode === 0) { ea = pc; pc = pc + 2 & 65535; cyc += 5; }
    else if (mode === 1) { ea = dir(); cyc += 7; }
    else if (mode === 2) { ea = idx(); cyc += 7; }
    else { ea = im16(); cyc += 8; }
    if (lo === 3) sub16(u, r16(ea)); else if (lo === 12) sub16(s, r16(ea));
  }

  function step() {
    cyc = 0;
    if (irqLine) {
      if (waiting === 1) waiting = 0;
      if (!fI) {
        if (waiting !== 2) { fE = 1; pushAll(); }
        waiting = 0; fI = 1; pc = r16(0xFFF8); cyc += 19; return cyc;
      }
    }
    if (waiting) return 4;
    const op = im8();
    cyc = C0[op];
    const hi = op >> 4, lo = op & 15;
    if (op >= 0x80) {
      const mode = hi & 3, useB = op >= 0xC0;
      let ea;
      if (mode === 0) {
        if (op === 0x8D) { const o = s8(im8()); pushS16(pc); pc = pc + o & 65535; return cyc; }
        ea = pc; pc = pc + (lo === 3 || lo === 12 || lo === 14 ? 2 : 1) & 65535;
      } else if (mode === 1) ea = dir(); else if (mode === 2) ea = idx(); else ea = im16();
      if (useB) switch (lo) {
        case 3: { const d = add16(a << 8 | b, r16(ea)); a = d >> 8; b = d & 255; return cyc; }
        case 7: write(ea, log8(b)); return cyc;
        case 12: { const d = log16(r16(ea)); a = d >> 8; b = d & 255; return cyc; }
        case 13: w16(ea, log16(a << 8 | b)); return cyc;
        case 14: u = log16(r16(ea)); return cyc;
        case 15: w16(ea, log16(u)); return cyc;
        default: b = alu8(lo, b, read(ea)); return cyc;
      }
      switch (lo) {
        case 3: { const d = sub16(a << 8 | b, r16(ea)); a = d >> 8; b = d & 255; return cyc; }
        case 7: write(ea, log8(a)); return cyc;
        case 12: sub16(x, r16(ea)); return cyc;
        case 13: pushS16(pc); pc = ea; return cyc;
        case 14: x = log16(r16(ea)); return cyc;
        case 15: w16(ea, log16(x)); return cyc;
        default: a = alu8(lo, a, read(ea)); return cyc;
      }
    }
    if (hi === 4) { a = rmw(lo, a); return cyc; }
    if (hi === 5) { b = rmw(lo, b); return cyc; }
    if (hi === 0 || hi === 6 || hi === 7) {
      const ea = hi === 0 ? dir() : hi === 6 ? idx() : im16();
      if (lo === 14) { pc = ea; return cyc; }
      if (lo === 13) { rmw(13, read(ea)); return cyc; }
      if (lo === 15) { write(ea, rmw(15, 0)); return cyc; }
      write(ea, rmw(lo, read(ea)));
      return cyc;
    }
    if (hi === 2) { const o = s8(im8()); if (cond(lo)) pc = pc + o & 65535; return cyc; }
    switch (op) {
      case 0x10: page2(); break;
      case 0x11: page3(); break;
      case 0x12: break;
      case 0x13: waiting = 1; break;
      case 0x16: { const o = im16(); pc = pc + o & 65535; break; }
      case 0x17: { const o = im16(); pushS16(pc); pc = pc + o & 65535; break; }
      case 0x19: {
        let c = 0; const m = a & 0xF0, l = a & 15;
        if (l > 9 || fH) c |= 6;
        if (m > 0x80 && l > 9) c |= 0x60;
        if (m > 0x90 || fC) c |= 0x60;
        const r = a + c; if (r & 256) fC = 1; a = r & 255; nz8(a); fV = 0; break;
      }
      case 0x1A: setCC(getCC() | im8()); break;
      case 0x1C: setCC(getCC() & im8()); break;
      case 0x1D: a = b & 128 ? 255 : 0; nz16(a << 8 | b); break;
      case 0x1E: { const p = im8(), v = getR(p >> 4), w = getR(p & 15); setR(p >> 4, w); setR(p & 15, v); break; }
      case 0x1F: { const p = im8(); setR(p & 15, getR(p >> 4)); break; }
      case 0x30: x = idx(); fZ = x === 0 ? 1 : 0; break;
      case 0x31: y = idx(); fZ = y === 0 ? 1 : 0; break;
      case 0x32: s = idx(); break;
      case 0x33: u = idx(); break;
      case 0x34: { const m = im8(); if (m & 128) { pushS16(pc); cyc += 2; } if (m & 64) { pushS16(u); cyc += 2; } if (m & 32) { pushS16(y); cyc += 2; } if (m & 16) { pushS16(x); cyc += 2; } if (m & 8) { pushS(dp); cyc++; } if (m & 4) { pushS(b); cyc++; } if (m & 2) { pushS(a); cyc++; } if (m & 1) { pushS(getCC()); cyc++; } break; }
      case 0x35: { const m = im8(); if (m & 1) { setCC(pullS()); cyc++; } if (m & 2) { a = pullS(); cyc++; } if (m & 4) { b = pullS(); cyc++; } if (m & 8) { dp = pullS(); cyc++; } if (m & 16) { x = pullS16(); cyc += 2; } if (m & 32) { y = pullS16(); cyc += 2; } if (m & 64) { u = pullS16(); cyc += 2; } if (m & 128) { pc = pullS16(); cyc += 2; } break; }
      case 0x36: { const m = im8(); if (m & 128) { pushU16(pc); cyc += 2; } if (m & 64) { pushU16(s); cyc += 2; } if (m & 32) { pushU16(y); cyc += 2; } if (m & 16) { pushU16(x); cyc += 2; } if (m & 8) { pushU(dp); cyc++; } if (m & 4) { pushU(b); cyc++; } if (m & 2) { pushU(a); cyc++; } if (m & 1) { pushU(getCC()); cyc++; } break; }
      case 0x37: { const m = im8(); if (m & 1) { setCC(pullU()); cyc++; } if (m & 2) { a = pullU(); cyc++; } if (m & 4) { b = pullU(); cyc++; } if (m & 8) { dp = pullU(); cyc++; } if (m & 16) { x = pullU16(); cyc += 2; } if (m & 32) { y = pullU16(); cyc += 2; } if (m & 64) { s = pullU16(); cyc += 2; } if (m & 128) { pc = pullU16(); cyc += 2; } break; }
      case 0x39: pc = pullS16(); break;
      case 0x3A: x = x + b & 65535; break;
      case 0x3B: { setCC(pullS()); if (fE) { a = pullS(); b = pullS(); dp = pullS(); x = pullS16(); y = pullS16(); u = pullS16(); pc = pullS16(); cyc += 9; } else pc = pullS16(); break; }
      case 0x3C: setCC(getCC() & im8()); fE = 1; pushAll(); waiting = 2; break;
      case 0x3D: { const r = a * b; a = r >> 8; b = r & 255; fZ = r === 0 ? 1 : 0; fC = b >> 7; break; }
      case 0x3F: fE = 1; pushAll(); fI = fF = 1; pc = r16(0xFFFA); break;
    }
    return cyc;
  }
  return {
    step,
    reset() { a = b = x = y = u = s = dp = 0; setCC(0x50); waiting = 0; irqLine = false; pc = r16(0xFFFE); },
    setIRQ(v) { irqLine = v; },
    get pc() { return pc; }, get a() { return a; }, get b() { return b; }, get x() { return x; }, get y() { return y; }, get u() { return u; }, get s() { return s; }, get dp() { return dp; }, get cf() { return fC; },
    save() { return [a, b, x, y, u, s, pc, dp, getCC(), irqLine ? 1 : 0, waiting]; },
    load(r) { [a, b, x, y, u, s, pc, dp] = r; setCC(r[8]); irqLine = !!r[9]; waiting = r[10]; }
  };
};
})(typeof self !== 'undefined' ? self : globalThis);
