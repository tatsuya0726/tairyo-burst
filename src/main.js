import * as THREE from 'three';
import { makeWater, makeSky, makeStage, islets, STAGES, G, L_ABOVE, L_UNDER } from './world.js';
import { makeFish, proto, prebake, baked, release } from './fish.js';
import { SPECIES, POOL, BOSS, ORDER, RANKN } from './species.js';
import { FX, Rig, RODS } from './fx.js';
import { makePost } from './post.js';
import { UI, TEMPLATE, $ } from './ui.js';
import * as A from './audio.js';
import { clamp, lerp, damp, sstep, angDiff, R, pick, TAU } from './util.js';
const { sf } = A, V3 = THREE.Vector3;

document.body.insertAdjacentHTML('beforeend', TEMPLATE);
const DEV = location.hash.includes('dev'), KEY = 'tairyo-burst-1';
const save = Object.assign({ medals: 200, rods: [0], rod: 0, stages: [0], stage: 0, dex: {}, total: 0, mute: false, fever: 0 }, (() => { try { return DEV ? {} : JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const persist = () => { if (!DEV) try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 保存できない環境では続行 */ } };

const MOB = matchMedia('(pointer:coarse)').matches; let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); } catch { $('#start').textContent = 'この端末ではWebGLを利用できません'; throw new Error('no webgl'); }
document.body.prepend(renderer.domElement); const cvs = renderer.domElement;
// 長く裏に回したスマホなどで描画が失われたら、セーブを残したまま開き直す
cvs.addEventListener('webglcontextlost', (e) => e.preventDefault()); cvs.addEventListener('webglcontextrestored', () => location.reload());
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.1, 900); cam.position.set(0, 3, 12);
const water = makeWater(), sky = makeSky(); scene.add(water, sky);
const key = new THREE.DirectionalLight(0xffffff, 3); key.castShadow = true; key.shadow.mapSize.setScalar(MOB ? 1024 : 2048); Object.assign(key.shadow.camera, { left: -20, right: 20, top: 17, bottom: -17, near: 1, far: 60 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.05;
const rim = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x446688, 1), fill = new THREE.DirectionalLight(0xffffff, 0), flash = new THREE.PointLight(0xaaccff, 0, 40, 1.2);
for (const l of [key, rim, hemi, fill, flash]) { l.layers.enableAll(); scene.add(l); if (l.target) { scene.add(l.target); } }
key.target.position.set(0, -4, -8); fill.target.position.set(0, 2, -4);
const post = makePost(renderer, scene, cam, MOB ? 2 : 4), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
const wu = water.material.uniforms; wu.tScene.value = rt.texture; wu.tDepth.value = rt.depthTexture;
const fx = new FX(scene, water); fx.cam = cam; const rig = new Rig(scene);
const pm = new THREE.PMREMGenerator(renderer), envs = []; let stageG = null, S = STAGES[0];

const FV = 30, MULT = [1, 2, 5, 10], CALM = matchMedia('(prefers-reduced-motion:reduce)').matches;
const g = { streak: 0, rain: [], lv: 0, lf: -9, save, paused: false, st: 'load', t: 0, ts: 1, tsTo: 1, fish: [], fever: 0, shake: 0, bossT: 35, boss: null };
const ui = (g.ui = new UI(g)); ui.medal(save.medals, true);
// 画面全体の閃光は毎秒2回までに抑える（光の点滅への配慮）
const flashS = (v) => { const n = performance.now() / 1000; if (n - g.lf < 0.5) return; g.lf = n; g.flash = v * (CALM ? 0.25 : 1); };
const input = { down: false, x: 0, y: 0, tilt: 0, kx: 0, px: 0.5, moved: false };

// ---------- 画面サイズと画質 ----------
let W = 1, H = 1, asp = 1, q = Math.min(devicePixelRatio || 1, MOB ? 1.6 : 2), lite = false, fno = 0;
function resize() { W = innerWidth; H = innerHeight; asp = W / H; renderer.setPixelRatio(q); renderer.setSize(W, H); post.comp.setPixelRatio(q); post.comp.setSize(W, H); const s = 0.8 * q; rt.setSize(Math.max(2, (W * s) | 0), Math.max(2, (H * s) | 0)); wu.uRes.value.set(W * q, H * q); cam.aspect = asp; rig.base.x = asp < 0.8 ? 1.55 : 3.5; post.u.uAsp.value = asp; }
addEventListener('resize', resize);

// ---------- ステージ ----------
function setStage(i) {
  S = STAGES[i]; if (stageG) { scene.remove(stageG); stageG.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
  const c = (u, v) => u.value.setRGB(...v); G.uSun.value.set(...S.sun).normalize(); c(G.uSunCol, S.sunCol); c(G.uZen, S.zen); c(G.uHor, S.hor); c(G.uGlow, S.glow); c(G.uCloudCol, S.cloudCol); G.uCloud.value = S.cloud; G.uNight.value = S.night;
  wu.uAbs.value.set(...S.absorb); c(wu.uScat, S.scatter); c(wu.uDeep, S.deep); c(wu.uFog, S.fog); wu.uCau.value = S.caustic; post.u.uGrade.value.set(...S.grade);
  key.color.setRGB(...S.sunCol.map((v) => lerp(v, 1, 0.45))); key.intensity = S.sunI; key.position.set(S.sun[0] * 8, 22, -2); rim.color.setRGB(...S.sunCol); rim.intensity = S.sunI * 0.8; rim.position.copy(G.uSun.value).multiplyScalar(30); hemi.color.set(S.hemi[0]); hemi.groundColor.set(S.hemi[1]); hemi.intensity = 0.62 * S.amb;
  if (!envs[i]) { const es = new THREE.Scene(), sk = new THREE.Mesh(sky.geometry, sky.material); sk.frustumCulled = false; es.add(sk); const fl = new THREE.Mesh(new THREE.CircleGeometry(50, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(...S.scatter).multiplyScalar(0.9) })); fl.position.y = -4; es.add(fl); envs[i] = pm.fromScene(es, 0.02).texture; }
  scene.environment = envs[i]; scene.environmentIntensity = i === 2 ? 1.25 : 0.5; stageG = makeStage(S, i); scene.add(stageG); scene.fog = null;
  g.rain.forEach((r) => { scene.remove(r.m); r.m.userData.dispose(); }); g.rain = []; g.fish.forEach((f) => { scene.remove(f.m); f.m.userData.dispose(); }); g.fish = []; g.boss = null; g.bossT = 35; for (let k = 0; k < 15; k++) spawn(null, true);
}

// その海の魚だけを読み込む（模様は Worker で並列計算、形は1種ずつ）
const crew = (i) => [...new Set([...POOL[i].map((a) => a[0]), BOSS[i]])];
async function prep(i, bar) { const c = crew(i); let n = 0; await Promise.all(c.map((k) => prebake(k).then(() => bar?.(++n / c.length / 1.6)))); for (const k of c) { proto(k); bar?.(1 / 1.6 + (++n - c.length) / c.length / 2.7); await new Promise((r) => setTimeout(r)); } }
// 黄金の模様は遊んでいる裏で1種ずつ用意する
async function gilds(i) { for (const k of crew(i)) { if (save.stage !== i) return; if (k !== 'chest') await prebake(k, true); await new Promise((r) => setTimeout(r, 400)); } }

// ---------- 魚 ----------
const ZN = -15.5, ZF = 1.2; const xLim = () => clamp(11 * Math.max(0.5, asp / 1.6), 5.2, 14);
function spawn(id, inside, gold) {
  if (!id) { const p = POOL[save.stage]; const big = g.fish.filter((f) => f.sp.rank >= 3).length, ch = g.fish.some((f) => f.sp.chest); const o = p.filter(([k]) => !(SPECIES[k].rank >= 3 && big >= 4) && !(k === 'chest' && ch)); let r = R(o.reduce((s, a) => s + a[1], 0)); id = o[0][0]; for (const [k, w] of o) { if ((r -= w) <= 0) { id = k; break; } } }
  if (gold === undefined) { gold = Math.random() < (g.fever > 0 ? 0.35 : 0.025); if (gold && !baked(id, true)) { prebake(id, true); gold = false; } } const sp = SPECIES[id]; if (sp.chest) gold = false; const m = makeFish(id, gold), sd = pick([-1, 1]), L = m.userData.L;
  const f = { sp, m, gold, L, H: m.userData.H, U: m.userData.U, x: inside ? R(-xLim(), xLim()) : sd * (xLim() + (asp < 0.8 ? 3 : 8) + L), z: R(ZN, ZF - L * 0.3), y: -sp.depth * 0.72, lean: sp.type || sp.tent ? 0 : clamp((m.userData.H / L / Math.max(...sp.wid.map((a) => a[1])) - 0.75) * 0.75, 0.35, 0.95), yaw: inside ? R(TAU) : -sd * Math.PI / 2, pitch: 0, roll: 0, v: sp.spd, sm: 1, st: 'swim', t: 0, cd: 0, turn: 0 };
  f.m.rotation.order = 'YXZ'; if (!inside && sp.myth && sp.rank >= 4 && ['aim', 'wait'].includes(g.st)) { ui.band((id === 'rainbow' ? '虹色の魚影！！ ' : '幻の魚影！ ') + sp.name, id === 'rainbow' ? '#c01ea0' : '#5a28c0', 1800); sf.reach(id === 'rainbow' ? 3 : 2); } retarget(f); scene.add(m); g.fish.push(f); m.scale.setScalar(sp.boss ? 1 : R(0.95, 1.1) * (sp.rank === 1 ? 1.28 : sp.rank === 2 ? 1.14 : 1)); return f;
}
const retarget = (f) => { const l = xLim(); f.tx = R(-l, l); f.tz = R(ZN, ZF - f.L * 0.25); f.ty = -f.sp.depth * R(0.55, 0.88); f.sm = R(0.65, 1.2); };
const remove = (f) => { const i = g.fish.indexOf(f); if (i >= 0) g.fish.splice(i, 1); if (g.boss === f) { g.boss = null; g.bossT = R(70, 110); } scene.remove(f.m); f.m.userData.dispose(); };
function moveFish(f, dt) {
  if (f.st === 'appr') return rush(f, dt); const sp = f.sp, U = f.U; f.t += dt; f.cd -= dt; let tx = f.tx, tz = f.tz, ty = f.ty, sv = sp.spd * f.sm, tr = 1.5 / Math.sqrt(f.L * 0.5);
  if (f.st === 'flee') { sv = sp.spd * 4 + 2; tr *= 3; if (f.t > 2.2) { f.st = 'swim'; retarget(f); } } else if (f.st === 'nib') sv = f.nv;
  const dx = tx - f.x, dz = tz - f.z, ds = Math.hypot(dx, dz); if (f.st === 'swim' && ds < 1.2 + f.L * 0.3) retarget(f);
  const want = Math.atan2(dx, dz), ad = angDiff(f.yaw, want), yr = clamp(ad * 2, -tr, tr); if (f.st !== 'nib') f.yaw += yr * dt; f.turn = damp(f.turn, yr, 4, dt); f.v = damp(f.v, sv, 2.5, dt);
  f.x += Math.sin(f.yaw) * f.v * dt; f.z += Math.cos(f.yaw) * f.v * dt; const oy = f.y; f.y = damp(f.y, ty + Math.sin(f.t * 0.9) * 0.1, 0.9, dt);
  f.pitch = damp(f.pitch, clamp(-(f.y - oy) / Math.max(dt, 1e-3) / Math.max(f.v, 0.5) * 0.6, -0.5, 0.5), 3, dt); f.roll = damp(f.roll, -f.turn * 0.22, 3, dt);
  U.uTurn.value = clamp(f.turn * 0.12, -0.25, 0.25); U.uPh.value += dt * (2.2 + f.v * 3.4) / Math.sqrt(Math.max(0.5, f.L * 0.5)); if (sp.chest) { f.yaw += dt * 0.2; f.y = -sp.depth + Math.sin(f.t) * 0.12; if (Math.random() < dt * 5) fx.bubbles(f.x, 0.03, f.z, 1); }
  f.m.position.set(f.x, f.y, f.z); f.m.rotation.set(f.pitch, f.yaw, f.roll + f.lean); if (f.gold && Math.random() < dt * 5) fx.p({ x: f.x + R(-f.L, f.L) * 0.4, y: 0.12, z: f.z + R(-f.L, f.L) * 0.3, s: 0.24, s1: 0, k: 2, add: 1, r: 3, gg: 2.1, b: 0.6, l: 0.7, rot: -R(3) });
}
// ウキへ突進：口先を直接ウキへ寄せるので、周りを回り続けることがない
function rush(f, dt) {
  f.t += dt; const U = f.U, m = mouth(f), dx = g.lure.x - m.x, dz = g.lure.z - m.z, d = Math.hypot(dx, dz) || 1e-4, st = Math.min(d, clamp(2.6 + d * 2.3, 0, 20) * dt), ad = angDiff(f.yaw, Math.atan2(g.lure.x - f.x, g.lure.z - f.z)), dy = clamp(ad * 10, -9, 9);
  f.x += (dx / d) * st; f.z += (dz / d) * st; f.yaw += dy * dt; f.turn = damp(f.turn, dy * 0.25, 6, dt); f.v = 5; f.y = damp(f.y, -0.32 - f.H * 0.5, 5, dt); f.pitch = damp(f.pitch, 0, 5, dt); f.roll = damp(f.roll, -f.turn * 0.2, 5, dt);
  U.uTurn.value = clamp(f.turn * 0.12, -0.25, 0.25); U.uPh.value += (dt * 26) / Math.sqrt(Math.max(0.5, f.L * 0.5)); f.wk = (f.wk || 0) + dt; if (f.wk > 0.07) { f.wk = 0; fx.ripple(m.x, m.z, 0.5); fx.bubbles(f.x, 0.03, f.z, 2); fx.burst(m.x, 0.1, m.z, 3, { s: 0.09, v: 1.6, c: [0.6, 0.95, 1], l: 0.5 }); }
  f.m.position.set(f.x, f.y, f.z); f.m.rotation.set(f.pitch, f.yaw, f.roll + f.lean);
}
const mouth = (f) => new V3(f.x + Math.sin(f.yaw) * f.L * 0.5 * f.m.scale.x, f.y, f.z + Math.cos(f.yaw) * f.L * 0.5 * f.m.scale.x);

// ---------- 入力 ----------
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new V3(0, 1, 0), 0), aim = new V3(0, 0, -6);
function setPtr(e) { input.px = e.clientX / W; input.x = (e.clientX / W) * 2 - 1; input.y = -(e.clientY / H) * 2 + 1; input.sx = e.clientX; input.sy = e.clientY; }
cvs.addEventListener('pointerdown', (e) => { A.wake(); if (input.down) return; setPtr(e); input.down = true; input.id = e.pointerId; try { cvs.setPointerCapture(e.pointerId); } catch { /* 任意 */ } press(true); });
cvs.addEventListener('pointermove', (e) => { if (input.down && e.pointerId !== input.id) return; setPtr(e); input.moved = true; input.kb = false; }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (e.pointerId === input.id) input.down = false; }); cvs.addEventListener('contextmenu', (e) => e.preventDefault());
const keys = {}; addEventListener('keydown', (e) => { if (e.code === 'Escape' && g.paused && ui.close) ui.close(); if (g.paused) return; if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; keys[e.code] = true; if (e.code === 'Space') { if (document.activeElement?.blur) document.activeElement.blur(); if (g.st === 'result') $('#res .ok')?.click(); else if (g.st === 'rou') $('#rou .go').click(); else if (g.st === 'title') $('#start').click(); else press(false); } if (e.code === 'KeyE') special(); });
addEventListener('keyup', (e) => (keys[e.code] = false)); addEventListener('blur', () => { input.down = false; for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => A.suspend(document.hidden));
const reeling = () => input.down || keys.Space; const S0 = (s) => { g.st = s; g.t = 0; };
function press(ptr) {
  if (g.paused) return; const s = g.st;
  if (s === 'aim') { if (ptr) aimAt(); cast(); } else if (s === 'result' && g.t > 0.7) { $('#res .ok')?.click(); }
  else if (s === 'bite') hook(); else if (s === 'finish' && g.t > 0.25) land(true);
}
function aimAt() { ray.setFromCamera({ x: input.x, y: input.y }, cam); const p = ray.ray.intersectPlane(plane, new V3()); if (p) aim.copy(p); fixAim(); }
// タップした水面そのものが着水点。桟橋と岩の上だけ、いちばん近い水面へずらす
function fixAim() { aim.y = 0; aim.x = clamp(aim.x, -19, 19); aim.z = clamp(aim.z, -19, 3.1); for (const [x, z, s] of islets(save.stage)) { const r = s * 1.12, dx = aim.x - x, dz = aim.z - z, d = Math.hypot(dx, dz); if (d < r) { const k = d > 0.01 ? r / d : 0; aim.x = k ? x + dx * k : x - Math.sign(x) * r; aim.z = z + dz * k; } } }

// ---------- 進行 ----------
function toAim() { S0('aim'); ui.on('#rods', true); ui.on('#hud', true); g.tsTo = 1; A.music(g.fever > 0 ? 'fever' : S.id); if (save.medals < RODS[0].cost) { save.medals += 100; ui.medal(save.medals); ui.cut('海の神さまから 100枚！', 'good', 1900); persist(); } if (save.medals < RODS[save.rod].cost) { save.rod = 0; rig.setRod(0); } ui.rods(); }
function cast() { S0('cast'); sf.cast(); ui.on('#rods', false); ui.tag(null); g.from = rig.tip.clone(); g.to = aim.clone(); g.cand = null; }
function hook() {
  const f = g.cand, early = g.t < 0.38, rod = RODS[save.rod]; save.medals -= rod.cost; ui.medal(save.medals); persist(); ui.on('#bite', false); ui.on('#hud', false); ui.on('#rods', false); ui.hint('');
  g.F = { f, hp: 1, hpl: 1, cb: 0, mx: 0, pu: 0, lv: g.lv, max: f.sp.hp * 0.68 * (f.gold ? 1.15 : 1), ten: 0.25, sp: early ? 45 : 15, ph: 'calm', pt: 1.3, dir: 0, need: 0, good: false, msg: '長押しで巻け！', mc: '', x0: f.x, z0: f.z, stun: 0, warn: 0, tick: 0, gt: 0, gn: 0, ragec: 0 };
  if (early) g.F.hp -= f.sp.rank >= 4 ? 0.08 : 0.15; f.st = 'hook'; f.vx = 0; S0('fight'); ui.fightStart(f); sf.hit(early); ui.cut(early ? 'ジャストヒット！' : 'ヒット！', early ? 'gold' : 'hit', 1000); g.shake = 0.5 + f.sp.rank * 0.1; g.zoom = 0.7; fx.splash(f.x, f.z, 0.7 + f.L * 0.16); fx.ring(f.x, 0.4, f.z, 3 + f.L * 0.4, early ? [1, 0.8, 0.3] : [0.7, 0.95, 1], 0.55); g.stop = 0.09; A.music(f.sp.boss || f.sp.rank >= 4 ? 'boss' : 'fight');
  if (g.lv >= 2) setTimeout(() => g.st === 'fight' && ui.band(g.lv === 3 ? '超激アツ！！ メダル×10' : '激アツ！ メダル×5', g.lv === 3 ? '#c01ea0' : '#e06a00', 1000), 250);
  if (f.sp.rank >= 4) setTimeout(() => g.st === 'fight' && ui.band(RANKN[f.sp.rank] + '！ ' + f.sp.name, '#c0142c', 1300), g.lv >= 2 ? 1350 : 700);
}
function nextPhase(F) { const f = F.f, s = f.sp; if (F.ph !== 'calm') { F.ph = 'calm'; F.pt = R(0.9, 1.7) - s.rank * 0.06; F.dir = 0; return; }
  const rg = s.rank >= 2 && !s.chest && F.hp < 0.8 && F.ragec < 2 && Math.random() < 0.2 + s.rank * 0.06; if (rg) { F.ragec++; F.ph = 'rage'; F.pt = R(1.0, 1.4) + (s.rank > 3 ? 0.35 : 0); F.jt = 0; sf.rage(); g.shake = 0.35 + s.rank * 0.08; fx.splash(f.x, f.z, 0.7 + f.L * 0.12); } else { F.ragec = 0; F.ph = 'run'; F.pt = R(1.5, 2.4); F.dir = f.x > 4.5 ? -1 : f.x < -4.5 ? 1 : pick([-1, 1]); F.gn = 0; } }
function fight(dt) {
  const F = g.F, f = F.f, s = f.sp, rod = RODS[save.rod], rl = reeling() && !F.lock; if (F.stun > 0) F.stun -= dt; else if (!F.lock) { F.pt -= dt; if (F.pt <= 0) nextPhase(F); }
  const st = F.stun > 0, run = F.ph === 'run' && !st, rage = F.ph === 'rage' && !st, t = input.tilt, m = run ? -F.dir * t : 0; F.good = run && m > 0.35; F.need = run ? -F.dir : 0;
  const k = clamp(s.pow / rod.str, 0.45, 3); let d = 0, tr = 0;
  if (rl) { if (st) { d = 21; tr = -0.35; } else if (rage) { d = 2; tr = 1.25 * Math.max(k, 0.8); } else if (run) { d = m > 0.35 ? 17 : m > -0.2 ? 6 : 2; tr = m > 0.35 ? 0.08 * k : m > -0.2 ? 0.42 * k : 0.8 * k; } else { d = 11; tr = 0.18 * k; } } else tr = rage ? -0.5 + 0.28 * Math.max(0, k - 0.9) : -0.62;
  F.ten = clamp(F.ten + tr * dt, 0.04, 1.02); F.hp -= (d * rod.pow * dt * (1 + Math.min(F.cb, 60) / 120)) / F.max; if (rl && rage) F.cb = 0; else if (rl) { F.pu += dt * (st ? 17 : F.good ? 12 : 8); if (F.pu > 1) { F.pu -= 1; pulse(F, d * rod.pow, st); } } if (F.ten > 0.9) F.cb = 0; if (!rl && !rage && !st && !F.lock) F.hp = Math.min(1, F.hp + 0.014 * k * dt); F.hpl = Math.max(F.hp, damp(F.hpl, F.hp, 2.2, dt));
  F.sp = Math.min(100, F.sp + dt * (F.good && rl ? 26 : rage && !rl ? 20 : rl ? 11 : 0)); if (F.sp >= 100 && !F.rdy) { F.rdy = 1; sf.rise(); }
  F.gt += dt; if (F.good && rl && F.gt > 0.24) { F.gt = 0; sf.good(F.gn++); fx.burst(f.x, 0.35, f.z, 5, { s: 0.15, v: 2.4, c: [0.5, 1, 0.6] }); }
  F.msg = st ? 'チャンス！ 巻きまくれ！' : rage ? (rl ? '離せ！ 切れるぞ！' : 'いいぞ、こらえろ！') : run ? (F.good ? 'いいぞ！ そのまま！' : F.dir < 0 ? '竿を右へ倒せ！' : '竿を左へ倒せ！') : '長押しで巻け！'; F.mc = st || F.good ? 'good' : rage ? 'bad' : run ? 'warn' : '';
  // 音と振動
  F.tick += dt * (rl ? 15 + d * 0.5 : 0); rig.spin -= rl ? dt * (9 + d * 0.7) : 0; if (F.tick > 1) { F.tick = 0; sf.reel(F.ten); } F.warn += dt; if (F.ten > 0.75 && F.warn > 0.16) { F.warn = 0; sf.warn(); g.shake = Math.max(g.shake, 0.16); }
  // 魚の動き
  const tz = lerp(-0.6 - f.L * 0.18, F.z0, Math.pow(clamp(F.hp), 0.8)), vx = st ? 0 : run ? F.dir * (2.6 + s.spd * 0.8) * (F.good && rl ? 0.35 : 1) : rage ? Math.sin(f.t * 9) * 3 : Math.sin(f.t * 1.4) * 0.8 - f.x * 0.12; f.vx = damp(f.vx, vx, 4, dt); f.t += dt; f.x = clamp(f.x + f.vx * dt, -8.5, 8.5); f.z = damp(f.z, tz + (rage ? Math.sin(f.t * 7) * 0.4 : 0), 1.7, dt);
  let ty = -0.42 - f.H * 0.62, jy = 0; if (rage && s.rank >= 2) { const o = F.jt; F.jt += dt / 1.0; if (F.jt < 1) { jy = Math.sin(F.jt * Math.PI); if (o < 0.12 && F.jt >= 0.12) { fx.splash(f.x, f.z, 0.7 + f.L * 0.22); sf.splash(0.6 + f.L * 0.12); } if (o < 0.88 && F.jt >= 0.88) { fx.splash(f.x, f.z, 0.8 + f.L * 0.24); sf.splash(0.8 + f.L * 0.14); g.shake = 0.3 + f.L * 0.05; } } }
  f.y = damp(f.y, ty, 5, dt); const Y = f.y + jy * (1.2 + f.L * 0.3); const away = Math.PI, wy = run ? F.dir * 1.25 : rage ? away + Math.sin(f.t * 8) * 0.7 : away - clamp(f.vx, -1, 1) * 0.6; f.yaw += clamp(angDiff(f.yaw, wy), -1, 1) * 5 * dt; const jp = F.jt < 1 && rage ? -Math.cos(F.jt * Math.PI) * 0.85 : 0;
  f.m.position.set(f.x, Y, f.z); f.m.rotation.set(jp, f.yaw, f.lean + (rage ? Math.sin(f.t * 13) * 0.45 : f.vx * -0.05)); f.U.uPh.value += dt * (rage ? 26 : run ? 15 : 9) / Math.sqrt(Math.max(0.6, f.L * 0.4)); f.U.uTurn.value = Math.sin(f.t * (rage ? 11 : 3)) * (rage ? 0.35 : 0.08);
  F.sf = (F.sf || 0) + dt * (rage ? 14 : run ? 8 : 3); if (F.sf > 1) { F.sf = 0; fx.ripple(f.x + R(-0.3, 0.3), f.z, rage ? 1 : 0.45); for (let i = 0; i < (rage ? 14 : 5); i++) fx.p({ x: f.x + R(-0.4, 0.4) * f.L * 0.4, y: 0.05, z: f.z + R(-0.3, 0.3), vx: R(-1.5, 1.5) - f.vx * 0.25, vy: R(1, rage ? 4.5 : 2.4), vz: R(-1, 1), g: -9, s: R(0.02, 0.055), k: 1, st: 0.15, r: 0.9, gg: 1, b: 1, l: 0.8, wat: 1 }); }
  if (st && Math.random() < dt * 22) { const c = rod.spc, a = f.m.position; fx.bolt(new V3(a.x + R(-1, 1) * f.L * 0.4, a.y + R(0.2, 1), a.z + R(-0.5, 0.5)), new V3(a.x + R(-1, 1) * f.L * 0.4, a.y + R(-0.2, 1.1), a.z + R(-0.5, 0.5)), 0.05, c, 0.1); }
  ui.fight(F); if (F.ten >= 1) return snap(); if (F.hp <= 0 && !F.lock) { F.hp = 0; ui.fight(F); S0('finish'); g.tsTo = 0.45; ui.on('#fight', false); ui.on('#fin', true); sf.rise(); A.duck(0.35); }
}
// 巻くたびに出るダメージ数字・コンボ・飛び散るメダル
function pulse(F, d, st) {
  const f = F.f, p = f.m.position, cr = Math.random() < (st ? 0.3 : 0.13); F.cb++; F.mx = Math.max(F.mx, F.cb); if (cr) F.hp -= f.sp.rank >= 4 ? 0.006 : 0.02;
  const n = Math.round(d * R(8, 12) * (1 + Math.min(F.cb, 60) / 120) * (cr ? 3 : 1)); pv.set(p.x + R(-0.5, 0.5) * f.L * 0.5, Math.max(p.y, 0) + 0.9, p.z).project(cam); ui.num((pv.x + 1) / 2 * W + R(-40, 40), (1 - pv.y) / 2 * H + R(-30, 14), n, cr);
  sf.pop(F.cb, cr); g.shake = Math.max(g.shake, cr ? 0.42 : 0.17); fx.burst(p.x, 0.5, p.z, cr ? 16 : 4, { c: cr ? [1.3, 0.75, 0.2] : [0.6, 0.9, 1.2], v: cr ? 6 : 3, s: cr ? 0.17 : 0.1, l: 0.6 }); fx.coinsBurst(p.x, 0.5, p.z, cr ? 7 : 1, 0.5); if (cr) fx.ring(p.x, 0.5, p.z, 2.2, [1.2, 0.8, 0.3], 0.35);
  if (F.cb === 20 || F.cb === 50 || F.cb === 100) { ui.cut(F.cb + 'コンボ！', 'gold', 800); sf.rise(); fx.burst(p.x, 0.8, p.z, 50, { v: 8, s: 0.16 }); g.zoom = 0.6; }
}
function snap() { g.streak = 0; ui.streak(0); const f = g.F.f; sf.snap(); ui.on('#fight', false); ui.cut('ラインブレイク…', 'bad', 1500); g.shake = 0.7; f.st = 'flee'; f.t = 0; f.y = -1; retarget(f); fx.splash(f.x, f.z, 1.2); g.lure = null; S0('lost'); }
function special() {
  const F = g.F; if (g.st !== 'fight' || F.sp < 100 || F.lock || g.paused) return; F.sp = 0; F.rdy = 0; F.lock = 1; F.ten = 0.2; const f = F.f, rod = RODS[save.rod], c = rod.spc; const css = `rgb(${c.map((v) => Math.min(255, v * 170 + 30) | 0)})`; ui.band('必殺！ ' + rod.sp, css, 950); sf.charge(); A.duck(0.2); g.dark = 0.85; g.tsTo = 0.25; g.glow = 1; g.sp = { t: 0, n: 0, f, c, tier: save.rod };
}
function specialTick(rdt) {
  const s = g.sp; if (!s) return; s.t += rdt; const f = s.f, p = f.m.position, c = s.c; if (s.t < 0.95) { for (let i = 0; i < 3; i++) { const a = R(TAU), d = R(0.8, 2); fx.p({ x: rig.tip.x + Math.cos(a) * d, y: rig.tip.y + Math.sin(a) * d, z: rig.tip.z, vx: -Math.cos(a) * d * 7, vy: -Math.sin(a) * d * 7, s: 0.07, k: 0, add: 1, st: 0.12, r: c[0] * 3, gg: c[1] * 3, b: c[2] * 3, l: 0.14 * g.ts * 3 }); } return; }
  const beat = Math.floor((s.t - 0.95) / 0.13), tot = 5 + s.tier * 3; if (beat >= s.n && s.n < tot) { s.n++; const top = new V3(p.x + R(-9, 9), 7, p.z - R(9, 14)), hit = new V3(p.x + R(-0.3, 0.3) * f.L, 0, p.z + R(-0.3, 0.3)); const pts = fx.bolt(top, hit, 0.32 + s.tier * 0.1, c, 0.3); for (let k = 0; k < 2; k++) { const q = pts[8 + (R(10) | 0)]; fx.bolt(q, q.clone().add(new V3(R(-4, 4), -R(3, 7), R(-2, 2))), 0.12, c, 0.2); } fx.bolt(rig.tip.clone(), p.clone(), 0.13, c, 0.2);
    fx.burst(hit.x, 0.4, hit.z, 26, { c: c.map((v) => v / 1.4), v: 8, s: 0.17, g: -5 }); fx.ring(hit.x, 0.5, hit.z, 3.5 + s.tier, c, 0.5); fx.splash(hit.x, hit.z, 0.9 + s.tier * 0.3); g.shake = 1; if (s.n === 1) flashS(0.6); g.zoom = 1; ui.num(W / 2 + R(-0.2, 0.2) * W, H * R(0.25, 0.5), Math.round(R(700, 1300) * RODS[s.tier].pow), true); fx.coinsBurst(p.x, 0.6, p.z, 8, 0.6); if (s.n % 4 === 1) { flash.color.setRGB(...c); flash.position.set(p.x, 3, p.z); flash.intensity = 200; wu.uFlash.value = 1.7; } wu.uFlashCol.value.setRGB(...c.map((v) => v * 0.55)); wu.uFlashPos.value.set(p.x, p.z); if (s.n === 1) sf.thunder(); else sf.splash(1.2); g.F.hp = Math.max(0.0, g.F.hp - (0.3 + s.tier * 0.02) / tot * (f.sp.rank >= 5 ? 0.75 : 1)); }
  if (s.t > 0.95 + tot * 0.13 + 0.25) { g.sp = null; g.dark = 0; g.tsTo = 1; g.glow = 0; A.duck(1); g.F.lock = 0; g.F.stun = 2.6; g.F.ph = 'calm'; g.F.pt = 0.6; }
}
function land(just) {
  ui.on('#fin', false); const f = g.F.f; g.just = just && g.t > 0.45 && g.t < 1.15; S0('catch'); g.tsTo = 1; g.lure = null; A.duck(0.15); if (g.just) { ui.cut('一本釣り！！', 'gold', 1300); sf.hit(true); flashS(0.35); } else { ui.cut('それっ！', 'hit', 900); sf.hit(false); } g.zoom = 0.8;
  const L = f.L * f.m.scale.x, tf = Math.tan((camFov('catch') * Math.PI) / 360), wv = (f.sp.type === 'manta' ? 1.9 : f.sp.chest ? 1.7 : f.sp.tent ? 1.45 : f.sp.bill ? 1.2 : f.sp.dragon ? 1.16 : 1) * L; const w = Math.max(wv, 1.4), d = Math.max((w * 0.66) / (tf * asp), (Math.max(w * 0.4, f.H * 3.1)) / tf) + 0.8; const py = 2.5 + L * 0.13; g.show = { p: new V3(0, py, -5), d, dn: asp < 0.8 ? 0.2 : 0.17, tf, burst: 0 };
}
function catching(dt) {
  const f = g.F.f, s = g.show, t = g.t, L = f.L; if (t < 0.42) { f.x = damp(f.x, 0, 6, dt); f.z = damp(f.z, -5, 6, dt); f.y = -0.9 - L * 0.22; f.m.position.set(f.x, f.y, f.z); if (Math.random() < 0.5) fx.ripple(f.x + R(-0.4, 0.4), f.z + R(-0.4, 0.4), 0.8); return; }
  if (!s.burst) { s.burst = 1; const k = 1.0 + L * 0.3; fx.splash(0, -5, Math.min(k, 3.6)); fx.splash(0.3, -5.2, Math.min(k * 0.7, 2.6)); sf.splash(1 + L * 0.2); g.shake = 0.5 + Math.min(L * 0.1, 0.7); g.tsTo = 0.32; g.ts = 0.5; f.yaw = 0.3; if (f.sp.rank >= 3 || f.gold) { flashS(0.45); } }
  const u = clamp((t - 0.42) / 0.75), e = 1 - Math.pow(1 - u, 3), up = Math.sin(u * Math.PI) * (0.5 + L * 0.08); f.m.position.set(0, lerp(-1 - L * 0.25, s.p.y, e) + up, -5); f.m.rotation.set(lerp(-1.35, 0, sstep(0.25, 1, u)), Math.PI / 2 - 0.3 + (1 - sstep(0.0, 1, u)) * 0.9, 0); f.U.uPh.value += dt * 13 / Math.sqrt(Math.max(1, L * 0.4)); f.U.uTurn.value = Math.sin(t * 9) * 0.2 * (1 - u * 0.7);
  if (Math.random() < 0.9) for (let i = 0; i < 3; i++) fx.p({ x: f.m.position.x + R(-0.5, 0.5) * L * 0.7, y: f.m.position.y + R(-0.5, 0.5) * f.H, z: -5 + R(-0.4, 0.4), vy: R(-0.5, 1), vx: R(-1, 1), g: -8, s: R(0.02, 0.05), k: 1, st: 0.14, r: 0.9, gg: 1, b: 1, l: 0.9, wat: 1 });
  if (u > 0.55) g.tsTo = 1; if (t > 1.2) result();
}
function result() {
  const f = g.F.f, sp = f.sp; S0('result'); f.st = 'show'; const t = Math.pow(Math.random(), 1.5), sc = (g.just ? 0.12 : 0) + t, cm = Math.round(lerp(sp.cm[0], sp.cm[1], clamp(sc)) * (sc > 1 ? 1 + (sc - 1) * 0.5 : 1)); let md = sp.medal * (0.85 + 0.4 * clamp(sc)); const bonus = []; if (g.just) { md *= 1.2; bonus.push('一本釣り ×1.2'); } if (f.gold) { md *= 3; bonus.push('黄金 ×3'); } if (g.fever > 0) { md *= 2; bonus.push('フィーバー ×2'); } if (!sp.chest && clamp(sc) > 0.85) { md *= 1.3; bonus.push('特大サイズ ×1.3'); } let burst = 0; const lv = g.F.lv; if (lv) { md *= MULT[lv]; bonus.push(['', 'チャンス', '激アツ', '超激アツ'][lv] + ' ×' + MULT[lv]); } g.streak++; const sk = 1 + Math.min(g.streak - 1, 10) * 0.1; if (g.streak > 1) { md *= sk; bonus.push(g.streak + '連チャン ×' + sk.toFixed(1)); } if (g.F.mx >= 10) { const b = Math.round(g.F.mx * sp.rank * 0.5); md += b; bonus.push(g.F.mx + 'コンボ +' + b); }
  // 大漁バースト：海じゅうの魚が一斉に跳ねて、その分のメダルも入る
  if (lv >= 2 || f.gold || Math.random() < (g.fever > 0 ? 0.45 : 0.22)) { const n = 7 + lv * 3 + (g.fever > 0 ? 3 : 0), c = POOL[save.stage].filter(([k]) => SPECIES[k].rank <= 2 && k !== 'chest'); let b = 0; for (let i = 0; i < n; i++) { const k = pick(c)[0]; b += SPECIES[k].medal * 0.6; leapFish(k, Math.random() < 0.15, R(-1, 1) * g.show.d * 0.75 * Math.max(asp, 0.7), -5 - R(1.5, 5), g.show.p.y + R(0, 2.2), 0.25 + i * 0.11, 5); } b = Math.round(b); md += b; bonus.push('大漁バースト ' + n + '匹 +' + b); burst = n; }
  md = Math.round(md); const win = md >= 1500 ? 3 : md >= 400 ? 2 : md >= 120 || burst ? 1 : 0; ui.streak(g.streak);
  const d = save.dex[sp.id], nw = !d, rec = d && cm > d.max; save.dex[sp.id] = { n: (d?.n || 0) + 1, max: Math.max(d?.max || 0, cm), gold: d?.gold || f.gold }; if (nw) { const b = 10 * sp.rank * sp.rank; bonus.push('初ゲット +' + b); md += b; } save.total++; save.medals += md; const rou = sp.chest || sp.rank >= 4 || (sp.rank === 3 && Math.random() < 0.25); if (g.fever <= 0) save.fever = Math.min(100, save.fever + [0, 20, 32, 48, 75, 100][sp.rank] + lv * 8); persist();
  ui.result({ f, cm, medal: md, bonus, nw, rec, rou, win, burst }, () => { ui.on('#res', false); if (rou) { S0('rou'); ui.roulette(md, (m) => { const ex = Math.round(md * (m - 1)); save.medals += ex; persist(); ui.medal(save.medals); ui.cut(`+${ex.toLocaleString()}枚！`, 'gold', 1500); fx.coinsBurst(0, g.show.p.y, -4.4, 90, 0.6); setTimeout(done, 1300); }); } else done(); });
  A.duck(0.3); sf.fan(sp.rank >= 3 || f.gold); setTimeout(() => A.duck(1, 0.6), 2200); const c = [[1, 1, 1], [0.35, 0.75, 1], [0.4, 1, 0.7], [1, 0.72, 0.25], [1, 0.4, 0.55], [1, 0.55, 1]][f.gold ? 3 : sp.rank]; fx.rays.material.uniforms.c.value.setRGB(...c); fx.rays.visible = true; fx.coinsBurst(0, g.show.p.y, -5.6, Math.min(120, 24 + md / 5), 0.4); if (win) { fx.coinRain(0, g.show.p.y + g.show.d * 0.5, -4.2, 60 + win * 90, g.show.d * 0.8 * Math.max(asp, 0.6)); sf.jack(win); g.zoom = 0.9; g.shake = 0.3 + win * 0.18; if (win > 1) flashS(0.4); } fx.burst(0, g.show.p.y, -5, 60, { c, v: 5 + f.L * 0.5, s: 0.1 + g.show.d * 0.012, g: -2, l: 1.6 }); ui.on('#hud', true); ui.medal(save.medals); ui.on('#rods', false);
}
function done() { const f = g.F.f; remove(f); fx.rays.visible = false; g.F = null; ui.medal(save.medals); if (g.fever <= 0 && save.fever >= 100) { save.fever = 0; g.fever = FV; ui.band('大漁フィーバー突入！！ 全部×2', '#e0147a', 1700); sf.jack(3); flashS(0.5); fx.coinRain(0, 9, -5, 220, 11); for (let i = 0; i < 9 && g.fish.length < 26; i++) spawn(null, false); g.fish.forEach((q) => { q.x += q.st === 'swim' && Math.abs(q.x) > 14 ? -Math.sign(q.x) * 4 : 0; }); } toAim(); }

// ---------- カメラ ----------
const cp = new V3(0, 2, 13), cl = new V3(0, 2, -10), tp = new V3(), tl = new V3(); let cf = 50; const camFov = (s) => { const b = s === 'catch' || s === 'result' ? 42 : s === 'fight' || s === 'finish' ? 47 : 50; return asp < 0.8 ? b + 14 : b; };
function camera(rdt) {
  const s = g.st, po = asp < 0.8; let k = 3; if (s === 'title' || s === 'load') { const t = G.uTime.value; tp.set(Math.sin(t * 0.13) * 1.6, 1.75 + Math.sin(t * 0.5) * 0.12, 2.8); tl.set(Math.sin(t * 0.13) * 0.4, po ? 3.2 : 2.9, -14); k = 6; }
  else if ((s === 'fight' || s === 'finish') && g.F) { const f = g.F.f; const cz = f.z * 0.5 - 0.6, h = (po ? 17.5 : 16) + f.L * 0.25; tl.set(f.x * 0.35, 0, cz); tp.set(f.x * 0.35, h, cz + h * 0.23); if (g.sp) { tp.lerp(tl, 0.13); k = 7; } }
  else if ((s === 'catch' || s === 'result' || s === 'rou') && g.show) { const o = g.show, y = o.p.y; const sw = s === 'result' ? Math.sin(g.t * 0.35) * 0.1 : 0; tp.set(Math.sin(sw) * o.d, y * 0.82 + 0.1, o.p.z + o.d); tl.set(0, y - o.d * o.tf * (po ? 0.42 : 0.36), o.p.z); k = s === 'catch' ? 5.5 : 3; }
  else { const h = po ? 20 : 21; tl.set(0, 0, po ? -5.6 : -4.8); tp.set(0, h, tl.z + h * 0.235); }
  cp.x = damp(cp.x, tp.x, k, rdt); cp.y = damp(cp.y, tp.y, k, rdt); cp.z = damp(cp.z, tp.z, k, rdt); cl.x = damp(cl.x, tl.x, k, rdt); cl.y = damp(cl.y, tl.y, k, rdt); cl.z = damp(cl.z, tl.z, k, rdt); cf = damp(cf, camFov(s === 'rou' ? 'result' : s), 4, rdt);
  g.shake = Math.max(0, g.shake - rdt * 1.6); const q = g.shake * g.shake * 0.28 * (CALM ? 0.3 : 1), T = performance.now() * 0.001; cam.position.set(cp.x + Math.sin(T * 61) * q, Math.max(0.6, cp.y + Math.sin(T * 73 + 1) * q), cp.z); cam.lookAt(cl.x + Math.sin(T * 57 + 2) * q, cl.y + Math.sin(T * 67) * q, cl.z); cam.rotateZ(Math.sin(T * 53) * q * 0.06); cam.fov = cf; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

// ---------- 毎フレーム ----------
const ringM = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { t: G.uTime, a: { value: 1 }, c: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float t,a;uniform vec3 c;void main(){float r=length(v),an=atan(v.y,v.x);float k=smoothstep(.05,.02,abs(r-.62-.03*sin(t*5.)))+smoothstep(.045,.015,abs(r-.86))*step(.35,fract(an*1.2732+t*.5))+smoothstep(.09,.05,r);float o=smoothstep(.09,.05,abs(r-.62))*.35;gl_FragColor=vec4(mix(vec3(0.,.1,.2),c*1.3,clamp(k,0.,1.)),max(k,o)*a);}' })); ringM.renderOrder = 12; ringM.layers.set(L_ABOVE); ringM.position.y = 0.14; scene.add(ringM);
const pv = new V3(), lp = new V3(0, 3, 0), titleFish = { t: 2.2, m: null };
function step(rdt) {
  rdt = Math.min(rdt, 0.05); if (g.stop > 0) { g.stop -= rdt; } g.ts = damp(g.ts, g.tsTo, 9, rdt); const dt = g.paused ? 0 : g.stop > 0 ? 0 : rdt * g.ts, live = !g.paused; G.uTime.value += dt; if (live) { g.t += ['catch', 'finish'].includes(g.st) ? (g.st === 'finish' ? rdt : dt) : rdt; }
  const s = g.st; const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0); if (kx) input.kb = true; const tt = input.kb ? kx : clamp((input.px - 0.5) * 3.2, -1, 1); input.tilt = damp(input.tilt, tt, 10, rdt);
  if (live) {
    for (const f of [...g.fish]) if (!['hook', 'show'].includes(f.st)) moveFish(f, dt);
    if (s !== 'title' && s !== 'load') { const n = g.fever > 0 ? 24 : 15; if (g.fish.length < n && Math.random() < dt * 1.5) spawn(); if (s === 'aim' || s === 'wait') { if (!g.boss) { g.bossT -= dt; if (g.bossT <= 0) { g.boss = spawn(BOSS[save.stage], false, false); g.boss.z = -11; g.boss.life = 75; ui.band('ヌシ出現！ ' + g.boss.sp.name, '#c0142c', 2200); sf.boss(); g.shake = 0.6; } } else if (g.boss.st === 'swim' && (g.boss.life -= dt) < 0) { g.boss.tx = 40; if (g.boss.x > 20) remove(g.boss); } } if (g.fever > 0 && ['aim', 'wait', 'cast', 'bite', 'fight'].includes(s)) { g.fever -= dt; if (g.fever <= 0) { g.fever = 0; if (s !== 'fight') A.music(S.id); } } }
    if (s === 'title') { titleFish.t -= dt; if (titleFish.t < 0 && !titleFish.m) { const m = (titleFish.m = makeFish(pick(POOL[save.stage].filter(([k]) => SPECIES[k].rank <= 3 && k !== 'chest'))[0])); m.rotation.order = 'YXZ'; titleFish.u = 0; titleFish.d = pick([-1, 1]); titleFish.z = R(-9, -6); scene.add(m); fx.splash(-3.4 * titleFish.d, titleFish.z, 1.1 + m.userData.L * 0.2); sf.splash(1); } if (titleFish.m) { const m = titleFish.m, L = m.userData.L; const o = titleFish.u; titleFish.u += dt / 1.7; const u = titleFish.u; m.position.set(lerp(-3.4, 3.4, u) * titleFish.d, Math.sin(u * Math.PI) * (2.3 + L * 0.35) - L * 0.2, titleFish.z); m.rotation.set(-Math.cos(u * Math.PI) * 0.95, (titleFish.d * Math.PI) / 2, Math.sin(u * 5) * 0.3); m.userData.U.uPh.value += dt * 10; if (o < 0.93 && u >= 0.93) { fx.splash(3.4 * titleFish.d, titleFish.z, 1.2 + L * 0.25); sf.splash(1.1); } if (u > 1.08) { scene.remove(m); m.userData.dispose(); titleFish.m = null; titleFish.t = R(1.6, 3); } } }
    if (s === 'cast') { const u = clamp(g.t / 0.36); lp.lerpVectors(g.from, g.to, u); lp.y += Math.sin(u * Math.PI) * 2.6; if (u >= 1) { S0('wait'); g.lure = g.to.clone(); g.look = 0.12; g.nb = 0; sf.plop(); fx.splash(g.to.x, g.to.z, 0.38, false); fx.ring(g.to.x, 0.2, g.to.z, 1.3, [0.8, 1, 1], 0.5, 1); } }
    if (s === 'wait') waiting(dt); if (s === 'bite') { lp.set(g.lure.x + Math.sin(g.t * 50) * 0.05, -0.45, g.lure.z); g.bub = (g.bub || 0) + dt; if (g.bub > 0.07) { g.bub = 0; fx.ripple(g.lure.x, g.lure.z, 0.55); fx.bubbles(g.lure.x, 0, g.lure.z, 2); } mouthTo(g.cand); if (g.t > 1.7) { ui.on('#bite', false); g.streak = 0; ui.streak(0); ui.cut('にげられた…', 'bad', 1000); sf.no(); g.cand.st = 'flee'; g.cand.t = 0; retarget(g.cand); g.lure = null; toAim(); } }
    if (s === 'fight' && g.stop <= 0) fight(dt); if (s === 'finish') { const f = g.F.f; f.U.uPh.value += dt * 8; f.m.position.y = damp(f.m.position.y, -0.5 - f.H * 0.5, 4, dt); f.m.rotation.x = damp(f.m.rotation.x, 0, 4, dt); $('#fin .rg').style.setProperty('--s', Math.max(0.2, 2.5 - g.t * 1.9)); if (g.t > 1.5) land(false); } if (s === 'catch') catching(dt); if (s === 'lost' && g.t > 1.4) { g.F = null; toAim(); }
    if ((s === 'result' || s === 'rou') && g.F) { const f = g.F.f, p = g.show.p; f.m.position.set(0, p.y + Math.sin(g.t * 1.5) * 0.06 * Math.sqrt(f.L), p.z); const wb = f.sp.type === 'manta', cb = f.sp.chest; f.m.rotation.set(wb ? 0.75 : cb ? 0.16 : 0, wb || cb ? Math.sin(g.t * 0.6) * 0.5 : Math.PI / 2 - 0.3 + Math.sin(g.t * 0.7) * 0.42, 0); f.U.uPh.value += dt * 5 / Math.sqrt(Math.max(1, f.L * 0.4)); f.U.uTurn.value = damp(f.U.uTurn.value, 0, 3, dt); fx.rays.position.set(0, p.y, p.z - 3); fx.rays.quaternion.copy(cam.quaternion); fx.rays.scale.setScalar(g.show.d * 0.85); fx.rays.material.uniforms.a.value = damp(fx.rays.material.uniforms.a.value, S.night ? 0.32 : 0.36, 3, rdt); if (f.gold || f.sp.rank >= 3) if (Math.random() < dt * 14) fx.p({ x: R(-0.6, 0.6) * f.L, y: p.y + R(-1, 1) * Math.max(f.H, 0.5), z: p.z + 0.5, s: 0.03 * g.show.d, s1: 0, k: 2, add: 1, r: 3, gg: 2.3, b: 1, l: 0.8, rot: -R(3) }); } else fx.rays.material.uniforms.a.value = 0;
    specialTick(rdt); leaps(dt); if (s === 'result' && g.t > 4) $('#res .ok')?.click();
    if (['aim', 'wait', 'cast'].includes(s) && (g.amb = (g.amb ?? 1) - dt) < 0) { g.amb = g.fever > 0 ? R(0.15, 0.4) : R(0.7, 1.6); const c = POOL[save.stage].filter(([k]) => SPECIES[k].rank <= 2 && k !== 'chest'); leapFish(pick(c)[0], g.fever > 0 && Math.random() < 0.4, R(-1, 1) * xLim(), R(-15, -7), R(1.2, 2.2), 0, g.fever > 0 ? 3 : 0); }
  }
  // 竿と仕掛け
  let ten = 0, lift = 0, tilt = 0; const f = g.F?.f, play = !['title', 'load', 'catch', 'result', 'rou'].includes(s); if (s === 'fight' || s === 'finish') { ten = 0.35 + g.F.ten * 0.75; tilt = input.tilt; lift = reeling() ? 0.5 : 0.1; const m = f.m.position, L = f.L * 0.5 * f.m.scale.x, w = new V3(0, 0, L).applyEuler(f.m.rotation); lp.set(m.x + w.x, m.y + w.y, m.z + w.z); } else if (s === 'cast') { lift = g.t < 0.12 ? 1.1 : -0.5; ten = 0.1; } else if (s === 'bite') ten = 0.55; else if (s === 'aim' || s === 'lost') { lp.copy(rig.tip); lp.y -= 0.9; tilt = clamp((aim.x - 1) / 13, -1, 1) * 0.8; lift = 0.25; }
  stageG.userData.dock.visible = !(['catch', 'result', 'rou'].includes(s) && cam.position.z > 3.4);
  rig.g.visible = play; rig.base.z = asp < 0.8 ? 7.1 : 5.2; rig.base.y = asp < 0.8 ? 2.55 : 1.9; wu.uTop.value = damp(wu.uTop.value, play ? 1 : 0, 6, rdt); if (play) { rig.update(rdt, lp, ten, tilt, lift, cam, g.glow || 0); rig.lure.position.copy(lp); rig.lure.visible = s !== 'fight' && s !== 'finish'; if (s === 'wait') rig.lure.position.y += Math.sin(G.uTime.value * 2.6) * 0.04; rig.lure.scale.setScalar(s === 'aim' || s === 'lost' ? 1.3 : 2.5); }
  if (s === 'aim') { if (!input.down && input.moved) aimAt(); if (input.kb) { aim.x += kx * rdt * 11; aim.z += ((keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0)) * rdt * 11; aim.x = clamp(aim.x, -xLim() - 2, xLim() + 2); fixAim(); } let b = null, bd = 3.2; for (const q of g.fish) { const d = Math.hypot(q.x - aim.x, q.z - aim.z) - q.L * 0.25; if (d < bd) { bd = d; b = q; } } if (b) { pv.set(b.x, 0.2, b.z).project(cam); ui.tag(b, clamp((pv.x + 1) / 2 * W, 90, W - 90), clamp((1 - pv.y) / 2 * H, 130, H - 60)); } else ui.tag(null); ringM.position.x = aim.x; ringM.position.z = aim.z; ringM.material.uniforms.a.value = 1; ui.hint(save.total < 3 ? 'タップした場所にウキを投げるよ' : ''); } else { ringM.position.x = aim.x; ringM.position.z = aim.z; ringM.material.uniforms.a.value = s === 'cast' ? 1 : damp(ringM.material.uniforms.a.value, 0, 8, rdt); ui.tag(null); if (s === 'wait') ui.hint(save.total < 3 ? 'ウキが沈んで「！」が出たらタップ' : ''); else if (s !== 'bite') ui.hint(''); }
  if (s === 'bite') { pv.copy(g.lure).setY(1).project(cam); const bw = Math.min(W / 2, 190), bh = Math.min(H * 0.55, 260); $('#bite').style.transform = `translate(${clamp((pv.x + 1) / 2 * W, bw, W - bw)}px,${Math.max((1 - pv.y) / 2 * H - 26, bh)}px) translate(-50%,-100%)`; }
  const fv = $('#fever'); fv.firstElementChild.nextElementSibling.firstElementChild.style.transform = `scaleX(${g.fever > 0 ? g.fever / FV : save.fever / 100})`; fv.classList.toggle('on', g.fever > 0); ui.fever(g.fever > 0); G.uFever.value = damp(G.uFever.value, g.fever > 0 ? 1 : 0, 2, rdt);
  if (g.fever > 0 && Math.random() < rdt * 14) fx.p({ x: R(-12, 12), y: R(0.1, 5), z: R(-14, 1), vy: 0.5, s: 0.16, s1: 0, k: 2, add: 1, r: 3, gg: 2, b: 0.6, l: 1.4, rot: -R(3) });
  flash.intensity *= Math.exp(-9 * rdt); wu.uFlash.value *= Math.exp(-6 * rdt); g.flash = Math.max(0, (g.flash || 0) - rdt * 2.6); g.zoom = Math.max(0, (g.zoom || 0) - rdt * 1.9); fill.intensity = damp(fill.intensity, ['catch', 'result', 'rou'].includes(s) ? 1.15 : 0, 5, rdt); fill.position.set(cam.position.x + 3, cam.position.y + 7, cam.position.z);
  const u = post.u; u.uZoom.value = g.zoom; u.uFlash.value = g.flash; u.uDark.value = damp(u.uDark.value, g.dark || 0, 9, rdt); u.uSpeed.value = damp(u.uSpeed.value, s === 'fight' && (g.F.good || g.F.stun > 0 || g.sp) ? 0.55 : s === 'catch' ? 0.35 : 0, 7, rdt); u.uT.value = (G.uTime.value * 1.7) % 50;
  fx.update(dt, rdt); camera(rdt); ui.tick(rdt);
}
function leapFish(id, gold, x, z, h, delay, coin) { if (g.rain.length > 20) return; gold = gold && baked(id, true); const m = makeFish(id, gold); m.rotation.order = 'YXZ'; m.visible = false; scene.add(m); g.rain.push({ m, x, z, h, coin, dir: pick([-1, 1]), w: R(1.2, 2.2), t: -delay, d: 0.75 + h * 0.09, on: 0 }); }
function leaps(dt) {
  for (const r of [...g.rain]) { r.t += dt; if (r.t < 0) continue; const u = r.t / r.d, m = r.m; if (!r.on) { r.on = 1; m.visible = true; fx.splash(r.x - r.w * r.dir, r.z, 0.5, false); sf.splash(0.35); } m.position.set(r.x + r.dir * lerp(-r.w, r.w, u), Math.sin(u * Math.PI) * r.h - 0.3, r.z); m.rotation.set(-Math.cos(u * Math.PI) * 0.95, (r.dir * Math.PI) / 2, Math.sin(u * 6) * 0.4); m.userData.U.uPh.value += dt * 16; if (u > 0.5 && r.on === 1) { r.on = 2; if (r.coin) fx.coinsBurst(m.position.x, m.position.y, m.position.z, r.coin, 0.5); }
    if (u >= 1) { fx.splash(r.x + r.w * r.dir, r.z, 0.6, false); scene.remove(m); m.userData.dispose(); g.rain.splice(g.rain.indexOf(r), 1); } }
}
function mouthTo(f) { const m = mouth(f); f.x += (g.lure.x - m.x) * 0.3; f.z += (g.lure.z - m.z) * 0.3; f.y = damp(f.y, -0.45, 6, 0.016); f.m.position.set(f.x, f.y, f.z); }
const LC = [[1, 1, 1], [0.35, 0.8, 1.5], [1.4, 0.75, 0.15], [1.5, 0.4, 1.3]], rollLv = () => { const r = Math.random(), k = g.fever > 0 ? 1.7 : 1; return r < 0.03 * k ? 3 : r < 0.14 * k ? 2 : r < 0.42 * k ? 1 : 0; };
function waiting(dt) {
  lp.set(g.lure.x, 0.02, g.lure.z); g.look -= dt; const c = g.cand;
  // ねらった場所に一番近い魚が必ず来る。近くにいなければ沖から呼ぶ
  if (!c && g.look <= 0) { let f = g.fish.filter((q) => q.st === 'swim' && Math.abs(q.x) < 16).map((q) => ({ q, d: Math.hypot(q.x - g.lure.x, q.z - g.lure.z) - q.L * 0.4 })).sort((a, b) => a.d - b.d)[0]?.q; f ||= spawn(null, true); g.cand = f; f.st = 'appr'; f.t = 0; f.n = g.fever > 0 || Math.random() < 0.65 ? 0 : 1; }
  if (c) { const m = mouth(c), d = Math.hypot(m.x - g.lure.x, m.z - g.lure.z); if (c.st === 'appr') { if (d < 0.42 || c.t > 1.6) { if (c.n-- <= 0) { c.st = 'bite'; S0('bite'); g.lv = rollLv(); ui.bite(g.lv); if (g.lv) { sf.reach(g.lv); fx.burst(g.lure.x, 0.5, g.lure.z, 16 + g.lv * 22, { c: LC[g.lv], v: 5 + g.lv * 2, s: 0.15 }); fx.ring(g.lure.x, 0.4, g.lure.z, 3 + g.lv * 1.6, LC[g.lv], 0.6); } ui.hint(''); sf.bite(); g.shake = 0.28; fx.splash(g.lure.x, g.lure.z, 0.5, false); fx.ring(g.lure.x, 0.3, g.lure.z, 2.2, [1, 0.5, 0.3], 0.45); if (navigator.vibrate) navigator.vibrate(60); } else { c.st = 'nib'; c.t = 0; c.nv = c.v = -1.3; sf.nib(); fx.ripple(g.lure.x, g.lure.z, 0.4); g.nb = 0.25; } } } else if (c.st === 'nib') { if (c.t > 0.18) c.nv = 0; if (c.t > 0.34) { c.st = 'appr'; c.t = 0; } } }
  g.nb = Math.max(0, g.nb - dt); lp.y -= Math.sin(g.nb * 12.5) * 0.17;
}
function render() {
  cam.layers.set(0); cam.layers.enable(L_UNDER); renderer.shadowMap.needsUpdate = !lite || fno++ % 3 === 0; wu.uInvVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color(...S.deep), 1); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
  cam.layers.set(0); cam.layers.enable(L_ABOVE); post.comp.render();
}

// ---------- 図鑑サムネイル ----------
const thumbs = {};
function thumb(id) {
  const w = 384, h = 230, t = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, samples: 4 }), sc = new THREE.Scene(), m = makeFish(id), u = m.userData; sc.environment = scene.environment; sc.environmentIntensity = 0.9; const a = new THREE.DirectionalLight(0xffffff, 3.2); a.position.set(-3, 6, 7); sc.add(a, new THREE.HemisphereLight(0xffffff, 0x88aabb, 1.5), m); u.U.uPh.value = 1.1; u.sp.type === 'manta' ? m.rotation.set(0.85, 0.35, 0) : (m.rotation.y = Math.PI / 2 - 0.42); m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new V3()), z = b.getSize(new V3()), hh = Math.max(z.y, (z.x * h) / w) * 0.56; const oc = new THREE.OrthographicCamera((-hh * w) / h, (hh * w) / h, hh, -hh, -60, 60); oc.position.copy(c); renderer.setRenderTarget(t); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(sc, oc); const d = new Float32Array(w * h * 4); renderer.readRenderTargetPixels(t, 0, 0, w, h, d); renderer.setRenderTarget(null); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const s = ((h - 1 - y) * w + i) * 4, o = (y * w + i) * 4, al = clamp(d[s + 3]); for (let k = 0; k < 3; k++) im.data[o + k] = 255 * Math.pow(clamp(1 - Math.exp(-Math.pow(d[s + k] / Math.max(al, 0.01), 1.25) * 1.05)), 1 / 2.2); im.data[o + 3] = al * 255; } x.putImageData(im, 0, 0); thumbs[id] = cv.toDataURL('image/webp', 0.9); t.dispose(); u.dispose();
}

