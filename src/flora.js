// 植被：山上的树（随山体一起断裂）、地面树木（会被炸飞、劈倒）、草、花、芦苇
import * as THREE from 'three';
import { rng, noise } from './shapes.js';
import { heightAt, pathDist, padDist, riverX, SCORCH_UV } from './world.js';
const V = THREE.Vector3;

function builder() {
  const pos = [], nrm = [], col = [], sway = [];
  const tri = (a, b, c, n, k, w) => { for (const [i, p] of [a, b, c].entries()) { pos.push(p.x, p.y, p.z); const m = Array.isArray(n) ? n[i] : n; nrm.push(m.x, m.y, m.z); col.push(...(Array.isArray(k[0]) ? k[i] : k)); sway.push(w); } };
  return {
    limb(a, b, r0, r1, k, n = 6) {
      const d = b.clone().sub(a).normalize(), u = new V(1, 0.2, 0.1).cross(d).normalize(), w = d.clone().cross(u);
      for (let i = 0; i < n; i++) { const e = [i, i + 1].map(j => u.clone().multiplyScalar(Math.cos(j / n * 6.283)).addScaledVector(w, Math.sin(j / n * 6.283))); const A = a.clone().addScaledVector(e[0], r0), B = a.clone().addScaledVector(e[1], r0), C = b.clone().addScaledVector(e[1], r1), D = b.clone().addScaledVector(e[0], r1); tri(A, B, C, [e[0], e[1], e[1]], k, 0); tri(A, C, D, [e[0], e[1], e[0]], k, 0); }
    },
    // 一团叶片：叶片法线朝外，受光像蓬松的球
    clump(c, rx, ry, rz, n, size, dark, light, r, flat = 0) {
      for (let i = 0; i < n; i++) {
        const d = new V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), k = Math.pow(r(), 0.4), p = new V(d.x * rx * k, d.y * ry * k, d.z * rz * k).add(c);
        const a = new V(r() - 0.5, (r() - 0.5) * (1 - flat), r() - 0.5).normalize(), b = a.clone().cross(d).normalize(), s = size * (0.65 + r() * 0.7);
        const t = Math.max(0, Math.min(1, 0.5 + d.y * 0.45 * k + (k - 0.75) * 0.5 + (r() - 0.5) * 0.25)), col = dark.map((v, j) => v + (light[j] - v) * t), nn = d.clone().multiplyScalar(0.8).add(new V(0, 0.45, 0)).normalize();
        const P = [p.clone().addScaledVector(a, -s), p.clone().addScaledVector(b, s * 0.55), p.clone().addScaledVector(a, s), p.clone().addScaledVector(b, -s * 0.55)];
        tri(P[0], P[1], P[2], nn, col, 1); tri(P[0], P[2], P[3], nn, col, 1);
      }
    },
    done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1)); return g; },
  };
}
const lin = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => Math.pow(v / 255, 2.2));
const BARK = lin(0x4a3526);
function broadleaf(seed, dark, light, n = 480) {
  const r = rng(seed), b = builder(), top = new V((r() - 0.5) * 0.6, 2.6, (r() - 0.5) * 0.6); b.limb(new V(0, -0.5, 0), top, 0.26, 0.15, BARK, 7);
  const m = 7; for (let i = 0; i < m; i++) { const a = i / m * 6.28 + r(), c = new V(Math.cos(a) * (0.7 + r() * 0.9), 3 + r() * 1.7, Math.sin(a) * (0.7 + r() * 0.9)); b.limb(top.clone().lerp(new V(0, 1.4, 0), r() * 0.5), c, 0.1, 0.04, BARK, 5); const s = 0.85 + r() * 0.5; b.clump(c, s, s * 0.75, s, n / (m + 1), 0.185, dark, light, r); }
  b.clump(new V(0, 4.5, 0), 1.1, 0.8, 1.1, n / (m + 1), 0.185, dark, light, r); return b.done();
}
function pine(seed, n = 460) {
  const r = rng(seed), b = builder(), K = []; let p = new V(0, -0.5, 0), dir = new V((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5);
  for (let i = 0; i < 5; i++) { const q = p.clone().addScaledVector(dir.clone().normalize(), 1.1); b.limb(p, q, 0.24 - i * 0.035, 0.2 - i * 0.035, BARK, 7); p = q; dir.add(new V((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7)); if (i > 0) K.push(p.clone()); }
  K.forEach((c, i) => { for (let j = 0; j < 2; j++) { const a = i * 2.4 + j * 3 + r(), l = 1.5 - i * 0.25, e = c.clone().add(new V(Math.cos(a) * l, 0.15, Math.sin(a) * l)); b.limb(c, e, 0.08, 0.03, BARK, 5); b.clump(e.clone().add(new V(0, 0.15, 0)), 0.95 - i * 0.08, 0.26, 0.95 - i * 0.08, n / 9, 0.15, lin(0x14301f), lin(0x4f7f45), r, 0.7); } });
  b.clump(p.clone().add(new V(0, 0.2, 0)), 0.9, 0.3, 0.9, n / 9, 0.15, lin(0x14301f), lin(0x4f7f45), r, 0.7); return b.done();
}
function smallTree(seed, dark, light) { const r = rng(seed), b = builder(); b.limb(new V(0, -0.4, 0), new V(0.1, 1.3, 0), 0.13, 0.07, BARK, 4); b.clump(new V(0.1, 1.7, 0), 0.75, 0.75, 0.75, 26, 0.36, dark, light, r); b.clump(new V(-0.2, 1.25, 0.25), 0.55, 0.45, 0.55, 14, 0.33, dark, light, r); return b.done(); }
function bamboo(seed) { const r = rng(seed), b = builder(); for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 1.8, z = (r() - 0.5) * 1.8, h = 4.5 + r() * 2.2, l = new V((r() - 0.5) * 1.1, 0, (r() - 0.5) * 1.1), a = new V(x, -0.4, z), m = new V(x, h * 0.6, z).addScaledVector(l, 0.35), t = new V(x, h, z).add(l); b.limb(a, m, 0.07, 0.06, lin(0x7f9a45), 5); b.limb(m, t, 0.06, 0.02, lin(0x86a24a), 5); for (let k = 0; k < 3; k++) b.clump(m.clone().lerp(t, 0.2 + k * 0.4), 0.65, 0.5, 0.65, 20, 0.17, lin(0x35561f), lin(0x93b84d), r); } return b.done(); }
function willow(seed) {
  const r = rng(seed), b = builder(), top = new V(0.2, 2.8, 0); b.limb(new V(0, -0.5, 0), top, 0.3, 0.16, BARK, 7);
  for (let i = 0; i < 44; i++) { const a = r() * 6.28, d = 0.6 + r() * 1.5, s = top.clone().add(new V(Math.cos(a) * d * 0.6, 1.2 + r() * 0.5, Math.sin(a) * d * 0.6)), L = 1.8 + r() * 1.7; for (let k = 0; k < 7; k++) b.clump(s.clone().add(new V(Math.cos(a) * k * 0.13, -k * L / 7 - 0.05 * k * k * 0.1, Math.sin(a) * k * 0.13)), 0.13, 0.2, 0.13, 2, 0.2, lin(0x4b6a25), lin(0xa5bf57), r); }
  b.clump(top.clone().add(new V(0, 1.2, 0)), 1.2, 0.6, 1.2, 80, 0.22, lin(0x4b6a25), lin(0xa5bf57), r); return b.done();
}

function foliageMaterial(uT) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.7 });
  m.onBeforeCompile = s => {
    s.uniforms.uT = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform float uT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { vec3 ip=instanceMatrix[3].xyz; float w=sin(uT*1.3+ip.x*.35+ip.z*.2+position.y)*.5+sin(uT*3.1+position.x*4.+ip.x)*.22; transformed.x+=sway*w*.09*max(position.y,0.)*.35; transformed.z+=sway*w*.05; }
      #endif`);
    // 叶片按外法线着色，不因背面翻转变黑；加一点透光
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .16;');
  };
  return m;
}
function shadowOnly(im) { im.castShadow = im.receiveShadow = true; return im; }

