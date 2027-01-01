/* Intel 8035 (MCS-48) – the sound CPU. One step() = one instruction, returned in machine cycles (400 kHz on this board). */
(function (root) {
'use strict';
root.createI8035 = function (rom, io) { // io: { busR(addr), busW(v), p1(v), p2(v), p2in(), t0(), t1() }
  const ram = new Uint8Array(64); let a = 0, pc = 0, psw = 8, f1 = 0, timer = 0, pre = 0, tRun = 0, tf = 0, mb = 0, p1 = 255, p2 = 255, irqEn = 0, tEn = 0, inIrq = false, irqLine = 0, tIrq = 0, t1Last = 0;
  const R = n => (psw & 16 ? 24 : 0) + n, fetch = () => { const v = rom[pc & 0xFFF]; pc = pc & 0x800 | pc + 1 & 0x7FF; return v; };
  const push = () => { const s = 8 + (psw & 7) * 2; ram[s] = pc & 255; ram[s + 1] = pc >> 8 & 15 | psw & 0xF0; psw = psw & 0xF8 | psw + 1 & 7; };
  const pull = r => { psw = psw & 0xF8 | psw - 1 & 7; const s = 8 + (psw & 7) * 2; pc = ram[s] | (ram[s + 1] & 15) << 8; if (r) { psw = psw & 15 | ram[s + 1] & 0xF0; inIrq = false; } };
  const add = (v, c) => { const q = a + v + c; psw = psw & 0x3F | (q > 255 ? 128 : 0) | ((a & 15) + (v & 15) + c > 15 ? 64 : 0); a = q & 255; };
  function tick(n) { if (tRun === 1) { pre += n; while (pre >= 32) { pre -= 32; timer = timer + 1 & 255; if (!timer) { tf = 1; if (tEn) tIrq = 1; } } } else if (tRun === 2) { const t = io.t1(); if (t1Last && !t) { timer = timer + 1 & 255; if (!timer) { tf = 1; if (tEn) tIrq = 1; } } t1Last = t; } }
  function step() {
    if (!inIrq) { if (irqLine && irqEn) { push(); pc = 3; inIrq = true; tick(2); return 2; } if (tIrq && tEn) { tIrq = 0; push(); pc = 7; inIrq = true; tick(2); return 2; } }
    const op = fetch(), lo = op & 15, hi = op >> 4; let cy = 1;
    const jcc = t => { const v = fetch(); cy = 2; if (t) pc = pc - 1 & 0xF00 | v; };
    const src = lo >= 8 ? R(lo & 7) : lo === 0 || lo === 1 ? ram[R(lo)] & 63 : -1;
    if (lo === 4 && !(hi & 1)) { const v = fetch(); pc = (inIrq ? 0 : mb) | hi >> 1 << 8 | v; cy = 2; }
    else if (lo === 4) { const v = fetch(); push(); pc = (inIrq ? 0 : mb) | hi >> 1 << 8 | v; cy = 2; }
    else if (lo === 2 && hi & 1) jcc(a >> (hi >> 1) & 1);
    else if (src >= 0 && ![0x08, 0x09, 0x0A, 0x38, 0x39, 0x3A, 0x88, 0x89, 0x8A, 0x98, 0x99, 0x9A, 0x80, 0x81, 0x90, 0x91, 0x00, 0x01, 0x02, 0x0C, 0x0D, 0x0E, 0x0F, 0x3C, 0x3D, 0x3E, 0x3F, 0x8C, 0x8D, 0x8E, 0x8F, 0x9C, 0x9D, 0x9E, 0x9F, 0xE0, 0xE1, 0xC0, 0xC1, 0x0B, 0x3B, 0x8B, 0x9B].includes(op)) {
      const v = ram[src];
      switch (hi) {
        case 1: ram[src] = v + 1; break; case 2: ram[src] = a; a = v; break; case 3: ram[src] = v & 0xF0 | a & 15; a = a & 0xF0 | v & 15; break;
        case 4: a |= v; break; case 5: a &= v; break; case 6: add(v, 0); break; case 7: add(v, psw >> 7); break; case 10: ram[src] = a; break; case 11: ram[src] = fetch(); cy = 2; break;
        case 12: ram[src] = v - 1; break; case 13: a ^= v; break; case 14: { const t = fetch(); cy = 2; ram[src] = v - 1; if (ram[src]) pc = pc - 1 & 0xF00 | t; break; } case 15: a = v; break;
      }
    } else switch (op) {
      case 0x02: io.busW(a); cy = 2; break; case 0x03: add(fetch(), 0); cy = 2; break; case 0x13: add(fetch(), psw >> 7); cy = 2; break;
      case 0x05: irqEn = 1; break; case 0x15: irqEn = 0; break; case 0x25: tEn = 1; break; case 0x35: tEn = 0; tIrq = 0; break;
      case 0x07: a = a - 1 & 255; break; case 0x17: a = a + 1 & 255; break; case 0x27: a = 0; break; case 0x37: a ^= 255; break; case 0x47: a = a >> 4 | a << 4 & 240; break;
      case 0x57: { let c = psw & 128; if ((a & 15) > 9 || psw & 64) { a += 6; if (a > 255) c = 128; } if ((a >> 4 & 15) > 9 || c) { a += 0x60; c = 128; } a &= 255; psw = psw & 127 | c; break; }
      case 0x67: { const c = a & 1; a = a >> 1 | psw & 128; psw = psw & 127 | c << 7; break; } case 0x77: a = a >> 1 | (a & 1) << 7; break; case 0xE7: a = a << 1 & 255 | a >> 7; break; case 0xF7: { const c = a >> 7; a = a << 1 & 255 | psw >> 7; psw = psw & 127 | c << 7; break; }
      case 0x08: a = io.busR(-1); cy = 2; break; case 0x09: a = p1; cy = 2; break; case 0x0A: a = p2 & io.p2in(); cy = 2; break;
      case 0x39: p1 = a; io.p1(a); cy = 2; break; case 0x3A: p2 = a; io.p2(a); cy = 2; break;
      case 0x80: case 0x81: a = io.busR(ram[R(op & 1)]); cy = 2; break; case 0x90: case 0x91: io.busW(a); cy = 2; break;
      case 0x89: p1 |= fetch(); io.p1(p1); cy = 2; break; case 0x99: p1 &= fetch(); io.p1(p1); cy = 2; break; case 0x8A: p2 |= fetch(); io.p2(p2); cy = 2; break; case 0x9A: p2 &= fetch(); io.p2(p2); cy = 2; break;
      case 0x88: case 0x98: fetch(); cy = 2; break;
      case 0x23: a = fetch(); cy = 2; break; case 0x43: a |= fetch(); cy = 2; break; case 0x53: a &= fetch(); cy = 2; break; case 0xD3: a ^= fetch(); cy = 2; break;
      case 0xA3: a = rom[pc & 0xF00 | a]; cy = 2; break; case 0xE3: a = rom[pc & 0x800 | 0x300 | a]; cy = 2; break; case 0xB3: pc = pc & 0xF00 | rom[pc & 0xF00 | a]; cy = 2; break;
      case 0x42: a = timer; break; case 0x62: timer = a; break; case 0x45: tRun = 2; t1Last = io.t1(); break; case 0x55: tRun = 1; pre = 0; break; case 0x65: tRun = 0; break;
      case 0x83: pull(false); cy = 2; break; case 0x93: pull(true); cy = 2; break;
      case 0x85: psw &= ~32; break; case 0x95: psw ^= 32; break; case 0xA5: f1 = 0; break; case 0xB5: f1 ^= 1; break; case 0x97: psw &= 127; break; case 0xA7: psw ^= 128; break;
      case 0xC5: psw &= ~16; break; case 0xD5: psw |= 16; break; case 0xC7: a = psw; break; case 0xD7: psw = a | 8; break; case 0xE5: mb = 0; break; case 0xF5: mb = 0x800; break;
      case 0x16: { const t = tf; tf = 0; jcc(t); break; } case 0x26: jcc(!io.t0()); break; case 0x36: jcc(io.t0()); break; case 0x46: jcc(!io.t1()); break; case 0x56: jcc(io.t1()); break;
      case 0x76: jcc(f1); break; case 0x86: jcc(irqLine); break; case 0x96: jcc(a); break; case 0xB6: jcc(psw & 32); break; case 0xC6: jcc(!a); break; case 0xE6: jcc(!(psw & 128)); break; case 0xF6: jcc(psw & 128); break;
    }
    tick(cy); return cy;
  }
  return { step, setIRQ(v) { irqLine = v; }, reset() { ram.fill(0); a = pc = f1 = timer = pre = tRun = tf = mb = irqEn = tEn = irqLine = tIrq = 0; psw = 8; p1 = p2 = 255; inIrq = false; }, get pc() { return pc; },
    save() { return [ram.slice(), [a, pc, psw, f1, timer, pre, tRun, tf, mb, p1, p2, irqEn, tEn, inIrq ? 1 : 0, irqLine, tIrq, t1Last]]; }, load(q) { ram.set(q[0]); let n; [a, pc, psw, f1, timer, pre, tRun, tf, mb, p1, p2, irqEn, tEn, n, irqLine, tIrq, t1Last] = q[1]; inIrq = !!n; } };
};
})(typeof self !== 'undefined' ? self : globalThis);