// 図鑑を開いた時に、まだない画像を順に作る。いまの海にいない魚のデータは作り終えたら手放す
async function allThumbs(alive = () => true) { const todo = ORDER.filter((k) => !thumbs[k]), keep = crew(save.stage); for (let i = 0; i < todo.length; i++) { if (!alive()) return; todo.slice(i, i + 4).forEach((k) => prebake(k)); const k = todo[i]; await prebake(k); thumb(k); document.querySelectorAll(`#modal img[data-k="${k}"]`).forEach((e) => (e.src = thumbs[k])); if (!keep.includes(k)) release(k); await new Promise((r) => setTimeout(r)); } }

// ---------- 起動 ----------
$('#rods').onclick = (e) => { const b = e.target.closest('button'); if (!b || g.st !== 'aim') return; const i = +b.dataset.i, r = RODS[i]; if (!save.rods.includes(i)) { if (save.medals < r.price) { sf.no(); ui.cut(`あと${(r.price - save.medals).toLocaleString()}枚`, 'bad', 900); return; } save.medals -= r.price; save.rods.push(i); sf.fan(); ui.cut(r.name + '！', 'gold', 1300); } else if (save.medals < r.cost) { sf.no(); ui.cut('メダルが足りない', 'bad', 900); return; } else sf.ui(); save.rod = i; rig.setRod(i); ui.medal(save.medals); ui.rods(); persist(); };
const free = () => !g.paused && ['aim', 'wait'].includes(g.st); $('#bDex').onclick = () => { if (free()) { sf.ui(); ui.dex(thumbs); allThumbs(() => g.paused && $('#modal .gr')); } }; $('#bHelp').onclick = () => { if (free()) { sf.ui(); ui.help(); } };
$('#bStage').onclick = () => { if (!free()) return; sf.ui(); ui.stages((i) => { const t = STAGES[i]; if (!save.stages.includes(i)) { if (save.medals < t.price) { sf.no(); ui.cut(`あと${(t.price - save.medals).toLocaleString()}枚`, 'bad', 1000); return; } save.medals -= t.price; save.stages.push(i); ui.medal(save.medals); } if (save.stage === i) return ui.close(); save.stage = i; persist(); ui.close(); $('#band').innerHTML = '<div class="wipe"></div>'; g.paused = true; const old = crew(S === STAGES[0] ? 0 : S === STAGES[1] ? 1 : 2), slow = setTimeout(() => ui.cut('海を準備中…', '', 20000), 700); Promise.all([prep(i), new Promise((r) => setTimeout(r, 380))]).then(() => { clearTimeout(slow); $('#cut').replaceChildren(); g.paused = false; g.cand = null; g.lure = null; setStage(i); old.filter((k) => !crew(i).includes(k)).forEach(release); toAim(); ui.band(t.name, '#0a5a9a', 1700); sf.fan(); gilds(i); }); }); };
const snd = () => { $('#bSnd').classList.toggle('mute', save.mute); A.setMute(save.mute); }; $('#bSnd').onclick = () => { save.mute = !save.mute; snd(); persist(); sf.ui(); }; snd(); $('#fight .sp').onpointerdown = (e) => { e.stopPropagation(); special(); };
let last = 0, acc = 0, cnt = 0; function loop(n) { requestAnimationFrame(loop); const d = (n - last) / 1000; last = n; if (d > 0.5) { step(0.016); render(); return; } step(d); render(); acc += d; if (++cnt === 70) { const a = acc / 70; if (a > 0.024 && q > 0.75) { q = Math.max(0.75, q * 0.82); resize(); } else if (a > 0.024) lite = true; acc = cnt = 0; } }
(async () => {
  const bar = (v) => ($('#title .ld i').style.transform = `scaleX(${v})`), nap = () => new Promise((r) => setTimeout(r, 0)); resize(); if (document.fonts) await Promise.race([document.fonts.load('40px Dela'), new Promise((r) => setTimeout(r, 1500))]); bar(0.05); await nap();
  await prep(save.stage, (v) => bar(0.05 + v * 0.85)); setStage(save.stage); await nap();
  // 全マテリアルを一度描いて、プレイ中のシェーダーコンパイルを防ぐ
  { const w = crew(save.stage).map((k) => { const m = makeFish(k); m.position.set(0, 1, -6); scene.add(m); return m; }), tg = [fx.rays, ringM, rig.g, rig.lure, ...fx.cols, ...fx.bolts], v = tg.map((o) => o.visible); tg.forEach((o) => (o.visible = true)); fx.coinsBurst(0, 2, -6, 3, 0); fx.burst(0, 1, -6, 3); rig.update(0.016, new V3(0, 0, -6), 0.2, 0, 0, cam); fx.update(0.1, 0.01); cam.position.set(0, 4, 8); cam.lookAt(0, 1, -6); cam.updateMatrixWorld(); render(); tg.forEach((o, i) => (o.visible = v[i])); w.forEach((m) => { scene.remove(m); }); fx.coins = []; fx.P = []; }
  // 大きな縁取り文字も読み込み画面の裏で一度描いておく
  { const ids = ['#fight', '#bite', '#fin', '#rods', '#hud']; ui.rods(); ui.fightStart({ sp: SPECIES.shark }); for (let i = 0; i < 12; i++) ui.num(i * 30, 200, 1234567890, i % 2); ui.streak(3); ui.bite(3); ui.cut('ジャストヒット！一本釣りラインブレイク…', 'gold', 500); ui.band('必殺！ 超大物', '#c0142c', 500); $('#fight .msg').textContent = '長押しで巻け！竿を右左へ倒せ！いいぞそのまま離せ切れるぞこらえろチャンス'; ids.forEach((k) => ui.on(k, true)); for (let i = 0; i < 6; i++) await new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); }); await new Promise((r) => setTimeout(r, 350)); ids.forEach((k) => ui.on(k, false)); ui.streak(0); $('#nums').replaceChildren(...[...$('#nums').children].map(() => document.createElement('b'))); ui.ns = null; }
  rig.setRod(save.rod); g.st = 'title'; fx.splash(0, -8, 0.01); step(0.016); render(); bar(1); $('#title').classList.add('rdy'); const b = $('#start'); b.disabled = false; b.textContent = 'タップして出港'; 
  b.onclick = () => { A.initAudio(); sf.fan(); $('#title').classList.add('off'); if (titleFish.m) { scene.remove(titleFish.m); titleFish.m = null; } toAim(); gilds(save.stage); };
  if (DEV) window.__g = { allThumbs, STAGES, g, save, step: (n = 1, d = 1 / 60) => { for (let i = 0; i < n; i++) step(d); render(); }, render, stepOnly: step, doneNow: () => done(), spawn, setStage, aim, cast, hook, special, input, toAim, ui, SPECIES, RODS, POOL, rig, thumbs, makeFish, scene, cam, remove, land, post, renderer, S0 }; else { last = performance.now(); requestAnimationFrame(loop); }
  if (location.hash.includes('live')) { last = performance.now(); requestAnimationFrame(loop); }
})();
