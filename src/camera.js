import sdk from '@mediapipe/tasks-vision?url';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';

const abs = u => new URL(u, document.baseURI).href;
export function explain(e) {
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return '没有摄像头权限。请在地址栏允许访问，或先用鼠标玩。';
  if (e?.name === 'NotFoundError') return '没找到摄像头，先用鼠标玩吧。';
  if (e?.name === 'NotReadableError') return '摄像头正被其他程序占用，关掉后再试。';
  return e?.message || '手势识别没能启动，先用鼠标玩吧。';
}

// 手势识别 Worker：页面一打开就加载并预热，开关摄像头时反复使用
let engine, session = 0;
export function preload(snapshot) {
  return engine ||= (async () => {
    const worker = new Worker(new URL(import.meta.env.BASE_URL + 'hand/track.js', document.baseURI), { type: 'module' });
    try {
      // 用一张手的图预热，第一次举手时不用再等模型编译；图没做出来也不影响使用
      const image = await Promise.resolve(snapshot?.()).catch(() => null);
      await new Promise((ok, no) => {
        const timer = setTimeout(() => no(new Error('手势模型加载超时，请刷新重试。')), 30000), end = (f, v) => { clearTimeout(timer); f(v); };
        worker.onmessage = ({ data }) => { if (data.type === 'ready') end(ok); else if (data.type === 'error') end(no, new Error(data.message)); };
        worker.onerror = e => end(no, new Error(e.message || '手势模型加载失败'));
        worker.postMessage({ type: 'init', origin: performance.timeOrigin, sdk: abs(sdk), loader: abs(loader), wasm: abs(wasm), image: image || null }, image ? [image] : []);
      });
      // 空闲时若 Worker 出错，下次开启重新加载
      worker.onmessage = null; worker.onerror = () => { worker.terminate(); engine = null; };
      return worker;
    } catch (e) { worker.terminate(); engine = null; throw e; }
  })();
}

export async function startCamera({ onPose, onError, stream }) {
  const id = ++session; let worker, raf, dead = false, track;
  const stop = () => {
    if (dead) return; dead = true; cancelAnimationFrame(raf);
    stream?.getTracks().forEach(t => t.stop()); track?.stop();
    if (worker) { worker.postMessage({ type: 'stop', id }); worker.removeEventListener('message', onMessage); worker.removeEventListener('error', onCrash); }
  };
  // 识别本身坏了就丢掉这个 Worker，下次重新加载
  const fail = (m, broken) => { if (dead) return; stop(); if (broken) { worker.terminate(); engine = null; } onError(m); };
  const onCrash = () => fail('手势识别中断了，可重新开启。', true);
  let busy = false, last = -1, video;
  const onMessage = ({ data }) => {
    if (data.id !== id) return;
    busy = false;
    if (data.type === 'ended') return fail('摄像头已断开，可重新开启。');
    if (data.type === 'error') return onCrash();
    const aspect = video.videoWidth / video.videoHeight;
    onPose(data.points.map((p, i) => ({ points: p.map(q => ({ x: (1 - q.x) * aspect, y: q.y, z: q.z * aspect })), world: data.world[i], side: data.sides[i] })), data.time / 1000, aspect, data.cost);
  };
  try {
    if (!stream && !navigator.mediaDevices?.getUserMedia) throw new Error('摄像头需要 HTTPS 或 localhost 访问。');
    // 开摄像头和等模型同时进行
    const loading = preload(); loading.catch(() => {});
    stream ||= await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } });
    video = document.createElement('video');
    video.playsInline = video.muted = true; video.srcObject = stream;
    [worker] = await Promise.all([loading, video.play()]);
    worker.addEventListener('message', onMessage); worker.addEventListener('error', onCrash);
    stream.getVideoTracks()[0]?.addEventListener('ended', () => fail('摄像头已断开，可重新开启。'));
    // Chrome：视频轨道直接交给 Worker；其他浏览器退回逐帧抓取
    if ('MediaStreamTrackProcessor' in window) {
      track = stream.getVideoTracks()[0].clone();
      const { readable } = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 });
      worker.postMessage({ type: 'stream', id, readable }, [readable]);
      return { video, stop };
    }
    const grab = async () => {
      if (dead) return;
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(grab); else raf = requestAnimationFrame(grab);
      if (busy || video.readyState < 2 || video.currentTime === last) return;
      busy = true; last = video.currentTime;
      try { const frame = await createImageBitmap(video); if (dead) return frame.close(); worker.postMessage({ type: 'frame', id, frame, time: performance.now() }, [frame]); } catch { busy = false; }
    };
    grab();
    return { video, stop };
  } catch (e) { stop(); throw e; }
}
