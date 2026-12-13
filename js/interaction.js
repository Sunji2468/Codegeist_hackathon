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

// Converts hand-tracking frames into down/move/up calls, covering a wider gesture vocabulary than a
// single pinch so handling parts of different sizes feels like the real thing, not one tiny gesture
// stretched over every task:
//   pinch (thumb+index) or fist (whole hand closed) -- grab and carry a part. A fist is treated the
//     same as a pinch for picking things up, the way you'd actually grip something bigger than a key
//     or a bolt with your whole hand instead of two fingers.
//   wrist twist while holding a part -- rotate it (unchanged from before).
//   repeated wrist twisting while NOT holding anything, close to an unfastened bolt -- screws that
//     bolt in a little more each full twist, the way turning a screwdriver actually tightens a screw
//     incrementally rather than snapping it fully tight in one motion. See onScrew below.
//   open hand held flat and pushed toward the camera (its visible span grows) while hovering a part
//     that still needs pressing home -- simulates pressing a bearing/ring in with the flat of your
//     hand. See onPush below.
//   second-hand wave -- orbit the camera (unchanged from before).
// If tracking drops, the held part is frozen for `graceMs`; if the hand comes back still grabbing, the
// grab resumes, otherwise the part is let go in place.
export function handPointer(drag, { cursorEl, chipEl, onTwist, onOrbit, onScrew, onPush, nameOf = x => x, graceMs = 800, tolerance = 0.16, waveGain = 2.2, waveDead = 0.15, now = () => performance.now() }) {
  let grabbing = false, prevAngle = 0, accum = 0, lostAt = null;
  let screwAngle = 0, screwAccum = 0, screwing = false;
  let pushSpan0 = null, pushedAt = 0, openSince = 0;
  const DEAD = 0.15;                                   // radians of wrist movement ignored (hand tremor) before rotation starts
  const SCREW_TURN = Math.PI / 2;                       // radians of wrist twist per quarter-turn "click" of a screwing gesture
  const PUSH_GAIN = 2.4, PUSH_DEAD = 0.08;              // how much hand-span growth counts as a deliberate push
  const PUSH_SETTLE_MS = 180;                           // how long the hand must already be open before a push can register
  return (f, sec) => {
    if (!f) {
      if (!grabbing) { cursorEl.hidden = true; chipEl.textContent = 'No hand detected'; return; }
      if (lostAt === null) lostAt = now();
      if (now() - lostAt < graceMs) { chipEl.textContent = 'Tracking lost · holding part…'; return; }
      grabbing = false; lostAt = null; drag.cancel(); cursorEl.hidden = true;
      chipEl.textContent = 'Tracking lost · part left in place'; return;
    }
    lostAt = null;
    cursorEl.hidden = false; cursorEl.style.left = f.cx * 100 + '%'; cursorEl.style.top = f.cy * 100 + '%';
    cursorEl.classList.toggle('pinch', f.pinch); cursorEl.classList.toggle('fist', f.fist);
    const ndc = { x: f.cx * 2 - 1, y: -(f.cy * 2 - 1) };
    if (f.grab && !grabbing) { grabbing = true; prevAngle = f.angle; accum = 0; drag.down(ndc, { tolerance }); }
    else if (f.grab) {
      drag.move(ndc);
      if (drag.grabbed) {
        const step = Math.atan2(Math.sin(f.angle - prevAngle), Math.cos(f.angle - prevAngle));
        prevAngle = f.angle;
        // Dead zone: ignore tremor until the total exceeds it, then let the full rotation through
        // (no re-subtracting DEAD on every frame, which would otherwise shrink every single step).
        accum += step;
        onTwist?.(drag.grabbed, Math.abs(accum) < DEAD ? 0 : accum - Math.sign(accum) * DEAD);
      }
    } else if (grabbing) { grabbing = false; drag.up(); }
    else drag.move(ndc, { tolerance });

    // Screwing gesture: while the hand is open (not grabbing anything) and near a target, a sustained
    // wrist twist of a quarter turn or more "clicks" the screw in once per quarter turn, repeatedly,
    // the way a real screwdriver tightens a fastener in several turns rather than one snap.
    if (!f.grab && onScrew) {
      if (!screwing) { screwing = true; screwAngle = f.angle; screwAccum = 0; }
      else {
        const step = Math.atan2(Math.sin(f.angle - screwAngle), Math.cos(f.angle - screwAngle));
        screwAngle = f.angle; screwAccum += step;
        while (Math.abs(screwAccum) >= SCREW_TURN) { onScrew(ndc, tolerance, Math.sign(screwAccum)); screwAccum -= Math.sign(screwAccum) * SCREW_TURN; }
      }
    } else screwing = false;

    // Push gesture: an open hand held roughly still for a moment, then its visible span grows as it
    // is pushed flat toward the camera -- a deliberate push past the dead zone presses home whatever
    // part is under the hand. Requires the hand to have been open for a short settle period first, so
    // briefly passing through an open pose while reaching for something (normal hand motion before a
    // pinch or fist) never fires a push by accident.
    let pushed = false;
    if (f.gesture === 'open' && onPush) {
      if (pushSpan0 === null) { pushSpan0 = f.span; openSince = now(); }
      const grow = f.span - pushSpan0, settled = now() - openSince > PUSH_SETTLE_MS;
      if (settled && grow > PUSH_DEAD && now() - pushedAt > 220) { onPush(ndc, tolerance); pushedAt = now(); pushed = true; }
    } else { pushSpan0 = null; openSince = 0; }

    let waving = false;
    if (sec && !f.grab) {
      const v = Math.abs(sec.vx) < waveDead ? 0 : sec.vx - Math.sign(sec.vx) * waveDead;
      if (v !== 0) { onOrbit?.(-v * waveGain); waving = true; }
    }
    chipEl.textContent = waving ? 'Second hand · Orbiting view'
      : pushed ? 'Push · Pressing part home'
      : f.pinch ? (drag.grabbed ? `Pinch · Grabbing ${nameOf(drag.grabbed)}` : 'Pinch')
      : f.fist ? (drag.grabbed ? `Fist · Gripping ${nameOf(drag.grabbed)}` : 'Fist')
      : ({ point: 'Point · Select', open: 'Open hand · Hold flat and push to press, or twist to screw' }[f.gesture] || 'Hand detected');
  };
}
