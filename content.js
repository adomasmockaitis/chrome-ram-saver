// RAM Guard - Ultra-lightweight Content Script (v1.2.0)
// 1) Schützt ungespeicherte Formulareingaben (ohne Polling)
// 2) Misst JS-Heap + DOM-Komplexität auf Anfrage für RAM-Erkennung
// 3) Pausiert Autoplay-Videos im Ultra-Sparmodus (wenn aktiviert)
// 4) Zeigt Apple Liquid-Glass-Banner mit deutlichem TAB-PARKPLATZ-Badge beim Website-Besuch
//    UND live beim Tippen/Suchen auf Google, Bing, DuckDuckGo & Co.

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

  document.addEventListener('submit', () => notifyFormState(false), { capture: true, passive: true });
  document.addEventListener('reset', () => notifyFormState(false), { capture: true, passive: true });

  // RAM-Schätzung (Chromium performance.memory + DOM/Media Heuristik)
  const measureMemory = () => {
    const jsHeapBytes = performance && performance.memory ? performance.memory.usedJSHeapSize : 0;
    const jsHeapMB = jsHeapBytes > 0 ? +(jsHeapBytes / (1024 * 1024)).toFixed(1) : 0;

    const domNodes = document.getElementsByTagName('*').length;
    const videos = document.getElementsByTagName('video').length;
    const canvases = document.getElementsByTagName('canvas').length;
    const iframes = document.getElementsByTagName('iframe').length;
    const images = document.getElementsByTagName('img').length;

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

  // ---------- Apple Liquid Glass Parkplatz-Vorschlagsbanner (Shadow DOM) ----------

  let activeBannerTimer = null;

  function formatRelativeTime(ts) {
    const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
    if (diffMin < 60) return `vor ${diffMin} Min.`;
    const hours = Math.round(diffMin / 60);
    if (hours < 24) return `vor ${hours} Std.`;
    const days = Math.round(hours / 24);
    return `vor ${days} Tg.`;
  }

  function removeExistingBanner() {
    clearTimeout(activeBannerTimer);
    const old = document.getElementById('ramguard-park-banner-host');
    if (old) old.remove();
  }

  function showParkedSuggestionBanner({ domain, query, matches, totalMatches, exactRestored, mode = 'visit' }) {
    if (window.top !== window.self) return;
    removeExistingBanner();

    const host = document.createElement('div');
    host.id = 'ramguard-park-banner-host';
    host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;pointer-events:auto;';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", system-ui, sans-serif;
      }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      .glass-card {
        width: 372px;
        max-width: calc(100vw - 32px);
        border-radius: 24px;
        padding: 14px 16px;
        background: rgba(255, 255, 255, 0.82);
        color: #1D1D1F;
        backdrop-filter: blur(34px) saturate(195%);
        -webkit-backdrop-filter: blur(34px) saturate(195%);
        border: 1px solid rgba(255, 255, 255, 0.88);
        box-shadow:
          0 18px 44px rgba(0, 0, 0, 0.16),
          0 2px 8px rgba(0, 0, 0, 0.06),
          inset 0 1px 0 rgba(255, 255, 255, 0.95);
        transform: translateY(-12px) scale(0.96);
        opacity: 0;
        transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease;
      }
      .glass-card.visible {
        transform: translateY(0) scale(1);
        opacity: 1;
      }
      .glass-card.closing {
        transform: translateY(-10px) scale(0.96);
        opacity: 0;
      }
      @media (prefers-color-scheme: dark) {
        .glass-card {
          background: rgba(28, 28, 32, 0.82);
          color: #F5F5F7;
          border: 1px solid rgba(255, 255, 255, 0.17);
          box-shadow:
            0 20px 50px rgba(0, 0, 0, 0.55),
            0 2px 8px rgba(0, 0, 0, 0.32),
            inset 0 0.5px 0 rgba(255, 255, 255, 0.26);
        }
      }
      .source-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(0, 122, 255, 0.13);
        color: #007AFF;
        margin-bottom: 8px;
      }
      @media (prefers-color-scheme: dark) {
        .source-pill {
          background: rgba(10, 132, 255, 0.22);
          color: #409CFF;
        }
      }
      .source-pill svg {
        width: 12px;
        height: 12px;
        stroke: currentColor;
        fill: none;
        stroke-width: 2.2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .head-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .app-badge {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: linear-gradient(145deg, #0A84FF, #30D158);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        box-shadow: 0 4px 12px rgba(0, 122, 255, 0.28);
      }
      .app-badge svg { width: 17px; height: 17px; fill: #fff; }
      .title {
        font-size: 14px;
        font-weight: 700;
        letter-spacing: -0.015em;
        line-height: 1.25;
      }
      .sub {
        font-size: 12px;
        color: rgba(60, 60, 67, 0.65);
        margin-top: 1px;
      }
      @media (prefers-color-scheme: dark) {
        .sub { color: rgba(235, 235, 245, 0.62); }
      }
      .close-btn {
        width: 26px;
        height: 26px;
        border-radius: 999px;
        border: none;
        background: rgba(120, 120, 128, 0.14);
        color: inherit;
        font-size: 14px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: background 0.15s;
      }
      .close-btn:hover { background: rgba(120, 120, 128, 0.26); }
      .list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 11px;
      }
      .item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 14px;
        background: rgba(120, 120, 128, 0.09);
        transition: background 0.15s;
      }
      .item:hover { background: rgba(120, 120, 128, 0.16); }
      @media (prefers-color-scheme: dark) {
        .item { background: rgba(255, 255, 255, 0.08); }
        .item:hover { background: rgba(255, 255, 255, 0.14); }
      }
      .item-text {
        flex: 1;
        min-width: 0;
      }
      .item-title {
        font-size: 12.5px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .item-meta {
        font-size: 11px;
        color: rgba(60, 60, 67, 0.62);
        margin-top: 1px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      @media (prefers-color-scheme: dark) {
        .item-meta { color: rgba(235, 235, 245, 0.56); }
      }
      .pill {
        border: none;
        border-radius: 999px;
        padding: 6px 11px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: transform 0.12s ease, opacity 0.15s ease;
        flex-shrink: 0;
      }
      .pill:active { transform: scale(0.95); }
      .pill-primary {
        background: #007AFF;
        color: #fff;
      }
      .pill-primary:hover { opacity: 0.9; }
      @media (prefers-color-scheme: dark) {
        .pill-primary { background: #0A84FF; }
      }
      .pill-ghost {
        background: rgba(120, 120, 128, 0.16);
        color: inherit;
        padding: 6px 8px;
      }
      .pill-ghost:hover { background: rgba(120, 120, 128, 0.28); }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 10px;
        padding-top: 8px;
        border-top: 0.5px solid rgba(120, 120, 128, 0.22);
      }
      .link-btn {
        background: none;
        border: none;
        color: #007AFF;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        padding: 2px 0;
      }
      .link-btn:hover { text-decoration: underline; }
      @media (prefers-color-scheme: dark) {
        .link-btn { color: #0A84FF; }
      }
      .later-btn {
        background: none;
        border: none;
        color: rgba(60, 60, 67, 0.65);
        font-size: 12px;
        cursor: pointer;
      }
      @media (prefers-color-scheme: dark) {
        .later-btn { color: rgba(235, 235, 245, 0.6); }
      }
    `;

    const card = document.createElement('div');
    card.className = 'glass-card';

    const closeBanner = (rememberDismiss = false) => {
      clearTimeout(activeBannerTimer);
      card.classList.remove('visible');
      card.classList.add('closing');
      if (rememberDismiss && domain && mode === 'visit') {
        chrome.runtime.sendMessage({ type: 'DISMISS_PARK_SUGGESTION', domain }).catch(() => {});
      }
      setTimeout(() => host.remove(), 260);
    };

    // Deutliches Herkunfts-Badge: TAB-PARKPLATZ
    const sourcePill = document.createElement('div');
    sourcePill.className = 'source-pill';
    sourcePill.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg><span>Aus deinem Tab-Parkplatz</span>';
    card.appendChild(sourcePill);

    const head = document.createElement('div');
    head.className = 'head';

    const headLeft = document.createElement('div');
    headLeft.className = 'head-left';

    const badge = document.createElement('div');
    badge.className = 'app-badge';
    badge.innerHTML = '<svg viewBox="0 0 24 24"><path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z"/></svg>';

    const headText = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'title';
    const subEl = document.createElement('div');
    subEl.className = 'sub';

    if (mode === 'search' && matches.length > 0) {
      titleEl.textContent =
        totalMatches === 1
          ? `1 geparkter Tab für „${query}“`
          : `${totalMatches} geparkte Tabs für „${query}“`;
      subEl.textContent = 'Direkt aus dem Parkplatz holen statt neu suchen';
    } else if (matches.length > 0) {
      titleEl.textContent =
        totalMatches === 1
          ? `1 geparkter Tab für ${domain}`
          : `${totalMatches} geparkte Tabs für ${domain}`;
      subEl.textContent = 'Schon im Parkplatz gespeichert – mit 1 Klick öffnen';
    } else if (exactRestored) {
      titleEl.textContent = 'Aus Tab-Parkplatz wiederhergestellt';
      subEl.textContent = 'Wurde automatisch aus dem Parkplatz aufgeräumt';
    }

    headText.appendChild(titleEl);
    headText.appendChild(subEl);
    headLeft.appendChild(badge);
    headLeft.appendChild(headText);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Schließen';
    closeBtn.onclick = () => closeBanner(true);

    head.appendChild(headLeft);
    head.appendChild(closeBtn);
    card.appendChild(head);

    if (matches.length > 0) {
      const list = document.createElement('div');
      list.className = 'list';

      for (const m of matches) {
        const item = document.createElement('div');
        item.className = 'item';

        const textWrap = document.createElement('div');
        textWrap.className = 'item-text';

        const t = document.createElement('div');
        t.className = 'item-title';
        t.textContent = m.title || m.url;
        t.title = m.url;

        const meta = document.createElement('div');
        meta.className = 'item-meta';
        const domPart = m.domain ? `${m.domain} · ` : '';
        meta.textContent = `${domPart}Geparkt ${formatRelativeTime(m.parkedAt)}`;

        textWrap.appendChild(t);
        textWrap.appendChild(meta);

        const openHereBtn = document.createElement('button');
        openHereBtn.className = 'pill pill-primary';
        openHereBtn.textContent = 'Holen';
        openHereBtn.title = 'In diesem Tab aus dem Parkplatz öffnen';
        openHereBtn.onclick = () => {
          chrome.runtime.sendMessage({
            type: 'RESTORE_PARKED_FROM_BANNER',
            id: m.id,
            inNewTab: false
          });
          closeBanner(false);
        };

        const openNewBtn = document.createElement('button');
        openNewBtn.className = 'pill pill-ghost';
        openNewBtn.textContent = '+';
        openNewBtn.title = 'In neuem Tab aus dem Parkplatz öffnen';
        openNewBtn.onclick = () => {
          chrome.runtime.sendMessage({
            type: 'RESTORE_PARKED_FROM_BANNER',
            id: m.id,
            inNewTab: true
          });
          item.remove();
          if (list.children.length === 0) closeBanner(false);
        };

        item.appendChild(textWrap);
        item.appendChild(openHereBtn);
        item.appendChild(openNewBtn);
        list.appendChild(item);
      }

      card.appendChild(list);

      const footer = document.createElement('div');
      footer.className = 'footer';

      const allBtn = document.createElement('button');
      allBtn.className = 'link-btn';
      allBtn.textContent =
        totalMatches > matches.length
          ? `Alle ${totalMatches} im Parkplatz zeigen`
          : 'Tab-Parkplatz öffnen';
      allBtn.onclick = () => {
        chrome.runtime.sendMessage({ type: 'OPEN_PARKPLATZ_FILTERED', domain: query || domain || '' });
        closeBanner(false);
      };

      const laterBtn = document.createElement('button');
      laterBtn.className = 'later-btn';
      laterBtn.textContent = 'Nicht jetzt';
      laterBtn.onclick = () => closeBanner(true);

      footer.appendChild(allBtn);
      footer.appendChild(laterBtn);
      card.appendChild(footer);
    }

    shadow.appendChild(style);
    shadow.appendChild(card);
    document.documentElement.appendChild(host);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => card.classList.add('visible'));
    });

    const timeoutMs = matches.length > 0 ? 22000 : 4500;
    const startTimer = () => {
      activeBannerTimer = setTimeout(() => closeBanner(false), timeoutMs);
    };
    card.addEventListener('mouseenter', () => clearTimeout(activeBannerTimer));
    card.addEventListener('mouseleave', startTimer);
    startTimer();
  }

  // ---------- Live-Suche auf Google, Bing, DuckDuckGo, Ecosia, Startpage ----------

  const isSearchEngineHost = () => {
    const h = window.location.hostname.toLowerCase();
    return (
      /(^|\.)google\.[a-z.]+$/.test(h) ||
      /(^|\.)bing\.com$/.test(h) ||
      /(^|\.)duckduckgo\.com$/.test(h) ||
      /(^|\.)ecosia\.org$/.test(h) ||
      /(^|\.)startpage\.com$/.test(h)
    );
  };

  let lastSearchQuery = '';
  let searchDebounce = null;

  function triggerSearchParkplatz(rawQuery) {
    const q = (rawQuery || '').trim();
    if (q === lastSearchQuery) return;
    lastSearchQuery = q;

    if (q.length < 2) {
      removeExistingBanner();
      return;
    }

    try {
      chrome.runtime.sendMessage({ type: 'SEARCH_PARKED_TABS', query: q }, (resp) => {
        if (chrome.runtime.lastError || !resp) return;
        if (resp.matches && resp.matches.length > 0) {
          showParkedSuggestionBanner({
            query: resp.query,
            matches: resp.matches,
            totalMatches: resp.totalMatches,
            mode: 'search'
          });
        } else {
          removeExistingBanner();
        }
      });
    } catch (_) {}
  }

  function initSearchEngineWatcher() {
    if (window.top !== window.self || !isSearchEngineHost()) return false;

    // 1) Bereits vorhandene Suchanfrage in der URL (?q=youtube) prüfen
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const initialQ = urlParams.get('q') || urlParams.get('query');
      if (initialQ && initialQ.trim().length >= 2) {
        triggerSearchParkplatz(initialQ);
      }
    } catch (_) {}

    // 2) Live während des Tippens im Suchfeld prüfen
    document.addEventListener('input', (e) => {
      const el = e.target;
      if (!el) return;
      const isSearchBox =
        el.name === 'q' ||
        el.type === 'search' ||
        el.getAttribute?.('role') === 'combobox' ||
        el.getAttribute?.('aria-label')?.toLowerCase().includes('such');
      if (!isSearchBox) return;

      clearTimeout(searchDebounce);
      const val = el.value || '';
      searchDebounce = setTimeout(() => triggerSearchParkplatz(val), 200);
    }, { capture: true, passive: true });

    return true;
  }

  // Beim Start: Ultra-Sparmodus Autoplay-Status & Parkplatz-Vorschläge prüfen
  try {
    chrome.runtime.sendMessage({ type: 'GET_PAGE_ULTRA_STATE' }, (resp) => {
      if (chrome.runtime.lastError) return;
      if (resp && resp.blockAutoplay) {
        autoplayBlockerActive = true;
        pauseAutoplayVideos();
      }
    });

    if (window.top === window.self) {
      const onSearchEngine = initSearchEngineWatcher();
      if (!onSearchEngine) {
        chrome.runtime.sendMessage({ type: 'CHECK_PARKED_FOR_URL', url: window.location.href }, (resp) => {
          if (chrome.runtime.lastError || !resp) return;
          if ((resp.matches && resp.matches.length > 0) || resp.exactRestored) {
            showParkedSuggestionBanner({ ...resp, mode: 'visit' });
          }
        });
      }
    }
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
