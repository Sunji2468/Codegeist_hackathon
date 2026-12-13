import { createViewer } from './viewer.js';
import { attachDrag } from './interaction.js';
import { attachCameraRig } from './camrig.js';
import { applyTime, stepAt, fmt } from './lesson.js';
import { icon } from './icons.js';
import { PARTS, PART_IDS, STEPS, STEP_DUR, TOTAL, stepIndexOf, onLessonChange } from './data.js';

const $ = id => document.getElementById(id);

export function initLearn({ lesson, thumbs }) {
  const viewer = createViewer($('learnViewport'));
  const q = new URLSearchParams(location.search);
  const player = { time: Math.max(0, Math.min(TOTAL, +q.get('t') || 0)), playing: false, speed: 1 };
  if (q.get('cam')) { const [x, y, z] = q.get('cam').split(',').map(Number); viewer.camera.position.set(x, y, z); viewer.controls.target.set(1.2, 0.3, 0); viewer.controls.update(); }
  let dirty = true, shownStep = -1, picked = null;

  function rebuildDots() { $('stepDots').innerHTML = STEPS.map(() => '<i></i>').join(''); shownStep = -1; dirty = true; }
  rebuildDots();
  onLessonChange(() => { player.time = 0; player.playing = false; rebuildDots(); refreshPlay(); });

  function setTime(t) { player.time = Math.max(0, Math.min(TOTAL, t)); dirty = true; }
  function refreshPlay() { $('learnPlay').innerHTML = icon(player.playing ? 'pause' : 'play', { size: 16 }); }

  function showPart(id) {
    picked = id; dirty = true;
    const p = PARTS[id], i = stepIndexOf(id);
    $('learnPartInfo').innerHTML = `<h4>${p.name}</h4><p>${p.purpose}</p><small>Used in step ${i + 1}. Source: <a href="#">${STEPS[i].src}${icon('external', { size: 11 })}</a></small>`;
  }

  function render() {
    applyTime(viewer, player.time, lesson, picked ? { [picked]: 0x7ee7dd } : {});
    const k = stepAt(player.time);
    $('learnTime').textContent = `${fmt(player.time)} / ${fmt(TOTAL)}`;
    if (document.activeElement !== $('learnSeek')) $('learnSeek').value = player.time;
    if (k !== shownStep) {
      shownStep = k; const s = STEPS[k];
      $('stepTitle').textContent = `Step ${k + 1} of ${STEPS.length}`;
      document.querySelectorAll('#stepDots i').forEach((d, i) => d.classList.toggle('on', i <= k));
      $('stepThumb').src = thumbs[s.part] || '';
      $('stepText').textContent = s.text;
      $('stepSrc').innerHTML = s.src + icon('external', { size: 11 });
    }
  }

  viewer.onTick(dt => {
    if (player.playing) {
      player.time = Math.min(TOTAL, player.time + dt * player.speed); dirty = true;
      if (player.time >= TOTAL) { player.playing = false; refreshPlay(); }
    }
    if (dirty) { dirty = false; render(); }
  });

  attachDrag(viewer, { canDrag: () => false, onTap: showPart });
  let learnActive = false;
  attachCameraRig(viewer, $('learnViewCube'), { active: () => learnActive });

  $('learnPlay').onclick = () => {
    if (!player.playing && player.time >= TOTAL) setTime(0);
    player.playing = !player.playing; refreshPlay();
  };
  $('learnSeek').oninput = e => setTime(+e.target.value);
  $('speedSel').onchange = e => player.speed = +e.target.value;
  $('prevBtn').onclick = () => { const k = stepAt(player.time); setTime(player.time - k * STEP_DUR > 0.6 ? k * STEP_DUR : Math.max(0, k - 1) * STEP_DUR); };
  $('nextBtn').onclick = () => setTime(Math.min(stepAt(player.time) + 1, STEPS.length - 1) * STEP_DUR);
  $('resetViewBtn').onclick = () => viewer.resetView();
  $('fsBtn').onclick = () => $('learnViewport').requestFullscreen?.();

  // Rovo (simulated: answers come only from the approved lesson text)
  $('rovoSuggest').innerHTML = ['Why is this step required?', 'What torque should I use?'].map(q => `<button type="button">${q}</button>`).join('');
  $('rovoBtn').onclick = () => { $('rovoPanel').hidden = !$('rovoPanel').hidden; };
  $('rovoClose').onclick = () => $('rovoPanel').hidden = true;
  $('rovoSuggest').onclick = e => { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); };
  $('rovoForm').onsubmit = e => { e.preventDefault(); if ($('rovoInput').value.trim()) ask($('rovoInput').value); };

  function ask(q) {
    $('rovoInput').value = q;
    const ql = q.toLowerCase();
    let i = PART_IDS.findIndex(id => ql.includes(PARTS[id].name.toLowerCase()));
    if (i < 0) i = stepAt(player.time);
    const s = STEPS[i];
    const outside = /torque|grease|lubric|temperature|tolerance|force|part number|grade|speed|rpm/.test(ql);
    $('rovoOut').innerHTML = outside
      ? `<p>The approved page for step ${i + 1} does not cover this.</p><p class="unc">${icon('warning', { size: 13 })}Uncertain: ${s.unc} Please confirm with your supervisor before continuing.</p><small>Checked: ${s.src}</small>`
      : `<p><b>Step ${i + 1}: ${s.title}.</b> ${s.why}</p><p class="unc">${icon('warning', { size: 13 })}Not covered: ${s.unc}</p><small>Source: <a href="#">${s.src}${icon('external', { size: 11 })}</a></small>`;
  }

  return {
    enter() {
      $('learnBadge').textContent = lesson.published ? `Published v${lesson.published.version}` : 'Draft preview';
      $('learnBadge').classList.toggle('pub', !!lesson.published);
      dirty = true; shownStep = -1; learnActive = true;
    },
    leave() { player.playing = false; refreshPlay(); learnActive = false; },
  };
}
