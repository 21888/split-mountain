// 手部追踪在 Worker 里跑，并直接从摄像头轨道取帧，主线程卡顿时也不会漏采样。
let tracker, origin = 0, current = 0, lastT = 0;
const now = () => performance.timeOrigin + performance.now() - origin;
function run(frame, time, id) {
  time = lastT = Math.max(lastT + 0.1, time); // 时间戳必须递增
  const t0 = performance.now(), r = tracker.detectForVideo(frame, time);
  if (id !== undefined) self.postMessage({ type: 'pose', id, points: r.landmarks, world: r.worldLandmarks, sides: r.handedness.map(h => h[0]?.categoryName), time, cost: performance.now() - t0 });
}
async function pump(readable, id) {
  const reader = readable.getReader(); let base = Infinity;
  for (;;) {
    const { done, value } = await reader.read();
    if (id !== current) { value?.close(); return reader.cancel().catch(() => {}); }
    if (done) return self.postMessage({ type: 'ended', id });
    // 用帧自带的时间戳对齐到页面时钟，排队等待的时间也算进去，速度才准
    const t = now(), ts = value.timestamp / 1000; base = Math.min(base + 0.02, t - ts);
    const time = Math.min(t, Math.max(ts + base, t - 80));
    const w = 480, h = Math.round(w * value.displayHeight / value.displayWidth);
    const bmp = await createImageBitmap(value, { resizeWidth: w, resizeHeight: h }); value.close();
    try { run(bmp, time, id); } finally { bmp.close(); }
  }
}
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      origin = data.origin;
      const { HandLandmarker } = await import(data.sdk);
      // GPU 推理约 10ms 一帧，CPU 双手要 70ms 以上；GPU 不可用才退回 CPU
      const make = delegate => HandLandmarker.createFromOptions({ wasmLoaderPath: data.loader, wasmBinaryPath: data.wasm }, {
        baseOptions: { modelAssetPath: new URL('hand_landmarker.task', location.href).href, delegate }, canvas: delegate === 'GPU' ? new OffscreenCanvas(1, 1) : undefined,
        runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.3,
      });
      // 先跑一张空图预热，也借此确认 GPU 真能用
      const warm = t => { if (data.image) { for (let i = 1; i < 4; i++) t.detectForVideo(data.image, i); lastT = 4; return t; } const c = new OffscreenCanvas(480, 360); c.getContext('2d').fillRect(0, 0, 480, 360); const b = c.transferToImageBitmap(); try { t.detectForVideo(b, 0.001); } finally { b.close(); } return t; };
      try { tracker = warm(await make('GPU')); } catch { tracker = warm(await make('CPU')); }
      data.image?.close(); self.postMessage({ type: 'ready' });
    } else if (data.type === 'stop') { if (current === data.id) current = 0; }
    else if (data.type === 'stream') { current = data.id; pump(data.readable, data.id).catch(e => self.postMessage({ type: 'error', id: data.id, message: String(e) })); }
    else try { run(data.frame, data.time, data.id); } finally { data.frame.close(); }
  } catch (e) { self.postMessage({ type: 'error', id: data.id, message: String(e) }); }
};
