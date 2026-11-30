// 画面里的手：骨骼手模型 + 护腕衣袖 + 挥砍拖光。
// 视角是第一人称：你看到自己的手背。左手用镜像的右手模型。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { orbMaterial } from './fx.js';
import { Predictor } from './predict.js';
const V = THREE.Vector3, Q = THREE.Quaternion;
// 手指骨骼：掌骨 + 四个关节，对应 MediaPipe 的起始编号
const FINGERS = [['thumb', 1, ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip']], ...[['index', 5], ['middle', 9], ['ring', 13], ['pinky', 17]].map(([n, i]) => [n + '-finger', i, ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']])];
let proto;
export const loadHand = () => proto ||= new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'hand/model/right.glb').then(g => g.scene);

// 渲染一张张开的手，给识别模型预热用
export async function handSnapshot() {
  const hand = cloneSkinned(await loadHand()), pivot = new THREE.Group(), s = new THREE.Scene(), c = new OffscreenCanvas(480, 360);
  const r = new THREE.WebGLRenderer({ canvas: c, antialias: true }); r.setClearColor(0x8899a5, 1);
  try {
    hand.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshStandardMaterial({ color: 0xd9a484, roughness: 0.7 }); o.frustumCulled = false; } });
    hand.position.sub(new THREE.Box3().setFromObject(hand).getCenter(new V())); pivot.add(hand); pivot.rotation.set(0, -Math.PI / 2, Math.PI, 'ZYX');
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(1, 2, 3); s.add(pivot, sun, new THREE.HemisphereLight(0xffffff, 0x777766, 2));
    const cam = new THREE.PerspectiveCamera(40, 4 / 3, 0.01, 10); cam.position.z = 0.6; r.render(s, cam);
    return c.transferToImageBitmap();
  } finally { r.dispose(); r.forceContextLoss(); }
}

