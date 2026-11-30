import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureEngine } from '../src/gestures.js';

function hand(x, y, open) {
  const p = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  p[0] = { x, y: y + 0.1, z: 0 };
  [5, 9, 13, 17].forEach((b, i) => {
    const fx = x + (i - 1.5) * 0.03;
    p[b] = { x: fx, y: y - 0.04, z: 0 }; p[b + 1] = { x: fx, y: y - 0.09, z: 0 };
    p[b + 2] = { x: fx, y: y - (open ? 0.13 : 0.06), z: 0 }; p[b + 3] = { x: fx, y: y - (open ? 0.17 : 0.02), z: 0 };
  });
  return { points: p, world: p };
}
const run = (frames, fps = 30) => { const g = new GestureEngine(), ev = []; frames.forEach((f, i) => ev.push(...g.update(f, 1 + i / fps))); return ev; };
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('张手快速下劈 = 一次劈砍，方向正确', () => {
  const ev = run([...rep(10, () => [hand(0.6, 0.2, true)]), ...rep(8, i => [hand(0.6 + i * 0.01, 0.2 + i * 0.07, true)]), ...rep(10, () => [hand(0.68, 0.72, true)])]);
  assert.equal(ev.filter(e => e.type === 'slash').length, 1); assert.equal(ev.length, 1);
  assert.ok(ev[0].to.y > ev[0].from.y + 0.15);
});
test('慢慢移动不触发任何动作', () => assert.deepEqual(run(rep(90, i => [hand(0.3 + i * 0.006, 0.5, true)])), []));
test('握拳聚气后快速挥出 = 一次光波', () => {
  const ev = run([...rep(30, () => [hand(0.5, 0.5, false)]), ...rep(6, i => [hand(0.5 + i * 0.07, 0.5 - i * 0.03, false)]), ...rep(12, () => [hand(0.9, 0.33, true)])]);
  assert.equal(ev.length, 1); assert.equal(ev[0].type, 'throw'); assert.ok(ev[0].power > 0.6 && ev[0].vel.x > 0);
});
test('握拳聚气后张开 = 一次光波，不误触劈砍', () => {
  const ev = run([...rep(20, () => [hand(0.5, 0.5, false)]), ...rep(15, () => [hand(0.5, 0.5, true)])]);
  assert.deepEqual(ev.map(e => e.type), ['throw']);
});
test('挥劈途中丢失追踪仍算一刀', () => {
  const ev = run([...rep(6, () => [hand(0.4, 0.3, true)]), ...rep(4, i => [hand(0.4 + i * 0.08, 0.3 + i * 0.02, true)]), ...rep(12, () => [])]);
  assert.deepEqual(ev.map(e => e.type), ['slash']);
});
test('双掌静举只复原一次', () => {
  const ev = run(rep(120, () => [hand(0.3, 0.5, true), hand(1.0, 0.5, true)]));
  assert.deepEqual(ev.map(e => e.type), ['restore']);
});
test('挥劈中间丢几帧再捕获，仍只算一刀', () => {
  const ev = run([...rep(8, () => [hand(0.6, 0.25, true)]), [hand(0.6, 0.27, true)], [], [], [], [], [hand(0.62, 0.55, true)], ...rep(12, () => [hand(0.62, 0.56, true)])]);
  assert.deepEqual(ev.map(e => e.type), ['slash']);
});
test('抖动的静止手不触发', () => assert.deepEqual(run(rep(120, i => [hand(0.5 + Math.sin(i * 2.3) * 0.006, 0.5 + Math.cos(i * 1.7) * 0.006, true)])), []));
test('来回连砍：每一下都出刀', () => {
  const f = []; for (let i = 0; i < 6; i++) f.push(...rep(8, k => [hand(0.6, (i % 2 ? 0.68 - k * 0.055 : 0.3 + k * 0.055), true)]));
  assert.equal(run([...rep(6, () => [hand(0.6, 0.3, true)]), ...f]).filter(e => e.type === 'slash').length, 6);
});
test('一次长挥不会拆成多刀', () => {
  const ev = run([...rep(6, () => [hand(0.2, 0.5, true)]), ...rep(12, i => [hand(0.2 + i * 0.08, 0.5, true)]), ...rep(8, () => [hand(1.08, 0.5, true)])]);
  assert.deepEqual(ev.map(e => e.type), ['slash']);
});
test('离镜头远、手小，也能劈', () => {
  const far = y => { const h = hand(0.6, y, true); h.points = h.points.map(p => ({ x: 0.6 + (p.x - 0.6) * 0.5, y: y + (p.y - y) * 0.5, z: 0 })); h.world = h.points; return h; };
  const ev = run([...rep(20, () => [far(0.4)]), ...rep(6, i => [far(0.4 + i * 0.026)]), ...rep(6, () => [far(0.54)])]);
  assert.deepEqual(ev.map(e => e.type), ['slash']);
});
test('60 帧摄像头下同样稳定', () => {
  const ev = run([...rep(12, () => [hand(0.6, 0.2, true)]), ...rep(16, i => [hand(0.6, 0.2 + i * 0.035, true)]), ...rep(20, () => [hand(0.6, 0.73, true)])], 60);
  assert.deepEqual(ev.map(e => e.type), ['slash']);
});
