import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, fbm, noise, lerp, sstep, clamp, TAU } from './util.js';

export const L_BOTH = 0, L_ABOVE = 1, L_UNDER = 2;
export const setLayer = (o, l) => o.traverse((c) => c.layers.set(l));

export const STAGES = [
  { id: 'reef', name: 'サンゴの楽園', sub: 'CORAL PARADISE', price: 0, sun: [0.42, 0.62, -0.66], sunCol: [1, 0.93, 0.8], sunI: 3.4,
    zen: [0.035, 0.22, 0.68], hor: [0.42, 0.74, 0.95], glow: [0.9, 0.85, 0.7], cloud: 0.62, cloudCol: [1.15, 1.15, 1.18], night: 0,
    absorb: [0.21, 0.045, 0.03], scatter: [0.0, 0.4, 0.52], deep: [0.0, 0.13, 0.36], caustic: 1.25, amb: 1.0, hemi: [0xbfe6ff, 0x6fc3b8], sand: [0.68, 0.58, 0.4], fog: [0.45, 0.76, 0.94], grade: [1.02, 1.0, 0.98] },
  { id: 'sunset', name: '黄昏の大海原', sub: 'SUNSET OCEAN', price: 5000, sun: [-0.3, 0.17, -0.94], sunCol: [1, 0.55, 0.25], sunI: 3.6,
    zen: [0.1, 0.09, 0.36], hor: [1.15, 0.42, 0.16], glow: [1.6, 0.62, 0.18], cloud: 0.72, cloudCol: [1.25, 0.5, 0.36], night: 0,
    absorb: [0.17, 0.085, 0.07], scatter: [0.05, 0.17, 0.27], deep: [0.03, 0.04, 0.15], caustic: 0.85, amb: 0.85, hemi: [0xffb48a, 0x4a6a9a], sand: [0.55, 0.42, 0.34], fog: [1.0, 0.42, 0.2], grade: [1.05, 0.98, 0.97] },
  { id: 'moon', name: '月光の深淵', sub: 'MOONLIT ABYSS', price: 60000, sun: [0.24, 0.3, -0.92], sunCol: [0.6, 0.78, 1.0], sunI: 2.1,
    zen: [0.006, 0.012, 0.055], hor: [0.035, 0.12, 0.24], glow: [0.2, 0.36, 0.6], cloud: 0.4, cloudCol: [0.1, 0.16, 0.3], night: 1,
    absorb: [0.16, 0.06, 0.035], scatter: [0.012, 0.085, 0.17], deep: [0.006, 0.02, 0.085], caustic: 0.7, amb: 0.75, hemi: [0x6f9cff, 0x2a7a8a], sand: [0.26, 0.33, 0.44], fog: [0.04, 0.12, 0.23], grade: [0.96, 1.0, 1.06] },
];

const NOISE = /* glsl */`
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vnoise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.;a*=.5;}return s;}
`;
const SKY = /* glsl */`
uniform vec3 uSun,uSunCol,uZen,uHor,uGlow,uCloudCol;uniform float uCloud,uNight,uTime,uFever;
vec3 skyBase(vec3 d){
  float h=max(d.y,0.);float sd=max(dot(d,uSun),0.);
  vec3 c=mix(uHor,uZen,1.-exp(-h*3.6));
  c+=uGlow*(pow(sd,5.)*.28+pow(sd,40.)*.45)*exp(-h*1.4);
  return c;
}
vec3 skyFull(vec3 d){
  vec3 c=skyBase(d);float sd=max(dot(d,uSun),0.);
  if(uNight>.5){
    vec2 q=vec2(atan(d.x,-d.z)*40.,d.y*46.);vec2 id=floor(q);float r=hash(id);
    vec2 o=vec2(hash(id+3.1),hash(id+7.7))*.6+.2;float s=smoothstep(.12,.0,length(fract(q)-o))*step(.86,r);
    c+=s*vec3(.8,.9,1.)*(1.2+.8*sin(uTime*2.+r*90.))*smoothstep(.02,.25,d.y);
    float a=atan(d.x,-d.z);
    for(int i=0;i<3;i++){float fi=float(i);float y=.2+.1*fi+.07*sin(a*2.6+uTime*.12+fi*2.)+.03*sin(a*7.-uTime*.2);
      float v=(d.y-y);float cur=smoothstep(0.,.02,v)*exp(-v*8.);float ray=.55+.45*vnoise(vec2(a*34.+fi*9.,uTime*.5));
      c+=mix(vec3(.05,.9,.55),vec3(.5,.2,1.),clamp(v*4.,0.,1.))*cur*ray*.34;}
    float m=smoothstep(.99905,.99935,sd);float cr=vnoise(d.xy*70.)*.35;
    c=mix(c,vec3(1.6,1.75,1.9)*(1.-cr),m);
  } else { c+=uSunCol*(smoothstep(.9988,.9995,sd)*14.); }
  vec2 cp=d.xz/(d.y+.16);
  float n=fbm(cp*.75+vec2(uTime*.012,0.));float n2=fbm(cp*.75+uSun.xz*.22+vec2(uTime*.012,0.));
  float cov=smoothstep(1.-uCloud,1.18-uCloud*.6,n)*smoothstep(.0,.12,d.y);
  vec3 cc=uCloudCol*(.62+1.5*clamp(n-n2+.16,0.,.6))+uGlow*pow(sd,6.)*.5;
  c=mix(c,cc,cov*.88);
  c=mix(c,vec3(1.3,.8,.25)*(.5+d.y),uFever*.35);
  return c;
}`;

