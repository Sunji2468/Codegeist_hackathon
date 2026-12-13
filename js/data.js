// Lesson content. In production this is extracted from the approved Confluence page.
export const STEP_DUR = 4;                 // seconds per step
export const PART_IDS = ['housing', 'key', 'shaft', 'gear', 'retainer', 'bearing', 'cover'];
export const TOTAL = STEP_DUR * PART_IDS.length;

// Single source of truth for dimensions (world units, axis = X). Geometry and assembled positions both derive from this.
const shaftX = 0.8, collarW = 0.2, collarLocal = -0.7;
const collarLeft = shaftX + collarLocal - collarW / 2;           // 0.0
const housingX = 2.0, housingLen = 1.6, housingEnd = housingX + housingLen / 2;   // 2.8
export const DIM = {
  shaft:   { r: 0.35, len: 5.0, x: shaftX, collarR: 0.55, collarW, collarLocal, keyway: { w: 0.12, h: 0.08, len: 0.5, x: collarLeft + 0.3 } },
  key:     { w: 0.11, h: 0.075, len: 0.46 },
  gear:    { rTip: 1.0, rRoot: 0.84, hole: 0.36, bodyW: 0.35, hubR: 0.55, hubW: 0.3, x: collarLeft - 0.35 / 2 },
  housing: { rOut: 1.3, rBore: 0.75, len: housingLen, flangeR: 1.5, flangeW: 0.2, x: housingX },
  retainer:{ rOut: 0.68, rIn: 0.56, w: 0.06, x: housingEnd - 0.1 - 0.33 },
  bearing: { rOut: 0.72, rRace: 0.55, rInnerOut: 0.45, rIn: 0.36, w: 0.3, x: housingEnd - 0.1 - 0.15 },
  cover:   { r: 1.3, hole: 0.36, w: 0.2, x: housingEnd + 0.1 },
};

// as = assembled position, ex = exploded start, via = optional waypoint (drop, then slide on the axis)
// pr = start position on the practice bench, rot0 = start rotation (radians about Y)
// oriented = the part has a correct and an incorrect facing
export const PARTS = {
  housing: { name: 'Housing', as: [DIM.housing.x, 0, 0], ex: [2, 3.4, 0],    via: null,        pr: [6.6, -0.1, 0],  rot0: 0,       oriented: true, entry: 0,
    purpose: 'Holds the shaft and bearing in line and encloses the gear train. The flanged face is the datum for later fits.' },
  key:     { name: 'Key',     as: [DIM.shaft.keyway.x, -DIM.shaft.r - DIM.key.h / 2 + 0.01, 0], ex: [-1.5, 3.2, 0], via: [-1.5, -DIM.shaft.r - DIM.key.h / 2 + 0.01, 0], pr: [-1, -1.2, 0], rot0: 0, oriented: false, entry: null,
    purpose: 'A small rectangular key that locks into the shaft keyway so the gear cannot spin independently of the shaft.' },
  shaft:   { name: 'Shaft',   as: [DIM.shaft.x, 0, 0], ex: [-4.4, 0, 0],   via: null,        pr: [-4.2, -1.0, 0], rot0: Math.PI, oriented: true, entry: -1, blockedBy: { gear: 0.85 }, needsPrior: 'key',
    purpose: 'Carries the gear and transmits torque. The keyway must line up with the key before the shaft goes in, and the shoulder collar sets the gear position.' },
  gear:    { name: 'Gear',    as: [DIM.gear.x, 0, 0], ex: [-2.6, 2.6, 0], via: [-2.6, 0, 0], pr: [-3.6, 2.4, 0], rot0: Math.PI, oriented: true, entry: -1,
    purpose: 'Transmits motion and torque. Its own keyway must engage the key, and it must seat against the shoulder so the teeth mesh at the correct depth.' },
  retainer:{ name: 'Retaining ring', as: [DIM.retainer.x, 0, 0], ex: [5.4, 3.3, 0], via: [5.4, 0, 0], pr: [1.2, 2.6, 0], rot0: 0, oriented: false, entry: 1, blockedBy: { bearing: 0.4, cover: 0.4 },
    purpose: 'A snap ring that locates the bearing in the bore and stops it sliding back out once pressed in.' },
  bearing: { name: 'Bearing', as: [DIM.bearing.x, 0, 0], ex: [5.4, 2.4, 0], via: [5.4, 0, 0],  pr: [2.4, 3.0, 0],  rot0: 0,       oriented: false, entry: 1, blockedBy: { cover: 0.6 },
    purpose: 'Supports the shaft in the housing bore and keeps it concentric while it turns.' },
  cover:   { name: 'Cover',   as: [DIM.cover.x, 0, 0], ex: [8.2, 2.4, 0], via: [8.2, 0, 0],  pr: [4.6, 3.6, 0],  rot0: 0,       oriented: false, entry: 1,
    purpose: 'Retains the bearing and seals the open end of the housing.' },
};

