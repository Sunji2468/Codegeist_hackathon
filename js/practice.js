import { createViewer } from './viewer.js';
import { attachDrag, handPointer } from './interaction.js';
import { attachCameraRig } from './camrig.js';
import { icon } from './icons.js';
import { PARTS, PART_IDS, STEPS, CORRIDOR, BOLT_COUNT, BOLT_STAR_ORDER, partName, stepIndexOf, onLessonChange } from './data.js';

const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const SLOT_R = 0.9;      // housing: how close to its seat counts as placed
const SEAT_D = 0.7;      // sliding parts: how far from fully home still counts as pushed in
const ALIGN_IN = 0.6, ALIGN_OUT = 1.2;   // lateral distance (from the axis) to lock onto / leave the insertion path

export function initPractice({ tracker, thumbs }) {
  const viewer = createViewer($('practiceViewport'), { camPos: [3, 5, 15.5], target: [1.5, 1.2, 0], partsGrabbable: true });
  const V3 = viewer.THREE.Vector3;
  let mode = 'guided', active = false;
  let placed = [], mistakes = [], hints = 0, selected = null, hover = null;
  const boltsDone = new Set(), rot = {}, aligned = {};
  let twist = 0, lastNotice = '';

  // The fastened part is whichever part's step carries a fastener count (set by data.js from the
  // document's own fastening instruction), not a fixed id -- a document with no bolt step at all has
  // no fastened part, and Practice simply skips the bolt sub-task.
  const fastenedId = () => { const s = STEPS[STEPS.length - 1]; return s && s.fastenerCount ? s.part : null; };
  const locked = id => placed.includes(id);
  const boltsComplete = () => !BOLT_COUNT || boltsDone.size >= BOLT_COUNT;
  const stepComplete = id => locked(id) && (id !== fastenedId() || boltsComplete());
  const stepsDone = () => PART_IDS.filter(stepComplete).length;
  const nextId = () => PART_IDS.find(id => !locked(id));

  // Facing of a part including a wrist twist that is still in progress
  const facing = id => rot[id] + (drag.grabbed === id ? Math.round(twist / Math.PI) * Math.PI : 0);
  const oriented = id => {
    if (!PARTS[id].oriented) return true;
    const r = ((facing(id) % TAU) + TAU) % TAU;
    return r < 0.4 || r > TAU - 0.4;
  };

  function toast(msg, kind = '') {
    const t = $('pToast'); t.textContent = msg; t.className = 'toast ' + kind; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3200);
  }
  const notice = (msg, kind = 'info') => { if (msg !== lastNotice) { lastNotice = msg; toast(msg, kind); } };

  function paintHighlights() {
    const hl = {};
    if (hover && !locked(hover)) hl[hover] = 0x5eead4;
    if (selected && !locked(selected)) hl[selected] = 0x14d8c4;
    if (drag.grabbed) hl[drag.grabbed] = 0x14d8c4;
    viewer.setHighlights(hl);
  }
  function select(id) { selected = id && !locked(id) ? id : null; paintUI(); }

  function paintUI() {
    const n = stepsDone();
    $('pCount').textContent = `${n} of ${PART_IDS.length}`; $('pBar').style.width = n / PART_IDS.length * 100 + '%';
    $('tray').innerHTML = PART_IDS.map(id => `<div class="comp ${stepComplete(id) ? 'done' : ''} ${selected === id ? 'sel' : ''}" data-id="${id}"><img src="${thumbs[id] || ''}" alt="">${partName(id)}${stepComplete(id) ? '<span class="ck">' + icon('check', { size: 12 }) + '</span>' : ''}</div>`).join('');
    const nx = nextId();
    viewer.setGhost(mode === 'guided' && nx ? nx : null);
    const how = id => PARTS[id].entry ? ' Line it up with the dotted axis, then slide it in.' : ' Lower it onto the bench.';
    if (mode !== 'guided') $('hintBox').innerHTML = 'Independent mode: no hints. Your work is checked when you finish.';
    else if (nx) $('hintBox').innerHTML = `<b>Hint:</b> ${STEPS[stepIndexOf(nx)].text}${how(nx)}`;
    else if (BOLT_COUNT && !boltsComplete()) $('hintBox').innerHTML = `<b>Hint:</b> Tighten bolt ${BOLT_STAR_ORDER[boltsDone.size] + 1} next (star pattern, ${boltsDone.size} of ${BOLT_COUNT} done).`;
    else $('hintBox').innerHTML = 'All steps complete. Choose “Finish practice”.';
    paintHighlights();
  }
  $('tray').onclick = e => { const c = e.target.closest('.comp'); if (c) select(c.dataset.id); };

  function rotate(id) {
    if (!id || locked(id)) return;
    const from = rot[id], to = from + Math.PI; rot[id] = to;
    viewer.tween(0.28, e => viewer.setPart(id, null, from + (to - from) * e));
  }
  function glide(id, pos, rotTarget, done) {
    const g = viewer.parts.get(id), a = g.position.clone(), r0 = g.rotation.y;
    viewer.tween(0.35, e => viewer.setPart(id, [a.x + (pos[0] - a.x) * e, a.y + (pos[1] - a.y) * e, a.z + (pos[2] - a.z) * e], rotTarget === undefined ? undefined : r0 + (rotTarget - r0) * e), done);
  }
  const sendBack = id => glide(id, PARTS[id].pr);

  // ---------- Insertion physics for parts that slide along the shaft axis
  // Returns where a part sits on its insertion path and whether something stops it.
  function pathState(id, pos) {
    const c = PARTS[id], e = c.entry, along = (pos.x - c.as[0]) * e, lateral = Math.hypot(pos.y, pos.z);
    const inLane = along > -0.3 && along < CORRIDOR + 0.4 && lateral < (aligned[id] ? ALIGN_OUT : ALIGN_IN);
    // `stop` is how close to the seat (along === 0) the part is allowed to get before something in its
    // way stops it. A bigger `stop` means it is stopped further out / earlier along its travel.
    let block = null;
    for (const [other, stop] of Object.entries(c.blockedBy || {})) if (locked(other)) block = { stop, why: `The ${partName(other)} is already fitted and stops the ${partName(id)}. The approved order avoids this.`, by: other };
    if (!block && c.needsPrior && !locked(c.needsPrior)) block = { stop: CORRIDOR, why: `Fit the ${partName(c.needsPrior)} first, or the ${partName(id)} has nothing to line up with.`, by: c.needsPrior };
    if (!block && !oriented(id)) block = { stop: 1.0, why: `The ${partName(id)} is facing the wrong way and won't go in. Rotate it (R or twist your wrist).`, by: null };
    return { inLane, along: Math.max(0, Math.min(CORRIDOR, along)), block };
  }
  // While a part is carried: lock it to the axis when lined up, and stop it at obstacles.
  // `along` shrinks toward 0 as the part is pushed closer to its seat, so a block holds it at a
  // minimum `along` (its stop distance) and never lets it get any closer to the seat than that.
  function constrain(id, pos) {
    const c = PARTS[id]; if (!c.entry || locked(id)) return;
    const s = pathState(id, pos); aligned[id] = s.inLane;
    viewer.setGuide(s.inLane ? 2 : 1);
    if (!s.inLane) return;
    let d = s.along;
    if (s.block) { d = Math.max(d, s.block.stop); notice(s.block.why, 'bad'); }
    else notice(`Lined up with the bore. Slide the ${partName(id)} in.`);
    pos.set(c.as[0] + c.entry * d, 0, 0);
  }

  // ---------- Release: decide whether the part is seated
  function seat(id) {
    placed.push(id); if (selected === id) selected = null;
    glide(id, PARTS[id].as, oriented(id) ? 0 : undefined, () => { if (id === fastenedId() && BOLT_COUNT) showBolts(); });
    if (oriented(id)) rot[id] = 0;
    toast(mode === 'guided' ? `Nice! ${partName(id)} aligned correctly.` : `${partName(id)} fitted.`);
    paintUI();
  }
  function attemptPlace(id, pos) {
    viewer.setGuide(0); aligned[id] = false; lastNotice = '';
    const c = PARTS[id], guided = mode === 'guided', expected = nextId();
    const wrongOrder = () => {
      if (id === expected) return false;
      mistakes.push({ type: 'order', part: id, expected });
      if (guided) { hints++; toast(`Not yet. Next is the ${partName(expected)} (${STEPS[stepIndexOf(expected)].src}).`, 'bad'); sendBack(id); return true; }
      return false;
    };
    if (!c.entry) {                                            // housing: set it down near its seat
      if (pos.distanceTo(new V3(...c.as)) > SLOT_R) { toast(`Drag the ${partName(id)} onto the bench outline to place it.`, 'info'); return; }
      if (wrongOrder()) return;
      if (guided && !oriented(id)) { mistakes.push({ type: 'orientation', part: id }); hints++; toast(`Almost. The ${partName(id)} faces the wrong way. Rotate it (R or twist your wrist).`, 'bad'); return; }
      seat(id); return;
    }
    const s = pathState(id, pos);
    if (!s.inLane) { if (pos.distanceTo(new V3(...c.as)) < 3) toast(`Line the ${partName(id)} up with the dotted axis, then slide it in.`, 'info'); return; }
    if (s.block) {
      if (s.block.by) mistakes.push({ type: 'blocked', part: id, by: s.block.by });
      else { mistakes.push({ type: 'orientation', part: id }); if (guided) hints++; }
      toast(s.block.why, 'bad'); return;
    }
    if (s.along > SEAT_D) { toast(`Push the ${partName(id)} all the way in.`, 'info'); return; }
    if (wrongOrder()) return;
    seat(id);
  }

  // ---------- Bolts (screwing the cover on in a star pattern, the way a real technician would so the
  // cover seats evenly instead of tilting against the bearing if one side is pulled down first).
  // A bolt is tightened in several increments (TURNS_TO_TIGHTEN "clicks"), not snapped fully tight in
  // one click, so the hand-gesture screwing motion (repeated wrist twists, see interaction.js) reads
  // as actually turning a screwdriver rather than a single tap.
  const TURNS_TO_TIGHTEN = 3;
  const boltTurns = {};
  let starBreaks = 0;
  function showBolts() { viewer.showBolts(true); toast(`${partName(fastenedId())} fitted. Now tighten the ${BOLT_COUNT} bolts in a star pattern (opposite corners first). Click repeatedly, or twist your open hand near a bolt to screw it in.`, 'info'); paintUI(); }
  // `dir` is +1/-1 for the hand-screwing gesture (each quarter turn of the wrist); click/keyboard
  // calls pass +1 implicitly. A bolt only finishes once it has been turned in at least TURNS_TO_TIGHTEN
  // times without being backed off below zero.
  function screw(i, dir = 1) {
    if (boltsDone.has(i) || !locked(fastenedId())) return;
    if (mode === 'guided' && (boltTurns[i] || 0) === 0) {
      const nextStar = BOLT_STAR_ORDER[boltsDone.size];
      if (i !== nextStar) { hints++; starBreaks++; toast(`Tighten bolt ${nextStar + 1} next, not ${i + 1}. Go opposite-corner to opposite-corner (star pattern).`, 'bad'); return; }
    } else if (mode !== 'guided' && !boltTurns[i] && (!boltsDone.size || BOLT_STAR_ORDER[boltsDone.size] !== i)) starBreaks++;
    const turns = Math.max(0, (boltTurns[i] || 0) + dir);
    boltTurns[i] = turns;
    viewer.tween(0.15, e => viewer.setBolt(i, Math.min(1, turns / TURNS_TO_TIGHTEN - (1 - e) * (dir > 0 ? 1 : -1) / TURNS_TO_TIGHTEN)));
    if (turns >= TURNS_TO_TIGHTEN) {
      boltsDone.add(i);
      toast(boltsComplete() ? `${partName(fastenedId())} secured. All ${BOLT_COUNT} bolts tightened.` : `Bolt ${boltsDone.size} of ${BOLT_COUNT} tightened.`);
    } else toast(`Bolt ${i + 1}: ${turns} of ${TURNS_TO_TIGHTEN} turns.`, 'info');
    paintUI();
  }
  const pickBolt = (ndc, tol) => { if (!fastenedId() || !locked(fastenedId())) return false; const i = viewer.pickBolt(ndc, tol || 0.05, k => !boltsDone.has(k)); if (i === null || i === undefined) return false; screw(i, 1); return true; };
  // The screwing hand gesture: each quarter-turn of the wrist near an unfastened bolt calls this with
  // dir = +1 (tightening) or -1 (the wrist twisted the other way, backing it off a little).
  const onScrew = (ndc, tol, dir) => { const i = viewer.pickBolt(ndc, tol || 0.1, k => !boltsDone.has(k)); if (i !== null && i !== undefined) screw(i, dir); };
  // The push gesture: pressing a flat open hand toward an aligned sliding part nudges it further
  // down its axis, the way pressing a bearing or retaining ring home with the flat of your hand would.
  const PUSH_STEP = 0.35;
  const onPush = (ndc, tol) => {
    const id = selected && !locked(selected) ? selected : (drag.grabbed || viewer.pickNear(ndc, tol || 0.12, pid => !locked(pid)));
    if (!id || !PARTS[id].entry) return;
    const c = PARTS[id], pos = viewer.parts.get(id).position.clone();
    pos.x += c.entry * -PUSH_STEP;                        // one push step closer to the seat
    constrain(id, pos);
    viewer.setPart(id, pos);
    if (!drag.grabbed) attemptPlace(id, viewer.parts.get(id).position.clone());
  };

  // ---------- Dragging (mouse and hand share this)
  // Wrist twist turns the held part live (2 degrees of part per degree of wrist) and snaps to a half turn on release.
  const snapTwist = id => { rot[id] += Math.round(twist / Math.PI) * Math.PI; twist = 0; viewer.setPart(id, null, rot[id]); };
  const drag = attachDrag(viewer, {
    canDrag: id => !locked(id),
    constrain,
    onPress: pickBolt,
    onGrab: id => { selected = id; twist = 0; lastNotice = ''; if (PARTS[id].entry) viewer.setGuide(1); paintUI(); },
    onRelease: (id, pos) => { snapTwist(id); attemptPlace(id, pos); },
    onCancel: id => { snapTwist(id); viewer.setGuide(0); paintUI(); },
    onHover: id => { hover = id; paintHighlights(); },
  });
  const onTwist = (id, da) => { twist = da * 2; viewer.setPart(id, null, rot[id] + twist); };
  // A second-hand wave reports an angular rate (radians/second); applied each tick scaled by dt,
  // the same way the keyboard camera rig applies its own per-second rates.
  let orbitRate = 0;
  const onOrbit = rate => { orbitRate = rate; };
  viewer.onTick(dt => { if (orbitRate) { viewer.orbit(orbitRate * dt, 0); orbitRate = 0; } });
  attachCameraRig(viewer, $('pViewCube'), { active: () => active });

  function reset() {
    placed = []; mistakes = []; hints = 0; selected = null; hover = null; twist = 0; lastNotice = ''; starBreaks = 0;
    boltsDone.clear(); for (const k of Object.keys(boltTurns)) delete boltTurns[k]; viewer.showBolts(false); viewer.setGuide(0);
    viewer.clearTweens();            // drop any in-flight glide animation so it can't later snap a part back
    for (const id of PART_IDS) { rot[id] = PARTS[id].rot0; aligned[id] = false; viewer.setPart(id, PARTS[id].pr, PARTS[id].rot0); }
    $('resultCard').hidden = true; paintUI();
  }
  $('resetBtn').onclick = reset;

  // ---------- Assessment: order, orientation, completeness and fastening
  $('finishBtn').onclick = () => {
    const missing = PART_IDS.filter(id => !locked(id));
    const orderErr = placed.filter((id, i) => id !== PART_IDS[i]);
    const orientErr = placed.filter(id => !oriented(id));
    const blocked = mistakes.filter(m => m.type === 'blocked');
    const fId = fastenedId();
    const unsecured = BOLT_COUNT > 0 && locked(fId) && !boltsComplete();
    const starOff = BOLT_COUNT > 0 && locked(fId) && boltsComplete() && starBreaks > 0;
    const li = (arr, f) => arr.length ? `<ul>${arr.map(f).join('')}</ul>` : '';
    const ref = id => `<a href="#">${STEPS[stepIndexOf(id)].src}</a>`;
    const ok = !missing.length && !orderErr.length && !orientErr.length && !unsecured && !starOff;
    $('resultCard').hidden = false;
    $('resultCard').innerHTML = `<b class="${ok ? 'pass' : 'fail'}">${ok ? icon('check', { size: 15 }) + 'Procedure completed correctly' : 'Needs another attempt'}</b>
      <p>${stepsDone()} of ${PART_IDS.length} steps complete · ${hints} hint${hints === 1 ? '' : 's'} given</p>
      ${li(missing, id => `<li>Missing: ${partName(id)} (${ref(id)})</li>`)}
      ${unsecured ? `<ul><li>${partName(fId)} not secured: ${boltsDone.size} of ${BOLT_COUNT} bolts tightened (${ref(fId)})</li></ul>` : ''}
      ${starOff ? `<ul><li>Bolts were not tightened in the star pattern (${ref(fId)})</li></ul>` : ''}
      ${li(orderErr, id => `<li>Out of order: ${partName(id)} should be step ${stepIndexOf(id) + 1} (${ref(id)})</li>`)}
      ${li(orientErr, id => `<li>Wrong orientation: ${partName(id)} (${ref(id)})</li>`)}
      ${li(blocked, m => `<li>Tried to fit the ${partName(m.part)} while the ${partName(m.by)} was in the way</li>`)}
      ${ok ? '<p>Order, orientation and fastening all match the approved procedure.</p>' : '<p>Review the matching step in Learn, then start over.</p>'}`;
  };

  // ---------- Mode toggles
  $('modeSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.v; [...$('modeSeg').children].forEach(x => x.classList.toggle('active', x === b)); paintUI(); };
  $('ctlSeg').onclick = e => { const b = e.target.closest('button'); if (b) setControl(b.dataset.v); };
  const onHand = handPointer(drag, { cursorEl: $('pCursor'), chipEl: $('pChip'), onTwist, onOrbit, onScrew, onPush, nameOf: partName });
  async function setControl(v) {
    [...$('ctlSeg').children].forEach(x => x.classList.toggle('active', x.dataset.v === v));
    if (v === 'mouse') { stopCam(); return; }
    $('pChip').textContent = 'Loading hand tracking…';
    try { await tracker.start($('pVideo'), $('pOverlay'), onHand, { twoHands: true }); $('pCamPh').hidden = true; $('pDot').classList.remove('off'); }
    catch (err) { toast('Camera or hand tracking failed. Using mouse instead.', 'bad'); $('pChip').textContent = 'Camera unavailable'; setControl('mouse'); }
  }
  function stopCam() {
    if (tracker.video === $('pVideo')) tracker.stop();
    $('pCamPh').hidden = false; $('pDot').classList.add('off'); $('pCursor').hidden = true; $('pChip').textContent = 'Idle';
    [...$('ctlSeg').children].forEach(x => x.classList.toggle('active', x.dataset.v === 'mouse'));
  }

  // ---------- Keyboard equivalents
  window.addEventListener('keydown', e => {
    if (!active || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const free = PART_IDS.filter(id => !locked(id));
    if (e.key === 'Tab' && free.length) { e.preventDefault(); const i = free.indexOf(selected); select(free[(i + (e.shiftKey ? -1 : 1) + free.length) % free.length]); }
    else if (e.key === 'Escape') select(null);
    else if (selected && /^Arrow/.test(e.key)) {
      e.preventDefault(); const g = viewer.parts.get(selected).position.clone(), s = e.shiftKey ? 1 : 0.3;
      g.x += e.key === 'ArrowRight' ? s : e.key === 'ArrowLeft' ? -s : 0; g.y += e.key === 'ArrowUp' ? s : e.key === 'ArrowDown' ? -s : 0;
      constrain(selected, g); viewer.setPart(selected, g);
    }
    else if (selected && (e.key === 'r' || e.key === 'R')) rotate(selected);
    else if (selected && e.key === 'Enter') attemptPlace(selected, viewer.parts.get(selected).position.clone());
    else if (/^[1-9]$/.test(e.key) && +e.key <= BOLT_COUNT && locked(fastenedId())) screw(+e.key - 1);   // keyboard: tighten bolt 1-9
  });

  onLessonChange(reset);          // a new document: rebuild bench state for the new part set

  if (location.search.includes('test')) window.__practice = {
    viewer, drag, onHand, rot, rotate, reset, attemptPlace, select, PARTS, screw, onScrew, onPush,
    setMode: m => { mode = m; paintUI(); },
    state: () => ({ placed: [...placed], mistakes: [...mistakes], hints, selected, mode, bolts: boltsDone.size, starBreaks, boltTurns: { ...boltTurns } }),
  };
  reset();
  return { enter() { active = true; paintUI(); }, leave() { active = false; stopCam(); } };
}
