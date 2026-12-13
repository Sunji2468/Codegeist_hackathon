// Webcam hand tracking with MediaPipe Hand Landmarker (runs locally in the browser).
const CONN = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
import { OneEuro } from './filters.js';
let landmarkerPromise = null;

// Cached per numHands setting, since switching from 1 to 2 hands needs a fresh landmarker instance.
const landmarkerPromises = {};
function getLandmarker(numHands = 1) {
  if (!landmarkerPromises[numHands]) landmarkerPromises[numHands] = (async () => {
    const m = await import('../vendor/mediapipe/vision_bundle.mjs');
    const fs = await m.FilesetResolver.forVisionTasks(new URL('vendor/mediapipe/wasm', location.href).href);
    const model = new URL('vendor/mediapipe/hand_landmarker.task', location.href).href;
    const make = delegate => m.HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numHands });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })().catch(e => { landmarkerPromises[numHands] = null; throw e; });
  return landmarkerPromises[numHands];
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

  // `onFrame(primary, secondary)` is called every detected frame. `primary` is the hand used to manipulate
  // parts (pinch / move / twist), same shape as before. `secondary`, when a second hand is visible and the
  // primary hand is not currently pinching, carries just an x position and velocity so the UI can use an
  // open-hand wave to orbit the camera with the other hand while the first hand holds a part still.
  async start(video, overlay, onFrame, { twoHands = false } = {}) {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    video.srcObject = this.stream; await video.play(); video.hidden = false;
    this.video = video; this.overlay = overlay;
    let lm;
    try { lm = await getLandmarker(twoHands ? 2 : 1); } catch (e) { this.stop(); throw e; }
    this.running = true;
    const ctx = overlay.getContext('2d');
    let lastT = -1, pinching = false, ang = 0, prevSecX = null, prevT = null;
    const fx = new OneEuro(), fy = new OneEuro(), fa = new OneEuro(1.0, 2, 0.5), fsx = new OneEuro(0.6, 2, 0.4);
    const draw = pts => {
      ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 3; ctx.fillStyle = '#ffffff';
      for (const [a, b] of CONN) { ctx.beginPath(); ctx.moveTo(pts[a].x * overlay.width, pts[a].y * overlay.height); ctx.lineTo(pts[b].x * overlay.width, pts[b].y * overlay.height); ctx.stroke(); }
      for (const p of pts) { ctx.beginPath(); ctx.arc(p.x * overlay.width, p.y * overlay.height, 4, 0, 7); ctx.fill(); }
    };
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === lastT) return;
      lastT = video.currentTime;
      overlay.width = video.videoWidth; overlay.height = video.videoHeight;
      const hands = lm.detectForVideo(video, performance.now()).landmarks || [];
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      if (!hands.length) { fx.reset(); fy.reset(); fa.t = null; prevSecX = null; onFrame(null); return; }
      hands.forEach(draw);
      const t = performance.now() / 1000;

      // Pick the primary hand: whichever hand is currently pinching, or was pinching last frame
      // (so a grab is not dropped mid-frame if two hands momentarily both look "open"), else hand 0.
      let idx = 0;
      if (hands.length > 1) {
        const analyses = hands.map(h => analyze(h, pinching));
        idx = analyses.findIndex(a => a.pinch);
        if (idx < 0) idx = pinching ? 0 : 0;
      }
      const pts = hands[idx];
      const a = analyze(pts, pinching); pinching = a.pinch;
      if (fa.t !== null) a.angle = ang + Math.atan2(Math.sin(a.angle - ang), Math.cos(a.angle - ang));
      ang = fa.filter(a.angle, t);
      const primary = { cx: 1 - fx.filter(a.x, t), cy: fy.filter(a.y, t), pinch: a.pinch, gesture: a.gesture, angle: ang };

      // Second hand: only matters when it's a genuinely different hand and the primary hand isn't
      // mid-grab. Its wrist x position (mirrored, like the preview) drives an orbit rate, so moving it
      // left/right -- a wave -- turns the camera, without needing it to pinch anything.
      let secondary = null;
      if (hands.length > 1 && !pinching) {
        const secIdx = idx === 0 ? 1 : 0;
        const secX = 1 - fsx.filter(hands[secIdx][0].x, t);
        const vx = (prevSecX !== null && prevT !== null) ? (secX - prevSecX) / Math.max(t - prevT, 1 / 60) : 0;
        secondary = { x: secX, vx };
        prevSecX = secX; prevT = t;
      } else { prevSecX = null; prevT = null; }

      onFrame(primary, secondary);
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
