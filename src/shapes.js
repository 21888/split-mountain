// 山、民居、塔、牌坊的几何数据（纯数据，不依赖渲染器）。
export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hash(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (a, b, d) => hash(i + a, j + b, k + d);
  return l(l(l(c(0,0,0), c(1,0,0), u), l(c(0,1,0), c(1,1,0), u), v), l(l(c(0,0,1), c(1,0,1), u), l(c(0,1,1), c(1,1,1), u), v), w);
}
const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => Math.pow(v / 255, 2.2));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));

export const ROOT = 10; // 山根埋入地下（湖底）的深度
export const ROCK = hex(0x9c7d60); ROCK.mid = 0;
const C_LOW = hex(0xa88a66), C_CLIFF = hex(0xb4b2a6), C_AZURE = hex(0x4f88b0), C_JADE = hex(0x5fa08a), C_MOSS = hex(0x3d6b2c), C_MOSS2 = hex(0x6d8f3a), C_DARK = hex(0x3b4440);
const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.16;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 通用旋转体：ring(r, 角度) 给出点；输出平滑法线
function revolve(rows, segs, point, color, bottom, top) {
  const P = [], at = (r, s) => (r * segs + (s + segs) % segs) * 3;
  for (let r = 0; r <= rows; r++) for (let s = 0; s < segs; s++) P.push(...point(r / rows, s / segs * Math.PI * 2, r));
  const N = new Float32Array(P.length), tris = [];
  const add = (a, b, c) => {
    tris.push(a, b, c);
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const i of [a, b, c]) { N[i] += x; N[i + 1] += y; N[i + 2] += z; }
  };
  for (let r = 0; r < rows; r++) for (let s = 0; s < segs; s++) { const a = at(r, s), b = at(r, s + 1), c = at(r + 1, s + 1), d = at(r + 1, s); add(a, c, b); add(a, d, c); }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  const C = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) C.set(color(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2]), i);
  const total = tris.length + segs * 6, m = { pos: new Float32Array(total * 3), col: new Float32Array(total * 3), nrm: new Float32Array(total * 3), cap: new Float32Array(total) };
  let k = 0; const put = (p, n, c) => { m.pos.set(p, k); m.nrm.set(n, k); m.col.set(c, k); k += 3; }, v = (A, i) => [A[i], A[i + 1], A[i + 2]];
  for (const i of tris) put(v(P, i), v(N, i), v(C, i));
  for (let s = 0; s < segs; s++) {
    let a = at(0, s), b = at(0, s + 1); put(bottom, [0, -1, 0], C_LOW); put(v(P, a), [0, -1, 0], v(C, a)); put(v(P, b), [0, -1, 0], v(C, b));
    a = at(rows, s); b = at(rows, s + 1); put(top, [0, 1, 0], v(C, a)); put(v(P, b), v(N, b), v(C, b)); put(v(P, a), v(N, a), v(C, a));
  }
  return { m, P, N, at };
}
function rockColor(H, seed) {
  return (x, y, z, nx, ny, nz) => {
    const n = fbm(x * 0.11, y * 0.11, z * 0.11 + seed), streak = fbm(x * 0.5, y * 0.05, z * 0.5 + seed), t = y / H;
    let c = mix(C_LOW, C_CLIFF, smooth(0, 0.3, t + (n - 0.5) * 0.5));
    c = mix(c, C_JADE, smooth(0.48, 0.66, n) * 0.55); c = mix(c, C_AZURE, smooth(0.25, 0.85, t + (n - 0.5) * 0.5) * 0.72);
    c = mix(c, C_DARK, smooth(0.52, 0.75, streak) * 0.6);
    c = mix(c, mix(C_MOSS, C_MOSS2, n * 1.5 - 0.3), smooth(0.36, 0.7, ny + (n - 0.5) * 0.7));
    const cav = 0.7 + 0.5 * fbm(x * 0.35, y * 0.35, z * 0.35 + seed); return c.map(v => v * cav);
  };
}
function plantTrees(R, r, rows, segs, count, pick) {
  const trees = [];
  for (let i = 0; i < count * 12 && trees.length < count; i++) {
    const q = R.at(pick(r, rows), Math.floor(r() * segs)), ny = R.N[q + 1], y = R.P[q + 1];
    if (y < 1.2 || ny < 0.16 + r() * 0.35) continue;
    trees.push({ p: [R.P[q], y - 0.15, R.P[q + 2]], s: 0.55 + r() * 0.75, a: r() * 6.28 });
  }
  return trees;
}