// 山上的树：记录局部位置，由所在碎块带着走
export class MountainTrees {
  constructor(scene, uT, max = 2600) {
    const G = [[lin(0x173522), lin(0x4d7a3d)], [lin(0x1f4022), lin(0x719443)], [lin(0x5a2416), lin(0xc9632c)], [lin(0x274a2a), lin(0x8aa04a)]];
    const mat = foliageMaterial(uT); this.types = G.map(([a, b], i) => { const im = shadowOnly(new THREE.InstancedMesh(smallTree(i + 3, a, b), mat, max)); im.count = 0; im.frustumCulled = false; scene.add(im); return im; });
    this.q = new THREE.Quaternion(); this.s = new V(); this.m = new THREE.Matrix4(); this.l = new THREE.Matrix4(); this.n = 0;
  }
  add(d) {
    const k = this.n++ % 11, t = k === 0 ? 2 : k < 5 ? 0 : k < 9 ? 1 : 3, im = this.types[t], rec = { v: new V(...d.p), im, i: im.count++, local: new THREE.Matrix4().compose(new V(...d.p), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), d.a), new V(d.s, d.s * (0.9 + (k % 4) * 0.12), d.s)) };
    return rec;
  }
  place(r, matrix) { r.im.setMatrixAt(r.i, this.m.multiplyMatrices(matrix, r.local)); r.im.instanceMatrix.needsUpdate = true; }
  hide(r) { r.im.setMatrixAt(r.i, this.m.makeScale(0, 0, 0)); r.im.instanceMatrix.needsUpdate = true; }
}

