import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { SUN, SKY } from './atmos.js';
import { mountain, island, house, pagoda, gate, hall, pavilion, bridge, tower, stall, stoneLantern, boat, rng, noise } from './shapes.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixf = (a, b, t) => a + (b - a) * t;
export const WATER = -0.7;
export const riverX = z => 6 + Math.sin(z * 0.07 + 0.4) * 4 + Math.pow(Math.max(0, z + 5), 1.25) * 0.4;
const shore = x => -25 + Math.sin(x * 0.09) * 3 + noise(x * 0.12, 0, 4) * 5 - smooth(50, 100, Math.abs(x)) * 20;
// [x, z, 半径, 平整后高度]
const PADS = [[-13, -15, 12, 1.4], [-31, -16, 8, 1.8], [-3, 5, 6, 0.6], [-17, 0, 6.5, 0.8], [-27, -3, 6.5, 1.4], [-38, 6, 6.5, 2.4], [-24, 11, 6.5, 1.5], [18, -9, 6, 0.8], [27, -4, 6, 1.0], [35, -11, 6, 1.5], [25, -17, 6, 0.9], [44, -3, 6.5, 2.2], [13.5, -23, 4, 0.3], [40, -21, 4.5, 1.6], [-43, -8, 5, 3], [-7, -2, 5, 0.6], [4, 5, 4, 0.5]];
export function heightAt(x, z) {
  const hills = smooth(30, 80, Math.abs(x + 4)) * (2 + noise(x * 0.05, 1, z * 0.05) * 9);
  let h = 0.5 + noise(x * 0.06, 0, z * 0.06) * 1.6 + hills;
  h += smooth(9, 27, z + noise(x * 0.1, 8, z * 0.1) * 5) * (4.8 + noise(x * 0.07, 2, z * 0.07) * 2.4);
  for (const [px, pz, r, y] of PADS) { const d = Math.hypot(x - px, z - pz); h = mixf(y, h, smooth(r * 0.75, r * 1.5, d)); }
  const w = 4.3 + Math.sin(z * 0.16) * 0.8, rd = Math.abs(x - riverX(z)) - w + noise(x * 0.4, 3, z * 0.4) * 0.8;
  h = mixf(-2.6, h, smooth(-2.2, 3.2, rd));
  const ld = z - shore(x); h = mixf(-4.2, h, smooth(-6, 4, ld));
  return h;
}
const PATHS = [[-4, 30, -3, 5], [-3, 5, -10, -6], [-10, -6, -13, -10], [-3, 4, 10, 0.5], [10, 0.5, 20, -4], [20, -4, 36, -6], [-10, -6, -28, -8], [-10, 4, -24, 5], [20, -4, 24, -14]];
export function pathDist(x, z) { let d = 99; for (const [a, b, c, e] of PATHS) { const ux = c - a, uz = e - b, t = Math.max(0, Math.min(1, ((x - a) * ux + (z - b) * uz) / (ux * ux + uz * uz))); d = Math.min(d, Math.hypot(x - a - ux * t, z - b - uz * t)); } return d + (noise(x * 0.5, 5, z * 0.5) - 0.5) * 1.2; }
export const padDist = (x, z) => Math.min(...PADS.map(([a, b, r]) => Math.hypot(x - a, z - b) - r));

// 焦痕图：爆炸处的草和地面会烧黑
const SC = { x: -70, z: -50, w: 140, d: 100, N: 256 };
export class Scorch {
  constructor() { this.data = new Uint8Array(SC.N * SC.N); this.tex = new THREE.DataTexture(this.data, SC.N, SC.N, THREE.RedFormat); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true; }
  burn(x, z, r) { for (let j = 0; j < SC.N; j++) for (let i = 0; i < SC.N; i++) { const d = Math.hypot(SC.x + SC.w * i / SC.N - x, SC.z + SC.d * j / SC.N - z) / r; if (d < 1.2) { const k = j * SC.N + i; this.data[k] = Math.max(this.data[k], Math.min(255, 300 * (1 - d) + noise(i * 0.4, 0, j * 0.4) * 120 * (1.2 - d))); } } this.tex.needsUpdate = true; }
  clear() { this.data.fill(0); this.tex.needsUpdate = true; }
}
export const SCORCH_UV = `vec2 scUv(vec2 p){ return (p-vec2(${SC.x}.,${SC.z}.))/vec2(${SC.w}.,${SC.d}.); }`;

