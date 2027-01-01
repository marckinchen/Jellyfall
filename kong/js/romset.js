/* Reads the player's own ROM zip, in the browser, and checks each chip by CRC-32. Nothing is uploaded. */
(function (root) {
'use strict';
// chip, crc32, size, region, offset. This is the US set; a zip that also holds other versions is fine, extra chips are ignored.
const CHIPS = [
  ['c_5et_g', 0xBA70B88B, 0x1000, 'main', 0x0000], ['c_5ct_g', 0x5EC461EC, 0x1000, 'main', 0x1000], ['c_5bt_g', 0x1C97D324, 0x1000, 'main', 0x2000], ['c_5at_g', 0xB9005AC0, 0x1000, 'main', 0x3000],
  ['s_3i_b', 0x45A4ED06, 0x800, 'sound', 0x0000], ['s_3j_b', 0x4743FE92, 0x800, 'sound', 0x0800],
  ['v_5h_b', 0x12C8C95D, 0x800, 'tiles', 0x0000], ['v_3pt', 0x15E9C5E9, 0x800, 'tiles', 0x0800],
  ['l_4m_b', 0x59F8054D, 0x800, 'sprites', 0x0000], ['l_4n_b', 0x672E4714, 0x800, 'sprites', 0x0800], ['l_4r_b', 0xFEAA59EE, 0x800, 'sprites', 0x1000], ['l_4s_b', 0x20F2EF7E, 0x800, 'sprites', 0x1800],
  ['c-2k', 0xE273EDE5, 0x100, 'proms', 0x000], ['c-2j', 0xD6412358, 0x100, 'proms', 0x100], ['v-5e', 0xB869B8F5, 0x100, 'proms', 0x200]
];
const SIZES = { main: 0x4000, sound: 0x1000, tiles: 0x1000, sprites: 0x2000, proms: 0x300 };

const crcTable = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = d => { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = crcTable[(c ^ d[i]) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };

function inflate(src, size) { // raw DEFLATE
  const out = new Uint8Array(size); let op = 0, ip = 0, bb = 0, bc = 0;
  const bits = n => { while (bc < n) { if (ip >= src.length) throw new Error('That zip looks damaged.'); bb |= src[ip++] << bc; bc += 8; } const v = bb & (1 << n) - 1; bb >>>= n; bc -= n; return v; };
  const tree = lens => { const cnt = new Uint16Array(16), off = new Uint16Array(16), sym = new Uint16Array(lens.length); for (const l of lens) cnt[l]++; cnt[0] = 0; for (let i = 1; i < 16; i++) off[i] = off[i - 1] + cnt[i - 1]; lens.forEach((l, i) => { if (l) sym[off[l]++] = i; }); return { cnt, sym }; };
  const decode = t => { let code = 0, first = 0, idx = 0; for (let l = 1; l < 16; l++) { code |= bits(1); const c = t.cnt[l]; if (code - c < first) return t.sym[idx + code - first]; idx += c; first = first + c << 1; code <<= 1; } throw new Error('That zip looks damaged.'); };
  const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258], LE = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577], DE = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  let last;
  do {
    last = bits(1); const type = bits(2);
    if (type === 0) { bb = bc = 0; const n = src[ip] | src[ip + 1] << 8; ip += 4; out.set(src.subarray(ip, ip + n), op); op += n; ip += n; continue; }
    let lt, dt;
    if (type === 1) { const l = []; for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8); lt = tree(l); dt = tree(new Array(30).fill(5)); }
    else if (type === 2) {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Array(19).fill(0), ord = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
      for (let i = 0; i < nc; i++) cl[ord[i]] = bits(3);
      const ct = tree(cl), l = [];
      while (l.length < nl + nd) { const s = decode(ct); if (s < 16) l.push(s); else { const v = s === 16 ? l[l.length - 1] : 0; let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); while (n--) l.push(v); } }
      lt = tree(l.slice(0, nl)); dt = tree(l.slice(nl));
    } else throw new Error('That zip looks damaged.');
    for (;;) {
      const s = decode(lt); if (s === 256) break;
      if (s < 256) { out[op++] = s; continue; }
      let n = LB[s - 257] + bits(LE[s - 257]); const ds = decode(dt), d = DB[ds] + bits(DE[ds]);
      if (d > op || op + n > size) throw new Error('That zip looks damaged.');
      while (n--) { out[op] = out[op - d]; op++; }
    }
  } while (!last);
  return out;
}

function unzip(buf) {
  const d = new Uint8Array(buf), v = new DataView(d.buffer, d.byteOffset, d.length); let e = d.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That file is not a zip.');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const files = [];
  for (let i = 0; i < n && p + 46 <= d.length; i++) {
    const method = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    const name = String.fromCharCode(...d.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (us === 0 || us > 0x1000) continue; // every chip this board uses is 4 KB or less
    const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = d.subarray(start, start + cs);
    files.push({ name, data: method === 0 ? raw.slice() : inflate(raw, us) });
  }
  return files;
}

root.ROMSet = {
  crc32, unzip, CHIPS, SIZES,
  fromZip(buf) { return this.fromFiles([buf]); },
  fromFiles(bufs) { // one zip, or the loose chip files
    const all = []; for (const b of bufs) { const d = new Uint8Array(b); if (d[0] === 0x50 && d[1] === 0x4B) all.push(...unzip(b)); else all.push({ data: d }); }
    const byCrc = new Map(all.map(f => [crc32(f.data), f.data]));
    const out = {}, missing = []; for (const k in SIZES) out[k] = new Uint8Array(SIZES[k]);
    for (const [name, crc, size, region, off] of CHIPS) { const f = byCrc.get(crc); if (f && f.length === size) out[region].set(f, off); else missing.push(name); }
    if (missing.length) throw new Error(missing.length === CHIPS.length ? 'No Donkey Kong chips found in there. Pick the zip that holds the ROM files.' : 'That is a different Donkey Kong version, or it is missing chips: ' + missing.join(', '));
    return out;
  }
};
})(typeof self !== 'undefined' ? self : globalThis);
