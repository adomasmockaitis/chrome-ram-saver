// RAM Guard - Ultra-lightweight Content Script
// 1) Schützt ungespeicherte Formulareingaben (ohne Polling)
// 2) Misst JS-Heap + DOM-Komplexität auf Anfrage für RAM-Erkennung
// 3) Pausiert Autoplay-Videos im Ultra-Sparmodus (wenn aktiviert)

(() => {
  if (window.__ramGuardInitialized) return;
  window.__ramGuardInitialized = true;

  let formDirty = false;
  let autoplayBlockerActive = false;
  let userInteractedWithMedia = false;

  const isTextLikeField = (el) => {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const type = (el.type || 'text').toLowerCase();
      return !['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'hidden', 'file'].includes(type);
    }
    return false;
  };

  const notifyFormState = (dirty) => {
    if (formDirty === dirty) return;
    formDirty = dirty;
    try {
      chrome.runtime.sendMessage({ type: 'FORM_DIRTY', dirty }).catch(() => {});
    } catch (_) {}
  };

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (!isTextLikeField(target)) return;
    const val = target.isContentEditable ? (target.textContent || '') : (target.value || '');
    if (val.trim().length > 0) {
      notifyFormState(true);
    }
  }, { capture: true, passive: true });

  document.addEventListener('submit', () => {
    notifyFormState(false);
  }, { capture: true, passive: true });

  document.addEventListener('reset', () => {
    notifyFormState(false);
  }, { capture: true, passive: true });

  // RAM-Schätzung (Chromium performance.memory + DOM/Media Heuristik)
  const measureMemory = () => {
    const jsHeapBytes = performance && performance.memory ? performance.memory.usedJSHeapSize : 0;
    const jsHeapMB = jsHeapBytes > 0 ? +(jsHeapBytes / (1024 * 1024)).toFixed(1) : 0;

    const domNodes = document.getElementsByTagName('*').length;
    const videos = document.getElementsByTagName('video').length;
    const canvases = document.getElementsByTagName('canvas').length;
    const iframes = document.getElementsByTagName('iframe').length;
    const images = document.getElementsByTagName('img').length;

    // Konservative Schätzung des gesamten Renderer-RAMs inkl. Native/DOM/Media-Buffers
    const estimatedMB = Math.round(
      25 +
      jsHeapMB * 1.55 +
      domNodes * 0.004 +
      videos * 28 +
      canvases * 14 +
      iframes * 16 +
      Math.min(images, 200) * 0.25
    );

    return {
      jsHeapMB,
      estimatedMB,
      domNodes,
      videos,
      canvases,
      iframes,
      formDirty
    };
  };

  // Autoplay-Stopper für den Ultra-Sparmodus
  const pauseAutoplayVideos = () => {
    if (!autoplayBlockerActive || userInteractedWithMedia) return;
    document.querySelectorAll('video').forEach((video) => {
      if (!video.paused && !video.dataset.ramGuardUserPlayed) {
        try {
          video.pause();
          video.autoplay = false;
        } catch (_) {}
      }
    });
  };

  document.addEventListener('click', (e) => {
    if (e.target && (e.target.tagName === 'VIDEO' || e.target.closest?.('video, .html5-video-player, [role="button"]'))) {
      userInteractedWithMedia = true;
    }
  }, { capture: true, passive: true });

  document.addEventListener('play', (e) => {
    if (!autoplayBlockerActive || userInteractedWithMedia) return;
    const target = e.target;
    if (target && target.tagName === 'VIDEO') {
      try {
        target.pause();
      } catch (_) {}
    }
  }, true);

  // Beim Start prüfen, ob Ultra-Sparmodus Autoplay-Stopp für diese Seite aktiv ist
  try {
    chrome.runtime.sendMessage({ type: 'GET_PAGE_ULTRA_STATE' }, (resp) => {
      if (chrome.runtime.lastError) return;
      if (resp && resp.blockAutoplay) {
        autoplayBlockerActive = true;
        pauseAutoplayVideos();
      }
    });
  } catch (_) {}

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'MEASURE_MEMORY') {
      sendResponse(measureMemory());
      return false;
    }
    if (msg.type === 'SET_AUTOPLAY_BLOCK') {
      autoplayBlockerActive = !!msg.enabled;
      if (autoplayBlockerActive) pauseAutoplayVideos();
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})();
