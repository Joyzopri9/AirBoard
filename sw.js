const CACHE_VERSION = "v1";
const APP_CACHE = `airboard-app-${CACHE_VERSION}`;
const RUNTIME_CACHE = `airboard-mediapipe-${CACHE_VERSION}`;
const KEEP_CACHES = new Set([APP_CACHE, RUNTIME_CACHE]);

const MEDIAPIPE_VERSION = "0.10.32";
const MEDIAPIPE_PREFIX = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./js/camera.js",
  "./js/config.js",
  "./js/geometry.js",
  "./js/gestures.js",
  "./js/handController.js",
  "./js/handIdentity.js",
  "./js/handTracker.js",
  "./js/landmarkView.js",
  "./js/main.js",
  "./js/pwa.js",
  "./js/smoothing.js",
  "./js/strokeSession.js",
  "./js/strokeStore.js",
  "./js/strokeView.js",
];

// Best-effort pre-warm of core MediaPipe + model files (also cached on fetch)
const MEDIAPIPE_ASSETS = [
  `${MEDIAPIPE_PREFIX}vision_bundle.mjs`,
  `${MEDIAPIPE_PREFIX}wasm/vision_wasm_internal.js`,
  `${MEDIAPIPE_PREFIX}wasm/vision_wasm_internal.wasm`,
  MODEL_URL,
];

function isMediaPipeAsset(url) {
  return url.startsWith(MEDIAPIPE_PREFIX) || url === MODEL_URL;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const appCache = await caches.open(APP_CACHE);
      await appCache.addAll(APP_SHELL);

      // Warm CDN assets without blocking install if offline or slow
      const runtimeCache = await caches.open(RUNTIME_CACHE);
      await Promise.allSettled(
        MEDIAPIPE_ASSETS.map(async (url) => {
          const existing = await runtimeCache.match(url);
          if (existing) return;
          const res = await fetch(url, { mode: "cors" });
          if (res.ok) {
            await runtimeCache.put(url, res);
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => !KEEP_CACHES.has(key)).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Versioned MediaPipe CDN files & model: cache-first for fast offline reuse
  if (isMediaPipeAsset(request.url)) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
    return;
  }

  // App shell & local modules: network-first so new deploys replace old cache
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request, APP_CACHE));
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      return cache.match("./index.html");
    }
    throw new Error("Offline and not cached");
  }
}
