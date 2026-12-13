// The active lesson's data. Unlike the original hackathon build, none of this is hardcoded: it is
// populated by loadLessonFromDocument() below, which runs a real document (fetched from Confluence,
// or a local sample/pasted document in that same shape) through extract.js and layout.js. Everything
// here is mutated in place (not reassigned), so other modules that imported these bindings once at
// module-load time keep seeing live data after a new document is loaded -- see js/viewer.js,
// js/learn.js, js/practice.js, js/studio.js and js/lesson.js, none of which needed to change their
// import style for this to work.
import { extractLesson } from './extract.js';
import { fetchConfluencePage } from './confluence.js';
import { buildLayout } from './layout.js';
import { LIBRARY } from './library.js';

export const STEP_DUR = 4;                 // seconds per step
export const PART_IDS = [];
export const PARTS = {};
export const DIM = {};
export const STEPS = [];
export const CORRIDOR = 4.6;   // how far from its seat a part can be and still slide in along the axis
export let BOLT_COUNT = 6;
export let BOLT_STAR_ORDER = [0, 3, 1, 4, 2, 5];
export let TOTAL = STEP_DUR;
export let DOC_META = { title: 'No document loaded', url: '#' };

const starPattern = n => {                                   // opposite-corner-first order for any bolt count
  const order = []; for (let i = 0; i < Math.ceil(n / 2); i++) { order.push(i); if (i + Math.ceil(n / 2) < n) order.push(i + Math.ceil(n / 2)); }
  return order;
};

const listeners = [];
export function onLessonChange(fn) { listeners.push(fn); }
function notify() { listeners.forEach(fn => fn()); }

// Rewrites PART_IDS/PARTS/DIM/STEPS/BOLT_* in place from a freshly built layout + spec, so every
// module holding a reference to these exported objects sees the new document's lesson immediately.
function applyLayout(layout, spec) {
  PART_IDS.splice(0, PART_IDS.length, ...layout.partIds);
  for (const k of Object.keys(PARTS)) delete PARTS[k];
  Object.assign(PARTS, layout.parts);
  for (const k of Object.keys(DIM)) delete DIM[k];
  Object.assign(DIM, layout.dim);

  STEPS.splice(0, STEPS.length, ...spec.steps.map((s, i) => ({
    part: s.partId, title: `${LIBRARY[s.archetypeId].label.split(' / ')[0].replace(/^./, c => c.toUpperCase())} — step ${i + 1}`,
    text: s.text, src: s.src, srcUrl: s.srcUrl,
    why: describeWhy(s), unc: describeUncertainty(s),
    fastenerCount: s.fastenerCount || 0, fastenerText: s.fastenerText || null,
  })));

  const last = spec.steps.at(-1);
  BOLT_COUNT = last?.fastenerCount || 0;
  BOLT_STAR_ORDER = starPattern(BOLT_COUNT || 1);
  TOTAL = STEP_DUR * STEPS.length;
  DOC_META = { title: spec.title, url: spec.url };
  notify();
}

// Plain-language "why"/"uncertain" text generated from what the extractor actually found, not
// hand-written per document -- this keeps the Learn view's Rovo-style citations honest about a
// document the extractor has never seen before.
function describeWhy(step) {
  const bits = [];
  if (step.requirements.needsPrior !== null) bits.push('it depends on a part fitted in an earlier step');
  if (Object.keys(step.requirements.blockedBy || {}).length) bits.push('fitting it out of order would block a later step');
  if (step.requirements.orientationNote) bits.push(`the document specifies orientation ("${step.requirements.orientationNote}")`);
  if (step.fastenerCount) bits.push(`it is secured with ${step.fastenerCount} fasteners once fitted`);
  return bits.length ? `Extracted from the document: ${bits.join('; ')}.` : 'Extracted from the document as a required assembly step.';
}
function describeUncertainty(step) {
  if (step.requirements.orientationWarning) return 'The document warns this part can be fitted the wrong way round, but does not give a torque or fit tolerance.';
  return 'The document does not state a torque, fit tolerance, or material grade for this step.';
}

export const partName = id => PARTS[id]?.name || id;
export const stepIndexOf = id => STEPS.findIndex(s => s.part === id);

// Loads a document (see confluence.js for the `source` shapes) and rebuilds the active lesson from it.
// This is the one function that needs to change to call a real Forge Confluence resolver instead of
// the REST fetch / local sample fallback in confluence.js; everything downstream is unaffected.
export async function loadLessonFromDocument(source) {
  const doc = await fetchConfluencePage(source);
  const spec = extractLesson(doc.html, { docTitle: doc.title, docUrl: doc.url });
  if (!spec.steps.length) throw new Error('No recognized components found in this document. Supported components: ' + Object.values(LIBRARY).map(l => l.label.split(' / ')[0]).join(', ') + '.');
  const layout = buildLayout(spec);
  applyLayout(layout, spec);
  return { title: spec.title, stepCount: spec.steps.length, partCount: layout.partIds.length };
}
