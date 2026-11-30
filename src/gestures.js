// 手势识别（纯逻辑，可单测）。输入为镜像后的画面坐标：x 向右 0..aspect，y 向下 0..1。
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 用关节夹角判断卷曲：侧掌、远近都不受影响
export function fingersUp(w) {
  let n = 0;
  for (const m of [5, 9, 13, 17]) {
    const v = (a, b) => { const x = w[b].x - w[a].x, y = w[b].y - w[a].y, z = (w[b].z || 0) - (w[a].z || 0), l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    const a = v(m, m + 1), b = v(m + 1, m + 2), c = v(m + 2, m + 3), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    if (dot(a, b) + dot(b, c) > 0.85) n++;
  }
  return n;
}

// +1 右手，-1 左手：先看手指往掌心的弯向，伸得太直看不出时用模型标签
export function handSide({ world: w, side }) {
  if (!w) return side ? (side === 'Right' ? 1 : -1) : 0;
  const s = (a, b) => [w[a].x - w[b].x, w[a].y - w[b].y, (w[b].z || 0) - (w[a].z || 0)];
  const f = s(0, 9), q = s(17, 5), n = [f[1] * q[2] - f[2] * q[1], f[2] * q[0] - f[0] * q[2], f[0] * q[1] - f[1] * q[0]], l = Math.hypot(...n) || 1, size = Math.hypot(...f) || 1;
  let c = 0; for (const [a, b] of [[2, 4], [5, 8], [9, 12], [13, 16], [17, 20]]) { const v = s(a, b); c += (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / l / size; }
  return Math.abs(c) > 0.7 ? (c < 0 ? 1 : -1) : side === 'Right' ? 1 : side === 'Left' ? -1 : 0;
}

export const CFG = {
  slashSpeed: 0.85,   // 进入挥砍的速度（画面高度/秒，已按手的大小归一）
  slashPath: 0.17,    // 挥出多远就出刀
  rearm: 0.55,        // 速度降到这里，或方向转过约 75°，就能接下一刀
  minGap: 0.13,       // 两刀最短间隔（秒）
  throwSpeed: 1.35, chargeTime: 0.95, still: 0.22, restoreTime: 1.1, lost: 0.28, fistHold: 0.11,
  violetAt: 0.7, violetTime: 0.8, // 握满多少秒开始变紫、再用多少秒变完
};
// 握了 held 秒时紫到什么程度：0 青，1 全紫
export const violetOf = held => { const k = Math.max(0, Math.min(1, (held - CFG.violetAt) / CFG.violetTime)); return k * k * (3 - 2 * k); };

const palmOf = ({ points: P }) => ({ x: (P[0].x + P[5].x + P[9].x + P[17].x) / 4, y: (P[0].y + P[5].y + P[9].y + P[17].y) / 4 });

export class GestureEngine {
  constructor() { this.hands = []; this.ghost = null; this.restore = 0; this.restoreLock = 0; }

  // hands: [{ points: 21 个画面坐标, world: 21 个世界坐标, side }]；t 为秒
  update(input, t) {
    input = this._real(input, t);
    const events = [], free = [...this.hands], lone = input.length === 1 && free.length === 1;
    for (const raw of input) {
      const palm = palmOf(raw);
      // 用预测位置认手，挥得快也不会认成另一只
      const guess = h => ({ x: h.palm.x + h.vel.x * Math.min(0.12, t - h.t), y: h.palm.y + h.vel.y * Math.min(0.12, t - h.t) });
      let h = free.sort((a, b) => d2(guess(a), palm) - d2(guess(b), palm))[0];
      // 画面里前后都只有一只手，跳得远也是同一只（左右明显不同才算换手）
      const same = lone && h && t - h.t < CFG.lost && d2(h.palm, palm) < 1.2 && !(Math.abs(h.side) > 4 && handSide(raw) * h.side < 0);
      if (h && (same || d2(guess(h), palm) < 0.6)) free.splice(free.indexOf(h), 1);
      else { h = { palm, tip: null, t, speed: 0, vel: { x: 0, y: 0 }, fist: false, want: 0, charge: 0, violet: 0, fastAt: -9, trail: [], cool: 0, armed: true, fired: -9, side: 0, scale: 1 }; this.hands.push(h); }
      this._hand(h, raw, palm, t, events);
    }
    for (const h of free) if (t - h.t > CFG.lost) { this._lost(h, t, events); this.hands.splice(this.hands.indexOf(h), 1); }
    this._restore(input.length, t, events);
    return events;
  }

  // 去掉假手：同一只手被识别两次；或手快速挥走后，识别器还停在原处的残影
  _real(input, t) {
    if (input.length < 2) { if (this.ghost && t > this.ghost.until) this.ghost = null; return input; }
    const list = input.map(raw => ({ raw, palm: palmOf(raw), size: d2(raw.points[0], raw.points[9]) }));
    const [a, b] = list;
    if (d2(a.palm, b.palm) < Math.max(a.size, b.size) * 0.6) return [a.raw];
    const h = this.hands.length === 1 ? this.hands[0] : null;
    if (h && !this.ghost && t - h.fastAt < 0.35) {
      const near = list.slice().sort((p, q) => d2(p.palm, h.palm) - d2(q.palm, h.palm))[0], other = near === a ? b : a;
      // 刚快速挥过，原处却留着一只几乎不动的手，同时别处冒出一只同侧的手：原处那只是残影
      const opposite = near.raw.side && other.raw.side && near.raw.side !== other.raw.side;
      if (!opposite && d2(near.palm, h.palm) < 0.06) this.ghost = { ...near.palm, until: t };
    }
    if (this.ghost && t <= this.ghost.until + 0.3) {
      const g = list.slice().sort((p, q) => d2(p.palm, this.ghost) - d2(q.palm, this.ghost))[0];
      if (d2(g.palm, this.ghost) < 0.1) { this.ghost.until = t; return input.filter(r => r !== g.raw); }
    }
    this.ghost = null;
    return input;
  }

  _hand(h, raw, palm, t, events) {
    const dt = t - h.t, P = raw.points, size = d2(P[0], P[9]) + d2(P[5], P[17]) * 0.5;
    const want = Math.max(0.75, Math.min(2.4, 0.22 / Math.max(size, 0.05))); h.scale += (want - h.scale) * 0.15;
    h.side = Math.max(-8, Math.min(8, h.side + handSide(raw)));
    // 挥砍点取掌心偏指尖，抖腕也算
    const mid = { x: palm.x * 0.7 + P[12].x * 0.3, y: palm.y * 0.7 + P[12].y * 0.3 }, from = h.blade && { ...h.blade, t: h.t };
    if (dt > 0.001 && h.blade) {
      h.vel = { x: (palm.x - h.palm.x) / dt, y: (palm.y - h.palm.y) / dt };
      h.speed = Math.hypot(mid.x - h.blade.x, mid.y - h.blade.y) / dt * h.scale;
    }
    if (h.speed > 1.2) h.fastAt = t;
    const gap = dt > 0.075; h.palm = palm; h.blade = mid; h.t = t; h.points = P; h.world = raw.world || P;
    const up = h.up = fingersUp(h.world);
    // 快速挥动时姿态不可信，保持原姿态；慢下来并稳定一小段时间才切换
    const fist = up <= 1 ? true : up >= 3 ? false : h.fist;
    if (fist !== h.fist && h.speed < 1.5) { h.want ||= t; if (t - h.want >= (fist ? CFG.fistHold : 0.05)) { this._setFist(h, fist, t, events); h.want = 0; } } else h.want = 0;

    if (h.fist) {
      h.charge = Math.min(1, Math.max(0, (t - h.fistAt) / CFG.chargeTime)); h.violet = violetOf(t - h.fistAt);
      if (h.charge > 0.18) { h.trail = []; if (h.speed > CFG.throwSpeed) this._throw(h, t, events); return; }
    } else h.charge = h.violet = 0;
    if (t < h.cool) { h.trail = []; h.swing = false; return; }
    if (gap && from && d2(from, mid) * h.scale > 0.2 && h.speed > 0.7) { // 丢了几帧，用两端补算
      h.trail = [h.trail[0] || from, { ...mid, t }]; this._try(h, t, events); return;
    }
    this._swing(h, mid, from, t, events);
  }
  _setFist(h, fist, t, events) {
    if (fist) { h.fist = true; h.fistAt = t; h.trail = []; }
    else { if (h.charge > 0.18) { this._throw(h, t, events); h.cool = Math.max(h.cool, t + 0.3); } h.fist = false; h.charge = h.violet = 0; }
  }
  _throw(h, t, events) {
    events.push({ type: 'throw', at: { ...h.palm }, vel: { ...h.vel }, power: Math.max(0.25, h.charge), violet: h.violet });
    h.fistAt = t + 0.25; h.charge = h.violet = 0; h.cool = t + 0.4;
  }
  _swing(h, mid, from, t, events) {
    const tr = h.trail, dir = from && { x: mid.x - from.x, y: mid.y - from.y };
    if (!h.armed) {
      const l = dir ? Math.hypot(dir.x, dir.y) : 0, turn = l > 0.004 && (dir.x * h.dir.x + dir.y * h.dir.y) / l < 0.26;
      if (h.speed < CFG.rearm || turn) { h.armed = true; h.trail = []; }
    }
    h.swing = h.speed > CFG.slashSpeed * 0.8;
    if (h.speed > CFG.slashSpeed) {
      // 中途折返：以折返点为新起点
      if (tr.length > 1) { const a = tr[tr.length - 2], b = tr[tr.length - 1]; if ((b.x - a.x) * dir.x + (b.y - a.y) * dir.y < 0) h.trail = [b]; }
      if (!h.trail.length && from) h.trail.push(from);
      h.trail.push({ ...mid, t });
      while (h.trail.length > 2 && t - h.trail[0].t > 0.32) h.trail.shift();
      this._try(h, t, events);
    } else { if (h.trail.length) { h.trail.push({ ...mid, t }); this._try(h, t, events); } h.trail = []; }
  }
  _try(h, t, events) {
    const tr = h.trail; if (tr.length < 2 || !h.armed || t - h.fired < CFG.minGap) return;
    const a = tr[0], b = tr[tr.length - 1], chord = d2(a, b);
    let len = 0; for (let i = 1; i < tr.length; i++) len += d2(tr[i - 1], tr[i]);
    if (chord * h.scale < CFG.slashPath || chord / len < 0.72) return;
    events.push({ type: 'slash', from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, speed: chord / Math.max(0.03, b.t - a.t) });
    h.trail = []; h.armed = false; h.fired = t; h.dir = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
  }
  _lost(h, t, events) {
    if (h.fist && h.charge > 0.18) { if (h.speed > CFG.throwSpeed * 0.7) this._throw(h, t, events); }
    else if (h.trail.length) this._try(h, t, events);
  }
  _restore(count, t, events) {
    const ok = count === 2 && this.hands.length === 2 && this.hands.every(h => !h.fist && h.up >= 3 && h.speed < 0.45);
    const dt = Math.max(0, Math.min(0.1, t - (this.lastT ?? t))); this.lastT = t;
    if (!ok) { this.restore = Math.max(0, this.restore - dt * 3); if (count < 2) this.restoreLock = 0; return; }
    if (this.restoreLock) return;
    this.restore += dt / CFG.restoreTime;
    if (this.restore >= 1) { this.restore = 0; this.restoreLock = 1; events.push({ type: 'restore' }); }
  }
}