export function buildWorld(scene, dst, ctx) {
  scene.fog = new THREE.FogExp2(0xbfc8c0, 0.0056);
  const sun = new THREE.DirectionalLight(0xffdfb0, 4.4); sun.position.copy(SUN).multiplyScalar(120).add(new THREE.Vector3(0, 0, -28)); sun.target.position.set(0, 0, -28);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -82, right: 82, top: 70, bottom: -62, near: 1, far: 260 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.12; sun.shadow.radius = 2.5;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xbfdcf0, 0x6a6a3c, 0.6));
  const dome = skyDome(ctx.tex); scene.add(dome);

  const ground = terrain(ctx); scene.add(ground);
  const water = lake(ctx); scene.add(water);
  scene.add(...farRanges());
  const clouds = cloudSea(ctx.puff); scene.add(clouds);

  const main = dst.addMountain(mountain({ H: 50, R: 15, seed: 11, trees: 260 }), -12, -62, 0.5);
  const m2 = dst.addMountain(mountain({ H: 27, R: 9, seed: 23, trees: 150 }), 18, -54, 1.4);
  dst.addMountain(mountain({ H: 41, R: 13, seed: 37, trees: 200 }), 41, -70, 2.2);
  dst.addMountain(mountain({ H: 43, R: 14, seed: 43, trees: 220 }), -50, -64, 0.2);
  dst.addMountain(mountain({ H: 60, R: 18, seed: 59, trees: 160, rows: 60, segs: 80 }), 82, -104, 0.9);
  dst.addMountain(mountain({ H: 58, R: 18, seed: 71, trees: 160, rows: 60, segs: 80 }), -92, -104, 0.9);
  dst.addMountain(mountain({ H: 54, R: 15, seed: 83, trees: 130, rows: 60, segs: 80 }), 12, -108, 0.1);
  const isl = [[28, 33, -44, { R: 8.5, depth: 15, top: 2.6, seed: 5 }], [-34, 35, -42, { R: 7, depth: 10, top: 2.2, seed: 9, trees: 46 }], [6, 41, -60, { R: 5, depth: 8, top: 1.8, seed: 27, trees: 26 }]].map(([x, y, z, o], i) => {
    const t = dst.addMountain(island(o), x, z, i, { y, floating: true });
    if (i < 2) t.children.push(dst.addStructure(pavilion({ w: 2.6, seed: 30 + i }), x, z, i + 0.3, 0.9, y + o.top * 0.78));
    return t;
  });

  const S = (b, x, z, r, s, y) => dst.addStructure(b, x, z, r, s, y);
  S(hall({}), -13, -15, 0.14);
  S(pagoda({ levels: 6, w: 5.4, seed: 4 }), -31, -16, 0.35, 1.08);
  S(gate({ w: 9, seed: 6 }), -3, 5, 0.1);
  [[-17, 0, 0.5, 7, 5, 1], [-27, -3, 0.65, 7, 5, 2], [-38, 6, 0.9, 7.6, 5.4, 3], [-24, 11, 0.75, 6.6, 4.8, 5], [18, -9, -0.4, 6.6, 4.8, 7], [27, -4, -0.7, 7.4, 5.2, 8], [35, -11, -0.8, 6.6, 5, 9], [25, -17, -0.3, 6.4, 4.8, 11], [44, -3, -1, 7.4, 5.2, 12]].forEach(([x, z, r, w, d, seed]) => S(house({ w, d, h: 3.3 + (seed % 3) * 0.3, seed }), x, z, r));
  const bx = riverX(0.3); S(bridge({ len: 15.5 }), bx, 0.3, 0, 1, 0.55);
  S(pavilion({ w: 4.2, seed: 12 }), 13.5, -23, 0.3); S(tower({ seed: 18 }), 40, -21, -0.5); S(tower({ seed: 19 }), -43, -8, 0.6);
  [[-8, -3, 0.5, 20], [-5.5, -5, 0.3, 21], [-1, -1.5, -0.2, 22], [20, -2, -0.6, 23], [-12, 5.5, 0.8, 25]].forEach(([x, z, r, seed]) => S(stall({ seed }), x, z, r));
  [[-8.5, 4], [2, 4.6], [-6, -8], [-10, -5], [-18.4, -7], [6, 2.6], [15, 2], [-7.4, 9], [0.4, 10]].forEach(([x, z], i) => S(stoneLantern({ seed: i }), x, z, i));
  [[riverX(-13) + 0.4, -13, 1.2], [2, -31, 0.4], [22, -33, -0.3], [-24, -32, 0.1], [riverX(7) - 0.5, 7, 2.1]].forEach(([x, z, r], i) => S(boat({ seed: i }), x, z, r, 1, WATER + 0.05));

  const falls = [waterfall(main, new THREE.Vector3(-8, 27, -48.2), 27, 3.4), waterfall(m2, new THREE.Vector3(16.4, 14, -46.4), 14.5, 1.6), waterfall(isl[0], new THREE.Vector3(24.5, 31.8, -37.6), 24, 1.5), waterfall(isl[1], new THREE.Vector3(-31, 34, -36.6), 22, 1.1)];
  scene.add(...falls.map(f => f.mesh));
  const birds = flock(); scene.add(birds);

  // 环境光照取自天空
  const pm = new THREE.PMREMGenerator(ctx.renderer), es = new THREE.Scene(); const d2 = dome.clone(); d2.material = dome.material; es.add(d2);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(300, 32).rotateX(-Math.PI / 2).translate(0, -8, 0), new THREE.MeshBasicMaterial({ color: 0x4a5236 })); es.add(floor);
  scene.environment = pm.fromScene(es, 0.02).texture; scene.environmentIntensity = 0.75;

  return {
    water, sun,
    update(t, dt, fx) {
      ctx.uT.value = t;
      for (const f of falls) { f.vis += ((f.on ? 1 : 0) - f.vis) * Math.min(1, dt * 3); f.mesh.visible = f.vis > 0.01; f.mesh.material.uniforms.uA.value = f.vis; if (f.on && Math.random() < dt * 9) fx.smoke(f.foot, 1.2, 3 + f.w, 2.4, [0.9, 0.95, 1], 0.28); }
      clouds.rotation.y = Math.sin(t * 0.01) * 0.03;
    },
  };

  function waterfall(target, top, len, w) {
    const g = new THREE.PlaneGeometry(1, 1, 6, 30), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = 0.5 - p.getY(i), u = p.getX(i); p.setXYZ(i, u * w * (0.7 + v * 0.7), -v * len, Math.sin(Math.min(1, v * 5) * 1.57) * 1.5 + v * 0.8 + Math.cos(u * 3) * 0.4); }
    g.computeVertexNormals();
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: ctx.uT, uTex: { value: ctx.tex }, uA: { value: 1 }, uL: { value: len } },
      vertexShader: `varying vec2 vU; varying float vD; void main(){ vU=uv; vec4 m=modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform sampler2D uTex; uniform float uT,uA,uL; varying vec2 vU; varying float vD; void main(){ float y=(1.-vU.y)*uL; float a=texture2D(uTex,vec2(vU.x*.55,y*.012-uT*.22)).r; float b=texture2D(uTex,vec2(vU.x*1.5+.3,y*.03-uT*.42)).r; float k=smoothstep(.3,.75,a*.6+b*.55); float e=smoothstep(0.,.22,vU.x+b*.1-.05)*smoothstep(1.,.78,vU.x-b*.1+.05); vec3 c=mix(vec3(.5,.68,.74),vec3(1.1,1.12,1.1),k); c=mix(c,vec3(.75,.8,.8),1.-exp(-vD*.005)); gl_FragColor=vec4(c,e*(.45+.5*k)*smoothstep(0.,.03,1.-vU.y)*uA); }` });
    const mesh = new THREE.Mesh(g, m); mesh.position.copy(top); mesh.renderOrder = 3; mesh.layers.set(0);
    const f = { mesh, on: true, vis: 1, w, foot: new THREE.Vector3(top.x, Math.max(0, top.y - len), top.z + 2.5) };
    const oh = target.onHurt, or = target.onRestore; target.onHurt = () => { oh?.(); f.on = false; }; target.onRestore = () => { or?.(); f.on = true; };
    return f;
  }
}

