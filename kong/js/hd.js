/* HD renderer. Each frame it reads the running game's screen memory and sprite list, draws HD art for everything it
   recognises, and smooths whatever is left of the original picture (the lettering).
   createHD(canvas, machine, roms) -> { layout(w, h, { x, y, s }), draw({ classic }), lost() } */
(function (root) {
'use strict';
const GW = 224, GH = 256, EDGE = 5;
const PAINT = ['1', '2', '1', '4'], POPUP = { 0x7B: 'n100', 0x7C: 'n200', 0x7D: 'n300', 0x7E: 'n500', 0x7F: 'n800' }; // steel by palette bank; bonus numbers
const LETTER = { 0x10: ' ', 0x2B: '.', 0x34: '=' }; for (let i = 0; i < 10; i++) LETTER[i] = String(i); for (let i = 0; i < 26; i++) LETTER[0x11 + i] = String.fromCharCode(65 + i);
const mod = (a, n) => ((a % n) + n) % n, sgn = v => v > 127 ? v - 256 : v, clamp = (v, a, b) => v < a ? a : v > b ? b : v, rnd = (a, b) => a + Math.random() * (b - a);

const VS_QUAD = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FS_NEBULA = `precision highp float;varying vec2 v;
float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=vec2(mod(i.x,w),i.y),b=vec2(mod(i.x+1.,w),i.y);return mix(mix(h(a),h(b),f.x),mix(h(a+vec2(0.,1.)),h(b+vec2(0.,1.)),f.x),f.y);}
float fbm(vec2 p,float w){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p,w);p*=2.;w*=2.;p.y+=7.3;a*=.5;}return s;}
void main(){vec2 p=v*vec2(8.,4.);float q=fbm(p+3.,8.),r=fbm(p+vec2(0.,q*2.4)+9.,8.);float d=smoothstep(.38,.85,fbm(p+vec2(0.,r*1.9),8.)+.18*q);
vec3 c=mix(vec3(.010,.014,.045),vec3(.11,.05,.27),d);c=mix(c,vec3(.02,.20,.34),smoothstep(.45,.8,r)*.75);c+=vec3(.30,.10,.40)*pow(d,3.)*r*.9;
gl_FragColor=vec4(c,1.);}`;
// sky: nebula above, dusk glow behind the city, dark water below the waterline (w)
const FS_BG = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec4 o;uniform float w;uniform float flash;
void main(){float y=v.y>w?(v.y-w)/(1.-w):(w-v.y)/max(w,.001)*.5,k=v.y>w?1.:.34*exp(-(w-v.y)*3.2);vec3 c=texture2D(t,vec2(v.x*o.y+o.x,.03+.9*min(1.,(v.y>w?v.y:2.*w-v.y)*o.z))).rgb*(.6+.55*y);
c+=vec3(.34,.07,.30)*exp(-y*5.5)*.75+vec3(.05,.10,.30)*exp(-y*2.2)*.6;gl_FragColor=vec4(c*k+vec3(.012,.016,.045)*(1.-k)+flash,1.);}`;
const VS_FB = 'attribute vec2 p;varying vec2 v;uniform vec4 r;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(mix(r.xy,r.zw,p*.5+.5),0.,1.);}';
// The remaining 1981 pixels are smoothed in two steps: Scale2x rounds the corners, then a Gaussian coverage field
// turns the steps into clean strokes at any size.
const FS_2X = `precision highp float;varying vec2 v;uniform sampler2D t;const vec2 S=vec2(224.,256.);bool eq(vec4 a,vec4 b){vec4 d=abs(a-b);return d.r+d.g+d.b+d.a<.01;}
void main(){vec2 p=v*S,c=(floor(p)+.5)/S,f=fract(p),o=1./S;vec4 E=texture2D(t,c),B=texture2D(t,c-vec2(0.,o.y)),D=texture2D(t,c-vec2(o.x,0.)),F=texture2D(t,c+vec2(o.x,0.)),H=texture2D(t,c+vec2(0.,o.y));
if(!eq(B,H)&&!eq(D,F)){vec4 X=f.x<.5?D:F,Y=f.y<.5?B:H;if(eq(X,Y))E=X;}gl_FragColor=E;}`;
const FS_FB = `precision highp float;varying vec2 v;uniform sampler2D t;uniform float soft;const vec2 S=vec2(448.,512.);
void main(){vec2 p=v*S,b=floor(p-.5);vec4 a=vec4(0.);float n=0.;for(int j=-1;j<3;j++)for(int i=-1;i<3;i++){vec2 q=b+vec2(float(i),float(j))+.5;vec2 d=p-q;float w=exp(-dot(d,d)*.95);n+=w;a+=texture2D(t,q/S)*w;}
float c=a.a/n,k=smoothstep(.43-soft,.43+soft,c);gl_FragColor=vec4(a.rgb/max(a.a,.001)*k,k);}`;
const FS_RAW = 'precision highp float;varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,v).rgb,1.);}';
const VS_SPR = 'attribute vec2 p;attribute vec2 u;attribute vec4 c;uniform vec4 m;varying vec2 v;varying vec4 k;void main(){v=u;k=c;gl_Position=vec4(p*m.xy+m.zw,0.,1.);}';
const FS_SPR = 'precision highp float;varying vec2 v;varying vec4 k;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,v)*k;}';
const FS_BRIGHT = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=(texture2D(t,v+px*vec2(-1.,-1.)).rgb+texture2D(t,v+px*vec2(1.,-1.)).rgb+texture2D(t,v+px*vec2(-1.,1.)).rgb+texture2D(t,v+px).rgb)*.25;float m=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.45,1.,m),1.);}`;
const FS_BLUR = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+px*1.385).rgb+texture2D(t,v-px*1.385).rgb)*.316;c+=(texture2D(t,v+px*3.231).rgb+texture2D(t,v-px*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`;
const FS_FINAL = `precision highp float;varying vec2 v;uniform sampler2D t,b1,b2;uniform float amt;void main(){vec3 c=texture2D(t,v).rgb+texture2D(b1,v).rgb*amt+texture2D(b2,v).rgb*amt*1.15;vec2 q=v-.5;c*=1.-dot(q,q)*.55;gl_FragColor=vec4(c,1.);}`;

// A night city in three depths, drawn once. Each layer repeats sideways.
const CITY = [{ y: 0, h: 340, s: 2 }, { y: 342, h: 340, s: 3.1 }, { y: 684, h: 340, s: 4.3 }]; // texture row, height, texture pixels per arcade pixel
function buildCity() {
  const c = document.createElement('canvas'), W = c.width = 2048; c.height = 1024; const g = c.getContext('2d'); let seed = 11; const r = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (a - b) * (seed / 2147483647); };
  const LOOK = [{ top: '#33217a', bot: '#6a2f8e', rim: '150,130,255', win: .34, a: .5, w: [32, 84], h: [110, 300], cell: [8, 10] }, { top: '#1a1452', bot: '#3c1c70', rim: '110,170,255', win: .36, a: .78, w: [56, 132], h: [80, 280], cell: [11, 14] }, { top: '#0b0a2c', bot: '#1a0e44', rim: '80,215,255', win: .27, a: .95, w: [90, 210], h: [46, 196], cell: [15, 19] }];
  const LIT = ['255,190,100', '255,205,130', '255,190,100', '120,225,255', '255,120,205', '205,215,255'];
  LOOK.forEach((L, i) => { const { y, h } = CITY[i], B = y + h, k = i + 1; g.save(); g.beginPath(); g.rect(0, y, W, h); g.clip();
    const block = (X, T, w) => { const q = g.createLinearGradient(0, T, 0, B); q.addColorStop(0, L.top); q.addColorStop(1, L.bot); g.fillStyle = q; g.fillRect(X, T, w, B - T); const e = g.createLinearGradient(0, T, 0, T + 120); e.addColorStop(0, `rgba(${L.rim},.55)`); e.addColorStop(1, `rgba(${L.rim},0)`); g.fillStyle = e; g.fillRect(X, T, k * .9, 120); g.fillRect(X + w - k * .9, T, k * .9, 120); g.save(); g.shadowColor = `rgb(${L.rim})`; g.shadowBlur = 5 * k; g.fillStyle = `rgba(${L.rim},.75)`; g.fillRect(X, T, w, k); g.restore(); };
    const lamp = (x, y, col) => { g.save(); g.shadowColor = `rgb(${col})`; g.shadowBlur = 6 * k; g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(x, y, 1.3 + i * .8, 0, 7); g.fill(); g.restore(); };
    for (let x = 0; x < W;) { let w = Math.round(r(...L.w)); if (W - x - w < L.w[0]) w = W - x; const H = L.h[0] + (L.h[1] - L.h[0]) * Math.pow(r(), 1.5), T = Math.round(B - H), steps = w > L.w[0] * 1.5 && r() < .55 ? r() < .5 ? 2 : 1 : 0; let X = x, ww = w, TT = T; const tiers = [];
      for (let n = steps; n >= 0; n--) { const top = T + Math.round((H * .16) * n); tiers.push([X + Math.round(w * .14 * (steps - n)), top, w - 2 * Math.round(w * .14 * (steps - n))]); } for (const [a, b, d] of tiers) { block(a, b, d); X = a; TT = b; ww = d; }
      const m = r(); if (m < .36) { const mx = X + ww * r(.3, .7), mh = r(16, 40); g.fillStyle = `rgba(${L.rim},.5)`; g.fillRect(mx - k * .5, TT - mh, k, mh); lamp(mx, TT - mh, '255,80,90'); }
      const [cw, ch] = L.cell, tone = r() < .3 ? LIT[3] : null; for (const [a, b, d] of tiers) { const end = tiers[tiers.length - 1][1]; for (let yy = T + ch; yy < B - ch; yy += ch) { if (yy < b + ch * .7 || a !== tiers[tiers.findIndex(q => yy >= q[1] + ch * .7)]?.[0] && end) continue; const row = r() < .16; for (let xx = a + cw * .7; xx < a + d - cw * .8; xx += cw) if (r() < L.win * (row ? 2 : .85)) { g.fillStyle = `rgba(${tone || LIT[r() * LIT.length | 0]},${(L.a * r(1, .25)).toFixed(2)})`; g.fillRect(xx, yy, cw * .5, ch * .42); } } }
      if (i && r() < .34) { const bar = r() < .5 ? '255,70,170' : '60,225,255'; g.save(); g.shadowColor = `rgb(${bar})`; g.shadowBlur = 14; g.fillStyle = `rgb(${bar})`; g.fillRect(x + w - 8 - 2 * i, Math.max(T + 50, B - 150), 2 + i, Math.min(H - 60, r(40, 90))); g.restore(); }
      x += w; }
    if (i < 2) for (const cx of [[430, 1500], [960, 1830]][i]) { // tower cranes, still building
      const top = B - h * (i ? .93 : .95), arm = i ? 150 : 110, d = i ? 1 : -1, z = i ? 7 : 5; g.strokeStyle = `rgba(${i ? '255,150,80' : '230,130,150'},.75)`; g.lineWidth = i ? 1.6 : 1.2; g.beginPath(); g.moveTo(cx, B); g.lineTo(cx, top); g.moveTo(cx + z, B); g.lineTo(cx + z, top); for (let yy = top; yy < B; yy += z * 1.6) { g.moveTo(cx, yy); g.lineTo(cx + z, yy + z * 1.6); } g.moveTo(cx - d * 38, top); g.lineTo(cx + d * arm, top); g.moveTo(cx - d * 30, top - z); g.lineTo(cx + d * (arm - 14), top - z); for (let q = -30; q < arm - 14; q += z * 1.6) { g.moveTo(cx + d * q, top); g.lineTo(cx + d * (q + z * .8), top - z); g.lineTo(cx + d * (q + z * 1.6), top); } g.moveTo(cx - d * 34, top); g.lineTo(cx + z / 2, top - 26); g.lineTo(cx + d * arm * .7, top - z); g.moveTo(cx + d * arm * .62, top); g.lineTo(cx + d * arm * .62, top + 44); g.stroke(); lamp(cx + z / 2, top - 28, '255,80,90'); lamp(cx + d * arm, top, '255,80,90'); }
    g.restore(); });
  return c;
}

root.createHD = function (canvas, m, roms) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!root.HD_CAPTURE });
  if (!gl) throw new Error('This browser has WebGL turned off, which the HD graphics need.');
  const PAL = kongPalette(roms.proms);
  const tpx = (c, x, y) => { const a = c * 8 + 7 - x, b = 7 - y; return (roms.tiles[a + 0x800] >> b & 1) * 2 + (roms.tiles[a] >> b & 1); };
  const spx = (c, x, y) => { const a = (c & 127) * 16 + 15 - x + (y > 7 ? 0x800 : 0), b = 7 - (y & 7); return (roms.sprites[a + 0x1000] >> b & 1) * 2 + (roms.sprites[a] >> b & 1); };
  const tileColour = (c, r) => (roms.proms[0x200 + r + 32 * ((29 - c) * 32 + r >> 7)] & 15) + m.regs.pal * 16, T = (c, r) => m.vram[(29 - c) * 32 + r];

  // ---------- GL plumbing ----------
  const prog = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); } ['p', 'u', 'c'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const P = { neb: prog(VS_QUAD, FS_NEBULA), bg: prog(VS_QUAD, FS_BG), x2: prog(VS_QUAD, FS_2X), fb: prog(VS_FB, FS_FB), raw: prog(VS_FB, FS_RAW), spr: prog(VS_SPR, FS_SPR), bright: prog(VS_QUAD, FS_BRIGHT), blur: prog(VS_QUAD, FS_BLUR), fin: prog(VS_QUAD, FS_FINAL) };
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  let enabled = 0; const attribs = n => { while (enabled < n) gl.enableVertexAttribArray(enabled++); while (enabled > n) gl.disableVertexAttribArray(--enabled); };
  const full = pr => { gl.useProgram(pr.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); attribs(1); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); };
  const tex = (w, h, filt) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filt); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
  const picture = (c, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); c.width = c.height = 1; return t; }; // keeps the texture, frees the bitmap
  const target = (w, h, filt) => { const t = tex(w, h, filt || gl.LINEAR), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  const into = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : canvas.width, o ? o.h : canvas.height); };
  const bind = (t, n) => { gl.activeTexture(gl.TEXTURE0 + (n || 0)); gl.bindTexture(gl.TEXTURE_2D, t); };

  const atlas = root.buildAtlas(), A = atlas.map, AW = atlas.w, AH = atlas.h, atlasTex = picture(atlas.canvas), cityTex = picture(buildCity(), gl.REPEAT);
  const neb = target(1024, 512); into(neb); full(P.neb); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindTexture(gl.TEXTURE_2D, neb.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const fbPix = new Uint8Array(GW * GH * 4), fb32 = new Uint32Array(fbPix.buffer), fbTex = tex(GW, GH, gl.NEAREST), big = target(GW * 2, GH * 2, gl.NEAREST);

  // ---------- where the game sits on the phone (everything in device pixels; g = { x, y, s }) ----------
  let scene, b1a, b1b, b2a, b2b, view = null;
  function layout(w, h, g) {
    w = Math.max(64, Math.round(w)); h = Math.max(64, Math.round(h));
    if (canvas.width !== w || canvas.height !== h || !scene) {
      canvas.width = w; canvas.height = h; for (const o of [scene, b1a, b1b, b2a, b2b]) if (o) { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }
      scene = target(w, h); b1a = target(w >> 2, h >> 2); b1b = target(w >> 2, h >> 2); b2a = target(w >> 4 || 1, h >> 4 || 1); b2b = target(w >> 4 || 1, h >> 4 || 1);
    }
    const s = g.s; view = { w, h, s, port: h > w, mx: 2 * s / w, my: -2 * s / h, ox: 2 * g.x / w - 1, oy: 1 - 2 * g.y / h, x0: -g.x / s, x1: (w - g.x) / s, y0: -g.y / s, y1: (h - g.y) / s }; old = '';
  }

  // ---------- sprite batch ----------
  const MAXQ = 4096, V = new Float32Array(MAXQ * 32), vb = gl.createBuffer(), ib = gl.createBuffer(); let qn = 0, page = atlasTex, t = 0, shake = 0, shakeX = 0, shakeY = 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, V.byteLength, gl.DYNAMIC_DRAW);
  { const ix = new Uint16Array(MAXQ * 6); for (let i = 0; i < MAXQ; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); }
  function flush() {
    if (!qn) return; const p = P.spr; gl.useProgram(p.p); gl.uniform4f(p.u.m, view.mx, view.my, view.ox + shakeX * view.mx, view.oy + shakeY * view.my); gl.uniform1i(p.u.t, 0); bind(page);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, V.subarray(0, qn * 32)); attribs(3);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 8); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.drawElements(gl.TRIANGLES, qn * 6, gl.UNSIGNED_SHORT, 0); qn = 0;
  }
  const put = (o, x, y, u, v, r, g, b, a) => { V[o] = x; V[o + 1] = y; V[o + 2] = u; V[o + 3] = v; V[o + 4] = r; V[o + 5] = g; V[o + 6] = b; V[o + 7] = a; };
  const room = () => { if (qn >= MAXQ) flush(); return qn++ * 32; };
  // anchor at x,y; scale sx,sy (negative mirrors); rotation; premultiplied tint; a = 0 makes it additive
  function spr(key, x, y, sx = 1, sy = 1, rot = 0, r = 1, g = 1, b = 1, a = 1) {
    const s = A[key], o = room(), c = Math.cos(rot), n = Math.sin(rot), l = -s.ax * sx, q = (s.w - s.ax) * sx, tp = -s.ay * sy, bt = (s.h - s.ay) * sy, u0 = s.x / AW, u1 = (s.x + s.pw) / AW, v0 = s.y / AH, v1 = (s.y + s.ph) / AH;
    put(o, x + l * c - tp * n, y + l * n + tp * c, u0, v0, r, g, b, a); put(o + 8, x + q * c - tp * n, y + q * n + tp * c, u1, v0, r, g, b, a);
    put(o + 16, x + l * c - bt * n, y + l * n + bt * c, u0, v1, r, g, b, a); put(o + 24, x + q * c - bt * n, y + q * n + bt * c, u1, v1, r, g, b, a);
  }
  const add = (key, x, y, sx, sy, rot, c, i) => spr(key, x, y, sx, sy, rot, c[0] * i, c[1] * i, c[2] * i, 0), dark = (x, y, w, h, a) => spr('shade', x, y, w / 16, h / 4, 0, 0, 0, 0, a);
  function rect(x0, y0, x1, y1, tl, tr, bl, br) { const s = A.white, u = (s.x + s.pw / 2) / AW, v = (s.y + s.ph / 2) / AH, o = room(); put(o, x0, y0, u, v, ...tl); put(o + 8, x1, y0, u, v, ...tr); put(o + 16, x0, y1, u, v, ...bl); put(o + 24, x1, y1, u, v, ...br); }
  // pieces of repeating steel: along x from (x0,y0) to (x1,y1) with the pattern shifted by `off`, or down from y0 to y1
  function run(key, x0, y0, x1, y1, off = 0) { const s = A[key], k = s.pw / s.w, n = Math.max(1, Math.ceil((x1 - x0) / 16)); for (let i = 0; i < n; i++) { const a = x0 + i * 16, b = Math.min(x1, a + 16), q = (y1 - y0) / (x1 - x0), ya = y0 + (a - x0) * q - s.ay, yb = y0 + (b - x0) * q - s.ay, p = mod(a - off, 8), u0 = (s.x + (s.ax - 8 + p) * k) / AW, u1 = (s.x + (s.ax - 8 + p + b - a) * k) / AW, v0 = s.y / AH, v1 = (s.y + s.ph) / AH, o = room(); put(o, a, ya, u0, v0, 1, 1, 1, 1); put(o + 8, b, yb, u1, v0, 1, 1, 1, 1); put(o + 16, a, ya + s.h, u0, v1, 1, 1, 1, 1); put(o + 24, b, yb + s.h, u1, v1, 1, 1, 1, 1); } }
  function drop(key, x, y0, y1, w) { const s = A[key], k = s.pw / s.w, hw = w || s.w, u0 = (s.x + (s.ax - hw / 2) * k) / AW, u1 = (s.x + (s.ax + hw / 2) * k) / AW; for (let y = y0; y < y1; y += 16) { const h = Math.min(16, y1 - y), v0 = (s.y + (s.ay - 8) * k) / AH, v1 = (s.y + (s.ay - 8 + h) * k) / AH, o = room(); put(o, x - hw / 2, y, u0, v0, 1, 1, 1, 1); put(o + 8, x + hw / 2, y, u1, v0, 1, 1, 1, 1); put(o + 16, x - hw / 2, y + h, u0, v1, 1, 1, 1, 1); put(o + 24, x + hw / 2, y + h, u1, v1, 1, 1, 1, 1); } }

  const calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches, parts = [];
  const spark = (x, y, vx, vy, life, size, c, g = .008) => { if (parts.length < 500) parts.push({ x, y, vx, vy, l: life, L: life, s: size, c, g }); };
  function burst(x, y, c, n, pow) { for (let i = 0; i < (calm ? n >> 2 : n); i++) { const a = rnd(0, 6.28), v = rnd(.2, 1) * pow; spark(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(14, 40), rnd(.3, .9), Math.random() < .35 ? [1, .95, .8] : c, .03); } }
  const stars = []; for (let i = 0; i < 190; i++) stars.push({ x: Math.random(), y: Math.pow(Math.random(), 1.25), s: [.16, .24, .36][i % 3] * rnd(.7, 1.3), c: [[1, 1, 1], [.7, .85, 1], [1, .8, .6], [.85, .75, 1]][i % 4], p: rnd(0, 7) });

  // ---------- reading the scenery out of tile memory ----------
  let key = '', S = null, old = '';
  const solid = q => q >= 0xF0 && q <= 0xF7 ? q & 7 : q >= 0xD0 && q <= 0xD7 ? q & 7 : q === 0xB0 ? 0 : -1, isLadder = q => q >= 0xC0 && q <= 0xC7 || q >= 0xD1 && q <= 0xD7;
  // tiles the HD scenery replaces; every other tile is lettering and gets smoothed
  const built = q => solid(q) >= 0 || isLadder(q) || q >= 0x50 && q <= 0x67 || q >= 0xB0 && q <= 0xB8 || q >= 0xE0 && q <= 0xE7 || q === 0xFC || q === 0xFD || q === 0xFE || q === 0xFF || q === 0x10;
  function read() {
    const v = m.vram, o = { runs: [], ladders: [], poles: [], braces: [], belts: [], rivets: [], marquee: [], big: [], surf: [], title: v.indexOf(0x9E, 0x40) > 0 && v.indexOf(0x9E, 0x40) < 0x3C0 }, used = new Set(), at = (c, r) => c * 32 + r;
    for (let c = 0; c < 28; c++) { o.surf.push([]); for (let r = 0; r < 32; r++) {
      const q = T(c, r); if (q === 0x10) continue; if (q === 0xB0 && o.title) { o.marquee.push([c, r]); continue; }
      const k = solid(q);
      if (k >= 0 && !used.has(at(c, r))) { // follow this girder to the right, one step up or down at a time
        const tops = []; let x = c, y = r * 8 + k; const blue = q === 0xB0;
        for (;;) { tops.push(y); used.add(at(x, y >> 3)); if (++x > 27) break; let n = -1; for (const d of [0, 1, -1]) { const yy = y + d, tt = T(x, yy >> 3); if ((tt === 0xB0) === blue && (solid(tt) === (yy & 7) || tt === 0xC0 && yy & 7 && T(x, (yy >> 3) + 1) === 0xE0 + (yy & 7)) && !used.has(at(x, yy >> 3))) { n = yy; break; } } if (n < 0) break; y = n; }
        const e = [0]; for (let i = 1; i < tops.length; i++) e.push((tops[i - 1] + tops[i]) / 2); const n = tops.length; e.push(0);
        e[0] = n > 2 ? 2 * e[1] - e[2] : tops[0]; e[n] = n > 2 ? 2 * e[n - 1] - e[n - 2] : tops[n - 1]; if (Math.abs(e[0] - tops[0]) > .6) e[0] = tops[0]; if (Math.abs(e[n] - tops[n - 1]) > .6) e[n] = tops[n - 1];
        if (e[0] > 31) o.runs.push({ c, e }); // the game hides the two stray bits above the tall ladders behind black sprites
      }
      if (q === 0xFC && T(c, r - 1) !== 0xFC) { let n = r; while (n < 32 && T(c, n) === 0xFC) n++; o.poles.push([(c + 1) * 8, r * 8, n * 8]); }
      if (q === 0xFE) o.braces.push([c * 8, r * 8]);
      if (q === 0xB1 && (c === 0 || T(c - 1, r) !== 0xB1)) { let w = 0; while (c + w < 28 && T(c + w, r) === 0xB1) w++; o.belts.push({ c, r, w, off: 0 }); }
      if (q === 0xB7) o.rivets.push([c, r]); if (q === 0x64) o.big.push([c, r]);
    }
    for (let r = 0; r < 32; r++) { const q = T(c, r); if (!isLadder(q)) continue; let y0 = r * 8 + (q < 0xD0 ? q & 7 : 0), y1 = q < 0xD0 ? r * 8 + 8 : r * 8 + (q & 7); while (r < 31 && y1 === r * 8 + 8 && isLadder(T(c, r + 1)) && !(T(c, r + 1) > 0xC0 && T(c, r + 1) < 0xD0)) { r++; const p = T(c, r); y1 = p < 0xD0 ? r * 8 + 8 : r * 8 + (p & 7); } o.ladders.push([c * 8 + 4, y0, y1]); } }
    for (const b of o.belts) for (let i = 0; i < b.w; i++) o.surf[b.c + i].push(b.r * 8, b.r * 8);
    for (const g of o.runs) for (let i = 0; i + 1 < g.e.length; i++) o.surf[g.c + i].push(g.e[i], g.e[i + 1]);
    o.top = o.marquee.reduce((a, q) => Math.min(a, q[1]), 99); o.play = o.runs.length + o.belts.length > 1; return o;
  }
  const floorAt = (x, y) => { const c = clamp(x >> 3, 0, 27), q = S.surf[c], f = (x - c * 8) / 8; let b = 999; for (let i = 0; i < q.length; i += 2) { const h = q[i] + (q[i + 1] - q[i]) * f; if (h > y - 5 && h < b) b = h; } return b; };

  // ---------- the lettering that is left, as coloured pixels ----------
  const shown = new Uint8Array(28 * 32), lift = q => { const l = q[0] * .3 + q[1] * .59 + q[2] * .11, k = l < 78 && l > 6 ? (78 - l) / 130 : 0; return q.map(v => v + (255 - v) * k); }, rgba = c => 0xFF000000 | c[2] << 16 | c[1] << 8 | c[0]; // lifts dark inks so they read over the sky
  const HD = PAL.map(c => rgba(lift(c))), RAW = PAL.map(rgba); let odd = [];
  function lettering() {
    shown.fill(1); const attract = m.ram[7], ready = m.ram[5] === 2; // coin-slot instructions mean nothing on a phone
    for (let r = 4; r < 32; r++) for (let c = 0; c < 28; c++) { if (!(T(c, r) in LETTER) || T(c, r) === 0x10) continue; let e = c, s = ''; for (let k = c; k < 28; k++) { const q = T(k, r); if (!(q in LETTER) || q === 0x10 && (k > 26 || T(k + 1, r) === 0x10)) break; s += LETTER[q]; e = k; } if (ready || /CREDIT/.test(s) || attract && (/COIN|PLAYER/.test(s) || /^\d$/.test(s))) for (let k = c; k <= e; k++) shown[r * 28 + k] = 0; c = e; }
    fb32.fill(0);
    for (let c = 0; c < 28; c++) for (let r = 0; r < 32; r++) { const q = T(c, r); if (built(q) || !shown[r * 28 + c]) continue; const col = tileColour(c, r) * 4; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const p = tpx(q, x, y); if (p && (PAL[col + p][0] | PAL[col + p][1] | PAL[col + p][2]) > 8) fb32[(r * 8 + y) * GW + c * 8 + x] = HD[col + p]; } }
    for (const o of odd) blit(o.raw, o.at, o.fy, o.col, o.x - 8, o.y - 8, HD);
  }
  function blit(code, fx, fy, col, X, Y, P) { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const p = spx(code, fx ? 15 - x : x, fy ? 15 - y : y), a = X + x, b = Y + y; if (p && a >= 0 && a < GW && b >= 0 && b < GH) fb32[b * GW + a] = P[col * 4 + p]; } }
  function original() { // the 1981 picture, pixel for pixel
    for (let c = 0; c < 28; c++) for (let r = 0; r < 32; r++) { const q = T(c, r), col = tileColour(c, r) * 4; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) fb32[(r * 8 + y) * GW + c * 8 + x] = RAW[col + tpx(q, x, y)]; }
    for (let i = 0; i < 0x180; i += 4) { const s = m.spr; if (s[i]) blit(s[i + 1], s[i + 1] & 128, s[i + 2] & 128, (s[i + 2] & 15) + m.regs.pal * 16, s[i] - 24, s[i + 3] - 8, RAW); }
  }
  const upload = () => { bind(fbTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW, GH, gl.RGBA, gl.UNSIGNED_BYTE, fbPix); };
  const fbQuad = (p, src, sh) => { full(p); gl.uniform1i(p.u.t, 0); const X = x => (x + (sh ? shakeX : 0)) * view.mx + view.ox, Y = y => (y + (sh ? shakeY : 0)) * view.my + view.oy; gl.uniform4f(p.u.r, X(0), Y(GH), X(GW), Y(0)); bind(src); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };

  // ---------- moving things ----------
  const slots = [], wheel = new Map(), ape = { pose: '', t: 0, roar: 0 }; let hits = [], boom = 0, wasBoom = 0, swing = { up: true, t: 9 }, death = 0, hx = 0, hy = 0, help = false, rivets = [], flash = 0;
  const FIRE = [1, .5, .14], ICE = [.2, .55, 1], GOLD = [1, .75, .25], PINK = [1, .32, .7];
  function track(i) { // what each sprite slot has been doing lately
    const s = m.spr, x = s[i] - 16, y = s[i + 3], raw = s[i + 1], code = raw & 127; let o = slots[i >> 2] || (slots[i >> 2] = { on: false });
    if (!s[i]) { o.on = false; return null; }
    if (!o.on || Math.abs(x - o.x) > 14 || Math.abs(y - o.y) > 14) Object.assign(o, { on: true, x, y, sx: x, sy: y, code: -1, t: 0, still: 99, steps: 99, roll: 0, climb: 0, sq: undefined });
    const dx = x - o.x, dy = y - o.y; if (code !== o.code) { o.prev = o.code; o.code = code; o.t = 0; o.steps = 0; } else { o.t++; o.steps++; }
    o.still = dx ? 0 : o.still + 1; o.roll += dx; o.climb += dy; o.x = x; o.y = y; o.raw = raw; o.at = raw & 128; o.fy = s[i + 2] & 128; o.col = (s[i + 2] & 15) + m.regs.pal * 16; o.i = i;
    o.sx = Math.abs(x - o.sx) > 4 ? x : o.sx + (x - o.sx) * .55; o.sy = Math.abs(y - o.sy) > 2.5 ? y : o.sy + (y - o.sy) * .4; return o;
  }
  const shade = (x, feet, w, k = .6) => { const f = floorAt(x, feet); if (f > 300 || f - feet > 46) return; const d = f - feet; dark(x, f + .6, w * (1 + d * .016), 3.4, k * (1 - d / 46)); };
  const isHero = c => c <= 6 || c >= 8 && c <= 0x0F || c >= 0x78 && c <= 0x7A;
  function hero(o) {
    const c = o.code, feet = o.sy + 8, f = o.at ? 1 : -1; hx = o.sx; hy = o.sy; add('glow', o.sx, o.sy, 1.7, 1.7, 0, [.3, .42, 1], .34);
    if (c >= 0x78) { if (!death++) { o.face = o.face || f; flash = .12; shake = Math.max(shake, .9); hits.push({ x: o.x, y: o.y, t: 0, c: [1, .3, .2] }); burst(o.x, o.y, [1, .3, .2], 26, 1.7); } const n = death < 7 ? 'h_hurt0' : death < 14 ? 'h_hurt1' : death < 22 ? 'h_hurt2' : 'h_dead'; shade(o.sx, feet, death < 22 ? 13 : 24); spr(n, o.sx, feet, o.face, 1); return; }
    death = 0; o.face = f; const going = o.still < 5 && (o.steps < 11 || c === 1 || c === 2), step = k => mod(Math.floor(f * o.sx * k / 25), k); let n;
    if (c <= 2) n = going ? 'h_run' + step(8) : 'h_st';
    else if (c <= 6) { // on a ladder: rung by rung, then over the edge in three moves, judged by how far he is from the top
      let left = 99; const r = m.ram; for (let i = 0; i < 21; i++) { const q = r[0x315 + i] - 8, d = o.y - q; if (r[0x300 + i] && Math.abs(r[0x300 + i] - 16 - o.x) < 4 && d >= 0 && o.y <= r[0x32A + i] - 6) left = Math.min(left, d); }
      spr(left <= 12 ? 'h_mt' + (left > 8 ? 0 : left > 4 ? 1 : 2) : c === 6 ? 'h_mt2' : 'h_cl' + mod(Math.floor(-o.sy * 4 / 15), 4), o.sx, feet); return;
    }
    else if (c >= 8 && c <= 0x0D) { const up = !(c & 1); if (up !== swing.up) { swing.up = up; swing.t = 0; } else swing.t++; n = (swing.t < 2 ? 'h_hm' : up ? 'h_hu' : 'h_hd') + (going ? step(4) * 2 : 's'); add('glow', o.sx + (up ? 0 : f * 15), up ? o.sy - 16 : o.sy, 1.5, 1.5, 0, GOLD, .5); }
    else n = c === 0x0E ? 'h_jp' : 'h_ld';
    shade(o.sx, feet, 13); spr(n, o.sx, feet, f, 1);
  }
  // The gorilla is built from up to ten sprites. Which ones are there says what he is doing.
  function gorilla() {
    const ps = []; for (let i = 0x08; i < 0x30; i += 4) { const o = slots[i >> 2]; if (o && o.on && o.code >= 0x20 && o.code <= 0x37) ps.push(o); } if (!ps.length) { ape.pose = ''; return; }
    const has = c => ps.find(p => p.code === c), f = ps[0]; let pose, x, feet = -99, n, s = 1; for (const p of ps) feet = Math.max(feet, p.sy + 8);
    const climb = ps.some(p => p.code >= 0x31), grab = has(0x2C), beat = has(0x26);
    if (f.fy) { pose = 'fall'; x = f.sx + 12; } else if (climb) { pose = ape.pose === 'carry' || has(0x31) || slots.some(s => s && s.on && s.code === 0x14) ? 'carry' : 'climb'; let a = 999, b = -99; for (const p of ps) if (p.code !== 0x31) { a = Math.min(a, p.sx); b = Math.max(b, p.sx); } x = (a + b) / 2; }
    else if (grab) { pose = grab.at ? 'grabR' : 'grabL'; x = f.sx + (grab.at ? 16 : -16); } else if (beat) { pose = beat.at ? 'beatL' : 'beatR'; x = f.sx - (beat.at ? 14 : 12); } else if (has(0x2A)) { pose = 'hold'; x = f.sx - 12; } else { pose = 'front'; x = f.sx - 12; }
    if (pose !== ape.pose) { ape.from = ape.pose; ape.pose = pose; ape.t = 0; } else ape.t++; ape.x = x; ape.feet = feet;
    ape.roar = clamp(ape.roar + (has(0x24) ? 1 : -1), 0, 8); const q = ape.t, side = p => p && /[LR]$/.test(p) ? p[4] : '';
    if (pose === 'fall') n = 'a_fa' + (t >> 3 & 1); else if (pose === 'carry' || pose === 'climb') n = (pose === 'carry' ? 'a_cc' : 'a_cl') + mod(Math.round(-feet * 4 / 32), 4);
    else if (pose.startsWith('grab')) { n = 'a_sd' + Math.min(2, q >> 1); s = side(pose) === 'R' ? -1 : 1; } else if (pose.startsWith('beat')) { n = 'a_bt' + Math.min(3, q >> 1); s = side(pose) === 'R' ? 1 : -1; } else if (pose === 'hold') n = 'a_hd' + (q < 4 ? 0 : 1);
    else if (q < 2 && side(ape.from)) { n = ape.from.startsWith('grab') ? 'a_sd0' : 'a_bt0'; s = (side(ape.from) === 'R') === ape.from.startsWith('grab') ? -1 : 1; } else n = ape.roar > 2 ? 'a_ro' + (ape.roar > 5 ? 1 : 0) : 'a_fr' + mod(Math.floor(t / 13), 4);
    add('glow', x, feet - 17, 4, 2.9, 0, [1, .22, .1], ape.roar > 2 ? .3 : .18); if (pose !== 'carry' && pose !== 'climb') shade(x, pose === 'fall' ? feet + 4 : feet, 48, .7); else if (feet < 62) { const a = clamp((feet - 36) / 26, 0, 1); spr(n, x, feet, s, 1, 0, a, a, a, a); if (pose === 'carry') spr('l_cr' + (t >> 3 & 1), x + 15, feet - 16, 1, 1, 0, a, a, a, a); return; } spr(n, x, feet, s, 1); // he fades as he climbs off the top
  }
  const lady = (x, y, face) => { shade(x, y + 8, 13); add('glow', x, y - 2, 1.9, 2, 0, PINK, .3); spr((help ? 'l_ca' : 'l_wo') + (Math.floor(t / (help ? 6 : 14)) & 3), x, y + 8, face, 1); };
  const beltSpeed = (r, c) => sgn(m.ram[r < 14 ? 0x3A3 : r > 20 ? 0x3A6 : c < 10 ? 0x3A4 : 0x3A5]);

  function things() {
    const list = []; for (let i = 0; i < 0x180; i += 4) { const o = track(i); if (o) list.push(o); }
    const by = f => list.filter(f), is = (...c) => o => c.includes(o.code), each = (c, f) => { for (const o of list) if (Array.isArray(c) ? c.includes(o.code) : o.code === c) f(o); }, L = 'ld_' + PAINT[m.regs.pal & 3];
    each(0x46, o => drop(L, o.sx + 1, o.sy - 8, o.sy + 8)); each(0x44, o => spr('lift', o.sx, o.sy - 3)); each(0x45, o => spr('motor', o.sx, o.sy + 8, .95, .95));
    each([0x50, 0x51, 0x52], o => { const b = S.belts.find(b => Math.abs(b.r * 8 + 4 - o.y) < 8 && (b.r !== 16 || (b.c < 10) === (o.x < 112))), a = (wheel.get(o.i) || 0) + (b ? beltSpeed(b.r, b.c) * .2 : 0); wheel.set(o.i, a); spr('wheel', o.sx, o.sy, 1, 1, a); });
    const st = by(is(0x18)); if (st.length) { let x = 0, y = 0; for (const o of st) { x += o.x; y = Math.max(y, o.y); } x /= st.length; dark(x, y + 8.6, 26, 4, .6); for (const [dx, dy] of [[-5, -16], [5, -16], [-5, 0], [5, 0]]) spr('stack', x + dx, y + dy); }
    each(0x49, o => { shade(o.sx, o.sy + 8, 20); spr('drum', o.sx, o.sy + 8); }); each(0x4B, o => { shade(o.sx, o.sy + 4, 17, .5); spr('pie', o.sx, o.sy + 4); });
    for (const [c, n] of [[0x73, 'hat'], [0x74, 'bag'], [0x75, 'parasol']]) each(c, o => { shade(o.sx, o.sy + 8, 13, .5); add('glow', o.sx, o.sy, 1.3, 1.3, 0, PINK, .3 + .1 * Math.sin(t * .08)); spr(n, o.sx, o.sy + 8); });
    gorilla(); each([0x11, 0x12, 0x13], o => lady(o.sx, o.sy, o.at ? -1 : 1)); each(0x14, o => ape.pose === 'carry' && o.sy < 46 || spr('l_cr' + (Math.floor(t / 8) & 1), o.sx, o.sy));
    const head = list.find(is(0x10)); if (head && !list.some(is(0x11, 0x12, 0x13))) lady(head.sx, head.sy + 16, head.at ? -1 : 1);
    each([0x15, 0x19], o => { const b = o.code === 0x19, c = b ? ICE : FIRE; shade(o.sx, o.sy + 6, 13); add('glow', o.sx, o.sy, 1.35, 1.35, 0, c, .36); spr(b ? 'b_b' : 'b_r', o.sx, o.sy + .5, 1, 1, o.roll / 5.5 + (o.still > 4 ? o.climb * .17 : 0)); });
    each([0x16, 0x17, 0x1A, 0x1B], o => { const b = o.code >= 0x1A; add('glow', o.sx, o.sy, 1.4, 1.25, 0, b ? ICE : FIRE, .36); spr((b ? 'b_bs' : 'b_rs') + mod(Math.round(-o.climb * .8), 4), o.sx, o.sy); });
    each([0x3B, 0x3C], o => { const g = o.code === 0x3B ? 0 : 3; o.sq = o.sq === undefined ? g : o.sq + clamp(g - o.sq, -1, 1); shade(o.sx, o.sy + 8, 13); add('glow', o.sx, o.sy, 1.4, 1.3, 0, [.2, .7, 1], .3); spr('spring' + Math.round(o.sq), o.sx, o.sy + 8); });
    each([0x40, 0x41, 0x42, 0x43], o => { const k = 1 + .09 * Math.sin(t * .31) + .06 * Math.sin(t * .73); add('glow', o.sx, o.sy - 2, 4.2 * k, 4.2 * k, 0, FIRE, .42); add('glow', o.sx, o.sy + 2, 1.5 * k, 1.2 * k, 0, GOLD, .34); spr('fire' + (Math.floor(t / 4) & 7), o.sx, o.sy + 10); if (t % 6 === 0) spark(o.sx + rnd(-4, 4), o.sy, rnd(-.14, .14), rnd(-.9, -.4), rnd(34, 70), rnd(.35, .7), FIRE, -.004); });
    each([0x3D, 0x3E, 0x4D, 0x4E], o => { const p = PAL[o.col * 4 + 1], q = PAL[o.col * 4 + 2], blue = p[2] + q[2] > p[0] + q[0], c = blue ? ICE : FIRE, k = 1 + .07 * Math.sin(t * .4 + o.i); add('glow', o.sx, o.sy, 2.6 * k, 2.6 * k, 0, c, .55); add('glow', o.sx, floorAt(o.sx, o.sy + 6), 1.9, .4, 0, c, .5); spr((blue ? 'fbb' : 'fb') + (Math.floor(t / 4 + o.i) & 7), o.sx, o.sy + 2, o.at ? 1 : -1, 1); if ((t + o.i) % 9 === 0) spark(o.sx + rnd(-3, 3), o.sy - 4, rnd(-.1, .1), rnd(-.5, -.2), rnd(16, 34), rnd(.3, .5), c, -.004); });
    const men = by(o => isHero(o.code)), armed = men.some(o => o.code >= 8 && o.code <= 0x0D); if (!men.some(o => o.code >= 0x78)) death = 0;
    each([0x1E, 0x1F], o => { if (armed && Math.abs(o.x - hx) < 24 && Math.abs(o.y - hy) < 24) return; const y = o.sy + Math.sin(t * .07 + o.i) * .6; add('glow', o.sx, y, 1.5, 1.5, 0, GOLD, .42 + .12 * Math.sin(t * .1)); spr('hammer', o.sx, y); });
    for (const o of men) hero(o);
    each(0x76, o => { const k = 1 + .06 * Math.max(0, Math.sin(t * .16)); add('glow', o.sx, o.sy, 2.4 * k, 2.4 * k, 0, PINK, .6); spr('heart', o.sx, o.sy, k, k); }); each(0x77, o => { add('glow', o.sx, o.sy, 2, 2, 0, PINK, .25); spr('heart2', o.sx, o.sy); });
    each(0x39, o => { add('glow', o.sx, o.sy, .9, .9, 0, GOLD, .6); if (t % 3 === 0) spark(o.sx, o.sy, rnd(-.7, .7), rnd(-1, -.2), rnd(8, 20), rnd(.3, .6), GOLD, .03); });
    // a hit shows once from the moment the game reports it
    each([0x60, 0x61, 0x62, 0x63], o => { if (hits.some(h => Math.abs(h.x - o.x) + Math.abs(h.y - o.y) < 12)) return; hits.push({ x: o.x, y: o.y, t: 0, c: FIRE }); burst(o.x, o.y, FIRE, 46, 2.5); shake = Math.max(shake, .8); flash = Math.max(flash, .05); });
    const still = by(o => o.code >= 0x60 && o.code <= 0x63);
    hits = hits.filter(h => { const k = h.t++; if (k < 18) { const q = 1 - k / 18; add('glow', h.x, h.y, 1.3 + k * .2, 1.3 + k * .2, 0, h.c, q); add('spark', h.x, h.y, 5 * q, 5 * q, 0, [1, .92, .78], q * .9); add('ring', h.x, h.y, .4 + k * .17, .4 + k * .17, 0, [.75, .88, 1], q * .8); } return k < 18 || still.some(o => Math.abs(h.x - o.x) + Math.abs(h.y - o.y) < 12); });
    each(Object.keys(POPUP).map(Number), o => { if (!o.t) burst(o.x, o.y, GOLD, 10, .9); const k = o.t < 7 ? 1.35 - .05 * o.t : 1; spr(POPUP[o.code], o.x, o.y - Math.min(6, o.t * .12), k, k); }); each(0x72, o => spr('cursor', o.x, o.y));
    // rivets pop with a spark as he runs over them
    const now = S.rivets.map(r => r.join()); for (const r of rivets) if (S.play && now.length && now.length === rivets.length - 1 && !now.includes(r)) { const [c, q] = r.split(','); burst(c * 8 + 4, q * 8 + 2, GOLD, 22, 1.4); } rivets = now;
    // heavy landings: a thump of the camera and sparks from under his feet
    const b = m.regs.bits[2]; if (b && !wasBoom) { shake = Math.max(shake, 1.3); if (ape.pose === 'front' || ape.pose === 'fall') for (let i = 0; i < (calm ? 6 : 26); i++) { const s = i & 1 ? 1 : -1; spark(ape.x + s * rnd(8, 22), ape.feet - 1, s * rnd(.3, 1.5), rnd(-.9, -.1), rnd(12, 32), rnd(.3, .8), i % 3 ? FIRE : [.8, .85, 1], .035); } } wasBoom = b;
    const known = c => isHero(c) || c >= 0x10 && c <= 0x37 || c >= 0x39 && c <= 0x46 || c === 0x49 || c === 0x4B || c === 0x4D || c === 0x4E || c >= 0x50 && c <= 0x52 || c >= 0x60 && c <= 0x63 || c >= 0x70 && c <= 0x7F; odd = by(o => !known(o.code));
  }

  // ---------- sky, city, steel ----------
  function sky() {
    const v = view, line = v.port ? GH : v.y1, pw = 1 - (line - v.y0) / (v.y1 - v.y0), p = P.bg; full(p); bind(neb.t); gl.uniform1i(p.u.t, 0); gl.uniform4f(p.u.o, calm ? .1 : .1 + t * .000012, Math.min(1, v.w / v.h * .5), 1, 0); gl.uniform1f(p.u.w, pw); gl.uniform1f(p.u.flash, flash); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); page = atlasTex;
    for (const s of stars) add('spark', v.x0 + s.x * (v.x1 - v.x0), v.y0 + s.y * (line - v.y0), s.s, s.s, 0, s.c, (.5 + .4 * Math.sin(t * .05 + s.p)) * (1 - s.y * .5)); flush();
    page = cityTex; const big = v.port ? 1 : Math.max(1, (v.y1 - v.y0) / 300); CITY.forEach((c, i) => { const k = c.s / big, h = c.h / k, drift = 260 + i * 410, u0 = (v.x0 * k + drift) / 2048, u1 = (v.x1 * k + drift) / 2048, a = [.62, .72, .86][i], w0 = (c.y + 1) / 1024, w1 = (c.y + c.h - 1) / 1024; let o = room(); const q = [a, a, a, a];
      put(o, v.x0 - 4, line - h, u0, w0, ...q); put(o + 8, v.x1 + 4, line - h, u1, w0, ...q); put(o + 16, v.x0 - 4, line, u0, w1, ...q); put(o + 24, v.x1 + 4, line, u1, w1, ...q);
      if (v.port) { const z = [0, 0, 0, 0], d = [a * .3, a * .3, a * .38, a * .3]; o = room(); put(o, v.x0 - 4, line, u0, w1, ...d); put(o + 8, v.x1 + 4, line, u1, w1, ...d); put(o + 16, v.x0 - 4, line + h * .8, u0, w0, ...z); put(o + 24, v.x1 + 4, line + h * .8, u1, w0, ...z); } }); flush(); page = atlasTex;
    const d = [.01, .012, .045].map(x => x * .5), n = [0, 0, 0, 0], a = S.play ? .5 : .34, mid = [...d.map(x => x * a * 2), a], e = clamp(-v.x0, 0, 60); // the playfield itself is calmer than the city around it
    for (const [x0, x1, l, q] of [[-e, 0, n, mid], [0, GW, mid, mid], [GW, GW + e, mid, n]]) if (x1 > x0) { if (v.port) { rect(x0, -30, x1, 30, n, n, l, q); rect(x0, 30, x1, GH, l, q, l, q); } else rect(x0, v.y0, x1, v.y1, l, q, l, q); }
  }
  const inks = col => { const n = [0, 0, 0, 0]; for (let i = 0; i < 64; i++) n[tpx(0xB0, i & 7, i >> 3)]++; const o = [1, 2, 3].filter(p => n[p] && PAL[col * 4 + p].some(v => v > 30)).sort((a, b) => n[b] - n[a]).map(p => PAL[col * 4 + p].map(v => v / 255)); return [o[0] || [1, 1, 1], o[1] || o[0] || [1, 1, 1]]; }; // a steel tile's main and edge colours
  function steel() {
    const pal = m.regs.pal & 3, G = 'g_' + PAINT[pal], L = 'ld_' + PAINT[pal];
    for (const [x, y] of S.braces) { const s = A.brace, k = s.pw / s.w, o = room(), u0 = (s.x + (s.ax - 8) * k) / AW, v0 = (s.y + (s.ay - 8) * k) / AH, du = 8 * k / AW, dv = 8 * k / AH; put(o, x, y, u0, v0, 1, 1, 1, 1); put(o + 8, x + 8, y, u0 + du, v0, 1, 1, 1, 1); put(o + 16, x, y + 8, u0, v0 + dv, 1, 1, 1, 1); put(o + 24, x + 8, y + 8, u0 + du, v0 + dv, 1, 1, 1, 1); }
    for (const [x, a, b] of S.poles) drop(pal === 3 ? 'pole' : 'cable', x, a, b); for (const [x, a, b] of S.ladders) drop(L, x, a, b);
    for (const r of S.runs) for (let i = 0, last = r.e.length - 1; i < last;) { const d = r.e[i + 1] - r.e[i]; let j = i + 1; while (j < last && Math.abs(r.e[j + 1] - r.e[j] - d) < .01) j++; run(G, (r.c + i) * 8, r.e[i], (r.c + j) * 8, r.e[j]); i = j; }
    for (const b of S.belts) { b.off = mod(b.off + beltSpeed(b.r, b.c), 8); run('belt', b.c * 8, b.r * 8, (b.c + b.w) * 8, b.r * 8, b.off); }
    for (const [c, r] of S.rivets) { add('glow', c * 8 + 4, r * 8 + 4, 1.1, 1.1, 0, GOLD, .35 + .12 * Math.sin(t * .09 + c)); spr('rivet', c * 8 + 4, r * 8); }
    for (const [c, r] of S.marquee) { const [lo, hi] = inks(tileColour(c, r)), q = mod(r - S.top, 7) / 4, k = .96 + .04 * Math.sin(t * .05 - c * .25), C = lo.map((v, i) => Math.min(1, (hi[i] + (v * 1.25 + .12 - hi[i]) * q) * k)); add('glow', c * 8 + 4, r * 8 + 4, 1.1, 1.1, 0, lo, .3); spr('bulb', c * 8 + 4, r * 8 + 4, 1, 1, 0, C[0], C[1], C[2], 1); }
    for (const [c, r] of S.big) { const x = c * 8 + 24, y = r * 8 + 8; add('glow', x, y - 16, 4, 2.9, 0, [1, .22, .1], .3); spr('a_ro0', x, y, .93, .93); }
    for (let i = 0x40; i < 0x3C0; i++) if (m.vram[i] === 0xFF) spr('h_st', (29 - (i >> 5)) * 8 + 4, (i & 31) * 8 + 8, .66, .66); // lives
  }

  function draw(opts) {
    if (!view) return; t++; gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    if (opts && opts.classic) { original(); old = ''; upload(); into(null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); fbQuad(P.raw, fbTex); return; }
    let k = m.regs.pal + '/' + m.ram[0x227] + '/'; for (let i = 0x40; i < 0x3C0; i++) { const q = m.vram[i]; if (q !== 0x10 && (built(q) || q === 0x9E)) k += String.fromCharCode(i, q); }
    if (k !== key) { const was = S ? S.belts : []; key = k; S = read(); S.belts.forEach((b, i) => { if (was[i]) b.off = was[i].off; }); }
    help = false; for (let i = 0x40; i < 0x3C0 && !help; i++) help = m.vram[i] === 0xDD || m.vram[i] === 0xED;
    shake *= .88; if (shake < .02) shake = 0; shakeX = calm ? 0 : rnd(-1, 1) * shake; shakeY = calm ? 0 : rnd(-1, 1) * shake; flash *= .86;
    into(scene); sky(); steel();
    const posts = -view.x0 > EDGE + 2; if (posts) { flush(); gl.enable(gl.SCISSOR_TEST); const x = (1 + view.ox - EDGE * view.mx) / 2 * view.w; gl.scissor(Math.round(x), 0, Math.round((GW + 2 * EDGE) * view.s), view.h); }
    things(); flush(); gl.disable(gl.SCISSOR_TEST);
    const sig = String.fromCharCode(...m.vram.subarray(0x40, 0x3C0), m.regs.pal, m.ram[5], m.ram[7]); // text last, and only rebuilt when it changes
    if (sig !== old || odd.length) { old = odd.length ? '' : sig; gl.disable(gl.BLEND); lettering(); upload(); into(big); full(P.x2); bind(fbTex); gl.uniform1i(P.x2.u.t, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); into(scene); gl.enable(gl.BLEND); }
    gl.useProgram(P.fb.p); gl.uniform1f(P.fb.u.soft, Math.min(.3, .42 / view.s)); fbQuad(P.fb, big.t, true);
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if (--p.l <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } p.x += p.vx; p.y += p.vy; p.vx *= .955; p.vy = p.vy * .955 + p.g; const q = p.l / p.L; add('spark', p.x, p.y, p.s * (.5 + q), p.s * (.5 + q), 0, p.c, q * 1.05); }
    if (posts && S.play) for (const x of [-EDGE, GW + EDGE]) { const c = m.regs.pal === 1 ? [1, .45, .1] : m.regs.pal === 3 ? [.2, .4, 1] : [1, .16, .36], a = [...c.map(v => v * .9), .9], h = [1, .95, .9, 1], z = [0, 0, 0, 0]; for (const [w, q] of [[.55, a], [.18, h]]) { rect(x - w, 6, x + w, 60, z, z, q, q); rect(x - w, 60, x + w, view.port ? GH : view.y1, q, q, q, q); } } // neon posts hold the sides of the tower
    flush(); gl.disable(gl.BLEND);

    // ---------- bloom ----------
    const pass = (p, src, dst, x, y) => { into(dst); full(p); bind(src.t); gl.uniform1i(p.u.t, 0); gl.uniform2f(p.u.px, x, y); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    pass(P.bright, scene, b1a, 1 / scene.w, 1 / scene.h); pass(P.blur, b1a, b1b, 1 / b1a.w, 0); pass(P.blur, b1b, b1a, 0, 1 / b1a.h);
    pass(P.blur, b1a, b2a, 1.5 / b1a.w, 0); pass(P.blur, b2a, b2b, 1 / b2a.w, 0); pass(P.blur, b2b, b2a, 0, 1 / b2a.h);
    into(null); full(P.fin); bind(scene.t, 0); bind(b1a.t, 1); bind(b2a.t, 2); gl.uniform1i(P.fin.u.t, 0); gl.uniform1i(P.fin.u.b1, 1); gl.uniform1i(P.fin.u.b2, 2); gl.uniform1f(P.fin.u.amt, .36); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.activeTexture(gl.TEXTURE0);
  }
  return { layout, draw, lost: () => gl.isContextLost(), get scene() { return S; }, get odd() { return odd; }, slots };
};
})(typeof self !== 'undefined' ? self : globalThis);
