// Draws every card into two sheets at start-up: colour, and surface (R height, G gold foil, B polished gem).
// The card shader lights the surface live, so the gold and the gems catch the light as cards move.
(function (root) {
'use strict';
const U = 200, V = 288, PAD = 6, COLS = 9, ROWS = 7;   // card units, bleed, sheet grid
const BACK = 52;

const DECKS = {
  pearl:    { name: 'Pearl',        stars: 0,  paper: ['#fffdf8', '#f1e7da'], ink: ['#d3143d', '#171f4d'], gem: [['#ff5f78', '#c10b36', '#5a0220'], ['#4f6be0', '#1a2768', '#070b28']], gem2: [['#ff8a5a', '#d5231f', '#6a0712'], ['#3f86a8', '#123a55', '#04121f']], win: [['#8d1434', '#2c0514'], ['#24408f', '#0a1136']], back: ['#1c2c78', '#0a1036'], foil: '#e9b95a', glow: 0 },
  midnight: { name: 'Midnight',     stars: 6,  paper: ['#1d2550', '#0d1130'], ink: ['#ff7d93', '#9fdcff'], gem: [['#ffc0c9', '#ff4f74', '#8f1040'], ['#e2f6ff', '#58b9ff', '#1746a8']], gem2: [['#ffd9b0', '#ff7b52', '#9c2030'], ['#d8fff4', '#3fd6c6', '#0c6a78']], win: [['#a32452', '#2b0a2a'], ['#2a62c0', '#0a1440']], back: ['#4a1f6e', '#150a30'], foil: '#f0c878', glow: 1 },
  jade:     { name: 'Jade Palace',  stars: 15, paper: ['#f6fbf1', '#d6e6d4'], ink: ['#c02a2a', '#0c4a3c'], gem: [['#ff8468', '#c8281f', '#5b0a0e'], ['#4fc79a', '#0d6a50', '#03251f']], gem2: [['#ffab5c', '#dd5a14', '#6e1d04'], ['#58b0a8', '#0d5158', '#031d24']], win: [['#a22a1c', '#3a0a08'], ['#0f6b55', '#032822']], back: ['#0c6b56', '#032a24'], foil: '#f0c765', glow: 0 },
  rose:     { name: 'Rose Gold',    stars: 30, paper: ['#fff3ee', '#f3d3cc'], ink: ['#cf1f5e', '#43204f'], gem: [['#ff86ad', '#d41f63', '#640b35'], ['#9a72cf', '#4b2673', '#190a2c']], gem2: [['#ffa08c', '#e04a50', '#701026'], ['#7f86d8', '#333a86', '#10123a']], win: [['#b02a62', '#3c0a28'], ['#5b3a8f', '#1a0d38']], back: ['#a03a5c', '#3c0f2c'], foil: '#ffb896', glow: 0 },
  ember:    { name: 'Emberglass',   stars: 50, paper: ['#2c1713', '#120806'], ink: ['#ff8a4a', '#dfe6fb'], gem: [['#ffd08a', '#ff5a1f', '#8a1404'], ['#f2f6ff', '#a9b6d6', '#3c4662']], gem2: [['#ffc878', '#ff7a1a', '#8a2a04'], ['#e6f6f4', '#8fb4b4', '#2c4a4e']], win: [['#a8340f', '#2c0a04'], ['#4a587c', '#12172a']], back: ['#7a1f10', '#200604'], foil: '#ffc25e', glow: 1 },
};

// ---------------------------------------------------------------- suits, in a -1..1 box
const SUITS = [
  'M0-1C.34-.6.95-.24.95.24C.95.58.71.72.5.72C.32.72.17.63.08.48C.1.74.18.88.34 1L-.34 1C-.18.88-.1.74-.08.48C-.17.63-.32.72-.5.72C-.71.72-.95.58-.95.24C-.95-.24-.34-.6 0-1Z',
  'M0 .96C-.35.6-1 .16-1-.36C-1-.74-.74-.94-.48-.94C-.25-.94-.08-.8 0-.56C.08-.8.25-.94.48-.94C.74-.94 1-.74 1-.36C1 .16.35.6 0 .96Z',
  'M.1.28C.12.62.2.86.36 1L-.36 1C-.2.86-.12.62-.1.28C-.2.5-.36.58-.54.58C-.8.58-.99.38-.99.14C-.99-.1-.79-.3-.54-.3C-.47-.3-.4-.28-.34-.25C-.42-.35-.46-.44-.46-.55C-.46-.8-.26-1 0-1C.26-1 .46-.8.46-.55C.46-.44.42-.35.34-.25C.4-.28.47-.3.54-.3C.79-.3.99-.1.99.14C.99.38.8.58.54.58C.36.58.2.5.1.28Z',
  'M0-1C.2-.58.46-.26.8 0C.46.26.2.58 0 1C-.2.58-.46.26-.8 0C-.46-.26-.2-.58 0-1Z',
];
const suitPath = (s, x, y, r) => { const p = new Path2D(); p.addPath(new Path2D(SUITS[s]), new DOMMatrix([r, 0, 0, r, x, y])); return p; };
const P = d => new Path2D(d);

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// A cabochon gem: bevelled by its distance from the edge, with cut facets and light pooled at the base.
function gem(s, size, cols) {
  const S = Math.round(size), c = canvas(S, S), m = canvas(S, S), x = c.getContext('2d'), y = m.getContext('2d');
  x.fill(suitPath(s, S / 2, S / 2, S / 2 - 1.5));
  const im = x.getImageData(0, 0, S, S), a = im.data, d = new Float32Array(S * S);
  const D = Math.SQRT2;
  for (let i = 0; i < S * S; i++) d[i] = a[i * 4 + 3] > 127 ? 1e6 : 0;
  for (let j = 1; j < S - 1; j++) for (let i = 1; i < S - 1; i++) { const k = j * S + i; if (d[k]) d[k] = Math.min(d[k], d[k - 1] + 1, d[k - S] + 1, d[k - S - 1] + D, d[k - S + 1] + D); }
  for (let j = S - 2; j > 0; j--) for (let i = S - 2; i > 0; i--) { const k = j * S + i; if (d[k]) d[k] = Math.min(d[k], d[k + 1] + 1, d[k + S] + 1, d[k + S + 1] + D, d[k + S - 1] + D); }
  const [hi, mid, lo] = cols.map(hex), out = y.createImageData(S, S), b = out.data, bev = S * .15;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const k = j * S + i, q = k * 4, t = Math.min(d[k] / bev, 1), u = i / S * 2 - 1, v = j / S * 2 - 1;
    const h = Math.sqrt(1 - (1 - t) * (1 - t));
    const ang = Math.atan2(v + .05, u) / Math.PI * 7 + 7, f = Math.floor(ang), fr = ang - f;
    let g = (f & 1 ? .13 : -.07) + (fr - .5) * .16;
    if (t >= 1) g = g * .55 + (Math.abs(u) + Math.abs(v + .1) < .36 ? .12 : 0);
    const pool = Math.max(0, 1 - Math.hypot(u * 1.1, v - .5) * 1.25);
    let L = .5 - v * .34 + g + pool * .5 - (1 - h) * .34;
    const r = Math.hypot(u + .34, (v + .42) * 1.25); L += Math.max(0, .5 - r) * .8;
    const p = L < .5 ? mix(lo, mid, Math.max(0, L) * 2) : mix(mid, hi, Math.min(1.25, (L - .5) * 2));
    for (let n = 0; n < 3; n++) a[q + n] = Math.max(0, Math.min(255, p[n]));
    b[q] = 60 + h * 190; b[q + 1] = 0; b[q + 2] = 255; b[q + 3] = a[q + 3];
  }
  x.putImageData(im, 0, 0); y.putImageData(out, 0, 0);
  return { c, m };
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// ---------------------------------------------------------------- pen: draws colour and surface together
function Pen(c, m, deck) {
  const foil = deck.foil;
  const pen = {
    c, m,
    lin: (x0, y0, x1, y1, ...s) => { const g = c.createLinearGradient(x0, y0, x1, y1); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g; },
    rad: (x, y, r, ...s) => { const g = c.createRadialGradient(x, y, 0, x, y, r); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g; },
    // surface: h height 0..255, f foil 0..255, g gem 0..255
    fill(p, col, h = 110, f = 0, g = 0) { c.fillStyle = col; c.fill(p); m.fillStyle = `rgb(${h},${f},${g})`; m.fill(p); },
    line(p, w, col, h = 110, f = 0, g = 0) { for (const [x, s] of [[c, col], [m, `rgb(${h},${f},${g})`]]) { x.lineWidth = w; x.strokeStyle = s; x.lineCap = x.lineJoin = 'round'; x.stroke(p); } },
    gold(p, h = 190) { pen.fill(p, foil, h, 255, 0); },
    wire(p, w = 2, h = 190) { pen.line(p, w, foil, h, 255, 0); },
    shade(p, col) { c.fillStyle = col; c.fill(p); },
    clip(p, fn) { c.save(); m.save(); c.clip(p); m.clip(p); fn(); c.restore(); m.restore(); },
    dot: (x, y, r) => { const q = new Path2D(); q.arc(x, y, r, 0, 7); return q; },
    oval: (x, y, a, b, t = 0) => { const q = new Path2D(); q.ellipse(x, y, a, b, t, 0, 7); return q; },
    mirror(d) { const q = new Path2D(d); q.addPath(new Path2D(d), new DOMMatrix([-1, 0, 0, 1, 200, 0])); return q; },
    img(g, x, y, w) { c.drawImage(g.c, x, y, w, w); m.drawImage(g.m, x, y, w, w); },
  };
  return pen;
}

// ---------------------------------------------------------------- court portraits
const PEOPLE = [ // by suit: skin, skin shade, hair, hair light
  { skin: '#8d5638', shade: '#6a3b28', hair: '#15101c', lit: '#3a2c48', lip: '#a8333f' },
  { skin: '#f3c9a8', shade: '#d79c7c', hair: '#7a2413', lit: '#c0532a', lip: '#c42b3c' },
  { skin: '#c98d63', shade: '#a46a47', hair: '#241712', lit: '#5a3a28', lip: '#ad3a3a' },
  { skin: '#f6d8bd', shade: '#dcae8e', hair: '#c88a35', lit: '#f2cd76', lip: '#cf3a4a' },
];

function court(p, r, s, deck, small) {
  const who = PEOPLE[s], side = s & 1, w = deck.win[side ? 0 : 1], alt = deck.win[side ? 1 : 0], foil = deck.foil;
  const frame = P('M16 272V118Q16 84 50 84H150Q184 84 184 118V272Q184 276 180 276H20Q16 276 16 272Z');
  p.fill(frame, p.rad(100, 160, 130, mixHex(w[0], '#ffffff', .22), w[0], w[1]), 90);
  p.clip(frame, () => {
    // halo of rays behind the head
    const rays = new Path2D();
    for (let i = 0; i < 28; i++) { const a = Math.PI + Math.PI * (i + .5) / 28, r0 = 56, r1 = i % 2 ? 118 : 92; rays.moveTo(100 + Math.cos(a) * r0, 172 + Math.sin(a) * r0); rays.lineTo(100 + Math.cos(a) * r1, 172 + Math.sin(a) * r1); }
    p.wire(rays, 1.6, 160);
    p.wire(p.dot(100, 172, 56), 2.2, 170);
    [king, queen, jack][12 - r === 0 ? 0 : 12 - r](p, who, w, alt, foil, s, small);
  });
  p.wire(frame, 3.4, 200);
}
const mixHex = (a, b, t) => '#' + mix(hex(a), hex(b), t).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

function face(p, who, o) {
  const { cy = 176, rx = 27, ry = 34 } = o;
  const neck = P(`M87 ${cy + 18}V${cy + 52}Q100 ${cy + 62} 113 ${cy + 52}V${cy + 18}Z`);
  p.fill(neck, who.shade, 100);
  const f = P(`M${100 - rx} ${cy - 10}C${100 - rx} ${cy - ry - 8} ${100 + rx} ${cy - ry - 8} ${100 + rx} ${cy - 10}C${100 + rx} ${cy + 14} ${100 + 15} ${cy + ry} 100 ${cy + ry}C${100 - 15} ${cy + ry} ${100 - rx} ${cy + 14} ${100 - rx} ${cy - 10}Z`);
  p.fill(f, p.lin(70, 0, 130, 0, who.skin, who.skin, who.shade), 130);
  p.clip(f, () => {
    p.shade(P(`M100 ${cy - 40}C108 ${cy - 14} 97 ${cy + 2} 105 ${cy + 8}C100 ${cy + 16} 108 ${cy + 24} 100 ${cy + 40}H140V${cy - 40}Z`), who.shade + '88');
    p.shade(p.oval(100 - 15, cy + 8, 8, 5), who.lip + '30');
    p.shade(p.oval(100 + 15, cy + 8, 8, 5), who.lip + '30');
  });
  // brow running into the nose, in one line
  p.line(P(`M82 ${cy - 10}Q90 ${cy - 16} 96 ${cy - 10}Q99 ${cy - 4} 96.5 ${cy + 6}Q99 ${cy + 9} 102 ${cy + 7}M118 ${cy - 10}Q110 ${cy - 16} 105 ${cy - 11}`), 2, mixHex(who.hair, '#3a1410', .4), 130);
  // lowered eyes
  p.line(P(`M81 ${cy - 3}Q88 ${cy + 2.5} 94 ${cy - 2.5}M106 ${cy - 2.5}Q112 ${cy + 2.5} 119 ${cy - 3}`), 2.4, '#1a0c10', 130);
  if (o.lash) p.line(P(`M81 ${cy - 3}L78 ${cy - 4.5}M84.5 ${cy}L82.5 ${cy + 2.5}M119 ${cy - 3}L122 ${cy - 4.5}M115.5 ${cy}L117.5 ${cy + 2.5}`), 1.5, '#1a0c10', 130);
  if (o.lid) p.shade(P(`M81 ${cy - 3}Q88 ${cy - 9} 94 ${cy - 2.5}Q88 ${cy + 2.5} 81 ${cy - 3}ZM106 ${cy - 2.5}Q112 ${cy - 9} 119 ${cy - 3}Q112 ${cy + 2.5} 106 ${cy - 2.5}Z`), o.lid);
  if (o.lips) { p.fill(P(`M92 ${cy + 16}Q96 ${cy + 12.5} 100 ${cy + 14.5}Q104 ${cy + 12.5} 108 ${cy + 16}Q100 ${cy + 23} 92 ${cy + 16}Z`), who.lip, 140, 0, 150); }
}

function robe(p, w, alt, s, y = 226) {
  const body = P(`M4 290C10 ${y + 14} 46 ${y + 4} 78 ${y - 2}L100 ${y + 24}L122 ${y - 2}C154 ${y + 4} 190 ${y + 14} 196 290Z`);
  p.fill(body, p.lin(0, y, 0, 284, mixHex(w[0], '#ffffff', .18), w[0], w[1]), 110);
  return body;
}

function king(p, who, w, alt, foil, s) {
  // long hair behind
  p.fill(P('M66 150C52 176 54 214 62 236H138C146 214 148 176 134 150Z'), p.lin(60, 0, 140, 0, who.lit, who.hair, who.hair), 100);
  const b = robe(p, alt, w, s, 232);
  // fur collar
  const fur = P('M30 262C40 236 70 226 84 226L100 250L116 226C130 226 160 236 170 262L158 276H42Z');
  p.fill(fur, p.lin(0, 226, 0, 276, '#fffaf0', '#d8cbb8'), 150);
  for (const [x, y] of [[52, 254], [68, 242], [70, 262], [132, 242], [148, 254], [130, 262]]) p.fill(P(`M${x} ${y - 5}Q${x + 3.4} ${y + 2} ${x} ${y + 5}Q${x - 3.4} ${y + 2} ${x} ${y - 5}Z`), '#1b1420', 120);
  face(p, who, { cy: 172, rx: 28, ry: 34 });
  // beard and moustache
  const beard = P('M70 166C69 178 76 184 82 183C90 181 95 181 100 182C105 181 110 181 118 183C124 184 131 178 130 166C136 190 130 214 118 226C110 236 104 240 100 248C96 240 90 236 82 226C70 214 64 190 70 166Z');
  p.fill(beard, p.lin(70, 0, 130, 0, who.lit, who.hair, mixHex(who.hair, '#000000', .25)), 150);
  p.line(P('M82 192C80 206 86 218 92 226M92 194C90 208 94 220 98 234M108 194C110 208 106 220 102 234M118 192C120 206 114 218 108 226'), 1.8, who.lit, 170);
  p.fill(P('M100 184C92 180 82 184 76 194C86 196 95 194 100 189C105 194 114 196 124 194C118 184 108 180 100 184Z'), who.lit, 175);
  p.fill(P('M94 192Q100 196 106 192Q100 199 94 192Z'), who.lip, 120);
  // crown
  p.gold(P('M64 148L56 104L76 124L86 96L100 118L114 96L124 124L144 104L136 148Q100 138 64 148Z'), 200);
  p.shade(P('M100 118L114 96L124 124L144 104L136 148Q118 142 100 142Z'), '#00000026');
  for (const [x, y, r] of [[56, 102, 5], [86, 94, 5.5], [114, 94, 5.5], [144, 102, 5]]) p.fill(p.dot(x, y, r), '#fff3d6', 230, 90, 200);
  p.fill(P('M62 150Q100 139 138 150L137 158Q100 148 63 158Z'), w[1], 120);
  p.fill(suitPath(s, 100, 131, 9), mixHex(w[0], '#ffffff', .15), 200, 0, 255);
  p.wire(P('M62 150Q100 139 138 150M63 158Q100 148 137 158'), 2);
}

function queen(p, who, w, alt, foil, s) {
  // fall of hair
  p.fill(P('M100 122C62 122 56 160 58 190C60 220 46 234 42 262L82 268H118L158 262C154 234 140 220 142 190C144 160 138 122 100 122Z'), p.lin(46, 0, 154, 0, who.lit, who.hair, who.hair), 120);
  p.line(P('M66 160C62 196 66 222 56 254M74 196C74 222 70 240 68 260M134 160C138 196 134 222 144 254M126 196C126 222 130 240 132 260'), 1.8, who.lit, 150);
  const body = P('M30 290C32 250 62 238 84 232Q100 252 116 232C138 238 168 250 170 290Z');
  p.fill(P('M84 226V240Q100 262 116 240V226Z'), who.shade, 110);
  p.fill(body, p.lin(0, 232, 0, 286, mixHex(alt[0], '#ffffff', .2), alt[0], alt[1]), 120);
  p.wire(P('M84 232Q100 252 116 232M40 262Q100 292 160 262M34 276Q100 306 166 276'), 2.4);
  face(p, who, { cy: 176, rx: 25, ry: 33, lash: 1, lips: 1, lid: mixHex(w[0], '#ffffff', .3) + 'aa' });
  // parted hair over the brow
  p.fill(P('M100 134C84 138 74 152 74 178C64 160 68 130 100 126C132 130 136 160 126 178C126 152 116 138 100 134Z'), p.lin(66, 0, 134, 0, who.lit, who.hair, who.hair), 150);
  // fan tiara
  const fan = new Path2D();
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * .36, x = 100 + Math.cos(a) * 46, y = 148 + Math.sin(a) * 50; fan.addPath(P(`M${100 + Math.cos(a - .15) * 20} ${146 + Math.sin(a - .15) * 20}Q${100 + Math.cos(a - .2) * 38} ${148 + Math.sin(a - .2) * 40} ${x} ${y}Q${100 + Math.cos(a + .2) * 38} ${148 + Math.sin(a + .2) * 40} ${100 + Math.cos(a + .15) * 20} ${146 + Math.sin(a + .15) * 20}Z`)); }
  p.gold(fan, 200);
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * .36; p.fill(p.dot(100 + Math.cos(a) * 47, 148 + Math.sin(a) * 51, 3.6), '#fff3d6', 230, 90, 200); }
  p.gold(P('M70 150Q100 124 130 150L128 142Q100 114 72 142Z'), 210);
  p.fill(suitPath(s, 100, 131, 8), mixHex(w[0], '#ffffff', .2), 210, 0, 255);
  // drop earrings and pendant
  for (const x of [72, 128]) { p.wire(P(`M${x} 188V196`), 1.6); p.fill(P(`M${x} 194Q${x + 5} 204 ${x} 208Q${x - 5} 204 ${x} 194Z`), '#fff3d6', 220, 90, 200); }
  p.fill(suitPath(s, 100, 256, 9), mixHex(w[0], '#ffffff', .2), 210, 0, 255);
}

