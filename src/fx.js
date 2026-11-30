import * as THREE from 'three';
const V = THREE.Vector3;

class Particles {
  constructor(scene, max, additive, puff) {
    this.max = max; this.i = 0;
    this.p = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.s = new Float32Array(max);
    this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.age = new Float32Array(max).fill(1e9);
    this.size = new Float32Array(max); this.grow = new Float32Array(max); this.g = new Float32Array(max); this.drag = new Float32Array(max); this.a0 = new Float32Array(max);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('acol', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('asize', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('arot', new THREE.BufferAttribute(Float32Array.from({ length: max }, () => Math.random() * 100), 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uH: { value: 800 }, uP: { value: puff } },
      vertexShader: `attribute vec4 acol; attribute float asize, arot; varying vec4 vC; varying float vR; uniform float uH;
        void main(){ vC=acol; vR=arot; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(480.,asize*uH/max(.1,-m.z)); }`,
      fragmentShader: additive
        ? `varying vec4 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-d),2.2); gl_FragColor=vec4(vC.rgb*a*vC.a,1.); }`
        : `varying vec4 vC; varying float vR; uniform sampler2D uP; void main(){ vec2 q=gl_PointCoord-.5; float a=sin(vR)*.5; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q; if(fract(vR*3.1)>.5) q.x=-q.x; vec4 t=texture2D(uP,vec2(q.x+.5,.5-q.y)); vec3 c=vC.rgb*mix(vec3(.42,.46,.54),vec3(1.18,1.06,.9),t.r); gl_FragColor=vec4(c,t.a*vC.a); }`,    });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = additive ? 6 : 4;
    this.obj.layers.set(2); scene.add(this.obj);
  }
  emit(pos, vel, color, size, life, { grow = 0, g = 0, drag = 0, a = 1 } = {}) {
    const i = this.i; this.i = (i + 1) % this.max;
    this.p.set([pos.x, pos.y, pos.z], i * 3); this.v.set([vel.x, vel.y, vel.z], i * 3);
    this.c.set([color[0], color[1], color[2], a], i * 4);
    this.size[i] = size; this.life[i] = life; this.age[i] = 0; this.grow[i] = grow; this.g[i] = g; this.drag[i] = drag; this.a0[i] = a;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.age[i] > this.life[i]) { this.s[i] = 0; continue; }
      const t = (this.age[i] += dt) / this.life[i], j = i * 3, k = Math.exp(-this.drag[i] * dt);
      this.v[j] *= k; this.v[j + 1] = this.v[j + 1] * k - this.g[i] * dt; this.v[j + 2] *= k;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      if (this.p[j + 1] < -0.6) { this.p[j + 1] = -0.6; this.v[j + 1] *= -0.3; }
      this.s[i] = this.size[i] + this.grow[i] * Math.sqrt(t);
      this.c[i * 4 + 3] = this.a0[i] * Math.max(0, 1 - t) * Math.min(1, t * 12 + 0.2);
    }
    for (const n of ['position', 'acol', 'asize']) this.geo.attributes[n].needsUpdate = true;
  }
}

const rnd = (s = 1) => (Math.random() - 0.5) * 2 * s;

