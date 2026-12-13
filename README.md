# SkillForge

**Learn by doing.** SkillForge turns an approved Confluence procedure into an interactive 3D lesson that
employees learn and then practise with their own hands, assembling a real gearbox model with a mouse or
with webcam hand-gesture tracking.

This is a hackathon prototype built for Atlassian Forge. Confluence extraction and the Rovo agent are
simulated with local data; the 3D models, hand tracking, physics and assessment logic are real and run
entirely in the browser.

## Running it

No build step. Serve the folder over HTTP (camera access requires `localhost`, not `file://`):

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in Chrome. Safari's HTTPS-Only mode blocks plain `http://localhost`;
either turn that setting off or use Chrome.

## What's in each view

- **Training Studio** — a trainer selects an approved document, extracts steps, and demonstrates how a
  part moves (mouse drag or a pinch-and-move hand gesture). The demonstrated motion is smoothed and
  adapted to the correct start/end position, then replayed.
- **Learn** — an employee plays through the published lesson, inspects any part to see its purpose and
  source citation, and can ask Rovo why a step matters (answers come only from the approved lesson text
  and flag what it doesn't cover).
- **Practice Lab** — an employee assembles the gearbox from a disassembled state, with real insertion
  physics (parts slide along the shaft axis, get blocked by parts fitted in the wrong order, and must be
  correctly oriented). Guided mode gives hints; Independent mode checks the result only at the end.
  Cover bolts must be tightened in a star pattern, like a real technician would.

## Controls

- **Mouse:** left-drag a part; right-drag to orbit the camera, middle-drag to pan, scroll to zoom. These
  work independently, so the camera can be moved while a part is held.
- **Keyboard:** Tab selects a part, arrow keys move it, R rotates it, Enter drops it, 1–6 tighten a bolt,
  WASD orbits the camera, Q/E zoom.
- **Hand gestures** (Practice Lab, webcam): point to select, pinch to grab, move your hand to carry a
  part, twist your wrist to rotate it, open your hand to release it. Runs locally via MediaPipe Hand
  Landmarker — no video leaves the browser.

## Project layout

```
index.html        Markup for all four views (Home, Training Studio, Learn, Practice Lab)
styles.css         Styling (teal theme)
js/
  data.js          Lesson content, part dimensions and the expert-approved assembly sequence
  viewer.js        three.js scene, procedural part geometry, camera/orbit API
  interaction.js    Shared mouse/hand drag-and-rotate controller
  camrig.js         WASD/Q/E camera nudges + view-cube preset buttons
  hands.js          MediaPipe hand tracking + gesture classification
  filters.js        One-Euro filter (smooths hand-tracking jitter)
  lesson.js         Lesson playback timeline and recorded-motion adaptation
  studio.js        Training Studio view logic
  learn.js          Learn view logic
  practice.js       Practice Lab view logic (insertion physics, order/orientation checks)
  icons.js          Inline-SVG icon set (no emoji)
  main.js           View router and app bootstrap
vendor/            three.js, OrbitControls, MediaPipe wasm/model (vendored, no build step)
test/e2e.js        Headless-browser end-to-end checks (mouse, keyboard and synthetic hand-tracking)
```

## Known gaps

Confluence and Rovo integrations are simulated. Not packaged as a Forge app yet. Jira training-completion
records are not connected.