function jack(p, who, w, alt, foil, s) {
  // bobbed hair
  p.fill(P('M100 128C64 128 62 160 64 186C66 202 60 208 58 212C72 216 84 212 88 204H112C116 212 128 216 142 212C140 208 134 202 136 186C138 160 136 128 100 128Z'), p.lin(60, 0, 140, 0, who.lit, who.hair, who.hair), 120);
  const b = robe(p, w, alt, s, 232);
  // quartered doublet
  p.clip(b, () => {
    p.fill(P('M100 250V296H0V226H84Z'), p.lin(0, 226, 0, 290, mixHex(alt[0], '#ffffff', .2), alt[1]), 110);
    p.wire(P('M100 250V290M46 238L62 290M154 238L138 290'), 2.4);
  });
  for (const y of [264, 275]) p.gold(p.dot(100, y, 3.4), 220);
  // pleated ruff
  const ruff = new Path2D(); ruff.moveTo(62, 232);
  for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10), x = 100 + Math.cos(a) * 40, y = 224 + Math.sin(a) * 22; ruff.quadraticCurveTo(x - 1, y + 9, x + 4, y); }
  ruff.lineTo(122, 214); ruff.quadraticCurveTo(100, 232, 78, 214); ruff.closePath();
  p.fill(ruff, p.lin(0, 210, 0, 250, '#fffaf0', '#cfc4b8'), 150);
  face(p, who, { cy: 176, rx: 25, ry: 32, lips: 1 });
  p.fill(P('M74 176C70 150 84 146 100 146C116 146 130 150 126 176C124 164 120 158 112 156C96 160 82 158 76 162Z'), p.lin(66, 0, 134, 0, who.lit, who.hair), 150);
  // soft cap, brim and feather
  p.fill(P('M58 148C52 120 78 102 108 104C140 106 154 126 144 148Q100 134 58 148Z'), p.lin(56, 100, 146, 150, mixHex(alt[0], '#ffffff', .28), alt[0], alt[1]), 130);
  p.gold(P('M56 150Q100 132 146 150L144 160Q100 143 58 160Z'), 200);
  p.fill(P('M130 146C126 118 142 92 176 90C172 100 176 104 168 110C170 116 160 120 160 126C156 130 148 134 138 148Z'), p.lin(126, 146, 176, 90, '#fff6e2', '#ffffff'), 170);
  p.line(P('M134 146C138 122 152 104 172 94M140 126L152 124M146 114L160 112M140 128L138 116M148 112L148 102'), 1.6, mixHex(w[0], '#ffffff', .35), 150);
  p.fill(suitPath(s, 130, 148, 9), mixHex(w[0], '#ffffff', .2), 220, 0, 255);
}

