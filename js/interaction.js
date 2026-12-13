import * as THREE from '../vendor/three/three.module.js';

// Pointer-style dragging of parts. The same controller is driven by the mouse and by hand gestures.
export function attachDrag(viewer, { canDrag = () => true, onTap, onGrab, onMove, onRelease, onCancel, onHover, onPress, constrain } = {}) {
  const el = viewer.renderer.domElement;
  const plane = new THREE.Plane(), hit = new THREE.Vector3(), offset = new THREE.Vector3(), dir = new THREE.Vector3();
  let grabbed = null;
  const ndcOf = e => { const r = el.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) }; };

  // `tolerance` (NDC units) lets a hand grab a part it is near but not exactly over.
  function down(ndc, { tolerance = 0 } = {}) {
    if (onPress?.(ndc, tolerance)) return false;                 // e.g. a bolt was pressed
    let p = viewer.pick(ndc), near = false;
    if (!p && tolerance) { const id = viewer.pickNear(ndc, tolerance, canDrag); if (id) { p = { id }; near = true; } }
    if (!p) return false;
    if (!canDrag(p.id)) { onTap?.(p.id); return false; }
    const g = viewer.parts.get(p.id);
    // Parts live in the z = 0 plane, so the pointer maps directly to a spot on the assembly axis plane.
    viewer.camera.getWorldDirection(dir);
    if (Math.abs(dir.z) > 0.35) plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), g.position);
    else plane.setFromNormalAndCoplanarPoint(dir, g.position);
    offset.set(0, 0, 0);
    if (!near && viewer.ray(ndc).intersectPlane(plane, hit)) offset.copy(g.position).sub(hit);
    grabbed = p.id; onGrab?.(p.id);
    return true;
  }
  function move(ndc, { tolerance = 0 } = {}) {
    if (grabbed) {
      if (viewer.ray(ndc).intersectPlane(plane, hit)) { hit.add(offset); if (constrain) constrain(grabbed, hit); viewer.setPart(grabbed, hit); onMove?.(grabbed, hit); }
    } else {
      const p = viewer.pick(ndc); const id = p ? p.id : (tolerance ? viewer.pickNear(ndc, tolerance, canDrag) : null);
      onHover?.(id); el.style.cursor = id ? 'grab' : '';
    }
  }
  function up() {
    if (!grabbed) return;
    const id = grabbed; grabbed = null;
    onRelease?.(id, viewer.parts.get(id).position.clone());
  }
  // Release without trying to place (used when tracking is lost for too long)
  function cancel() {
    if (!grabbed) return;
    const id = grabbed; grabbed = null; onCancel?.(id);
  }

  // Left button (or a touch) manipulates a part; the right button and the middle button are reserved for
  // OrbitControls so the camera can always be orbited and panned, even while a part is held.
  // `up` only reacts to the button that actually started the grab (button 0 / touch), so right-button
  // and middle-button pointerup events used to orbit/pan the camera don't accidentally drop a held part.
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    if (down(ndcOf(e))) { try { el.setPointerCapture(e.pointerId); } catch {} e.stopImmediatePropagation(); }
  }, { capture: true });
  el.addEventListener('pointermove', e => move(ndcOf(e)));
  window.addEventListener('pointerup', e => { if (e.button === 0 || e.pointerType === 'touch') up(); });
  window.addEventListener('pointercancel', e => { if (e.button === 0 || e.pointerType === 'touch') up(); });
  el.addEventListener('contextmenu', e => e.preventDefault());

  return { down, move, up, cancel, get grabbed() { return grabbed; } };
}

// Converts hand-tracking frames into down/move/up calls.
// Pinch = grab, open hand = release, wrist twist = rotate. If tracking drops, the held part is frozen for
// `graceMs`; if the hand comes back still pinching, the grab resumes, otherwise the part is let go in place.
//
// Rotation is accumulated frame-to-frame (each step unwrapped against the previous angle, not against a
// fixed angle captured at grab time), so a wrist twist of more than 180 degrees keeps growing smoothly
// instead of snapping backward once it crosses the +/-pi boundary. `onTwist` receives the running total
// for the current grab (dead zone applied once, at the start, not re-subtracted every frame).
// `onOrbit` receives a signed angular speed (radians/second) from a second hand waving left/right in
// front of the camera. It is only invoked while the first hand is not pinching, so waving to look
// around never fights with a part that is being carried.
export function handPointer(drag, { cursorEl, chipEl, onTwist, onOrbit, nameOf = x => x, graceMs = 800, tolerance = 0.16, waveGain = 2.2, waveDead = 0.15, now = () => performance.now() }) {
  let pinching = false, prevAngle = 0, accum = 0, lostAt = null;
  const DEAD = 0.15;                                   // radians of wrist movement ignored (hand tremor) before rotation starts
  return (f, sec) => {
    if (!f) {
      if (!pinching) { cursorEl.hidden = true; chipEl.textContent = 'No hand detected'; return; }
      if (lostAt === null) lostAt = now();
      if (now() - lostAt < graceMs) { chipEl.textContent = 'Tracking lost · holding part…'; return; }
      pinching = false; lostAt = null; drag.cancel(); cursorEl.hidden = true;
      chipEl.textContent = 'Tracking lost · part left in place'; return;
    }
    lostAt = null;
    cursorEl.hidden = false; cursorEl.style.left = f.cx * 100 + '%'; cursorEl.style.top = f.cy * 100 + '%';
    cursorEl.classList.toggle('pinch', f.pinch);
    const ndc = { x: f.cx * 2 - 1, y: -(f.cy * 2 - 1) };
    if (f.pinch && !pinching) { pinching = true; prevAngle = f.angle; accum = 0; drag.down(ndc, { tolerance }); }
    else if (f.pinch) {
      drag.move(ndc);
      if (drag.grabbed) {
        const step = Math.atan2(Math.sin(f.angle - prevAngle), Math.cos(f.angle - prevAngle));
        prevAngle = f.angle;
        // Dead zone: ignore tremor until the total exceeds it, then let the full rotation through
        // (no re-subtracting DEAD on every frame, which would otherwise shrink every single step).
        accum += step;
        onTwist?.(drag.grabbed, Math.abs(accum) < DEAD ? 0 : accum - Math.sign(accum) * DEAD);
      }
    } else if (pinching) { pinching = false; drag.up(); }
    else drag.move(ndc, { tolerance });

    let waving = false;
    if (sec && !f.pinch) {
      const v = Math.abs(sec.vx) < waveDead ? 0 : sec.vx - Math.sign(sec.vx) * waveDead;
      if (v !== 0) { onOrbit?.(-v * waveGain); waving = true; }
    }
    chipEl.textContent = waving ? 'Second hand · Orbiting view'
      : f.pinch ? (drag.grabbed ? `Pinch · Grabbing ${nameOf(drag.grabbed)}` : 'Pinch')
      : ({ point: 'Point · Select', open: 'Open hand · Released' }[f.gesture] || 'Hand detected');
  };
}
