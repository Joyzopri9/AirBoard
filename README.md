# AirBoard

Draw over your mirrored webcam feed using hand gestures — built with plain HTML, CSS, JavaScript (ES modules), HTML Canvas, and MediaPipe Tasks Vision (`@mediapipe/tasks-vision` v0.10.32 via jsDelivr). No backend, no API keys, no build step.

## Run locally

Camera APIs and ES modules require serving the folder over `http://localhost` (opening `index.html` via `file://` will not work).

### Option 1: Node.js (zero installs)
```powershell
npx --yes serve -l 8080 .
```

### Option 2: Python
```powershell
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome, Edge, or Firefox and allow webcam access.

## Controls (Phase 3)

Both hands (`numHands: 2`) work independently at the same time:

- **Only index finger up**: draw neon strokes (uses joint-angle + hand-size hysteresis, pre-roll start buffer, tail holdback, and 150 ms dropout bridging).
- **Thumb + index pinched**: grab and move any stroke under your pinch midpoint.
- **Open palm held still for 0.5 s**: shows a progress ring, then switches to a glowing eraser circle that deletes strokes it passes over.
- **Any other pose**: idle.
- **Side panel (mouse)**: pick colours for `H1`, `H2`, or `Both`, adjust brush size (`2–24 px`), **Undo**, and **Clear**.
- **Shortcuts**: `Ctrl+Z` / `Cmd+Z` undo · `C` clear · `D` toggle debug HUD.

## Phases

1. Camera and hand landmarks *(done)*
2. Drawing and gestures (two-hand) + stability/perf fixes *(done)*
3. **Grab, erase, undo and side panel** *(current)*
4. Save as PNG (dark background or camera frame) *(next)*
5. Shape snapping (toggleable, undo restores rough stroke)
6. Air-writing game (60s round, best score in `localStorage`)

## Project structure

- `index.html` & `styles.css` — mirrored video stage, 3 canvas layers (`static`, `active`, `landmark`), side panel, HUD, debug overlay, error card
- `js/config.js` — pinned MediaPipe URLs, palette, thresholds
- `js/camera.js` — `getUserMedia` wrapper with user-friendly error messages
- `js/handTracker.js` — MediaPipe `HandLandmarker` loader (GPU with CPU fallback), once-per-frame detection
- `js/handIdentity.js` — velocity-predicted wrist tracking with handedness tie-breaker
- `js/gestures.js` — scale-invariant joint-angle classifier for `DRAW`, `GRAB`, `PALM`, and `IDLE`
- `js/smoothing.js` — 2D One Euro filter
- `js/geometry.js` — point-to-segment distance helpers for grab/erase hit testing
- `js/strokeSession.js` — pre-roll, release tail holdback, and 150 ms dropout bridging
- `js/handController.js` — per-hand state machine for draw, pinch-grab, and hold-still erase
- `js/strokeStore.js` — stroke data store with grab, erase, clear, and undo history
- `js/strokeView.js` — cached quadratic Bézier neon glow renderer
- `js/landmarkView.js` — mirrored `object-fit: cover` mapper, skeletons, pinch ring, and eraser progress ring
- `js/main.js` — app loop, side panel wiring, shortcuts, debug HUD