function skyDome(tex) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uTex: { value: tex } },
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vD; uniform sampler2D uTex; ${SKY}
      float cl(vec2 p){ return texture2D(uTex,p).r*.6+texture2D(uTex,p*2.7+.2).r*.28+texture2D(uTex,p*7.1).a*.12; }
      void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d);
        float y=d.y+.06; vec2 p=d.xz/max(y,.02)*.032+vec2(.12,.31); float a=cl(p); float b=cl(p+vec2(-.018,.006));
        float cov=smoothstep(.50,.64,a)*smoothstep(.02,.14,d.y); float lit=clamp((a-b)*5.+.62,0.,1.);
        vec3 cc=mix(vec3(.40,.47,.58),vec3(1.3,1.12,.92),lit); cc=mix(cc,vec3(1.05,.82,.6),smoothstep(.3,.05,d.y)*.5); c=mix(c,cc,cov*.92);
        float w=texture2D(uTex,vec2(atan(d.x,-d.z)*.5,d.y*2.2)).g; c=mix(c,vec3(1.05,.92,.78),smoothstep(.35,.7,w)*smoothstep(.0,.06,d.y)*smoothstep(.3,.1,d.y)*.28);
        gl_FragColor=vec4(c,1.); }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 32), m); o.renderOrder = -10; return o;
}

