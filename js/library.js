// The supported component library for the hackathon: a fixed set of part archetypes the extractor
// can recognize in a document and instantiate with document-driven dimensions and placement. This is
// the trade-off the brief calls out explicitly: we don't generate arbitrary 3D models from text, we
// match document language against a small library of parameterized shapes.
//
// Each archetype declares:
//   match      regexes/keywords used to recognize this part type from a line of instruction text
//   axis       'x' (slides along the shared assembly axis) or null (set down in place, not slid in)
//   oriented   true if the part has a correct and incorrect facing that the document can call out
//   fastener   true if this archetype represents a set of bolts/screws fastening the previous part
//   dims(spec) default geometry parameters, optionally overridden by numbers found in the document
//   build      see viewer.js buildPart() for the geometry builder keyed by archetype id
export const LIBRARY = {
  housing: {
    label: 'Housing / casing', axis: 'x', oriented: true, fastener: false,
    match: [/\bhousing\b/i, /\bcasing\b/i, /\bbody\b/i, /\benclosure\b/i, /\bbase\b/i, /\bbracket\b/i, /\bframe\b/i],
    dims: () => ({ rOut: 1.3, rBore: 0.75, len: 1.6, flangeR: 1.5, flangeW: 0.2 }),
  },
  // Declared before `shaft` so "drive pin" / "locating pin" resolve to a small drop-in key rather
  // than the shaft's own, broader "pin" pattern (see the negative lookbehind on shaft's pattern below).
  key: {
    label: 'Key / wedge', axis: null, oriented: false, fastener: false,
    match: [/\bkey\b/i, /\bwedge\b/i, /\bdowel\b/i, /\b(?:drive|locating) pin\b/i],
    dims: () => ({ w: 0.11, h: 0.075, len: 0.46 }),
  },
  shaft: {
    label: 'Shaft / rod', axis: 'x', oriented: true, fastener: false,
    match: [/\bshaft\b/i, /\bspindle\b/i, /\baxle\b/i, /\brod\b/i, /(?<!drive |locating )\bpin(?!ion)\b/i],
    dims: () => ({ r: 0.35, len: 5.0, collarR: 0.55, collarW: 0.2 }),
  },
  gear: {
    label: 'Gear / pulley / sprocket', axis: 'x', oriented: true, fastener: false,
    match: [/\bgear\b/i, /\bpulley\b/i, /\bsprocket\b/i, /\bcog\b/i, /\bimpeller\b/i],
    dims: () => ({ rTip: 1.0, rRoot: 0.84, hole: 0.36, bodyW: 0.35, hubR: 0.55, hubW: 0.3 }),
  },
  retainer: {
    label: 'Retaining ring / snap ring / clip', axis: 'x', oriented: false, fastener: false,
    match: [/\bretain(ing|er)\b/i, /\bsnap[- ]ring\b/i, /\bcirclip\b/i, /\bc[- ]clip\b/i, /\block ?washer\b/i],
    dims: () => ({ rOut: 0.68, rIn: 0.56, w: 0.06 }),
  },
  bearing: {
    label: 'Bearing / bushing', axis: 'x', oriented: false, fastener: false,
    match: [/\bbearing\b/i, /\bbushing\b/i, /\bbush\b/i, /\bseal\b/i],
    dims: () => ({ rOut: 0.72, rRace: 0.55, rInnerOut: 0.45, rIn: 0.36, w: 0.3 }),
  },
  cover: {
    label: 'Cover / plate / lid', axis: 'x', oriented: false, fastener: false,
    match: [/\bcover\b/i, /\bplate\b/i, /\blid\b/i, /\bcap\b/i, /\bend ?cap\b/i, /\bflange plate\b/i],
    dims: () => ({ r: 1.3, hole: 0.36, w: 0.2 }),
  },
  // Not a physical part on its own; recognized when a step is about fastening (bolts/screws/nuts)
  // rather than placing a new component. Produces the bolt-tightening sub-step in the 3D scene.
  fastenerSet: {
    label: 'Bolts / screws', axis: null, oriented: false, fastener: true,
    match: [/\bbolt(s)?\b/i, /\bscrew(s)?\b/i, /\bnut(s)?\b/i, /\bfasten(er|ers|ing)?\b/i, /\btighten\b/i],
    dims: () => ({ count: 6 }),
  },
};

