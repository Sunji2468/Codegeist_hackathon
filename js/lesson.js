import { PARTS, STEPS, STEP_DUR, TOTAL } from './data.js';
const KEY = 'skillforge.lesson.v1';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
export function loadLesson() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) return { extracted: !!s.extracted, paths: s.paths || {}, published: s.published || null }; } catch {}
  return { extracted: false, paths: {}, published: null };
}
export const saveLesson = l => localStorage.setItem(KEY, JSON.stringify(l));
// Position of a part at progress e (0 = exploded, 1 = assembled).
// A recorded demonstration is replayed with its start and end warped to the exploded and assembled poses,
// so the trainer's movement style is kept while the goal stays correct.
export function partPosition(id, e, path) {
  const { ex, as, via } = PARTS[id];
  if (path && path.length > 1) {
    const n = path.length - 1, f = e * n, i = Math.min(Math.floor(f), n - 1), u = f - i;
    const base = mix(path[i], path[i + 1], u);
    return base.map((v, k) => v + (1 - e) * (ex[k] - path[0][k]) + e * (as[k] - path[n][k]));
  }
  if (via) return e < 0.5 ? mix(ex, via, smooth(e / 0.5)) : mix(via, as, smooth((e - 0.5) / 0.5));
  return mix(ex, as, smooth(e));
}
export const stepAt = time => Math.min(Math.floor(time / STEP_DUR), Math.max(STEPS.length - 1, 0));
// Generalized from the earlier hardcoded `s.part === 'cover'`: whichever step carries a fastener
// count (set by data.js from the document's own fastening instruction) gets the bolt sub-animation
// in its last 40%, regardless of what that part is called in a given document.
export function applyTime(viewer, time, lesson, extra = {}) {
  STEPS.forEach((s, k) => {
    let e = clamp((time - k * STEP_DUR) / STEP_DUR, 0, 1);
    if (s.fastenerCount) e = Math.min(1, e / 0.6);
    viewer.setPart(s.part, partPosition(s.part, e, lesson.paths[s.part]), 0);
  });
  const lastStep = STEPS[STEPS.length - 1];
  if (lastStep && lastStep.fastenerCount) {
    const ec = clamp((time - (STEPS.length - 1) * STEP_DUR) / STEP_DUR, 0, 1);
    viewer.setBolts(ec > 0.6 ? (ec - 0.6) / 0.4 : null);
  } else viewer.setBolts(null);
  const k = stepAt(time), s = STEPS[k], e = s ? clamp((time - k * STEP_DUR) / STEP_DUR, 0, 1) : 0;
  const hl = { ...extra };
  if (s && time < TOTAL) hl[s.part] = 0x14d8c4;
  viewer.setHighlights(hl);
  if (s && time < TOTAL && e > 0 && e < 1) {
    const p = viewer.parts.get(s.part).position, t = PARTS[s.part].as;
    const dir = [t[0] - p.x, t[1] - p.y, t[2] - p.z], len = Math.hypot(...dir);
    if (len > 0.5) viewer.setArrow([p.x, p.y + 1.7, p.z], dir, Math.min(len, 1.8)); else viewer.setArrow(null);
  } else viewer.setArrow(null);
}
export const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