function farRanges() {
  return [[-330, 120, 1300, 5, 0.9], [-250, 86, 1000, 17, 0.75], [-185, 52, 800, 31, 0.55]].map(([z, H, W, seed, haze]) => {
    const N = 420, R = 26, pos = [], idx = [];
    for (let j = 0; j <= R; j++) for (let i = 0; i <= N; i++) {
      const x = -W / 2 + W * i / N, k = j / R;
      const ridge = (f, s) => Math.pow(1 - Math.abs(noise(x * f + s, 0, seed) * 2 - 1), 2);
      const h = H * (0.15 + ridge(0.013, seed) * 0.6 + ridge(0.037, seed * 3) * 0.28 + noise(x * 0.1, 4, seed) * 0.08);
      const spur = noise(x * 0.06, k * 3, seed) * 40 * k + noise(x * 0.2, k * 9, seed) * 10 * k;
      pos.push(x, h * (1 - Math.pow(k, 0.8)) - 4, z + spur + k * 26); if (i < N && j < R) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uH: { value: haze }, uS: { value: SUN }, uM: { value: H } },
      vertexShader: `varying vec3 vN,vP; void main(){ vN=normal; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vN,vP; uniform float uH,uM; uniform vec3 uS; void main(){ float l=max(dot(normalize(vN)*(vN.y<0.?-1.:1.),uS),0.); vec3 c=mix(vec3(.10,.20,.20),vec3(.42,.50,.42),l); float t=vP.y/uM; vec3 hz=mix(vec3(.95,.80,.62),vec3(.34,.52,.66),smoothstep(.0,.55,t)); c=mix(c,hz,clamp(uH+(1.-smoothstep(0.,.4,t))*.5,0.,.97)); gl_FragColor=vec4(c,1.); }` });
    const o = new THREE.Mesh(g, m); o.renderOrder = -8; return o;
  });
}