export function mountain({ H, R, seed, lean = 0, trees = 190, rows = 84, segs = 104 }) {
  const rand = rng(seed), lobes = Array.from({ length: 5 }, () => ({ a: rand() * 6.283, h: 0.3 + rand() * 0.5, w: 0.35 + rand() * 0.5, s: 0.3 + rand() * 0.4 }));
  const S = revolve(rows, segs, (t, a, r) => {
    const cx = Math.cos(a), cz = Math.sin(a); let h = t;
    let rad = R * (0.66 * Math.pow(1 - t, 0.42) + 0.34 * Math.pow(1 - t, 2.2));
    for (const l of lobes) { let da = Math.abs(a - l.a); da = Math.min(da, 6.283 - da); rad += R * l.s * Math.exp(-da * da / (l.w * l.w)) * Math.pow(Math.max(0, 1 - t / l.h), 0.6) * 0.75; }
    // 竖向沟壑 + 层状台阶 + 碎岩
    const gully = Math.abs(fbm(cx * 2.6 + seed, t * 1.3, cz * 2.6) * 2 - 1), lay = t * H / 3.1 + fbm(cx * 1.8, t * 3 + seed, cz * 1.8) * 2.2, f = lay - Math.floor(lay);
    const ledge = (smooth(0, 0.16, f) - f) * 0.13, crag = fbm(cx * 6 + seed, t * H * 0.22, cz * 6) - 0.5, chip = noise(cx * 19 + seed, t * H * 0.7, cz * 19) - 0.5;
    rad *= 0.86 + gully * 0.4 + ledge + crag * 0.34 + chip * 0.07; rad = Math.max(rad, 0.15);
    const y = r === 0 ? -ROOT : Math.pow(h, 0.95) * H + (t > 0.03 && t < 0.99 ? crag * 2 : 0);
    return [cx * rad + lean * t * t * R, y, cz * rad * 0.88];
  }, rockColor(H, seed), [0, -ROOT, 0], [lean * R, H + 0.4, 0]);
  S.m.trees = plantTrees(S, rand, rows, segs, trees, (r, n) => 3 + Math.floor(Math.pow(r(), 0.8) * (n - 4)));
  return S.m;
}

// 浮空仙山：上部台地，下部倒悬的岩锥
export function island({ R, depth, top, seed, trees = 60, rows = 56, segs = 76 }) {
  const rand = rng(seed), base = rockColor(top * 3 + 6, seed);
  const S = revolve(rows, segs, (t, a) => {
    const cx = Math.cos(a), cz = Math.sin(a), g = Math.abs(fbm(cx * 2.2 + seed, t * 2, cz * 2.2) * 2 - 1), crag = fbm(cx * 5 + seed, t * 8, cz * 5) - 0.5;
    let y, rad;
    if (t < 0.66) { const k = t / 0.66; y = -depth * Math.pow(1 - k, 0.85); rad = R * (0.04 + 0.96 * Math.pow(k, 0.72)); const f = (y / 1.9 + g * 2) - Math.floor(y / 1.9 + g * 2); rad *= 0.84 + g * 0.4 * k + crag * 0.5 + (f - 0.5) * 0.12; y += crag * 1.6 * k; }
    else { const k = (t - 0.66) / 0.34; rad = R * Math.cos(k * 1.5) * (0.94 + g * 0.2 + crag * 0.2); y = top * Math.pow(Math.sin(k * 1.57), 0.7) * (0.7 + 0.5 * fbm(cx + seed, k, cz)) * smooth(0, 0.15, k); }
    return [cx * Math.max(rad, 0.12), y, cz * Math.max(rad, 0.12)];
  }, (x, y, z, nx, ny, nz) => base(x, y + depth * 0.35, z, nx, ny, nz), [0, -depth - 0.6, 0], [0, top * 0.95, 0]);
  S.m.trees = plantTrees(S, rand, rows, segs, trees, (r, n) => Math.floor((0.64 + r() * 0.34) * n)).filter(t => Math.hypot(t.p[0], t.p[2]) > 3.4);
  // 岛缘悬松
  for (let i = 0; i < 40; i++) { const q = S.at(Math.floor(rows * (0.66 + rand() * 0.12)), Math.floor(rand() * segs)); S.m.trees.push({ p: [S.P[q] * 0.97, S.P[q + 1] - 0.1, S.P[q + 2] * 0.97], s: 0.4 + rand() * 0.6, a: rand() * 6.28 }); }
  return S.m;
}

