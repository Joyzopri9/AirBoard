import { CONFIG, MEDIAPIPE_VERSION } from "./config.js";

export class ModelError extends Error {
  constructor(message, hint = "", cause = null) {
    super(message, { cause });
    this.name = "ModelError";
    this.hint = hint;
  }
}

export async function createHandTracker(onStatus) {
  onStatus?.(`Loading MediaPipe Tasks Vision v${MEDIAPIPE_VERSION}…`);

  let visionModule;
  try {
    visionModule = await import(CONFIG.mediapipeEsmUrl);
  } catch (err) {
    throw new ModelError(
      "Could not load MediaPipe Tasks Vision from jsDelivr.",
      "Check your internet connection (or ad-blocker/firewall rules for cdn.jsdelivr.net) and click Try again.",
      err
    );
  }

  const { FilesetResolver, HandLandmarker } = visionModule;
  if (!FilesetResolver || !HandLandmarker) {
    throw new ModelError(
      "MediaPipe module loaded, but HandLandmarker was missing.",
      "Try reloading the page with Ctrl+Shift+R."
    );
  }

  let wasmFileset;
  try {
    wasmFileset = await FilesetResolver.forVisionTasks(CONFIG.mediapipeWasmUrl);
  } catch (err) {
    throw new ModelError(
      "Could not load the MediaPipe WebAssembly runtime.",
      "Check your internet connection and click Try again.",
      err
    );
  }

  onStatus?.("Downloading hand landmark model…");

  const delegates = ["GPU", "CPU"];
  let lastError = null;

  for (const delegate of delegates) {
    try {
      const landmarker = await HandLandmarker.createFromOptions(wasmFileset, {
        baseOptions: {
          modelAssetPath: CONFIG.handModelUrl,
          delegate,
        },
        runningMode: "VIDEO",
        ...CONFIG.handOptions,
      });

      return new HandTracker(landmarker, delegate);
    } catch (err) {
      lastError = err;
      if (delegate === "GPU") {
        onStatus?.("GPU unavailable — falling back to CPU hand tracking…");
      }
    }
  }

  throw new ModelError(
    "Failed to initialize the hand_landmarker.task model.",
    "Check access to storage.googleapis.com and make sure WebGL/WASM is enabled in your browser.",
    lastError
  );
}

class HandTracker {
  constructor(landmarker, delegate) {
    this.landmarker = landmarker;
    this.delegate = delegate;
    this.lastVideoTime = -1;
    this.lastTimestampMs = 0;
    this.lastDetections = [];
  }

  detect(videoEl, nowMs) {
    if (!this.landmarker || videoEl.readyState < 2) {
      return { detections: this.lastDetections, isNewFrame: false };
    }

    if (videoEl.currentTime === this.lastVideoTime) {
      return { detections: this.lastDetections, isNewFrame: false };
    }

    this.lastVideoTime = videoEl.currentTime;
    const timestampMs = Math.max(nowMs, this.lastTimestampMs + 1);
    this.lastTimestampMs = timestampMs;

    const result = this.landmarker.detectForVideo(videoEl, timestampMs);
    const landmarksList = result.landmarks ?? [];
    const handednessList = result.handedness ?? [];

    this.lastDetections = landmarksList.map((landmarks, i) => ({
      landmarks,
      handedness: handednessList[i]?.[0]?.categoryName ?? null,
    }));

    return { detections: this.lastDetections, isNewFrame: true };
  }

  close() {
    this.landmarker?.close();
    this.landmarker = null;
  }
}