export const CORRIDOR = 4.6;   // how far from its seat a part can be and still slide in along the axis
export const BOLT_COUNT = 6;
// Tightening order for the six cover bolts: opposite-then-adjacent ("star pattern"), the way a real
// technician would, so the cover seats evenly instead of being pulled down unevenly on one side first.
export const BOLT_STAR_ORDER = [0, 3, 1, 4, 2, 5];

export const STEPS = [
  { part: 'housing', title: 'Position the housing',
    text: 'Place the housing on the bench with the flanged side facing left.',
    src: 'Gearbox assembly §2.1',
    why: 'The flanged face is the reference surface. Every later part is aligned from it.',
    unc: 'The page does not state a required bench flatness.' },
  { part: 'key', title: 'Fit the key into the shaft keyway',
    text: 'Lay the key into the keyway slot on the shaft before inserting the shaft.',
    src: 'Gearbox assembly §2.2',
    why: 'Fitting the key first means the gear keyway only has to line up with the shaft once, instead of chasing a loose key inside the housing.',
    unc: 'The page does not give a fit tolerance for the key.' },
  { part: 'shaft', title: 'Insert the shaft',
    text: 'Insert the keyed shaft through the housing bore with the shoulder collar on the left.',
    src: 'Gearbox assembly §2.3',
    why: 'The collar sets where the gear sits. If the shaft is reversed the gear cannot seat.',
    unc: 'The page does not mention lubricating the bore before insertion.' },
  { part: 'gear', title: 'Fit the gear',
    text: 'Line up the gear keyway with the key, then slide the gear on until it seats against the shoulder.',
    src: 'Gearbox assembly §2.4',
    why: 'The key stops the gear spinning free on the shaft. Seating against the shoulder fixes its axial position so the teeth mesh at the correct depth.',
    unc: 'The page gives no fit force or tolerance for the gear bore.' },
  { part: 'retainer', title: 'Fit the retaining ring',
    text: 'Snap the retaining ring into its groove in the bore before the bearing goes in.',
    src: 'Gearbox assembly §2.5',
    why: 'The ring gives the bearing a hard stop, so it cannot be pressed in too far or walk back out in service.',
    unc: 'The page does not state the ring\u2019s material or spring rate.' },
  { part: 'bearing', title: 'Press in the bearing',
    text: 'Press the bearing into the housing bore from the open end, up against the retaining ring.',
    src: 'Gearbox assembly §2.6',
    why: 'The bearing supports the shaft and keeps it concentric inside the housing.',
    unc: 'The bearing grade is listed in a bill of materials that this lesson does not link to.' },
  { part: 'cover', title: 'Fit the end cover',
    text: 'Fit the end cover over the shaft, then tighten the six bolts in a star pattern (opposite corners first).',
    src: 'Gearbox assembly §2.7',
    why: 'The cover retains the bearing and seals the housing. A star pattern pulls the cover down evenly instead of tilting it against the bearing.',
    unc: 'Bolt torque is in a separate table that is not linked to this lesson.' },
];

export const partName = id => PARTS[id].name;
export const stepIndexOf = id => STEPS.findIndex(s => s.part === id);