export const LIBRARY_IDS = Object.keys(LIBRARY);

// Common assembly-instruction verbs that introduce the component actually being acted on in this step
// ("Insert the shaft...", "Press the bearing...", "Fit the end cover..."). Other parts are often
// mentioned later in the same sentence as a reference point ("...through the housing bore"), so the
// subject -- the first component named right after one of these verbs -- is what should classify the
// step, not whichever archetype word appears anywhere in the sentence.
const SUBJECT_VERB_RE = /\b(?:place|position|set|lay|fit|insert|slide|line up|snap|press|tighten|screw|bolt|secure|install|attach|mount)\b\s+(?:up\s+)?(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9 .'-]{2,40}?)(?=\s+(?:on|onto|into|through|in|over|against|until|before|after|from|with|,|\.|$))/i;

// Returns the best-matching archetype id for a line of text, or null if nothing in the library matches.
// First tries to classify by the sentence's subject (the component right after the main verb), which
// resolves the common case where a step about one part also mentions another ("insert the shaft
// through the housing bore"). Falls back to whole-sentence matching, in declaration order, only if the
// subject itself doesn't match anything in the library.
export function matchArchetype(text) {
  const subj = text.match(SUBJECT_VERB_RE);
  if (subj) {
    const phrase = subj[1];
    for (const id of LIBRARY_IDS) if (LIBRARY[id].match.some(re => re.test(phrase))) return id;
  }
  for (const id of LIBRARY_IDS) {
    const arch = LIBRARY[id];
    if (arch.match.some(re => re.test(text))) return id;
  }
  return null;
}

// Extracts a human-readable component name from a line, e.g. "Insert the output shaft into the housing"
// -> "output shaft". Prefers the sentence's subject phrase (see matchArchetype) when it actually
// matches the given archetype, so a step about the shaft is named "the shaft", not "the housing" just
// because the housing is mentioned later in the same sentence. Falls back to the archetype label.
export function extractComponentName(text, archetypeId) {
  const arch = LIBRARY[archetypeId];
  const subj = text.match(SUBJECT_VERB_RE);
  if (subj && arch.match.some(re => re.test(subj[1]))) return subj[1].trim();
  for (const re of arch.match) {
    const m = text.match(new RegExp('((?:\\b[a-z]+\\b\\s+){0,2}' + re.source.replace(/^\\b|\\b$/g, '') + ')', 'i'));
    if (m) return m[1].trim().replace(/^(the|a|an)\s+/i, '');
  }
  return arch.label.split(' / ')[0];
}

// Pulls out dimension overrides mentioned in the text, e.g. "35 mm shaft" or "6 bolts".
// Supported units: mm (converted to the viewer's abstract world units at 1 unit = 20mm, chosen so the
// default gearbox-sized parts stay roughly the same visual scale as before).
const MM_TO_UNIT = 1 / 20;
export function extractDimensionHints(text) {
  const hints = {};
  const dia = text.match(/(\d+(?:\.\d+)?)\s*mm\s*(?:diameter|dia\.?|bore)?/i);
  if (dia) hints.diameterMm = parseFloat(dia[1]);
  const count = text.match(/(\d+)\s*(?:bolts?|screws?|nuts?)/i);
  if (count) hints.count = parseInt(count[1], 10);
  const len = text.match(/(\d+(?:\.\d+)?)\s*mm\s*long/i);
  if (len) hints.lengthMm = parseFloat(len[1]);
  return hints;
}
export { MM_TO_UNIT };