export class GroundTrees {
  constructor(scene, uT) {
    const r = rng(404), mat = foliageMaterial(uT);
    const kinds = [pine(1), pine(8), broadleaf(2, lin(0x1c3a1a), lin(0x7c9a3e)), broadleaf(5, lin(0x9c4a63), lin(0xffc9d6), 560), broadleaf(9, lin(0x6b2413), lin(0xe07a30)), willow(4), bamboo(6), broadleaf(12, lin(0x2b4a1c), lin(0xa8a73f))];
    const spots = kinds.map(() => []);
    const ok = (x, z) => heightAt(x, z) > 0.15 && pathDist(x, z) > 2.2 && padDist(x, z) > 0.3;
    const put = (k, x, z, s) => spots[k].push([x, z, s, r() * 6.28]);
    for (let i = 0, n = 0; i < 6000 && n < 300; i++) {
      const x = (r() - 0.5) * 170, z = 24 - r() * 62; if (!ok(x, z)) continue;
      if (z > 8 && Math.abs(x) < 13 + (z - 8) * 0.9) continue; // 留出近景视野
      const rd = Math.abs(x - riverX(z)), f = noise(x * 0.07 + 3, 0, z * 0.07); if (f < 0.44 && Math.abs(x) < 52) continue; n++;
      if (rd < 11 && r() < 0.5) put(5, x, z, 0.9 + r() * 0.4); else { const k = r(); put(k < 0.2 ? 0 : k < 0.36 ? 1 : k < 0.58 ? 2 : k < 0.72 ? 3 : k < 0.8 ? 4 : k < 0.9 ? 6 : 7, x, z, 0.85 + r() * 0.7); }
    }
    // 点景：桃花与竹丛
    for (const [k, x, z, s] of [[3, -9, 1.5, 1.2], [3, -20.5, -8.5, 1.3], [3, 4.4, 8.2, 1.2], [3, 21, -13, 1.1], [3, -5, -10.5, 1.2], [6, -22, 3.5, 1], [6, 31, -8.5, 1], [6, -34, -9, 1.2], [0, -5, -18.5, 1.3], [1, 16.5, -20, 1.2], [3, 17, 2.5, 1.3], [5, 1.5, -8, 1.1], [5, 13, -6, 1.2], [3, -17, 14.5, 1.3], [0, 24, 12, 1.5], [2, -30, 14, 1.4]]) put(k, x, z, s);
    this.recs = []; this.active = new Set();
    kinds.forEach((g, k) => {
      const im = shadowOnly(new THREE.InstancedMesh(g, mat, spots[k].length)); im.frustumCulled = false; im.layers.set(2); scene.add(im); const c = new THREE.Color();
      spots[k].forEach(([x, z, s, a], i) => { const rec = { im, i, at: new V(x, heightAt(x, z), z), q: new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), a), s, down: false, p: new V(), r: new THREE.Quaternion(), v: new V(), w: new V() }; this.recs.push(rec); this.reset(rec); im.setColorAt(i, c.setScalar(0.8 + r() * 0.35)); });
    });
    this.m = new THREE.Matrix4();
  }
  reset(t) { t.down = false; t.p.copy(t.at); t.r.copy(t.q); this.write(t); }
  write(t) { t.im.setMatrixAt(t.i, (this.m ||= new THREE.Matrix4()).compose(t.p, t.r, new V(t.s, t.s, t.s))); t.im.instanceMatrix.needsUpdate = true; }
  launch(t, v, spin) { t.down = true; t.v.copy(v); t.w.copy(spin); t.rest = 0; this.active.add(t); }
  blast(c, R, power) {
    for (const t of this.recs) { const d = t.p.distanceTo(c); if (d > R * 1.25) continue; const k = 1 - d / (R * 1.25), dir = t.p.clone().sub(c).setY(0).normalize(); this.launch(t, dir.clone().multiplyScalar((4 + 16 * power) * k).add(new V(0, 3 + 12 * k * power, 0)), new V(dir.z, 0, -dir.x).multiplyScalar(1.5 + 3 * k)); }
  }
  fell(accept, sweep) { let n = 0; for (const t of this.recs) if (!t.down && n < 24 && accept(t.p.clone().add(new V(0, 2.5 * t.s, 0)), 1.2 * t.s)) { n++; const d = sweep.clone().setY(0); if (d.lengthSq() < 0.01) d.set(1, 0, 0); d.normalize(); this.launch(t, d.clone().multiplyScalar(2.5).add(new V(0, 2, 0)), new V(d.z, 0, -d.x).multiplyScalar(1.2)); } }
  update(dt) {
    const q = new THREE.Quaternion();
    for (const t of this.active) {
      t.v.y -= 13 * dt; t.p.addScaledVector(t.v, dt); const l = t.w.length(); if (l > 0.01) t.r.premultiply(q.setFromAxisAngle(t.w.clone().divideScalar(l), l * dt));
      const g = heightAt(t.p.x, t.p.z) + 0.25;
      if (t.p.y < g) { t.p.y = g; t.v.y = Math.abs(t.v.y) * 0.15; t.v.multiplyScalar(0.8); const up = new V(0, 1, 0).applyQuaternion(t.r); if (Math.abs(up.y) < 0.25) t.w.multiplyScalar(0.6); if (t.v.length() < 0.6 && t.w.length() < 0.35) this.active.delete(t); }
      this.write(t);
    }
  }
  restore() { this.active.clear(); for (const t of this.recs) if (t.down) this.reset(t); }
}

