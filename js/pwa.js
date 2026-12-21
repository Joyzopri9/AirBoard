/**
 * Handles PWA service worker registration (with automatic update pickup)
 * and the browser "Install app" prompt where supported.
 */
export function initPwa({ installButtons = [] } = {}) {
  let deferredPrompt = null;

  const setInstallVisible = (visible) => {
    for (const btn of installButtons) {
      if (btn) btn.hidden = !visible;
    }
  };

  setInstallVisible(false);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    setInstallVisible(true);
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    setInstallVisible(false);
  });

  for (const btn of installButtons) {
    btn?.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try {
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === "accepted") {
          setInstallVisible(false);
        }
      } finally {
        deferredPrompt = null;
      }
    });
  }

  if (
    "serviceWorker" in navigator &&
    (window.location.protocol === "https:" || window.location.protocol === "http:")
  ) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { scope: "./", updateViaCache: "none" })
        .then((registration) => {
          // Proactively check for updated versions on reload
          registration.update().catch(() => {});
        })
        .catch(() => {
          // Keep app usable even if SW registration fails
        });
    });

    // Reload once if a new service worker takes control over an existing session
    let hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }
}
