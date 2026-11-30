import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import './atmos.js';
import { Destructibles } from './destruct.js';
import { buildWorld, heightAt, Scorch } from './world.js';
import { FX, mixRgb } from './fx.js';
import { detailTexture, puffTexture } from './textures.js';
import { MountainTrees, GroundTrees, grass, rockGeo } from './flora.js';
import { makeHand, handSnapshot } from './hand.js';
import { GestureEngine, violetOf } from './gestures.js';
import { startCamera, preload, explain } from './camera.js';
import { Sound } from './audio.js';
import './style.css';

const $ = s => document.querySelector(s), V = THREE.Vector3;
const canvas = $('#view');
// 手势识别提前加载，好了才放开按钮；失败也放开，点击时会重试
const goCam = $('#goCam'), goText = goCam.textContent; goCam.disabled = true; goCam.textContent = '手势准备中…';
preload(handSnapshot).catch(() => {}).finally(() => { goCam.disabled = false; goCam.textContent = goText; });
await RAPIER.init();

const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 700);
camera.layers.enable(2);
const HOME = new V(0, 16.4, 39), LOOK = new V(0, 10.2, -30);
scene.add(camera);

const ctx = { renderer, tex: detailTexture(), puff: puffTexture(), uT: { value: 0 }, scorch: new Scorch() };
const sound = new Sound(), fx = new FX(scene, camera, { puff: ctx.puff, heightAt }); fx.initShards(rockGeo());
const mtrees = new MountainTrees(scene, ctx.uT), gtrees = new GroundTrees(scene, ctx.uT);
const dst = new Destructibles(scene, {
  thud: (c, p, r) => { sound.thud(p); fx.hit(p * 0.7, 0, 0); for (let i = 0; i < 14; i++) fx.smoke(c.clone().add(new V((Math.random() - 0.5) * r, 0, (Math.random() - 0.5) * r)), 5, 4 + r * 0.4, 2.2, [0.66, 0.56, 0.4], 0.45); },
  broke: t => { for (let i = 0; i < 16; i++) fx.smoke(t.center.clone().add(new V((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6)), 4, 5, 2.2, [0.68, 0.58, 0.44], 0.4); },
  splash: (p, k) => fx.splash(p, k),
  restored: () => { say('山河如初'); updateMeter(); },
}, { tex: ctx.tex, heightAt, trees: mtrees });
const world = buildWorld(scene, dst, ctx);
grass(scene, ctx);

// ---------- 后期 ----------
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.6, 0.9); composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uFlash: { value: 0 }, uKick: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uFlash,uKick; uniform vec2 uRes;
    void main(){ vec2 c=vUv-.5; float r=dot(c,c); vec2 o=c*r*uKick*.022;
      vec3 k=vec3(texture2D(tDiffuse,vUv-o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv+o).b);
      vec2 px=1./uRes; vec3 bl=(texture2D(tDiffuse,vUv+px*vec2(1.2,0.)).rgb+texture2D(tDiffuse,vUv-px*vec2(1.2,0.)).rgb+texture2D(tDiffuse,vUv+px*vec2(0.,1.2)).rgb+texture2D(tDiffuse,vUv-px*vec2(0.,1.2)).rgb)*.25; k+=clamp(k-bl,-.08,.08)*.45;
      float l=dot(k,vec3(.3,.59,.11)); k=mix(vec3(l),k,1.12); k+=mix(vec3(-.012,.004,.022),vec3(.02,.008,-.018),smoothstep(.1,.75,l)); k=mix(k,k*k*(3.-2.*k),.28);
      k*=1.-smoothstep(.2,.75,r)*.42; k=mix(k,vec3(1.,.95,.82),uFlash*.7); gl_FragColor=vec4(k,1.); }`,
});
composer.addPass(grade);

const maxQ = Math.min(devicePixelRatio, 1.25); let quality = maxQ, raises = 0;
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.fov = w / h < 1 ? 72 : 50; camera.updateProjectionMatrix();
  renderer.setPixelRatio(quality); renderer.setSize(w, h, false); composer.setPixelRatio(quality); composer.setSize(w, h); bloom.setSize(w * quality / 2, h * quality / 2);
  grade.uniforms.uRes.value.set(w * quality, h * quality);
  fx.resize(h * quality / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
}
addEventListener('resize', resize); resize();

// ---------- 灵手 ----------
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const spirits = await Promise.all([makeHand(ctx, camera, scene), makeHand(ctx, camera, scene)]);
const GAIN = 1.3;
function toNdc(p, aspect) { return new THREE.Vector2((p.x / aspect - 0.5) * 2 * GAIN, -(p.y - 0.5) * 2 * GAIN); }
function ndcToCam(n, z) { const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * z; return new V(n.x * t * camera.aspect, n.y * t, -z); }
function poseHand(s, hand, aspect, now) { s.pose(hand, toNdc(hand.palm, aspect), now); }
function drawHand(s, now, dt) { s.update(now, dt, ndcToCam); if (s.root.visible && s.charge > 0.05) swirl(s.shown, s.charge, s.violet); }
function swirl(ndc, c, violet = 0) {
  const at = camera.localToWorld(ndcToCam(ndc, 6));
  for (let i = 0; i < 1 + c * 2; i++) { const d = new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(0.9 + Math.random() * 0.8); fx.sparks.emit(at.clone().add(d), d.multiplyScalar(-2.4), Math.random() < 0.7 ? mixRgb([0.12, 0.6, 0.46], [0.42, 0.14, 0.85], violet) : mixRgb([0.9, 0.55, 0.18], [0.9, 0.35, 0.8], violet), 0.07 + c * 0.05, 0.35); }
}

// ---------- 招式 ----------
const ray = new THREE.Raycaster();
const dirOf = n => new V(n.x, n.y, 0.5).unproject(camera).sub(camera.position).normalize();
const toScreen = p => { const q = p.clone().project(camera); return new THREE.Vector3(q.x * camera.aspect, q.y, q.z); };
function screenRadius(p, r) { const d = camera.position.distanceTo(p); return r / (d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); }
function segDist(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)); return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); }
function aims() {
  const out = [];
  for (const t of dst.targets) if (t.intact) out.push({ c: t.center, r: t.radius });
  for (const p of dst.pieces) if (p.big) { const bs = p.obj.geometry.boundingSphere; out.push({ c: bs.center.clone().applyQuaternion(p.obj.quaternion).add(p.obj.position), r: bs.radius }); }
  return out.filter(a => toScreen(a.c).z < 1);
}

function doSlash(a, b) {
  if (dst.restoring) return;
  camera.updateMatrixWorld();
  const A = new THREE.Vector2(a.x * camera.aspect, a.y), B = new THREE.Vector2(b.x * camera.aspect, b.y);
  const mid = A.clone().add(B).multiplyScalar(0.5), half = B.clone().sub(A), len = half.length() || 0.01;
  half.multiplyScalar(Math.max(0.62, len * 0.62) / len);
  let sa = mid.clone().sub(half), sb = mid.clone().add(half);
  const list = aims().map(x => ({ ...x, s: toScreen(x.c), sr: screenRadius(x.c, x.r) }));
  // 没砍到东西时，把刀光吸附到最近的目标
  if (list.length && !list.some(x => segDist(x.s, sa, sb) < x.sr * 0.55)) {
    const best = list.sort((p, q) => segDist(p.s, sa, sb) - segDist(q.s, sa, sb))[0];
    if (segDist(best.s, sa, sb) < best.sr * 0.55 + 0.5) { const off = new THREE.Vector2(best.s.x, best.s.y).sub(mid); sa.add(off); sb.add(off); }
  }
  const nA = new THREE.Vector2(sa.x / camera.aspect, sa.y), nB = new THREE.Vector2(sb.x / camera.aspect, sb.y);
  const da = dirOf(nA), db = dirOf(nB), n = da.clone().cross(db).normalize(), eye = camera.position.clone();
  const sweep = db.clone().sub(da).normalize();
  const hitList = list.filter(x => segDist(x.s, sa, sb) < x.sr * 0.8);
  const range = hitList.length ? Math.max(...hitList.map(x => eye.distanceTo(x.c))) : 70;
  sound.whoosh(); tip('slash');
  fx.slashWave(eye, da, db, range, () => {
    const accept = (c, r) => { const s = toScreen(c); return s.z < 1 && segDist(s, sa, sb) < screenRadius(c, r); };
    gtrees.fell(accept, sweep);
    dst.queueSlash(() => {
      const res = dst.slash(n, eye, sweep, accept); if (!res.cuts) return;
      const chained = performance.now() - comboAt < 1500;
      fx.hit(chained ? 0.55 : 0.75, chained ? 0.1 : 0.22, chained ? 0 : 0.09); fx.seam(res.points, n); sound.cleave(); score(res.points.length > 1 ? '一刀连斩' : '开山');
    });
  });
}
function doThrow(n, power, vel, violet = 0) {
  if (dst.restoring) return;
  camera.updateMatrixWorld();
  const p = n.clone(); if (vel) p.addScaledVector(vel, 0.1);
  p.x = THREE.MathUtils.clamp(p.x, -0.95, 0.95); p.y = THREE.MathUtils.clamp(p.y, -0.95, 0.95);
  // 优先命中光标附近的建筑和山
  const list = aims().map(x => { const s = toScreen(x.c); return { ...x, d: Math.max(0, Math.hypot(s.x - p.x * camera.aspect, s.y - p.y) - screenRadius(x.c, x.r) * 0.7) }; }).sort((a, b) => a.d - b.d);
  ray.setFromCamera(p, camera);
  let hit = ray.intersectObjects(dst.meshes(), false)[0]?.point;
  if (!hit && list[0] && list[0].d < 0.9) {
    ray.set(camera.position, list[0].c.clone().sub(camera.position).normalize());
    hit = ray.intersectObjects(dst.meshes(), false)[0]?.point || list[0].c.clone();
  }
  if (!hit) { ray.setFromCamera(p, camera); const t = ray.ray.direction.y < -0.02 ? -camera.position.y / ray.ray.direction.y : 90; hit = ray.ray.at(Math.min(90, t), new V()); }
  const from = camera.localToWorld(ndcToCam(n, 3.2));
  sound.launch(); tip('throw');
  fx.orb(from, hit, power, at => {
    const boost = 1 + violet, felt = Math.min(1.5, power * boost); // 全紫威力翻倍；震屏、音量适度封顶
    const R = dst.blast(at, power, boost); gtrees.blast(at, R, power * boost); if (at.y < 12) ctx.scorch.burn(at.x, at.z, R * 0.75);
    fx.explode(at, power, R, violet); fx.hit(0.8 + felt * 0.8, 0.15 + felt * 0.15, 0.16 + felt * 0.22); sound.boom(felt); score(power > 0.85 ? '惊雷' : '破屋');
  }, violet);
}
function doRestore() { const bent = gtrees.recs.some(t => t.down);
  if (dst.restore() || (bent && !dst.restoring)) { gtrees.restore(); ctx.scorch.clear(); sound.restore(); say('移山复水'); tip('restore'); combo = 0; } }

// ---------- 界面 ----------
let combo = 0, comboAt = 0, done = false;
function score(word) {
  const t = performance.now(); combo = t - comboAt < 4000 ? combo + 1 : 1; comboAt = t;
  updateMeter();
  if (dst.ratio() > 0.995 && !done) { done = true; setTimeout(() => say('山河尽破', camState === 'on' ? '双掌静举，复原山河' : '按 R 复原山河'), 900); }
  else if (combo > 2) say(`${combo} 连破`); else say(word);
}
function updateMeter() { const r = dst.ratio(); if (r < 0.99) done = false; $('#meter i').style.width = r * 100 + '%'; $('#meter b').textContent = Math.round(r * 100) + '%'; }
let sayTimer;
function say(t, sub = '') { const e = $('#say'); e.innerHTML = ''; const b = document.createElement('b'); b.textContent = t; e.append(b); if (sub) { const s = document.createElement('span'); s.textContent = sub; e.append(s); } e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(sayTimer); sayTimer = setTimeout(() => e.classList.remove('on'), sub ? 4200 : 1500); }
function tip(k) { const e = $(`[data-k=${k}]`); e.classList.add('hit'); setTimeout(() => e.classList.remove('hit'), 700); }
function note(t) { $('#note').textContent = t; $('#note').classList.toggle('on', !!t); }

// ---------- 摄像头 ----------
const engine = new GestureEngine(); let camState = 'off', cam, lastPose = -1, poseAspect = 4 / 3;
const mirror = $('#mirror'), mctx = mirror.getContext('2d');
let poseCost = 0; // 单帧识别耗时（毫秒）的滑动平均，用来判断显卡是否被画面占满
function onPose(hands, t, aspect, cost) {
  poseCost += (cost - poseCost) * 0.2;
  if (import.meta.env.DEV) (window.__cost ||= []).push(cost);
  poseAspect = aspect; lastPose = performance.now() / 1000;
  const events = engine.update(hands, t);
  // 每只手固定占一个模型，避免两手互换时跳动
  for (const h of engine.hands) if (h.t === t) {
    const s = spirits.find(x => x.owner === h) || spirits.find(x => !engine.hands.includes(x.owner)); if (!s) continue;
    s.owner = h; poseHand(s, h, aspect, lastPose);
  }
  // 这次结果里没有它、却有别的手：立刻收起，不留残影
  for (const s of spirits) s.lost = !!s.owner && s.owner.t !== t && engine.hands.some(h => h.t === t);
  const open = $('#intro').classList.contains('gone');
  if (open) for (const e of events) {
    if (e.type === 'slash') doSlash(toNdc(e.from, aspect), toNdc(e.to, aspect));
    if (e.type === 'throw') doThrow(toNdc(e.at, aspect), e.power, new THREE.Vector2(e.vel.x / aspect * 2 * GAIN, -e.vel.y * 2 * GAIN).clampLength(0, 4), e.violet);
    if (e.type === 'restore') doRestore();
  }
  drawMirror(hands, aspect);
}
function drawMirror(hands, aspect) {
  const S = mirror.width, v = cam?.video; mctx.clearRect(0, 0, S, S);
  if (!v) return;
  mctx.save(); mctx.translate(S, 0); mctx.scale(-1, 1);
  const w = S * aspect; mctx.drawImage(v, (S - w) / 2, 0, w, S); mctx.restore();
  mctx.fillStyle = 'rgba(80,52,20,.18)'; mctx.fillRect(0, 0, S, S);
  mctx.lineCap = 'round';
  for (const h of hands) {
    const P = p => [p.x * S - (w - S) / 2, p.y * S]; mctx.strokeStyle = '#ffd98a'; mctx.lineWidth = 4;
    for (const [a, b] of BONES) { mctx.beginPath(); mctx.moveTo(...P(h.points[a])); mctx.lineTo(...P(h.points[b])); mctx.stroke(); }
  }
  if (engine.restore > 0.02) { mctx.strokeStyle = '#6fe0c0'; mctx.lineWidth = 10; mctx.beginPath(); mctx.arc(S / 2, S / 2, S / 2 - 8, -Math.PI / 2, -Math.PI / 2 + engine.restore * Math.PI * 2); mctx.stroke(); }
}
async function enableCamera(stream) {
  if (camState === 'loading' || camState === 'on') return;
  camState = 'loading'; note('正在开启摄像头与手势识别…');
  try {
    cam = await startCamera({ onPose, stream, onError: m => { camState = 'off'; cam = null; document.body.classList.remove('cam'); note(m); } });
    camState = 'on'; poseCost = 0; slowFrames = 0;
    if (quality > 1) { quality = 1; resize(); } // 一开始就给识别留出显卡余量，不等卡了再降
    document.body.classList.add('cam'); note('把手举到镜头前'); 
  } catch (e) { camState = 'off'; note(explain(e)); setTimeout(() => note(''), 6000); }
  $('#camBtn').textContent = camState === 'on' ? '关闭手势' : '开启手势';
}
function begin() { $('#intro').classList.add('gone'); document.body.classList.add('play'); sound.start(); }
$('#goCam').onclick = () => { begin(); enableCamera(); };
$('#goMouse').onclick = () => { begin(); };
$('#camBtn').onclick = () => { if (camState === 'on') { cam.stop(); cam = null; camState = 'off'; document.body.classList.remove('cam'); note(''); $('#camBtn').textContent = '开启手势'; } else enableCamera(); };
$('#sndBtn').onclick = () => { $('#sndBtn').textContent = sound.toggle() ? '声音 开' : '声音 关'; };
$('#resetBtn').onclick = doRestore;

// ---------- 鼠标 / 触屏 ----------
const ptr = { n: new THREE.Vector2(), down: null, charge: 0, violet: 0, right: false };
const ndc = e => new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.n = ndc(e); ptr.down = { n: ptr.n.clone(), t: performance.now(), moved: 0 }; ptr.right = e.button === 2; });
canvas.addEventListener('pointermove', e => { const n = ndc(e); if (ptr.down) ptr.down.moved = Math.max(ptr.down.moved, Math.hypot((n.x - ptr.down.n.x) * camera.aspect, n.y - ptr.down.n.y)); ptr.n = n; });
const up = e => {
  const d = ptr.down; if (!d) return; ptr.down = null; const n = ndc(e);
  if (ptr.charge > 0.12) doThrow(n, Math.max(0.25, ptr.charge), null, ptr.violet);
  else if (!ptr.right && d.moved > 0.15) doSlash(d.n, n);
  ptr.charge = ptr.violet = 0;
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { ptr.down = null; ptr.charge = ptr.violet = 0; });
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && document.body.classList.contains('play')) doRestore(); });

// ---------- 主循环 ----------
let last = performance.now(), time = 0, slowFrames = 0, fastEnough = 0;
const par = new THREE.Vector2(); let frameNo = 0, moved = true;
function frame(nowMs) {
  // 开着手势时，高刷屏隔帧画，省下的显卡时间留给识别
  if (camState === 'on' && nowMs - last < 11) return requestAnimationFrame(frame);
  const raw = Math.min(0.05, (nowMs - last) / 1000); const real = (nowMs - last) / 1000; last = nowMs;
  const now = nowMs / 1000, dt = raw * fx.time; time += dt;
  // 帧率不足，或识别被画面拖慢时降低分辨率；开着手势时降得快，且不再往回升，避免反复重建画面
  const hands = camState === 'on', slow = real > 0.026 || (hands && poseCost > 30), low = hands ? 0.6 : 0.75;
  if (real < 0.12 && !document.hidden) { slowFrames = slow ? slowFrames + 1 : Math.max(0, slowFrames - 1); if (slowFrames > (hands ? 30 : 90) && quality > low) { quality = Math.max(low, quality - 0.2); slowFrames = 0; fastEnough = 0; resize(); }
    // 没开手势时，只是一时卡顿就恢复清晰度，最多恢复一次
    fastEnough = real < 0.0185 ? fastEnough + 1 : 0; if (!hands && fastEnough > 360 && quality < maxQ && raises < 1) { raises++; quality = maxQ; fastEnough = 0; resize(); } }

  if (ptr.down && (ptr.right || ptr.down.moved < 0.05 || ptr.charge > 0.1)) { const held = (nowMs - ptr.down.t) / 1000 - (ptr.right ? 0 : 0.22); ptr.charge = Math.min(1, Math.max(0, held / 0.9)); ptr.violet = violetOf(held); } else if (ptr.down) ptr.charge = ptr.violet = 0;
  spirits.forEach(s => drawHand(s, performance.now() / 1000, raw));
  let charge = Math.max(ptr.charge, ...spirits.map(s => s.charge || 0));
  if (ptr.charge > 0.05) swirl(ptr.n, ptr.charge, ptr.violet);
  sound.charge(charge > 0.05 ? charge : 0);
  const handOn = performance.now() / 1000 - lastPose < 0.4 && spirits.some(s => s.root.visible);
  if (camState === 'on') note(handOn ? '' : '把手举到镜头前');

  const focus = spirits[0].root.visible ? spirits[0].shown : ptr.n; par.lerp(focus, 1 - Math.exp(-raw * 2.2));
  const sh = fx.shake * fx.shake;
  camera.position.copy(HOME).add(new V(par.x * 1.3 + Math.sin(now * 0.3) * 0.15, par.y * 0.5 + Math.sin(now * 0.42) * 0.12, 0));
  camera.lookAt(LOOK.x + par.x * 1.5, LOOK.y + par.y * 0.8, LOOK.z);
  camera.position.add(new V(Math.sin(now * 61) * sh * 0.55, Math.sin(now * 73) * sh * 0.55, 0)); camera.rotateZ(Math.sin(now * 53) * sh * 0.012);
  camera.updateMatrixWorld();

  if (dst.restoring) for (let i = 0; i < 6; i++) { const e = dst.restoring.list[Math.floor(Math.random() * dst.restoring.list.length)]; if (e) fx.restoreGlow(e.p.obj.position); }
  dst.step(dst.restoring ? raw : dt); fx.update(dt, raw, now); gtrees.update(dt); world.update(now, raw, fx);
  grade.uniforms.uFlash.value = fx.flash; grade.uniforms.uKick.value = fx.shake * 1.6;
  $('#charge').style.setProperty('--c', charge); $('#charge').style.setProperty('--v', Math.round(Math.max(ptr.violet, ...spirits.map(s => s.violet || 0)) * 100) + '%'); 
  // 阴影只在有东西移动时更新，且隔帧
  const mv = dst.moving() || gtrees.active.size > 0; if ((mv && ++frameNo % 2 === 0) || (moved && !mv)) renderer.shadowMap.needsUpdate = true; moved = mv;
  composer.render();
  requestAnimationFrame(frame);
}
// 先把手画一遍，免得第一次举手时卡顿
renderer.compileAsync(scene, camera).catch(() => {}).finally(() => {
  spirits.forEach(s => { s.root.visible = s.orb.visible = true; }); camera.updateMatrixWorld(true); composer.render(); spirits.forEach(s => { s.root.visible = s.orb.visible = false; });
  document.body.classList.add('ready'); last = performance.now(); requestAnimationFrame(frame); });

if (import.meta.env.DEV) window.__game = { composer, gtrees, scene, dst, fx, engine, camera, renderer, begin, enableCamera, onPose, slash: (x0, y0, x1, y1) => doSlash(new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y1)), throwAt: (x, y, p = 1) => doThrow(new THREE.Vector2(x, y), p), restore: doRestore };