export class FX {
  constructor(scene, camera, { puff, rock, heightAt }) {
    this.scene = scene; this.camera = camera; this.heightAt = heightAt;
    this.sparks = new Particles(scene, 3500, true);
    this.dust = new Particles(scene, 1100, false, puff);
    this.items = []; this.shake = 0; this.flash = 0; this.time = 1; this.slow = 0;
    this.light = new THREE.PointLight(0xffc06a, 0, 60, 1.6); scene.add(this.light);
  }
  initShards(rock, N = 700) {
    const im = this.sh = new THREE.InstancedMesh(rock, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), N); im.castShadow = true; im.frustumCulled = false; im.layers.set(2);
    this.shards = Array.from({ length: N }, () => ({ on: false, p: new V(), v: new V(), q: new THREE.Quaternion(), ax: new V(0, 1, 0), w: 0, s: 0, life: 0 })); this.si = 0; this.scene.add(im);
    const m = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(0x8d7a66); for (let i = 0; i < N; i++) { im.setMatrixAt(i, m); im.setColorAt(i, c); } this.sm = m;
  }
  shard(p, v, s, color) { const i = this.si; this.si = (i + 1) % this.shards.length; const e = this.shards[i]; e.on = true; e.p.copy(p); e.v.copy(v); e.s = s; e.w = 4 + Math.random() * 10; e.ax.set(rnd(), rnd(), rnd()).normalize(); e.life = 5 + Math.random() * 3; this.sh.setColorAt(i, color); this.sh.instanceColor.needsUpdate = true; }
  stepShards(dt) {
    const q = new THREE.Quaternion(), sc = new V(); let any = false;
    this.shards.forEach((e, i) => {
      if (!e.on) return; any = true; e.life -= dt; e.v.y -= 15 * dt; e.p.addScaledVector(e.v, dt); e.q.premultiply(q.setFromAxisAngle(e.ax, e.w * dt));
      const g = this.heightAt(e.p.x, e.p.z); if (e.p.y < g && g > -0.7) { e.p.y = g; e.v.y = Math.abs(e.v.y) * 0.32; e.v.x *= 0.65; e.v.z *= 0.65; e.w *= 0.55; } else if (e.p.y < -0.7 && g <= -0.7) { if (e.s > 0.3) this.splash(e.p, 0.12); e.life = 0; }
      if (e.life <= 0) e.on = false; const k = e.on ? e.s * Math.min(1, e.life) : 0; this.sh.setMatrixAt(i, this.sm.compose(e.p, e.q, sc.set(k, k * 0.75, k * 0.9)));
    });
    if (any) this.sh.instanceMatrix.needsUpdate = true;
  }
  splash(p, k) {
    const c = new V(p.x, -0.6, p.z);
    for (let i = 0; i < 8 + k * 60; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 3 * (0.4 + k * 2); this.dust.emit(c, new V(Math.cos(a) * s, 4 + Math.random() * 10 * (0.3 + k), Math.sin(a) * s), [0.9, 0.97, 1], 0.25 + k * 0.8, 0.9 + Math.random() * 0.7, { grow: 0.8 + k * 3, g: 11, drag: 0.4, a: 0.75 }); }
  }
  resize(h) { for (const p of [this.sparks, this.dust]) p.mat.uniforms.uH.value = h; }
  hit(shake, flash, slow) { this.shake = Math.max(this.shake, shake); this.flash = Math.max(this.flash, flash); this.slow = Math.max(this.slow, slow); }

  // 沿视线飞出的月牙刀气
  slashWave(eye, a, b, range, done) {
    const N = 48, pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, dir = a.clone().lerp(b, t).normalize();
      const bow = 1 - 0.16 * Math.pow(t * 2 - 1, 2);
      for (const k of [0, 1]) { pos.push(dir.x * bow, dir.y * bow, dir.z * bow); uv.push(t, k); }
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const n = a.clone().cross(b).normalize();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uN: { value: n }, uD: { value: 4 }, uT: { value: 0 }, uW: { value: 0.03 } },
      vertexShader: `uniform vec3 uN; uniform float uD,uW; varying vec2 vUv; void main(){ vUv=uv; float taper=pow(max(0.,sin(uv.x*3.14159)),.8); vec3 p=position*uD+uN*(uv.y-.5)*uD*uW*taper*2.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform float uT; varying vec2 vUv; void main(){ float c=clamp(1.-abs(vUv.y-.5)*2.,0.,1.); float core=pow(c,9.); float glow=pow(c,2.2); float e=smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x); float sw=smoothstep(uT*7.,uT*7.-.25,vUv.x); vec3 k=vec3(1.,.96,.82)*core*2.4+vec3(.95,.55,.15)*glow*.55+vec3(.15,.65,.6)*pow(c,1.2)*.22; gl_FragColor=vec4(k*e*sw*(1.-smoothstep(.75,1.,uT)),1.); }`,
    });
    const o = new THREE.Mesh(g, m); o.position.copy(eye); o.frustumCulled = false; o.renderOrder = 8;
    this.scene.add(o);
    let t = 0, fired = false;
    this.items.push({ real: true, step: dt => {
      t += dt / 0.3; m.uniforms.uT.value = Math.min(1, t); m.uniforms.uD.value = 5 + (range - 5) * Math.pow(Math.min(1, t / 0.6), 2);
      if (!fired && t > 0.36) { fired = true; done(); }
      if (t < 0.6) for (let k = 0; k < 8; k++) {
        const s = Math.random(), p = a.clone().lerp(b, s).normalize().multiplyScalar(m.uniforms.uD.value * 0.9).add(eye);
        this.sparks.emit(p, new V(rnd(5), rnd(5), rnd(5)), [1, 0.75, 0.3], 0.5, 0.4 + Math.random() * 0.4);
      }
      if (t >= 1) { this.scene.remove(o); g.dispose(); m.dispose(); return true; }
    } });
  }
  seam(points, n) {
    for (const c of points.slice(0, 8)) for (let k = 0; k < 60; k++) {
      const u = new V(rnd(), rnd(), rnd()); u.addScaledVector(n, -u.dot(n)); u.normalize();
      const p = c.clone().addScaledVector(u, Math.random() * 12);
      if (p.y < 0.2) p.y = 0.2;
      this.sparks.emit(p, u.multiplyScalar(4 + Math.random() * 10).addScaledVector(n, rnd(6)), [1, 0.62, 0.2], 0.6 + Math.random() * 0.8, 0.6 + Math.random(), { g: 6, drag: 1 });
      if (k < 14) { const g = 0.45 + Math.random() * 0.3; this.shard(p, u.clone().multiplyScalar(0.4).addScaledVector(n, rnd(9)).add(new V(0, 3 + Math.random() * 6, 0)), 0.12 + Math.random() * Math.random() * 0.9, new THREE.Color(g, g * 0.86, g * 0.7)); }
      if (k < 26) this.smoke(p, 4, 6 + Math.random() * 5, 2.6, [0.74, 0.6, 0.42], 0.5);
    }
  }
  smoke(p, spread, size, life, color, a = 0.5) {
    this.dust.emit(p, new V(rnd(spread), Math.random() * spread * 0.8, rnd(spread)), color.map(v => v * (0.85 + Math.random() * 0.25)), size * 0.4, life * (0.7 + Math.random() * 0.6), { grow: size, drag: 1.1, a });
  }
  orb(getFrom, to, power, onHit, violet = 0) {
    const mat = orbMaterial(violet), main = mixRgb([0.25, 0.9, 0.72], [0.62, 0.22, 1], violet), spark = mixRgb([1, 0.8, 0.35], [1, 0.5, 0.95], violet), glow = new THREE.Color(0x8fffe0).lerp(new THREE.Color(0xb478ff), violet), o = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
    o.renderOrder = 7; this.scene.add(o);
    const from = getFrom.clone(), dist = from.distanceTo(to), dur = Math.max(0.28, dist / 85); let t = 0;
    const side = new V(rnd(2), 2 + Math.random() * 2, 0), prev = from.clone();
    this.items.push({ step: (dt, time) => {
      t += dt / dur; const k = Math.min(1, t * t * 0.5 + t * 0.5);
      o.position.lerpVectors(from, to, k).addScaledVector(side, Math.sin(k * Math.PI) * 0.8);
      o.scale.setScalar((0.25 + power * 0.35) + k * (0.6 + power * 1.1)); mat.uniforms.uT.value = time;
      this.light.position.copy(o.position); this.light.intensity = 40 + power * 80; this.light.color.copy(glow);
      for (let i = 0; i < 14; i++) {
        const q = prev.clone().lerp(o.position, Math.random()), a = t * 26 + i * 0.45, r = o.scale.x * 1.2;
        q.x += Math.cos(a) * r * Math.random(); q.y += Math.sin(a) * r * Math.random();
        this.sparks.emit(q, new V(rnd(2), rnd(2), rnd(2)), i % 3 ? main : spark, 0.5 + power * 0.7, 0.35 + Math.random() * 0.5);
      }
      prev.copy(o.position);
      if (t >= 1) { this.scene.remove(o); o.geometry.dispose(); mat.dispose(); onHit(to); return true; }
    } });
  }
  explode(c, power, R, violet = 0) {
    const fire = new THREE.Color(0xff9a3c).lerp(new THREE.Color(0xa050ff), violet);
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), burstMaterial(violet)); ball.position.copy(c); ball.renderOrder = 7;
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMaterial(violet)); ring.position.copy(c); ring.renderOrder = 7;
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMaterial(violet)); flat.position.set(c.x, 0.4, c.z); flat.rotation.x = -Math.PI / 2; flat.renderOrder = 5;
    this.scene.add(ball, ring, flat);
    this.light.position.copy(c).add(new V(0, 5, 9)); this.light.color.copy(fire); this.light.intensity = 150 * (1 + violet * 0.5) * (0.5 + power);
    for (let i = 0; i < 180 + power * 180; i++) {
      const d = new V(rnd(), rnd() * 0.8 + 0.25, rnd()).normalize(), s = (8 + Math.random() * 30) * (0.6 + power * 0.7);
      this.sparks.emit(c.clone().addScaledVector(d, 1 + Math.random() * R * 0.35), d.multiplyScalar(s), Math.random() < 0.2 ? mixRgb([0.15, 0.6, 0.5], [0.95, 0.5, 0.95], violet) : mixRgb([0.8, 0.34 + Math.random() * 0.2, 0.06], [0.45 + Math.random() * 0.2, 0.14, 0.95], violet), 0.16 + Math.random() * 0.5, 0.5 + Math.random() * 1.3, { g: 10, drag: 1.6 });
    }
    for (let i = 0; i < 70 + power * 50; i++) this.smoke(c.clone().add(new V(rnd(3), rnd(2), rnd(3))), 10 + power * 9, 5 + power * 5, 3.2, i % 3 ? mixRgb([0.62, 0.5, 0.36], [0.46, 0.34, 0.58], violet) : mixRgb([0.25, 0.2, 0.17], [0.2, 0.13, 0.28], violet), 0.5);
    for (let i = 0; i < 90 + power * 90; i++) { const d = new V(rnd(), Math.random() * 1.1 + 0.15, rnd()).normalize(), g = 0.3 + Math.random() * 0.4; this.shard(c.clone().addScaledVector(d, 1 + Math.random() * 2), d.multiplyScalar((6 + Math.random() * 22) * (0.5 + power * 0.6)), 0.08 + Math.random() * Math.random() * 0.5, new THREE.Color(g, g * 0.85, g * 0.68)); }
    const gy = this.heightAt(c.x, c.z); flat.position.y = Math.max(gy, -0.7) + 0.6;
    if (gy < -0.7 && c.y < 6) this.splash(c, 1);
    // 贴地尘浪
    for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, s = 14 + power * 14; this.dust.emit(new V(c.x + Math.cos(a) * 2, Math.max(gy, -0.6) + 0.8, c.z + Math.sin(a) * 2), new V(Math.cos(a) * s, 0.8 + Math.random() * 2, Math.sin(a) * s), [0.6, 0.5, 0.37], 1.5, 2.2 + Math.random(), { grow: 6 + power * 4, drag: 2.1, a: 0.55 }); }
    let t = 0;
    this.items.push({ step: (dt, _t, raw) => {
      t += Math.max(dt, raw * 0.4) / 0.95; const e = 1 - Math.pow(1 - Math.min(1, t), 4);
      ball.scale.setScalar(R * 0.2 + R * 0.5 * e); ball.material.uniforms.uT.value = t;
      ring.scale.setScalar(R * 2 * e + 0.1); ring.quaternion.copy(this.camera.quaternion); ring.material.uniforms.uT.value = t;
      flat.scale.setScalar(R * 2.6 * e + 0.1); flat.material.uniforms.uT.value = t;
      if (t >= 1) { for (const o of [ball, ring, flat]) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); } return true; }
    } });
  }
  restoreGlow(c) { for (let i = 0; i < 5; i++) this.sparks.emit(c.clone().add(new V(rnd(1), rnd(1), rnd(1))), new V(rnd(1), 1 + Math.random() * 2, rnd(1)), [0.3, 0.85, 0.65], 0.5, 0.8); }
  update(dt, rawDt, time) {
    this.slow = Math.max(0, this.slow - rawDt);
    const target = this.slow > 0 ? 0.3 : 1; this.time += (target - this.time) * Math.min(1, rawDt * (this.slow > 0 ? 18 : 9));
    this.shake *= Math.exp(-rawDt * 3.4); this.flash *= Math.exp(-rawDt * 5);
    this.light.intensity *= Math.exp(-dt * 5);
    const run = this.items; this.items = []; // 光波命中时会新增爆炸，不能边遍历边覆盖
    const keep = run.filter(i => !i.step(i.real ? rawDt : dt, time, rawDt)); this.items = keep.concat(this.items);
    this.sparks.update(dt); this.dust.update(dt); this.stepShards(dt);
  }
}
const NOISE = `float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);} float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
export const mixRgb = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export function orbMaterial(violet = 0) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uV: { value: violet } },
    vertexShader: `varying vec3 vN,vP,vO; void main(){ vO=position; vec4 m=modelViewMatrix*vec4(position,1.); vP=m.xyz; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*m; }`,
    fragmentShader: `${NOISE} uniform float uT,uV; varying vec3 vN,vP,vO; void main(){ float f=max(0.,dot(normalize(vN),normalize(-vP))); float s=n(vO*3.+vec3(0,uT*3.,uT)); float arc=pow(clamp(1.-abs(s*2.-1.),0.,1.),6.); vec3 c=mix(vec3(.6,1.,.85),vec3(.85,.65,1.),uV)*pow(f,9.)*.7+mix(vec3(.03,.36,.28),vec3(.30,.05,.62),uV)*pow(f,1.6)*mix(.6,.8,uV)+mix(vec3(.9,.6,.2),vec3(1.,.35,.85),uV)*arc*f*.7; gl_FragColor=vec4(c,1.); }` });
}
function burstMaterial(violet = 0) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uV: { value: violet } },
    vertexShader: `${NOISE} uniform float uT; varying float vK; varying vec3 vN,vP; void main(){ float k=n(position*3.+uT*2.); vK=k; vec3 p=position*(.75+k*.5); vec4 m=modelViewMatrix*vec4(p,1.); vP=m.xyz; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform float uT,uV; varying float vK; varying vec3 vN,vP; void main(){ float f=abs(dot(normalize(vN),normalize(-vP))); float a=smoothstep(uT*1.25-.15,uT*1.25+.2,vK)*pow(1.-min(1.,uT),1.5); vec3 c=mix(mix(vec3(.9,.16,.03),vec3(.38,.05,.85),uV),mix(vec3(1.,.62,.22),vec3(.85,.5,1.),uV),f*f*(1.-uT)); gl_FragColor=vec4(c*(.5+.9*f*(1.-uT*.6)),a*smoothstep(0.,.35,f)*.92); }` });
}
function ringMaterial(violet = 0) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uV: { value: violet } },
    vertexShader: `varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uT,uV; varying vec2 vU; void main(){ float d=length(vU); float w=.05+.12*uT; float a=smoothstep(w,0.,abs(d-.86))*pow(1.-min(1.,uT),1.6); gl_FragColor=vec4(mix(vec3(1.,.8,.45),vec3(.72,.4,1.),uV)*a*.9,1.); }` });
}
