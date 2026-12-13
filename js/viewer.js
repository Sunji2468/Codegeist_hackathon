import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import { PART_IDS, PARTS, DIM, onLessonChange } from './data.js';

const smooth = t => t * t * (3 - 2 * t);
const metal = (color, rough = 0.35) => new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: rough + 0.1 });

// Ring extruded along the X axis, centred on the origin.
function ringGeo(rOut, rIn, depth, bevel = 0.025) {
  const s = new THREE.Shape(); s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const h = new THREE.Path(); h.absarc(0, 0, rIn, 0, Math.PI * 2, true); s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 64 });
  g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2);
  return g;
}
function gearGeo(depth, teeth = 26, rRoot = 0.84, rTip = 1.0, rHole = 0.36) {
  const s = new THREE.Shape(), step = Math.PI * 2 / teeth;
  let first = true;
  for (let i = 0; i < teeth; i++) {
    for (const [f, r] of [[0, rRoot], [0.12, rRoot], [0.3, rTip], [0.55, rTip], [0.72, rRoot]]) {
      const a = (i + f) * step, x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (first) { s.moveTo(x, y); first = false; } else s.lineTo(x, y);
    }
  }
  s.closePath();
  const h = new THREE.Path(); h.absarc(0, 0, rHole, 0, Math.PI * 2, true); s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2);
  return g;
}
const cylX = (r, len, seg = 48) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); return g; };

// Parts are modelled around their own origin. Local +X is the shaft axis. All sizes come from DIM[id],
// which is populated by layout.js from whatever document produced this part. Geometry is keyed by
// *archetype* (housing/shaft/key/gear/retainer/bearing/cover), not by a fixed part id, so a document
// that produces e.g. two gears ("gear" and "gear2") or renames things still renders correctly -- this
// is what lets a different source document change the 3D lesson instead of only relabeling it.
export function buildPart(id) {
  const archetype = PARTS[id]?.archetypeId || id;    // fallback keeps old fixed ids (tests, thumbnails) working
  const g = new THREE.Group(); g.userData.partId = id;
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const bolts = (n, r, x, len, mat) => { for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n; add(cylX(0.09, len, 16), mat, x, Math.cos(a) * r, Math.sin(a) * r); } };
  const d = DIM[id] || {};
  if (archetype === 'housing') {
    const m = metal(0x8794a0, 0.42), dark = metal(0x5d666f, 0.4);
    add(ringGeo(d.rOut, d.rBore, d.len), m);
    const fx = -d.len / 2 + d.flangeW / 2;                             // flange on the left (-X) end
    add(ringGeo(d.flangeR, d.rBore, d.flangeW), m, fx);
    add(new THREE.BoxGeometry(d.len, 0.28, 2.6), metal(0x7d8791, 0.5), 0, -d.rOut - 0.08, 0);
    bolts(6, 1.4, -d.len / 2 - 0.04, 0.12, dark);
  } else if (archetype === 'shaft') {
    add(cylX(d.r, d.len), metal(0xa9b3bc, 0.25));
    add(cylX(d.collarR, d.collarW), metal(0x929ca6, 0.3), -d.len / 2 + d.collarW);   // shoulder collar near the left end
    // Keyway: a shallow dark groove along the top of the shaft (visual only, not a boolean cut)
    add(new THREE.BoxGeometry(d.len * 0.12, d.r * 0.25, d.r * 0.5), metal(0x4b545d, 0.6), -d.len / 2 + d.len * 0.2, d.r - d.r * 0.1, 0);
  } else if (archetype === 'key') {
    add(new THREE.BoxGeometry(d.len, d.h, d.w), metal(0xc9d0d6, 0.3));
  } else if (archetype === 'gear') {
    const m = metal(0x9ba6b0, 0.3);
    add(gearGeo(d.bodyW, 26, d.rRoot, d.rTip, d.hole), m);
    add(ringGeo(d.hubR, d.hole, d.hubW), m, -(d.bodyW + d.hubW) / 2);      // hub on the left side
    // Matching keyway groove on the gear's bore, so it visibly needs to line up with the shaft key
    add(new THREE.BoxGeometry(d.hubW + d.bodyW + 0.02, 0.1, 0.16), metal(0x4b545d, 0.6), 0, d.hole - 0.04, 0);
  } else if (archetype === 'retainer') {
    add(ringGeo(d.rOut, d.rIn, d.w), metal(0x3f464c, 0.55));
  } else if (archetype === 'bearing') {
    const m = metal(0xb4bcc4, 0.2), rr = (d.rRace + d.rInnerOut) / 2;
    add(ringGeo(d.rOut, d.rRace, d.w), m);
    add(ringGeo(d.rInnerOut, d.rIn, d.w), m);
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; add(new THREE.SphereGeometry((d.rRace - d.rInnerOut) / 2 + 0.002, 16, 12), metal(0xe3e7ea, 0.15), 0, Math.cos(a) * rr, Math.sin(a) * rr); }
  } else if (archetype === 'cover') {
    add(ringGeo(d.r, d.hole, d.w), metal(0x8c98a4, 0.4));
  }
  return g;
}

