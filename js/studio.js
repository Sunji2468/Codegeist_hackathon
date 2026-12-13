import { createViewer } from './viewer.js';
import { attachDrag, handPointer } from './interaction.js';
import { applyTime, saveLesson, fmt } from './lesson.js';
import { icon } from './icons.js';
import { PARTS, PART_IDS, STEPS, STEP_DUR, TOTAL, DOC_META, loadLessonFromDocument, onLessonChange, partName, stepIndexOf } from './data.js';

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

  // ---- Library and timeline thumbnails. Rebuilt whenever the active lesson changes (a new document
  // was extracted), so the component list and timeline always match the current document's parts.
  function rebuildLibrary() {
    $('lib').innerHTML = PART_IDS.map(id => `<div data-id="${id}" title="${partName(id)}"><img src="${thumbs[id] || ''}" alt=""><span>${partName(id)}</span></div>`).join('');
    $('studioThumbs').innerHTML = PART_IDS.map((id, k) => `<div data-k="${k}" title="Step ${k + 1}: ${partName(id)}"><img src="${thumbs[id] || ''}" alt=""></div>`).join('');
    shownStep = -1; dirty = true;
  }
  rebuildLibrary();
  // Thumbnails render on the next tick after a document load (the viewer needs a frame to rebuild
  // its own part meshes first); a small delay keeps this simple without a second event channel.
  onLessonChange(() => setTimeout(rebuildLibrary, 50));
  $('studioThumbs').onclick = e => { const d = e.target.closest('[data-k]'); if (d) setTime(+d.dataset.k * STEP_DUR); };
  $('lib').onclick = e => { const d = e.target.closest('[data-id]'); if (d) selectPart(d.dataset.id); };

  function selectPart(id) {
    const p = PARTS[id], i = stepIndexOf(id);
    document.querySelectorAll('#lib div').forEach(d => d.classList.toggle('on', d.dataset.id === id));
    $('studioPartInfo').innerHTML = `<b>${p.name}</b>: ${p.purpose} <br><small>Step ${i + 1} · ${STEPS[i].src}</small>`;
  }

  // ---- Steps extracted from the real document (see data.js/extract.js/library.js). Not simulated:
  // changing the selected document and re-extracting produces a different step list, part count and
  // order, because extract.js actually parses the document text each time.
  function renderSteps() {
    if (!lesson.extracted) { $('stepList').innerHTML = '<li class="empty">Choose a document above and select “Extract steps”.</li>'; return; }
    if (!STEPS.length) { $('stepList').innerHTML = '<li class="empty">No supported components were recognized in this document.</li>'; return; }
    $('stepList').innerHTML = STEPS.map(s => `<li><b>${s.title}</b>
      <span class="tag">${partName(s.part)}</span>
      ${lesson.paths[s.part] ? '<span class="tag rec">demonstrated motion</span><button data-del="' + s.part + '">Remove</button>' : '<span class="tag">default motion</span>'}
      <small>${s.text} · ${s.src}</small></li>`).join('');
  }
  $('stepList').onclick = e => { const id = e.target.dataset.del; if (id) { delete lesson.paths[id]; saveLesson(lesson); renderSteps(); dirty = true; } };

  const docSourceFor = value => {
    if (value === 'paste') { const html = $('pasteBox').value.trim(); if (!html) throw new Error('Paste a document first.'); return { pasted: html, title: 'Pasted document' }; }
    if (value === 'live') {
      const baseUrl = $('liveBaseUrl').value.trim(), pageId = $('livePageId').value.trim();
      if (!baseUrl || !pageId) throw new Error('Enter a Confluence base URL and page ID first.');
      return { live: { baseUrl, pageId, email: $('liveEmail').value.trim(), apiToken: $('liveToken').value.trim() } };
    }
    return { sample: value };
  };

  $('docSelect').onchange = () => {
    const v = $('docSelect').value;
    $('confInputs').hidden = v !== 'paste' && v !== 'live';
    $('pasteBox').hidden = v !== 'paste';
    $('liveRow').hidden = v !== 'live';
  };

  async function extract() {
    lesson.extracted = false; lesson.paths = {};
    try {
      const source = docSourceFor($('docSelect').value);
      const result = await loadLessonFromDocument(source);
      lesson.extracted = true; saveLesson(lesson);
      renderSteps();
      toast(`Extracted ${result.stepCount} step${result.stepCount === 1 ? '' : 's'} and ${result.partCount} component${result.partCount === 1 ? '' : 's'} from "${result.title}".`);
    } catch (e) {
      toast(e.message || 'Extraction failed.', 'bad');
      renderSteps();
    }
  }
  $('extractBtn').onclick = extract;
  onLessonChange(() => {
    $('studioTitle').textContent = DOC_META.title;
    const learnTitle = document.getElementById('learnTitle'); if (learnTitle) learnTitle.textContent = DOC_META.title;
    const practiceTitle = document.getElementById('practiceTitle'); if (practiceTitle) practiceTitle.textContent = `Practice: ${DOC_META.title}`;
    const srcLink = document.getElementById('srcLink');
    if (srcLink) { srcLink.href = DOC_META.url; srcLink.innerHTML = DOC_META.title + icon('external', { size: 12 }); }
    renderSteps();
  });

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
