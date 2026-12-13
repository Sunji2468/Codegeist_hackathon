// Webcam hand tracking with MediaPipe Hand Landmarker (runs locally in the browser).
const CONN = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
import { OneEuro } from './filters.js';
let landmarkerPromise = null;

function getLandmarker() {
  if (!landmarkerPromise) landmarkerPromise = (async () => {
    const m = await import('../vendor/mediapipe/vision_bundle.mjs');
    const fs = await m.FilesetResolver.forVisionTasks(new URL('vendor/mediapipe/wasm', location.href).href);
    const model = new URL('vendor/mediapipe/hand_landmarker.task', location.href).href;
    const make = delegate => m.HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numHands: 1 });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })().catch(e => { landmarkerPromise = null; throw e; });
  return landmarkerPromise;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Classifies one frame of 21 landmarks. Pure function so it can be unit tested.
export function analyze(pts, wasPinching = false) {
  const size = dist(pts[0], pts[9]) || 1, ratio = dist(pts[4], pts[8]) / size;
  const pinch = wasPinching ? ratio < 0.5 : ratio < 0.32;               // hysteresis stops flicker at the threshold
  const ext = (tip, pip) => dist(pts[tip], pts[0]) > dist(pts[pip], pts[0]) * 1.08;
  const [i, m, r, p] = [ext(8, 6), ext(12, 10), ext(16, 14), ext(20, 18)];
  const gesture = pinch ? 'pinch' : (i && !m && !r && !p) ? 'point' : (i && m && r && p) ? 'open' : 'other';
  return {
    pinch, gesture, ratio,
    x: pinch ? (pts[4].x + pts[8].x) / 2 : pts[8].x,
    y: pinch ? (pts[4].y + pts[8].y) / 2 : pts[8].y,
    angle: Math.atan2(pts[9].y - pts[0].y, -(pts[9].x - pts[0].x)),     // wrist direction, mirrored like the preview
  };
}

export class HandTracker {
  constructor() { this.running = false; this.stream = null; this.raf = 0; this.video = null; this.overlay = null; }

  async start(video, overlay, onFrame) {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    video.srcObject = this.stream; await video.play(); video.hidden = false;
    this.video = video; this.overlay = overlay;
    let lm;
    try { lm = await getLandmarker(); } catch (e) { this.stop(); throw e; }
    this.running = true;
    const ctx = overlay.getContext('2d');
    let lastT = -1, pinching = false, ang = 0;
    const fx = new OneEuro(), fy = new OneEuro(), fa = new OneEuro(1.0, 2, 0.5);
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === lastT) return;
      lastT = video.currentTime;
      overlay.width = video.videoWidth; overlay.height = video.videoHeight;
      const pts = lm.detectForVideo(video, performance.now()).landmarks?.[0];
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      if (!pts) { fx.reset(); fy.reset(); fa.t = null; onFrame(null); return; }
      ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 3; ctx.fillStyle = '#ffffff';
      for (const [a, b] of CONN) { ctx.beginPath(); ctx.moveTo(pts[a].x * overlay.width, pts[a].y * overlay.height); ctx.lineTo(pts[b].x * overlay.width, pts[b].y * overlay.height); ctx.stroke(); }
      for (const p of pts) { ctx.beginPath(); ctx.arc(p.x * overlay.width, p.y * overlay.height, 4, 0, 7); ctx.fill(); }
      const a = analyze(pts, pinching); pinching = a.pinch;
      const t = performance.now() / 1000;
      // Unwrap the angle so the filter never sees a jump at +/-PI
      if (fa.t !== null) a.angle = ang + Math.atan2(Math.sin(a.angle - ang), Math.cos(a.angle - ang));
      ang = fa.filter(a.angle, t);
      onFrame({ cx: 1 - fx.filter(a.x, t), cy: fy.filter(a.y, t), pinch: a.pinch, gesture: a.gesture, angle: ang });
    };
    loop();
  }

  stop() {
    this.running = false; cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    if (this.video) { this.video.srcObject = null; this.video.hidden = true; }
    this.overlay?.getContext('2d').clearRect(0, 0, this.overlay.width, this.overlay.height);
  }
}

// For tests: run the landmarker on a still image
export async function detectOnImage(img) { const lm = await getLandmarker(); return lm.detectForVideo(img, performance.now()).landmarks?.[0]; }
