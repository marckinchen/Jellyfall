// WebGL2 renderer: painted sky and lake, lit cards, lanterns and sparks, bloom.
(function (root) {
'use strict';

// ---------------------------------------------------------------- skies
// Each journey stop. Colours are 0..1. orb: [x, height, size]. Mixed smoothly when travelling.
const h3 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const SKIES = [
  { name: 'Golden Hour',     c: ['#ffb25e', '#c6567a', '#2a2266'], glow: ['#ff9238', .8], orb: [.06, .075, .062], sun: 1, orbC: '#ffd890', stars: .25, cloud: .55, cloudC: '#ff8f6b', far: '#8a4a72', near: '#1b1236', water: ['#d98a72', .9], mist: .6, aurA: '#ffb060', aurB: '#ff6090' },
  { name: 'Moonrise',        c: ['#5f8fc4', '#274a92', '#0a1236'], glow: ['#8fb8ff', .5], orb: [-.07, .17, .1], moon: 1, orbC: '#fff0cf', stars: .8, cloud: .3, cloudC: '#8fb2e8', far: '#35568f', near: '#08112c', water: ['#6f9bd0', .85], mist: .7, aurA: '#80c0ff', aurB: '#a0a0ff' },
  { name: 'Aurora Bay',      c: ['#1f7a7a', '#103a5c', '#070b26'], glow: ['#3fe0b0', .45], orb: [.1, .3, .03], moon: 1, orbC: '#e8fff4', stars: 1, aur: 1, aurA: '#36f0a0', aurB: '#9a5cff', far: '#164e5c', near: '#041018', water: ['#6fd0c0', .9], mist: .4, cloudC: '#40a0a0' },
  { name: 'Violet Nebula',   c: ['#7a3fa8', '#35237c', '#0b0826'], glow: ['#ff7ac0', .2], orb: [0, .2, .05], orbC: '#ffd0f0', stars: 1, neb: 1, nebA: '#ff5ca8', nebB: '#4a7cff', far: '#4a2f86', near: '#0c0722', water: ['#a080e0', .9], mist: .5, cloudC: '#a060c0', aurA: '#ff80c0', aurB: '#6080ff' },
  { name: 'Ember Peaks',     c: ['#ff6a2c', '#7a1f38', '#16081c'], glow: ['#ff5a1c', 1.1], orb: [-.1, .05, .05], sun: .5, orbC: '#ffb070', stars: .5, cloud: .8, cloudC: '#d0402c', far: '#6a2030', near: '#12050c', water: ['#d0604a', .85], mist: .8, neb: .25, nebA: '#ff6030', nebB: '#802050', aurA: '#ff8040', aurB: '#ff3060' },
  { name: 'Frozen Halo',     c: ['#a8dcf0', '#4a8cc0', '#122a5c'], glow: ['#a8d8f4', .3], orb: [.05, .22, .05], moon: 1, halo: 1, orbC: '#ffeccb', stars: .5, cloud: .35, cloudC: '#d0ecff', aur: .3, aurA: '#80f0ff', aurB: '#80a0ff', far: '#7ab4d4', near: '#16385c', water: ['#b0dcee', .9], mist: 1 },
  { name: 'Rose Dawn',       c: ['#ffd2a0', '#f08aa8', '#6a5cb0'], glow: ['#ffb070', .6], orb: [-.05, .06, .075], sun: 1, orbC: '#fff0c8', stars: .1, cloud: 1, cloudC: '#ffb0b8', far: '#b070a0', near: '#3c2358', water: ['#f0b0b0', .95], mist: 1, aurA: '#ffc0a0', aurB: '#ff90c0' },
  { name: 'The Eclipse',     c: ['#b8683a', '#1e2a4c', '#04050f'], glow: ['#ff9c48', .4], orb: [0, .2, .085], ecl: 1, orbC: '#ffcf88', stars: 1, neb: .35, nebA: '#3a6090', nebB: '#a06040', aur: .25, aurA: '#ffc070', aurB: '#406090', far: '#3a3550', near: '#05050f', water: ['#c09070', .85], mist: .5, cloudC: '#a06040' },
];
function pack(s) {
  const o = [], v = (h, a) => o.push(...h3(h || '#000000'), a || 0);
  v(s.c[0], s.aur); v(s.c[1], s.neb); v(s.c[2], s.cloud); v(s.glow[0], s.glow[1]);
  o.push(...s.orb, s.halo || 0, s.sun || 0, s.moon || 0, s.ecl || 0, s.stars || 0);
  v(s.orbC, s.mist); v(s.aurA); v(s.aurB); v(s.nebA); v(s.nebB); v(s.cloudC); v(s.far); v(s.near); v(s.water[0], s.water[1]);
  return new Float32Array(o);
}
const PACKED = SKIES.map(pack), NP = PACKED[0].length / 4;

// ---------------------------------------------------------------- shaders
const QUAD = `#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 uv;out vec4 o;`;

const SKY = HEAD + `
uniform vec4 S[${NP}];uniform vec2 R;uniform float H,T,heat,dim;uniform sampler2D N;
float n1(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return texture(N,(i+f+.5)/256.).r;}
float fbm(vec2 p){return n1(p)*.5+n1(p*2.03+17.)*.27+n1(p*4.1+41.)*.15+n1(p*8.3+7.)*.08;}
float ridge(float x,float s,float f){return fbm(vec2(x*f+s,s*3.1));}
vec3 heaven(vec2 p){
  float y=max(p.y,0.);
  vec3 c=mix(S[0].rgb,S[1].rgb,smoothstep(0.,.36,y));c=mix(c,S[2].rgb,smoothstep(.22,.95,y));
  vec2 q=p-S[4].xy;float d=length(q),r=S[4].z;
  // milky clouds of colour
  if(S[1].a>.01){
    vec2 w=vec2(p.x*.8+p.y*.7,p.y*.9-p.x*.6)*2.2;
    float a=fbm(w*1.3+T*.006),b=fbm(w*2.6+a*2.2-T*.008),e=fbm(w*1.9+9.+b*1.6);
    float band=exp(-pow((p.x*.55+(p.y-.42))*2.3,2.));
    vec3 g=S[9].rgb*pow(b,2.2)*2.1+S[10].rgb*pow(e,2.)*1.7;
    c+=g*band*S[1].a*smoothstep(.0,.25,y)*(.75+.5*heat);c*=1.-.35*S[1].a*band*smoothstep(.55,.8,a);
  }
  // aurora curtains
  float au=S[0].a+heat*.55;
  if(au>.01)for(int i=0;i<3;i++){
    float k=float(i),x=p.x*(1.5+k*.5)+k*3.7;
    float base=.2+k*.13+.1*sin(x*1.7+T*.07+k)+.09*(n1(vec2(x*1.4+T*.05,k*9.))-.5);
    float u=y-base,fold=n1(vec2(x*7.+sin(x*3.+T*.1)*1.2,T*.09+k*5.)),ray=.45+.55*n1(vec2(x*26.+fold*3.,T*.22+k));
    float a=smoothstep(-.035,.02,u)*exp(-max(u,0.)*(4.6-fold*2.2))*ray*(.35+fold);
    c+=mix(S[7].rgb,S[8].rgb,clamp(u*2.6+.1*k,0.,1.))*a*au*.62;
  }
  // glow along the horizon
  float gl=S[3].a*(1.+heat*.5);
  c+=S[3].rgb*gl*(.5*exp(-y*9.)*exp(-pow(p.x-S[4].x,2.)*1.6)+.38*exp(-d*5.));
  // soft lit cloud bars
  if(S[2].a>.01){
    float a=fbm(vec2(p.x*1.6+T*.008,y*9.)),b=fbm(vec2(p.x*4.+T*.014,y*22.+a*3.));
    float m=smoothstep(.46,.74,a*.7+b*.36)*exp(-pow((y-.24)*3.6,2.))*S[2].a;
    c=mix(c,S[11].rgb*(.75+.7*exp(-d*3.2))+S[6].rgb*.35*exp(-d*7.),m*.72);
  }
  // sun, moon, eclipse
  float e=.0035,disc=1.-smoothstep(r-e,r+e,d);
  c+=S[6].rgb*(S[5].x*(disc*1.5+.55*exp(-max(d-r,0.)*15.))+S[5].y*(.26*exp(-max(d-r,0.)*11.)));
  if(S[5].y>.01){vec2 m=q/r;float crater=.72+.5*fbm(m*2.3+5.)-.28*smoothstep(.45,.7,fbm(m*1.4+2.)),lim=sqrt(max(0.,1.-dot(m,m)));
    c=mix(c,S[6].rgb*crater*(.72+.45*lim)*1.12,disc*S[5].y);}
  if(S[4].w>.01){float h=exp(-pow((d-.17)*60.,2.))*.26+exp(-pow((d-.17)*16.,2.))*.12+.3*exp(-pow((abs(q.x)-.17)*26.,2.)-pow(q.y*26.,2.));c+=S[6].rgb*h*S[4].w;}
  if(S[5].z>.01){float an=atan(q.y,q.x),co=exp(-max(d-r,0.)*12.)*(.55+.75*n1(vec2(an*3.+9.,T*.05)))+.5*exp(-max(d-r,0.)*4.);
    vec3 k=mix(c+S[6].rgb*co*.9+S[6].rgb*1.5*exp(-pow((d-r)*150.,2.)),vec3(.012,.012,.03),disc);c=mix(c,k,S[5].z);}
  return c;
}
vec3 land(vec2 p,out float cover){
  vec3 c=heaven(p);cover=0.;float y=p.y;vec3 hz=S[0].rgb*.75+S[3].rgb*.22*S[3].a;
  for(int i=0;i<3;i++){
    float k=float(i),amp=.155-.045*k;
    float h=amp*(.28+1.05*pow(ridge(p.x+k*.3,7.+k*13.,2.6+k*1.5),1.5));
    if(i==2)h+=.012*n1(vec2(p.x*120.,3.))+.007*n1(vec2(p.x*260.,8.));
    float a=1.-smoothstep(h-.0022,h+.0022,y);
    vec3 m=mix(S[12].rgb,S[13].rgb,k*.5);
    m=mix(m,hz,(1.-k*.42)*.5*exp(-y*26./(1.+k))*(.4+S[6].a));
    c=mix(c,m,a);cover=max(cover,a);
  }
  c=mix(c,hz*1.05,S[6].a*.55*exp(-y*34.)*(.7+.6*n1(vec2(p.x*5.-T*.03,2.))));
  return c;
}
void main(){
  float sh=(1.-H)*R.y;vec2 f=uv*R,p=vec2((f.x-.5*R.x)/sh,(f.y-H*R.y)/sh);vec3 c;float cv;
  if(p.y>=0.)c=land(p,cv);
  else{
    float w=-p.y,z=1./(w*2.4+.03);
    float a=n1(vec2(p.x*z*2.6+T*.12,z*5.+T*.55)),b=n1(vec2(p.x*z*6.-T*.2,z*11.+T*.9));
    float rip=(a-.5)*.7+(b-.5)*.45;
    vec2 q=vec2(p.x+rip*w*.34,w*1.02+rip*w*.5);
    c=land(q,cv);
    c=mix(c,c*S[14].rgb*1.25,.55)*mix(.92,.42,smoothstep(0.,.5,w));
    float path=exp(-pow((p.x-S[4].x)/(.035+w*.42),2.));
    float gl=smoothstep(.56,.86,a*.55+b*.55)*path*(S[5].x*1.3+S[5].y*.8+S[5].z*.9);
    c+=S[6].rgb*gl*.95*exp(-w*2.2);
    c+=(S[3].rgb*.5+S[7].rgb*.3)*heat*.3*smoothstep(.6,.9,a)*exp(-w*3.);
    c*=S[14].a;
  }
  float mx=max(c.r,max(c.g,c.b));if(mx>.8)c*=(.8+.34*(1.-exp(-(mx-.8)*.95)))/mx;
  // settle the sky behind the table so the cards read first
  float up=smoothstep(H+.06,H+.4,uv.y);
  c*=mix(1.,dim,up*.9);
  c*=1.-.3*pow(abs(uv.x-.5)*2.,3.);
  o=vec4(c,1);
}`;

const CARD_V = `#version 300 es
layout(location=0)in vec2 g;layout(location=1)in vec4 a;layout(location=2)in vec4 b;layout(location=3)in vec4 c;layout(location=4)in vec4 d;
uniform vec2 R,K;out vec2 p;out vec3 n,tx,ty;out vec2 sp;flat out vec4 C,D;out float lift;
void main(){
  C=c;D=d;float grow=c.y>.5&&c.y<1.5?d.x:c.y>3.5?d.x:0.;
  vec2 hs=K*.5+grow;p=g*hs*2.;vec2 q=g*2.;
  float cz=-b.w*(q.x*q.x*.7+q.y*q.y*.3);vec3 P=vec3(p,cz);
  vec3 nn=normalize(vec3(b.w*q.x*1.4/hs.x,b.w*q.y*.6/hs.y,1.)),X=vec3(1,0,0),Y=vec3(0,1,0);
  float cy=cos(b.y),sy=sin(b.y),cx=cos(b.x),sx=sin(b.x),c1=cos(b.z),s1=sin(b.z);
  mat3 ry=mat3(cy,0,-sy,0,1,0,sy,0,cy),rx=mat3(1,0,0,0,cx,sx,0,-sx,cx),rz=mat3(c1,s1,0,-s1,c1,0,0,0,1);
  mat3 M=rz*rx*ry;P=M*P;n=M*nn;tx=M*X;ty=M*Y;
  float s=a.w*900./(900.-P.z);vec2 w=a.xy+P.xy*s;sp=w;lift=a.z;
  gl_Position=vec4(w/R*vec2(2,-2)+vec2(-1,1),0,1);
}`;
// c: cell, kind(0 card 1 shadow 2 slot 4 aura), gilded, glass   d: blur or flash, alpha, tint index, hue
const CARD_F = `#version 300 es
precision highp float;precision highp sampler2D;
in vec2 p;in vec3 n,tx,ty;in vec2 sp;flat in vec4 C,D;in float lift;out vec4 o;
uniform sampler2D A,B;uniform vec2 K,G,Q;uniform vec3 L,foil,amb,key;uniform float T,glowD,rad,PX;
float box(vec2 q,vec2 h,float r){q=abs(q)-h+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec2 cell(float id,vec2 u){vec2 g=vec2(mod(id,G.x),floor(id/G.x));return(g+Q+u*(1.-2.*Q))/G;}
vec3 metal(vec3 N,vec2 at){
  float e=dot(N.xy,vec2(.75,-1.1))*2.6+(at.x*.9+at.y*1.1)*.0062-T*.16+dot(L.xy-at,vec2(.0016,-.0011));
  float s=.5+.5*sin(e*3.1),t=.5+.5*sin(e*7.3+1.3);
  vec3 H=normalize(normalize(vec3(L.xy-at,L.z))+vec3(0,0,1));H.y=-H.y;float sp=pow(max(dot(N,normalize(vec3(H.x,-H.y,H.z))),0.),42.);
  return foil*(.5+.62*pow(s,2.)+.16*t)+mix(foil,vec3(1.,.93,.78),.6)*(pow(s,18.)*.42+sp*1.15)+foil*amb*.12;
}
void main(){
  float kind=C.y;
  if(kind>.5&&kind<1.5){float d=box(p,K*.5,rad);float s=1.-smoothstep(-D.x*.9,D.x*.95,d);o=vec4(vec3(.01,.008,.03)*0.,s*s*D.y);return;}
  if(kind>3.5){float d=box(p,K*.5,rad);float s=exp(-max(d,0.)/(D.x*.3))*smoothstep(D.x,D.x*.5,d);o=vec4(mix(key,foil*1.25,.75)*s*D.y*(.85+.15*sin(T*4.)),0.);return;}
  float d=box(p,K*.5,rad),fw=max(fwidth(d),.001),al=clamp(.5-d/fw,0.,1.);if(al<=0.)discard;
  if(kind>1.5){ // empty place
    float e=1.-smoothstep(.0,1.3,abs(d+1.4)-.35),in_=smoothstep(0.,-14.,d);
    vec3 m=C.x>=0.?texture(A,cell(C.x,p/K+.5)).rgb:vec3(0);
    float w=e*.5+m.r*.42+D.x*.25;o=vec4(mix(vec3(1),foil,.35)*w*al*D.y,(.26*(1.-in_*.35))*al*D.y);o.rgb*=.8;return;
  }
  bool bk=n.z<0.;vec2 u=p/K+.5;if(bk)u.x=1.-u.x;
  float id=bk?${52}.:C.x;vec2 tc=cell(id,u);
  vec3 col=texture(A,tc).rgb,m=texture(B,tc).rgb;
  if(bk&&C.w>.01){vec2 t2=cell(C.x,u);vec3 f=texture(A,t2).rgb;col=mix(col,f*vec3(.66,.74,1.02),C.w*.86);m=mix(m,texture(B,t2).rgb,C.w);}
  vec2 px=1./vec2(textureSize(B,0));px*=1.4;
  float hx=texture(B,tc+vec2(px.x,0)).r-texture(B,tc-vec2(px.x,0)).r,hy=texture(B,tc+vec2(0,px.y)).r-texture(B,tc-vec2(0,px.y)).r;
  vec3 N0=bk?-n:n,X=bk?-tx:tx,N=normalize(N0-X*hx*1.5-ty*hy*1.5);
  vec3 ld=vec3(L.xy-sp,L.z);ld.z=max(ld.z,1.);vec3 l=normalize(ld);
  float df=clamp(dot(N,l),0.,1.),dn=clamp(dot(normalize(N0),l),0.,1.);
  vec3 H=normalize(l+vec3(0,0,1));float nh=max(dot(N,H),0.);
  // paper
  vec3 c=col*(mix(vec3(.82),amb,.13)+.2*df*key)*(1.-.0*lift);
  float sheen=pow(max(dot(normalize(N0),H),0.),30.);c+=key*sheen*.05*col;
  // gem: wet highlight, coloured inner light
  float gm=m.b;vec3 gc=col*(.86+.42*df)+key*(pow(nh,70.)*1.1+pow(nh,12.)*.12)*(.1+.9*smoothstep(.02,.2,1.-N.z))+col*pow(1.-max(N.z,0.),2.)*.55;
  gc+=col*glowD*(.24+.1*sin(T*1.7+sp.x*.02));
  c=mix(c,gc,gm);
  // gold foil, and whole gilded cards
  vec3 mt=metal(N,sp);float ao=.72+.28*smoothstep(.1,.5,m.r);
  c=mix(c,mt*ao,m.g);
  if(C.z>.01&&!bk){float paper=(1.-m.g)*(1.-gm);vec3 N2=normalize(N0+.035*vec3(sin(u.y*23.+u.x*9.),cos(u.x*17.+u.y*5.),0));c=mix(c,metal(N2,sp*1.3)*mix(vec3(1),col,.55)*1.05,paper*C.z*.92*smoothstep(.35,.7,dot(col,vec3(.4))+glowD));}
  // cut edge: gilt, lit from above
  float ed=smoothstep(-1.5*PX-.6,-.1,d);vec2 gd=normalize(p/K+1e-4);
  c=mix(c,foil*(.72-.5*gd.y*(1.)-.18*gd.x),ed*.75);
  c*=1.-.08*smoothstep(-7.,0.,d)*(1.-ed);
  c+=mix(foil,key,.3)*D.x*(.55+.45*m.g);
  c=mix(c,c*vec3(.5,.52,.66),D.z);
  o=vec4(c*al,al)*D.y;
}`;

const PART_V = `#version 300 es
layout(location=0)in vec2 g;layout(location=1)in vec4 a;layout(location=2)in vec4 b;layout(location=3)in vec4 c;
uniform vec2 R;out vec2 q;out vec4 col;flat out vec2 k;
void main(){q=g*2.;col=b;k=c.xz;float s=sin(c.y),e=cos(c.y);vec2 v=g*2.*a.zw;v=vec2(v.x*e-v.y*s,v.x*s+v.y*e);vec2 w=a.xy+v;gl_Position=vec4(w/R*vec2(2,-2)+vec2(-1,1),0,1);}`;
// kinds: 0 glow, 1 glint, 2 lantern, 3 ring, 4 ember, 5 lantern on the water
const PART_F = `#version 300 es
precision highp float;in vec2 q;in vec4 col;flat in vec2 k;uniform float T;out vec4 o;
void main(){
  float r=length(q);vec3 c=col.rgb;
  if(k.x<.5){float a=max(0.,1.-r);o=vec4(c*a*a*col.a,0);}
  else if(k.x<1.5){vec2 p=abs(q);float a=max(0.,1.-r);float s=a*a*(.04/(p.x*p.y*22.+.05))+pow(a,7.)*1.4;o=vec4(c*s*col.a,0);}
  else if(k.x<2.5){
    vec2 p=q*vec2(2.7,2.35);p.y+=.1;float y=p.y;
    float w=.62+.2*smoothstep(.95,-.35,y)-.3*smoothstep(-.3,-1.12,y)*smoothstep(-.3,-1.12,y);
    float d=max(abs(p.x)-w,abs(y)-1.);float body=1.-smoothstep(-.05,.05,d);
    float fl=.9+.1*sin(T*7.+k.y*40.)*sin(T*4.3+k.y*17.);
    float hot=exp(-dot((p-vec2(0,.72))*vec2(1.5,1.),(p-vec2(0,.72))*vec2(1.5,1.))*1.5);
    float rib=.9+.1*cos(p.x/w*9.);float side=1.-.42*pow(abs(p.x)/w,2.5);
    vec3 b=mix(c*vec3(.95,.42,.3),c*vec3(1.35,1.02,.66),hot)*(.55+1.15*hot)*side*rib*fl;
    b*=1.-.55*smoothstep(.9,.98,y);
    float halo=exp(-r*3.4)*max(0.,1.-r)*.62*fl;
    o=vec4((b*body+c*halo*(1.-body*.7))*col.a,body*col.a*.9);
  }
  else if(k.x<3.5){float a=exp(-pow((r-.84)*24.,2.))+.16*exp(-pow((r-.8)*8.,2.))*smoothstep(1.,.9,r);o=vec4(c*a*col.a,0);}
  else if(k.x<4.5){float a=max(0.,1.-r);o=vec4(c*(a*a*.5+smoothstep(.34,.1,r)*1.3)*col.a,0);}
  else{float w=sin(q.y*16.+T*2.6+k.y*9.)*.16;float a=exp(-pow((q.x+w)*2.6,2.))*max(0.,1.-abs(q.y));a*=.6+.4*sin(q.y*22.-T*3.+k.y*5.);o=vec4(c*a*col.a,0);}
}`;

const DOWN = HEAD + `uniform sampler2D A;uniform vec2 px;uniform float first;void main(){vec3 c=texture(A,uv).rgb*4.;c+=texture(A,uv+px).rgb+texture(A,uv-px).rgb+texture(A,uv+vec2(px.x,-px.y)).rgb+texture(A,uv-vec2(px.x,-px.y)).rgb;c/=8.;if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.98,1.7,l);float k=max(c.r,max(c.g,c.b));if(k>2.4)c*=2.4/k;}o=vec4(c,1);}`;
const UPS = HEAD + `uniform sampler2D A;uniform vec2 px;uniform float amt;void main(){vec3 c=texture(A,uv).rgb*4.;c+=(texture(A,uv+vec2(px.x,0)).rgb+texture(A,uv-vec2(px.x,0)).rgb+texture(A,uv+vec2(0,px.y)).rgb+texture(A,uv-vec2(0,px.y)).rgb)*2.;c+=texture(A,uv+px).rgb+texture(A,uv-px).rgb+texture(A,uv+vec2(px.x,-px.y)).rgb+texture(A,uv-vec2(px.x,-px.y)).rgb;o=vec4(c/16.*amt,1);}`;
const COPY = HEAD + `uniform sampler2D A;void main(){o=vec4(texture(A,uv).rgb,1);}`;
const FINAL = HEAD + `uniform sampler2D A,B;uniform float bloom,T,fade;uniform vec3 tint;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+T)*43758.5453);}
void main(){vec3 c=texture(A,uv).rgb+texture(B,uv).rgb*bloom;float m=max(c.r,max(c.g,c.b));vec3 pc=.84+.16*(1.-exp(-max(c-.84,0.)/.3));pc=mix(c,pc,step(.84,c));if(m>.84)c=mix(c*(.84+.16*(1.-exp(-(m-.84)/.4)))/m,pc,.6);c=mix(c,tint,fade);c+=(h(gl_FragCoord.xy)-.5)/200.;o=vec4(c,1);}`;

// ---------------------------------------------------------------- renderer
function View(cv) {
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const V = { gl, hdr, w: 0, h: 0, dpr: 1, q: 1, horizon: .28, sky: new Float32Array(PACKED[0]), heat: 0, dim: .62, light: [0, 0, 300], fade: 0, tint: [0, 0, 0], t: 0 };

  const prog = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace('[0]', '')] = gl.getUniformLocation(p, k); }
    return { p, u };
  };
  let P, noise, quadVao, cardVao, cardBuf, partVao, partBuf, gridN, atlas = null, rt = {}, atlasSrc = null, skyAge = 99;
  const cardData = new Float32Array(16 * 400), partData = new Float32Array(12 * 1600);

  function init() {
    P = { sky: prog(QUAD, SKY), card: prog(CARD_V, CARD_F), part: prog(PART_V, PART_F), down: prog(QUAD, DOWN), up: prog(QUAD, UPS), copy: prog(QUAD, COPY), fin: prog(QUAD, FINAL) };
    noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noise);
    const r = Rules.rng(99), d = new Uint8Array(256 * 256 * 4); for (let i = 0; i < d.length; i++) d[i] = r() * 256;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    quadVao = gl.createVertexArray();
    // card mesh: a small grid so cards can bend
    const nx = 8, ny = 8, v = []; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = x / nx - .5, b = (x + 1) / nx - .5, c = y / ny - .5, e = (y + 1) / ny - .5; v.push(a, c, b, c, b, e, a, c, b, e, a, e); }
    gridN = v.length / 2;
    const vao = (verts, stride, attrs, size) => {
      const o = gl.createVertexArray(); gl.bindVertexArray(o);
      const a = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, a); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, size, gl.DYNAMIC_DRAW);
      for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, stride, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
      gl.bindVertexArray(null); return [o, b];
    };
    [cardVao, cardBuf] = vao(v, 64, 4, cardData.byteLength);
    [partVao, partBuf] = vao([-.5, -.5, .5, -.5, .5, .5, -.5, -.5, .5, .5, -.5, .5], 48, 3, partData.byteLength);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    rt = {}; if (atlasSrc) V.setAtlas(atlasSrc); if (V.w) V.resize(V.w, V.h, V.dpr);
  }

  const target = (name, w, h) => {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0);
    if (rt[name]) { gl.deleteTexture(rt[name].t); gl.deleteFramebuffer(rt[name].f); }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    rt[name] = { t, f, w, h };
  };

  V.resize = (w, h, dpr) => {
    V.w = w; V.h = h; V.dpr = dpr;
    const W = Math.round(w * dpr * V.q), H = Math.round(h * dpr * V.q);
    cv.width = W; cv.height = H;
    target('main', W, H);
    const k = Math.min(.5, Math.sqrt(620000 / (W * H)));
    target('sky', W * k, H * k);
    let bw = W / 3, bh = H / 3; for (let i = 0; i < 5; i++) { target('b' + i, bw, bh); bw /= 2; bh /= 2; }
    skyAge = 99;
  };

  V.setAtlas = a => {
    atlasSrc = a; if (atlas) { gl.deleteTexture(atlas.a); gl.deleteTexture(atlas.b); }
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    const up = c => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    };
    atlas = { a: up(a.col), b: up(a.mat), q: [a.pad / a.cw, a.pad / a.ch], foil: h3(a.deck.foil), glow: a.deck.glow };
  };

  const use = (p, dst) => { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : cv.width, dst ? dst.h : cv.height); };
  const tex = (u, i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, i); };
  const tri = () => { gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // Lists filled by the game each frame.
  V.cards = { n: 0, d: cardData }; V.back = { n: 0 }; V.front = { n: 0 };
  let pn = 0, split = 0;
  V.begin = () => { V.cards.n = 0; pn = 0; split = 0; };
  V.card = (x, y, z, s, rx, ry, rz, bend, id, kind, gild, glass, p0, alpha, shade) => {
    if (V.cards.n >= 400) return; const o = V.cards.n++ * 16;
    cardData[o] = x; cardData[o + 1] = y; cardData[o + 2] = z; cardData[o + 3] = s; cardData[o + 4] = rx; cardData[o + 5] = ry; cardData[o + 6] = rz; cardData[o + 7] = bend;
    cardData[o + 8] = id; cardData[o + 9] = kind; cardData[o + 10] = gild; cardData[o + 11] = glass; cardData[o + 12] = p0; cardData[o + 13] = alpha; cardData[o + 14] = shade || 0;
  };
  V.spark = (x, y, sx, sy, r, g, b, a, kind, rot, ph) => {
    if (pn >= 1600) return; const o = pn++ * 12;
    partData[o] = x; partData[o + 1] = y; partData[o + 2] = sx; partData[o + 3] = sy; partData[o + 4] = r; partData[o + 5] = g; partData[o + 6] = b; partData[o + 7] = a; partData[o + 8] = kind; partData[o + 9] = rot || 0; partData[o + 10] = ph || 0;
  };
  V.split = () => { split = pn; };   // everything before this is behind the cards

  V.draw = (t, cw, ch, skipSky) => {
    if (gl.isContextLost() || !V.w || !rt.main) return;
    V.t = t; const S = V.sky, R = [V.w, V.h];
    gl.disable(gl.BLEND);
    if (!skipSky || skyAge > 1) {
      skyAge = 0; use(P.sky, rt.sky); const u = P.sky.u;
      gl.uniform4fv(u.S, S); gl.uniform2f(u.R, rt.sky.w, rt.sky.h); gl.uniform1f(u.H, V.horizon); gl.uniform1f(u.T, t); gl.uniform1f(u.heat, V.heat); gl.uniform1f(u.dim, V.dim); tex(u.N, 0, noise); tri();
    } else skyAge++;
    use(P.copy, rt.main); tex(P.copy.u.A, 0, rt.sky.t); tri();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const parts = (a, b) => {
      if (b <= a) return; use(P.part, rt.main); gl.uniform2fv(P.part.u.R, R); gl.uniform1f(P.part.u.T, t);
      gl.bindVertexArray(partVao); gl.bindBuffer(gl.ARRAY_BUFFER, partBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, partData.subarray(a * 12, b * 12)); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, b - a);
    };
    parts(0, split);
    if (V.cards.n && atlas) {
      use(P.card, rt.main); const u = P.card.u;
      gl.uniform2fv(u.R, R); gl.uniform2f(u.K, cw, ch); gl.uniform2f(u.G, Art.COLS, Art.ROWS); gl.uniform2fv(u.Q, atlas.q); gl.uniform3fv(u.L, V.light); gl.uniform3fv(u.foil, atlas.foil);
      gl.uniform3f(u.amb, .55 + S[4] * .6, .55 + S[5] * .6, .55 + S[6] * .6);
      const m = Math.max(S[24], S[25], S[26], .01); gl.uniform3f(u.key, .55 + .45 * S[24] / m, .55 + .45 * S[25] / m, .55 + .45 * S[26] / m);
      gl.uniform1f(u.T, t); gl.uniform1f(u.glowD, atlas.glow); gl.uniform1f(u.rad, cw * .085); gl.uniform1f(u.PX, cw / 60);
      tex(u.A, 0, atlas.a); tex(u.B, 1, atlas.b);
      gl.bindVertexArray(cardVao); gl.bindBuffer(gl.ARRAY_BUFFER, cardBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cardData.subarray(0, V.cards.n * 16));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, gridN, V.cards.n);
    }
    parts(split, pn);
    gl.disable(gl.BLEND);
    // bloom
    let src = rt.main;
    for (let i = 0; i < 5; i++) { const d = rt['b' + i]; use(P.down, d); tex(P.down.u.A, 0, src.t); gl.uniform2f(P.down.u.px, 1 / src.w, 1 / src.h); gl.uniform1f(P.down.u.first, i ? 0 : 1); tri(); src = d; }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 4; i > 0; i--) { const s = rt['b' + i], d = rt['b' + (i - 1)]; use(P.up, d); tex(P.up.u.A, 0, s.t); gl.uniform2f(P.up.u.px, 1 / s.w, 1 / s.h); gl.uniform1f(P.up.u.amt, .85); tri(); }
    gl.disable(gl.BLEND);
    use(P.fin, null); const f = P.fin.u; tex(f.A, 0, rt.main.t); tex(f.B, 1, rt.b0.t); gl.uniform1f(f.bloom, hdr ? .42 : 0); gl.uniform1f(f.T, t % 7); gl.uniform1f(f.fade, V.fade); gl.uniform3fv(f.tint, V.tint); tri();
  };

  cv.addEventListener('webglcontextlost', e => e.preventDefault());
  cv.addEventListener('webglcontextrestored', () => { atlas = null; init(); });
  init();
  return V;
}

root.Gfx = { View, SKIES, PACKED };
})(typeof globalThis !== 'undefined' ? globalThis : this);
