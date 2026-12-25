import * as THREE from 'three';
import { L_ABOVE, NR, G } from './world.js';
import { R, TAU, clamp, lerp, sstep } from './util.js';

const MAX = 2600;
export class FX {
  constructor(scene, water) {
    this.scene = scene; this.water = water; this.rip = 0; this.n = 0; this.P = [];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { p: at('iP', 3), v: at('iV', 3), c: at('iC', 4), k: at('iK', 4) }; g.instanceCount = 0; this.g = g;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 iP,iV;attribute vec4 iC,iK;varying vec2 vU;varying vec4 vC;varying vec2 vK;
      void main(){vU=position.xy;vC=iC;vK=iK.yz;vec4 mv=viewMatrix*vec4(iP,1.);vec3 vv=(viewMatrix*vec4(iV,0.)).xyz;vec2 q=position.xy;
      float sp=length(vv.xy);if(iK.w>0.&&sp>.01){vec2 d=vv.xy/sp;float st=1.+min(sp*iK.w,5.);q=d*q.y*st+vec2(d.y,-d.x)*q.x;}else{float a=iK.w<0.?-iK.w:0.;q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;}
      mv.xy+=q*iK.x;gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `varying vec2 vU;varying vec4 vC;varying vec2 vK;
      void main(){float r=length(vU);float a;float k=vK.x;
      if(k<.5)a=smoothstep(1.,.0,r);                       // 0: ソフト
      else if(k<1.5)a=smoothstep(1.,.55,r)*.85+smoothstep(.4,.0,length(vU-vec2(-.25,.3)))*.6; // 1: 水滴
      else if(k<2.5){float s=max(0.,1.-abs(vU.x)*9.)*(1.-abs(vU.y))+max(0.,1.-abs(vU.y)*9.)*(1.-abs(vU.x));a=clamp(s+smoothstep(.35,0.,r)*1.2,0.,2.);} // 2: きらめき
      else if(k<3.5)a=smoothstep(1.,.93,r)*smoothstep(.62,.9,r);  // 3: リング
      else a=smoothstep(1.,.88,r)*smoothstep(.72,.88,r)*.8+smoothstep(.25,.05,length(vU-vec2(-.35,.4)))+smoothstep(1.,.9,r)*.13; // 4: 泡
      a*=vC.a;gl_FragColor=vec4(vC.rgb*a,min(a,1.)*(1.-vK.y));}` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.layers.set(L_ABOVE); scene.add(this.mesh);
    // 水柱
    this.cols = []; const cg = new THREE.CylinderGeometry(1, 1, 1, 48, 24, true); cg.translate(0, 0.5, 0);
    this.colMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uS: { value: 1 }, uSeed: { value: 0 }, uTint: { value: new THREE.Color(0.8, 0.95, 1) } },
      vertexShader: `uniform float uT,uS,uSeed;varying vec2 vU;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.2)))*43758.5);}float n(float x,float s){float i=floor(x);return mix(h(vec2(mod(i,12.),s)),h(vec2(mod(i+1.,12.),s)),smoothstep(0.,1.,fract(x)));}
      void main(){vU=uv;float a=uv.x*6.28318;float spike=.55+.75*n(uv.x*12.,uSeed);float up=uv.y;float H=uS*2.6*spike*(sin(min(uT*2.3,1.)*1.57)-max(uT-.38,0.)*1.75);H=max(H,-.4);
      float rad=uS*(.32+.55*uT+up*up*(.22+.75*uT));vec3 p=vec3(cos(a)*rad,up*H,sin(a)*rad);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform float uT,uSeed;uniform vec3 uTint;varying vec2 vU;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.2)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(vec2(mod(i.x,16.),i.y)),h(vec2(mod(i.x+1.,16.),i.y)),f.x),mix(h(vec2(mod(i.x,16.),i.y+1.)),h(vec2(mod(i.x+1.,16.),i.y+1.)),f.x),f.y);}
      void main(){float v=n(vec2(vU.x*16.,vU.y*5.-uT*7.+uSeed))*.55+n(vec2(vU.x*48.,vU.y*9.-uT*10.))*.45;float th=.18+vU.y*.42+uT*.42;float a=smoothstep(th,th+.16,v)*(1.-smoothstep(.7,1.,uT));
      gl_FragColor=vec4(mix(uTint*.8,vec3(1.32),smoothstep(.4,.85,v)),a*.88);}` });
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(cg, this.colMat()); c.visible = false; c.frustumCulled = false; c.renderOrder = 18; c.layers.set(L_ABOVE); scene.add(c); this.cols.push(c); } this.ci = 0;
    // 稲妻
    this.bolts = []; const BN = 26; for (let i = 0; i < 12; i++) { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BN * 2 * 3), 3)); const s = new Float32Array(BN * 2), ix = []; for (let k = 0; k < BN; k++) { s[k * 2] = -1; s[k * 2 + 1] = 1; if (k < BN - 1) ix.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2); } bg.setAttribute('s', new THREE.BufferAttribute(s, 1)); bg.setIndex(ix);
      const b = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() }, a: { value: 0 } }, vertexShader: 'attribute float s;varying float v;void main(){v=s;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;uniform float a;varying float v;void main(){float d=1.-abs(v);gl_FragColor=vec4((c*pow(d,2.)*1.5+vec3(4.)*pow(d,9.))*a,1.);}' })); b.visible = false; b.frustumCulled = false; b.renderOrder = 25; b.layers.set(L_ABOVE); b.userData = { t: 0 }; scene.add(b); this.bolts.push(b); }
    this.zap = null;
    // メダル
    const pts = [[0, 0.03], [0.16, 0.03], [0.175, 0.045], [0.215, 0.045], [0.23, 0.03], [0.23, -0.03], [0.215, -0.045], [0.175, -0.045], [0.16, -0.03], [0, -0.03]].map((a) => new THREE.Vector2(...a));
    const lg = new THREE.LatheGeometry(pts, 26); lg.rotateX(Math.PI / 2); this.CN = 460; this.coin = new THREE.InstancedMesh(lg, new THREE.MeshStandardMaterial({ color: 0xffbe3a, metalness: 0.85, roughness: 0.26, emissive: 0xa85a00, emissiveIntensity: 0.65, side: THREE.DoubleSide }), this.CN); this.coin.frustumCulled = false; this.coin.layers.set(L_ABOVE); this.coin.count = 0; scene.add(this.coin); this.coins = [];
    // 後光
    this.rays = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: G.uTime, c: { value: new THREE.Color(1, 0.8, 0.3) }, a: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float uT,a;uniform vec3 c;void main(){float r=length(v),t=atan(v.y,v.x);float k=smoothstep(.1,.9,.5+.5*sin(t*14.+uT*.8))*.6+smoothstep(.2,.9,.5+.5*sin(t*9.-uT*.5))*.4;float f=smoothstep(1.,.05,r);gl_FragColor=vec4(c*(k*f*.75+pow(f,3.)*.35)*a,1.);}' })); this.rays.visible = false; this.rays.renderOrder = -5; this.rays.layers.set(L_ABOVE); scene.add(this.rays);
  }
  p(o) { if (this.P.length < MAX) this.P.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, dr: 0, s: 0.1, s1: null, r: 1, gg: 1, b: 1, a: 1, k: 0, add: 0, st: 0, rot: 0, t: 0, l: 1, ...o }); }
  ripple(x, z, amp) { const v = this.water.material.uniforms.uRip.value[this.rip++ % NR]; v.set(x, z, G.uTime.value, amp); }
  splash(x, z, s = 1, col = true) {
    this.ripple(x, z, 0.6 + s * 0.7); const n = Math.min(260, 26 + s * 62) | 0;
    for (let i = 0; i < n; i++) { const a = R(TAU), o = R(0.2, 1) * (0.7 + s * 0.75), v = R(1.6, 4.6) * Math.sqrt(0.5 + s * 0.8); this.p({ x: x + Math.cos(a) * s * 0.25, y: 0.05, z: z + Math.sin(a) * s * 0.25, vx: Math.cos(a) * o * 1.4, vy: v, vz: Math.sin(a) * o * 1.4, g: -9.5, s: R(0.018, 0.06) * (0.8 + s * 0.35), k: 1, st: 0.16, r: 1.12, gg: 1.24, b: 1.3, a: 0.92, l: R(0.7, 1.5), wat: 1 }); }
    for (let i = 0; i < 8 + s * 9; i++) { const a = R(TAU), v = R(0.3, 1.2) * s; this.p({ x: x + Math.cos(a) * s * 0.3, y: 0.15, z: z + Math.sin(a) * s * 0.3, vx: Math.cos(a) * v, vy: R(0.4, 1.8) * s, vz: Math.sin(a) * v, g: -1.6, dr: 1.2, s: 0.2 * s, s1: 0.75 * s, k: 0, r: 1.3, gg: 1.45, b: 1.5, a: 0.2, l: R(0.6, 1.2) }); }
    if (col) { const c = this.cols[this.ci++ % this.cols.length]; c.visible = true; c.position.set(x, -0.1, z); c.userData.t = 0; c.userData.d = 0.75 + s * 0.14; c.material.uniforms.uS.value = s; c.material.uniforms.uSeed.value = R(50); }
  }
  burst(x, y, z, n, o = {}) { const { c = [1, 0.85, 0.35], v = 4, s = 0.12, k = 2, g = -3, l = 1, add = 1, i: I = 2.4 } = o; for (let i = 0; i < n; i++) { const a = R(TAU), u = R(-1, 1), q = Math.sqrt(1 - u * u), w = R(0.35, 1) * v; this.p({ x, y, z, vx: Math.cos(a) * q * w, vy: u * w + v * 0.25, vz: Math.sin(a) * q * w, g, dr: 1.4, s: R(0.5, 1.3) * s, s1: 0, k, add, r: c[0] * I, gg: c[1] * I, b: c[2] * I, l: R(0.5, 1.2) * l, rot: -R(3) }); } }
  ring(x, y, z, s, c = [1, 1, 1], l = 0.5, I = 1.6) { this.p({ x, y, z, s: s * 0.15, s1: s, k: 3, add: 1, r: c[0] * I, gg: c[1] * I, b: c[2] * I, l }); }
  bubbles(x, y, z, n) { for (let i = 0; i < n; i++) this.p({ x: x + R(-0.3, 0.3), y: Math.max(y, 0.03), z: z + R(-0.3, 0.3), vx: R(-0.2, 0.2), vy: 0.02, vz: R(-0.2, 0.2), s: R(0.03, 0.09), k: 4, a: 0.7, l: R(0.4, 1.1) }); }
  bolt(a, b, w, col, life = 0.12) { const m = this.bolts.find((q) => !q.visible) || this.bolts[0]; const p = m.geometry.attributes.position, n = p.count / 2, d = b.clone().sub(a), len = d.length(), cam = this.cam.position, A = new THREE.Vector3(), S = new THREE.Vector3(), pts = []; let ox = 0, oy = 0, oz = 0; for (let i = 0; i < n; i++) { const t = i / (n - 1), e = Math.sin(t * Math.PI), j = len * 0.055; ox = ox * 0.6 + R(-j, j); oy = oy * 0.6 + R(-j, j); oz = oz * 0.6 + R(-j, j); pts.push(a.clone().addScaledVector(d, t).add(new THREE.Vector3(ox * e, oy * e, oz * e))); }
    for (let i = 0; i < n; i++) { A.copy(pts[Math.min(i + 1, n - 1)]).sub(pts[Math.max(i - 1, 0)]); S.copy(cam).sub(pts[i]).cross(A).normalize().multiplyScalar(w * (1 - 0.4 * i / n)); p.setXYZ(i * 2, pts[i].x - S.x, pts[i].y - S.y, pts[i].z - S.z); p.setXYZ(i * 2 + 1, pts[i].x + S.x, pts[i].y + S.y, pts[i].z + S.z); } p.needsUpdate = true; m.material.uniforms.c.value.set(...col); m.visible = true; m.userData.t = m.userData.l = life; return pts; }
  coinsBurst(x, y, z, n, tz) { for (let i = 0; i < n && this.coins.length < this.CN; i++) this.coins.push({ x: x + R(-0.6, 0.6), y: y + R(-0.3, 0.3), z, vx: R(-2.6, 2.6), vy: R(3, 7.5), vz: R(-0.2, 1) * tz, rx: R(6), ry: R(6), wx: R(-12, 12), wy: R(-12, 12), t: -i * 0.012, l: R(1.6, 2.4) }); }
  coinRain(x, y, z, n, w) { for (let i = 0; i < n && this.coins.length < this.CN; i++) this.coins.push({ x: x + R(-w, w), y: y + R(0, 1.5), z: z + R(-1.5, 1), vx: R(-0.5, 0.5), vy: R(-3, 0), vz: 0, rx: R(6), ry: R(6), wx: R(-12, 12), wy: R(-12, 12), t: -i * 0.009, l: R(1.5, 2.2) }); }
  update(dt, rdt) {
    const P = this.P, { p, v, c, k } = this.a; let n = 0;
    for (let i = P.length - 1; i >= 0; i--) { const q = P[i]; q.t += dt / q.l; if (q.t >= 1) { P[i] = P[P.length - 1]; P.pop(); continue; } q.vy += q.g * dt; const f = q.dr ? Math.exp(-q.dr * dt) : 1; q.vx *= f; q.vy *= f; q.vz *= f; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.wat && q.y < 0 && q.vy < 0) { if (Math.random() < 0.05) this.p({ x: q.x, y: 0.05, z: q.z, s: 0.02, s1: 0.16, k: 3, a: 0.4, l: 0.35 }); q.t = 2; } }
    for (const q of P) { if (q.t >= 1 || n >= MAX) continue; const s = q.s1 === null ? q.s : lerp(q.s, q.s1, 1 - (1 - q.t) * (1 - q.t)), a = q.a * (q.k === 0 ? Math.sin(Math.min(1, q.t * 4 + 0.15) * Math.PI / 2) * (1 - q.t) : 1 - q.t * q.t * q.t); p.setXYZ(n, q.x, q.y, q.z); v.setXYZ(n, q.vx, q.vy, q.vz); c.setXYZW(n, q.r, q.gg, q.b, a); k.setXYZW(n, s, q.k, q.add, q.rot ? q.rot - q.t : q.st); n++; }
    this.g.instanceCount = n; for (const a of [p, v, c, k]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    for (const m of this.cols) if (m.visible) { m.userData.t += dt / m.userData.d; if (m.userData.t > 1) m.visible = false; m.material.uniforms.uT.value = m.userData.t; }
    for (const b of this.bolts) if (b.visible) { b.userData.t -= rdt; if (b.userData.t <= 0) b.visible = false; b.material.uniforms.a.value = clamp(b.userData.t / b.userData.l) * R(0.7, 1.2); }
    const M = new THREE.Matrix4(), E = new THREE.Euler(); let cn = 0;
    this.coins = this.coins.filter((q) => { q.t += dt; if (q.t < 0) return true; q.vy -= 11 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.wx * dt; q.ry += q.wy * dt; if (q.t > q.l) return false; const s = clamp((q.l - q.t) * 4) * 0.8; M.makeRotationFromEuler(E.set(q.rx, q.ry, 0)); M.scale(new THREE.Vector3(s, s, s)); M.setPosition(q.x, q.y, q.z); this.coin.setMatrixAt(cn++, M); return true; });
    this.coin.count = cn; this.coin.instanceMatrix.needsUpdate = true;
  }
}

