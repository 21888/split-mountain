// 手的位置预测（纯逻辑，可单测）：从采样时刻外推到此刻，抵消摄像头、识别、平滑的延迟。
// 摄像头曝光、传输的固有延迟（秒），浏览器量不到，取常见值
export const CAM_LAG = 0.045;
export const TUNE = { maxLead: 0.05, brake: 0.6, rate: 26, fast: 80, velK: 0.7, accK: 0.6, g0: 0.1, g1: 0.5 };
const clamp = (x, y, m) => { const l = Math.hypot(x, y), k = l > m ? m / l : 1; return { x: x * k, y: y * k }; };

export class Predictor {
  constructor() { this.reset(); }
  reset() { this.p = null; this.t = -1; this.seen = -1; this.vel = { x: 0, y: 0 }; this.acc = { x: 0, y: 0 }; this.shown = { x: 0, y: 0 }; this.fresh = true; }
  // 一次识别结果：t 是采样时刻，now 是收到的时刻
  sample(x, y, t, now) {
    const dt = t - this.t;
    if (!this.p || dt > 0.5) { this.vel = { x: 0, y: 0 }; this.acc = { x: 0, y: 0 }; }
    else if (dt > 0.001) {
      const v = clamp((x - this.p.x) / dt, (y - this.p.y) / dt, 9), a = clamp((v.x - this.vel.x) / dt, (v.y - this.vel.y) / dt, 60), { velK, accK } = TUNE;
      this.acc.x += (a.x - this.acc.x) * accK; this.acc.y += (a.y - this.acc.y) * accK;
      this.vel.x += (v.x - this.vel.x) * velK; this.vel.y += (v.y - this.vel.y) * velK;
    }
    this.p = { x, y }; this.t = t; this.seen = now;
  }
  get speed() { return Math.hypot(this.vel.x, this.vel.y); }
  // 每帧调用，返回应该显示的位置
  step(now, dt) {
    if (!this.p) return this.shown;
    const speed = this.speed, rate = TUNE.rate + Math.min(1, speed / 1.2) * TUNE.fast, age = now - this.seen;
    // 固定延迟的补偿设上限；帧间时间照常走，否则两次识别之间手会停住、一顿一顿
    const lead = Math.min(this.seen - this.t + CAM_LAG + 1 / rate, TUNE.maxLead) + Math.min(age, 0.09);
    let k = lead * Math.max(0, 1 - Math.max(0, age - 0.09) * 5); // 丢帧时沿惯性滑一小段
    // 正在减速就少推一些（最多推到停下为止），急停时不冲过头
    if (speed > 0.01) { const brake = Math.min(0, (this.acc.x * this.vel.x + this.acc.y * this.vel.y) / speed); k *= Math.max(0, 1 + brake * lead * TUNE.brake / speed); }
    // 手几乎不动时不外推，免得放大抖动
    const s = Math.max(0, Math.min(1, (speed - TUNE.g0) / (TUNE.g1 - TUNE.g0))); k *= s * s * (3 - 2 * s);
    const f = this.fresh ? 1 : 1 - Math.exp(-dt * rate); this.fresh = false;
    this.shown.x += (this.p.x + this.vel.x * k - this.shown.x) * f; this.shown.y += (this.p.y + this.vel.y * k - this.shown.y) * f;
    return this.shown;
  }
}
