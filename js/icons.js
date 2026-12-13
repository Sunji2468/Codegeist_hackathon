// Small inline-SVG icon set, replacing emoji with a consistent vector style (1.6px stroke,
// rounded joins, 20x20 viewBox unless noted). Usage: icon('pinch') -> an <svg> string.
const ICONS = {
  // nav / brand
  logo: '<path d="M10 1 L18 5.5 L18 14.5 L10 19 L2 14.5 L2 5.5 Z"/><path d="M10 1 V19 M2 5.5 L10 10 L18 5.5 M2 14.5 L10 10"/>',
  home: '<path d="M3 10 L10 3.5 L17 10"/><path d="M5 8.5 V17 H15 V8.5"/><path d="M8 17 V12.5 H12 V17"/>',
  studio: '<path d="M4 15.5 L4 12.3 L13.3 3 C14 2.3 15.1 2.3 15.8 3 L17 4.2 C17.7 4.9 17.7 6 17 6.7 L7.7 16 Z"/><path d="M12 5 L15 8"/><path d="M4 15.5 L2.5 17.5 L4.5 16.5 Z" fill="currentColor" stroke="none"/>',
  learn: '<path d="M4 4 L16 10 L4 16 Z"/>',
  practice: '<path d="M6 11.5 V5 C6 4.2 6.7 3.5 7.5 3.5 C8.3 3.5 9 4.2 9 5 V10.5"/><path d="M9 10.5 V4 C9 3.2 9.7 2.5 10.5 2.5 C11.3 2.5 12 3.2 12 4 V10.5"/><path d="M12 10.5 V4.6 C12 3.8 12.7 3.1 13.5 3.1 C14.3 3.1 15 3.8 15 4.6 V11.8"/><path d="M15 11.8 V7.6 C15 6.8 15.6 6.2 16.3 6.4 C16.9 6.6 17 7.3 17 8 L16.8 13.2 C16.6 15.5 15 17 13 17 H10.8 C9.2 17 8.3 16.5 7.3 15.3 L4.4 11.9 C3.9 11.2 4 10.5 4.5 10.1 C5 9.7 5.7 9.8 6.2 10.4"/>',

  // top-right / misc
  help: '<circle cx="10" cy="10" r="8.2"/><path d="M7.6 7.8 C7.6 6.3 8.7 5.4 10 5.4 C11.4 5.4 12.4 6.3 12.4 7.5 C12.4 8.9 10.6 9.1 10.1 10.4 C9.95 10.8 9.95 11.2 9.95 11.5"/><circle cx="10" cy="14" r="0.6" fill="currentColor" stroke="none"/>',

  // actions
  publish: '<path d="M10 2 L14.5 6.5 L11.5 6.5 L11.5 12 L8.5 12 L8.5 6.5 L5.5 6.5 Z"/><path d="M4 14 V17 H16 V14"/>',
  ai: '<path d="M10 2 L11.4 7.3 L16.5 5.5 L12.9 9.6 L18 11 L12.6 11.9 L14.8 17 L10 13.4 L5.2 17 L7.4 11.9 L2 11 L7.1 9.6 L3.5 5.5 L8.6 7.3 Z"/>',
  mic: '<rect x="7.3" y="2.5" width="5.4" height="9" rx="2.7"/><path d="M5 9.5 C5 12.5 7.2 14.5 10 14.5 C12.8 14.5 15 12.5 15 9.5"/><path d="M10 14.5 V17.5 M7 17.5 H13"/>',
  record: '<circle cx="10" cy="10" r="5.6" fill="currentColor" stroke="none"/>',
  close: '<path d="M5 5 L15 15 M15 5 L5 15"/>',
  reset: '<path d="M16 6 A7 7 0 1 0 17 11"/><path d="M16.3 2.5 L16.3 6.5 L12.3 6.3"/>',
  fullscreen: '<path d="M3 7 V3 H7 M13 3 H17 V7 M17 13 V17 H13 M7 17 H3 V13"/>',
  camera: '<rect x="2.5" y="5.5" width="12" height="9.5" rx="1.6"/><path d="M14.5 8.5 L18 6.3 V13.3 L14.5 11.2"/><circle cx="8.5" cy="10.2" r="2.6"/>',

  // delivery / docs
  confluence: '<path d="M4 13.6 C7 8 13 7 16.5 10.2" /><path d="M16.5 10.2 L14.3 9.8 M16.5 10.2 L15.3 12.1"/><path d="M16 6.4 C13 12 7 13 3.5 9.8"/><path d="M3.5 9.8 L5.7 10.2 M3.5 9.8 L4.7 7.9"/>',
  link: '<path d="M8.3 11.7 L11.7 8.3"/><path d="M9 6.3 L10.4 4.9 A3 3 0 1 1 15.1 9.6 L13.7 11"/><path d="M11 13.7 L9.6 15.1 A3 3 0 1 1 4.9 10.4 L6.3 9"/>',

  // 3D / camera-rig view cube
  viewFront: '<rect x="4.2" y="4.2" width="11.6" height="11.6" rx="1"/>',
  viewLeft: '<path d="M4 10 L9 5.5 V14.5 Z"/><path d="M9 5.5 L16 7.2 V12.8 L9 14.5"/>',
  viewRight: '<path d="M16 10 L11 5.5 V14.5 Z"/><path d="M11 5.5 L4 7.2 V12.8 L11 14.5"/>',
  viewTop: '<path d="M10 3 L17 6.5 L10 10 L3 6.5 Z"/><path d="M3 6.5 V13 L10 16.5 V10 M17 6.5 V13 L10 16.5"/>',
  viewBack: '<rect x="4.2" y="4.2" width="11.6" height="11.6" rx="1"/><path d="M7 7 L13 13 M13 7 L7 13"/>',

  // playback
  play: '<path d="M6 4 L16 10 L6 16 Z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="5.5" y="4" width="3.4" height="12" rx="0.8" fill="currentColor" stroke="none"/><rect x="11.1" y="4" width="3.4" height="12" rx="0.8" fill="currentColor" stroke="none"/>',
  prev: '<path d="M14 4 L7 10 L14 16" /><path d="M6.5 4 V16"/>',
  next: '<path d="M6 4 L13 10 L6 16" /><path d="M13.5 4 V16"/>',
  check: '<path d="M4 10.5 L8 14.5 L16 5.5"/>',
  undo: '<path d="M4.5 9 A6 6 0 1 1 6 14"/><path d="M4.5 9 L4.5 5 M4.5 9 L8.3 9"/>',
  arrowLeft: '<path d="M12.5 5 L7 10 L12.5 15"/>',
  arrowRight: '<path d="M7.5 5 L13 10 L7.5 15"/>',

  // gesture mapping icons
  gesturePoint: '<path d="M9 17 V10.5 C9 9.7 9.7 9 10.5 9 C11.3 9 12 9.7 12 10.5 V13"/><path d="M12 13 V9.5 C12 8.7 12.7 8 13.5 8 C14.3 8 15 8.7 15 9.5 V13"/><path d="M15 13.2 V10.3 C15 9.5 15.6 8.9 16.3 9.1 C16.9 9.3 17 10 17 10.6 L16.8 14.2 C16.6 16.3 15.3 17.5 13.5 17.5 H12.3 C11 17.5 10.3 17.1 9.5 16.1 L6.6 12.6 C6.1 11.9 6.2 11.3 6.6 11 C7.1 10.6 7.7 10.7 8.2 11.2 L9 12.1"/><path d="M9 10.5 V4 C9 3.2 9.7 2.5 10.5 2.5 C11.3 2.5 12 3.2 12 4 V9"/>',
  gesturePinch: '<path d="M7 3.5 L10 9"/><path d="M13 3.5 L10 9"/><path d="M10 9 V13"/><ellipse cx="10" cy="13" rx="4.6" ry="3.2"/>',
  gestureMove: '<path d="M10 2.5 V17.5 M3 10 H17"/><path d="M10 2.5 L8 5 M10 2.5 L12 5 M10 17.5 L8 15 M10 17.5 L12 15 M3 10 L5.5 8 M3 10 L5.5 12 M17 10 L14.5 8 M17 10 L14.5 12"/>',
  gestureTwist: '<path d="M14.5 5 A6.3 6.3 0 1 0 15.3 11"/><path d="M14.8 2 L14.8 5.6 L11.2 5.3"/>',
  gestureOpen: '<path d="M6 11.5 V5 C6 4.2 6.7 3.5 7.5 3.5 C8.3 3.5 9 4.2 9 5 V10.5"/><path d="M9 10.5 V4 C9 3.2 9.7 2.5 10.5 2.5 C11.3 2.5 12 3.2 12 4 V10.5"/><path d="M12 10.5 V4.6 C12 3.8 12.7 3.1 13.5 3.1 C14.3 3.1 15 3.8 15 4.6 V11.8"/><path d="M15 11.8 V7.6 C15 6.8 15.6 6.2 16.3 6.4 C16.9 6.6 17 7.3 17 8 L16.8 13.2 C16.6 15.5 15 17 13 17 H10.8 C9.2 17 8.3 16.5 7.3 15.3 L4.4 11.9 C3.9 11.2 4 10.5 4.5 10.1 C5 9.7 5.7 9.8 6.2 10.4"/>',
  gestureFist: '<path d="M6 13 C5 13 4.4 12.2 4.6 11.3 L5.3 9 C5.5 8.2 6.3 7.7 7.1 7.9 L13 9.3 C13.8 9.5 14.3 10.3 14.1 11.1 L13.6 13.2"/><path d="M13.6 13.4 C15.3 13.4 16.5 14.8 16.2 16.4 C15.9 17.8 14.6 18.6 13.2 18.3 L9 17.3 C7 16.8 5.6 15.1 5.7 13 L6 13"/><path d="M7.5 10.3 L8 12.2 M9.8 10.8 L10.3 12.7 M12.1 11.3 L12.5 13.1"/>',
  gesturePush: '<path d="M4 10 H13"/><path d="M10 6.5 L14 10 L10 13.5"/><path d="M15.5 6 V14"/>',

  // library / part placeholders (fallback if a thumbnail fails to render)
  mouse: '<rect x="5" y="2.5" width="10" height="15" rx="5"/><path d="M10 2.5 V8"/>',
  external: '<path d="M8 5 H15 V12"/><path d="M15 5 L6 14"/>',
  warning: '<path d="M10 2.5 L18 16.5 H2 Z"/><path d="M10 8 V12 M10 14.3 V14.5"/>',
  hand: '<path d="M6 11.5 V5 C6 4.2 6.7 3.5 7.5 3.5 C8.3 3.5 9 4.2 9 5 V10.5"/><path d="M9 10.5 V4 C9 3.2 9.7 2.5 10.5 2.5 C11.3 2.5 12 3.2 12 4 V10.5"/><path d="M12 10.5 V4.6 C12 3.8 12.7 3.1 13.5 3.1 C14.3 3.1 15 3.8 15 4.6 V11.8"/><path d="M15 11.8 V7.6 C15 6.8 15.6 6.2 16.3 6.4 C16.9 6.6 17 7.3 17 8 L16.8 13.2 C16.6 15.5 15 17 13 17 H10.8 C9.2 17 8.3 16.5 7.3 15.3 L4.4 11.9 C3.9 11.2 4 10.5 4.5 10.1 C5 9.7 5.7 9.8 6.2 10.4"/>',
};

export function icon(name, { size = 18, cls = '' } = {}) {
  const body = ICONS[name] || '';
  return `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// Replaces every [data-icon="name"] placeholder in the document (or a given root) with its SVG,
// keeping any text already in the element and inserting the icon before it.
export function mountIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    if (el.querySelector('svg.icon')) return;                  // already mounted
    const name = el.dataset.icon, size = +(el.dataset.iconSize || 18);
    el.insertAdjacentHTML('afterbegin', icon(name, { size }));
  });
}
