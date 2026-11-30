import test from 'node:test';
import assert from 'node:assert/strict';
import { slice, volume } from '../src/slice.js';
import { mountain, island, house, pagoda, gate, hall, pavilion, bridge, tower, stall, boat, stoneLantern, rng } from '../src/shapes.js';

function openEdges(m) {
  const e = new Map(), k = i => [0, 1, 2].map(j => m.pos[i * 3 + j].toFixed(4)).join();
  for (let i = 0; i < m.pos.length / 3; i += 3) for (let j = 0; j < 3; j++) {
    const a = k(i + j), b = k(i + (j + 1) % 3);
    if (a === b) continue;
    e.set(a + '|' + b, (e.get(a + '|' + b) || 0) + 1); e.set(b + '|' + a, (e.get(b + '|' + a) || 0) - 1);
  }
  return [...e.values()].filter(v => v).length;
}
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} vs ${b}`);

test('房屋、塔、牌坊的砖块都是朝外的封闭体', () => {
  for (const set of [house({}), pagoda({}), gate({}), hall({}), pavilion({}), bridge({}), tower({}), stall({}), boat({}), stoneLantern({})]) for (const b of set) {
    assert.ok(volume(b.mesh.pos) > 0); assert.equal(openEdges(b.mesh), 0);
  }
});
test('山被反复切割后体积守恒且保持封闭', () => {
  const r = rng(7), m = mountain({ H: 44, R: 14, seed: 11 });
  assert.ok(volume(m.pos) > 0); assert.equal(openEdges(m), 0);
  const total = volume(m.pos);
  for (let round = 0; round < 12; round++) {
    let parts = [m];
    for (let i = 0; i < 4; i++) {
      const v = [r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...v), n = v.map(x => x / l);
      const d = n[1] * 18 + (r() - 0.5) * 8;
      parts = parts.flatMap(p => slice(p, n, d, [1, 1, 1]) || [p]);
    }
    assert.ok(parts.length > 2);
    close(parts.reduce((s, p) => s + volume(p.pos), 0), total, 0.01);
  }
});
test('切不到时返回 null', () => assert.equal(slice(house({})[0].mesh, [0, 1, 0], 999, [1, 1, 1]), null));
test('浮空岛是封闭体，切开后体积守恒', () => {
  const m = island({ R: 9, depth: 13, top: 2.5, seed: 5 }); assert.equal(openEdges(m), 0); assert.ok(volume(m.pos) > 0);
  const t = performance.now(), parts = slice(m, [0.8, 0.6, 0], 0, [1, 1, 1]); close(parts.reduce((s, p) => s + volume(p.pos), 0), volume(m.pos), 0.01);
  assert.ok(performance.now() - t < 300);
});