// 八个角点：0-3 底面，4-7 顶面，从上往下看逆时针（+x 朝右，+z 朝观众）
function hexa(pts, color, inner) {
  inner = inner || color; const mid = color.mid ?? 4;
  const c = [0, 1, 2].map(i => pts.reduce((s, p) => s + p[i], 0) / 8);
  const q = pts.map(p => p.map((v, i) => v - c[i]));
  const pos = [], faces = [[0, 1, 2, 3].reverse(), [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  for (const [a, b, d, e] of faces) pos.push(...q[a], ...q[b], ...q[d], ...q[a], ...q[d], ...q[e]);
  const n = pos.length / 3, col = [];
  for (let i = 0; i < n; i++) col.push(...color);
  return { mesh: { pos: new Float32Array(pos), col: new Float32Array(col), cap: new Float32Array(n).fill(mid * 2) }, at: c, inner, hull: new Float32Array(q.flat()) };
}
function box(x, y, z, w, h, d, color, inner) {
  const a = x - w / 2, b = x + w / 2, f = z + d / 2, k = z - d / 2, t = y + h;
  const o = hexa([[a, y, f], [b, y, f], [b, y, k], [a, y, k], [a, t, f], [b, t, f], [b, t, k], [a, t, k]], color, inner); o.half = [w / 2, h / 2, d / 2]; return o;
}
const M = (h, mid) => Object.assign(hex(h), { mid });
const WALL = M(0xe9e2d2, 1), TILE = M(0x3a4448, 3), WOOD = M(0x6b3a22, 2), RED = M(0x9c2f22, 2), STONE = M(0xa39c8e, 4), GOLD = M(0xd9a63f, 5), BRICK = M(0xb07a58, 4), DARK = M(0x3e281a, 2), LANTERN = M(0xff4a22, 6), CLOTH = M(0x3f6f8f, 7), CLOTH2 = M(0xb5452f, 7), CLAY = M(0x8a5738, 1), GREEN = M(0x2f6d5c, 3), STRAW = M(0xc9a75a, 2);
const vary = (c, r, k = 0.14) => { const f = 1 - k / 2 + r() * k; return Object.assign(c.map(v => v * f), { mid: c.mid }); };

function wall(out, x0, z0, x1, z1, y0, y1, r, doors = [], color = WALL) {
  const len = Math.hypot(x1 - x0, z1 - z0), alongX = Math.abs(x1 - x0) > 0.01, rowsN = Math.round((y1 - y0) / 0.72), h = (y1 - y0) / rowsN;
  for (let k = 0; k < rowsN; k++) {
    const y = y0 + k * h, open = doors.filter(o => y + h / 2 > o.y0 && y + h / 2 < o.y1), n = Math.max(2, Math.round(len / 1.1));
    let cuts = [0, len];
    for (let i = k % 2 ? 0.5 : 1; i < n; i++) { const c = i * len / n; if (!open.some(o => c > o.a - 0.25 && c < o.b + 0.25)) cuts.push(c); }
    for (const o of open) cuts.push(o.a, (o.a + o.b) / 2, o.b);
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2 / len, w = b - a - 0.015;
      if (w < 0.05) continue;
      const wood = open.some(o => (a + b) / 2 > o.a && (a + b) / 2 < o.b);
      const x = x0 + (x1 - x0) * m, z = z0 + (z1 - z0) * m, t = wood ? 0.22 : 0.34;
      out.push(box(x, y, z, alongX ? w : t, h - 0.012, alongX ? t : w, wood ? vary(WOOD, r, 0.3) : vary(color, r, 0.1), wood ? WOOD : BRICK));
    }
  }
}

export function house({ w = 7, d = 5, h = 3.6, seed = 1 }) {
  const r = rng(seed), out = [];
  out.push(box(0, -1.4, 0, w + 0.9, 1.72, d + 0.9, vary(STONE, r), STONE));
  const y0 = 0.32, y1 = y0 + h, X = w / 2, Z = d / 2;
  wall(out, -X, Z, X, Z, y0, y1, r, [{ a: w / 2 - 0.8, b: w / 2 + 0.8, y0: 0, y1: y0 + 2.2 }, ...[-1, 1].map(k => ({ a: w / 2 + k * w * 0.31 - 0.5, b: w / 2 + k * w * 0.31 + 0.5, y0: y0 + 1.2, y1: y0 + 2.4 }))]);
  wall(out, -X, -Z, X, -Z, y0, y1, r);
  wall(out, -X, -Z + 0.35, -X, Z - 0.35, y0, y1, r);
  wall(out, X, -Z + 0.35, X, Z - 0.35, y0, y1, r);
  // 屋架与瓦面
  const rise = d * 0.36, cols = Math.round(w / 1.1), over = 0.55, th = 0.22;
  out.push(box(0, y1 + rise - 0.2, 0, w, 0.24, 0.24, vary(WOOD, r), WOOD));
  for (const side of [1, -1]) for (let k = 0; k < 3; k++) for (let i = 0; i < cols; i++) {
    const xa = -X + 0.2 + (w - 0.4) * i / cols + 0.012, xb = -X + 0.2 + (w - 0.4) * (i + 1) / cols - 0.012;
    const reach = Z + over, pt = t => [reach * t, y1 + rise * (1 - t) - 0.1 + 0.12 * t * t];
    const [zi, yi] = pt(k / 3 + 0.006), [zo, yo] = pt((k + 1) / 3);
    const f = side > 0 ? [zo, yo] : [-zi, yi], b = side > 0 ? [zi, yi] : [-zo, yo];
    out.push(hexa([[xa, f[1], f[0]], [xb, f[1], f[0]], [xb, b[1], b[0]], [xa, b[1], b[0]], [xa, f[1] + th, f[0]], [xb, f[1] + th, f[0]], [xb, b[1] + th, b[0]], [xa, b[1] + th, b[0]]], vary(TILE, r, 0.5), BRICK));
  }
  // 马头墙：两端阶梯状封火山墙
  for (const sx of [-1, 1]) for (let i = -2; i <= 2; i++) {
    const top = rise * (1 - Math.abs(i) / 3.1) + 0.55, seg = (d + 1.1) / 5;
    const x = sx * (X - 0.02), z = i * seg;
    out.push(box(x, y1 + 0.01, z, 0.36, top, seg - 0.015, vary(WALL, r, 0.1), BRICK));
    out.push(box(x, y1 + top + 0.02, z, 0.62, 0.2, seg + 0.1, vary(TILE, r, 0.4), TILE));
  }
  out.push(box(0, y1 + rise + 0.14, 0, w - 0.7, 0.26, 0.36, TILE, TILE));
  // 檐下椽子、门楣、灯笼、窗棂
  for (let i = 0; i < w * 1.4; i++) { const x = -X + 0.5 + i * (w - 1) / (w * 1.4 - 1); out.push(box(x, y1 - 0.28, Z + 0.34, 0.13, 0.16, 0.7, vary(WOOD, r), WOOD)); }
  out.push(box(0, y0 + 2.22, Z + 0.22, 2.3, 0.22, 0.3, vary(DARK, r), WOOD), box(0, y0 + 2.5, Z + 0.2, 1.5, 0.5, 0.1, vary(GOLD, r), WOOD), box(0, y0, Z + 0.7, 2.2, 0.18, 0.7, vary(STONE, r), STONE));
  for (const k of [-1, 1]) {
    out.push(lantern(k * 1.5, y0 + 1.7, Z + 0.55, 0.3));
    const wx = k * w * 0.31; for (let j = -1; j <= 1; j++) out.push(box(wx + j * 0.3, y0 + 1.25, Z + 0.14, 0.07, 1.1, 0.08, DARK, WOOD)); out.push(box(wx, y0 + 1.12, Z + 0.2, 1.25, 0.12, 0.2, STONE, STONE), box(wx, y0 + 2.42, Z + 0.24, 1.4, 0.12, 0.36, vary(TILE, r), TILE));
  }
  if (seed % 2) { out.push(box(X * 0.55, y1 + rise * 0.45, -Z * 0.3, 0.6, 1.5, 0.6, vary(BRICK, r), BRICK)); }
  for (let i = 0; i < 3; i++) out.push(box(-X - 0.8 + r() * 0.3, 0, Z * (0.2 + i * 0.35), 0.55, 0.75, 0.55, vary(CLAY, r, 0.4), CLAY));
  return out;
}

function lantern(x, y, z, s) { return hexa([[-.6, 0, .6], [.6, 0, .6], [.6, 0, -.6], [-.6, 0, -.6], [-.75, 1.7, .75], [.75, 1.7, .75], [.75, 1.7, -.75], [-.75, 1.7, -.75]].map(p => [x + p[0] * s, y + p[1] * s, z + p[2] * s]), LANTERN, LANTERN); }
function eave(out, y, half, top, rise, r) {
  // 四片翘角屋檐
  const th = 0.24, up = 0.42;
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
    const rot = p => { let [x, yy, z] = p; for (let j = 0; j < k; j++) [x, z] = [z, -x]; return [x, yy, z]; };
    const o0 = [0, y, half], o1 = [s * half, y + up, half], i1 = [s * top, y + rise, top], i0 = [0, y + rise, top];
    const ord = s > 0 ? [o0, o1, i1, i0] : [o1, o0, i0, i1];
    out.push(hexa([...ord, ...ord.map(([a, b, c]) => [a, b + th, c])].map(rot), vary(TILE, r, 0.5), BRICK));
  }
}
export function pagoda({ levels = 5, w = 5.4, seed = 2 }) {
  const r = rng(seed), out = [box(0, -1.4, 0, w + 2, 1.9, w + 2, STONE, STONE)];
  let y = 0.5;
  for (let l = 0; l < levels; l++) {
    const s = w * (1 - l * 0.13), X = s / 2, h = 2.1 - l * 0.12;
    const win = len => [{ a: len * 0.32, b: len * 0.68, y0: y + 0.1, y1: y + h * 0.72 }];
    wall(out, -X, X, X, X, y, y + h, r, win(s), vary(WALL, r));
    wall(out, -X, -X, X, -X, y, y + h, r, [], vary(WALL, r));
    wall(out, -X, -X + 0.35, -X, X - 0.35, y, y + h, r, [], vary(WALL, r));
    wall(out, X, -X + 0.35, X, X - 0.35, y, y + h, r, [], vary(WALL, r));
    for (const a of [-1, 1]) for (const b of [-1, 1]) out.push(box(a * (X + 0.1), y, b * (X + 0.1), 0.34, h, 0.34, vary(RED, r), WOOD));
    for (const a of [-1, 1]) out.push(lantern(a * (X + 0.75), y + h - 0.75, X + 0.75, 0.26));
    y += h + 0.01;
    out.push(box(0, y, 0, s + 0.5, 0.22, s + 0.5, vary(RED, r), WOOD)); y += 0.22;
    const nextHalf = w * (1 - (l + 1) * 0.13) / 2 + 0.2;
    eave(out, y, X + 1.05, l === levels - 1 ? 0.25 : nextHalf, l === levels - 1 ? 1.5 : 0.6, r);
    if (l < levels - 1) { out.push(box(0, y + 0.01, 0, nextHalf * 2, 0.82, nextHalf * 2, vary(WOOD, r), WOOD)); y += 0.86; }
    else { out.push(box(0, y + 1.5, 0, 0.5, 0.7, 0.5, GOLD, GOLD), box(0, y + 2.2, 0, 0.26, 1.1, 0.26, GOLD, GOLD)); }
  }
  return out;
}
export function gate({ w = 9, seed = 3 }) {
  const r = rng(seed), out = [], xs = [-w / 2, -w / 5, w / 5, w / 2];
  xs.forEach((x, i) => {
    const h = i === 1 || i === 2 ? 5.4 : 4.1;
    out.push(box(x, 0, 0, 0.95, 0.7, 1.2, vary(STONE, r), STONE));
    for (let k = 0; k < 4; k++) out.push(box(x, 0.71 + k * (h - 0.7) / 4, 0, 0.52, (h - 0.7) / 4 - 0.01, 0.52, vary(RED, r), WOOD));
  });
  const span = (x0, x1, y) => {
    const c = (x0 + x1) / 2, len = x1 - x0;
    for (let i = 0; i < 3; i++) out.push(box(x0 + len * (i + 0.5) / 3, y, 0, len / 3 - 0.02, 0.5, 0.45, vary(DARK, r), WOOD));
    out.push(box(c, y + 0.52, 0, len * 0.7, 0.75, 0.22, vary(GOLD, r), WOOD));
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
      const xa = x0 - 0.3 + (len + 0.6) * i / 3 + 0.01, xb = x0 - 0.3 + (len + 0.6) * (i + 1) / 3 - 0.01, yt = y + 1.7, yb = y + 1.3;
      const f = s > 0 ? [1.1, yb] : [-0.02, yt], b = s > 0 ? [0.02, yt] : [-1.1, yb];
      out.push(hexa([[xa, f[1], f[0]], [xb, f[1], f[0]], [xb, b[1], b[0]], [xa, b[1], b[0]], [xa, f[1] + 0.2, f[0]], [xb, f[1] + 0.2, f[0]], [xb, b[1] + 0.2, b[0]], [xa, b[1] + 0.2, b[0]]], vary(TILE, r, 0.5), BRICK));
    }
  };
  span(xs[0], xs[1], 4.11); span(xs[2], xs[3], 4.11); span(xs[1], xs[2], 5.41);
  return out;
}