export const G = { // 共有 uniform
  uTime: { value: 0 }, uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() }, uCloudCol: { value: new THREE.Color() }, uCloud: { value: 0 }, uNight: { value: 0 }, uFever: { value: 0 },
};

function waveTexture() {
  const N = 256, r = rng(5), H = new Float32Array(N * N), w = [];
  for (let i = 0; i < 46; i++) { const k = 2 + Math.floor(Math.pow(r(), 1.6) * 16), a = r() * TAU; w.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r() * TAU, 1 / Math.pow(k, 1.15)]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (const [a, b, p, m] of w) s += m * Math.sin(((a * x + b * y) / N) * TAU + p); H[y * N + x] = s; }
  const d = new Uint8Array(N * N * 4), at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    d[i] = clamp(128 + (at(x + 1, y) - at(x - 1, y)) * 250, 0, 255); d[i + 1] = clamp(128 + (at(x, y + 1) - at(x, y - 1)) * 250, 0, 255); d[i + 2] = clamp(128 + at(x, y) * 60, 0, 255); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export const NR = 10;
export function makeWater() {
  const g = new THREE.PlaneGeometry(2, 2, 150, 150); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (v) => Math.sign(v) * (Math.abs(v) * 26 + Math.pow(Math.abs(v), 5) * 420); p.setXYZ(i, f(p.getX(i)), 0, f(p.getZ(i)) - 6); }
  g.computeBoundingSphere();
  const u = { ...G, tScene: { value: null }, tDepth: { value: null }, tWave: { value: waveTexture() }, uRes: { value: new THREE.Vector2() }, uInvVP: { value: new THREE.Matrix4() },
    uAbs: { value: new THREE.Vector3() }, uScat: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uCau: { value: 1 },
    uRip: { value: Array.from({ length: NR }, () => new THREE.Vector4(0, 0, -99, 0)) }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(0.4, 0.7, 1) }, uTop: { value: 0 }, uFlashPos: { value: new THREE.Vector2() } };
  const m = new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: /* glsl */`varying vec3 vW;uniform float uTime;
      void main(){vec3 p=position;float k=exp(-length(p.xz+vec2(0.,6.))*.018);
      p.y+=k*(.075*sin(p.x*.55+uTime*1.1)+.06*sin(p.z*.8-uTime*1.3+p.x*.3)+.04*sin((p.x-p.z)*1.2+uTime*1.8));
      vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`precision highp float;varying vec3 vW;
      uniform sampler2D tScene,tDepth,tWave;uniform float uTop;uniform vec2 uRes,uFlashPos;uniform mat4 uInvVP;uniform vec3 uAbs,uScat,uDeep,uFog,uFlashCol;uniform float uCau,uFlash;uniform vec4 uRip[${NR}];
      ${NOISE}${SKY}
      vec3 wpos(vec2 s,float d){vec4 q=uInvVP*vec4(vec3(s,d)*2.-1.,1.);return q.xyz/q.w;}
      float caustic(vec2 uv,float t){vec2 p=mod(uv*6.2831853,6.2831853)-250.;vec2 i=p;float c=1.;
        for(int n=0;n<4;n++){float tt=t*(1.-(3.5/float(n+1)));i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
        c+=1./length(vec2(p.x/(sin(i.x+tt)/.005),p.y/(cos(i.y+tt)/.005)));}
        c=1.17-pow(c/4.,1.4);return pow(abs(c),8.);}
      void main(){
        vec3 V=normalize(cameraPosition-vW);float dist=length(cameraPosition-vW);
        vec2 q=vW.xz;float t=uTime;
        vec3 a=texture2D(tWave,q*.045+vec2(t*.010,t*.014)).xyz-.5,b=texture2D(tWave,mat2(.8,.6,-.6,.8)*q*.113+vec2(-t*.022,t*.017)).xyz-.5,c0=texture2D(tWave,mat2(.28,.96,-.96,.28)*q*.317+vec2(t*.05,-t*.04)).xyz-.5;
        float nf=1./(1.+dist*.035);
        vec2 n2=(a.xy*.55+b.xy*.5+c0.xy*.28)*mix(.35,1.,nf);
        float foam=0.;
        for(int i=0;i<${NR};i++){vec4 r=uRip[i];float age=t-r.z;if(age>0.&&age<4.){vec2 dv=q-r.xy;float d=length(dv)+1e-4;float rad=age*(1.6+r.w*.7);
          float env=exp(-abs(d-rad*.6)*1.5/(.4+r.w*.35))*exp(-age*1.1)*min(r.w,2.2);
          n2+=dv/d*cos((d-rad)*6./(.6+r.w*.4))*env*.42;
          float fr=smoothstep(.5+r.w*.45,.0,abs(d-rad*.5))*exp(-age*1.5)*min(r.w,1.5);
          foam+=fr*smoothstep(.35,.8,vnoise(q*2.4+age)+fr*.35);}}
        vec3 N=normalize(vec3(-n2.x*1.5,1.,-n2.y*1.5));
        vec2 suv=gl_FragCoord.xy/uRes;
        float d0=texture2D(tDepth,suv).x;float th0=length(wpos(suv,d0)-vW);
        vec2 off=n2*vec2(.021,.026)*clamp(th0*.3,0.,1.)*clamp(12./dist,.15,1.3);
        vec2 ruv=clamp(suv+off,.001,.999);float d1=texture2D(tDepth,ruv).x;vec3 wp=wpos(ruv,d1);
        if(wp.y>vW.y+.05){ruv=suv;d1=d0;wp=wpos(suv,d0);}
        float th=min(length(wp-vW),60.);
        vec3 col;col.r=texture2D(tScene,clamp(ruv+off*.07,.001,.999)).r;col.g=texture2D(tScene,ruv).g;col.b=texture2D(tScene,clamp(ruv-off*.07,.001,.999)).b;
        float dep=max(-wp.y,0.);
        if(d1<.99999){vec2 cu=(wp.xz+uSun.xz*dep*.6)*.17;float ca=min(caustic(cu,t*.55+20.),2.2);float ca2=min(caustic(cu*.63+.3,t*.4+7.),2.);
          col*=.7+uCau*(ca*.62+ca2*.25)*exp(-dep*.13);}
        float path=th*.62+dep*.5;
        vec3 tr=exp(-uAbs*path);
        vec3 sc=mix(uScat,uDeep,1.-exp(-path*.095));
        float shaft=pow(clamp(texture2D(tWave,vec2(q.x*.05+q.y*.02+t*.006,.3+t*.01)).z*1.25,0.,1.),4.);
        col=col*mix(tr,sqrt(tr),uTop*.6)*(1.+uTop*.22)+sc*(1.-exp(-path*.17))*(1.+shaft*.5)*(1.-uTop*.45);
        col+=uFlashCol*uFlash*(1.2/(1.+dot(q-uFlashPos,q-uFlashPos)*.06))*(.6+.8*caustic(q*.2,t*3.));
        float edge=1.-smoothstep(.0,.55,vW.y-wpos(suv,d0).y);
        if(d0<.99999)foam+=edge*smoothstep(.25,.65,vnoise(q*3.+t*.4)+edge*.4)*step(-.5,vW.y-wpos(suv,d0).y);
        vec3 Rf=reflect(-V,N);Rf.y=abs(Rf.y)+.015;
        float fr=.02+.98*pow(1.-max(dot(N,V),0.),5.);
        vec3 rc=skyBase(Rf);
        {vec2 cp=Rf.xz/(Rf.y+.16);float n=vnoise(cp*.8)*.6+vnoise(cp*1.9+3.)*.4;rc=mix(rc,uCloudCol,smoothstep(.35,.9,n)*uCloud*.34);}
        col=mix(col,rc,clamp(fr*.9,0.,1.));
        vec3 H=normalize(V+uSun);vec3 Ng=normalize(vec3(-n2.x*2.1-c0.x*.5,1.,-n2.y*2.1-c0.y*.5));
        float far=smoothstep(8.,46.,dist);float sp=pow(max(dot(Ng,H),0.),520.)*mix(.7,6.,far)+pow(max(dot(N,H),0.),90.)*mix(.015,.2,far);
        col+=uSunCol*sp*mix(1.,.6,uNight)*(1.-uTop*.78);
        foam=clamp(foam,0.,1.);
        vec3 fc=mix(vec3(.95,1.,1.),uHor*1.1+.12,uNight*.65);
        col=mix(col,fc,foam*.85);
        float crest=smoothstep(.62,.95,vnoise(q*.5+t*.12)*.55+a.z*1.2+.1)*smoothstep(.45,.75,vnoise(q*vec2(1.6,4.)+t*.3));
        col=mix(col,fc,crest*.12);
        col+=vec3(1.5,.95,.2)*uFever*(crest*.35+pow(clamp(a.z+b.z+.35,0.,1.),4.)*.25);
        col=mix(col,uFog,smoothstep(40.,330.,dist)*.85);
        gl_FragColor=vec4(col,1.);
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.layers.set(L_ABOVE); return mesh;
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: G,
    vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.);gl_Position=p.xyww;}',
    fragmentShader: `precision highp float;varying vec3 vD;${NOISE}${SKY}void main(){vec3 d=normalize(vD);d.y=max(d.y,-.02);gl_FragColor=vec4(skyFull(d),1.);}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; s.layers.set(L_ABOVE); return s;
}

// ---- 形状ユーティリティ ----
export function paint(g, fn) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3), n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const k = fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getY(i) : 0, i); c.set(k, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
export const flat = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
export const merge = (a) => mergeGeometries(a.map(flat));
export function rock(r, seed, sq = 0.75, det = 4) {
  let g = new THREE.IcosahedronGeometry(1, det * 6); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-3);
  const p = g.attributes.position, q = rng(seed), ox = q() * 90, oy = q() * 90;
  const cuts = Array.from({ length: 9 }, () => { const a = q() * TAU, y = q() * 1.6 - 0.6, s = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * s, y, Math.sin(a) * s, 0.62 + q() * 0.25]; });
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    for (const [a, b, c, d] of cuts) { const k = x * a + y * b + z * c - d; if (k > 0) { x -= a * k * 0.85; y -= b * k * 0.85; z -= c * k * 0.85; } }
    const f = 0.85 + (fbm(x * 2.2 + ox + z, y * 2.2 + oy - z * 1.3, 4) - 0.5) * 0.55 + (1 - Math.abs(fbm(x * 4.5 + oy, y * 7 + z * 4.5 + ox, 4) * 2 - 1)) * (det > 5 ? 0.13 : 0.05); p.setXYZ(i, x * f * r, y * f * r * sq, z * f * r);
  }
  g.computeVertexNormals(); return g;
}
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function coralProtos() {
  const out = [];
  // 枝サンゴ
  const branch = (seed) => {
    const r = rng(seed), gs = [];
    const grow = (p, d, len, rad, lv) => {
      const e = p.clone().addScaledVector(d, len), g = new THREE.CylinderGeometry(rad * 0.72, rad, len, 7, 1); g.translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); g.translate(p.x, p.y, p.z); gs.push(g);
      const s = new THREE.SphereGeometry(rad * 0.75, 7, 5); s.translate(e.x, e.y, e.z); gs.push(s);
      if (lv > 0) { const n = 2 + (r() > 0.5); for (let i = 0; i < n; i++) grow(e, d.clone().add(new THREE.Vector3(r() - 0.5, r() * 0.5, r() - 0.5).multiplyScalar(1.7)).normalize(), len * (0.65 + r() * 0.25), rad * 0.72, lv - 1); }
    };
    for (let i = 0; i < 4; i++) grow(new THREE.Vector3((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3), new THREE.Vector3(r() - 0.5, 1, r() - 0.5).normalize(), 0.42, 0.085, 3);
    const g = merge(gs); return paint(g, (x, y) => { const t = clamp(y / 1.4); return [0.55 + t * 0.6, 0.55 + t * 0.6, 0.55 + t * 0.6]; });
  };
  out.push(branch(1), branch(2));
  // 脳サンゴ
  { const g = new THREE.SphereGeometry(0.8, 56, 36), p = g.attributes.position; const f = [];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const w = Math.sin((x + fbm(x * 3 + 5, z * 3 + y * 2) * 1.6) * 17) * Math.cos((z + fbm(z * 3, y * 3 + x) * 1.6) * 15); f[i] = w; const k = 1 + w * 0.045; p.setXYZ(i, x * k, y * k * 0.72, z * k); }
    g.computeVertexNormals(); paint(g, (x, y, z, n, i) => { const v = 0.75 + f[i] * 0.35; return [v, v, v]; }); out.push(flat(g)); }
  // テーブルサンゴ
  { const gs = []; for (let k = 0; k < 3; k++) { const g = new THREE.CylinderGeometry(1 - k * 0.22, 0.25, 0.22, 40, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), rr = Math.hypot(x, z), a = Math.atan2(z, x); const m = 1 + Math.sin(a * 7 + k) * 0.08 * rr + (noise(x * 9 + k * 5, z * 9) - 0.5) * 0.12; p.setXYZ(i, x * m + k * 0.2, p.getY(i) + 0.35 + k * 0.32 + (noise(x * 12, z * 12) - 0.5) * 0.08 + rr * rr * 0.12, z * m - k * 0.15); } g.computeVertexNormals(); gs.push(g); }
    const s = new THREE.CylinderGeometry(0.16, 0.3, 1, 10); s.translate(0.1, 0.4, 0); gs.push(s); out.push(paint(merge(gs), (x, y, z, n) => { const v = 0.6 + sstep(0.5, 1.1, Math.hypot(x, z)) * 0.5 + n * 0.1; return [v, v, v]; })); }
  // 筒カイメン
  { const r = rng(8), gs = []; for (let i = 0; i < 8; i++) { const h = 0.5 + r() * 0.9, q = 0.1 + r() * 0.07, pts = [[q * 0.6, 0], [q * 0.9, h * 0.3], [q, h * 0.8], [q * 1.25, h], [q * 0.95, h * 1.01], [q * 0.7, h * 0.75], [0.01, h * 0.6]].map((a) => new THREE.Vector2(...a)); const g = new THREE.LatheGeometry(pts, 14); g.rotateZ((r() - 0.5) * 0.6); g.rotateX((r() - 0.5) * 0.6); g.translate((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6); gs.push(g); }
    out.push(paint(merge(gs), (x, y) => { const v = 0.5 + y * 0.5; return [v, v, v]; })); }
  // イソギンチャク
  { const r = rng(4), gs = []; for (let i = 0; i < 46; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.45, o = 0.25 + d; const c = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), new THREE.Vector3(Math.cos(a) * (d + o * 0.35), 0.35, Math.sin(a) * (d + o * 0.35)), new THREE.Vector3(Math.cos(a + 0.4) * (d + o * 0.6), 0.6 + r() * 0.15, Math.sin(a + 0.4) * (d + o * 0.6))]); gs.push(new THREE.TubeGeometry(c, 7, 0.045, 6)); const s = new THREE.SphereGeometry(0.065, 8, 6), e = c.getPoint(1); s.translate(e.x, e.y, e.z); gs.push(s); }
    out.push(paint(merge(gs), (x, y) => { const v = 0.45 + y * 1.1; return [v, v, v]; })); }
  return out;
}

export const bedH = (x, z) => -4.6 + Math.min(0, z + 2) * 0.17 + (fbm(x * 0.13 + 20, z * 0.13 + 7) - 0.5) * 2.4 + sstep(9, 17, Math.abs(x)) * 1.7 - Math.pow(Math.max(0, -z - 9 - fbm(x * 0.12 + 3, z * 0.1, 3) * 13), 1.2) * 0.4;

const swayMat = (m, a0) => { const amt = a0.toFixed(3); m.customProgramCacheKey = () => 'sway' + amt; m.onBeforeCompile = (s) => { s.uniforms.uTime = G.uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  float ph=instanceMatrix[3][0]*.7+instanceMatrix[3][2]*.5;transformed.x+=sin(uTime*1.3+ph+position.y*1.2)*position.y*position.y*${amt};transformed.z+=cos(uTime*1.1+ph+position.y)*position.y*position.y*${amt}*.7;
  #endif`); }; return m; };

