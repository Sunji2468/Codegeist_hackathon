import { createViewer } from './viewer.js';
import { attachDrag, handPointer } from './interaction.js';
import { applyTime, saveLesson, fmt } from './lesson.js';
import { icon } from './icons.js';
import { PARTS, PART_IDS, STEPS, STEP_DUR, TOTAL, partName, stepIndexOf } from './data.js';

const $ = id => document.getElementById(id);

export function initStudio({ tracker, lesson, thumbs }) {
  const viewer = createViewer($('studioViewport'));
  const player = { time: 0, playing: false };
  let dirty = true, recording = false, recId = null, samples = [], t0 = 0, shownStep = -1;

  function toast(msg, kind = 'info') {
    const t = $('studioToast'); t.textContent = msg; t.className = 'toast ' + kind; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3200);
  }
  const setTime = t => { player.time = Math.max(0, Math.min(TOTAL, t)); dirty = true; };

  // ---- Library and timeline thumbnails
  $('lib').innerHTML = PART_IDS.map(id => `<div data-id="${id}" title="${partName(id)}"><img src="${thumbs[id] || ''}" alt=""><span>${partName(id)}</span></div>`).join('');
  $('studioThumbs').innerHTML = PART_IDS.map((id, k) => `<div data-k="${k}" title="Step ${k + 1}: ${partName(id)}"><img src="${thumbs[id] || ''}" alt=""></div>`).join('');
  $('studioThumbs').onclick = e => { const d = e.target.closest('[data-k]'); if (d) setTime(+d.dataset.k * STEP_DUR); };
  $('lib').onclick = e => { const d = e.target.closest('[data-id]'); if (d) selectPart(d.dataset.id); };

  function selectPart(id) {
    const p = PARTS[id], i = stepIndexOf(id);
    document.querySelectorAll('#lib div').forEach(d => d.classList.toggle('on', d.dataset.id === id));
    $('studioPartInfo').innerHTML = `<b>${p.name}</b>: ${p.purpose} <br><small>Step ${i + 1} · ${STEPS[i].src}</small>`;
  }

  // ---- Steps extracted from the approved document (simulated)
  function renderSteps() {
    if (!lesson.extracted) { $('stepList').innerHTML = '<li class="empty">Select the approved document and choose “Extract steps”.</li>'; return; }
    $('stepList').innerHTML = STEPS.map((s, k) => `<li><b>${s.title}</b>
      <span class="tag">${partName(s.part)}</span>
      ${lesson.paths[s.part] ? '<span class="tag rec">demonstrated motion</span><button data-del="' + s.part + '">Remove</button>' : '<span class="tag">default motion</span>'}
      <small>${s.text} · ${s.src}</small></li>`).join('');
  }
  $('stepList').onclick = e => { const id = e.target.dataset.del; if (id) { delete lesson.paths[id]; saveLesson(lesson); renderSteps(); dirty = true; } };

  function extract() {
    if (lesson.extracted) { toast('Steps already extracted from this document.'); return; }
    lesson.extracted = true; saveLesson(lesson);
    $('stepList').innerHTML = '';
    STEPS.forEach((s, k) => setTimeout(() => {
      $('stepList').insertAdjacentHTML('beforeend', `<li><b>${s.title}</b><span class="tag">${partName(s.part)}</span><small>${s.text} · ${s.src}</small></li>`);
      if (k === STEPS.length - 1) { renderSteps(); toast(`Extracted ${STEPS.length} steps and ${PART_IDS.length} component references.`); }
    }, k * 350));
  }
  $('extractBtn').onclick = extract;

  $('publishBtn').onclick = () => {
    if (!lesson.extracted) { toast('Extract the steps before publishing.', 'bad'); return; }
    lesson.published = { version: (lesson.published?.version || 0) + 1, at: new Date().toISOString() };
    saveLesson(lesson); updateBadge();
    toast(`Published v${lesson.published.version}. Learn and Practice now use this lesson.`, '');
  };
  function updateBadge() {
    $('studioBadge').textContent = lesson.published ? `Published v${lesson.published.version}` : 'Draft';
    $('studioBadge').classList.toggle('pub', !!lesson.published);
  }

  // ---- Recording a demonstrated movement (mouse drag or pinch-and-move)
  const drag = attachDrag(viewer, {
    canDrag: () => recording,
    onTap: selectPart,
    onGrab: id => { if (recording && !recId) { recId = id; samples = []; t0 = performance.now(); viewer.setHighlights({ [id]: 0xef4444 }); selectPart(id); } },
    onMove: (id, pos) => { if (recording && id === recId) samples.push([performance.now() - t0, pos.x, pos.y, pos.z]); },
    onRelease: id => { if (recording && id === recId) finishRecording(); },
  });

  function startRecording() {
    recording = true; recId = null; samples = [];
    player.playing = false; setTime(0); dirty = true;
    $('recBtn').classList.add('on'); $('recBtn').innerHTML = icon('pause', { size: 12 }) + 'Stop recording';
    $('recBanner').hidden = false; $('studioChip').textContent = 'Recording';
  }
  function stopRecording() {
    recording = false; $('recBtn').classList.remove('on'); $('recBtn').innerHTML = icon('record', { size: 12 }) + 'Record demonstration';
    $('recBanner').hidden = true; $('studioChip').textContent = tracker.running ? 'Tracking' : 'Idle';
  }
  function finishRecording() {
    const id = recId; stopRecording(); recId = null;
    if (samples.length < 8) { toast('Movement too short. Try again.', 'bad'); dirty = true; return; }
    // Smooth with a moving average, then resample to 32 evenly spaced points
    const xyz = samples.map(s => s.slice(1)), w = 3;
    const sm = xyz.map((_, i) => [0, 1, 2].map(k => { let a = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(xyz.length - 1, i + w); j++) { a += xyz[j][k]; n++; } return a / n; }));
    const N = 32, pts = [];
    for (let i = 0; i < N; i++) { const f = i / (N - 1) * (sm.length - 1), a = Math.floor(f), b = Math.min(a + 1, sm.length - 1), u = f - a; pts.push(sm[a].map((v, k) => v + (sm[b][k] - v) * u)); }
    lesson.paths[id] = pts; saveLesson(lesson); renderSteps();
    const k = stepIndexOf(id);
    toast(`Saved the ${partName(id)} movement (${(samples.at(-1)[0] / 1000).toFixed(1)} s). It adapts to the target position.`, '');
    setTime(k * STEP_DUR); player.playing = true; $('studioPlay').innerHTML = icon('pause', { size: 16 });
  }
  $('recBtn').onclick = () => recording ? (stopRecording(), dirty = true) : startRecording();

  // ---- Webcam
  const onHand = handPointer(drag, {
    cursorEl: $('studioCursor'), chipEl: $('studioChip'), nameOf: partName,
  });
  $('studioCamBtn').onclick = async () => {
    if (tracker.running && tracker.video === $('studioVideo')) { tracker.stop(); $('studioCamPh').hidden = false; $('studioDot').classList.add('off'); $('studioCamBtn').textContent = 'Start camera'; $('studioCursor').hidden = true; return; }
    $('studioChip').textContent = 'Loading hand tracking…';
    try {
      await tracker.start($('studioVideo'), $('studioOverlay'), onHand);
      $('studioCamPh').hidden = true; $('studioDot').classList.remove('off'); $('studioCamBtn').textContent = 'Stop camera';
    } catch (e) { $('studioChip').textContent = 'Camera unavailable'; toast('Camera or hand tracking failed: ' + (e.message || e.name), 'bad'); }
  };

  // ---- Playback
  $('studioPlay').onclick = () => {
    if (recording) return;
    if (!player.playing && player.time >= TOTAL) setTime(0);
    player.playing = !player.playing; $('studioPlay').innerHTML = icon(player.playing ? 'pause' : 'play', { size: 16 });
  };
  viewer.onTick(dt => {
    if (recording) return;
    if (player.playing) {
      player.time = Math.min(TOTAL, player.time + dt); dirty = true;
      if (player.time >= TOTAL) { player.playing = false; $('studioPlay').innerHTML = icon('play', { size: 16 }); }
    }
    if (dirty) {
      dirty = false; applyTime(viewer, player.time, lesson);
      $('studioTime').textContent = fmt(player.time);
      const k = Math.min(Math.floor(player.time / STEP_DUR), STEPS.length - 1);
      if (k !== shownStep) { shownStep = k; document.querySelectorAll('#studioThumbs div').forEach((d, i) => d.classList.toggle('on', i === k)); }
    }
  });

  // ---- AI command bar (keyword parser; no language model is connected)
  $('cmdForm').onsubmit = e => {
    e.preventDefault();
    const q = $('cmdInput').value.trim().toLowerCase(); if (!q) return;
    const say = m => $('cmdLog').textContent = m;
    const part = PART_IDS.find(id => q.includes(PARTS[id].name.toLowerCase()));
    if (/(create|generate|extract|build).*(lesson|step)|from this document/.test(q)) { extract(); say('Extracting steps from the approved document…'); }
    else if (/publish/.test(q)) { $('publishBtn').click(); say('Publishing…'); }
    else if (/play|preview/.test(q)) { setTime(0); player.playing = true; $('studioPlay').innerHTML = icon('pause', { size: 16 }); say('Playing the lesson.'); }
    else if (part && /show|focus|select|what/.test(q)) { selectPart(part); setTime(stepIndexOf(part) * STEP_DUR + 1); say(`Showing the ${partName(part)}.`); }
    else say('Demo parser understands: "create a lesson from this document", "play", "publish", "show the gear". No language model is connected yet.');
    $('cmdInput').value = '';
  };

  return {
    enter() { updateBadge(); renderSteps(); dirty = true; shownStep = -1; },
    leave() { if (tracker.video === $('studioVideo')) { tracker.stop(); $('studioCamPh').hidden = false; $('studioCamBtn').textContent = 'Start camera'; $('studioCursor').hidden = true; } player.playing = false; $('studioPlay').innerHTML = icon('play', { size: 16 }); if (recording) { stopRecording(); } },
  };
}
