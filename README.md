# AirBoard

Draw over your mirrored webcam feed using hand gestures — built with plain HTML, CSS, JavaScript (ES modules), HTML Canvas, and MediaPipe Tasks Vision (`@mediapipe/tasks-vision` v0.10.32 via jsDelivr). No backend, no API keys, no build step.

Live app: **https://joyzopri9.github.io/AirBoard/**

## Installable PWA

AirBoard includes a web app manifest, PNG/SVG icons, and a service worker (`sw.js`) that caches:
- The app shell (`index.html`, `styles.css`, all JS modules, icons, manifest) using **network-first** so new deploys replace old cached versions automatically.
- Pinned MediaPipe Tasks Vision WASM files and the `hand_landmarker.task` model using **cache-first** for fast repeat loads and offline use.

Where supported (Chrome, Edge, Android), an **Install app** button appears automatically on the start screen and side panel.

## Run locally

Camera APIs, ES modules, and service workers require serving the folder over `http://localhost` (opening `index.html` via `file://` will show instructions instead of loading).

### Option 1: Node.js (zero installs)
```powershell
npx --yes serve -l 8080 .
```

### Option 2: Python
```powershell
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome, Edge, or Firefox and click **Start camera**.

## Controls

Both hands (`numHands: 2`) work independently at the same time:

- **Only index finger up**: draw neon strokes (joint-angle + hand-size hysteresis, pre-roll start buffer, tail holdback, 150 ms dropout bridging).
- **Thumb + index pinched**: grab and move any stroke under your pinch midpoint.
- **Open palm held still for 0.5 s**: shows a progress ring, then switches to a glowing eraser circle that deletes strokes it passes over.
- **Any other pose**: idle.
- **Side panel (mouse)**: pick colours for `H1`, `H2`, or `Both`, adjust brush size (`2–24 px`), **Undo**, **Clear**, and **Install app** (when supported).
- **Shortcuts**: `Ctrl+Z` / `Cmd+Z` undo · `C` clear · `D` toggle debug HUD.

## Phases

1. Camera and hand landmarks *(done)*
2. Drawing and gestures (two-hand) + stability/perf fixes *(done)*
3. Grab, erase, undo and side panel *(done)*
4. Save as PNG (dark background or camera frame) *(planned)*
5. Shape snapping (toggleable, undo restores rough stroke) *(planned)*
6. Air-writing game (60s round, best score in `localStorage`) *(planned)*
