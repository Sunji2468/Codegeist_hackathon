import { HandTracker } from './hands.js';
import { makeThumbnails } from './viewer.js';
import { loadLesson } from './lesson.js';
import { loadLessonFromDocument, onLessonChange } from './data.js';
import { initStudio } from './studio.js';
import { initLearn } from './learn.js';
import { initPractice } from './practice.js';
import { mountIcons } from './icons.js';

mountIcons();

const tracker = new HandTracker();
const lesson = loadLesson();
const thumbs = {};                 // mutated in place, like data.js's PARTS -- see makeThumbnails below
const banner = document.getElementById('glBanner');
const views = { home: {} };

function refreshThumbs() {
  for (const k of Object.keys(thumbs)) delete thumbs[k];
  try { Object.assign(thumbs, makeThumbnails()); } catch (e) { console.error('Thumbnail render failed', e); }
}

try {
  // The active lesson starts empty (see data.js); load the default sample document before building
  // any view, so Learn/Practice/Studio have real content on first paint instead of nothing.
  await loadLessonFromDocument({ sample: 'gearbox' });
  refreshThumbs();
  onLessonChange(refreshThumbs);
  const shared = { tracker, lesson, thumbs };
  views.studio = initStudio(shared);
  views.learn = initLearn(shared);
  views.practice = initPractice(shared);
} catch (e) {
  console.error(e);
  banner.hidden = false; banner.textContent = '3D could not start: ' + e.message;
}

let current = null;
export function go(name) {
  if (!views[name]) name = 'home';
  if (current) views[current].leave?.();
  current = name;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name && !b.classList.contains('brand') && !b.closest('.cards3')));
  views[name].enter?.();
  history.replaceState(null, '', '#' + name);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); });
go(location.hash.slice(1) || 'home');

if (location.search.includes('e2e')) import('../test/e2e.js');
