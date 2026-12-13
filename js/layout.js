// Converts a LessonSpec (ordered archetype instances + requirements) into the concrete geometry and
// placement data the viewer/practice/learn modules need: assembled (axis) positions, exploded start
// positions, bench positions, dimensions and physical blocking rules. This is what makes a different
// source document produce a genuinely different 3D lesson: different part count, different archetypes,
// different order, different dimensions all flow straight through into different layout numbers.
import { LIBRARY } from './library.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Width used to pack a part's own slot along the axis. The shaft is deliberately excluded here: it is
// the spine other parts thread onto, not a segment that comes before or after them, so it is laid out
// separately (see buildLayout) and does not consume axis space the way a housing/gear/bearing/cover does.
const axisWidth = (archId, d) => archId === 'shaft' ? 0 : (d.w ?? d.len ?? (d.rOut ? 0.35 : 0.3));

// Lays non-fastener steps out along a shared +X axis, each occupying a slot sized from its own
// dimensions, mirroring how the original hand-authored gearbox was built but driven by the document
// instead of hardcoded per-part numbers. A housing (if present) anchors the layout -- everything else
// is packed left-to-right starting just inside its bore, the same arrangement the original hand-built
// gearbox used (housing, then shaft hardware threaded through it, then a cover on the open end).
export function buildLayout(spec) {
  const parts = {};
  const dim = {};
  const partIds = [];
  const idOf = (archetypeId, n) => n === 0 ? archetypeId : `${archetypeId}${n + 1}`;
  const seen = {};

  // Pass 1: compute each part's own dimensions (independent of layout position).
  for (const step of spec.steps) {
    const arch = LIBRARY[step.archetypeId];
    const n = (seen[step.archetypeId] = (seen[step.archetypeId] || 0));
    seen[step.archetypeId]++;
    const id = idOf(step.archetypeId, n);
    partIds.push(id);
    step.partId = id;

    const base = arch.dims();
    const scale = step.dims.diameterMm ? step.dims.diameterMm / 20 / 20 : 1;   // scale factor vs the 20mm-per-unit default sizing
    const lenScale = step.dims.lengthMm ? step.dims.lengthMm / 20 / (base.len || 1) : 1;
    const d = {};
    for (const [k, v] of Object.entries(base)) d[k] = typeof v === 'number' && /^r|^len$|^w$|^h$/.test(k)
      ? v * (k === 'len' ? lenScale : scale) : v;
    if (step.dims.count) d.count = step.dims.count;
    if (step.fastenerCount) d.boltCount = step.fastenerCount;
    dim[id] = d;
  }

  // Pass 2: pack axis positions. Non-shaft, axis-mounted parts (housing, gear, bearing, retainer,
  // cover, ...) are placed left-to-right in document order, each occupying its own thickness. A shaft,
  // if the document has one, spans the whole packed range so everything threads onto it, matching how
  // a real shaft-and-housing assembly is actually built.
  let cursor = 0;
  const shaftIds = [];
  for (const step of spec.steps) {
    const id = step.partId, arch = LIBRARY[step.archetypeId], d = dim[id];
    if (step.archetypeId === 'shaft') { shaftIds.push(id); continue; }        // placed after the pass, once the span is known
    if (arch.axis === 'x') {
      const width = axisWidth(step.archetypeId, d);
      d.x = cursor + width / 2;
      cursor += width + 0.08;
    } else {
      d.x = cursor;                                            // drop-in parts (keys, dowels, ...) sit near the current axis position
    }
  }
  const spanStart = 0, spanEnd = Math.max(cursor, 1);
  for (const id of shaftIds) {
    const d = dim[id];
    d.len = Math.max(d.len || 0, (spanEnd - spanStart) + 2.2);              // long enough that both ends protrude past the assembly
    d.collarW = d.collarW ?? 0.2;
    d.x = (spanStart + spanEnd) / 2;                                        // centred on the parts it carries
  }

  // Centre the whole assembly around x=0 so the camera framing used across views still looks right
  // regardless of how many parts a document produced.
  const xs = partIds.map(id => dim[id].x).filter(x => x !== undefined);
  const mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
  for (const id of partIds) if (dim[id].x !== undefined) dim[id].x -= mid;

  // Exploded (lesson start), bench (practice start) and assembled positions, spread out above/around
  // the axis so parts don't overlap visually -- the same scheme the hand-authored gearbox used, just
  // generalized to however many parts this document actually produced.
  // All axis-mounted parts enter from the same side and travel in the same direction (+x -> toward
  // the housing's open end), the way a real shaft-and-housing assembly is actually built: every part
  // threads on from the open end and slides down to its seat. This also means a part physically
  // blocks any later part that needs to travel further down the shaft to reach its own seat -- which
  // is exactly the condition the physical "blockedBy" check in practice.js relies on. Earlier, an
  // alternating-by-index entry direction made that relationship inconsistent with the document's own
  // stated prerequisites and caused a fitted part to not actually block a later one.
  const n = partIds.length;
  partIds.forEach((id, i) => {
    const step = spec.steps[i];
    const arch = LIBRARY[step.archetypeId];
    const d = dim[id];
    const as = [d.x, 0, 0];
    const spread = clamp(n, 3, 10);
    const exY = 2.2 + (i % 3) * 0.6, exX = (i - (n - 1) / 2) * (10 / spread);
    const ex = [exX, exY, 0];
    const benchY = (i % 2 === 0 ? -1 + (i % 4) * 0.5 : 2.2 + (i % 3) * 0.5);
    const pr = [exX * 0.9, benchY, 0];
    parts[id] = {
      name: step.name.replace(/\b\w/g, c => c.toUpperCase()),
      archetypeId: step.archetypeId,
      as, ex, pr,
      via: arch.axis === 'x' ? [ex[0], 0, 0] : null,
      rot0: arch.oriented ? Math.PI : 0,          // oriented parts always start reversed, so Practice always has a real orientation check to make
      oriented: !!arch.oriented,
      entry: arch.axis === 'x' ? 1 : null,
      needsPrior: step.requirements.needsPrior !== null ? partIds[step.requirements.needsPrior] : undefined,
      blockedBy: Object.keys(step.requirements.blockedBy || {}).length
        ? Object.fromEntries(Object.keys(step.requirements.blockedBy).map(idx => [partIds[+idx], 0.5]))
        : undefined,
      purpose: step.text,
    };
  });

  return { parts, dim, partIds };
}
