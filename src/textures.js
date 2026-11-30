// 程序生成的贴图：可平铺细节噪声、烟团、软云
import * as THREE from 'three';
const lattice = (() => { const a = new Float32Array(65536); let s = 1234567; for (let i = 0; i < a.length; i++) { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; a[i] = ((s ^ s >>> 13) >>> 0) / 4294967296; } return a; })();
const L = (x, y) => lattice[(y & 255) * 256 + (x & 255)];
function vn(x, y, per, off) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
  const m = k => ((k % per) + per) % per, a = m(i) + off, b = m(i + 1) + off, c = m(j) + off * 3, d = m(j + 1) + off * 3;
  return (L(a, c) * (1 - f) + L(b, c) * f) * (1 - g) + (L(a, d) * (1 - f) + L(b, d) * f) * g;
}
export function detailTexture(N = 512) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let fb = 0, rg = 0, fine = 0, a = 0.5;
    for (let o = 0, p = 4; o < 6; o++, p *= 2, a *= 0.5) { const n = vn(u * p, v * p, p, o * 17 + 3); fb += n * a; rg += (1 - Math.abs(vn(u * p, v * p, p, o * 29 + 90) * 2 - 1)) * a; if (o > 2) fine += n * a * 4; }
    // 裂缝：到 Voronoi 边界的距离
    let f1 = 9, f2 = 9; const c = 9, wx = u * c + (fb - 0.5) * 1.1, wy = v * c + (rg - 0.5) * 1.1, ix = Math.floor(wx), iy = Math.floor(wy);
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const gx = ((ix + i) % c + c) % c, gy = ((iy + j) % c + c) % c, px = ix + i + L(gx + 40, gy + 7), py = iy + j + L(gx + 91, gy + 130), q = Math.hypot(px - wx, py - wy);
      if (q < f1) { f2 = f1; f1 = q; } else if (q < f2) f2 = q;
    }
    const k = (y * N + x) * 4;
    d[k] = fb * 255; d[k + 1] = Math.min(255, rg * rg * 255); d[k + 2] = Math.min(1, (f2 - f1) * 4) * 255; d[k + 3] = Math.min(255, fine * 255);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
// R = 受光，A = 浓度
export function puffTexture(N = 256, blobs = 46, seed = 3) {
  const h = new Float32Array(N * N); let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const list = Array.from({ length: blobs }, () => { const a = r() * 6.28, d = Math.sqrt(r()) * 0.27; return [0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d * 0.85, 0.07 + r() * 0.12]; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let m = 0; for (const [a, b, c] of list) { const q = 1 - ((x / N - a) ** 2 + (y / N - b) ** 2) / (c * c); if (q > 0) m = Math.max(m, Math.sqrt(q) * c * 3 + 0.12); } h[y * N + x] = m + (vn(x / N * 24, y / N * 24, 24, 5) - 0.5) * 0.1 * (m > 0 ? 1 : 0); }
  const d = new Uint8Array(N * N * 4), at = (x, y) => h[Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x))];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4; let gx = at(x + 3, y) - at(x - 3, y), gy = at(x, y + 3) - at(x, y - 3);
    let soft = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) soft += Math.min(1, at(x + i * 4, y + j * 4) * 4) / 25;
    const rr = Math.hypot(x / N - 0.5, y / N - 0.5) * 2, lit = 0.58 + gx * 2.2 + gy * 2.8;
    d[k] = d[k + 1] = d[k + 2] = Math.max(0.2, Math.min(1, lit)) * 255; d[k + 3] = Math.max(0, Math.min(1, soft * 1.25 - 0.18)) * Math.max(0, Math.min(1, (1 - rr) * 3)) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.flipY = false; t.needsUpdate = true; return t;
}