function terrain({ tex, scorch }) {
  const g = new THREE.PlaneGeometry(240, 190, 220, 180); g.rotateX(-Math.PI / 2); g.translate(0, 0, -45);
  const p = g.attributes.position, mask = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(x, z)); mask[i * 2] = smooth(1.9, 0.8, pathDist(x, z)); mask[i * 2 + 1] = smooth(1.5, -2.5, padDist(x, z)); }
  g.setAttribute('mask', new THREE.BufferAttribute(mask, 2)); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.96 });
  m.onBeforeCompile = s => {
    s.uniforms.uTex = { value: tex }; s.uniforms.uSc = { value: scorch.tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mask; varying vec2 vM; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=mask; vW=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vM; varying vec3 vW; uniform sampler2D uTex,uSc; float gH; ${SCORCH_UV}
      vec3 bumpN(vec3 pos, vec3 n, float h, float face){ vec3 sx=dFdx(pos), sy=dFdy(pos); vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1)*face; vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec4 a=texture2D(uTex,vW.xz*.018), b=texture2D(uTex,vW.xz*.11), c=texture2D(uTex,vW.xz*.55);
      vec3 gr=mix(vec3(.055,.11,.022),vec3(.19,.22,.045),a.r*.9+b.r*.5-.25); gr*=.65+.6*c.r; gr=mix(gr,vec3(.22,.17,.06),smoothstep(.55,.75,a.g)*.35);
      vec3 dirt=mix(vec3(.16,.11,.065),vec3(.34,.26,.17),b.r); dirt*=.75+.4*c.a; float cob=smoothstep(.03,.16,c.b); vec3 stone=mix(vec3(.10,.085,.065),vec3(.36,.33,.28)*(.7+.5*b.r),cob);
      float pk=smoothstep(.35,.65,vM.x+(b.r-.5)*.5); vec3 col=mix(gr,dirt,smoothstep(.3,.8,vM.y*.75+(a.g-.4)*.5)); col=mix(col,stone,pk);
      float sand=smoothstep(.55,-.2,vW.y+(b.r-.5)*.8); col=mix(col,mix(vec3(.24,.19,.12),vec3(.5,.42,.29),b.r)*(.8+.3*c.a),sand); col*=mix(1.,.45,smoothstep(-.45,-.9,vW.y));
      float sc=texture2D(uSc,scUv(vW.xz)).r; col=mix(col,vec3(.025,.02,.017)*(1.+b.r),sc*.92);
      gH=b.r*.3+c.r*.12+pk*cob*.14; diffuseColor.rgb=col;`)
      .replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, gH*exp(-length(vViewPosition)*.015), faceDirection);');
  };
  const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.layers.set(2); return o;
}

function lake({ tex, uT }) {
  const r = new Reflector(new THREE.PlaneGeometry(900, 420), { textureWidth: 800, textureHeight: 450, clipBias: 0.01, multisample: 0,
    shader: { name: 'Lake', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uT, uTex: { value: tex } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D tDiffuse,uTex; uniform float uT; varying vec4 vUv; varying vec3 vW; ${SKY}
        vec2 slope(vec2 p){ float e=.004; float a=texture2D(uTex,p).r; return vec2(texture2D(uTex,p+vec2(e,0.)).r-a,texture2D(uTex,p+vec2(0.,e)).r-a)/e; }
        void main(){ vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
          vec2 s=slope(vW.xz*vec2(.035,.06)+vec2(uT*.006,uT*.012))*.030+slope(vW.xz*vec2(.13,.2)-vec2(uT*.02,uT*.013))*.012; float calm=.35+.65*smoothstep(.35,.62,texture2D(uTex,vW.xz*.006+uT*.001).r); s*=calm;
          vec3 n=normalize(vec3(-s.x,1.,-s.y)); vec4 q=vUv; q.xy+=s*q.w*vec2(.18,.32);
          vec3 refl=texture2DProj(tDiffuse,q).rgb; float f=.04+.96*pow(1.-max(dot(n,V),0.),4.2); f=clamp(f*1.25+.12,0.,.95);
          vec3 deep=mix(vec3(.02,.10,.105),vec3(.05,.20,.18),max(dot(n,V),0.)); vec3 c=mix(deep,refl*vec3(.92,.97,1.),f);
          vec3 h=normalize(V+SUN_D); c+=vec3(1.,.8,.5)*pow(max(dot(n,h),0.),260.)*2.2;
          float foam=smoothstep(.62,.72,texture2D(uTex,vW.xz*.05+vec2(0.,uT*.02)).g)*.06; c+=foam;
          float fl=1.-exp(-pow(dist*.0062,1.5)); c=mix(c,vec3(.88,.80,.68),fl*.75); gl_FragColor=vec4(c,1.); }` } });
  r.rotation.x = -Math.PI / 2; r.position.set(0, WATER, -110); r.renderOrder = 1;
  // 倒影隔帧更新
  const draw = r.onBeforeRender; let k = 0; r.onBeforeRender = (...a) => { if (k++ % 2 === 0) draw.apply(r, a); };
  return r;
}

