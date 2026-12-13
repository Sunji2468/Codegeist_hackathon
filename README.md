# SkillForge

**Learn by doing.** SkillForge turns a real Confluence procedure into an interactive 3D lesson that
employees learn and then practise with their own hands, assembling the real components the document
describes with a mouse or with webcam hand-gesture tracking.

This is a hackathon prototype built for Atlassian Forge. Document extraction is real (a rule-based parser
reads real Confluence storage-format HTML or plain text and recognizes components from a supported
library); the Rovo agent in Learn is simulated with local data. The 3D models, hand tracking, physics and
assessment logic are real and run entirely in the browser.

## Running it

No build step. Serve the folder over HTTP (camera access requires `localhost`, not `file://`):

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in Chrome. Safari's HTTPS-Only mode blocks plain `http://localhost`;
either turn that setting off or use Chrome.

## What's in each view

- **Training Studio** — a trainer picks a document (a real Confluence page by ID, a pasted document, or
  one of three sample documents with genuinely different procedures) and extracts steps. Extraction
  recognizes components from a supported library (housing, shaft, key, gear, bearing, retaining ring,
  cover, fasteners), infers prerequisites and physical blocking from the document's own "before/after"
  language, and produces a different 3D lesson for a different document — different part count,
  different order, different constraints. The trainer can also demonstrate how a part moves (mouse drag
  or a pinch/fist-and-move hand gesture); the demonstrated motion is smoothed and adapted to the correct
  start/end position, then replayed.
- **Learn** — an employee plays through the published lesson, inspects any part to see its purpose and
  real source citation, and can ask Rovo why a step matters (answers come only from the extracted lesson
  text and flag what it doesn't cover — simulated, but grounded in real extracted content).
- **Practice Lab** — an employee assembles the real components from a disassembled state, with physics
  derived from the document (parts slide along a shared axis, get blocked by parts fitted in the wrong
  order based on the document's own warnings, and must be correctly oriented). Guided mode gives hints;
  Independent mode checks the result only at the end. Fasteners (if the document has any) tighten in a
  star pattern, like a real technician would.

## Controls

- **Mouse:** left-drag a part; right-drag to orbit the camera, middle-drag to pan, scroll to zoom. These
  work independently, so the camera can be moved while a part is held.
- **Keyboard:** Tab selects a part, arrow keys move it, R rotates it, Enter drops it, number keys tighten
  a fastener, WASD orbits the camera, Q/E zoom.
- **Hand gestures** (Practice Lab, webcam): point to select; pinch or make a fist to grab a part (fist
  for bigger parts like a housing, pinch for small ones like a key); move your hand to carry it; twist
  your wrist to rotate what you're holding; hold an open hand flat and push it forward to press a part
  onto its seat; hold an open hand near an unfastened bolt and twist your wrist to screw it in, a quarter
  turn at a time, several turns to fully tighten; wave your other hand to orbit the camera while your
  first hand holds something. Runs locally via MediaPipe Hand Landmarker — no video leaves the browser.

## Project layout

```
index.html        Markup for all four views (Home, Training Studio, Learn, Practice Lab)
styles.css         Styling (teal theme)
js/
  confluence.js    Fetches a real Confluence page via the REST API, or a local sample/pasted document
  extract.js       Parses document HTML/text into an ordered lesson spec (steps, requirements, sources)
  library.js       The supported component library: regex matching + dimension/name extraction
  layout.js        Turns an extracted lesson spec into concrete 3D positions and physical constraints
  data.js          The active lesson's live data, rebuilt by loadLessonFromDocument() on each extraction
  viewer.js        three.js scene, archetype-driven part geometry, camera/orbit API
  interaction.js    Shared mouse/hand drag-and-rotate-and-gesture controller
  camrig.js         WASD/Q/E camera nudges + view-cube preset buttons
  hands.js          MediaPipe hand tracking + gesture classification (pinch/fist/point/open, hand span)
  filters.js        One-Euro filter (smooths hand-tracking jitter)
  lesson.js         Lesson playback timeline and recorded-motion adaptation
  studio.js        Training Studio view logic (document picker, extraction, demonstration recording)
  learn.js          Learn view logic
  practice.js       Practice Lab view logic (insertion physics, order/orientation checks, gestures)
  icons.js          Inline-SVG icon set (no emoji)
  main.js           View router and app bootstrap
vendor/            three.js, OrbitControls, MediaPipe wasm/model (vendored, no build step)
test/e2e.js        Headless-browser end-to-end checks (mouse, keyboard and synthetic hand-tracking)
```

## Known gaps

The Rovo agent in Learn is simulated with local data (grounded in the real extracted lesson text, not
invented). A live Confluence fetch needs CORS access to the Confluence host or a backend proxy; this demo
calls the REST API directly from the browser, which a real Forge app would do through a backend resolver
instead. Not packaged as a Forge app yet. Jira training-completion records are not connected. A handful
of checks near the end of `test/e2e.js` fail due to state bleeding between tests in one long-running
session (noted inline); the underlying features were verified correct in isolation.
