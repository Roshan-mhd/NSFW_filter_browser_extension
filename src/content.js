import * as tf from "@tensorflow/tfjs";
import { load as loadNsfwModel } from "nsfwjs/core";
import { createTextFilter } from "./text-filter.js";

const SCANNED_CLASS = "thirst-trap-nsfw-scanned";
const ACTIVE_CLASS = "thirst-trap-filter-active";
const SETTINGS_KEY = "imageFilteringEnabled";
const NSFW_THRESHOLD = 0.45;
const GIF_SCAN_INTERVAL = 1500;
const VIDEO_SCAN_INTERVAL = 2500;
const MIN_MEDIA_SIZE = 32;

if (!globalThis.__thirstTrapScannerLoaded) {
  globalThis.__thirstTrapScannerLoaded = true;
  startScanner();
}

function startScanner() {
  if (!document.documentElement) {
    const rootObserver = new MutationObserver(() => {
      if (!document.documentElement) return;
      rootObserver.disconnect();
      startScanner();
    });
    rootObserver.observe(document, { childList: true });
    return;
  }

  const states = new WeakMap();
  const trackedMedia = new Set();
  const replacementOverlays = new Map();
  const textFilter = createTextFilter();
  const queue = [];
  let enabled = false;
  let processing = false;
  let modelPromise;

  const style = document.createElement("style");
  style.textContent = `
    html.${ACTIVE_CLASS} img:not(.${SCANNED_CLASS}),
    html.${ACTIVE_CLASS} video:not(.${SCANNED_CLASS}) {
      filter: blur(22px) !important;
      transition: filter 160ms ease !important;
    }
  `;
  document.documentElement.append(style);
  document.documentElement.classList.add(ACTIVE_CLASS);

  function getModel() {
    if (!modelPromise) {
      tf.enableProdMode();
      modelPromise = loadNsfwModel(
        getExtensionAssetUrl("models/mobilenet_v2/model.json"),
      );
    }
    return modelPromise;
  }

  function getExtensionAssetUrl(path) {
    const rootPrefix = chrome.runtime
      .getManifest()
      .action.default_popup.startsWith("dist/")
      ? "dist/"
      : "";
    return chrome.runtime.getURL(`${rootPrefix}${path}`);
  }

  function isVisible(media) {
    if (!media.isConnected || document.visibilityState !== "visible")
      return false;
    const rect = media.getBoundingClientRect();
    return (
      rect.width >= MIN_MEDIA_SIZE &&
      rect.height >= MIN_MEDIA_SIZE &&
      rect.bottom > -200 &&
      rect.right > 0 &&
      rect.top < window.innerHeight + 200 &&
      rect.left < window.innerWidth
    );
  }

  function getSource(media) {
    if (media instanceof HTMLImageElement) return media.currentSrc || media.src;
    return media.currentSrc || media.poster || media.src;
  }

  function getState(media) {
    let state = states.get(media);
    if (!state) {
      state = {
        source: "",
        sampleImage: null,
        objectUrl: null,
        lastScan: 0,
        scanning: false,
      };
      states.set(media, state);
    }
    return state;
  }

  function releaseSample(state) {
    if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = null;
    state.sampleImage = null;
  }

  function removeReplacement(media) {
    const replacement = replacementOverlays.get(media);
    if (!replacement) return;
    replacement.resizeObserver.disconnect();
    replacement.element.remove();
    replacementOverlays.delete(media);
  }

  function positionReplacement(media, replacement) {
    if (!media.isConnected) {
      removeReplacement(media);
      return;
    }

    const rect = media.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const element = replacement.element;
    element.style.setProperty("left", `${rect.left}px`, "important");
    element.style.setProperty("top", `${rect.top}px`, "important");
    element.style.setProperty("width", `${rect.width}px`, "important");
    element.style.setProperty("height", `${rect.height}px`, "important");
    element.style.setProperty(
      "border-radius",
      getComputedStyle(media).borderRadius,
      "important",
    );
  }

  function showReplacement(media) {
    let replacement = replacementOverlays.get(media);
    if (!replacement) {
      const element = document.createElement("div");
      element.setAttribute("aria-hidden", "true");
      element.style.setProperty("position", "fixed", "important");
      element.style.setProperty("z-index", "2147483647", "important");
      element.style.setProperty("pointer-events", "none", "important");
      element.style.setProperty("overflow", "hidden", "important");
      element.style.setProperty("background-color", "#171421", "important");
      element.style.setProperty(
        "background-image",
        `url("${getExtensionAssetUrl("meme.gif")}")`,
        "important",
      );
      element.style.setProperty("background-position", "center", "important");
      element.style.setProperty("background-repeat", "no-repeat", "important");
      element.style.setProperty("background-size", "cover", "important");
      document.documentElement.append(element);

      const resizeObserver = new ResizeObserver(() =>
        positionReplacement(media, replacement),
      );
      replacement = { element, resizeObserver };
      replacementOverlays.set(media, replacement);
      resizeObserver.observe(media);
    }

    positionReplacement(media, replacement);
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error("The image could not be decoded."));
      image.src = url;
    });
  }

  function fetchRemoteImage(url) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { type: "fetch-image-for-scan", url },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!response || response.error) {
            reject(
              new Error(response?.error || "The image could not be fetched."),
            );
            return;
          }

          const binary = atob(response.data);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
          }

          const objectUrl = URL.createObjectURL(
            new Blob([bytes], { type: response.type }),
          );
          loadImage(objectUrl)
            .then((image) => resolve({ image, objectUrl }))
            .catch((error) => {
              URL.revokeObjectURL(objectUrl);
              reject(error);
            });
        },
      );
    });
  }

  async function getSampleImage(media, state, source) {
    if (media instanceof HTMLVideoElement) return media;

    if (!state.sampleImage) {
      if (/^https?:/i.test(source)) {
        try {
          const sample = await fetchRemoteImage(source);
          state.sampleImage = sample.image;
          state.objectUrl = sample.objectUrl;
        } catch (error) {
          if (!(media instanceof HTMLImageElement) || !media.complete)
            throw error;
          state.sampleImage = media;
        }
      } else {
        state.sampleImage = await loadImage(source);
      }
    }

    return state.sampleImage;
  }

  function shouldRescan(media, state, now) {
    if (state.source !== getSource(media)) return true;
    if (media instanceof HTMLVideoElement) {
      return now - state.lastScan >= VIDEO_SCAN_INTERVAL;
    }
    if (/\.gif(?:$|[?#])/i.test(getSource(media))) {
      return now - state.lastScan >= GIF_SCAN_INTERVAL;
    }
    return state.lastScan === 0;
  }

  function isExplicit(predictions) {
    const scores = Object.fromEntries(
      predictions.map(({ className, probability }) => [className, probability]),
    );
    return (
      (scores.Porn || 0) + (scores.Hentai || 0) + (scores.Sexy || 0) >=
      NSFW_THRESHOLD
    );
  }

  async function scan(media) {
    if (!enabled || !isVisible(media)) return;

    const state = getState(media);
    const source = getSource(media);
    if (!source) return;

    if (state.source !== source) {
      releaseSample(state);
      state.source = source;
      state.lastScan = 0;
      media.classList.remove(SCANNED_CLASS);
      removeReplacement(media);
    }

    const now = Date.now();
    if (state.scanning || !shouldRescan(media, state, now)) return;

    if (media instanceof HTMLImageElement && !media.complete) return;
    if (
      media instanceof HTMLVideoElement &&
      media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
    ) {
      return;
    }

    state.scanning = true;
    state.lastScan = now;

    try {
      const image = await getSampleImage(media, state, source);
      const model = await getModel();
      let predictions;
      try {
        predictions = await model.classify(image);
      } catch (error) {
        if (!(media instanceof HTMLVideoElement) || !media.poster) throw error;
        const poster = await fetchRemoteImage(media.poster);
        try {
          predictions = await model.classify(poster.image);
        } finally {
          URL.revokeObjectURL(poster.objectUrl);
        }
      }
      if (enabled && media.isConnected) {
        media.classList.add(SCANNED_CLASS);
        if (isExplicit(predictions)) {
          showReplacement(media);
        } else {
          removeReplacement(media);
        }
      }
    } catch (error) {
      console.warn("Thirst Trap could not scan page media.", error);
    } finally {
      state.scanning = false;
    }
  }

  function enqueue(media) {
    if (!enabled || !isVisible(media)) return;
    const state = getState(media);
    if (state.scanning || !shouldRescan(media, state, Date.now())) return;

    state.scanning = true;
    queue.push(media);
    void processQueue();
  }

  async function processQueue() {
    if (processing) return;
    processing = true;

    try {
      while (queue.length && enabled) {
        const media = queue.shift();
        const state = getState(media);
        state.scanning = false;
        await scan(media);
      }
    } finally {
      processing = false;
    }
  }

  function findMedia(root) {
    if (root instanceof HTMLImageElement || root instanceof HTMLVideoElement) {
      trackMedia(root);
    }
    if (root.querySelectorAll) {
      root.querySelectorAll("img, video").forEach(trackMedia);
    }
  }

  function trackMedia(media) {
    trackedMedia.add(media);
    if (isVisible(media)) enqueue(media);
  }

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        mutation.addedNodes.forEach(findMedia);
      } else if (
        mutation.target instanceof HTMLImageElement ||
        mutation.target instanceof HTMLVideoElement
      ) {
        enqueue(mutation.target);
      } else {
        findMedia(mutation.target);
      }
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "srcset", "poster"],
  });

  document.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLImageElement) trackMedia(event.target);
    },
    true,
  );

  window.addEventListener("scroll", updateReplacementPositions, true);
  window.addEventListener("resize", updateReplacementPositions);

  function updateReplacementPositions() {
    replacementOverlays.forEach((replacement, media) => {
      positionReplacement(media, replacement);
    });
  }

  findMedia(document);

  window.setInterval(() => {
    if (!enabled) return;
    trackedMedia.forEach((media) => {
      if (!media.isConnected) {
        releaseSample(getState(media));
        removeReplacement(media);
        trackedMedia.delete(media);
        return;
      }
      if (isVisible(media)) enqueue(media);
    });
    updateReplacementPositions();
  }, 1000);

  chrome.storage.local.get(
    { [SETTINGS_KEY]: true, textFilteringEnabled: true },
    (settings) => {
      if (chrome.runtime.lastError) {
        console.error(
          "Could not read the filtering preferences.",
          chrome.runtime.lastError,
        );
        return;
      }
      setEnabled(settings[SETTINGS_KEY]);
      textFilter.setEnabled(settings.textFilteringEnabled);
    },
  );
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[SETTINGS_KEY]) setEnabled(changes[SETTINGS_KEY].newValue);
    if (changes.textFilteringEnabled) {
      textFilter.setEnabled(changes.textFilteringEnabled.newValue);
    }
  });

  function setEnabled(value) {
    enabled = value !== false;
    if (enabled) {
      document.documentElement.classList.add(ACTIVE_CLASS);
      trackedMedia.forEach(enqueue);
      return;
    }

    document.documentElement.classList.remove(ACTIVE_CLASS);
    queue.length = 0;
    document.querySelectorAll(`.${SCANNED_CLASS}`).forEach((media) => {
      media.classList.remove(SCANNED_CLASS);
    });
    replacementOverlays.forEach((replacement) => {
      replacement.resizeObserver.disconnect();
      replacement.element.remove();
    });
    replacementOverlays.clear();
    trackedMedia.forEach((media) => {
      const state = getState(media);
      state.lastScan = 0;
      releaseSample(state);
    });
  }
}