// 水面から出る岩 [x, z, 半径, 高さ比]。ウキの着水位置の判定にも使う
export const islets = (idx) => idx === 1 ? [[-17, -20, 4, 1.7], [-21, -26, 5, 2.2], [18, -24, 4.5, 2.1], [15.5, -14, 2.2, 1.0]] : [[-16, -15, 3.4, 1.1], [-20, -21, 5, 1.2], [16.5, -17, 3.7, 1.1], [21, -24, 5.4, 1.2], [14.6, -9, 1.6, 0.9], [-14, -8.5, 1.4, 0.8]];

export function makeStage(S, idx) {
  const grp = new THREE.Group(), r = rng(100 + idx * 7), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), C = new THREE.Color();
  const add = (o, l) => { setLayer(o, l); grp.add(o); return o; };
  // 海底
  const bg = new THREE.PlaneGeometry(130, 100, 230, 210); bg.rotateX(-Math.PI / 2); bg.translate(0, 0, -32);
  { const p = bg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const rp = Math.sin((z * 1.0 + x * 0.35 + fbm(x * 0.3, z * 0.3) * 7) * 3.4) * 0.035; p.setY(i, bedH(x, z) + rp); }
    bg.computeVertexNormals(); paint(bg, (x, y, z) => { const n = fbm(x * 0.35 + 3, z * 0.35, 4), k = 0.72 + noise(x * 6, z * 6) * 0.16 + n * 0.3, v = sstep(0.56, 0.7, fbm(x * 0.16 + 50, z * 0.16, 3)) * 0.55; return mix3(S.sand.map((c) => c * k), idx === 2 ? [0.1, 0.16, 0.24] : [0.25, 0.42, 0.33], v); }); }
  const bed = add(new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })), L_UNDER); bed.receiveShadow = true;
  // 岩とサンゴ
  const rm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const rocks = []; const clusters = [];
  for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, x = i < 15 ? s * (6.5 + r() * 9) : (r() - 0.5) * 20, z = i < 15 ? 1 - r() * 24 : -3 - r() * 22; clusters.push([x, z]); const R0 = 0.7 + r() * (Math.abs(x) > 7 ? 1.8 : 0.7), g = rock(R0, i * 3 + idx, 0.7, 3); g.translate(x, bedH(x, z) + R0 * 0.15, z); rocks.push(g); }
  const rockCol = [[0.36, 0.33, 0.34], [0.36, 0.27, 0.27], [0.16, 0.2, 0.3]][idx], moss = [[0.3, 0.42, 0.3], [0.42, 0.3, 0.26], [0.1, 0.36, 0.42]][idx];
  const rockPaint = (g) => paint(g, (x, y, z, n) => { const k = 0.7 + fbm(x * 2.5, z * 2.5 + y * 2) * 0.6; return mix3(rockCol.map((c) => c * k), moss, sstep(0.35, 0.95, n) * 0.6 * noise(x * 3, z * 3)); });
  { const m = add(new THREE.Mesh(rockPaint(merge(rocks)), rm), L_UNDER); m.receiveShadow = m.castShadow = true; }
  const pal = [['#ff5d7a', '#ff9a3d', '#ffd84a', '#b56bff', '#ff6fc0', '#58e0c0', '#fff0dc'], ['#e2606a', '#e88a4a', '#c87ad8', '#7a86d8', '#f0b070'], ['#3fe0ff', '#7a6bff', '#38ffb8', '#c05aff', '#4a8cff']][idx].map((c) => new THREE.Color(c));
  const protos = coralProtos(), per = 40;
  protos.forEach((g, k) => {
    const mat = swayMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, emissive: idx === 2 ? 0x1c5a80 : 0x000000, emissiveIntensity: 0.5 }), k === 5 ? 0.13 : 0.0);
    const im = new THREE.InstancedMesh(g, mat, per);
    for (let i = 0; i < per; i++) { const [cx, cz] = clusters[Math.floor(r() * clusters.length)], a = r() * TAU, d = 0.5 + r() * 2.1, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, s = (0.55 + r() * 0.85) * (idx === 1 ? 0.8 : 1);
      M.compose(V.set(x, bedH(x, z) - 0.05, z), Q.setFromEuler(E.set((r() - 0.5) * 0.3, r() * TAU, (r() - 0.5) * 0.3)), new THREE.Vector3(s, s * (0.8 + r() * 0.5), s)); im.setMatrixAt(i, M); im.setColorAt(i, C.copy(pal[Math.floor(r() * pal.length)]).multiplyScalar(0.8 + r() * 0.35)); }
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; add(im, L_UNDER);
  });
  // 海藻
  { const g = new THREE.PlaneGeometry(0.16, 2.2, 1, 10); g.translate(0, 1.1, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - Math.pow(y / 2.2, 3)) + Math.sin(y * 3) * 0.07); p.setZ(i, Math.sin(y * 2) * 0.08); } g.computeVertexNormals(); paint(g, (x, y) => [0.35 + y * 0.3, 0.45 + y * 0.32, 0.35 + y * 0.15]);
    const im = new THREE.InstancedMesh(g, swayMat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7, emissive: idx === 2 ? 0x0a6050 : 0 }), 0.09), 360); const kc = [['#4fc46a', '#8bd048'], ['#a8763a', '#7a8a3a'], ['#2adfb0', '#3a8ad8']][idx];
    for (let i = 0; i < 360; i++) { const [cx, cz] = clusters[(i / 13 | 0) % clusters.length], x = cx + (r() - 0.5) * 2.6, z = cz + (r() - 0.5) * 2.6 - 0.8, s = 0.5 + r() * 0.8; M.compose(V.set(x, bedH(x, z) - 0.05, z), Q.setFromEuler(E.set(0, r() * TAU, 0)), new THREE.Vector3(s, s, s)); im.setMatrixAt(i, M); im.setColorAt(i, C.set(kc[i % 2]).multiplyScalar(0.7 + r() * 0.5)); } im.frustumCulled = false; add(im, L_UNDER); }
  // 水面から出る岩（左右のフレーミング）
  const big = []; for (const [x, z, s, sq] of islets(idx)) { const g = rock(s, Math.round(x * 3 + 200 + idx), sq, 9); g.translate(x, -0.2 * s, z); big.push(g); }
  const capCol = [[0.24, 0.52, 0.16], [0.4, 0.3, 0.16], [0.1, 0.24, 0.26]][idx];
  { const m = add(new THREE.Mesh(paint(merge(big), (x, y, z, n) => { const k = 0.35 + fbm(x * 1.4, z * 1.4 + y * 2.4) * 1.0 + (fbm(x * 5 + y * 3, z * 5 + y * 7, 3) - 0.5) * 0.7; let c = mix3(rockCol.map((q) => q * k * 1.25), [0.1, 0.12, 0.1], 1 - sstep(0.05, 0.7, y)); return mix3(c, capCol.map((q) => q * (0.7 + noise(x * 4, z * 4) * 0.7)), sstep(0.45, 0.8, n) * sstep(0.9, 1.8, y)); }), rm), L_BOTH); m.castShadow = m.receiveShadow = true; }
  // 遠景の島
  { const gs = []; for (const [x, z, w, h] of [[-95, -190, 60, 24], [-40, -240, 46, 13], [70, -200, 70, 20], [135, -180, 50, 32], [15, -290, 60, 11]]) { const g = new THREE.PlaneGeometry(2, 2, 60, 30); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getZ(i), d = Math.hypot(u, v), f = sstep(1, 0.1, d); p.setXYZ(i, x + u * w, f * h * (0.35 + 1.1 * fbm(u * 2.6 + x, v * 2.6 + z, 5)) - 1.5, z + v * w * 0.5); } g.computeVertexNormals(); gs.push(g); }
    const lc = [[0.16, 0.4, 0.2], [0.24, 0.13, 0.2], [0.03, 0.07, 0.13]][idx];
    add(new THREE.Mesh(paint(merge(gs), (x, y, z, n) => { const d = sstep(100, 330, -z) * 0.45 + 0.14; return mix3(mix3([0.85, 0.75, 0.55].map((q) => q * (idx ? 0.35 : 1)), lc, sstep(-0.3, 1.6, y)), S.fog.map((q) => Math.min(q, 1)), d); }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.3 })), L_ABOVE); }
  if (idx === 0) for (const [x, z, y, s, l] of [[-15.6, -14.6, 2.0, 1, 0.5], [-17.4, -16.5, 2.4, 1.25, 0.2], [16.4, -16.6, 2.3, 1.15, -0.45], [18.4, -19, 2.5, 1.35, -0.15]]) add(palm(x, y, z, s, l), L_ABOVE);
  if (idx === 1) add(wreck(), L_BOTH);
  if (idx === 2) { const t = torii(); add(t, L_BOTH); grp.userData.torii = t; }
  grp.userData.dock = add(dock(idx), L_ABOVE);
  return grp;
}

