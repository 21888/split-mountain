// 可破坏物：山是单个网格，建筑由许多凸块组成。负责切割、爆炸、复原。
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { slice, volume, flatNormals } from './slice.js';
import { ROCK, ROOT } from './shapes.js';

const V = THREE.Vector3;
const UPV = new V();
const MAX_PIECES = 1500;

const FRAG = /* glsl */`
  uniform float uGlow; uniform sampler2D uTex; varying float vCap; varying vec3 vRest, vRN;
  float gMid, gLvl, gRough, gMetal, gH, gBump; vec3 gEmit;
  vec4 tri(vec3 p, vec3 n){ vec3 w=pow(abs(n)+.001,vec3(5.)); w/=w.x+w.y+w.z; return texture2D(uTex,p.zy)*w.x+texture2D(uTex,p.xz)*w.y+texture2D(uTex,p.xy)*w.z; }
  vec3 bumpN(vec3 pos, vec3 n, float h, float face){ vec3 sx=dFdx(pos), sy=dFdy(pos); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1)*face; vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }
  vec3 surface(vec3 c, vec3 p, vec3 n){
    gMid=floor(vCap/2.+.01); gLvl=vCap-gMid*2.; gRough=.9; gMetal=0.; gH=0.; gBump=0.; gEmit=vec3(0.);
    if(gMid<.5){
      vec4 a=tri(p*.032,n), b=tri(p*.13,n), d=tri(p*.5,n);
      if(gLvl>.25){
        float w=a.r*6.+b.r*1.6; float band=sin(p.y*1.35+w*2.2)*.5+.5; float thin=smoothstep(.75,.98,sin(p.y*5.+w*5.));
        c=mix(c*vec3(.72,.66,.62),c*vec3(1.22,1.1,.95),band); c=mix(c,vec3(.36,.17,.11),thin*.45); c*=.62+.55*b.r+.35*d.a*.6; c*=mix(.55,1.,smoothstep(.04,.2,b.b));
        gH=b.r*.9+d.r*.28+band*.15-(1.-smoothstep(.0,.2,b.b))*.25; gBump=1.1;
      } else {
        float crack=smoothstep(.02,.22,b.b), crack2=smoothstep(.0,.14,d.b);
        c*=.55+.62*a.g+.35*b.r; c*=mix(.5,1.,crack)*mix(.8,1.,crack2); c=mix(c,c*vec3(1.2,1.12,.95),d.a*.5);
        float moss=smoothstep(.52,.85,n.y*.75+a.r*.5+b.r*.25); vec3 mc=mix(vec3(.07,.13,.035),vec3(.24,.30,.07),b.g*.8+d.r*.4); c=mix(c,mc*(.6+d.a*.7),moss*.85);
        float lichen=smoothstep(.62,.7,b.r)*smoothstep(.5,.6,a.r); c=mix(c,vec3(.48,.42,.2),lichen*.35);
        gH=a.g*1.6+b.r*.9+b.g*.4+d.r*.22-(1.-crack)*.4; gBump=1.25; gRough=.94;
      }
    } else if(gMid<1.5){ vec4 a=tri(p*.21,n), b=tri(p*.9,n); c*=.82+.28*a.r; c=mix(c,vec3(.36,.31,.24),smoothstep(.56,.75,a.r)*.4); c*=mix(.86,1.,smoothstep(.0,.08,b.b)); c*=.94+.1*b.a; gH=b.r*.05+a.r*.1; gBump=.8; }
    else if(gMid<2.5){ vec4 a=tri(p*vec3(1.6,.22,1.6),n), b=tri(p*vec3(.3),n); float g=a.r; c*=.5+.95*g; c=mix(c,c*1.5,smoothstep(.6,.8,a.g)*.35); c*=.8+.4*b.r; gH=g*.08; gBump=1.; gRough=.72; }
    else if(gMid<3.5){ float u=abs(n.x)>abs(n.z)?p.z:p.x, v=abs(n.x)>abs(n.z)?p.x:p.z; float tube=abs(fract(u*2.6)-.5)*2.; float row=fract(v*2.2); vec4 b=tri(p*.4,n); gH=sqrt(max(0.,1.-tube*tube))*.16+row*.05; c*=.55+.6*sqrt(max(0.,1.-tube*tube)); c*=mix(.62,1.,smoothstep(0.,.16,row)); c*=.7+.6*b.r; c=mix(c,vec3(.12,.17,.06),smoothstep(.55,.72,b.g)*.5); gBump=1.; gRough=.62; }
    else if(gMid<4.5){ vec4 a=tri(p*.28,n), b=tri(p*1.1,n); c*=.6+.6*a.r; c*=.82+.32*b.a; c*=mix(.7,1.,smoothstep(.0,.12,a.b)); gH=a.r*.16+b.r*.07; gBump=1.; gRough=.88; }
    else if(gMid<5.5){ vec4 a=tri(p*.8,n); c*=.75+.5*a.r; gMetal=.85; gRough=.34+.25*a.r; }
    else if(gMid<6.5){ gEmit=c*vec3(1.5,1.05,.8)*(1.1+.5*tri(p*.5,n).r); c*=.5; }
    else { vec4 a=tri(p*1.4,n); c*=.85+.3*a.a; gH=a.r*.03; gBump=.6; }
    return c;
  }`;
