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

## Tech details

- **MediaPipe Tasks Vision**: `@mediapipe/tasks-vision@0.10.32` (pinned, loaded from jsDelivr)
- **Model**: `hand_landmarker.task` (float16, official Google Storage URL)
- **Single-hand tracking**: `numHands: 1` with automatic GPU → CPU delegate fallback
- **Mirrored alignment**: landmarks use the exact `object-fit: cover` crop rectangle so dots stay aligned with your fingers at any window size.

## Phases

1. **Camera and hand landmarks** *(current)* — mirrored webcam feed, live 21-point glowing hand skeleton, fingertip reticle, FPS/status HUD, clear camera/model error states with Retry.
2. Drawing and gestures *(next)*
3. Grab, erase, undo and side panel
4. Save as PNG (dark background or camera frame)
5. Shape snapping (toggleable, undo restores rough stroke)
6. Air-writing game (60s round, best score in `localStorage`)

## Project structure

- `index.html` — page layout, mirrored `<video>`, overlay `<canvas>`, HUD and error card
- `styles.css` — dark neon UI styling
- `js/config.js` — pinned CDN URLs, model URL, hand skeleton topology
- `js/camera.js` — `getUserMedia` wrapper with user-friendly error messages
- `js/handTracker.js` — MediaPipe `HandLandmarker` loader (GPU with CPU fallback) and `detectForVideo` wrapper
- `js/landmarkView.js` — `object-fit: cover` coordinate mapping and glowing skeleton renderer
- `js/main.js` — app startup, animation loop, HUD updates, cleanup
