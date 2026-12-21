import { CONFIG } from "./config.js";

export class CameraError extends Error {
  constructor(message, hint = "", cause = null) {
    super(message, { cause });
    this.name = "CameraError";
    this.hint = hint;
  }
}

export async function startCamera(videoEl) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new CameraError(
      "Camera access is not available in this browser context.",
      "Open AirBoard from http://localhost or https:// (camera APIs are blocked on file:// pages)."
    );
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(CONFIG.videoConstraints);
  } catch (err) {
    throw mapCameraError(err);
  }

  videoEl.srcObject = stream;
  await new Promise((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(
        new CameraError(
          "The webcam stream started, but the video element could not decode it.",
          "Try closing other apps using the camera and clicking Try again."
        )
      );
    };
    const cleanup = () => {
      videoEl.removeEventListener("loadedmetadata", onLoaded);
      videoEl.removeEventListener("error", onError);
    };
    videoEl.addEventListener("loadedmetadata", onLoaded);
    videoEl.addEventListener("error", onError);
  });

  try {
    await videoEl.play();
  } catch (err) {
    throw new CameraError(
      "Could not start webcam playback.",
      "Click Try again to allow video playback.",
      err
    );
  }

  return stream;
}

export function stopCamera(videoEl) {
  const stream = videoEl.srcObject;
  if (stream && typeof stream.getTracks === "function") {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
  videoEl.srcObject = null;
}

function mapCameraError(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return new CameraError(
      "Camera permission was denied.",
      "Allow camera access for this site in your browser address bar, then click Try again.",
      err
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return new CameraError(
      "No webcam was found on this device.",
      "Connect a camera (or enable your built-in webcam) and click Try again.",
      err
    );
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return new CameraError(
      "Your webcam is already in use by another app or tab.",
      "Close Zoom, Teams, OBS, or other camera tabs, then click Try again.",
      err
    );
  }
  if (name === "OverconstrainedError") {
    return new CameraError(
      "Your camera does not support the requested resolution.",
      "Try a different webcam or check your camera drivers.",
      err
    );
  }
  return new CameraError(
    `Could not access your webcam (${name || "unknown error"}).`,
    err?.message || "Check browser permissions and try again.",
    err
  );
}