// 四坡大屋顶：两层檐，可任意长宽
function hipRoof(out, y, X, Z, top, rise, r, color = TILE) {
  const n = Math.max(3, Math.round(X / 1.1)), th = 0.26;
  const P = (u, v) => { const k = 1 - v, sag = k * k; return [u * (top + (X - top) * k), y + rise * (1 - k) - 0.35 * Math.sin(v * 3.14) + 0.55 * sag * Math.pow(Math.abs(u), 4), 0.02 + Z * k]; };
  for (const s of [1, -1]) for (let i = 0; i < n * 2; i++) for (let j = 0; j < 3; j++) {
    const a = -1 + i / n + 0.004, b = -1 + (i + 1) / n - 0.004, c = j / 3, d = (j + 1) / 3 - 0.008;
    const q = [P(a, c), P(b, c), P(b, d), P(a, d)].map(([x, yy, z]) => [x * s, yy, z * s]); out.push(hexa([...q, ...q.map(([x, yy, z]) => [x, yy + th, z])], vary(color, r, 0.4), BRICK));
  }
  for (const s of [1, -1]) for (let i = -2; i < 2; i++) for (let j = 0; j < 3; j++) {
    const Q = (u, v) => { const k = 1 - v; return [top + 0.02 + (X - top) * k, y + rise * v - 0.35 * Math.sin(v * 3.14) + 0.55 * k * k * Math.pow(Math.abs(u), 4), -u * Z * k]; };
    const a = i / 2, b = (i + 1) / 2, c = j / 3, d = Math.min(0.97, (j + 1) / 3 - 0.008);
    const q = [Q(a, c), Q(b, c), Q(b, d), Q(a, d)].map(([x, yy, z]) => [x * s, yy, z * s]); out.push(hexa([...q, ...q.map(([x, yy, z]) => [x, yy + th, z])], vary(color, r, 0.4), BRICK));
  }
  for (let i = 0; i < 4; i++) out.push(box(-top + (i + 0.5) * top / 2, y + rise + 0.05, 0, top / 2 - 0.02, 0.42, 0.5, vary(color, r), BRICK));
  for (const s of [-1, 1]) out.push(box(s * top, y + rise + 0.3, 0, 0.5, 0.9, 0.4, GOLD, GOLD));
}
export function hall({ w = 13, d = 8, seed = 8 }) {
  const r = rng(seed), out = [], X = w / 2, Z = d / 2;
  for (let i = 0; i < 6; i++) { out.push(box(-X - 1 + (i + 0.5) * (w + 2) / 6, -1.5, 0, (w + 2) / 6 - 0.02, 2.4, d + 2, vary(STONE, r), STONE)); }
  for (let k = 0; k < 4; k++) out.push(box(0, -0.9 + k * 0.02, Z + 2.5 - k * 0.45, 4.4, 1.1 + k * 0.22, 0.43, vary(STONE, r), STONE));
  for (let i = 0; i < 11; i++) for (const s of [-1, 1]) if (s < 0 || Math.abs(i - 5) > 1) { const x = -X - 0.8 + i * (w + 1.6) / 10; out.push(box(x, 0.91, s * (Z + 0.85), 0.2, 0.95, 0.2, vary(STONE, r), STONE)); if (i < 10 && (s < 0 || Math.abs(i - 4.5) > 1.6)) out.push(box(x + (w + 1.6) / 20, 1.3, s * (Z + 0.85), (w + 1.6) / 10 - 0.22, 0.4, 0.12, vary(STONE, r), STONE)); }
  const y0 = 0.91, h = 4;
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const x = -X + 0.4 + i * (w - 0.8) / 5; for (let k = 0; k < 4; k++) out.push(box(x, y0 + k, s * Z, 0.52, 0.99, 0.52, vary(RED, r), WOOD)); out.push(box(x, y0 - 0.0, s * (Z + 0.0), 0.8, 0.22, 0.8, STONE, STONE), box(x, y0 + h - 0.3, s * Z, 1.15, 0.28, 0.9, vary(GREEN, r), WOOD)); }
  for (let i = 0; i < 5; i++) { const x = -X + 0.4 + (i + 0.5) * (w - 0.8) / 5; for (let k = 0; k < 3; k++) for (const s of [-0.5, 0.5]) out.push(box(x + s * 1.0, y0 + 0.05 + k * 1.15, Z - 0.75, 0.96, 1.1, 0.16, vary(i === 2 ? RED : WOOD, r, 0.3), WOOD)); out.push(lantern(x, y0 + 2.6, Z + 0.35, 0.4)); }
  wall(out, -X + 0.5, -Z + 0.5, X - 0.5, -Z + 0.5, y0, y0 + h, r, [], vary(RED, r)); wall(out, -X + 0.4, -Z + 0.9, -X + 0.4, Z - 0.9, y0, y0 + h, r, [], vary(WALL, r)); wall(out, X - 0.4, -Z + 0.9, X - 0.4, Z - 0.9, y0, y0 + h, r, [], vary(WALL, r));
  let y = y0 + h + 0.01;
  for (let i = 0; i < 6; i++) out.push(box(-X + (i + 0.5) * w / 6, y, 0, w / 6 - 0.02, 0.4, d + 0.5, vary(GREEN, r), WOOD));
  hipRoof(out, y + 0.35, X + 1.7, Z + 1.6, X - 1.6, 1.7, r); y += 1.7;
  for (let i = 0; i < 6; i++) { out.push(box(-X + 2 + (i + 0.5) * (w - 4) / 6, y, 0, (w - 4) / 6 - 0.02, 1.7, d - 3.6, vary(i % 2 ? RED : WOOD, r), WOOD)); }
  out.push(box(0, y + 0.3, (d - 3.6) / 2 + 0.2, 2.6, 1, 0.14, M(0x1d3a5c, 2), WOOD), box(0, y + 0.55, (d - 3.6) / 2 + 0.3, 1.8, 0.45, 0.08, GOLD, GOLD));
  hipRoof(out, y + 1.6, X - 0.5, Z - 0.2, X - 3.2, 2.5, r);
  return out;
}
export function pavilion({ w = 4, seed = 12, color = GREEN }) {
  const r = rng(seed), out = [box(0, -1.6, 0, w + 1, 2.0, w + 1, vary(STONE, r), STONE)], X = w / 2;
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (let k = 0; k < 3; k++) out.push(box(a * X, 0.4 + k * 0.95, b * X, 0.3, 0.94, 0.3, vary(RED, r), WOOD));
  for (const s of [-1, 1]) out.push(box(0, 0.9, s * X, w - 0.4, 0.16, 0.3, vary(WOOD, r), WOOD), box(s * X, 0.9, 0, 0.3, 0.16, w - 0.4, vary(WOOD, r), WOOD));
  out.push(box(0, 3.26, 0, w + 0.5, 0.3, w + 0.5, vary(RED, r), WOOD)); eave(out, 3.55, X + 0.95, 0.2, 2.1, r);
  out.push(box(0, 5.6, 0, 0.5, 0.8, 0.5, GOLD, GOLD)); return out;
}
export function bridge({ len = 15, w = 3.4, rise = 2.4, seed = 15 }) {
  const r = rng(seed), out = [], n = 14, Y = t => rise * (1 - Math.pow(t * 2 - 1, 2));
  for (let i = 0; i < n; i++) for (const s of [-0.5, 0.5]) {
    const a = i / n + 0.002, b = (i + 1) / n - 0.002, xa = (a - 0.5) * len, xb = (b - 0.5) * len, th = 0.65, z0 = s * w / 2 + w / 4 - 0.01, z1 = s * w / 2 - w / 4 + 0.01, ya = Y(a), yb = Y(b);
    out.push(hexa([[xa, ya - th, z0], [xb, yb - th, z0], [xb, yb - th, z1], [xa, ya - th, z1], [xa, ya, z0], [xb, yb, z0], [xb, yb, z1], [xa, ya, z1]], vary(STONE, r, 0.25), STONE));
    const zr = s * 2 * (w / 2 - 0.15); out.push(box((xa + xb) / 2, Math.max(ya, yb) - 0.05, zr, 0.2, 1.0, 0.22, vary(STONE, r), STONE));
    out.push(hexa([[xa, ya + 0.42, zr + 0.07], [xb, yb + 0.42, zr + 0.07], [xb, yb + 0.42, zr - 0.07], [xa, ya + 0.42, zr - 0.07], [xa, ya + 0.75, zr + 0.07], [xb, yb + 0.75, zr + 0.07], [xb, yb + 0.75, zr - 0.07], [xa, ya + 0.75, zr - 0.07]], vary(STONE, r), STONE));
  }
  for (const s of [-1, 1]) out.push(box(s * len * 0.47, -3, 0, 1.6, 3.2, w, vary(STONE, r), STONE)); return out;
}
export function tower({ seed = 18 }) {
  const r = rng(seed), out = [];
  for (let k = 0; k < 5; k++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const s = 2.6 - k * 0.2; out.push(box(a * s / 2, -1 + k * 1.3, b * s / 2, s - 0.02, 1.28, s - 0.02, vary(STONE, r, 0.25), STONE)); }
  const y = 5.51; out.push(box(0, y, 0, 5, 0.35, 5, vary(WOOD, r), WOOD));
  for (const a of [-1, 1]) for (const b of [-1, 1]) out.push(box(a * 1.9, y + 0.36, b * 1.9, 0.34, 2.6, 0.34, vary(RED, r), WOOD));
  for (const s of [-1, 1]) out.push(box(0, y + 0.8, s * 2.2, 4.4, 0.16, 0.14, WOOD, WOOD), box(s * 2.2, y + 0.8, 0, 0.14, 0.16, 4.2, WOOD, WOOD));
  out.push(hexa([[-.8, y + .5, .8], [.8, y + .5, .8], [.8, y + .5, -.8], [-.8, y + .5, -.8], [-.6, y + 2, .6], [.6, y + 2, .6], [.6, y + 2, -.6], [-.6, y + 2, -.6]], GOLD, GOLD), box(0, y + 2.97, 0, 4.4, 0.3, 4.4, vary(RED, r), WOOD)); eave(out, y + 3.26, 3.1, 0.2, 1.9, r); out.push(box(0, y + 5.15, 0, 0.4, 0.9, 0.4, GOLD, GOLD)); return out;
}
export function stall({ seed = 20 }) {
  const r = rng(seed), out = [], c = seed % 2 ? CLOTH : CLOTH2;
  for (const a of [-1, 1]) for (const b of [-1, 1]) out.push(box(a * 1.2, -0.6, b * 0.8, 0.14, 3.0 + (b < 0 ? 0.5 : 0), 0.14, vary(WOOD, r), WOOD));
  for (let i = 0; i < 4; i++) { const xa = -1.5 + i * 0.75, xb = xa + 0.74; out.push(hexa([[xa, 2.3, 1.3], [xb, 2.3, 1.3], [xb, 2.95, -1], [xa, 2.95, -1], [xa, 2.38, 1.3], [xb, 2.38, 1.3], [xb, 3.03, -1], [xa, 3.03, -1]], vary(i % 2 ? c : WALL, r), CLOTH)); }
  out.push(box(0, -0.5, 0.2, 2.6, 1.4, 1, vary(WOOD, r), WOOD)); for (let i = 0; i < 6; i++) out.push(box(-1 + i * 0.4, 0.91, 0.1 + r() * 0.3, 0.28, 0.2 + r() * 0.25, 0.3, vary([CLAY, STRAW, GREEN, CLOTH2][i % 4], r, 0.4), CLAY));
  out.push(box(1.9, -0.4, 0.5, 0.7, 1.0, 0.7, vary(WOOD, r), WOOD), box(-2, -0.4, 0.2, 0.6, 0.95, 0.6, vary(CLAY, r), CLAY)); return out;
}
export function stoneLantern({ seed = 1 }) { const r = rng(seed); return [box(0, -0.5, 0, 0.9, 0.8, 0.9, vary(STONE, r), STONE), box(0, 0.31, 0, 0.3, 0.9, 0.3, vary(STONE, r), STONE), box(0, 1.22, 0, 0.75, 0.16, 0.75, vary(STONE, r), STONE), box(0, 1.39, 0, 0.5, 0.45, 0.5, LANTERN, LANTERN), hexa([[-.55, 1.85, .55], [.55, 1.85, .55], [.55, 1.85, -.55], [-.55, 1.85, -.55], [-.1, 2.3, .1], [.1, 2.3, .1], [.1, 2.3, -.1], [-.1, 2.3, -.1]], vary(STONE, r), STONE)]; }
export function boat({ seed = 1 }) {
  const r = rng(seed), out = [];
  for (let i = 0; i < 6; i++) { const x = -2.4 + i * 0.8, k = Math.abs(i - 2.5) / 2.5, w = 1.1 - k * k * 0.6, y = k * k * 0.5; out.push(hexa([[x, y - 0.3, w * 0.35], [x + 0.79, y - 0.3, w * 0.35], [x + 0.79, y - 0.3, -w * 0.35], [x, y - 0.3, -w * 0.35], [x, y + 0.35, w * 0.6], [x + 0.79, y + 0.35, w * 0.6], [x + 0.79, y + 0.35, -w * 0.6], [x, y + 0.35, -w * 0.6]], vary(DARK, r, 0.4), WOOD)); }
  for (let i = 0; i < 3; i++) out.push(box(-1.1 + i * 0.75, 0.36, 0, 0.72, 0.95, 1.1, vary(STRAW, r, 0.3), STRAW)); out.push(lantern(2.2, 1, 0, 0.18)); return out;
}