function palm(x, y, z, s, lean) {
  const gs = [], c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(lean * 0.6, 2.4, 0), new THREE.Vector3(lean * 3.2, 4.6, 0.3));
  const tg = new THREE.TubeGeometry(c, 26, 0.17, 9), p = tg.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 10) / 26, q = c.getPoint(k), f = (1.25 - k * 0.6) * (1 + ((Math.floor(i / 10) % 2) ? 0.1 : -0.06)); p.setXYZ(i, q.x + (p.getX(i) - q.x) * f, p.getY(i), q.z + (p.getZ(i) - q.z) * f); }
  tg.computeVertexNormals(); gs.push(paint(flat(tg), (a, b) => { const v = 0.75 + (Math.floor(b * 6) % 2) * 0.2; return [0.46 * v, 0.33 * v, 0.2 * v]; }));
  const top = c.getPoint(1);
  for (let k = 0; k < 13; k++) { const a = (k / 13) * TAU + (k % 2) * 0.2, len = 2.3 + (k % 3) * 0.25, up = k % 2 ? 0.75 : 0.35, n = 22, pos = [], ix = [];
    for (let i = 0; i <= n; i++) { const t = i / n, d = t * len, h = up * Math.sin(t * 2.2) * 1.1 - t * t * 1.5, w = 0.55 * Math.sin(Math.PI * Math.pow(t, 0.65)) * (i % 2 ? 1 : 0.62) + 0.01; for (const sd of [-1, 0, 1]) { const px = Math.cos(a) * d - Math.sin(a) * w * sd, pz = Math.sin(a) * d + Math.cos(a) * w * sd; pos.push(top.x + px, top.y + h - Math.abs(sd) * w * 0.55, top.z + pz); } if (i < n) { const b = i * 3; ix.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); gs.push(paint(flat(g), (px, py, pz) => { const v = 0.75 + noise(px * 5, pz * 5) * 0.5; return [0.2 * v, 0.52 * v, 0.13 * v]; })); }
  for (let k = 0; k < 4; k++) { const g = new THREE.SphereGeometry(0.17, 10, 8); g.translate(top.x + Math.cos(k * 1.7) * 0.22, top.y - 0.2, top.z + Math.sin(k * 1.7) * 0.22); gs.push(paint(flat(g), () => [0.35, 0.2, 0.1])); }
  const m = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })); m.position.set(x, y, z); m.scale.setScalar(s); return m;
}
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d, w > 5 ? 90 : 4, 1, d > 0.6 ? 12 : 1); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const cyl = (a, b, h, x, y, z, rx = 0, rz = 0, n = 14) => { const g = new THREE.CylinderGeometry(a, b, h, n); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return g; };
const woodPaint = (base) => (g) => paint(g, (x, y, z) => { const v = 0.55 + noise(x * 2.2 + 9, z * 2.2 + y * 7) * 0.4 + noise(x * 1.1, z * 26 + y * 26) * 0.35; return base.map((c) => c * v); });