function basis(w, i, m, p) {
  const f = m.clone().sub(w).normalize(), s = i.clone().sub(p); s.addScaledVector(f, -s.dot(f)).normalize();
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, s, f.clone().cross(s)));
}
function skin(ctx, uG, uV) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xb68b76, roughness: 0.56, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff9a6a), envMapIntensity: 0.65, clearcoat: 0.06, clearcoatRoughness: 0.5 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uG, uV, uT: ctx.uT, uTex: { value: ctx.tex } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; varying vec3 vRN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position; vRN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vR, vRN; uniform float uG,uV,uT; uniform sampler2D uTex;
      vec4 tri(vec3 p, vec3 n){ vec3 w=pow(abs(n)+.001,vec3(4.)); w/=w.x+w.y+w.z; return texture2D(uTex,p.zy)*w.x+texture2D(uTex,p.xz)*w.y+texture2D(uTex,p.xy)*w.z; }
      vec3 bumpN(vec3 pos, vec3 n, float h, float face){ vec3 sx=dFdx(pos), sy=dFdy(pos); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1)*face; vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 sn=normalize(vRN); vec4 a=tri(vR*5.,sn), b=tri(vR*22.,sn), c=tri(vR*70.,sn);
        diffuseColor.rgb*=.72+.34*a.r+.22*b.r; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.12,.78,.70),smoothstep(.45,.75,a.g)*.35);
        float tipRed=smoothstep(-.085,-.12,vR.y); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.1,.80,.74),tipRed*.6);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.16,.42,.34),vec3(.34,.18,.50),uV),uG*.35);`)
      .replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, b.r*.009+c.a*.003, faceDirection);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fr=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),2.6);
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(.16,.05,.03)*(.2+fr); // 皮下透光
        float vein=smoothstep(.62,.95,tri(vR*9.+vec3(0.,uT*.05,0.),sn).g);
        totalEmissiveRadiance+=uG*(mix(vec3(.06,.55,.38),vec3(.42,.10,.80),uV)*vein*.8+mix(vec3(.08,.6,.45),vec3(.48,.14,.85),uV)*fr*.8)+vec3(.9,.5,.16)*fr*.05;`);
  };
  return m;
}
function lathe(profile, segs, wave) {
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), segs), p = g.attributes.position;
  g.rotateX(Math.PI / 2); // 轴向 +z
  if (wave) for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x), k = 1 + wave(a, z); p.setXYZ(i, x * k, y * k, z); }
  g.computeVertexNormals(); return g;
}
function sleeveMaterial(ctx, color, rough, metal, pattern) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  if (pattern) m.onBeforeCompile = s => {
    s.uniforms.uTex = { value: ctx.tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; uniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float an=atan(vR.y,vR.x); vec2 u=vec2(an*1.5915,vR.z*62.); float wv=texture2D(uTex,vec2(an*1.1,vR.z*9.)).a; diffuseColor.rgb*=.75+.5*wv;
        ${pattern === 'silk' ? `vec2 q=vec2(u.x*1.2,vR.z*26.); q.x+=mod(floor(q.y),2.)*.5; vec2 f=fract(q)-.5; float r=length(f*vec2(1.,.9)); float mot=smoothstep(.06,.0,abs(r-.32))+smoothstep(.05,.0,abs(r-.16))*.7; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.42,.13),mot*.55); float hem=smoothstep(.066,.064,vR.z); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.46,.12)*(.7+.5*step(.5,fract(u.x*3.))),hem);`
        : `float st=smoothstep(.08,.0,abs(fract(an*1.91+vR.z*40.)-.5))+smoothstep(.08,.0,abs(fract(an*1.91-vR.z*40.)-.5)); diffuseColor.rgb*=1.-.45*min(st,1.);`}`);
  };
  return m;
}

export async function makeHand(ctx, camera, scene) {
  const src = await loadHand(), root = new THREE.Group(), model = cloneSkinned(src), uG = { value: 0 }, uV = { value: 0 };
  root.visible = false; camera.add(root);
  const rig = new THREE.Group(); root.add(rig); rig.add(model);
  const bones = {}, rest = {};
  model.traverse(o => {
    if (o.isSkinnedMesh) { o.material = skin(ctx, uG, uV); o.frustumCulled = false; }
    if (o.isBone) { bones[o.name] = o; rest[o.name] = { p: o.position.clone(), q: o.quaternion.clone() }; }
  });
  const W = rest.wrist.p.clone(), R = n => rest[n].p.clone().sub(W);
  const K = n => R(n + '-finger-phalanx-proximal'), rb = basis(new V(), K('index'), K('middle'), K('pinky')), rbInv = rb.clone().invert();
  const PALM = Object.keys(bones).filter(n => n === 'wrist' || /finger-(metacarpal|phalanx-proximal)$/.test(n) || n === 'thumb-metacarpal');

  // 护腕与衣袖（单位：米，轴向 +z 指向手肘）
  const arm = new THREE.Group(); rig.add(arm);
  const bracer = new THREE.Mesh(lathe([[.0285, -.016], [.0325, -.018], [.0335, -.012], [.0325, -.008], [.0335, .0], [.036, .03], [.039, .062], [.042, .075]], 40, null), sleeveMaterial(ctx, 0x2b1a14, 0.55, 0.05, 'leather'));
  const gold = sleeveMaterial(ctx, 0xc9973a, 0.28, 0.95);
  for (const [z, r, t] of [[-.014, .0338, .0024], [.012, .0358, .0017], [.052, .0398, .0026]]) { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 10, 48), gold); o.position.z = z; arm.add(o); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, o = new THREE.Mesh(new THREE.SphereGeometry(.0026, 10, 8), gold); o.position.set(Math.cos(a) * .0382, Math.sin(a) * .0382, .032); arm.add(o); }
  const gem = new THREE.Mesh(new THREE.SphereGeometry(.0085, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0x1fae86, roughness: 0.12, clearcoat: 1, emissive: 0x0a5a44, emissiveIntensity: 0.6 })); gem.scale.set(1, 1, 0.5); arm.add(gem);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(.0092, .0018, 10, 28), gold); arm.add(bezel);
  const folds = (a, z) => { const k = Math.min(1, Math.max(0, (z - .05) / .1)); return k * (Math.sin(a * 5 + z * 18) * .06 + Math.sin(a * 9 - z * 31) * .05 + Math.sin(z * 62 + a * 2) * .035) ; };
  const sleeve = new THREE.Mesh(lathe([[.043, .062], [.053, .056], [.056, .06], [.054, .07], [.0555, .1], [.058, .15], [.062, .22], [.068, .32], [.074, .5]], 72, folds), sleeveMaterial(ctx, 0x24557d, 0.6, 0.02, 'silk'));
  arm.add(bracer, sleeve);

  const orb = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), orbMaterial()); orb.material.depthTest = false; orb.renderOrder = 21; orb.frustumCulled = false; root.add(orb);
  root.traverse(o => { o.layers.set(2); o.castShadow = o.receiveShadow = false; });

  // 拖光
  const N = 26, tg = new THREE.BufferGeometry(), tp = new Float32Array(N * 6), ta = new Float32Array(N * 4), ti = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; ti.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  tg.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('uv2', new THREE.BufferAttribute(ta, 2).setUsage(THREE.DynamicDrawUsage)); tg.setIndex(ti);
  const trailMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTex: { value: ctx.tex }, uT: ctx.uT, uK: { value: 0 } },
    vertexShader: 'attribute vec2 uv2; varying vec2 vU; void main(){ vU=uv2; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform sampler2D uTex; uniform float uT,uK; varying vec2 vU; void main(){ float age=clamp(vU.x,0.,1.), v=clamp(vU.y,0.,1.); float n=texture2D(uTex,vec2(age*.5-uT*.3,v*.35)).r; float edge=pow(v,5.); float body=pow(v,1.4)*smoothstep(age*.7,age*.7+.5,n+.25); float a=pow(1.-age,1.6); vec3 c=vec3(1.,.93,.72)*edge*1.3+mix(vec3(.95,.5,.12),vec3(.1,.7,.6),1.-v)*body*.55; gl_FragColor=vec4(c*a*uK,1.); }' });
  const trail = new THREE.Mesh(tg, trailMat); trail.frustumCulled = false; trail.renderOrder = 19; trail.layers.set(2); camera.add(trail);
  const hist = [];

  const S = { root, orb, pts: null, seen: -1, charge: 0, violet: 0, lost: false, shown: new THREE.Vector2(), fade: 0 };
  const lm = Array.from({ length: 21 }, () => new V()), tgt = Array.from({ length: 21 }, () => new V());
  const palmQ = new Q(), pred = new Predictor(); let fresh = true, mirrored = false;

  // 收到一次识别结果
  S.pose = (hand, ndc, now) => {
    const gone = now - S.seen > 0.6; if (gone) { fresh = true; }
    const m = hand.side < 0; if (gone || Math.abs(hand.side) > 3) mirrored = m;
    hand.world.forEach((p, i) => tgt[i].set(-p.x * (mirrored ? -1 : 1), -p.y, p.z || 0));
    const c = tgt[0].clone(); tgt.forEach(p => p.sub(c));
    if (gone) pred.reset(); pred.sample(ndc.x, ndc.y, hand.t, now);
    S.seen = now; S.charge = hand.charge; S.violet = hand.violet; S.swing = hand.swing; S.speed = hand.speed;
  };
  S.update = (now, dt, toCam) => {
    const age = now - S.seen, on = age < 0.45 && !(S.lost && age > 0.06); S.fade += ((on ? 1 : 0) - S.fade) * Math.min(1, dt * (on ? 14 : S.lost ? 40 : 9)); root.visible = S.fade > 0.03; trail.visible = false;
    if (!root.visible) { S.charge = S.violet = 0; fresh = true; pred.reset(); hist.length = 0; return; }
    // 位置预测抵消识别延迟；丢帧时沿惯性继续，不会顿住
    const quick = Math.min(1, pred.speed / 1.2), at = pred.step(now, dt); S.shown.set(at.x, at.y);
    const kl = fresh ? 1 : 1 - Math.exp(-dt * (26 + quick * 14)); lm.forEach((p, i) => p.lerp(tgt[i], kl));
    const pb = basis(lm[0], lm[5], lm[9], lm[17]).multiply(rbInv); if (fresh) palmQ.copy(pb); else palmQ.slerp(pb, 1 - Math.exp(-dt * 32)); fresh = false;

    for (const n of PALM) { bones[n].position.copy(R(n)).applyQuaternion(palmQ); bones[n].quaternion.copy(palmQ).multiply(rest[n].q); }
    for (const [name, i, parts] of FINGERS) {
      const thumb = name === 'thumb', q = palmQ.clone(), pos = bones[`${name}-${parts[0]}`].position.clone();
      for (let j = 0; j < 4; j++) {
        const b = `${name}-${parts[j]}`;
        if (j < 3) {
          const d0 = R(`${name}-${parts[j + 1]}`).sub(R(b)), len = d0.length(); d0.normalize();
          const t = lm[i + j + 1].clone().sub(lm[i + j]).normalize().applyQuaternion(q.clone().invert());
          if (thumb) { const ang = d0.angleTo(t), max = j === 0 ? 0.6 : 0.95; if (ang > max) t.copy(d0.clone().lerp(t, max / ang)).normalize(); }
          else {
            // 指节只沿手指弯曲方向转动，掌指关节允许少量张开
            const f = d0, side = new V(0, 0, -1).applyQuaternion(new Q()); side.addScaledVector(f, -side.dot(f)).normalize();
            const up = f.clone().cross(side), x = t.dot(f), y = t.dot(up), z = t.dot(side);
            const curl = Math.max(j === 0 ? -0.25 : -0.08, Math.min(j === 0 ? 1.5 : j === 1 ? 1.85 : 1.35, Math.atan2(-y, x))), spread = j === 0 ? Math.max(-0.28, Math.min(0.28, Math.asin(Math.max(-1, Math.min(1, z))))) : 0;
            t.copy(f).multiplyScalar(Math.cos(curl) * Math.cos(spread)).addScaledVector(up, -Math.sin(curl) * Math.cos(spread)).addScaledVector(side, Math.sin(spread));
          }
          q.multiply(new Q().setFromUnitVectors(d0, t));
          bones[b].position.copy(pos); bones[b].quaternion.copy(q).multiply(rest[b].q);
          pos.add(R(`${name}-${parts[j + 1]}`).sub(R(b)).applyQuaternion(q));
        } else { bones[b].position.copy(pos); bones[b].quaternion.copy(q).multiply(rest[b].q); }
      }
    }
    // 摆放：掌心对准光标
    const Z = 2.5, scale = 5.2 * (0.85 + 0.15 * S.fade), sx = mirrored ? -1 : 1, mid = K('middle').multiplyScalar(0.75).applyQuaternion(palmQ).multiplyScalar(scale); mid.x *= sx;
    rig.scale.set(sx * scale, scale, scale); rig.position.copy(toCam(new THREE.Vector2(Math.max(-.9, Math.min(.9, S.shown.x)), Math.max(-.75, Math.min(.5, S.shown.y))), Z)).sub(mid);
    // 前臂指向画面下方的手肘
    const elbow = new V((rig.position.x * 0.55 + 0.75 * (rig.position.x >= 0 ? 1 : -1)), -2.6, -2.25).sub(rig.position).normalize(); elbow.x *= sx;
    const natural = new V(0, 1, 0).applyQuaternion(palmQ).normalize(); // 手腕自然延伸方向
    const dir = elbow.lerp(natural, 0.35).normalize();
    arm.quaternion.setFromUnitVectors(new V(0, 0, 1), dir); arm.position.copy(dir).multiplyScalar(0.004);
    const dorsal = new V(1, 0, 0).applyQuaternion(palmQ).applyQuaternion(arm.quaternion.clone().invert()).setZ(0).normalize(); gem.position.copy(dorsal).multiplyScalar(.0372).setZ(.022); bezel.position.copy(gem.position);
    gem.quaternion.setFromUnitVectors(new V(0, 0, 1), dorsal); bezel.quaternion.copy(gem.quaternion);
    uV.value += (S.violet - uV.value) * Math.min(1, dt * 10); orb.material.uniforms.uV.value = uV.value;
    uG.value += (S.charge - uG.value) * Math.min(1, dt * 10); gem.material.emissiveIntensity = 0.5 + uG.value * 2.5;

    orb.visible = S.charge > 0.05;
    if (orb.visible) { const c = K('middle').multiplyScalar(0.9).add(new V(-.045, 0, 0)).applyQuaternion(palmQ).multiplyScalar(scale); c.x *= sx; orb.position.copy(rig.position).add(c); orb.scale.setScalar((0.06 + S.charge * 0.11) * (1 + Math.sin(now * 30) * 0.03)); orb.material.uniforms.uT.value = now; }

    // 挥砍拖光：从小指侧掌缘到中指尖
    const toRoot = v => { const p = v.clone().multiplyScalar(scale); p.x *= sx; return p.add(rig.position); };
    const tip = toRoot(bones['middle-finger-tip'].position), base = toRoot(bones['pinky-finger-metacarpal'].position);
    hist.unshift({ tip: tip.clone().addScaledVector(tip.clone().sub(base), 0.12), base, t: now }); while (hist.length > N || (hist.length && now - hist[hist.length - 1].t > 0.24)) hist.pop();
    trailMat.uniforms.uK.value += ((S.swing && on && S.charge < 0.18 ? 1 : 0) - trailMat.uniforms.uK.value) * Math.min(1, dt * (S.swing ? 30 : 7));
    trail.visible = trailMat.uniforms.uK.value > 0.02 && hist.length > 2;
    if (trail.visible) {
      for (let i = 0; i < N; i++) { const h = hist[Math.min(i, hist.length - 1)], a = Math.min(1, (now - h.t) / 0.24); h.base.toArray(tp, i * 6); h.tip.toArray(tp, i * 6 + 3); ta.set([a, 0, a, 1], i * 4); }
      tg.attributes.position.needsUpdate = tg.attributes.uv2.needsUpdate = true;
    }
  };
  return S;
}