export function grass(scene, { uT, scorch, tex }, count = 64000) {
  const g = new THREE.InstancedBufferGeometry(), S = 2, pos = [], idx = [];
  for (let i = 0; i <= S; i++) { const t = i / S, w = 0.06 * (1 - t * t * 0.95); pos.push(-w, t, 0, w, t, 0); if (i < S) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
  const r = rng(88), off = new Float32Array(count * 4), tint = new Float32Array(count * 4); let n = 0;
  for (let i = 0; i < count * 4 && n < count; i++) {
    const near = r() < 0.6, z = near ? 33 - Math.pow(r(), 0.8) * 24 : 12 - r() * 36, x = (r() - 0.5) * (near ? 34 + (34 - z) * 2.2 : 120);
    const h = heightAt(x, z); if (h < 0.1 || pathDist(x, z) < 1.5 + r()) continue; const pd = padDist(x, z); if (pd < -1.5 + r() * 1.5) continue;
    const f = noise(x * 0.16, 2, z * 0.16); if (r() > f * 1.5) continue;
    const k = n * 4; off.set([x, h - 0.05, z, (near ? 0.5 : 0.42) * (0.55 + r() * 0.6 + f * 0.7)], k); tint.set([r() * 6.28, r(), f, 0], k); n++;
  }
  g.instanceCount = n; g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4)); g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uT, uSc: { value: scorch.tex }, uTex: { value: tex } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 off,tint; uniform float uT; uniform sampler2D uSc,uTex; varying vec3 vC; ${SCORCH_UV}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(sin(tint.x)*.25,1.,cos(tint.x)*.25));')
      .replace('#include <begin_vertex>', `float sc=texture2D(uSc,scUv(off.xz)).r; float hh=off.w*(1.-sc*.92); float t=position.y; float ca=cos(tint.x), sa=sin(tint.x);
        float wind=texture2D(uTex,off.xz*.008-vec2(uT*.022,uT*.008)).r; float bend=(.25+tint.y*.35+(wind-.45)*1.9+sin(uT*2.6+off.x*1.3+off.z)*.06)*hh;
        float wide=1.+smoothstep(22.,60.,distance(off.xyz,cameraPosition))*1.6;
        vec3 transformed=vec3(position.x*ca*wide,t*hh,position.x*sa*wide)+vec3(sa*.35+.8,0.,-ca*.35+.3)*bend*t*t+off.xyz; transformed.y-=bend*t*t*.25;
        vC=mix(vec3(.035,.075,.012),mix(vec3(.22,.36,.05),vec3(.50,.50,.12),tint.y*.55+tint.z*.35),t*t*.85+.15*t); vC*=.8+wind*.5; vC=mix(vC,vec3(.02,.016,.013),sc);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', 'diffuseColor.rgb = vC;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; o.layers.set(2); scene.add(o);
  flowers(scene, uT, scorch); reeds(scene, uT);
}
function flowers(scene, uT, scorch) {
  const b = builder(), r = rng(9); b.limb(new V(0, -0.1, 0), new V(0.03, 0.5, 0), 0.015, 0.01, lin(0x4d7a2a), 3);
  const g0 = b.done(), pos = [...g0.attributes.position.array], nrm = [...g0.attributes.normal.array], col = [...g0.attributes.color.array], sway = [...g0.attributes.sway.array];
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28, c = [0.03, 0.5, 0], pt = (d, f) => [c[0] + Math.cos(a) * d - Math.sin(a) * f, c[1] + d * 0.3, c[2] + Math.sin(a) * d + Math.cos(a) * f], A = c, B = pt(0.1, 0.06), C = pt(0.19, 0), D = pt(0.1, -0.06); for (const p of [A, B, C, A, C, D]) { pos.push(...p); nrm.push(0, 1, 0); const k = p === A ? 0.55 : 1; col.push(p === A ? 1 : k, p === A ? 0.7 : k, p === A ? 0.1 : k); sway.push(1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
  const N = 2600, im = new THREE.InstancedMesh(g, foliageMaterial(uT), N), m = new THREE.Matrix4(), q = new THREE.Quaternion(), C = new THREE.Color(); let n = 0;
  const pal = [0xf4ede0, 0xe89ab0, 0xf0c04a, 0xb79be0, 0xd9523a];
  for (let i = 0; i < N * 12 && n < N; i++) { const z = 32 - Math.pow(r(), 1.1) * 34, x = (r() - 0.5) * (30 + (34 - z) * 1.6), h = heightAt(x, z); if (h < 0.3 || pathDist(x, z) < 1.6 || padDist(x, z) < 0) continue; const f = noise(x * 0.22 + 20, 0, z * 0.22); if (f < 0.52 || r() < 0.35) continue; const s = (0.42 + r() * 0.4) * (z > 18 ? 0.85 : 1.15); q.setFromAxisAngle(new V(r() - 0.5, 6, r() - 0.5).normalize(), r() * 6.28); m.compose(new V(x, h, z), q, new V(s, s * (0.8 + r() * 0.6), s)); im.setMatrixAt(n, m); im.setColorAt(n, C.setHex(pal[Math.floor(noise(x * 0.12, 7, z * 0.12) * 7 + r() * 1.2) % 5])); n++; }
  im.count = n; im.frustumCulled = false; im.receiveShadow = true; im.layers.set(2); scene.add(im);
}
function reeds(scene, uT) {
  const b = builder(), r = rng(19); for (let i = 0; i < 8; i++) { const x = (r() - 0.5) * 0.7, z = (r() - 0.5) * 0.7, h = 1.2 + r() * 1.1, t = new V(x + (r() - 0.5) * 0.6, h, z + (r() - 0.5) * 0.6); b.limb(new V(x, -0.6, z), t, 0.035, 0.012, lin(0x7d8a42), 3); if (i % 2) b.limb(t.clone().add(new V(0, -0.12, 0)), t.clone().add(new V(0.05, 0.32, 0)), 0.06, 0.02, lin(0xb89a66), 4); }
  const im = new THREE.InstancedMesh(b.done(), foliageMaterial(uT), 520), m = new THREE.Matrix4(); let n = 0;
  for (let i = 0; i < 9000 && n < 520; i++) { const z = 14 - r() * 44, x = (r() - 0.5) * 120, h = heightAt(x, z); if (h > 0.15 || h < -1.25 || noise(x * 0.2, 1, z * 0.2) < 0.45) continue; m.makeRotationY(r() * 6).setPosition(x, Math.max(h, -0.9), z); im.setMatrixAt(n++, m); }
  im.count = n; im.frustumCulled = false; im.layers.set(2); scene.add(im);
  const rocks = new THREE.InstancedMesh(rockGeo(), new THREE.MeshStandardMaterial({ color: 0x8b8375, roughness: 0.95, flatShading: true }), 240), q = new THREE.Quaternion(), C = new THREE.Color(); n = 0;
  for (let i = 0; i < 9000 && n < 240; i++) { const z = 28 - r() * 58, x = (r() - 0.5) * 110, h = heightAt(x, z); const bank = h > -1.3 && h < 0.2; if (!bank && (r() > 0.02 || z > 8)) continue; if (pathDist(x, z) < 2.5 || padDist(x, z) < 0) continue; const s = 0.25 + Math.pow(r(), 3) * 1.3; q.set(r() - 0.5, r(), r() - 0.5, r()).normalize(); m.compose(new V(x, h, z), q, new V(s * 1.3, s * 0.8, s)); rocks.setMatrixAt(n, m); rocks.setColorAt(n++, C.setScalar(0.6 + r() * 0.5)); }
  rocks.count = n; rocks.castShadow = rocks.receiveShadow = true; rocks.frustumCulled = false; rocks.layers.set(2); scene.add(rocks);
}
export function rockGeo() { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.65 + noise(p.getX(i) * 1.6 + 9, p.getY(i) * 1.6, p.getZ(i) * 1.6) * 0.7; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.computeVertexNormals(); return g; }
