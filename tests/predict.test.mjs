import test from 'node:test';
import assert from 'node:assert/strict';
import { Predictor } from '../src/predict.js';

// 模拟：摄像头 50ms + 识别 28ms 延迟，60Hz 显示
function run(pos, { fps = 30, T = 6 } = {}) {
  const p = new Predictor(), q = [], out = []; let next = 0;
  for (let now = 0; now < T; now += 1 / 60) {
    for (; next <= now; next += 1 / fps) q.push({ cap: next, x: pos(next) });
    while (q.length && q[0].cap + 0.078 <= now) { const s = q.shift(); p.sample(s.x, 0, s.cap + 0.05, now); }
    const s = p.step(now, 1 / 60); if (now > 1) out.push({ t: now, x: s.x });
  }
  return out;
}
const lag = (o, pos) => { let best = [1e9]; for (let L = -0.1; L < 0.3; L += 0.002) { const e = o.reduce((a, r) => a + (r.x - pos(r.t - L)) ** 2, 0); if (e < best[0]) best = [e, L]; } return best[1] * 1000; };

for (const fps of [30, 60]) test(`${fps} 帧摄像头：正常挥动时画面滞后不超过 45ms`, () => {
  for (const f of [0.4, 0.8]) { const pos = t => 0.7 * Math.sin(6.2832 * f * t); assert.ok(lag(run(pos, { fps }), pos) <= 45); }
});
test('急停冲过头不超过 20%', () => {
  const e = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, pos = t => { const p = t % 2; return -0.45 + 0.9 * e(p / 0.25) - 0.9 * e((p - 1) / 0.25); };
  assert.ok((Math.max(...run(pos).map(r => r.x)) - 0.45) / 0.9 < 0.2);
});
test('静止时不放大抖动', () => {
  let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  const o = run(() => 0.3 + rnd() * 0.004); assert.ok(Math.max(...o.map(r => Math.abs(r.x - 0.3))) < 0.004);
});
test('丢追踪后滑行会停下', () => {
  const p = new Predictor(); for (let i = 0; i < 6; i++) p.sample(i * 0.05, 0, i / 30, i / 30);
  let x; for (let i = 0; i < 60; i++) x = p.step(0.2 + i / 60, 1 / 60).x; assert.ok(Math.abs(x - 0.25) < 0.02);
});
