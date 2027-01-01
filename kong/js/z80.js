/* Zilog Z80 – Donkey Kong's main CPU.
   createZ80(read, write, portIn, portOut) -> { step, reset, nmi, ... } ; step() returns clock cycles used. */
(function (root) {
'use strict';
const S = 128, Z = 64, Y = 32, H = 16, X = 8, P = 4, N = 2, C = 1;
const SZ = new Uint8Array(256), SZP = new Uint8Array(256);
for (let i = 0; i < 256; i++) { let p = 1; for (let b = 0; b < 8; b++) p ^= i >> b & 1; SZ[i] = i & (S | Y | X) | (i ? 0 : Z); SZP[i] = SZ[i] | (p ? P : 0); }

root.createZ80 = function (rd, wr, pin, pout) {
  let a = 0, f = 0, b = 0, c = 0, d = 0, e = 0, h = 0, l = 0, ix = 0, iy = 0, sp = 0, pc = 0, i = 0, r = 0;
  let a2 = 0, f2 = 0, b2 = 0, c2 = 0, d2 = 0, e2 = 0, h2 = 0, l2 = 0, iff1 = 0, iff2 = 0, im = 0, halted = false, nmiPending = false, cyc = 0;
  let mode = 0; // 0 HL, 1 IX, 2 IY

  const CY = new Uint8Array([
    4,10,7,6,4,4,7,4,4,11,7,6,4,4,7,4, 8,10,7,6,4,4,7,4,12,11,7,6,4,4,7,4, 7,10,16,6,4,4,7,4,7,11,16,6,4,4,7,4, 7,10,13,6,11,11,10,4,7,11,13,6,4,4,7,4,
    4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 7,7,7,7,7,7,4,7,4,4,4,4,4,4,7,4,
    4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4, 4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
    5,10,10,10,10,11,7,11,5,10,10,0,10,17,7,11, 5,10,10,11,10,11,7,11,5,4,10,11,10,0,7,11, 5,10,10,19,10,11,7,11,5,4,10,4,10,0,7,11, 5,10,10,4,10,11,7,11,5,6,10,4,10,0,7,11]);

  const im8 = () => { const v = rd(pc); pc = pc + 1 & 65535; return v; };
  const im16 = () => { const v = rd(pc) | rd(pc + 1 & 65535) << 8; pc = pc + 2 & 65535; return v; };
  const r16 = p => rd(p) | rd(p + 1 & 65535) << 8;
  const w16 = (p, v) => { wr(p, v & 255); wr(p + 1 & 65535, v >> 8); };
  const push = v => { sp = sp - 2 & 65535; w16(sp, v); };
  const pop = () => { const v = r16(sp); sp = sp + 2 & 65535; return v; };
  const hl = () => mode === 0 ? h << 8 | l : mode === 1 ? ix : iy;
  const setHL = v => { if (mode === 0) { h = v >> 8; l = v & 255; } else if (mode === 1) ix = v; else iy = v; };
  const ea = () => { if (mode === 0) return h << 8 | l; cyc += 8; return (mode === 1 ? ix : iy) + (im8() << 24 >> 24) & 65535; };
  const get = (n, p) => { switch (n) { case 0: return b; case 1: return c; case 2: return d; case 3: return e; case 4: return mode === 0 ? h : hl() >> 8; case 5: return mode === 0 ? l : hl() & 255; case 6: return rd(p); default: return a; } };
  const set = (n, v, p) => { switch (n) { case 0: b = v; break; case 1: c = v; break; case 2: d = v; break; case 3: e = v; break; case 4: if (mode === 0) h = v; else setHL(hl() & 255 | v << 8); break; case 5: if (mode === 0) l = v; else setHL(hl() & 0xFF00 | v); break; case 6: wr(p, v); break; default: a = v; } };
  const rp = n => n === 0 ? b << 8 | c : n === 1 ? d << 8 | e : n === 2 ? hl() : sp;
  const setRP = (n, v) => { if (n === 0) { b = v >> 8; c = v & 255; } else if (n === 1) { d = v >> 8; e = v & 255; } else if (n === 2) setHL(v); else sp = v; };

  function alu(op, v) {
    let q;
    switch (op) {
      case 0: case 1: { const k = op === 1 ? f & C : 0; q = a + v + k; f = SZ[q & 255] | (a ^ v ^ q) & H | ((a ^ q) & (v ^ q) & 128 ? P : 0) | q >> 8 & 1; a = q & 255; return; }
      case 2: case 3: case 7: { const k = op === 3 ? f & C : 0; q = a - v - k; f = SZ[q & 255] | (a ^ v ^ q) & H | ((a ^ v) & (a ^ q) & 128 ? P : 0) | N | (q < 0 ? C : 0); if (op === 7) f = f & ~(X | Y) | v & (X | Y); else a = q & 255; return; }
      case 4: a &= v; f = SZP[a] | H; return;
      case 5: a ^= v; f = SZP[a]; return;
      case 6: a |= v; f = SZP[a]; return;
    }
  }
  const inc = v => { v = v + 1 & 255; f = f & C | SZ[v] | (v & 15 ? 0 : H) | (v === 128 ? P : 0); return v; };
  const dec = v => { v = v - 1 & 255; f = f & C | SZ[v] | ((v & 15) === 15 ? H : 0) | (v === 127 ? P : 0) | N; return v; };
  const cond = n => { switch (n) { case 0: return !(f & Z); case 1: return !!(f & Z); case 2: return !(f & C); case 3: return !!(f & C); case 4: return !(f & P); case 5: return !!(f & P); case 6: return !(f & S); default: return !!(f & S); } };
  function rot(op, v) {
    let k;
    switch (op) {
      case 0: k = v >> 7; v = v << 1 & 255 | k; break; case 1: k = v & 1; v = v >> 1 | k << 7; break;
      case 2: k = v >> 7; v = v << 1 & 255 | f & 1; break; case 3: k = v & 1; v = v >> 1 | (f & 1) << 7; break;
      case 4: k = v >> 7; v = v << 1 & 255; break; case 5: k = v & 1; v = v >> 1 | v & 128; break;
      case 6: k = v >> 7; v = v << 1 & 255 | 1; break; default: k = v & 1; v >>= 1;
    }
    f = SZP[v] | k; return v;
  }
  const addHL = v => { const p = hl(), q = p + v; f = f & (S | Z | P) | (p ^ v ^ q) >> 8 & H | q >> 16 & 1 | q >> 8 & (X | Y); setHL(q & 65535); };

  function cb() {
    if (mode) { const p = (mode === 1 ? ix : iy) + (im8() << 24 >> 24) & 65535, op = im8(), n = op >> 3 & 7; let v = rd(p); cyc += 19; if (op >> 6 === 1) { f = f & C | H | (v & 1 << n ? n === 7 ? S : 0 : Z | P); return; } v = op >> 6 === 0 ? rot(n, v) : op >> 6 === 2 ? v & ~(1 << n) : v | 1 << n; wr(p, v); cyc += 4; const q = op & 7; if (q !== 6) { const m = mode; mode = 0; set(q, v, 0); mode = m; } return; }
    const op = im8(), n = op >> 3 & 7, q = op & 7, p = h << 8 | l; let v = get(q, p); cyc += q === 6 ? op >> 6 === 1 ? 12 : 15 : 8; r++;
    switch (op >> 6) { case 0: set(q, rot(n, v), p); break; case 1: f = f & C | H | (v & 1 << n ? n === 7 ? S : 0 : Z | P) | v & (X | Y); break; case 2: set(q, v & ~(1 << n), p); break; default: set(q, v | 1 << n, p); }
  }
  function ed() {
    const op = im8(); r++; mode = 0;
    if (op >= 0x40 && op < 0x80) {
      const n = op >> 3 & 7;
      switch (op & 7) {
        case 0: { const v = pin(b << 8 | c); if (n !== 6) set(n, v, 0); f = f & C | SZP[v]; cyc += 12; return; }
        case 1: pout(b << 8 | c, n === 6 ? 0 : get(n, 0)); cyc += 12; return;
        case 2: { const p = h << 8 | l, v = rp(n >> 1), k = f & C, add = n & 1, q = add ? p + v + k : p - v - k, w = q & 65535; f = w >> 8 & (S | X | Y) | (w ? 0 : Z) | (p ^ v ^ q) >> 8 & H | ((add ? ~(p ^ v) : p ^ v) & (p ^ q) & 0x8000 ? P : 0) | (add ? 0 : N) | (q >> 16 & 1); h = w >> 8; l = w & 255; cyc += 15; return; }
        case 3: { const p = im16(); if (n & 1) setRP(n >> 1, r16(p)); else w16(p, rp(n >> 1)); cyc += 20; return; }
        case 4: { const v = a; a = 0; alu(2, v); cyc += 8; return; }
        case 5: pc = pop(); iff1 = iff2; cyc += 14; return;
        case 6: im = [0, 0, 1, 2, 0, 0, 1, 2][n]; cyc += 8; return;
        default:
          switch (n) {
            case 0: i = a; cyc += 9; return; case 1: r = a; cyc += 9; return;
            case 2: a = i; f = f & C | SZ[a] | (iff2 ? P : 0); cyc += 9; return; case 3: a = r & 255; f = f & C | SZ[a] | (iff2 ? P : 0); cyc += 9; return;
            case 4: { const p = h << 8 | l, v = rd(p); wr(p, v >> 4 | (a & 15) << 4); a = a & 240 | v & 15; f = f & C | SZP[a]; cyc += 18; return; }
            case 5: { const p = h << 8 | l, v = rd(p); wr(p, v << 4 & 240 | a & 15); a = a & 240 | v >> 4; f = f & C | SZP[a]; cyc += 18; return; }
          } cyc += 8; return;
      }
    }
    if (op >= 0xA0 && op < 0xC0 && (op & 7) < 4) {
      const dir = op & 8 ? -1 : 1, rep = op & 16; let p = h << 8 | l, n = b << 8 | c; cyc += 16;
      switch (op & 3) {
        case 0: { const q = d << 8 | e, v = rd(p); wr(q, v); const t = q + dir & 65535; d = t >> 8; e = t & 255; n = n - 1 & 65535; f = f & (S | Z | C) | (n ? P : 0) | (v + a) & X | ((v + a) & 2 ? Y : 0); if (rep && n) { pc = pc - 2 & 65535; cyc += 5; } break; }
        case 1: { const v = rd(p), q = a - v & 255; n = n - 1 & 65535; f = f & C | q & S | (q ? 0 : Z) | (a ^ v ^ q) & H | (n ? P : 0) | N; if (rep && n && q) { pc = pc - 2 & 65535; cyc += 5; } break; }
        case 2: wr(p, pin(n)); b = b - 1 & 255; f = f & C | SZ[b] | N; n = b << 8 | c; if (rep && b) { pc = pc - 2 & 65535; cyc += 5; } break;
        default: b = b - 1 & 255; n = b << 8 | c; pout(n, rd(p)); f = f & C | SZ[b] | N; if (rep && b) { pc = pc - 2 & 65535; cyc += 5; }
      }
      p = p + dir & 65535; h = p >> 8; l = p & 255; b = n >> 8; c = n & 255; return;
    }
    cyc += 8;
  }

  function step() {
    cyc = 0;
    if (nmiPending) { nmiPending = false; halted = false; iff1 = 0; push(pc); pc = 0x66; return 11; }
    if (halted) return 4;
    mode = 0; let op = im8(); r++;
    while (op === 0xDD || op === 0xFD) { mode = op === 0xDD ? 1 : 2; cyc += 4; op = im8(); r++; }
    if (op === 0xCB) { cb(); if (mode) cyc -= 4; return cyc; }
    if (op === 0xED) { ed(); return cyc; }
    cyc += CY[op];
    const g = op >> 6, n = op >> 3 & 7, q = op & 7;
    if (g === 1) {
      if (op === 0x76) { halted = true; return cyc; }
      if (q === 6) { const p = ea(), m = mode; mode = 0; set(n, rd(p), 0); mode = m; } else if (n === 6) { const p = ea(), m = mode; mode = 0; wr(p, get(q, 0)); mode = m; } else set(n, get(q, 0), 0);
      return cyc;
    }
    if (g === 2) { alu(n, q === 6 ? rd(ea()) : get(q, 0)); return cyc; }
    if (g === 0) switch (q) {
      case 0:
        if (n === 0) return cyc;
        if (n === 1) { let t = a; a = a2; a2 = t; t = f; f = f2; f2 = t; return cyc; }
        { const o = im8() << 24 >> 24; if (n === 2) { b = b - 1 & 255; if (b) { pc = pc + o & 65535; cyc += 5; } } else if (n === 3) pc = pc + o & 65535; else if (cond(n - 4)) { pc = pc + o & 65535; cyc += 5; } return cyc; }
      case 1: if (n & 1) addHL(rp(n >> 1)); else setRP(n >> 1, im16()); return cyc;
      case 2: switch (n) { case 0: wr(b << 8 | c, a); return cyc; case 1: a = rd(b << 8 | c); return cyc; case 2: wr(d << 8 | e, a); return cyc; case 3: a = rd(d << 8 | e); return cyc; case 4: w16(im16(), hl()); return cyc; case 5: setHL(r16(im16())); return cyc; case 6: wr(im16(), a); return cyc; default: a = rd(im16()); return cyc; }
      case 3: setRP(n >> 1, rp(n >> 1) + (n & 1 ? -1 : 1) & 65535); return cyc;
      case 4: case 5: { const p = n === 6 ? ea() : 0, v = get(n, p); set(n, q === 4 ? inc(v) : dec(v), p); return cyc; }
      case 6: { const p = n === 6 ? ea() : 0; if (n === 6 && mode) cyc -= 3; set(n, im8(), p); return cyc; }
      default: switch (n) {
        case 0: { const k = a >> 7; a = a << 1 & 255 | k; f = f & (S | Z | P) | a & (X | Y) | k; return cyc; } case 1: { const k = a & 1; a = a >> 1 | k << 7; f = f & (S | Z | P) | a & (X | Y) | k; return cyc; }
        case 2: { const k = a >> 7; a = a << 1 & 255 | f & 1; f = f & (S | Z | P) | a & (X | Y) | k; return cyc; } case 3: { const k = a & 1; a = a >> 1 | (f & 1) << 7; f = f & (S | Z | P) | a & (X | Y) | k; return cyc; }
        case 4: { let k = 0, cy = f & C; if (f & H || (a & 15) > 9) k |= 6; if (cy || a > 0x99) { k |= 0x60; cy = C; } const o = a; a = (f & N ? a - k : a + k) & 255; f = f & N | SZP[a] | (o ^ a) & H | cy; return cyc; }
        case 5: a ^= 255; f = f & (S | Z | P | C) | H | N | a & (X | Y); return cyc;
        case 6: f = f & (S | Z | P) | C | a & (X | Y); return cyc; default: f = f & (S | Z | P) | (f & C ? H : C) | a & (X | Y); return cyc;
      }
    }
    switch (q) {
      case 0: if (cond(n)) { pc = pop(); cyc += 6; } return cyc;
      case 1: if (!(n & 1)) { const v = pop(), k = n >> 1; if (k === 3) { a = v >> 8; f = v & 255; } else setRP(k, v); return cyc; }
        if (n === 1) pc = pop(); else if (n === 3) { let t = b; b = b2; b2 = t; t = c; c = c2; c2 = t; t = d; d = d2; d2 = t; t = e; e = e2; e2 = t; t = h; h = h2; h2 = t; t = l; l = l2; l2 = t; } else if (n === 5) pc = hl(); else sp = hl(); return cyc;
      case 2: { const p = im16(); if (cond(n)) pc = p; return cyc; }
      case 3: switch (n) {
        case 0: pc = im16(); return cyc; case 2: pout(a << 8 | im8(), a); return cyc; case 3: a = pin(a << 8 | im8()); return cyc;
        case 4: { const v = r16(sp); w16(sp, hl()); setHL(v); return cyc; } case 5: { let t = d; d = h; h = t; t = e; e = l; l = t; return cyc; }
        case 6: iff1 = iff2 = 0; return cyc; case 7: iff1 = iff2 = 1; return cyc; } return cyc;
      case 4: { const p = im16(); if (cond(n)) { push(pc); pc = p; cyc += 7; } return cyc; }
      case 5: if (n === 1) { const p = im16(); push(pc); pc = p; } else { const k = n >> 1; push(k === 3 ? a << 8 | f : rp(k)); } return cyc;
      case 6: alu(n, im8()); return cyc;
      default: push(pc); pc = n * 8; return cyc;
    }
  }
  return {
    step, nmi() { nmiPending = true; },
    reset() { a = f = 255; b = c = d = e = h = l = ix = iy = i = r = 0; sp = 0xFFFF; pc = 0; iff1 = iff2 = im = 0; halted = nmiPending = false; },
    get pc() { return pc; }, get halted() { return halted; },
    save() { return [a, f, b, c, d, e, h, l, ix, iy, sp, pc, i, r, a2, f2, b2, c2, d2, e2, h2, l2, iff1, iff2, im, halted ? 1 : 0, nmiPending ? 1 : 0]; },
    load(q) { [a, f, b, c, d, e, h, l, ix, iy, sp, pc, i, r, a2, f2, b2, c2, d2, e2, h2, l2, iff1, iff2, im] = q; halted = !!q[25]; nmiPending = !!q[26]; }
  };
};
})(typeof self !== 'undefined' ? self : globalThis);