// ---------------------------------------------------------------- back: lantern under a rayed moon
function back(p, deck) {
  const all = P(`M${-PAD} ${-PAD}H${U + PAD}V${V + PAD}H${-PAD}Z`);
  p.fill(all, p.rad(100, 144, 190, mixHex(deck.back[0], '#ffffff', .16), deck.back[0], deck.back[1]), 90);
  const rr = (i, r) => { const q = new Path2D(); q.roundRect(i, i, U - 2 * i, V - 2 * i, r); return q; };
  p.wire(rr(7, 12), 3.4); p.wire(rr(15, 7), 1.5, 160);
  const q = new Path2D();
  // scallops inside the frame
  for (let i = 0; i < 9; i++) for (const y of [15, V - 15]) { const x = 25.5 + i * 18.6; q.moveTo(x - 9.3, y); q.arc(x, y, 9.3, Math.PI, 0, y < 100); }
  p.wire(q, 1.5, 150);
  p.clip(rr(15, 7), () => {
    const rays = new Path2D();
    for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, r0 = 62, r1 = i % 4 === 0 ? 190 : i % 2 ? 84 : 108; rays.moveTo(100 + Math.cos(a) * r0, 144 + Math.sin(a) * r0); rays.lineTo(100 + Math.cos(a) * r1, 144 + Math.sin(a) * r1); }
    p.wire(rays, 1.7, 165);
  });
  for (const [x, y] of [[100, 44], [100, 244], [42, 72], [158, 72], [42, 216], [158, 216]]) p.gold(P(`M${x} ${y - 10}Q${x + 1.6} ${y - 1.6} ${x + 10} ${y}Q${x + 1.6} ${y + 1.6} ${x} ${y + 10}Q${x - 1.6} ${y + 1.6} ${x - 10} ${y}Q${x - 1.6} ${y - 1.6} ${x} ${y - 10}Z`), 200);
  p.fill(p.dot(100, 144, 58), p.rad(100, 144, 58, mixHex(deck.back[0], '#ffffff', .3), deck.back[0], deck.back[1]), 100);
  p.wire(p.dot(100, 144, 58), 3.4); p.wire(p.dot(100, 144, 51), 1.4, 160);
  // lantern
  p.fill(P('M76 124C70 146 78 164 84 172H116C122 164 130 146 124 124Q100 114 76 124Z'), p.rad(100, 158, 44, '#fff3c4', '#ffb84a', '#d8601c'), 190, 60, 90);
  p.wire(P('M76 124Q100 114 124 124M84 172H116M92 119C88 140 90 158 94 172M108 119C112 140 110 158 106 172'), 2);
  p.gold(P('M88 176H112L109 182H91Z')); p.wire(P('M100 116V104M100 182V192'), 2); p.gold(p.dot(100, 101, 3.4));
}

