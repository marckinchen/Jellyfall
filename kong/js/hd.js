/* The 2027 picture. Reads the running game's own screen memory and sprite list every frame and draws the same scene
   from rendered 3D art. Three stacked canvases: scenery (redrawn only when it changes), moving things, text.
   createHD({ back, main, hud }, machine, roms) -> { ready, layout(w, h, game rect), draw({ classic }), shake } */
(function (root) {
'use strict';
const A = root.KONG_ART, PX = A.px, GW = 224, GH = 256, EDGE = 6;
const TEXT = { 0x10: ' ', 0x2B: '.', 0x2C: '-', 0x2D: '_', 0x2E: ':', 0x2F: '—', 0x30: '(', 0x31: ')', 0x34: '=', 0x35: '-', 0x36: '!!', 0x37: '!!', 0x38: '!', 0x39: '!', 0x3A: "'", 0x49: '©', 0x8A: 'M', 0x8B: 'm', 0xFB: '?' };
for (let i = 0; i < 10; i++) TEXT[i] = TEXT[0x80 + i] = String(i);
for (let i = 0; i < 26; i++) TEXT[0x11 + i] = String.fromCharCode(65 + i);
const POPUP = { 0x7B: '100', 0x7C: '200', 0x7D: '300', 0x7E: '500', 0x7F: '800' };
const PAINT = [['red', 'teal'], ['orange', 'white'], ['red', 'teal'], ['blue', 'yellow']]; // by the game's palette bank
const FONT = 'ui-rounded,"SF Pro Rounded",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('The artwork did not load. Check your connection and reload.')); i.src = src; });
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const mod = (a, n) => ((a % n) + n) % n, sgn = v => v > 127 ? v - 256 : v, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

root.createHD = function (cv, m, roms) {
  const back = cv.back.getContext('2d', { alpha: false }), main = cv.main.getContext('2d'), hud = cv.hud.getContext('2d');
  const PAL = kongPalette(roms.proms), pages = [], env = []; let ok = false;
  const tpx = (c, x, y) => { const a = c * 8 + 7 - x, b = 7 - y; return (roms.tiles[a + 0x800] >> b & 1) * 2 + (roms.tiles[a] >> b & 1); };
  const spx = (c, x, y) => { const a = (c & 127) * 16 + 15 - x + (y > 7 ? 0x800 : 0), b = 7 - (y & 7); return (roms.sprites[a + 0x1000] >> b & 1) * 2 + (roms.sprites[a] >> b & 1); };
  const tileColour = (c, r) => (roms.proms[0x200 + r + 32 * ((29 - c) * 32 + r >> 7)] & 15) + m.regs.pal * 16;

  const ready = Promise.all([Promise.all(A.pages.map(load)), Promise.all(A.env.map(load))]).then(([p, e]) => { p.forEach(i => { const c = canvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); pages.push(c); }); env.push(...e); ok = true; key = ''; text = ''; });

  // ---------- where the game sits on the phone ----------
  let W = 0, H = 0, S = 1, gx = 0, gy = 0, port = false, mw = 0;
  function layout(w, h, g) { // everything in device pixels; g = { x, y, s }
    W = Math.round(w); H = Math.round(h); S = g.s; gx = g.x; gy = g.y; port = h > w; cv.back.width = W; cv.back.height = H;
    mw = Math.ceil((GW + EDGE * 2) * S); for (const c of [cv.main, cv.hud]) { c.width = mw; c.height = Math.ceil(GH * S); }
    for (const c of [back, main, hud]) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; } key = ''; text = '';
  }
  const unit = (c, ox, oy) => c.setTransform(S, 0, 0, S, ox, oy);
  function put(c, n, x, y, k = 1, a = 1) { const f = A.f[n]; if (!f) return; const q = k / PX; if (a < 1) c.globalAlpha = a; c.drawImage(pages[f[0]], f[1], f[2], f[3], f[4], x - f[5] * q, y - f[6] * q, f[3] * q, f[4] * q); if (a < 1) c.globalAlpha = 1; }
  // part of a long strip, measured in arcade pixels from the strip's own anchor
  function strip(c, n, sx, sy, w, h, dx, dy) { const f = A.f[n]; c.drawImage(pages[f[0]], f[1] + clamp(f[5] + sx * PX, 0, f[3] - 1), f[2] + clamp(f[6] + sy * PX, 0, f[4] - 1), Math.min(w * PX, f[3] - f[5] - sx * PX), Math.min(h * PX, f[4] - f[6] - sy * PX), dx, dy, w, h); }

  // ---------- reading the scenery out of tile memory ----------
  let key = '', scene = null;
  const solid = t => t >= 0xF0 && t <= 0xF7 ? t & 7 : t >= 0xD0 && t <= 0xD7 ? t & 7 : t === 0xB0 ? 0 : -1;
  const isLadder = t => t >= 0xC0 && t <= 0xC7 || t >= 0xD1 && t <= 0xD7;
  function read() {
    const v = m.vram, T = (c, r) => v[(29 - c) * 32 + r], o = { runs: [], ladders: [], poles: [], braces: [], belts: [], rivets: [], marquee: [], other: [], big: [], surf: [], title: false };
    for (let i = 0x40; i < 0x3C0; i++) if (v[i] === 0x9E) o.title = true;
    const used = new Set(), at = (c, r) => c * 32 + r;
    for (let c = 0; c < 28; c++) { o.surf.push([]); for (let r = 0; r < 32; r++) {
      const t = T(c, r); if (t === 0x10) continue;
      if (t === 0xB0 && o.title) { o.marquee.push([c, r]); continue; }
      const k = solid(t);
      if (k >= 0 && !used.has(at(c, r))) { // follow this girder to the right, one step up or down at a time
        const tops = []; let x = c, y = r * 8 + k; const blue = t === 0xB0;
        for (;;) { tops.push(y); used.add(at(x, y >> 3)); if (++x > 27) break; let n = -1; for (const d of [0, 1, -1]) { const yy = y + d, tt = T(x, yy >> 3); if ((tt === 0xB0) === blue && solid(tt) === (yy & 7) && !used.has(at(x, yy >> 3))) { n = yy; break; } } if (n < 0) break; y = n; }
        const e = [0]; for (let i = 1; i < tops.length; i++) e.push((tops[i - 1] + tops[i]) / 2); const n = tops.length; e.push(0);
        e[0] = n > 2 ? 2 * e[1] - e[2] : tops[0]; e[n] = n > 2 ? 2 * e[n - 1] - e[n - 2] : tops[n - 1]; if (Math.abs(e[0] - tops[0]) > .6) e[0] = tops[0]; if (Math.abs(e[n] - tops[n - 1]) > .6) e[n] = tops[n - 1];
        o.runs.push({ c, e, blue });
      }
      if (t === 0xFC && T(c, r - 1) !== 0xFC) { let n = r; while (n < 32 && T(c, n) === 0xFC) n++; o.poles.push([(c + 1) * 8, r * 8, n * 8]); }
      if (t === 0xFE && T(c - 1, r) !== 0xFE && T(c, r - 1) !== 0xFE) { let w = 0, h = 0; while (T(c + w, r) === 0xFE && c + w < 28) w++; while (T(c, r + h) === 0xFE && r + h < 32) h++; o.braces.push([c * 8, r * 8, w * 8, h * 8]); }
      if (t === 0xB1 && (c === 0 || T(c - 1, r) !== 0xB1)) { let w = 0; while (c + w < 28 && T(c + w, r) === 0xB1) w++; o.belts.push({ c, r, w, off: 0 }); }
      if (t === 0xB7) o.rivets.push([c, r]);
      if (t === 0x64) o.big.push([c, r]);
      if (!(k >= 0 || isLadder(t) || t in TEXT || t >= 0xE0 && t <= 0xE7 || t >= 0x50 && t <= 0x67 || t >= 0x6C && t <= 0x6F || t >= 0x7C && t <= 0x7F || t >= 0x8C && t <= 0x8F || t >= 0xB0 && t <= 0xB8 || t >= 0xDD && t <= 0xDF || t >= 0xED && t <= 0xEF || t >= 0xFC || t === 0x9E || t === 0x9F || t === 0x4A || t >= 0x44 && t <= 0x48)) { let any = false; for (let i = 0; i < 64 && !any; i++) any = tpx(t, i & 7, i >> 3) > 0; if (any) o.other.push([c, r, t]); }
    }
    for (let r = 0; r < 32; r++) { const t = T(c, r); if (!isLadder(t)) continue; let y0 = r * 8 + (t < 0xD0 ? t & 7 : 0), y1 = t < 0xD0 ? r * 8 + 8 : r * 8 + (t & 7); while (r < 31 && y1 === r * 8 + 8 && isLadder(T(c, r + 1)) && !(T(c, r + 1) > 0xC0 && T(c, r + 1) < 0xD0)) { r++; const q = T(c, r); y1 = q < 0xD0 ? r * 8 + 8 : r * 8 + (q & 7); } o.ladders.push([c * 8 + 4, y0, y1]); } }
    for (const b of o.belts) for (let i = 0; i < b.w; i++) o.surf[b.c + i].push(b.r * 8, b.r * 8);
    for (const g of o.runs) for (let i = 0; i + 1 < g.e.length; i++) o.surf[g.c + i].push(g.e[i], g.e[i + 1]);
    return o;
  }
  const floorAt = (x, y) => { const c = clamp(x >> 3, 0, 27), q = scene.surf[c], f = (x - c * 8) / 8; let b = 999; for (let i = 0; i < q.length; i += 2) { const t = q[i] + (q[i + 1] - q[i]) * f; if (t > y - 5 && t < b) b = t; } return b; };

  function scenery() {
    const pal = m.regs.pal & 3, [gc, lc] = PAINT[pal], level = clamp(m.ram[0x227], 1, 4), play = scene.runs.length + scene.belts.length > 1, e = env[(scene.title ? 4 : level) - 1];
    back.setTransform(1, 0, 0, 1, 0, 0); back.globalAlpha = 1; back.fillStyle = '#0d0a10'; back.fillRect(0, 0, W, H);
    const k = port ? Math.max(W / (e.width * .47), GH * S * 1.16 / e.height) : Math.max(W / e.width, H / e.height), ew = e.width * k, eh = e.height * k, ex = (W - ew) / 2, ey = port ? gy - GH * S * .05 : (H - eh) / 2;
    back.drawImage(e, ex, ey, ew, eh);
    if (port) { // the picture melts into the dark above and below the game
      let g = back.createLinearGradient(0, ey, 0, gy + GH * S * .22); g.addColorStop(0, '#0d0a10'); g.addColorStop(1, 'rgba(13,10,16,0)'); back.fillStyle = g; back.fillRect(0, 0, W, gy + GH * S * .22);
      const y = gy + GH * S; g = back.createLinearGradient(0, y - GH * S * .16, 0, y); g.addColorStop(0, 'rgba(18,13,18,0)'); g.addColorStop(1, '#120d12'); back.fillStyle = g; back.fillRect(0, y - GH * S * .16, W, H);
    }
    const dim = play ? .30 : .58, x0 = gx, x1 = gx + GW * S, f = play ? 46 : 110, g = back.createLinearGradient(x0 - f * S, 0, x1 + f * S, 0); g.addColorStop(0, 'rgba(10,8,16,0)'); g.addColorStop(f / (GW + 2 * f), `rgba(10,8,16,${dim})`); g.addColorStop(1 - f / (GW + 2 * f), `rgba(10,8,16,${dim})`); g.addColorStop(1, 'rgba(10,8,16,0)'); back.fillStyle = g; back.fillRect(0, 0, W, H);
    unit(back, gx, gy); back.save(); back.beginPath(); back.rect(port ? 0 : -EDGE, 0, port ? GW : GW + EDGE * 2, GH); back.clip();
    for (const [x, y, w, h] of scene.braces) for (let i = 0; i < w; i += 32) for (let j = 0; j < h; j += 24) strip(back, 'brace', i ? 0 : -1, j ? 0 : -1, Math.min(32, w - i) + 2, Math.min(24, h - j) + 2, x + i - (i ? 0 : 1), y + j - (j ? 0 : 1));
    for (const [x, a, b] of scene.poles) for (let y = a; y < b; y += 120) strip(back, pal === 3 ? 'pole' : 'cable', -3, 0, 6, Math.min(120.4, b - y), x - 3, y);
    for (const [x, a, b] of scene.ladders) for (let y = a; y < b; y += 120) strip(back, 'ld_' + lc, -6, 2, 12, Math.min(120, b - y), x - 6, y);
    back.shadowColor = 'rgba(0,0,0,.5)'; back.shadowBlur = 2.2 * S; back.shadowOffsetY = 1.6 * S;
    for (const r of scene.runs) { const n = r.blue ? 'g_blue' : 'g_' + gc; for (let i = 0, last = r.e.length - 1; i < last;) { const d = r.e[i + 1] - r.e[i]; let j = i + 1; while (j < last && Math.abs(r.e[j + 1] - r.e[j] - d) < .01) j++; const x = (r.c + i) * 8, w = (j - i) * 8, a = i ? .25 : 0, b = j < last ? .25 : 0; back.save(); back.transform(1, d / 8, 0, 1, x, r.e[i]); strip(back, n, x - a, -2, w + a + b, 11.9, -a, -2); back.restore(); i = j; } }
    for (const b of scene.belts) strip(back, 'beltf', b.c * 8, -.3, b.w * 8, 9.8, b.c * 8, b.r * 8 - .3);
    back.shadowColor = 'transparent'; back.shadowBlur = back.shadowOffsetY = 0;
    for (const [c, r] of scene.rivets) put(back, 'rivet', c * 8 + 4, r * 8);
    for (const [c, r] of scene.marquee) put(back, 'mq', c * 8 + 4, r * 8 + 4);
    if (scene.title) { back.globalCompositeOperation = 'lighter'; for (const [c, r] of scene.marquee) { back.globalAlpha = .16; back.drawImage(glow.warm, c * 8 - 6, r * 8 - 6, 20, 20); } back.globalAlpha = 1; back.globalCompositeOperation = 'source-over'; }
    for (const [c, r] of scene.big) { const x = c * 8 + 24, y = r * 8 + 8; back.globalAlpha = .5; back.drawImage(blob, x - 24, y - 4, 48, 7); back.globalAlpha = 1; put(back, 'a_fr0', x, y, .93); }
    for (const [c, r, t] of scene.other) pixelTile(back, c, r, t);
    back.restore();
    if (!port && play) { // steel columns either side hold the whole thing up
      for (const sd of [-1, 1]) { back.save(); back.translate(sd < 0 ? -EDGE + 1 : GW + EDGE + 7, 0); back.rotate(Math.PI / 2); for (let y = 0; y < GH; y += 224) strip(back, 'g_' + gc, 0, -2, Math.min(224, GH - y), 11.9, y, -2); back.restore(); }
    }
  }
  const pixCache = new Map();
  function pixels(id, n, get, col) { let c = pixCache.get(id + '/' + col); if (c) return c; c = canvas(n * 4, n * 4); const x = c.getContext('2d'); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = get(i, j); if (!p) continue; x.fillStyle = `rgb(${PAL[col * 4 + p]})`; x.fillRect(i * 4, j * 4, 4, 4); } pixCache.set(id + '/' + col, c); return c; }
  const pixelTile = (g, c, r, t) => g.drawImage(pixels('t' + t, 8, (x, y) => tpx(t, x, y), tileColour(c, r)), c * 8, r * 8, 8, 8);

  // ---------- soft light and shade ----------
  const radial = (r, stops) => { const c = canvas(r * 2, r * 2), x = c.getContext('2d'), g = x.createRadialGradient(r, r, 0, r, r, r); for (const [a, b] of stops) g.addColorStop(a, b); x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2); return c; };
  const glow = { warm: radial(64, [[0, 'rgba(255,170,70,.85)'], [.25, 'rgba(255,120,30,.42)'], [.6, 'rgba(220,70,10,.12)'], [1, 'rgba(200,50,0,0)']]), cool: radial(64, [[0, 'rgba(90,170,255,.85)'], [.25, 'rgba(40,110,255,.42)'], [.6, 'rgba(10,60,220,.12)'], [1, 'rgba(0,40,200,0)']]) };
  const blob = radial(48, [[0, 'rgba(0,0,0,.85)'], [.45, 'rgba(0,0,0,.5)'], [1, 'rgba(0,0,0,0)']]), dust = radial(48, [[0, 'rgba(214,186,150,.55)'], [.5, 'rgba(190,160,125,.28)'], [1, 'rgba(170,140,110,0)']]);
  const shade = (x, feet, w, k = .62) => { const f = floorAt(x, feet); if (f > 300) return; const d = f - feet; if (d > 46) return; const q = clamp(1 - d / 46, 0, 1); main.globalAlpha = k * q; main.drawImage(blob, x - w * (.5 + d * .008), f - 1.5, w * (1 + d * .016), 3.4); main.globalAlpha = 1; };
  const light = (g, x, y, r, a) => { main.globalCompositeOperation = 'lighter'; main.globalAlpha = a; main.drawImage(g, x - r, y - r, r * 2, r * 2); main.globalAlpha = 1; main.globalCompositeOperation = 'source-over'; };

  // ---------- moving things ----------
  const slots = []; let tick = 0, embers = [], hits = [], boom = 0, wasBoom = 0, swing = { up: true, t: 9 }, death = 0, hx = 0, hy = 0; const wheel = new Map();
  function track(i) { // what each sprite slot has been doing lately
    const s = m.spr, x = s[i] - 16, y = s[i + 3], raw = s[i + 1], code = raw & 127; let o = slots[i >> 2] || (slots[i >> 2] = { on: false });
    if (!s[i]) { o.on = false; return null; }
    if (!o.on || Math.abs(x - o.x) > 14 || Math.abs(y - o.y) > 14) Object.assign(o, { on: true, x, y, sx: x, sy: y, code: -1, t: 0, still: 99, steps: 99, roll: 0, climb: 0, born: tick });
    const dx = x - o.x, dy = y - o.y; if (code !== o.code) { o.prev = o.code; o.code = code; o.t = 0; o.steps = 0; } else { o.t++; o.steps++; }
    o.still = dx ? 0 : o.still + 1; o.roll += dx; o.climb += dy; o.x = x; o.y = y; o.fx = raw & 128; o.fy = s[i + 2] & 128; o.col = (s[i + 2] & 15) + m.regs.pal * 16;
    o.sx = Math.abs(x - o.sx) > 4 ? x : o.sx + (x - o.sx) * .55; o.sy = Math.abs(y - o.sy) > 2.5 ? y : o.sy + (y - o.sy) * .4; return o;
  }
  const isHero = c => c <= 6 || c >= 8 && c <= 0x0F || c >= 0x78 && c <= 0x7A;
  function hero(o) {
    const c = o.code, sd = o.fx ? '_R' : '_L', feet = o.sy + 8; let n; hx = o.sx; hy = o.sy;
    if (c >= 0x78) { if (!death) { death = 1; o.face = o.face || sd; } else death++; const t = death; n = t < 7 ? 'h_hurt0' : t < 14 ? 'h_hurt1' : t < 22 ? 'h_hurt2' : 'h_dead'; n += o.face; const lie = n[3] === 'e'; shade(o.sx, feet, lie ? 26 : 13); put(main, n, o.sx, feet); return; }
    death = 0; o.face = sd; const going = o.still < 5 && (o.steps < 11 || c === 1 || c === 2), run = k => mod(Math.floor((o.fx ? 1 : -1) * o.sx * k / 25), k);
    if (c <= 2) n = going ? 'h_run' + run(12) + sd : 'h_st' + sd;
    else if (c <= 6) { // on a ladder: rung by rung, then over the edge in three moves, judged by how far he is from the top
      let left = 99; const r = m.ram; for (let i = 0; i < 21; i++) { const t = r[0x315 + i] - 8, d = o.y - t; if (r[0x300 + i] && Math.abs(r[0x300 + i] - 16 - o.x) < 4 && d >= 0 && o.y <= r[0x32A + i] - 6) left = Math.min(left, d); }
      n = left <= 12 ? 'h_mt' + (left > 8 ? 0 : left > 4 ? 1 : 2) : c === 6 ? 'h_mt2' : 'h_cl' + mod(Math.floor(-o.sy * 8 / 15), 8); put(main, n, o.sx, feet); return;
    }
    else if (c >= 8 && c <= 0x0D) { const up = !(c & 1); if (up !== swing.up) { swing.up = up; swing.t = 0; } else swing.t++; n = (swing.t < 2 ? 'h_hm' : up ? 'h_hu' : 'h_hd') + (going ? run(6) : 's') + sd; }
    else n = (c === 0x0E ? 'h_jp' : 'h_ld') + sd;
    shade(o.sx, feet, 13); put(main, n, o.sx, feet);
  }
  // The gorilla is built from up to ten sprites. Which ones are there says what he is doing.
  const ape = { pose: '', t: 0, roar: 0 };
  function gorilla() {
    const parts = []; for (let i = 0x08; i < 0x30; i += 4) { const o = slots[i >> 2]; if (o && o.on && o.code >= 0x20 && o.code <= 0x37) parts.push(o); } if (!parts.length) { ape.pose = ''; return; }
    const has = c => parts.find(p => p.code === c), f = parts[0]; let pose, x, feet = -99, n; for (const p of parts) feet = Math.max(feet, p.sy + 8);
    const climb = has(0x34) || has(0x35), grab = has(0x2C), beat = has(0x26);
    if (f.fy) { pose = 'fall'; x = f.sx + 12; } else if (climb) { pose = has(0x31) || (slots[9] && slots.some(s => s && s.on && s.code === 0x14)) ? 'carry' : 'climb'; let a = 999, b = -99; for (const p of parts) if (p.code !== 0x31) { a = Math.min(a, p.sx); b = Math.max(b, p.sx); } x = (a + b) / 2; }
    else if (grab) { pose = grab.fx ? 'grabR' : 'grabL'; x = f.sx + (grab.fx ? 16 : -16); } else if (beat) { pose = beat.fx ? 'beatR' : 'beatL'; x = f.sx - (beat.fx ? 14 : 12); } else if (has(0x2A)) { pose = 'hold'; x = f.sx - 12; } else { pose = 'front'; x = f.sx - 12; }
    if (pose !== ape.pose) { ape.from = ape.pose; ape.pose = pose; ape.t = 0; } else ape.t++;
    ape.roar = clamp(ape.roar + (has(0x24) ? 1 : -1), 0, 8); const t = ape.t, br = mod(Math.floor(tick / 9), 6);
    if (pose === 'fall') n = 'a_fa' + mod(Math.floor(tick / 4), 6); else if (pose === 'carry' || pose === 'climb') n = (pose === 'carry' ? 'a_cc' : 'a_cl') + mod(Math.round(-feet * 6 / 32), 6);
    else if (pose === 'grabL' || pose === 'grabR') n = 'a_sd' + pose[4] + Math.min(2, t >> 1); else if (pose === 'beatL' || pose === 'beatR') n = 'a_bt' + pose[4] + Math.min(3, t >> 1); else if (pose === 'hold') n = 'a_hd' + (t < 4 ? 0 : 1);
    else n = t < 2 && ape.from && ape.from.startsWith('grab') ? 'a_sd' + ape.from[4] + '0' : t < 2 && ape.from && ape.from.startsWith('beat') ? 'a_bt' + ape.from[4] + '0' : ape.roar > 2 ? 'a_ro' + (ape.roar > 5 ? 1 : 0) : 'a_fr' + br;
    if (pose !== 'carry' && pose !== 'climb') shade(x, pose === 'fall' ? feet + 4 : feet, 46, .7);
    put(main, n, x, feet);
  }
  function lady(o) { const call = scene.help, n = (call ? 'l_ca' : 'l_wo') + mod(Math.floor(tick / (call ? 5 : 11)), 6) + (o.fx ? '_L' : '_R'); shade(o.sx, o.sy + 8, 14); put(main, n, o.sx, o.sy + 8); }
  function popup(s, x, y, t) { const k = t < 7 ? 1.35 - .05 * t : 1; main.save(); main.translate(x, y - Math.min(6, t * .12)); main.scale(k, k); main.font = `800 8px ${FONT}`; main.textAlign = 'center'; main.textBaseline = 'middle'; main.lineJoin = 'round'; main.lineWidth = 1.7; main.strokeStyle = 'rgba(40,14,4,.85)'; main.strokeText(s, 0, 0); main.fillStyle = '#ffd27a'; main.fillText(s, 0, 0); main.restore(); }

  function things() {
    tick++; const list = []; for (let i = 0; i < 0x180; i += 4) { const o = track(i); if (o) { o.i = i; list.push(o); } }
    const lad = 'ld_' + PAINT[m.regs.pal & 3][1], by = f => list.filter(f), is = (...c) => o => c.includes(o.code);
    // belts run under everything
    for (const b of scene.belts) { const r = m.ram, d = sgn(b.r < 14 ? r[0x3A3] : b.r > 20 ? r[0x3A6] : b.c < 10 ? r[0x3A4] : r[0x3A5]); b.off = mod(b.off + d, 8); b.dir = d || b.dir || 1; const x = b.c * 8, w = b.w * 8; main.save(); main.beginPath(); main.rect(x, b.r * 8 - 2, w, 6); main.clip(); strip(main, 'belt', 0, -.9, 232, 2.6, x - 8 + b.off, b.r * 8 - .9); main.restore(); }
    for (const o of by(is(0x46))) strip(main, lad, -6, 2, 12, 16, o.sx - 5, o.sy - 8);
    for (const o of by(is(0x44))) put(main, 'lift', o.sx, o.sy - 3);
    for (const o of by(is(0x45))) put(main, 'motor', o.sx, o.sy + 8, .95);
    for (const o of by(is(0x50, 0x51, 0x52))) { const b = scene.belts.find(b => Math.abs(b.r * 8 + 4 - o.y) < 8 && (b.r !== 16 || (b.c < 10) === (o.x < 112))), a = mod((wheel.get(o.i) || 0) + (b ? (sgn(m.ram[b.r < 14 ? 0x3A3 : b.r > 20 ? 0x3A6 : b.c < 10 ? 0x3A4 : 0x3A5]) || 0) : 0) * 1.3, 8); wheel.set(o.i, a); put(main, 'wheel' + Math.floor(a), o.sx, o.sy); }
    const st = by(is(0x18)); if (st.length) { let x = 0, y = 0; for (const o of st) { x += o.x; y = Math.max(y, o.y); } put(main, 'stack', x / st.length, y + 8); }
    for (const o of by(is(0x49))) { shade(o.sx, o.sy + 8, 20); put(main, 'drum', o.sx, o.sy + 8); }
    for (const o of by(is(0x4B))) { shade(o.sx, o.sy + 4, 16, .5); put(main, 'pie', o.sx, o.sy + 4); }
    for (const [c, n] of [[0x73, 'hat'], [0x74, 'bag'], [0x75, 'parasol']]) for (const o of by(is(c))) { shade(o.sx, o.sy + 8, 13, .5); put(main, n, o.sx, o.sy + 8); }
    scene.help = text.includes('~'); gorilla();
    for (const o of by(is(0x11, 0x12, 0x13))) lady(o);
    for (const o of by(is(0x14))) put(main, 'l_cr' + mod(Math.floor(tick / 7), 4), o.sx, o.sy + 10);
    const head = list.find(is(0x10)); if (head && !list.some(is(0x11, 0x12, 0x13))) lady({ ...head, sy: head.sy + 16 });
    for (const o of by(is(0x15, 0x19))) { shade(o.sx, o.sy + 6, 13); put(main, (o.code === 0x19 ? 'b_rb' : 'b_r') + mod(Math.round((o.roll || 0) * 16 / 37.7 + (o.still > 4 ? o.climb * .42 : 0)), 16), o.sx, o.sy + .5); }
    for (const o of by(is(0x16, 0x17, 0x1A, 0x1B))) put(main, (o.code >= 0x1A ? 'b_lb' : 'b_l') + mod(Math.round(o.climb * 8 / 18), 8), o.sx, o.sy);
    for (const o of by(is(0x3B, 0x3C))) { const g = o.code === 0x3B ? 0 : 3; o.sq = o.sq === undefined ? g : o.sq + clamp(g - o.sq, -1, 1); shade(o.sx, o.sy + 8, 13); put(main, 'spring' + Math.round(o.sq), o.sx, o.sy + 8); }
    for (const o of by(o => is(0x40, 0x41, 0x42, 0x43)(o))) { light(glow.warm, o.sx, o.sy, 30 + 3 * Math.sin(tick * .31) + 2 * Math.sin(tick * .73), .55); put(main, 'fl' + mod(Math.floor(tick / 2.5), 20), o.sx, o.sy + 10, 1.02); if (tick % 7 === 0) embers.push([o.sx + Math.random() * 8 - 4, o.sy, Math.random() * .3 - .15, -.5 - Math.random() * .5, 0, 50 + Math.random() * 40]); }
    for (const o of by(is(0x3D, 0x3E, 0x4D, 0x4E))) { const p = PAL[o.col * 4 + 1], q = PAL[o.col * 4 + 2], blue = p[2] + q[2] > p[0] + q[0]; light(blue ? glow.cool : glow.warm, o.sx, o.sy, 17 + 1.5 * Math.sin(tick * .4 + o.i), .5); put(main, (blue ? 'fbb' : 'fb') + mod(Math.floor(tick / 2.5 + o.i), 16), o.sx, o.sy + 2, o.code >= 0x4D ? 1.15 : 1.08); }
    const men = by(o => isHero(o.code)), armed = men.some(o => o.code >= 8 && o.code <= 0x0D); if (!men.some(o => o.code >= 0x78)) death = 0;
    for (const o of by(is(0x1E, 0x1F))) if (!(armed && Math.abs(o.x - hx) < 24 && Math.abs(o.y - hy) < 24)) put(main, 'hammer', o.sx, o.sy + Math.sin(tick * .07 + o.i) * .5);
    for (const o of men) hero(o);
    for (const o of by(is(0x76))) put(main, 'heart', o.sx, o.sy, 1 + .06 * Math.max(0, Math.sin(tick * .16)));
    for (const o of by(is(0x77))) put(main, 'heart2', o.sx, o.sy);
    // a hit shows once from the moment the game reports it
    for (const o of by(o => o.code >= 0x60 && o.code <= 0x63)) if (!hits.some(h => Math.abs(h.x - o.x) + Math.abs(h.y - o.y) < 12)) hits.push({ x: o.x, y: o.y, t: 0 });
    hits = hits.filter(h => { const i = Math.floor(h.t++ / 2.6); if (i < 6) light(glow.warm, h.x, h.y, 24, .6 * (1 - i / 6)); put(main, 'hit' + i, h.x, h.y); return i < 13 || by(o => o.code >= 0x60 && o.code <= 0x63).length > 0; });
    embers = embers.filter(e => { e[0] += e[2] + Math.sin(tick * .05 + e[5]) * .12; e[1] += e[3]; e[4]++; light(glow.warm, e[0], e[1], 1.5, .95 * (1 - e[4] / e[5])); return e[4] < e[5]; }); if (embers.length > 30) embers.splice(0, embers.length - 30);
    for (const o of by(o => POPUP[o.code])) popup(POPUP[o.code], o.x, o.y, o.t);
    for (const o of by(is(0x72))) { main.strokeStyle = '#ffd27a'; main.lineWidth = 1; main.beginPath(); if (main.roundRect) main.roundRect(o.x - 7, o.y - 7, 14, 14, 3); else main.rect(o.x - 7, o.y - 7, 14, 14); main.fillStyle = 'rgba(255,200,110,.16)'; main.fill(); main.stroke(); }
    for (const o of list) { const c = o.code; if (isHero(c) || c >= 0x10 && c <= 0x37 || c >= 0x39 && c <= 0x46 || c === 0x49 || c === 0x4B || c === 0x4D || c === 0x4E || c >= 0x50 && c <= 0x52 || c >= 0x60 && c <= 0x63 || c >= 0x70 && c <= 0x7F) continue; main.save(); main.translate(o.x, o.y); main.scale(o.fx ? -1 : 1, o.fy ? -1 : 1); main.drawImage(pixels('s' + c, 16, (x, y) => spx(c, x, y), o.col), -8, -8, 16, 16); main.restore(); }
    // heavy landings: dust and a short thump of the camera
    const b = m.regs.bits[2]; if (b && !wasBoom) boom = 12; wasBoom = b; if (boom > 0) { const k = slots[2]; if (k && k.on && ape.pose === 'front') { const a = boom / 12, x = k.sx - 12, y = k.sy + 7; main.globalAlpha = a * .8; for (const d of [-1, 1]) main.drawImage(dust, x + d * (14 + (1 - a) * 12) - 11, y - 6 - (1 - a) * 3, 22, 9); main.globalAlpha = 1; } boom--; }
  }

  // ---------- words and numbers, set in a clean face on the same grid ----------
  let text = '';
  const INKS = [[[255, 0, 0], '#ff9473'], [[255, 33, 85], '#ff9473'], [[0, 255, 255], '#cfe9e6'], [[255, 255, 0], '#ffd27a'], [[255, 184, 0], '#ffd27a'], [[255, 184, 85], '#ffc88c'], [[255, 104, 0], '#ffae6b'], [[0, 255, 0], '#d5e6ae'], [[0, 0, 255], '#c3d3ff'], [[255, 255, 255], '#fff0d8']];
  const tone = c => { let b = '', d = 1e9; for (const [k, v] of INKS) { const e = (k[0] - c[0]) ** 2 + (k[1] - c[1]) ** 2 + (k[2] - c[2]) ** 2; if (e < d) { d = e; b = v; } } return b; };
  const ink = (t, col) => { let best = 3; const n = [0, 0, 0, 0]; for (let i = 0; i < 64; i++) n[tpx(t, i & 7, i >> 3)]++; for (const p of [1, 2, 3]) if (n[p] > n[best]) best = p; return PAL[col * 4 + best]; };
  function signature() { let s = ''; const v = m.vram; for (let i = 0x40; i < 0x3C0; i++) { const t = v[i]; if (t !== 0x10 && (t < 0xB0 || t >= 0xDD && t <= 0xDF || t >= 0xED && t <= 0xEF || t === 0xFB || t === 0xFF)) s += String.fromCharCode(i, t); } let help = false; for (let i = 0x40; i < 0x3C0 && !help; i++) help = v[i] === 0xDD || v[i] === 0xED; return s + m.regs.pal + m.ram[5] + m.ram[7] + (help ? '~' : ''); }
  function words() {
    hud.setTransform(1, 0, 0, 1, 0, 0); hud.clearRect(0, 0, cv.hud.width, cv.hud.height); unit(hud, EDGE * S, 0); const T = (c, r) => m.vram[(29 - c) * 32 + r]; hud.textBaseline = 'alphabetic'; hud.shadowColor = 'rgba(0,0,0,.75)'; hud.shadowBlur = 2.2 * S; hud.shadowOffsetY = .5 * S;
    const line = (s, x, y, w, size, col) => { hud.font = `800 ${size}px ${FONT}`; hud.textAlign = 'left'; hud.fillStyle = col; const a = [...s].map(ch => hud.measureText(ch === ' ' ? 'n' : ch).width), sum = a.reduce((p, q) => p + q, 0), gap = a.length > 1 ? Math.min((w - sum) / (a.length - 1), size * .11) : 0; x += (w - sum - gap * (a.length - 1)) / 2; for (let i = 0; i < a.length; i++) { if (s[i] !== ' ') hud.fillText(s[i], x, y); x += a[i] + gap; } };
    for (let r = 0; r < 32; r++) for (let c = 0; c < 28; c++) {
      const t = T(c, r);
      if (t === 0xFF) { put(hud, 'h_icon', c * 8 + 4, r * 8 + 4, .25); continue; }
      if (t === 0x6C) { const x = (c - 1) * 8 + 1, y = r * 8 - 1, g = hud.createLinearGradient(0, y, 0, y + 25); g.addColorStop(0, '#3a2a22'); g.addColorStop(1, '#1b1414'); hud.fillStyle = g; hud.beginPath(); if (hud.roundRect) hud.roundRect(x, y, 46, 24, 3.5); else hud.rect(x, y, 46, 24); hud.fill(); hud.shadowColor = 'transparent'; hud.strokeStyle = '#e39a45'; hud.lineWidth = .9; hud.stroke(); line('BONUS', x + 9.5, y + 7.6, 27, 5.4, '#ffc27a'); hud.shadowColor = 'rgba(0,0,0,.75)'; c += 3; continue; }
      if (t === 0xDD || t === 0xED) { line('HELP!', c * 8 - 2, r * 8 + 7.4, 27, 9, '#ffd9a0'); c += 2; continue; }
      if (t === 0x9E) { line('TM', c * 8 + 2, r * 8 + 6, 11, 6, '#ffd9a0'); c++; continue; }
      if (t === 0x49) { line('©', c * 8 + 3, r * 8 + 7.2, 9, 8.6, tone(ink(t, tileColour(c, r)))); c++; continue; }
      if (t >= 0x44 && t <= 0x48) { if (t === 0x44) { line('DEL', c * 8, r * 8 + 7, 15, 7, tone(ink(t, tileColour(c, r)))); line('END', c * 8 + 20, r * 8 + 7, 17, 7, tone(ink(t, tileColour(c, r)))); } continue; }
      if (t === 0x10 || !(t in TEXT)) continue;
      // one run: same colour, single blanks allowed inside
      const c0 = c; let s = '', e = c, col = tileColour(c, r), rgb = ink(t, col); for (let k = c; k < 28; k++) { const q = T(k, r); if (q === 0x10) { const n = k < 27 ? T(k + 1, r) : 0x10; if (n === 0x10 || !(n in TEXT) || n >= 0x8C) break; s += ' '; continue; } if (!(q in TEXT)) break; if (String(ink(q, tileColour(k, r))) !== String(rgb)) { s = s.trimEnd(); break; } s += TEXT[q]; e = k; }
      const box = T(c - 1, r) === 0x10 && r > 4 && r < 9 && T(c - 1, r + 1) === 0x8E || (T(c - 1, r) & 0xF0) === 0x70; s = s.trimEnd();
      c = e; // coin-slot instructions mean nothing on a phone
      if (r > 3 && (m.ram[5] === 2 || /CREDIT/.test(s) || m.ram[7] && (/COIN|CREDIT|PLAYER/.test(s) || s.length === 1 && /\d/.test(s)))) continue;
      const lv = /^L=(\d+)$/.exec(s); if (lv) { if (+lv[1]) line('LEVEL ' + +lv[1], c0 * 8 - 2, r * 8 + 7, 40, 6.6, '#ffc27a'); continue; }
      const spaced = / \S /.test(s) && s.split(' ').every(w => w.length < 2); // the letter picker keeps its grid
      if (spaced) { for (let i = 0; i < s.length; i++) if (s[i] !== ' ') line(s[i], (c0 + i) * 8, r * 8 + 7.3, 8, 9.2, tone(rgb)); } else if (r === 0) line(s, c0 * 8 + 2, 6.4, (e - c0 + 1) * 8 - 4, 5.8, '#ffc27a'); // small gold captions over the scores
      else line(s, c0 * 8 + .6, r * 8 + 7.3, (e - c0 + 1) * 8 - 1.2, r === 1 ? 8.6 : 9.2, box || r === 1 ? '#fff0d8' : tone(rgb));
    }
    hud.shadowColor = 'transparent';
  }

  // ---------- the 1981 picture, pixel for pixel ----------
  const old = canvas(GW, GH), oc = old.getContext('2d'), oi = oc.createImageData(GW, GH); let wasClassic = false;
  function classic() {
    const d = new Uint32Array(oi.data.buffer), P = PAL.map(c => 0xFF000000 | c[2] << 16 | c[1] << 8 | c[0]);
    for (let c = 0; c < 28; c++) for (let r = 0; r < 32; r++) { const t = m.vram[(29 - c) * 32 + r], col = tileColour(c, r) * 4; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) d[(r * 8 + y) * GW + c * 8 + x] = P[col + tpx(t, x, y)]; }
    for (let i = 0; i < 0x180; i += 4) { const s = m.spr; if (!s[i]) continue; const X = s[i] - 24, Y = s[i + 3] - 8, fx = s[i + 1] & 128, fy = s[i + 2] & 128, col = ((s[i + 2] & 15) + m.regs.pal * 16) * 4; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const p = spx(s[i + 1], fx ? 15 - x : x, fy ? 15 - y : y), a = X + x, b = Y + y; if (p && a >= 0 && a < GW && b >= 0 && b < GH) d[b * GW + a] = P[col + p]; } }
    oc.putImageData(oi, 0, 0); main.setTransform(1, 0, 0, 1, 0, 0); main.clearRect(0, 0, cv.main.width, cv.main.height); main.imageSmoothingEnabled = false; main.drawImage(old, EDGE * S, 0, GW * S, GH * S); main.imageSmoothingEnabled = true;
  }

  let shakeX = 0, shakeY = 0;
  function draw(opt) {
    if (!W) return; if (!ok || opt && opt.classic) { if (!wasClassic) { wasClassic = true; back.setTransform(1, 0, 0, 1, 0, 0); back.fillStyle = '#000'; back.fillRect(0, 0, W, H); hud.setTransform(1, 0, 0, 1, 0, 0); hud.clearRect(0, 0, cv.hud.width, cv.hud.height); } classic(); return; }
    if (wasClassic) { wasClassic = false; key = text = ''; }
    let k = m.regs.pal + '/' + m.ram[0x227] + '/'; for (let i = 0x40; i < 0x3C0; i++) { const t = m.vram[i]; if (t >= 0xB0 && t !== 0xFF && t !== 0xFB && !(t >= 0xDD && t <= 0xDF) && !(t >= 0xED && t <= 0xEF) || t >= 0x4B && t < 0x6C || t === 0x9E) k += String.fromCharCode(i, t); }
    if (k !== key) { const belts = scene ? scene.belts : []; key = k; scene = read(); scene.belts.forEach((b, i) => { if (belts[i]) b.off = belts[i].off; }); scenery(); }
    const t = signature(); if (t !== text) { text = t; words(); }
    main.setTransform(1, 0, 0, 1, 0, 0); main.clearRect(0, 0, cv.main.width, cv.main.height); unit(main, EDGE * S, 0); things();
    const a = boom > 0 ? boom / 12 * .9 * S : 0; shakeX = 0; shakeY = a ? Math.sin(boom * 2.1) * a : 0;
  }
  return { ready, layout, draw, get shake() { return shakeY; }, get scene() { return scene; }, slots };
};
})(typeof self !== 'undefined' ? self : globalThis);
