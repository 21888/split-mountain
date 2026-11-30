// 封闭网格的平面切割。非索引三角形：pos/col/nrm 每顶点 3 个数，cap 每顶点 1 个数。
// cap = 断面等级 + 2 × 材质号；等级 0 原表面，1 刚切出的断面，0.5 旧断面。
import { ShapeUtils, Vector2 } from 'three';
const EPS = 1e-5;

export function volume(p) {
  let v = 0;
  for (let i = 0; i < p.length; i += 9) v += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) + p[i + 1] * (p[i + 5] * p[i + 6] - p[i + 3] * p[i + 8]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
  return v / 6;
}
// 给没有法线的网格补平面法线
export function flatNormals(pos) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i + 3] - pos[i], ay = pos[i + 4] - pos[i + 1], az = pos[i + 5] - pos[i + 2], bx = pos[i + 6] - pos[i], by = pos[i + 7] - pos[i + 1], bz = pos[i + 8] - pos[i + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (let k = 0; k < 9; k += 3) { n[i + k] = x; n[i + k + 1] = y; n[i + k + 2] = z; }
  }
  return n;
}

class Out {
  constructor(n) { this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3); this.cap = new Float32Array(n); this.n = 0; }
  room(k) { if (this.n + k <= this.cap.length) return; const size = Math.max(this.n + k, this.cap.length * 2); for (const a of ['pos', 'col', 'nrm', 'cap']) { const b = new Float32Array(a === 'cap' ? size : size * 3); b.set(this[a]); this[a] = b; } }
  copy(m, i) { this.room(3); const j = this.n * 3; for (let k = 0; k < 9; k++) { this.pos[j + k] = m.pos[i * 3 + k]; this.col[j + k] = m.col[i * 3 + k]; this.nrm[j + k] = m.nrm[i * 3 + k]; } for (let k = 0; k < 3; k++) this.cap[this.n++] = aged(m.cap[i + k]); }
  tri(a, b, c) { this.room(3); for (const v of [a, b, c]) { const j = this.n * 3; for (let k = 0; k < 3; k++) { this.pos[j + k] = v.p[k]; this.col[j + k] = v.c[k]; this.nrm[j + k] = v.n[k]; } this.cap[this.n++] = v.k; } }
  done() { return { pos: this.pos.slice(0, this.n * 3), col: this.col.slice(0, this.n * 3), nrm: this.nrm.slice(0, this.n * 3), cap: this.cap.slice(0, this.n) }; }
}
const aged = k => { const m = Math.floor(k / 2 + 0.01) * 2; return k - m > 0.75 ? m + 0.5 : k; };

// 平面：n·p = d。返回 [正侧, 负侧]，没有切到时返回 null。
export function slice(mesh, n, d, capColor, capMat = 0) {
  if (!mesh.nrm) mesh.nrm = flatNormals(mesh.pos);
  const { pos } = mesh, count = pos.length / 3, dist = new Float64Array(count);
  let np = 0;
  for (let i = 0; i < count; i++) { let s = n[0] * pos[i * 3] + n[1] * pos[i * 3 + 1] + n[2] * pos[i * 3 + 2] - d; if (Math.abs(s) < EPS) s = EPS; dist[i] = s; if (s > 0) np++; }
  if (!np || np === count) return null;
  const out = [new Out(np + 600), new Out(count - np + 600)], segs = [];
  const get = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
  const vert = i => ({ p: get(pos, i), c: get(mesh.col, i), n: get(mesh.nrm, i), k: aged(mesh.cap[i]), s: dist[i] });
  // 总从正侧往负侧插值，保证相邻三角形得到完全相同的交点
  const cross = (a, b) => {
    const [p, q] = a.s > 0 ? [a, b] : [b, a], t = p.s / (p.s - q.s), mix = (x, y) => x.map((v, i) => Math.fround(v + (y[i] - v) * t));
    return { p: mix(p.p, q.p), c: mix(p.c, q.c), n: mix(p.n, q.n), k: a.k, s: 0 };
  };
  for (let i = 0; i < count; i += 3) {
    const up = (dist[i] > 0) + (dist[i + 1] > 0) + (dist[i + 2] > 0);
    if (up === 3 || up === 0) { out[up ? 0 : 1].copy(mesh, i); continue; }
    const v = [vert(i), vert(i + 1), vert(i + 2)], lone = up === 1 ? 0 : 1, li = v.findIndex(x => (x.s > 0) === (lone === 0));
    const a = v[li], b = v[(li + 1) % 3], c = v[(li + 2) % 3], ab = cross(a, b), ac = cross(a, c);
    out[lone].tri(a, ab, ac); out[1 - lone].tri(ab, b, c); out[1 - lone].tri(ab, c, ac);
    segs.push(lone === 0 ? [ab.p, ac.p] : [ac.p, ab.p]);
  }
  const ref = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = norm(crossV(ref, n)), w = crossV(n, u), neg = n.map(x => -x), k = 1 + capMat * 2;
  for (const { tris } of assemble(segs, u, w)) for (const [a, b, c] of tris) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = crossV(e1, e2), facing = f[0] * n[0] + f[1] * n[1] + f[2] * n[2];
    const P = [a, b, c].map(p => ({ p, c: capColor, n, k })), N = [a, b, c].map(p => ({ p, c: capColor, n: neg, k }));
    if (facing > 0) { out[1].tri(P[0], P[1], P[2]); out[0].tri(N[0], N[2], N[1]); } else { out[0].tri(N[0], N[1], N[2]); out[1].tri(P[0], P[2], P[1]); }
  }
  return out.map(o => o.done());
}

function assemble(segs, u, w) {
  const key = p => p[0].toFixed(5) + ',' + p[1].toFixed(5) + ',' + p[2].toFixed(5), from = new Map();
  for (const s of segs) { const a = key(s[0]); if (a === key(s[1])) continue; if (!from.has(a)) from.set(a, []); from.get(a).push(s); }
  const loops = [];
  for (const list of from.values()) while (list.length) {
    let s = list.pop(); const start = key(s[0]), loop = [s[0]]; let closed = false;
    for (let guard = 0; guard < 20000; guard++) { const k = key(s[1]); if (k === start) { closed = true; break; } loop.push(s[1]); const next = from.get(k); if (!next || !next.length) break; s = next.pop(); }
    if (closed && loop.length > 2) { const flat = loop.map(p => new Vector2(dot(p, u), dot(p, w))); loops.push({ loop, flat, area: ShapeUtils.area(flat) }); }
  }
  if (!loops.length) return [];
  // 同一朝向的是外轮廓，反向且位于其内部的才是孔洞
  const sign = Math.sign(loops.reduce((m, l) => Math.abs(l.area) > Math.abs(m.area) ? l : m).area) || 1;
  const outers = loops.filter(l => l.area * sign > 0).map(l => ({ ...l, holes: [] }));
  for (const h of loops.filter(l => l.area * sign < 0)) { const host = outers.filter(o => inside(h.flat[0], o.flat)).sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0]; if (host) host.holes.push(h); }
  return outers.map(o => { const pts = [o.loop, ...o.holes.map(h => h.loop)].flat(); return { tris: ShapeUtils.triangulateShape(o.flat.slice(), o.holes.map(h => h.flat.slice())).map(f => f.map(i => pts[i])) }; });
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossV = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
function inside(p, poly) { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) r = !r; } return r; }