// ---------------------------------------------------------------- the sheet
function build(cellW, deckId, font, only) {
  const deck = DECKS[deckId] || DECKS.pearl, k = cellW / (U + 2 * PAD);
  const cw = Math.round(cellW), ch = Math.round((V + 2 * PAD) * k);
  const nc = only != null ? (only % COLS) + 1 : COLS, nr = only != null ? ((only / COLS) | 0) + 1 : ROWS;
  const col = canvas(cw * nc, ch * nr), mat = canvas(cw * nc, ch * nr);
  const c = col.getContext('2d', { alpha: false }), m = mat.getContext('2d', { alpha: false });
  const p = Pen(c, m, deck);
  const big = 150 * k, gems = [0, 1, 2, 3].map(s => gem(s, big, (s > 1 ? deck.gem2 : deck.gem)[s & 1 ? 0 : 1]));
  const names = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const all = P(`M${-PAD} ${-PAD}H${U + PAD}V${V + PAD}H${-PAD}Z`);
  for (let id = 0; id <= 52; id++) {
    if (only != null && id !== only) continue;
    const ox = (id % COLS) * cw, oy = ((id / COLS) | 0) * ch;
    for (const x of [c, m]) { x.save(); x.setTransform(1, 0, 0, 1, ox, oy); x.beginPath(); x.rect(0, 0, cw, ch); x.clip(); x.setTransform(k, 0, 0, k, ox + PAD * k, oy + PAD * k); }
    if (id === BACK) back(p, deck);
    else {
      const s = (id / 13) | 0, r = id % 13, ink = (s > 1 && deck.gem2 ? mixHex(deck.ink[s & 1 ? 0 : 1], deck.gem2[s & 1 ? 0 : 1][1], .5) : deck.ink[s & 1 ? 0 : 1]);
      p.fill(all, p.lin(0, 0, U * .5, V, deck.paper[0], deck.paper[1]), 110);
      // index
      for (const [x, st] of [[c, ink], [m, 'rgb(150,0,45)']]) {
        x.fillStyle = st; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.font = `${r === 9 ? 88 : 94}px ${font}`;
        if (r === 9) { x.save(); x.translate(8, 75); x.scale(.86, 1); x.letterSpacing = '-5px'; x.fillText('10', 0, 0); x.restore(); x.letterSpacing = '0px'; }
        else x.fillText(names[r], r === 0 || r === 10 ? 11 : 13, 75);
      }
      p.fill(suitPath(s, 158, 46, 29), p.lin(0, 18, 0, 76, mixHex(ink, '#ffffff', .16), ink), 160, 0, 70);
      if (r >= 10) court(p, r, s, deck);
      else if (r === 0) {
        const rays = new Path2D();
        for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, r1 = i % 2 ? 88 : 96; rays.moveTo(100 + Math.cos(a) * 80, 184 + Math.sin(a) * 80); rays.lineTo(100 + Math.cos(a) * r1, 184 + Math.sin(a) * r1); }
        p.wire(rays, 2.2, 170); p.wire(p.dot(100, 184, 76), 2.6);
        p.img(gems[s], 100 - 56, 184 - 56, 112);
      } else p.img(gems[s], 100 - 66, 186 - 66, 132);
    }
    for (const x of [c, m]) x.restore();
  }
  if (only == null) for (let id = 53; id < 59; id++) {
    const ox = (id % COLS) * cw, oy = ((id / COLS) | 0) * ch;
    c.save(); c.setTransform(k, 0, 0, k, ox + PAD * k, oy + PAD * k); c.fillStyle = c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round';
    if (id < 57) c.fill(suitPath(id - 53, 100, 144, 50));
    else if (id === 57) { c.lineWidth = 13; c.beginPath(); c.arc(100, 144, 44, -.9, 4.5); c.stroke(); c.fill(P('M88 78L124 100L88 124Z')); }
    else { c.lineWidth = 13; c.stroke(P('M68 112L132 176M132 112L68 176')); }
    c.restore();
  }
  return { col, mat, cw, ch, pad: PAD * k, deck };
}

function sample(deckId, w, font) {
  const id = 11, a = build(w, deckId, font, id), o = canvas(a.cw - 2 * a.pad | 0, a.ch - 2 * a.pad | 0);
  o.getContext('2d').drawImage(a.col, (id % COLS) * a.cw + a.pad, ((id / COLS) | 0) * a.ch + a.pad, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

root.Art = { build, sample, DECKS, SUITS, suitPath, U, V, PAD, COLS, ROWS, BACK };
})(typeof globalThis !== 'undefined' ? globalThis : this);