export const RODS = [
  { id: 'light', name: 'ライトロッド', cost: 5, price: 0, pow: 1, str: 1, col: 0x29b6ff, acc: 0xffffff, sp: 'スパークボルト', spc: [0.35, 0.8, 1.6], desc: 'あつかいやすい入門竿' },
  { id: 'strong', name: 'バーニングロッド', cost: 30, price: 500, pow: 1.75, str: 1.7, col: 0xff3a22, acc: 0xffc020, sp: 'バーニングストライク', spc: [1.7, 0.5, 0.12], desc: '大物とわたりあう剛竿' },
  { id: 'legend', name: '龍神ロッド', cost: 150, price: 20000, pow: 2.9, str: 2.6, col: 0x7a3aff, acc: 0xffd84a, sp: 'ドラゴンサンダー', spc: [1.2, 0.5, 1.8], desc: '伝説をねじふせる神の竿' },
];
export class Rig {
  constructor(scene) {
    this.g = new THREE.Group(); scene.add(this.g); this.N = 30; this.M = 10; const n = this.N, m = this.M;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 3), 3)); const ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; ix.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); } g.setIndex(ix);
    this.rod = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, clearcoat: 1, metalness: 0.25, side: THREE.DoubleSide })); this.rod.frustumCulled = false;
    this.rm = new THREE.MeshPhysicalMaterial({ color: 0xdde4ee, metalness: 0.9, roughness: 0.2, clearcoat: 1 }); this.ra = new THREE.MeshPhysicalMaterial({ color: 0x29b6ff, metalness: 0.5, roughness: 0.25, clearcoat: 1 }); const dk = new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.5 });
    const reel = this.reel = new THREE.Group(), cy = (r, r2, h, mat, y = 0) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, 40), mat); q.rotation.z = Math.PI / 2; q.position.x = y; return q; };
    reel.add(cy(0.3, 0.3, 0.34, this.rm), cy(0.4, 0.4, 0.07, this.ra, 0.18), cy(0.4, 0.4, 0.07, this.ra, -0.18), cy(0.33, 0.33, 0.2, new THREE.MeshStandardMaterial({ color: 0xf4f8d0, roughness: 0.7 })), cy(0.15, 0.2, 0.1, this.rm, 0.25), cy(0.15, 0.2, 0.1, this.rm, -0.25));
    this.hand = new THREE.Group(); this.hand.position.x = 0.34; const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.72), this.rm); this.hand.add(arm); for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14).scale(1.35, 1, 1), dk); k.position.set(0.12, 0, s * 0.34); this.hand.add(k); } reel.add(this.hand);
    this.guides = []; for (let i = 0; i < 6; i++) { const q = new THREE.Mesh(new THREE.TorusGeometry(0.085 - i * 0.009, 0.014, 8, 20), this.rm); this.guides.push(q); this.g.add(q); }
    this.g.add(this.rod, reel);
    const LN = this.LN = 34, lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LN * 6), 3)); const li = []; for (let i = 0; i < LN - 1; i++) li.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); lg.setIndex(li); this.line = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })); this.line.frustumCulled = false; this.line.renderOrder = 10; this.g.add(this.line);
    const lu = this.lure = new THREE.Group(), b1 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 28, 14, 0, TAU, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xff2a2a, roughness: 0.2, clearcoat: 1, emissive: 0x550000 })), b2 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 28, 14, 0, TAU, Math.PI / 2, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.2, clearcoat: 1 })), st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.34, 10), new THREE.MeshStandardMaterial({ color: 0xffd02a, emissive: 0x664400 })); st.position.y = 0.3; const bd = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 32).rotateX(Math.PI / 2), dk); lu.add(b1, b2, st, bd); this.g.add(lu);
    this.g.traverse((o) => o.layers.set(L_ABOVE)); this.base = new THREE.Vector3(3.5, 2.55, 7.1); this.tip = new THREE.Vector3(); this.lp = new THREE.Vector3(0, 3, 2); this.lv = new THREE.Vector3(); this.tilt = 0; this.bend = 0; this.pull = 0; this.spin = 0; this.setRod(0);
  }
  setRod(i) { this.ri = i; this.r = RODS[i]; this.ra.color.set(this.r.col); }
  // target: ライン先端 / tension 0..1
  update(dt, target, tension, tilt, lift, cam, glow = 0) {
    const e = 1 - Math.exp(-9 * dt); this.tilt += (tilt - this.tilt) * e; this.bend += (tension - this.bend) * e; this.pull += (lift - this.pull) * e; const B = this.base, L = 6.4;
    const dir = new THREE.Vector3(-0.32 + this.tilt * 0.62, 0.62 + this.pull * 0.55, -1 + this.pull * 0.45).normalize(), to = target.clone().sub(B).normalize(), pts = [], up = new THREE.Vector3(0, 1, 0);
    const q = B.clone(), d = dir.clone(); for (let i = 0; i <= this.N; i++) { pts.push(q.clone()); const t = i / this.N, b = Math.pow(t, 2.2) * (0.02 + this.bend * 0.16); d.addScaledVector(to, b).normalize(); q.addScaledVector(d, L / this.N); }
    const P = this.rod.geometry.attributes.position, Nn = this.rod.geometry.attributes.normal, C = this.rod.geometry.attributes.color, m = this.M, c1 = new THREE.Color(this.r.col), c2 = new THREE.Color(this.r.acc), cc = new THREE.Color(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    for (let i = 0; i <= this.N; i++) { const t = i / this.N; Z.copy(pts[Math.min(i + 1, this.N)]).sub(pts[Math.max(0, i - 1)]).normalize(); X.crossVectors(up, Z).normalize(); Y.crossVectors(Z, X); const r = t < 0.17 ? 0.105 : lerp(0.07, 0.012, Math.pow((t - 0.17) / 0.83, 0.75)); if (t < 0.17) cc.set(i % 2 ? 0x2a2019 : 0x3b2c22); else { cc.copy(c1).multiplyScalar(lerp(1, 0.75, t)); if (i % 5 === 1) cc.copy(c2); } cc.multiplyScalar(1 + glow * 2.5);
      for (let j = 0; j <= m; j++) { const a = (j / m) * TAU, x = Math.cos(a), y = Math.sin(a), k = i * (m + 1) + j; const nx = X.x * x + Y.x * y, ny = X.y * x + Y.y * y, nz = X.z * x + Y.z * y; P.setXYZ(k, pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r); Nn.setXYZ(k, nx, ny, nz); C.setXYZ(k, cc.r, cc.g, cc.b); } }
    P.needsUpdate = Nn.needsUpdate = C.needsUpdate = true; this.tip.copy(pts[this.N]);
    const lo = (i) => { Z.copy(pts[i + 1]).sub(pts[i]).normalize(); return Z; };
    this.guides.forEach((g, k) => { const i = 8 + k * 4; lo(Math.min(i, this.N - 1)); X.crossVectors(up, Z).normalize(); Y.crossVectors(Z, X); g.position.copy(pts[i]).addScaledVector(Y, 0.1 - k * 0.008); g.lookAt(g.position.clone().add(Z)); });
    lo(3); X.crossVectors(up, Z).normalize(); Y.crossVectors(Z, X); this.reel.position.copy(pts[4]).addScaledVector(Y, 0.42); this.reel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.clone().negate(), Y, Z.clone().negate())); this.hand.rotation.x = this.spin;
    // ライン
    const A = this.line.geometry.attributes.position, sag = (1 - clamp(this.bend * 1.6)) * 0.13 * this.tip.distanceTo(target), W = new THREE.Vector3(), cp = cam.position; for (let i = 0; i < this.LN; i++) { const t = i / (this.LN - 1); W.lerpVectors(this.tip, target, t); W.y -= Math.sin(t * Math.PI) * sag; if (this.bend > 0.75) W.x += Math.sin(t * 40 + performance.now() * 0.09) * 0.012 * (this.bend - 0.75) * 4; X.subVectors(target, this.tip); Y.subVectors(cp, W); const w = 0.0011 * Y.length() + 0.002; X.cross(Y).normalize().multiplyScalar(w); A.setXYZ(i * 2, W.x - X.x, W.y - X.y, W.z - X.z); A.setXYZ(i * 2 + 1, W.x + X.x, W.y + X.y, W.z + X.z); } A.needsUpdate = true;
    const h = sstep(0.55, 1, this.bend); this.line.material.color.setRGB(1 + h * 1.5, 1 - h * 0.75, 1 - h * 0.85);
  }
}
