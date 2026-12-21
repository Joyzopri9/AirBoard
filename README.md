# AirBoard

Draw over your mirrored webcam feed using hand gestures — built with plain HTML, CSS, JavaScript (ES modules), HTML Canvas, and MediaPipe Tasks Vision (`@mediapipe/tasks-vision` v0.10.32 via jsDelivr). No backend, no API keys, no build step.

## Run locally

Camera APIs and ES modules require serving the folder over `http://localhost` (opening `index.html` via `file://` will not work).

Use any free static server:

### Option 1: Node.js (zero installs)
```powershell
npx --yes serve -l 8080 .
```
Or using Node's built-in `http` module:
```powershell
node -e "const http=require('http'),fs=require('fs'),path=require('path');const m={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};http.createServer((q,s)=>{const u=q.url.split('?')[0];const f=path.join('.',u==='/'?'index.html':u);fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end('Not found')}s.writeHead(200,{'Content-Type':m[path.extname(f)]||'application/octet-stream'});s.end(d)})}).listen(8080,()=>console.log('AirBoard: http://localhost:8080'))"
```

### Option 2: Python
```powershell
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome, Edge, or Firefox and allow webcam access.

## Controls (Phase 2)

- **Two-hand independent tracking (`numHands: 2`)**: Hand 1 draws in neon cyan, Hand 2 draws in neon magenta.
- **Only index finger up**: draw along your fingertip path.
- **Any other pose**: idle (ends that hand's current stroke without affecting the other hand).
- **Press `C`**: clear the canvas.

## Tech details

- **MediaPipe Tasks Vision**: `@mediapipe/tasks-vision@0.10.32` (pinned, loaded from jsDelivr)
- **Model**: `hand_landmarker.task` (float16, official Google Storage URL)
- **Stable hand identity**: matches hands frame-to-frame using handedness plus nearest wrist position so strokes never jump across hands.
- **Smooth neon rendering**: velocity-aware EMA fingertip smoothing, multi-frame gesture debouncing, and dual-pass quadratic Bézier glow strokes stored as structured data.
- **Mirrored alignment**: landmarks and strokes use the exact `object-fit: cover` crop rectangle so everything stays aligned at any window size.

## Phases

1. Camera and hand landmarks *(done)*
2. **Drawing and gestures (two-hand)** *(current)* — independent two-hand drawing, per-hand colours/HUD modes, smoothing, debouncing, `C` to clear.
3. Grab, erase, undo and side panel *(next)*
4. Save as PNG (dark background or camera frame)
5. Shape snapping (toggleable, undo restores rough stroke)
6. Air-writing game (60s round, best score in `localStorage`)

## Project structure

- `index.html` — page layout, mirrored `<video>`, stroke + landmark `<canvas>` layers, HUD and error card
- `styles.css` — dark neon UI styling
- `js/config.js` — pinned CDN URLs, model URL, two-hand palette, tuning thresholds
- `js/camera.js` — `getUserMedia` wrapper with user-friendly error messages
- `js/handTracker.js` — MediaPipe `HandLandmarker` loader (GPU with CPU fallback) and multi-hand detection
- `js/handIdentity.js` — stable 2-hand slot assignment via handedness + nearest wrist distance
- `js/gestures.js` — scale-invariant pose classifier, `getHandScale`, and per-hand frame-hold debouncer
- `js/smoothing.js` — velocity-aware EMA fingertip smoother
- `js/strokeStore.js` — structured stroke data store supporting concurrent active strokes per hand
- `js/strokeView.js` — neon glowing quadratic Bézier stroke renderer
- `js/landmarkView.js` — `object-fit: cover` coordinate mapping and per-hand skeleton renderer
- `js/main.js` — app startup, independent two-hand loop, `C` clear hotkey, HUD updates