function cloudSea(puff) {
  const r = rng(77), list = [];
  const add = (x, y, z, s, a) => list.push([x, y, z, s * (0.8 + r() * 0.5), a]);
  for (let i = 0; i < 46; i++) add((r() - 0.5) * 330, 1 + r() * 9, -118 - r() * 50, 34 + r() * 26, 0.5);
  for (let i = 0; i < 30; i++) add((r() - 0.5) * 220, 1 + r() * 5, -82 - r() * 16, 20 + r() * 14, 0.4);
  for (let i = 0; i < 16; i++) add((r() - 0.5) * 150, 0.8 + r() * 2.5, -44 - r() * 18, 13 + r() * 8, 0.22);
  for (const [x, y, z] of [[28, 24, -46], [-34, 28, -44], [6, 35, -62]]) for (let i = 0; i < 5; i++) add(x + (r() - 0.5) * 16, y + (r() - 0.5) * 3, z + (r() - 0.5) * 8, 9 + r() * 6, 0.45);
  for (let i = 0; i < 14; i++) add((r() - 0.5) * 260, 30 + r() * 26, -100 - r() * 40, 24 + r() * 20, 0.4);
  list.sort((a, b) => a[2] - b[2]);
  const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  g.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(l => l.slice(0, 3))), 3)); g.setAttribute('sa', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l, i) => [l[3], l[4], (i * 0.618) % 1])), 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uP: { value: puff } },
    vertexShader: `attribute vec3 off,sa; varying vec2 vU; varying float vA; void main(){ vU=uv; if(sa.z>.5) vU.x=1.-vU.x; vA=sa.y; vec4 m=modelViewMatrix*vec4(off,1.); float s=sa.x; m.xy+=position.xy*vec2(s*1.9,s*.75); gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform sampler2D uP; varying vec2 vU; varying float vA; void main(){ vec4 t=texture2D(uP,vU); vec3 c=mix(vec3(.50,.60,.70),vec3(1.05,.93,.78),t.r); gl_FragColor=vec4(c,t.a*vA); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.layers.set(2); return o;
}

function flock() {
  const N = 26, r = rng(5), g = new THREE.InstancedBufferGeometry();
  // 一只鹤：身体 + 两翼，翼尖 w=1 参与扇动
  const P = [[-.9, 0, 0, 0], [.9, .06, 0, 0], [0, .08, .12, 0], [-.9, 0, 0, 0], [0, .08, -.12, 0], [.9, .06, 0, 0], [-.25, .05, 0, 0], [.3, .05, 0, 0], [-.15, .05, 1.5, 1], [-.25, .05, 0, 0], [-.15, .05, -1.5, 1], [.3, .05, 0, 0]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(p => p.slice(0, 3)), 3)); g.setAttribute('w', new THREE.Float32BufferAttribute(P.map(p => p[3]), 1));
  g.setAttribute('sd', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: N }, (_, i) => [r(), r(), r(), i / N]).flat()), 4));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
    vertexShader: `attribute float w; attribute vec4 sd; uniform float uT; varying float vW; void main(){ vW=w; float g=floor(sd.w*3.); float a=uT*(.05+.012*g)+g*2.3+sd.x*.5; vec3 c=vec3(cos(a)*(40.+g*14.),27.+g*7.+sd.y*4.+sin(uT*.5+sd.x*6.)*.6,-55.+sin(a)*(22.+g*6.)); vec3 f=normalize(vec3(-sin(a)*1.8,0.,cos(a))); vec3 r=vec3(-f.z,0.,f.x);
      vec3 p=position*(.75+sd.z*.3); p.y+=w*sin(uT*(5.+sd.z*1.5)+sd.x*20.)*.75; vec3 q=c+f*p.x+r*p.z+vec3(0.,p.y,0.); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
    fragmentShader: `varying float vW; void main(){ gl_FragColor=vec4(mix(vec3(.95,.93,.9),vec3(.12),smoothstep(.75,.95,vW)),1.); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.onBeforeRender = () => { m.uniforms.uT.value = performance.now() / 1000; }; o.layers.set(2); return o;
}