export function createMaterial(tex) {
  return () => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.9 });
    m.userData.glow = { value: 0 };
    m.onBeforeCompile = s => {
      s.uniforms.uGlow = m.userData.glow; s.uniforms.uTex = { value: tex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float cap; varying float vCap; varying vec3 vRest, vRN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCap = cap; vRest = position; vRN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = surface(diffuseColor.rgb, vRest, normalize(vRN));')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
        .replace('#include <normal_fragment_maps>', 'float nFade = exp(-length(vViewPosition)*.006); if (gBump > 0.) normal = bumpN(-vViewPosition, normal, gH*gBump*nFade, faceDirection);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gEmit;
        if (gLvl > .75 && uGlow > .001) {
          vec3 q=normalize(vRN); vec4 a=tri(vRest*.05,q), b=tri(vRest*.17,q);
          float veins=pow(a.g,3.)*.8+(1.-smoothstep(.0,.1,b.b))*.9;
          totalEmissiveRadiance += (vec3(1.,.36,.06)*veins*2.6 + vec3(1.,.5,.15)*.35*uGlow)*uGlow;
        }`);
    };
    m.customProgramCacheKey = () => 'destructible2';
    return m;
  };
}

function toGeometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nrm || (m.nrm = flatNormals(m.pos)), 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
  g.setAttribute('cap', new THREE.BufferAttribute(m.cap, 1));
  g.computeBoundingSphere();
  return g;
}
// 凸包顶点越多碰撞越贵：山石取约 60 个，小碎块取约 28 个就够
function hullPoints(pos, big) {
  const limit = big ? 300 : 84;
  const n = pos.length / 3;
  if (n <= limit) return pos;
  const out = [], seen = new Set();
  const add = i => { if (!seen.has(i)) { seen.add(i); out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); } };
  // 非索引网格顶点重复约六次，跳着取足够；步长与 3 互质
  const step = n > 12000 ? 7 : n > 4000 ? 4 : 1, K = big ? 64 : 28;
  for (let k = 0; k < K; k++) {
    const y = 1 - 2 * (k + 0.5) / K, r = Math.sqrt(1 - y * y), a = k * 2.39996;
    const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
    let best = -Infinity, bi = 0;
    for (let i = 0; i < n; i += step) { const d = pos[i * 3] * dx + pos[i * 3 + 1] * y + pos[i * 3 + 2] * dz; if (d > best) { best = d; bi = i; } }
    add(bi);
  }
  return new Float32Array(out);
}

export class Destructibles {
  constructor(scene, events, { tex, heightAt, trees }) {
    this.scene = scene; this.events = events; this.trees = trees; this.heightAt = heightAt;
    this.makeMat = createMaterial(tex);
    this.baseMat = this.makeMat();
    this.glows = [];
    this.targets = [];
    this.pieces = new Set(); this.jobs = []; this.waiting = [];
    this.restoring = null;
    this.world = new RAPIER.World({ x: 0, y: -13, z: 0 }); this.world.numSolverIterations = 2; this.cost = 0;
    // 起伏的地面
    const N = 110, M = 130, W = 240, D = 190, zc = -45, hs = new Float32Array((N + 1) * (M + 1));
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) hs[i + j * (N + 1)] = heightAt((j / M - 0.5) * W, zc + (i / N - 0.5) * D);
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, zc));
    this.world.createCollider(RAPIER.ColliderDesc.heightfield(N, M, hs, { x: W, y: 1, z: D }).setFriction(0.8).setCollisionGroups(0x0004ffff), ground);
    const floor = (y, g) => this.world.createCollider(RAPIER.ColliderDesc.cuboid(400, 2, 400).setFriction(0.6).setCollisionGroups(g), this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, y - 2, 0)));
    floor(-4.6, 0x0004ffff);
    floor(-ROOT, 0x0008ffff); // 巨大的山体带着山根，落在更深的一层
    // 散落的砖瓦用批渲染，避免上千次绘制
    this.batch = new THREE.BatchedMesh(4200, 4200 * 36, 0, this.baseMat);
    this.batch.castShadow = this.batch.receiveShadow = true; this.batch.frustumCulled = false; this.batch.sortObjects = false;
    this.batch.perObjectFrustumCulled = true; scene.add(this.batch);
  }

  addMountain(mesh, x, z, rotY = 0, { y = 0, floating = false } = {}) {
    const t = { kind: 'mountain', floating, damage: 0, children: [], at: new V(x, y, z), rot: new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), rotY), src: mesh, volume: volume(mesh.pos) };
    t.recs = (mesh.trees || []).map(d => this.trees.add(d));
    this.targets.push(t); this._spawnMountain(t);
    return t;
  }
  _spawnMountain(t) {
    t.damage = 0;
    this._piece({ target: t, mesh: t.src, at: t.at, rot: t.rot, fixed: true, big: true, volume: t.volume, trees: t.recs });
  }
  _hurt(t, v) {
    t.damage = Math.min(1, t.damage + v); t.onHurt?.();
    for (const c of t.children) if (c.intact) this._activate(c);
  }

  addStructure(blocks, x, z, rotY = 0, scale = 1, y = this.heightAt(x, z)) {
    const rot = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), rotY), base = new V(x, y, z);
    const list = blocks.map(b => {
      const s = a => a.map(v => v * scale), m = { pos: s(b.mesh.pos), col: b.mesh.col, cap: b.mesh.cap }; m.nrm = flatNormals(m.pos);
      const local = new V(...b.at).multiplyScalar(scale);
      return { mesh: m, hull: s(b.hull).map(v => v * 0.955), half: b.half && b.half.map(v => v * scale * 0.955), inner: b.inner, local, vol: volume(m.pos), at: local.clone().applyQuaternion(rot).add(base) };
    });
    const t = { kind: 'structure', damage: 0, at: base, rot, blocks: list, weight: Math.min(1.5, list.length / 120) };
    const n = list.reduce((s, b) => s + b.mesh.cap.length, 0), M = { pos: new Float32Array(n * 3), col: new Float32Array(n * 3), nrm: new Float32Array(n * 3), cap: new Float32Array(n) };
    let k = 0; const p = new V(), bb = new THREE.Box3();
    for (const b of list) {
      for (let i = 0; i < b.mesh.pos.length; i += 3) { p.fromArray(b.mesh.pos, i).add(b.local).toArray(M.pos, k + i); bb.expandByPoint(p.applyQuaternion(rot).add(base)); }
      M.col.set(b.mesh.col, k); M.nrm.set(b.mesh.nrm, k); M.cap.set(b.mesh.cap, k / 3); k += b.mesh.pos.length;
      b.geo = toGeometry(b.mesh); b.gid = -1;
    }
    t.merged = new THREE.Mesh(toGeometry(M), this.baseMat);
    t.merged.position.copy(base); t.merged.quaternion.copy(rot);
    t.merged.castShadow = t.merged.receiveShadow = true;
    t.box = bb; t.center = bb.getCenter(new V()); t.radius = bb.getSize(new V()).length() / 2;
    this.targets.push(t);
    this._spawnStructure(t);
    return t;
  }
  _spawnStructure(t) {
    t.damage = 0; t.intact = true;
    this.scene.add(t.merged);
    const s = t.box.getSize(new V());
    t.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(t.center.x, t.center.y, t.center.z));
    t.collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(s.x * 0.42, s.y / 2, s.z * 0.42), t.body);
  }

  _piece({ target, mesh, hull, at, rot, fixed, big, inner, volume: vol, mat, vel, ang, home, block, trees }) {
    // 完整的砖块走批渲染，切碎的单独成网格
    const geo = block ? block.geo : toGeometry(mesh);
    const obj = block ? new THREE.Object3D() : new THREE.Mesh(geo, mat || this.baseMat);
    if (block) obj.geometry = geo; else obj.castShadow = obj.receiveShadow = true;
    obj.position.copy(at); obj.quaternion.copy(rot);
    const desc = (fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.02).setAngularDamping(big ? 0.12 : 0.35))
      .setTranslation(at.x, at.y, at.z).setRotation(rot);
    const body = this.world.createRigidBody(desc);
    let col = null;
    let minY = 0;
    if (big) { const r = new V(0, 1, 0).applyQuaternion(rot.clone().invert()), q = mesh.pos; minY = 1e9; for (let i = 0; i < q.length; i += 3) { const y = q[i] * r.x + q[i + 1] * r.y + q[i + 2] * r.z; if (y < minY) minY = y; } minY += at.y; }
    // 同屏散块太多时，新散块之间不再互相碰撞，只与地面、山石碰撞
    const lite = !big && !fixed && this.loose > (this.cost > 8 ? 160 : 420);
    const rooted = big && minY < -0.5;
    const pts = block?.half ? null : hull || hullPoints(mesh.pos, big);
    const cd = block?.half ? RAPIER.ColliderDesc.cuboid(...block.half) : RAPIER.ColliderDesc.convexHull(pts);
    if (cd) col = this.world.createCollider(cd.setFriction(big ? 0.2 : 0.6).setRestitution(0.05).setDensity(big ? 0.4 : 1).setCollisionGroups(rooted ? 0x0002fffb : lite ? 0x0010ffee : 0x0001ffff), body);
    if (!col) { this.world.removeRigidBody(body); if (!block) geo.dispose(); return null; }
    if (vel) body.setLinvel(vel, true);
    if (ang) body.setAngvel(ang, true);
    const p = { target, mesh, obj, body, fixed, big, inner, volume: vol ?? volume(mesh.pos), home: (home || at).clone(), born: performance.now(), trees: trees || [], inst: -1 };
    obj.userData.piece = p;
    if (block) {
      if (block.gid < 0) block.gid = this.batch.addGeometry(geo);
      p.inst = this.batch.addInstance(block.gid); p.block = block;
    } else this.scene.add(obj);
    this.pieces.add(p); this._sync(p);
    return p;
  }
  _sync(p) {
    p.obj.updateMatrix(); p.obj.matrixWorld.copy(p.obj.matrix);
    if (p.inst >= 0) this.batch.setMatrixAt(p.inst, p.obj.matrix);
    for (const r of p.trees) this.trees.place(r, p.obj.matrix);
  }
  _remove(p, keepTrees) {
    if (!this.pieces.delete(p)) return;
    this.world.removeRigidBody(p.body);
    if (p.inst >= 0) this.batch.deleteInstance(p.inst); else { this.scene.remove(p.obj); p.obj.geometry.dispose(); }
    if (!keepTrees) for (const r of p.trees) this.trees.hide(r);
  }

  _activate(t, fixedTest) {
    if (!t.intact) return [];
    t.intact = false; t.damage = 1;
    this.scene.remove(t.merged);
    this.world.removeRigidBody(t.body); t.body = t.collider = null;
    const list = t.blocks.map(b => { if (!fixedTest) this.loose = (this.loose || 0) + 1; return this._piece({
      target: t, mesh: b.mesh, hull: b.hull, at: b.at, rot: t.rot, inner: b.inner, volume: b.vol, block: b, fixed: fixedTest ? fixedTest(b) : false,
    }); }).filter(Boolean);
    this.events.broke?.(t);
    return list;
  }

  _glowMat() {
    const m = this.makeMat(); m.userData.glow.value = 1.6;
    this.glows.push(m); return m;
  }

  // 世界空间平面切一个碎块，返回新碎块
  _cut(p, n, d, opt) {
    const q = p.obj.quaternion, inv = q.clone().invert();
    const ln = n.clone().applyQuaternion(inv), ld = d - n.dot(p.obj.position);
    const parts = slice(p.mesh, ln.toArray(), ld, p.inner || ROCK, (p.inner || ROCK).mid ?? 0);
    if (!parts) return null;
    const vols = parts.map(x => volume(x.pos));
    const min = p.big ? 1.5 : 0.01;
    if (Math.min(...vols) < min || parts.some(x => x.pos.length < 36)) return null;
    const lv = p.body.linvel(), av = p.body.angvel();
    const made = [];
    parts.forEach((mesh, i) => {
      const side = i === 0 ? 1 : -1, o = opt(side, vols[i]);
      const np = this._piece({ target: p.target, mesh, at: p.obj.position, rot: q, fixed: o.fixed, big: p.big && vols[i] > 12, inner: p.inner || ROCK,
        trees: p.trees.filter(r => (ln.dot(r.v) - ld > 0) === (i === 0)), volume: vols[i], mat: opt.mat, vel: o.vel || lv, ang: o.ang || av, home: p.home });
      if (np) { np.side = side; if (o.split && np.big) { np.split = o.split; np.splitT = 1.5; } np.body.wakeUp(); made.push(np); }
    });
    for (const r of p.trees) if (!made.some(m => m.trees.includes(r))) this.trees.hide(r);
    this._remove(p, true);
    return made;
  }

  // 刀光：eye 为相机位置，a/b 为划痕两端的世界方向，hits 为命中的目标
  slash(n, eye, sweep, accept) {
    n = n.clone(); if (n.y < 0) n.negate();
    const d = n.dot(eye), steep = n.y < 0.42, mat = this._glowMat();
    const down = new V(0, -1, 0).addScaledVector(n, n.y); // 沿切面下滑方向
    const points = [];
    const opt = scale => Object.assign((side, vol) => {
      if (steep) {
        const lateral = n.clone().setY(0).normalize().multiplyScalar(side * scale);
        // 劈开后两半向外倾倒
        const ang = new V(lateral.z, 0, -lateral.x).multiplyScalar(0.085);
        return { vel: lateral.clone().multiplyScalar(0.9).add(new V(0, 0.4, 0)), ang, fixed: false, split: lateral.normalize() };
      }
      if (side < 0) return { fixed: 'keep' };
      return { vel: down.clone().multiplyScalar(scale * 0.7).addScaledVector(sweep, scale * 0.8).add(new V(0, 0.8, 0)), ang: new V(sweep.z, 0, -sweep.x).multiplyScalar(0.12), fixed: false };
    }, { mat });
    const run = (p, scale) => {
      const base = opt(scale);
      const wrapped = Object.assign((side, vol) => { const o = base(side, vol); if (o.fixed === 'keep') o.fixed = p.fixed; if (p.target.floating) o.fixed = false; return o; }, { mat });
      const made = this._cut(p, n, d, wrapped);
            return made;
    };
    const cutStructure = t => {
      if (!t.intact) return;
      const list = this._activate(t, b => !steep && n.dot(b.at) < d);
      for (const p of list) if (!run(p, 3.2) && !p.fixed) { const o = opt(3.2)(n.dot(p.obj.position) > d ? 1 : -1, 1); if (o.vel) p.body.setLinvel(o.vel, true); }
    };
    const centre = p => p.obj.geometry.boundingSphere.center.clone().applyQuaternion(p.obj.quaternion).add(p.obj.position);
    const bigs = [], smalls = [], houses = [];
    for (const t of this.targets) if (t.kind === 'structure' && t.intact && Math.abs(n.dot(t.center) - d) < t.radius && accept(t.center, t.radius * 0.8)) houses.push(t);
    for (const p of this.pieces) {
      const r = p.obj.geometry.boundingSphere.radius; if (!p.big && (p.volume < 0.08 || smalls.length > 60)) continue;
      const c = centre(p); if (Math.abs(n.dot(c) - d) > r || !accept(c, r * 0.8)) continue;
      (p.big ? bigs : smalls).push(p); if (p.big) points.push(c);
    }
    for (const t of houses) points.push(t.center.clone());
    for (const p of bigs) this.jobs.push(() => { if (this.pieces.has(p) && run(p, 7.5) && p.target.kind === 'mountain') this._hurt(p.target, 1); });
    for (const t of houses) this.jobs.push(() => cutStructure(t));
    if (smalls.length) this.jobs.push(() => { for (const p of smalls) if (this.pieces.has(p)) run(p, 3); });
    return { cuts: bigs.length + houses.length + (smalls.length ? 1 : 0), points };
  }
  // 连砍时按顺序执行；下一刀要等上一刀切完，才能切到新碎块
  queueSlash(start) { this.waiting.push(start); }
  _work(budget) {
    const t0 = performance.now();
    while (performance.now() - t0 < budget) {
      const j = this.jobs.shift(); if (j) { j(); continue; }
      const w = this.waiting.shift(); if (!w) return; w();
    }
  }

  // boost：威力倍数，2 即冲击速度、崩落深度、对山体的伤害翻倍，波及面积翻倍
  blast(point, power, boost = 1) {
    const R = (7 + power * 9) * Math.sqrt(boost), mat = this._glowMat();
    for (const t of this.targets) if (t.kind === 'structure' && t.intact && t.box.distanceToPoint(point) < R * 0.55) this._activate(t);
    const list = [...this.pieces];
    let extra = [];
    for (const p of list) {
      const bs = p.obj.geometry.boundingSphere, c = bs.center.clone().applyQuaternion(p.obj.quaternion).add(p.obj.position);
      if (c.distanceTo(point) > R + bs.radius) continue;
      if (p.big && this.pieces.size < MAX_PIECES) {
        // 从命中面崩下一大片，再碎成几块
        const out = p.fixed ? point.clone().sub(new V(c.x, point.y, c.z)) : point.clone().sub(c);
        if (out.lengthSq() < 0.01) out.set(0, 0, 1);
        out.normalize().add(new V(0, 0.28, 0)).normalize();
        const depth = (2.2 + power * 4.5) * boost, d = out.dot(point) - depth;
        const made = this._cut(p, out, d, Object.assign(side => ({ fixed: side < 0 && p.fixed }), { mat }));
        if (!made) continue;
        this._hurt(p.target, 0.5 * boost);
        if (p.target.floating) for (const m of made) if (m.fixed) { m.fixed = false; m.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); }
        let chunks = made.filter(m => m.side > 0);
        for (let k = 0; k < 3 + Math.round(power * 2); k++) {
          const n = new V(Math.random() - 0.5, (Math.random() - 0.5) * 0.8, Math.random() - 0.5).normalize();
          const o = point.clone().addScaledVector(out, -1.5).add(new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(7));
          chunks = chunks.flatMap(c => c.volume > 10 ? this._cut(c, n, n.dot(o), Object.assign(() => ({ fixed: false }), { mat })) || [c] : [c]);
        }
        extra.push(...chunks);
      }
    }
    for (const p of [...this.pieces]) {
      const bs = p.obj.geometry.boundingSphere, c = bs.center.clone().applyQuaternion(p.obj.quaternion).add(p.obj.position);
      const dist = c.distanceTo(point);
      if (dist > R + (extra.includes(p) ? bs.radius : 0)) continue;
      if (p.fixed) { if (p.target.kind !== 'structure') continue; p.fixed = false; p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); }
      const dir = c.sub(point); dir.y += 2.2; dir.normalize();
      const fall = Math.max(0.12, 1 - dist / R), s = (9 + power * 15) * boost * fall * (p.big ? 0.4 : 0.6 + Math.random() * 0.7);
      const v = p.body.linvel();
      p.body.setLinvel({ x: v.x + dir.x * s, y: v.y + dir.y * s, z: v.z + dir.z * s }, true);
      const w = (p.big ? 0.7 : 7) * fall;
      p.body.setAngvel({ x: (Math.random() - 0.5) * w, y: (Math.random() - 0.5) * w, z: (Math.random() - 0.5) * w }, true);
    }
    return R;
  }

  moving() { if (this.restoring) return true; for (const p of this.pieces) if (!p.fixed && !p.body.isSleeping()) return true; return false; }
  step(dt) {
    if (this.restoring) this.jobs.length = this.waiting.length = 0; else this._work(9);
    this.loose = 0; for (const p of this.pieces) if (!p.big && !p.fixed && !p.body.isSleeping()) this.loose++;
    if (this.restoring) return this._stepRestore(dt);
    if (dt > 0) {
      // 物理本身已经慢了就不再加子步，宁可散块略慢，也不能拖住手的显示
      const n = dt > 0.02 && this.cost < 6 ? 2 : 1, t0 = performance.now();
      this.world.timestep = Math.min(1 / 30, Math.max(dt / n, 1e-4));
      for (let i = 0; i < n; i++) this.world.step();
      this.cost += ((performance.now() - t0) / n - this.cost) * 0.2;
    }
    for (const p of this.pieces) {
      if (p.fixed || p.body.isSleeping()) continue;
      // 慢慢蹭动的小散块落定后直接休眠；被撞到会自动醒来
      if (!p.big && dt > 0) {
        const v = p.body.linvel(), w = p.body.angvel(), busy = this.cost > 8 ? 4 : 1;
        p.calm = Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z) < 0.35 * busy && Math.abs(w.x) + Math.abs(w.y) + Math.abs(w.z) < 0.6 * busy ? (p.calm || 0) + dt : 0;
        if (p.calm > 0.4) { p.calm = 0; p.body.sleep(); }
      }
      const t = p.body.translation(), r = p.body.rotation();
      p.obj.position.set(t.x, t.y, t.z); p.obj.quaternion.set(r.x, r.y, r.z, r.w); this._sync(p);
      if (p.volume > 0.3) { const wet = t.y < -0.4 && this.heightAt(t.x, t.z) < -1; if (wet && !p.wet) this.events.splash?.(p.obj.position, Math.min(1, p.volume / 40)); p.wet = wet; }
      // 劈开的山体持续向外倾倒一小段时间，避免半座山立在原地
      if (p.splitT > 0 && !p.target.floating) {
        p.splitT -= dt;
        if (UPV.set(0, 1, 0).applyQuaternion(p.obj.quaternion).y > 0.8) {
          const v = p.body.linvel(), l = Math.hypot(v.x, v.z);
          p.body.setAngvel({ x: p.split.z * 0.15, y: 0, z: -p.split.x * 0.15 }, true);
          if (l < 4.5) p.body.setLinvel({ x: p.split.x * 4.5, y: v.y, z: p.split.z * 4.5 }, true);
        }
      }
      if (t.y < -60 || Math.abs(t.x) > 300 || Math.abs(t.z) > 300) this._remove(p);
      else if (p.big) this._heavyContacts(p);
    }
    // 山石砸到完好的建筑就砸塌
    for (const t of this.targets) if (t.intact) {
      let hit = null;
      this.world.contactPairsWith(t.collider, o => {
        const b = o.parent(); if (!b || !b.isDynamic()) return;
        const v = b.linvel(); if (Math.hypot(v.x, v.y, v.z) > 2.5 && b.mass() > 3) hit = { v, m: b.mass() };
      });
      if (hit) for (const p of this._activate(t)) p.body.setLinvel({ x: hit.v.x * 0.5 + (Math.random() - 0.5) * 3, y: Math.random() * 3, z: hit.v.z * 0.5 + (Math.random() - 0.5) * 3 }, true);
    }
    for (let i = this.glows.length - 1; i >= 0; i--) {
      const m = this.glows[i], g = m.userData.glow; g.value *= Math.exp(-dt * 0.42);
      if (g.value < 0.02) {
        g.value = 0; this.glows.splice(i, 1);
        for (const p of this.pieces) if (p.inst < 0 && p.obj.material === m) p.obj.material = this.baseMat;
        m.dispose();
      }
    }
    if (this.pieces.size > MAX_PIECES) {
      const small = [...this.pieces].filter(p => !p.big && !p.fixed).sort((a, b) => a.volume - b.volume);
      for (let i = 0; i < Math.min(6, small.length); i++) this._remove(small[i]);
    }
  }
  _heavyContacts(p) {
    const v = p.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    const prev = p.lastSpeed || 0; p.lastSpeed = sp;
    if (prev - sp > 3.2 && performance.now() - p.born > 250) {
      const bs = p.obj.geometry.boundingSphere, c = bs.center.clone().applyQuaternion(p.obj.quaternion).add(p.obj.position);
      c.y = Math.max(0.5, c.y - bs.radius * 0.6);
      this.events.thud?.(c, Math.min(1, (prev - sp) / 10), bs.radius);
    }
  }

  restore() {
    this.jobs.length = this.waiting.length = 0;
    if (this.restoring || !this.targets.some(t => t.damage)) return false;
    this.restoring = { t: 0, list: [...this.pieces].map(p => {
      return { p, fromP: p.obj.position.clone(), fromQ: p.obj.quaternion.clone(), toP: p.home, toQ: p.target.rot, delay: Math.random() * 0.25, lift: p.big ? 2 : 4 + Math.random() * 6 };
    }) };
    return true;
  }
  _stepRestore(dt) {
    const R = this.restoring; R.t += dt / 1.9;
    for (const e of R.list) {
      let t = Math.min(1, Math.max(0, (R.t - e.delay) / 0.75)); t = t * t * (3 - 2 * t);
      e.p.obj.position.lerpVectors(e.fromP, e.toP, t); e.p.obj.position.y += Math.sin(t * Math.PI) * e.lift;
      e.p.obj.quaternion.slerpQuaternions(e.fromQ, e.toQ, t); this._sync(e.p);
    }
    if (R.t >= 1.05) {
      this.restoring = null;
      for (const p of [...this.pieces]) this._remove(p);
      for (const m of this.glows) m.dispose();
      this.glows = [];
      for (const t of this.targets) if (t.kind === 'mountain') this._spawnMountain(t); else if (!t.intact) this._spawnStructure(t);
      for (const t of this.targets) t.onRestore?.();
      this.events.restored?.();
    }
  }
  ratio() {
    let a = 0, b = 0;
    for (const t of this.targets) { const w = t.kind === 'mountain' ? 1.5 : t.weight; b += w; a += w * t.damage; }
    return a / b;
  }
  meshes() { return [...this.targets.filter(t => t.intact).map(t => t.merged), ...[...this.pieces].filter(p => p.inst < 0).map(p => p.obj)]; }
}