function wreck() {
  const gs = [], w = woodPaint([0.3, 0.19, 0.12]);
  for (let i = 0; i < 9; i++) { const t = i / 8, c = new THREE.CatmullRomCurve3([[-1.9, 2.2], [-1.8, 0.6], [0, -0.7], [1.8, 0.6], [1.9, 2.2]].map(([a, b]) => new THREE.Vector3(a * Math.sin(0.5 + t * 2.1), b - (i % 3 === 1 ? 0.5 : 0), (t - 0.5) * 9))); gs.push(new THREE.TubeGeometry(c, 20, 0.13, 6)); }
  for (let k = 0; k < 7; k++) { const a = -0.2 + k * 0.32; for (const s of [-1, 1]) if ((k * 3 + s) % 4) gs.push(box(0.1, 0.34, 8 - k * 0.4, s * (0.7 + Math.sin(a) * 1.1), -0.4 + k * 0.38, 0, 0, 0, s * 0.3)); }
  gs.push(cyl(0.13, 0.2, 8.5, 0, 3.6, 0.8), cyl(0.08, 0.1, 4.4, 0, 5.4, 0.8, 0, Math.PI / 2), cyl(0.07, 0.09, 3, 0, 6.9, 0.8, 0, Math.PI / 2));
  const m = new THREE.Mesh(w(merge(gs)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const sail = new THREE.PlaneGeometry(3.6, 2.6, 18, 14), p = sail.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * (1 - 0.12 * noise(y * 3, 1)), Math.max(y, -1.3 + noise(x * 4, 2) * 1.3), Math.cos(x * 0.8) * 0.5 * (1.3 - Math.abs(y) * 0.3)); } sail.computeVertexNormals(); sail.translate(0, 4.05, 0.8);
  const sm = new THREE.Mesh(sail, new THREE.MeshStandardMaterial({ color: 0xc9b190, side: THREE.DoubleSide, roughness: 1 }));
  const g = new THREE.Group(); g.add(m, sm); g.position.set(10.5, -0.3, -19); g.rotation.set(0.12, -0.7, 0.2); g.scale.setScalar(1.15); return g;
}
function torii() {
  const gs = []; for (const s of [-1, 1]) { gs.push(cyl(0.42, 0.55, 14, s * 4.2, 1, 0, 0, s * 0.045, 24), cyl(0.7, 0.75, 0.8, s * 4.5, 0.2, 0, 0, 0, 24)); }
  gs.push(box(10.6, 0.55, 0.5, 0, 5.6, 0), box(0.7, 1.1, 0.4, 0, 6.5, 0));
  const beam = (w, h, d, y, c) => { const g = new THREE.BoxGeometry(w, h, d, 40, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + y + Math.pow(Math.abs(x) / (w / 2), 2.6) * c); } g.computeVertexNormals(); return g; };
  gs.push(beam(12, 0.6, 0.8, 7.5, 0.55));
  const red = new THREE.Mesh(paint(merge(gs), (x, y, z) => { const v = 0.75 + noise(x * 3, y * 1.4) * 0.35; return y < 0.7 ? [0.07, 0.08, 0.1] : [0.85 * v, 0.1 * v, 0.05 * v]; }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x8a1408, emissiveIntensity: 0.35 }));
  const cap = new THREE.Mesh(beam(13.2, 0.35, 1.15, 8.0, 0.75), new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.5 }));
  const g = new THREE.Group(); g.add(red, cap);
  const lm = new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xff8a2a, emissiveIntensity: 5 }); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14).scale(1, 1.25, 1), lm); l.position.set(s * 3, 4.6, 0); g.add(l); }
  g.position.set(0, 0, -26); return g;
}
function dock(idx) {
  const gs = [], w = woodPaint([[0.56, 0.37, 0.22], [0.42, 0.25, 0.17], [0.2, 0.2, 0.26]][idx]);
  for (let i = 0; i < 9; i++) gs.push(box(16, 0.16, 0.86, (i % 2) * 0.08, 1.05 + (i % 3) * 0.012, 4.3 + i * 0.92));
  gs.push(box(16.2, 0.34, 0.26, 0, 0.8, 4.0)); for (const s of [-1, 1]) { gs.push(cyl(0.24, 0.28, 5, s * 6.5, 0.1, 3.95), cyl(0.24, 0.28, 5, s * 2.6, -1.7, 4.15)); for (let k = 0; k < 4; k++) { const t = new THREE.TorusGeometry(0.29, 0.055, 8, 20); t.rotateX(Math.PI / 2); t.translate(s * 6.5, 1.5 + k * 0.1, 3.95); gs.push(paint(flat(t), () => [0.85, 0.75, 0.5])); } }
  const wood = new THREE.Mesh(mergeGeometries(gs.map((g) => (g.attributes.color ? g : w(flat(g))))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); wood.receiveShadow = true;
  const g = new THREE.Group(); g.add(wood);
  for (const s of [-1, 1]) { const f = new THREE.Mesh(merge([box(0.5, 0.07, 0.5, s * 6.5, 3.42, 3.95), box(0.5, 0.07, 0.5, s * 6.5, 2.72, 3.95), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(0.05, 0.7, 0.05, s * 6.5 + a * 0.2, 3.07, 3.95 + b * 0.2)))]), new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.4, metalness: 0.6 })); const l = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: idx ? 6 : 1.2 })); l.position.set(s * 6.5, 3.05, 3.95); g.add(f, l); }
  return g;
}
