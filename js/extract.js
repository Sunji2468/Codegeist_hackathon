// Turns a Confluence document (HTML in Confluence's storage format, or plain text as a fallback)
// into a LessonSpec: an ordered list of steps, each naming a component from the supported library,
// the instruction text, a derived prerequisite/placement/orientation requirement, a source reference
// (the heading the step falls under, so Learn and Practice can cite real sections of the real page),
// and a validation rule used by Practice Lab's physics (what blocks this part, what it needs first,
// whether it must be correctly oriented to seat).
//
// This is intentionally a rule-based parser, not a call to a language model: it recognizes ordered-list
// items and heading-delimited sections, matches each item's text against the supported component
// library, and infers prerequisites from explicit language ("before", "after", "first") plus the
// natural document order. Swapping this for a real LLM call later only means replacing `extractLesson`
// with something that returns the same LessonSpec shape.
import { LIBRARY, matchArchetype, extractComponentName, extractDimensionHints } from './library.js';

const STEP_DUR = 4;   // seconds per step in the 3D playback timeline

// ---------- HTML parsing (Confluence storage format is XHTML: <ol><li>, <h1>-<h3>, etc.) ----------
function parseStoredHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sections = [];                       // { heading, items: [{ text, index }] }
  let current = { heading: null, items: [] };
  const flush = () => { if (current.items.length) sections.push(current); };

  const walk = root => {
    for (const el of root.children) {
      if (/^H[1-4]$/.test(el.tagName)) { flush(); current = { heading: el.textContent.trim(), items: [] }; }
      else if (el.tagName === 'OL' || el.tagName === 'UL') {
        for (const li of el.querySelectorAll(':scope > li')) current.items.push({ text: li.textContent.replace(/\s+/g, ' ').trim() });
      } else if (el.tagName === 'TABLE') {
        // Confluence often lists prerequisites or a parts/BOM table; treat each data row as a candidate line
        for (const row of el.querySelectorAll('tbody tr')) {
          const cells = [...row.querySelectorAll('td,th')].map(c => c.textContent.trim());
          if (cells.length) current.items.push({ text: cells.join(' — '), table: true });
        }
      } else if (el.children.length) walk(el);
      else if (el.tagName === 'P' && el.textContent.trim()) current.items.push({ text: el.textContent.trim(), note: true });
    }
  };
  walk(doc.body);
  flush();
  return sections;
}

// ---------- plain-text fallback (one step per line, '#' or leading number for headings) ----------
function parsePlainText(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const sections = []; let current = { heading: null, items: [] };
  const flush = () => { if (current.items.length) sections.push(current); };
  for (const line of lines) {
    if (/^#{1,4}\s/.test(line) || /^[A-Z][A-Za-z ]{3,40}:$/.test(line)) { flush(); current = { heading: line.replace(/^#+\s*/, '').replace(/:$/, ''), items: [] }; }
    else current.items.push({ text: line.replace(/^\d+[.)]\s*/, '').replace(/^[-*]\s*/, '') });
  }
  flush();
  return sections;
}

