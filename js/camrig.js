// Shared "walk around the build" camera rig: WASD/QE keyboard nudges + view-cube preset buttons.
// Works independently of whatever a drag controller is doing, so the camera is never locked while
// a part is held (that was the main complaint: you couldn't look around mid-assembly).
export function attachCameraRig(viewer, cubeEl, { active = () => true } = {}) {
  const held = new Set();
  const STEP_AZ = 1.6, STEP_POL = 1.1, STEP_PAN = 0.35, STEP_ZOOM = 1.6;    // per second

  window.addEventListener('keydown', e => {
    if (!active() || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const k = e.key.toLowerCase();
    if ('wasdqe'.includes(k) || k.startsWith('arrow')) held.add(k);
  });
  window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  viewer.onTick(dt => {
    if (!active() || !held.size) return;
    if (held.has('a')) viewer.orbit(-STEP_AZ * dt, 0);
    if (held.has('d')) viewer.orbit(STEP_AZ * dt, 0);
    if (held.has('w')) viewer.orbit(0, -STEP_POL * dt);
    if (held.has('s')) viewer.orbit(0, STEP_POL * dt);
    if (held.has('e')) viewer.dolly(1 - STEP_ZOOM * dt * 0.5);     // E zooms in (closer to the build)
    if (held.has('q')) viewer.dolly(1 + STEP_ZOOM * dt * 0.5);     // Q zooms out
  });

  cubeEl?.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) viewer.goTo(b.dataset.go); });
  return { held };
}
