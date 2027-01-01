/* HD renderer. Each frame it reads the running game's memory (objects, lasers, explosions, terrain, player),
   draws HD art for everything it recognises, and smooths whatever is left of the original picture (text, scanner). */
(function (root) {
'use strict';
const FW = 304, FH = 256, TOP = 6, ROWS = 242, LEFT = 6, COLS = 292, ASPECT = (4 / COLS) / (3 / 240);
const OBJ = 0x9C41, SHELLS = 0x9C49, PROCS = 0x9C3B, EXPLODE = 0x9CE3, APPEAR = 0x9CE1;
const GATE_PIC = 0x1AD2, GHOST_PICS = [0x31A9, 0x31B3];

const VS_QUAD = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FS_NEBULA = `precision highp float;varying vec2 v;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=vec2(mod(i.x,w),i.y),b=vec2(mod(i.x+1.,w),i.y);return mix(mix(h(a),h(b),f.x),mix(h(a+vec2(0.,1.)),h(b+vec2(0.,1.)),f.x),f.y);}
float fbm(vec2 p,float w){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p,w);p*=2.;w*=2.;p.y+=7.3;a*=.5;}return s;}
void main(){vec2 p=v*vec2(8.,4.);float q=fbm(p+3.,8.),r=fbm(p+vec2(0.,q*2.4)+9.,8.);float d=smoothstep(.38,.85,fbm(p+vec2(0.,r*1.9),8.)+.18*q);
vec3 c=mix(vec3(.010,.014,.045),vec3(.11,.05,.27),d);c=mix(c,vec3(.02,.20,.34),smoothstep(.45,.8,r)*.75);c+=vec3(.30,.10,.40)*pow(d,3.)*r*.9;
c*=.55+.6*v.y;gl_FragColor=vec4(c,1.);}`;
const FS_BG = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec3 o;uniform vec3 tint;uniform float flash;
void main(){vec3 c=texture2D(t,vec2(v.x*o.y+o.x,v.y*.96+.02)).rgb;c=mix(c,vec3(dot(c,vec3(.5)))*tint*1.4,.15);gl_FragColor=vec4(c+tint*0.+flash,1.);}`;
const VS_FB = 'attribute vec2 p;varying vec2 v;uniform vec4 r;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(mix(r.xy,r.zw,p*.5+.5),0.,1.);}';
// The remaining 1981 pixels (text, scanner) are smoothed in two steps: Scale2x rounds the corners,
// then a Gaussian coverage field turns the steps into clean strokes at any size.
const FS_2X = `precision highp float;varying vec2 v;uniform sampler2D t;const vec2 S=vec2(304.,256.);bool eq(vec4 a,vec4 b){vec4 d=abs(a-b);return d.r+d.g+d.b+d.a<.01;}
void main(){vec2 p=v*S,c=(floor(p)+.5)/S,f=fract(p),o=1./S;vec4 E=texture2D(t,c),B=texture2D(t,c-vec2(0.,o.y)),D=texture2D(t,c-vec2(o.x,0.)),F=texture2D(t,c+vec2(o.x,0.)),H=texture2D(t,c+vec2(0.,o.y));
if(!eq(B,H)&&!eq(D,F)){vec4 X=f.x<.5?D:F,Y=f.y<.5?B:H;if(eq(X,Y))E=X;}gl_FragColor=E;}`;
const FS_FB = `precision highp float;varying vec2 v;uniform sampler2D t;uniform float soft;const vec2 S=vec2(608.,512.);
void main(){vec2 p=v*S,b=floor(p-.5);vec4 a=vec4(0.);float n=0.;for(int j=-1;j<3;j++)for(int i=-1;i<3;i++){vec2 q=b+vec2(float(i),float(j))+.5;vec2 d=p-q;float w=exp(-dot(d,d)*.95);n+=w;a+=texture2D(t,q/S)*w;}
float c=a.a/n,k=smoothstep(.43-soft,.43+soft,c);gl_FragColor=vec4(a.rgb/max(a.a,.001)*k,k);}`;
const FS_RAW = 'precision highp float;varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,v).rgb,1.);}';
const VS_SPR = 'attribute vec2 p;attribute vec2 u;attribute vec4 c;uniform vec4 m;varying vec2 v;varying vec4 k;void main(){v=u;k=c;gl_Position=vec4(p*m.xy+m.zw,0.,1.);}';
const FS_SPR = 'precision highp float;varying vec2 v;varying vec4 k;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,v)*k;}';
const VS_TER = 'attribute vec4 p;uniform vec4 m;varying vec2 w;varying float d;void main(){w=vec2(p.z,p.y);d=p.w;gl_Position=vec4(p.xy*m.xy+m.zw,0.,1.);}';
const FS_TER = `precision highp float;varying vec2 w;varying float d;uniform vec3 col;uniform float mode;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4375.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
void main(){if(mode<.5){float r=n(w*vec2(.16,.5))*.6+n(w*vec2(.5,1.3))*.4;float s=.5+.5*sin((w.y+r*7.)*1.15);
vec3 g=mix(col*.46+.035,col*.13+vec3(.012,.012,.034),clamp(d/46.,0.,1.));g*=.55+.5*r+.18*s;g+=col*.55*exp(-d*.75);gl_FragColor=vec4(g,1.);}
else{gl_FragColor=vec4(col*(1.-clamp(d/60.,0.,1.)*.45),1.);}}`;
const FS_BRIGHT = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=(texture2D(t,v+px*vec2(-1.,-1.)).rgb+texture2D(t,v+px*vec2(1.,-1.)).rgb+texture2D(t,v+px*vec2(-1.,1.)).rgb+texture2D(t,v+px).rgb)*.25;float m=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.34,.85,m),1.);}`;
const FS_BLUR = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+px*1.385).rgb+texture2D(t,v-px*1.385).rgb)*.316;c+=(texture2D(t,v+px*3.231).rgb+texture2D(t,v-px*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`;
const FS_FINAL = `precision highp float;varying vec2 v;uniform sampler2D t,b1,b2;uniform float amt;void main(){vec3 c=texture2D(t,v).rgb+texture2D(b1,v).rgb*amt+texture2D(b2,v).rgb*amt*1.15;vec2 q=v-.5;c*=1.-dot(q,q)*.55;gl_FragColor=vec4(c,1.);}`;

root.createHD = function (canvas, machine) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!root.HD_CAPTURE });
  if (!gl) throw new Error('This browser has WebGL turned off, which the HD graphics need.');
  const ram = machine.ram, rom = machine.bankROM, pal = machine.pal, PAL = root.WILLIAMS_PALETTE;
  const w16 = a => ram[a] << 8 | ram[a + 1], s16 = v => v << 16 >> 16, r16 = a => rom[a] << 8 | rom[a + 1];

  // ---------- GL plumbing ----------
  const prog = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); } ['p', 'u', 'c'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}, a = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); } return { p, u, a }; };
  const P = { neb: prog(VS_QUAD, FS_NEBULA), bg: prog(VS_QUAD, FS_BG), x2: prog(VS_QUAD, FS_2X), fb: prog(VS_FB, FS_FB), raw: prog(VS_FB, FS_RAW), spr: prog(VS_SPR, FS_SPR), ter: prog(VS_TER, FS_TER), bright: prog(VS_QUAD, FS_BRIGHT), blur: prog(VS_QUAD, FS_BLUR), fin: prog(VS_QUAD, FS_FINAL) };
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
  let enabled = 0; const attribs = n => { while (enabled < n) gl.enableVertexAttribArray(enabled++); while (enabled > n) gl.disableVertexAttribArray(--enabled); };
  const full = pr => { gl.useProgram(pr.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); attribs(1); gl.vertexAttribPointer(pr.a.p, 2, gl.FLOAT, false, 0, 0); };
  const tex = (w, h, filt, wrap, data) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data || null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const target = (w, h) => { const t = tex(w, h, gl.LINEAR), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  const into = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : canvas.width, o ? o.h : canvas.height); };
  const bind = (t, n) => { gl.activeTexture(gl.TEXTURE0 + (n || 0)); gl.bindTexture(gl.TEXTURE_2D, t); };

  const atlas = root.buildAtlas(), A = atlas.map;
  const atlasTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, atlasTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  atlas.canvas.width = atlas.canvas.height = 1; // free the bitmap

  const neb = target(1024, 512); into(neb); full(P.neb); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindTexture(gl.TEXTURE_2D, neb.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const fbPix = new Uint8Array(FW * FH * 4), fbTex = tex(FW, FH, gl.NEAREST), vram = new Uint8Array(0x9800), big = target(FW * 2, FH * 2);
  gl.bindTexture(gl.TEXTURE_2D, big.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  let scene, b1a, b1b, b2a, b2b, view = { ext: 0, sx: 1, sy: 1 };
  function resize(w, h, reserveBottom) { // device pixels
    w = Math.max(64, w | 0); h = Math.max(64, h | 0);
    if (canvas.width !== w || canvas.height !== h || !scene) {
      canvas.width = w; canvas.height = h;
      for (const o of [scene, b1a, b1b, b2a, b2b]) if (o) { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }
      scene = target(w, h); b1a = target(w >> 2, h >> 2); b1b = target(w >> 2, h >> 2); b2a = target(w >> 4 || 1, h >> 4 || 1); b2b = target(w >> 4 || 1, h >> 4 || 1);
    }
    const gh = h - (reserveBottom || 0), sy = Math.min(gh / ROWS, w / (COLS * ASPECT)), sx = sy * ASPECT, top = Math.max(0, (gh - sy * ROWS) / 2);
    view = { w, h, sx, sy, top, ext: Math.max(0, (w / sx - COLS) / 2) };
    view.mx = 2 * sx / w; view.my = -2 * sy / h; view.ox = -(LEFT + COLS / 2) * view.mx; view.oy = 1 - 2 * top / h - TOP * view.my;
    view.x0 = LEFT - view.ext; view.x1 = LEFT + COLS + view.ext; view.y1 = TOP + (h - top) / sy;
  }

  // ---------- sprite batch ----------
  const MAXQ = 4096, V = new Float32Array(MAXQ * 32), vb = gl.createBuffer(), ib = gl.createBuffer(); let qn = 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, V.byteLength, gl.DYNAMIC_DRAW);
  { const ix = new Uint16Array(MAXQ * 6); for (let i = 0; i < MAXQ; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); }
  function flush() {
    if (!qn) return; const p = P.spr; gl.useProgram(p.p); gl.uniform4f(p.u.m, view.mx, view.my, view.ox + shakeX * view.mx, view.oy + shakeY * view.my); gl.uniform1i(p.u.t, 0); bind(atlasTex);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, V.subarray(0, qn * 32)); attribs(3);
    gl.vertexAttribPointer(p.a.p, 2, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(p.a.u, 2, gl.FLOAT, false, 32, 8); gl.vertexAttribPointer(p.a.c, 4, gl.FLOAT, false, 32, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.drawElements(gl.TRIANGLES, qn * 6, gl.UNSIGNED_SHORT, 0); qn = 0;
  }
  const put = (o, x, y, u, v, r, g, b, a) => { V[o] = x; V[o + 1] = y; V[o + 2] = u; V[o + 3] = v; V[o + 4] = r; V[o + 5] = g; V[o + 6] = b; V[o + 7] = a; };
  // centre x,y; scale sx,sy; rotation; premultiplied tint; a = 0 makes it additive
  function spr(key, x, y, sx, sy, rot, r, g, b, a) {
    if (qn >= MAXQ) flush(); const s = A[key], hw = s.w / 2 * sx, hh = s.h / 2 * sy, c = Math.cos(rot), n = Math.sin(rot), k = 1 / ASPECT, o = qn++ * 32;
    // rotate in square space so turning sprites do not shear
    const ax = hw * c, ay = hw * n * ASPECT, bx = -hh * n * k, by = hh * c;
    put(o, x - ax - bx, y - ay - by, s.u0, s.v0, r, g, b, a); put(o + 8, x + ax - bx, y + ay - by, s.u1, s.v0, r, g, b, a);
    put(o + 16, x - ax + bx, y - ay + by, s.u0, s.v1, r, g, b, a); put(o + 24, x + ax + bx, y + ay + by, s.u1, s.v1, r, g, b, a);
  }
  const add = (key, x, y, sx, sy, rot, c, i) => spr(key, x, y, sx, sy, rot, c[0] * i, c[1] * i, c[2] * i, 0);
  function beam(x0, x1, y, half, c0, c1) { // additive horizontal gradient bar with soft edges
    if (qn >= MAXQ) flush(); const s = A.glow, u = (s.u0 + s.u1) / 2, vm = (s.v0 + s.v1) / 2, vh = (s.v1 - s.v0) * .5, o = qn++ * 32;
    put(o, x0, y - half, u, vm - vh, c0[0], c0[1], c0[2], 0); put(o + 8, x1, y - half, u, vm - vh, c1[0], c1[1], c1[2], 0); put(o + 16, x0, y + half, u, vm + vh, c0[0], c0[1], c0[2], 0); put(o + 24, x1, y + half, u, vm + vh, c1[0], c1[1], c1[2], 0);
  }
  function rect(x0, y0, x1, y1, t, b) { if (qn >= MAXQ) flush(); const s = A.white, u = (s.u0 + s.u1) / 2, v = (s.v0 + s.v1) / 2, o = qn++ * 32; put(o, x0, y0, u, v, ...t); put(o + 8, x1, y0, u, v, ...t); put(o + 16, x0, y1, u, v, ...b); put(o + 24, x1, y1, u, v, ...b); }

  // ---------- hooks into the running ROM ----------
  const flavor = new Map(), player = { at: -9, pic: 0 }; let hooksOn = machine.hooks = new Map();
  hooksOn.set(0x0D40, (c, bank) => { if (bank) flavor.set(c.x, c.cf); });
  hooksOn.set(0x0369, (c, bank) => { if (bank) { player.at = machine.frame; player.pic = c.y; } });

  // ---------- frame state ----------
  let cam = 0, lastBGL = 0, t = 0, shake = 0, shakeX = 0, shakeY = 0, face = 1, tilt = 0, flameLen = 0, terr = 0, terK = [.7, .3, .05], flash = 0;
  const spin = new Map(), blown = new Map(), parts = [], rnd = (a, b) => a + Math.random() * (b - a);
  const calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stars = []; for (let i = 0; i < 170; i++) { const d = i % 3; stars.push({ x: Math.random() * 1200, y: rnd(44, 236), d: [.08, .2, .42][d], s: [.16, .24, .34][d] * rnd(.7, 1.3), c: [[1, 1, 1], [.7, .85, 1], [1, .8, .6], [.85, .75, 1]][i % 4], p: rnd(0, 7) }); }
  const ridge = (x, k) => k ? 214 - 17 * Math.sin(x * .0123) - 9 * Math.sin(x * .031 + 1.7) - 4 * Math.sin(x * .083 + .4) - 2 * Math.abs(Math.sin(x * .21)) : 203 - 21 * Math.sin(x * .0081 + 2) - 11 * Math.sin(x * .0213 + .8) - 4 * Math.sin(x * .061) - 2 * Math.abs(Math.sin(x * .17));

  const cellCache = new Map();
  function cells(pic) { // the coloured 2x2 chunks an exploding picture breaks into
    let c = cellCache.get(pic); if (c) return c; const W = rom[pic], H = rom[pic + 1], d = r16(pic + 2); c = [];
    for (let x = 0; x < W; x++) for (let y = 0; y + 1 < H + 1; y += 2) { const p = d + x * H + y; for (const v of [rom[p] >> 4, rom[p] & 15, rom[p + 1] >> 4, rom[p + 1] & 15]) if (v) { c.push([x, y >> 1, v]); break; } }
    cellCache.set(pic, c); return c;
  }
  const col = i => { const c = PAL[pal[i]]; return [c[0] / 255, c[1] / 255, c[2] / 255]; };

  function wipe(c0, r0, w, h) { for (let c = Math.max(0, c0); c < c0 + w && c < 0x98; c++) for (let r = Math.max(0, r0); r < r0 + h && r < 256; r++) vram[c << 8 | r] = 0; }
  function erasePic(loc, pic, fl) { // remove exactly the pixels this picture painted
    const W = rom[pic], H = rom[pic + 1], lx = loc >> 8, ly = loc & 255; if (!W || W > 9 || !H || H > 12) return;
    let best = fl; if (best === undefined) { let n = [0, 0]; for (let f = 0; f < 2; f++) { const d = r16(pic + 2 + f * 2); for (let c = 0; c < W; c++) for (let r = 0; r < H; r++) { const v = rom[d + c * H + r]; if (v && vram[(lx + c << 8 | ly + r) & 0xFFFF] === v) n[f]++; } } best = n[1] > n[0] ? 1 : 0; }
    const d = r16(pic + 2 + best * 2);
    for (let c = 0; c < W && lx + c < 0x98; c++) for (let r = 0; r < H; r++) { const v = rom[d + c * H + r]; if (!v) continue; const a = lx + c << 8 | ly + r; let q = vram[a] || 0; if (v >> 4 && q >> 4 === v >> 4) q &= 15; if (v & 15 && (q & 15) === (v & 15)) q &= 240; vram[a] = q; }
  }
  const spark = (x, y, vx, vy, life, size, c) => { if (parts.length < 700) parts.push({ x, y, vx, vy, l: life, L: life, s: size, c }); };

  // Reads memory, builds the list of things to draw, and removes them from the leftover picture.
  function gather() {
    vram.set(ram.subarray(0, 0x9800));
    const st = ram[0x9C91], bgl = w16(0x9C20), d = s16(bgl - lastBGL) / 32; lastBGL = bgl; if (Math.abs(d) < 24) cam += d;
    const items = [], seen = new Set();
    const list = (headPtr, kind) => { let p = w16(headPtr), n = 0; while (p >= 0x9800 && p < 0xC000 && n++ < 160 && !seen.has(p)) { seen.add(p); items.push({ p, kind, pic: w16(p + 2), loc: w16(p + 4), x: s16(w16(p + 10) - bgl) / 32, y: w16(p + 12) / 256 }); p = w16(p); } };
    list(OBJ, 0); list(SHELLS, 1);
    for (const o of items) {
      if (o.kind) { o.x = (o.loc >> 8) * 2; o.y = o.loc & 255; const fx = w16(o.p + 10), fy = w16(o.p + 12); if (Math.abs(fx / 128 - o.x) < 3) o.x = fx / 128; if (Math.abs(fy / 256 - o.y) < 2) o.y = fy / 256; }
      if (!o.loc) continue;
      if (o.pic === GATE_PIC) wipe(o.loc >> 8, (o.loc & 255) - 4, 8, 12); else if (root.PICTURES[o.pic]) erasePic(o.loc, o.pic, o.kind ? undefined : flavor.get(o.p));
    }
    // lasers live in the process list: +7 head, +9 fizzle, +11 tail (video addresses)
    const beams = []; { let p = w16(PROCS), n = 0; while (p >= 0x9800 && p < 0xC000 && n++ < 120) { const w = w16(p + 2), r = w === 0x0DF3, l = w === 0x0E73; if (r || l) { const h = w16(p + 7), f = w16(p + 9), q = w16(p + 11), y = h & 255; beams.push({ dir: r ? 1 : -1, h: (h >> 8) * 2, f: (f >> 8) * 2, t: (q >> 8) * 2, y }); const a = Math.min(h >> 8, q >> 8) - 2, b = Math.max(h >> 8, q >> 8) + 2; for (let c = Math.max(0, a); c <= b && c < 0x98; c++) vram[c << 8 | y] = 0; } p = w16(p); } }
    // explosions and materialisations: RAM blocks that remember every word they painted
    const bursts = []; for (const [hd, out] of [[EXPLODE, 1], [APPEAR, 0]]) { let p = w16(hd), n = 0; while (p >= 0x9D00 && p < 0xA100 && n++ < 24) { const sz = w16(p + 2) / 256, len = ram[p + 6]; for (let i = 0; i < len && i < 50; i += 2) { const a = w16(p + 14 + i); if (a < 0x97FF) vram[a] = vram[a + 1] = 0; } bursts.push({ p, out, sz, pic: w16(p + 4), x: s16(w16(p + 7)) * 2 + 1, y: ram[p + 9], ox: ram[p + 10], oy: ram[p + 11] }); p = w16(p); } }
    // stars: we draw our own, deeper field
    for (let a = 0xBBC3; a < 0xBC03; a += 4) { const q = w16(a); if (q < 0x9800 && (q & 255) > 0x2B) { const v = vram[q]; if (v === 0 || (v & 15) === 0 || (v >> 4) === 0) vram[q] = 0; } }
    // terrain: $A500 holds the screen address of each 2-pixel step
    let hit = 0, tot = 0; for (let i = 6; i < 146; i += 3) { const a = w16(0xA500 + i * 2); tot++; if (a < 0x9800 && (a & 255) > 0x80 && (vram[a] || vram[a + 1])) hit++; }
    const solid = hit > tot * .6 && !(st & 2); terr += ((solid ? 1 : 0) - terr) * (solid ? .25 : .2);
    if (solid) { for (let i = 0; i < 154; i++) { const a = w16(0xA500 + i * 2); if (a < 0x9800) vram[a] = vram[a + 1] = 0; } const k = col(7), m = Math.max(.25, k[0], k[1], k[2]); for (let i = 0; i < 3; i++) terK[i] += (k[i] / m * .95 + .03 - terK[i]) * .1; }
    // player
    const cloak = (st & ~2) === 0x10, on = cloak || machine.frame - player.at <= 2; let ship = null; // $10: Inviso running, the ROM hides the ship
    if (on) { const loc = w16(0x9C96); ship = { x: w16(0x9C9A) / 128, y: w16(0x9C9C) / 256, dir: ram[0x9C94] & 128 ? -1 : 1, thrust: ram[0x9C57] & 2, vy: s16(w16(0x9CA1)) / 512, ghost: cloak || GHOST_PICS.includes(player.pic) }; if (!cloak && (Math.abs(ship.x - (loc >> 8) * 2) > 6 || Math.abs(ship.y - (loc & 255)) > 6)) { ship.x = (loc >> 8) * 2; ship.y = loc & 255; } if (!cloak) wipe((loc >> 8) - 4, loc & 255, 16, 7); }
    let hud = 0; for (let r = 0x28; r < 0x2D && !hud; r++) { const q = vram[0x1000 | r]; if (q && vram[0x0600 | r] === q && vram[0x8800 | r] === q && vram[0x9000 | r] === q) hud = r; } // the scanner's base line
    if (hud && !(st & 0x80)) for (let c = 0; c < 0x98; c++) for (let r = 246; r < 256; r++) vram[c << 8 | r] = 0;
    return { items, beams, bursts, ship, hud, st, bgl, solid };
  }

  function upload(raw) {
    const c = []; for (let i = 0; i < 16; i++) { const q = PAL[pal[i]], l = q[0] * .3 + q[1] * .59 + q[2] * .11, k = !raw && l < 78 && l > 6 ? (78 - l) / 150 : 0; c.push(k ? q.map(v => v + (255 - v) * k) : q); } // lift dark inks so they read over the nebula
     const src = raw ? ram : vram; let o = 0;
    for (let y = 0; y < FH; y++) for (let x = 0; x < 152; x++) { const b = src[x << 8 | y]; for (let k = 0; k < 2; k++) { const n = k ? b & 15 : b >> 4; if (n || raw) { const q = c[n]; fbPix[o] = q[0]; fbPix[o + 1] = q[1]; fbPix[o + 2] = q[2]; fbPix[o + 3] = 255; } else fbPix[o] = fbPix[o + 1] = fbPix[o + 2] = fbPix[o + 3] = 0; o += 4; } }
    bind(fbTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FW, FH, gl.RGBA, gl.UNSIGNED_BYTE, fbPix);
  }
  const fbQuad = (p, sh, src) => { full(p); gl.uniform1i(p.u.t, 0); const X = x => x * view.mx + view.ox + (sh ? shakeX * view.mx : 0), Y = y => y * view.my + view.oy + (sh ? shakeY * view.my : 0); gl.uniform4f(p.u.r, X(0), Y(FH), X(FW), Y(0)); bind(src); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };

  // ---------- terrain strips ----------
  const TV = new Float32Array(1400 * 4), tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, TV.byteLength, gl.DYNAMIC_DRAW);
  function strip(height, worldOff, color, mode, bottom) {
    let n = 0; const step = 2, x0 = view.x0 - 4, x1 = view.x1 + 4, frac = ((worldOff + x0) % step + step) % step;
    for (let x = x0 - frac; x <= x1 && n < 1390 * 4; x += step) { const y = height(x + worldOff); TV[n++] = x; TV[n++] = y; TV[n++] = x + worldOff; TV[n++] = 0; TV[n++] = x; TV[n++] = bottom; TV[n++] = x + worldOff; TV[n++] = bottom - y; }
    const p = P.ter; gl.useProgram(p.p); gl.uniform4f(p.u.m, view.mx, view.my, view.ox + shakeX * view.mx, view.oy + shakeY * view.my); gl.uniform3f(p.u.col, ...color); gl.uniform1f(p.u.mode, mode);
    gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, TV.subarray(0, n)); attribs(1); gl.vertexAttribPointer(p.a.p, 4, gl.FLOAT, false, 16, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n / 4);
  }
  const alt = wx => { const i = Math.floor(wx / 2 - .25) & 1023; return ram[0xA100 + i]; };

  function burst(x, y, c, n, pow) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(.2, 1) * pow; spark(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(14, 46), rnd(.25, .8), Math.random() < .35 ? [1, .95, .8] : c); } }

  function draw(opts) {
    if (!scene) return; t++; gl.disable(gl.BLEND);
    if (opts.classic) { upload(true); into(null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); fbQuad(P.raw, false, fbTex); return; }
    const S = gather(); upload(false);
    shake *= .88; shakeX = calm ? 0 : rnd(-1, 1) * shake; shakeY = calm ? 0 : rnd(-1, 1) * shake;
    const bg0 = PAL[pal[0]], f0 = (bg0[0] + bg0[1] + bg0[2]) / 765; flash = Math.max(f0 * .4, flash * .82); if (f0 > .5) shake = Math.max(shake, 1.6);

    into(big); full(P.x2); bind(fbTex); gl.uniform1i(P.x2.u.t, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    into(scene); { const p = P.bg; full(p); bind(neb.t); gl.uniform1i(p.u.t, 0); gl.uniform3f(p.u.o, cam * .00022, (view.x1 - view.x0) / 620, 0); gl.uniform3f(p.u.tint, ...terK); gl.uniform1f(p.u.flash, flash); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const span = view.x1 - view.x0 + 40; for (const s of stars) { const x = view.x0 - 20 + (((s.x - cam * s.d) % span) + span) % span, tw = .55 + .45 * Math.sin(t * .05 + s.p); add('spark', x, s.y - 2 + 2, s.s, s.s, 0, s.c, tw); }
    flush();
    if (terr > .02) { const k = terr, c = terK; gl.disable(gl.BLEND); const dn = (1 - k) * 90;
      strip(x => ridge(x, 0) + dn, cam * .22, [c[0] * .05 + .022, c[1] * .05 + .03, c[2] * .05 + .085], 1, view.y1 + 2);
      strip(x => ridge(x, 1) + dn, cam * .48, [c[0] * .085 + .014, c[1] * .085 + .018, c[2] * .085 + .05], 1, view.y1 + 2);
      const wo = S.bgl / 32; strip(x => alt(x) + dn * .9, wo, c, 0, view.y1 + 2); gl.enable(gl.BLEND);
      const st = 2, fr = ((wo + view.x0) % st + st) % st; for (let x = view.x0 - 2 - fr; x < view.x1 + 2; x += st) { const ya = alt(x + wo) + dn * .9, yb = alt(x + st + wo) + dn * .9, a = Math.atan2(yb - ya, st * ASPECT), L = Math.hypot(yb - ya, st * ASPECT) / ASPECT; spr('white', x + st / 2, (ya + yb) / 2, L / 8 * 1.12, .055, a, c[0] * 1.05 + .15, c[1] * 1.05 + .15, c[2] * 1.05 + .15, 1); add('glow', x + st / 2, (ya + yb) / 2, .34, .34, 0, c, .17); } flush(); }
    if (S.hud) { const y = S.hud + .5, q = col(vram[0x1000 | S.hud] & 15), lc = [...q, 1]; rect(view.x0 - 2, -40, view.x1 + 2, y, [.02, .035, .1, .9], [.012, .02, .06, .82]); if (view.ext > 1) { rect(view.x0 - 2, y - .5, 1, y + .5, lc, lc); rect(303, y - .5, view.x1 + 2, y + .5, lc, lc); } flush(); }

    { const p = P.fb; gl.useProgram(p.p); gl.uniform1f(p.u.soft, Math.min(.3, .42 / view.sy)); fbQuad(p, true, big.t); }

    // ---------- things that move ----------
    const edge = x => { const o = x < 0 ? -x : x > 300 ? x - 300 : 0; return o > 92 ? 0 : o > 70 ? (92 - o) / 22 : 1; };
    for (const o of S.items) {
      if (o.kind && !o.loc) continue; if (o.y < 30 || o.y > 252) continue;
      const a = o.kind ? 1 : edge(o.x); if (a <= 0 || o.x < view.x0 - 20 || o.x > view.x1 + 20) continue;
      if (o.pic === GATE_PIC) { const cx = o.x + 8, cy = o.y + 2; add('glow', cx, cy, 2.6, 2.1, 0, [.45, .25, 1], .7); for (let i = 0; i < 5; i++) { const k = ((i + t * .022) % 5) / 5, h = (t * .006 + i * .2) % 1, c = [.5 + .5 * Math.cos(6.28 * h), .5 + .5 * Math.cos(6.28 * (h + .33)), .5 + .5 * Math.cos(6.28 * (h + .67))], s = .14 + k * 1.05; add('gate', cx, cy, s, s, 0, c, 1.15 * Math.sin(Math.PI * Math.min(1, k * 1.15 + .08))); } add('spark', cx, cy, 1 + .25 * Math.sin(t * .2), 1 + .25 * Math.sin(t * .2), 0, [1, 1, 1], .9); continue; }
      const D = root.PICTURES[o.pic]; if (!D) continue;
      const W = rom[o.pic], H = rom[o.pic + 1]; let x = o.x + W, y = o.y + H / 2, rot = 0, s = 1, key = D.k;
      if (D.anim) key = D.base + ((t >> 3) % D.anim); if (D.jit) { x += rnd(-D.jit, D.jit); y += rnd(-D.jit, D.jit); } if (D.pulse) s = 1 + D.pulse * Math.sin(t * .16); if (D.spin !== undefined) rot = D.spin + t * .09;
      if (D.rot !== undefined) { let q = spin.get(o.p); const goal = D.rot * Math.PI / 4; if (!q || t - q.t > 30) spin.set(o.p, q = { a: goal, t }); let e = goal - q.a; e -= Math.round(e / Math.PI) * Math.PI; q.a += e * .22; q.t = t; rot = q.a; if (spin.size > 200) spin.clear(); }
      if (D.halo) add('glow', x, y, .95, .95, 0, D.halo, .55 * a + .12 * Math.sin(t * .3));
      spr(key, x, y, (D.fx ? -s : s) * 1.2, s * 1.2, rot, a, a, a, a);
    }
    // lasers
    const lc = col(9), wl = [lc[0] * .55 + .45, lc[1] * .55 + .45, lc[2] * .55 + .45], z = [0, 0, 0];
    for (const b of S.beams) { const y = b.y + .5; let h = b.dir > 0 ? b.h + 2 : b.h, tl = b.dir > 0 ? b.t : b.t + 2; if (b.dir > 0 && b.h > 292) h += Math.min(view.ext, 40); if (b.dir < 0 && b.h < 14) h -= Math.min(view.ext, 40); const i = .9 + .1 * Math.sin(t * 1.7 + y), g = wl.map(v => v * .85 * i);
      beam(tl, h, y, 5.5, z, g.map(v => v * .8)); beam(tl, h, y, 2.2, z, g); beam(tl + (h - tl) * .25, h, y, 1.15, z, [1, 1, 1]); add('glow', h, y, .55, .55, 0, wl, .9); add('spark', h, y, 1.5, .5, 0, [1, 1, 1], 1);
      for (let k = 0; k < 5; k++) { const x = tl + (b.f - tl) * Math.random(); add('spark', x, y + rnd(-1.1, 1.1), rnd(.15, .4), rnd(.15, .4), 0, wl, .8); } }
    // player ship
    const sh = S.ship; if (sh) { face += (sh.dir - face) * .34; if (Math.abs(face - sh.dir) < .03) face = sh.dir; tilt += (sh.vy * .13 - tilt) * .2; flameLen += ((sh.thrust ? 1 : .16) - flameLen) * .3; const cx = sh.x + 8, cy = sh.y + 3, f = Math.abs(face) < .12 ? .12 * (Math.sign(face) || 1) : face, rot = tilt * Math.sign(f), L = flameLen * rnd(.82, 1.18), rx = cx - 8.3 * f, back = -f;
      spr('flame', rx + back * 4.2 * L, cy + .3 - Math.sin(rot) * 7.3 * f, f * L * .86 + .001, .62 + .3 * flameLen, rot, .95, .9, 1, .25); add('glow', rx, cy + .3, .5 + L * .6, .42 + L * .32, 0, [.3, .6, 1], .75);
      if (sh.thrust && !(t & 1)) spark(rx + back * 5, cy + rnd(-.6, 1.1), back * rnd(.5, 1.8), rnd(-.16, .16), rnd(8, 22), rnd(.2, .42), [.45, .7, 1]);
      if (sh.ghost) { const q = 1.15 + .3 * Math.sin(t * .4); add('glow', cx, cy, 1.9, 1.1, 0, [.15, .5, .8], .55); add('shipGhost', cx, cy, f * 1.16, 1.16, rot, [.6, .95, 1], q); spr('ship', cx, cy, f * 1.12, 1.12, rot, .2, .28, .34, .3); add('ring', cx, cy, 1.3, .78, 0, [.3, .8, 1], .5 * q); } else spr('ship', cx, cy, f * 1.16, 1.16 * (1 + .25 * (1 - Math.abs(f))), rot, 1, 1, 1, 1); }
    // explosions and materialising enemies
    for (const b of S.bursts) { const cs = cells(b.pic), fade = b.out ? Math.max(0, 1 - b.sz / 48) : Math.min(1, 1.15 - b.sz / 48), was = blown.get(b.p); blown.set(b.p, b.sz);
      if (b.out && (was === undefined || b.sz < was)) { const c = cs.length ? col(cs[cs.length >> 1][2]) : [1, .6, .2]; burst(b.x, b.y, c, calm ? 8 : 34, 2.6); shake = Math.max(shake, .5); }
      if (b.out && b.sz < 13) { const k = 1 - b.sz / 13; add('glow', b.x, b.y, 1.2 + b.sz * .28, 1.2 + b.sz * .28, 0, [1, .62, .3], k); add('spark', b.x, b.y, 1.8 * k + .2, 1.8 * k + .2, 0, [1, .92, .78], k * .8); add('ring', b.x, b.y, .3 + b.sz * .3, .3 + b.sz * .3, 0, [.75, .88, 1], k * .8); }
      for (const [x, y, n] of cs) { const h1 = Math.sin(x * 12.9 + y * 78.2 + b.p) * 43758.5, h2 = h1 * 7.3, j = .62 + (h1 - Math.floor(h1)) * .62, w = ((h2 - Math.floor(h2)) - .5) * (b.out ? 1.1 : 2.2), vx = (x - b.ox + .25) * b.sz * 2 * j, vy = (y - b.oy + .25) * b.sz * 2 * j, cw = Math.cos(w), sw = Math.sin(w), px = b.x + vx * cw - vy * sw, py = b.y + vx * sw + vy * cw; if (py < 43 || py > 250) continue; const c = col(n); add('glow', px, py, .5, .5, 0, c, .75 * fade); const a = Math.atan2(py - b.y, px - b.x), l = .7 + Math.min(1.5, b.sz * .09); spr('spark', px, py, l * (.5 + .5 * fade), .5 + .3 * fade, a, (c[0] * .7 + .3) * fade, (c[1] * .7 + .3) * fade, (c[2] * .7 + .3) * fade, fade * .4); } }
    if (!S.bursts.length && blown.size) blown.clear();
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if (--p.l <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } p.x += p.vx; p.y += p.vy; p.vx *= .955; p.vy = p.vy * .955 + .008; if (p.y < 44) continue; const k = p.l / p.L; add('spark', p.x, p.y, p.s * (.5 + k), p.s * (.5 + k), 0, p.c, k * 1.05); }
    flush(); gl.disable(gl.BLEND);

    // ---------- bloom ----------
    const pass = (p, src, dst, x, y) => { into(dst); full(p); bind(src.t); gl.uniform1i(p.u.t, 0); gl.uniform2f(p.u.px, x, y); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    pass(P.bright, scene, b1a, 1 / scene.w, 1 / scene.h); pass(P.blur, b1a, b1b, 1 / b1a.w, 0); pass(P.blur, b1b, b1a, 0, 1 / b1a.h);
    pass(P.blur, b1a, b2a, 1.5 / b1a.w, 0); pass(P.blur, b2a, b2b, 1 / b2a.w, 0); pass(P.blur, b2b, b2a, 0, 1 / b2a.h);
    into(null); full(P.fin); bind(scene.t, 0); bind(b1a.t, 1); bind(b2a.t, 2); gl.uniform1i(P.fin.u.t, 0); gl.uniform1i(P.fin.u.b1, 1); gl.uniform1i(P.fin.u.b2, 2); gl.uniform1f(P.fin.u.amt, .5); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.activeTexture(gl.TEXTURE0);
  }
  return { resize, draw, get view() { return view; }, lost: () => gl.isContextLost(), dump: () => { const S = gather(); return { items: S.items.map(o => [o.p.toString(16), o.kind, o.pic.toString(16), o.loc.toString(16), +o.x.toFixed(1), +o.y.toFixed(1)]), beams: S.beams, bursts: S.bursts, ship: S.ship, hud: S.hud, solid: S.solid, st: S.st.toString(16) }; } };
};
})(self);