const PREREQ_RE = /\b(?:before|prior to|must(?: be done)? before)\s+(?:the\s+)?([a-z][a-z ]{2,30}?)\s+(?:is|are|can be)/i;
const AFTER_RE = /\b(?:after|once|only once)\s+(?:the\s+)?([a-z][a-z ]{2,30}?)\s+(?:is|are|has been|have been)/i;
// A direct warning ("do not fit X until/before Y", "X must not go on before Y") naming the part that
// must not yet be present. Distinct from PREREQ_RE's "before X is done" phrasing, which names what
// must happen first rather than what must not have already happened.
const DO_NOT_RE = /\b(?:do not|don't|never)\s+(?:fit|install|place|attach)\s+(?:the\s+)?([a-z][a-z ]{2,30}?)\s+(?:onto|on|into|in)\b[^.]*\bbefore\b/i;
const ORIENT_RE = /\b(facing|with the|oriented|collar on|flanged side|shoulder (?:on|facing))\b/i;
const WRONG_WAY_RE = /\breversed|wrong way|upside down|backwards?\b/i;

// Builds the derived validation/placement data for one recognized step.
// "after/once X" refers to something already placed, so it only searches earlier steps (`priorByName`).
// "before X" is a forward reference by nature ("fit the retaining ring before the bearing is pressed
// in") -- the bearing hasn't been reached yet when this step is parsed, so that search has to run
// against every step in the document, not just the ones seen so far.
function deriveRequirements(item, archetypeId, stepIndex, priorByName, allByName) {
  const text = item.text;
  const req = { needsPrior: null, blockedBy: {}, orientationNote: null };
  const before = text.match(PREREQ_RE), after = text.match(AFTER_RE);
  const resolve = (name, pool) => { const n = name.trim().toLowerCase(); for (const [label, idx] of pool) if (idx !== stepIndex && (n.includes(label) || label.includes(n))) return idx; return null; };
  if (after) { const idx = resolve(after[1], priorByName); if (idx !== null) req.needsPrior = idx; }
  // "Fit X before Y is done": once Y is in, it is too late to go back and fit X -- X is blocked by Y.
  // (The normal, forward-order case, X then Y, is already covered by sequencing/order checks; this
  // rule only matters if someone tries to install Y first and then come back for X.)
  if (before) { const idx = resolve(before[1], allByName); if (idx !== null) req.blockedBy[idx] = true; }
  // "Do not fit X before this step": X must not already be in place when this step's own part is
  // fitted, i.e. this step's part is physically blocked by X if X was fitted first. This is the direct
  // converse of the "before" case above: there the *other* part gets blocked by this one; here *this*
  // step's own part gets blocked by the named part.
  const doNot = text.match(DO_NOT_RE);
  if (doNot) { const idx = resolve(doNot[1], allByName); if (idx !== null) req.blockedBy[idx] = true; }
  if (ORIENT_RE.test(text)) req.orientationNote = text.match(ORIENT_RE)[0];
  if (WRONG_WAY_RE.test(text)) req.orientationWarning = true;
  return req;
}

// Produces the final LessonSpec from parsed sections. `docTitle`/`docUrl` are used to build real
// source citations (heading-level anchors into the actual source document).
function buildSpec(sections, { docTitle = 'Procedure', docUrl = '#' } = {}) {
  const steps = [];
  let sectionCounter = 0;
  for (const section of sections) {
    sectionCounter++;
    let itemCounter = 0;
    for (const item of section.items) {
      if (item.note || item.table) continue;                 // narrative/table rows inform requirements but aren't steps on their own
      const archetypeId = matchArchetype(item.text);
      if (!archetypeId) continue;                              // only recognized components become 3D steps (supported-library scope)
      itemCounter++;
      const name = extractComponentName(item.text, archetypeId);
      const dims = extractDimensionHints(item.text);
      steps.push({
        archetypeId, name, text: item.text, dims,
        heading: section.heading || docTitle,
        src: `${docTitle} §${sectionCounter}.${itemCounter}`,
        srcUrl: docUrl,
      });
    }
  }

  // Resolve prerequisite language against the sequence we actually produced.
  const allByName = steps.map((s, i) => [s.name.toLowerCase(), i]);
  steps.forEach((s, i) => { s.requirements = deriveRequirements({ text: s.text }, s.archetypeId, i, allByName.slice(0, i), allByName); });

  // A step whose text is really about fastening (bolts/screws) attaches to the step before it rather
  // than becoming its own free-standing part, mirroring how a real procedure reads ("fit the cover,
  // then tighten the six bolts").
  const merged = [];
  for (const s of steps) {
    if (s.archetypeId === 'fastenerSet' && merged.length) { merged[merged.length - 1].fastenerCount = s.dims.count || 6; merged[merged.length - 1].fastenerText = s.text; continue; }
    merged.push(s);
  }
  return { title: docTitle, url: docUrl, steps: merged, raw: { sectionCount: sections.length } };
}

export function extractLesson(source, meta = {}) {
  const isHtml = /<[a-z][\s\S]*>/i.test(source);
  const sections = isHtml ? parseStoredHtml(source) : parsePlainText(source);
  return buildSpec(sections, meta);
}

export { STEP_DUR };