function makeEnvironment(renderer) {
  return new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
}

export function createViewer(container, { camPos = [3, 4.5, 14.5], target = [1.2, 0.8, 0], partsGrabbable = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
  renderer.domElement.className = 'gl';
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
  const home = { pos: new THREE.Vector3(...camPos), target: new THREE.Vector3(...target) };
  camera.position.copy(home.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.12, minDistance: 4, maxDistance: 40, maxPolarAngle: Math.PI * 0.97, minPolarAngle: 0.03, screenSpacePanning: true });
  // Where parts can be grabbed with the left button (Practice Lab), free the left button for that and
  // orbit with the right button instead, so the camera can always be moved without letting go of a part.
  // Where nothing is grabbable (Learn), left-drag orbits as usual.
  controls.mouseButtons = partsGrabbable
    ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
    : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.target.copy(home.target); controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb5b3, 0.5)); const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(6, 10, 8); scene.add(sun);

  // Soft contact shadow under the assembly
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const cx = c.getContext('2d'), gr = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(18,38,42,.28)'); gr.addColorStop(1, 'rgba(18,38,42,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(1, -1.56, 0); scene.add(floor);

  const parts = new Map();
  let bolts = [], boltGroup = new THREE.Group(); scene.add(boltGroup);
  const boltMat = metal(0x4b545d, 0.35);
  const BOLT_R = 1.1, HOVER = 0.75;

  // Builds the bolt group for the current lesson's fastener count on the current last part.
  function rebuildBolts() {
    boltGroup.clear(); bolts = [];
    const lastId = PART_IDS[PART_IDS.length - 1];
    const count = DIM[lastId]?.boltCount || 0;
    const last = DIM[lastId];
    if (!count || !last) return;
    const faceX = (last.x ?? 0) + (last.w ?? 0.2) / 2 + 0.035;
    for (let i = 0; i < count; i++) {
      const b = new THREE.Group(), a = i * Math.PI * 2 / count;
      const head = new THREE.Mesh(cylX(0.1, 0.07, 24), boltMat), slot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.14), metal(0x20272d, 0.6)), shank = new THREE.Mesh(cylX(0.045, 0.3, 12), boltMat);
      shank.position.x = -0.185; slot.position.x = 0.04;
      b.add(head, slot, shank); b.userData = { bolt: i, faceX, y: Math.cos(a) * BOLT_R, z: Math.sin(a) * BOLT_R };
      b.visible = false; boltGroup.add(b); bolts.push(b);
    }
  }

  // (Re)builds every part mesh from the active lesson. Called once at startup and again whenever a
  // new document is loaded in Training Studio, so the whole scene reflects the new lesson.
  function rebuildParts() {
    for (const g of parts.values()) scene.remove(g);
    parts.clear();
    for (const id of PART_IDS) { const g = buildPart(id); g.position.set(...PARTS[id].ex); scene.add(g); parts.set(id, g); }
    rebuildBolts();
  }
  rebuildParts();
  onLessonChange(rebuildParts);

  // Axis guide: shows where a part must be lined up to slide in
  const guide = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-9, 0, 0), new THREE.Vector3(11, 0, 0)]),
    new THREE.LineDashedMaterial({ color: 0x14d8c4, dashSize: 0.3, gapSize: 0.18, transparent: true, opacity: 0.5 }));
  guide.computeLineDistances(); guide.visible = false; scene.add(guide);
  const raycaster = new THREE.Raycaster();
  let highlights = {}, ghost = null;
  const ticks = [], tweens = [];
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1.5, 0x14d8c4, 0.5, 0.35);
  arrow.visible = false; scene.add(arrow);

  const api = {
    THREE, scene, camera, renderer, controls, parts, container,
    get bolts() { return bolts; },
    setPart(id, pos, rotY) {
      const g = parts.get(id);
      if (pos) Array.isArray(pos) ? g.position.set(...pos) : g.position.copy(pos);
      if (rotY !== undefined) g.rotation.y = rotY;
    },
    setHighlights(map) { highlights = map || {}; },
    setGhost(id) {
      if (ghost) { scene.remove(ghost); ghost = null; }
      if (!id) return;
      ghost = buildPart(id);
      ghost.traverse(o => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.3, depthWrite: false }); });
      ghost.position.set(...PARTS[id].as); scene.add(ghost);
    },
    setArrow(origin, dir, len = 1.5) {
      if (!origin) { arrow.visible = false; return; }
      arrow.position.set(...origin); arrow.setDirection(new THREE.Vector3(...dir).normalize()); arrow.setLength(len, 0.5, 0.35); arrow.visible = true;
    },
    setGuide(level) { guide.visible = level > 0; guide.material.opacity = level > 1 ? 0.95 : 0.4; },
    showBolts(v) { bolts.forEach(b => b.visible = v); if (v) bolts.forEach((_, i) => api.setBolt(i, 0)); },
    setBolt(i, p) { const b = bolts[i]; if (!b) return; b.position.set(b.userData.faceX + HOVER * (1 - p), b.userData.y, b.userData.z); b.rotation.x = p * Math.PI * 6; b.visible = true; },
    // Sequential tightening for lesson playback: p in 0..1 covers every bolt in this lesson; null hides them
    setBolts(p) { if (p === null) { bolts.forEach(b => b.visible = false); return; } const n = bolts.length || 1; bolts.forEach((_, i) => api.setBolt(i, Math.min(1, Math.max(0, p * n - i)))); },
    pickBolt(ndc, tol = 0.05, onlyIdx = null) {
      scene.updateMatrixWorld(true);
      raycaster.setFromCamera(ndc, camera);
      const vis = bolts.filter((b, i) => b.visible && (!onlyIdx || onlyIdx(i)));
      const hit = raycaster.intersectObjects(vis, true)[0];
      if (hit) { let o = hit.object; while (o && o.userData.bolt === undefined) o = o.parent; return o.userData.bolt; }
      let best = null, bd = tol; const v = new THREE.Vector3();
      for (const b of vis) { v.copy(b.position).project(camera); const d = Math.hypot(v.x - ndc.x, (v.y - ndc.y) * 0.6); if (d < bd) { bd = d; best = b.userData.bolt; } }
      return best;
    },
    ray(ndc) { raycaster.setFromCamera(ndc, camera); return raycaster.ray; },
    // Orbit/pan/dolly the camera by a step, independent of any part being held. Used by on-screen controls
    // and the keyboard, so you can always look around the build from a different angle.
    orbit(dAz, dPol) {
      const off = camera.position.clone().sub(controls.target), sph = new THREE.Spherical().setFromVector3(off);
      sph.theta -= dAz; sph.phi = Math.min(controls.maxPolarAngle, Math.max(controls.minPolarAngle, sph.phi + dPol));
      camera.position.copy(new THREE.Vector3().setFromSpherical(sph).add(controls.target));
    },
    pan(dx, dy) {
      const off = camera.position.clone().sub(controls.target), dist = off.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 2;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      const move = right.multiplyScalar(-dx * dist).add(up.multiplyScalar(dy * dist));
      camera.position.add(move); controls.target.add(move);
    },
    dolly(k) {
      const off = camera.position.clone().sub(controls.target), d = Math.min(controls.maxDistance, Math.max(controls.minDistance, off.length() * k));
      camera.position.copy(off.setLength(d).add(controls.target));
    },
    // Named viewpoints around the assembly: front / left / right / top / isometric "work angle"
    goTo(name) {
      const t = controls.target, presets = {
        front: [t.x - 13, t.y + 1.5, t.z + 0.3], iso: home.pos.toArray(),
        left: [t.x - 1, t.y + 3, t.z + 13], right: [t.x - 1, t.y + 3, t.z - 13],
        top: [t.x, t.y + 15, t.z + 0.01], back: [t.x + 13, t.y + 1.5, t.z + 0.3],
      };
      const p = presets[name] || presets.iso, start = camera.position.clone(), end = new THREE.Vector3(...p);
      api.tween(0.5, e => camera.position.copy(start.clone().lerp(end, e)));
    },
    pick(ndc) {
      scene.updateMatrixWorld(true);          // poses may have changed since the last frame
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects([...parts.values()], true)[0];
      if (!hit) return null;
      let o = hit.object; while (o && !o.userData.partId) o = o.parent;
      return o ? { id: o.userData.partId, point: hit.point } : null;
    },
    // Nearest allowed part whose centre is within `tol` (NDC units) of the pointer. Gives hand tracking some forgiveness.
    pickNear(ndc, tol, filter = () => true) {
      let best = null, bd = tol; const v = new THREE.Vector3();
      for (const [id, g] of parts) {
        if (!filter(id)) continue;
        v.copy(g.position).project(camera);
        const d = Math.hypot(v.x - ndc.x, (v.y - ndc.y) * 0.6);
        if (d < bd) { bd = d; best = id; }
      }
      return best;
    },
    // Jump every running animation to its end (used by tests, where software rendering is slow)
    finishTweens() { let guard = 0; while (tweens.length && guard++ < 20) { const list = tweens.splice(0); for (const tw of list) { tw.fn(1); tw.done?.(); } } },
    // Drops every pending animation without running it, so a hard reset (practice.js reset()) can't
    // later be silently overwritten by a stale tween from before the reset finishing and snapping a
    // part back to whatever position it was animating toward.
    clearTweens() { tweens.length = 0; },
    tween(dur, fn, done) { tweens.push({ t: 0, dur, fn, done }); },
    onTick(fn) { ticks.push(fn); },
    resetView() { camera.position.copy(home.pos); controls.target.copy(home.target); controls.update(); },
    resize() {
      const w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      const cur = renderer.getSize(new THREE.Vector2());
      if (cur.x !== w || cur.y !== h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    },
  };

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    if (!container.offsetParent) return;            // hidden view
    api.resize();
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i]; tw.t += dt; const e = Math.min(tw.t / tw.dur, 1);
      tw.fn(smooth(e));
      if (e >= 1) { tweens.splice(i, 1); tw.done?.(); }
    }
    ticks.forEach(f => f(dt, now));
    const pulse = 0.4 + 0.25 * Math.sin(now / 220);
    for (const [id, g] of parts) {
      const col = highlights[id];
      g.traverse(o => { if (o.isMesh) { if (col !== undefined) { o.material.emissive.setHex(col); o.material.emissiveIntensity = pulse; } else o.material.emissiveIntensity = 0; } });
    }
    if (ghost) ghost.traverse(o => { if (o.isMesh) o.material.opacity = 0.18 + 0.16 * Math.sin(now / 260); });
    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  return api;
}

// Renders each part once to a small image for the library and timeline.
export function makeThumbnails(size = 160) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.8;
  const sc = new THREE.Scene(); sc.environment = makeEnvironment(r);
  const l = new THREE.DirectionalLight(0xffffff, 1.6); sc.add(new THREE.HemisphereLight(0xffffff, 0x9fb5b3, 0.5)); l.position.set(3, 5, 6); sc.add(l);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const out = {};
  for (const id of PART_IDS) {
    const g = buildPart(id); g.rotation.y = -0.6; sc.add(g);
    const box = new THREE.Box3().setFromObject(g), ctr = box.getCenter(new THREE.Vector3()), sph = box.getBoundingSphere(new THREE.Sphere());
    const d = sph.radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.05;
    cam.position.copy(ctr).add(new THREE.Vector3(0.5, 0.45, 1).normalize().multiplyScalar(d)); cam.lookAt(ctr);
    r.render(sc, cam); out[id] = r.domElement.toDataURL('image/png'); sc.remove(g);
  }
  r.dispose();
  return out;
}
