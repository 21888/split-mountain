// 全部音效实时合成，没有音频文件。
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new AudioContext();
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.8 : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
    this.out.connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const rev = c.createBuffer(2, c.sampleRate * 2.8, c.sampleRate);
    for (let k = 0; k < 2; k++) { const r = rev.getChannelData(k); for (let i = 0; i < r.length; i++) r[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / r.length, 2.6); }
    this.rev = c.createConvolver(); this.rev.buffer = rev; const rg = c.createGain(); rg.gain.value = 0.35; this.rev.connect(rg).connect(this.out);
    // 风
    const w = this._src(true), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.6; g.gain.value = 0.035; lfo.frequency.value = 0.11; lg.gain.value = 0.018;
    w.connect(f).connect(g).connect(this.out); lfo.connect(lg).connect(g.gain); lfo.start(); w.start();
    this.pluckLoop();
  }
  toggle() { this.on = !this.on; if (this.out) this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.05); return this.on; }
  _src(loop) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = !!loop; return s; }
  _env(g, peak, a, d, t) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _noise(type, f0, f1, peak, a, d, delay = 0, q = 0.8, wet = true) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, s = this._src(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    this._env(g, peak, a, d, t); s.connect(f).connect(g); g.connect(this.out); if (wet) g.connect(this.rev);
    s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }
  _tone(type, f0, f1, peak, a, d, delay = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    this._env(g, peak, a, d, t); o.connect(g); g.connect(this.out); g.connect(this.rev); o.start(t); o.stop(t + a + d + 0.05);
  }
  pluck(freq, vol = 0.12, delay = 0) {
    if (!this.ctx) return; const c = this.ctx, n = Math.round(c.sampleRate / freq), len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    for (let i = n; i < len; i++) d[i] = (d[i - n] + d[i - n + 1]) * 0.4985;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(this.out); g.connect(this.rev); s.start(c.currentTime + delay);
  }
  pluckLoop() {
    const scale = [146.8, 164.8, 196, 220, 261.6, 293.7, 329.6, 392];
    const next = () => { if (!document.hidden && this.on) { let i = Math.floor(Math.random() * 8); this.pluck(scale[i], 0.07); if (Math.random() < 0.4) this.pluck(scale[(i + 2) % 8], 0.05, 0.28); } setTimeout(next, 2200 + Math.random() * 3200); };
    setTimeout(next, 1200);
  }
  whoosh() { this._noise('bandpass', 700, 5200, 0.55, 0.05, 0.28, 0, 1.2); this._tone('sine', 1900, 2600, 0.06, 0.005, 0.9); }
  cleave() { this._noise('lowpass', 2600, 60, 1.1, 0.005, 2.1); this._tone('sine', 120, 28, 0.9, 0.005, 1.5); this._noise('bandpass', 260, 90, 0.5, 0.4, 3.4, 0.3, 0.5); for (let i = 0; i < 4; i++) this._noise('highpass', 1400, 600, 0.16, 0.002, 0.1, 0.1 + Math.random() * 0.5); }
  boom(p) { this._noise('lowpass', 4200, 45, 1 + p * 0.5, 0.003, 1.2 + p * 1.2); this._tone('sine', 150, 24, 1.1, 0.003, 1.1 + p); for (let i = 0; i < 9; i++) this._noise('bandpass', 700 + Math.random() * 1800, 400, 0.12, 0.002, 0.08, 0.25 + Math.random() * 1.1); }
  thud(p) { const n = this.ctx?.currentTime || 0; if (n - (this.lastThud || 0) < 0.12) return; this.lastThud = n; this._noise('lowpass', 500, 50, 0.7 * p, 0.005, 0.8); this._tone('sine', 70, 26, 0.7 * p, 0.005, 0.7); }
  launch() { this._noise('bandpass', 500, 2400, 0.3, 0.02, 0.35); this._tone('triangle', 330, 880, 0.14, 0.01, 0.35); }
  restore() { [196, 220, 261.6, 293.7, 329.6, 392, 440, 523.2].forEach((f, i) => this.pluck(f, 0.16, i * 0.13)); this._noise('bandpass', 300, 1800, 0.25, 1.4, 0.6); }
  charge(v) {
    if (!this.ctx) return;
    if (!this.hum) { const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o2.type = 'triangle'; g.gain.value = 0; o.connect(g); o2.connect(g); g.connect(this.out); o.start(); o2.start(); this.hum = { o, o2, g }; }
    const t = this.ctx.currentTime; this.hum.g.gain.setTargetAtTime(v > 0 ? 0.02 + v * 0.06 : 0, t, 0.06);
    this.hum.o.frequency.setTargetAtTime(90 + v * 130, t, 0.05); this.hum.o2.frequency.setTargetAtTime(181 + v * 262, t, 0.05);
  }
}
