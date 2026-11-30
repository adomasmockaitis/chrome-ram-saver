// RAM Guard - Ultra-lightweight Content Script (v1.4.0)
// 1) Schützt ungespeicherte Formulareingaben (ohne Polling)
// 2) Misst JS-Heap + DOM-Komplexität auf Anfrage für RAM-Erkennung
// 3) Pausiert Autoplay-Videos im Ultra-Sparmodus (wenn aktiviert)
// 4) Apple Fluid-Interface Liquid-Glass-Banner:
//    - Interruptible Spring Enter/Exit entlang symmetrischer Bahn
//    - 1:1 Pointer-Capture Swipe-to-Dismiss nach rechts mit Momentum-Projektion & Velocity-Handoff
//    - Progressive Rubber-Band-Resistenz beim Ziehen nach links
//    - Reduced Motion, Reduced Transparency & High Contrast Support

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
    if (val.trim().length > 0) notifyFormState(true);
  }, { capture: true, passive: true });

  document.addEventListener('submit', () => notifyFormState(false), { capture: true, passive: true });
  document.addEventListener('reset', () => notifyFormState(false), { capture: true, passive: true });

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

    return { jsHeapMB, estimatedMB, domNodes, videos, canvases, iframes, formDirty };
  };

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
      try { target.pause(); } catch (_) {}
    }
  }, true);

  // ---------- Inline Mini-Spring & Apple Projection / Rubberband ----------

  const isReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const project = (v, d = 0.994) => (v / 1000) * d / (1 - d);
  const rubberband = (over, dim = 260, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

  function createSpring({ value = 0, onUpdate, onRest }) {
    let val = value;
    let target = value;
    let vel = 0;
    let dampRatio = 1.0;
    let resp = 0.36;
    let raf = null;
    let last = 0;
    let restCb = onRest;

    const step = (now) => {
      const dt = Math.min((now - last) / 1000, 0.04);
      last = now;
      const omega = (2 * Math.PI) / Math.max(resp, 0.05);
      const k = omega * omega;
      const c = 2 * dampRatio * omega;
      const h = dt / 2;
      for (let i = 0; i < 2; i++) {
        const a = -k * (val - target) - c * vel;
        vel += a * h;
        val += vel * h;
      }
      onUpdate(val);
      if (Math.abs(val - target) < 0.2 && Math.abs(vel) < 0.8) {
        val = target;
        vel = 0;
        raf = null;
        onUpdate(val);
        restCb?.();
      } else {
        raf = requestAnimationFrame(step);
      }
    };

    return {
      get value() { return val; },
      set(v) {
        if (raf) { cancelAnimationFrame(raf); raf = null; }
        val = v; target = v; vel = 0;
        onUpdate(val);
      },
      to(t, opts = {}) {
        target = t;
        if (typeof opts.velocity === 'number') vel = opts.velocity;
        if (typeof opts.dampingRatio === 'number') dampRatio = opts.dampingRatio;
        if (typeof opts.response === 'number') resp = opts.response;
        restCb = opts.onRest ?? null;
        if (isReducedMotion()) {
          val = target; vel = 0;
          onUpdate(val);
          restCb?.();
          return;
        }
        if (!raf) {
          last = performance.now();
          raf = requestAnimationFrame(step);
        }
      },
      stop() {
        if (raf) { cancelAnimationFrame(raf); raf = null; }
      }
    };
  }

  // ---------- Apple Liquid Glass Parkplatz-Vorschlagsbanner (Shadow DOM + 1:1 Swipe) ----------

  let activeBannerTimer = null;

  function formatRelativeTime(ts) {
    const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
    if (diffMin < 60) return `vor ${diffMin} Min.`;
    const hours = Math.round(diffMin / 60);
    if (hours < 24) return `vor ${hours} Std.`;
    return `vor ${Math.round(hours / 24)} Tg.`;
  }

  function removeExistingBanner() {
    clearTimeout(activeBannerTimer);
    const old = document.getElementById('ramguard-park-banner-host');
    if (old) old.remove();
  }

  function formatExpiryShort(parkedAt, keepForever, maxHours) {
    if (keepForever) return '★ Gemerkt';
    if (!maxHours || maxHours <= 0) return '';
    const remainMs = (parkedAt || Date.now()) + maxHours * 3600 * 1000 - Date.now();
    if (remainMs <= 0) return 'wird gleich gelöscht';
    const mins = Math.ceil(remainMs / 60000);
    if (mins < 60) return `wird in ${mins} Min. gelöscht`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `wird in ${hrs} Std. gelöscht`;
    return `wird in ${Math.floor(hrs / 24)} Tg. gelöscht`;
  }

  function showParkedSuggestionBanner({ domain, query, matches, totalMatches, exactRestored, parkAutoDeleteHours = 0, mode = 'visit' }) {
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
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", system-ui, sans-serif;
        font-optical-sizing: auto;
      }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      button:focus-visible {
        outline: 2.5px solid rgba(0, 102, 214, 0.65);
        outline-offset: 2px;
      }
      @media (prefers-color-scheme: dark) {
        button:focus-visible { outline-color: rgba(77, 163, 255, 0.8); }
      }
      .glass-card {
        width: 372px;
        max-width: calc(100vw - 32px);
        border-radius: 22px;
        padding: 12px 14px;
        background: rgba(255, 255, 255, 0.86);
        color: #1D1D1F;
        backdrop-filter: blur(28px) saturate(145%);
        -webkit-backdrop-filter: blur(28px) saturate(145%);
        border: 1px solid rgba(255, 255, 255, 0.92);
        box-shadow:
          0 20px 48px rgba(0, 0, 0, 0.16),
          0 3px 10px rgba(0, 0, 0, 0.06),
          0 0 0 0.5px rgba(0, 0, 0, 0.06),
          inset 0 1px 0 rgba(255, 255, 255, 0.96);
        touch-action: pan-y;
        cursor: grab;
        user-select: none;
        transform-origin: top right;
      }
      .glass-card.dragging { cursor: grabbing; }
      @media (prefers-color-scheme: dark) {
        .glass-card {
          background: rgba(26, 28, 34, 0.88);
          color: #F5F5F7;
          border: 1px solid rgba(255, 255, 255, 0.16);
          box-shadow:
            0 24px 56px rgba(0, 0, 0, 0.58),
            0 4px 12px rgba(0, 0, 0, 0.34),
            0 0 0 0.5px rgba(0, 0, 0, 0.5),
            inset 0 0.5px 0 rgba(255, 255, 255, 0.24);
        }
      }
      @media (prefers-reduced-transparency: reduce) {
        .glass-card {
          background: #FFFFFF;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
          border: 1px solid rgba(60, 60, 67, 0.24);
        }
        @media (prefers-color-scheme: dark) {
          .glass-card { background: #1C1C1E; border-color: rgba(255, 255, 255, 0.22); }
        }
      }
      @media (prefers-contrast: more) {
        .glass-card { border-width: 1.5px; border-color: currentColor; }
      }
      .top-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 8px;
      }
      .source-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.045em;
        text-transform: uppercase;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(0, 102, 204, 0.11);
        color: #0062CC;
      }
      @media (prefers-color-scheme: dark) {
        .source-pill { background: rgba(10, 132, 255, 0.2); color: #4DA3FF; }
      }
      .source-pill svg {
        width: 12px; height: 12px; stroke: currentColor; fill: none;
        stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round;
      }
      .swipe-hint {
        font-size: 11px;
        color: #55555C;
        letter-spacing: 0.005em;
      }
      @media (prefers-color-scheme: dark) {
        .swipe-hint { color: #A1A1AA; }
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
        width: 34px; height: 34px; border-radius: 10px;
        background: linear-gradient(135deg, #30238A 0%, #0A84FF 55%, #30D194 100%);
        display: flex; align-items: center; justify-content: center;
        flex-shrink: 0;
        box-shadow: 0 4px 12px rgba(10, 132, 255, 0.28);
      }
      .app-badge svg { width: 19px; height: 19px; fill: #fff; }
      .title {
        font-size: 14px; font-weight: 700;
        letter-spacing: -0.018em; line-height: 1.22;
      }
      .sub {
        font-size: 12px; color: #55555C;
        margin-top: 2px; line-height: 1.35;
      }
      @media (prefers-color-scheme: dark) {
        .sub { color: #A1A1AA; }
      }
      .close-btn {
        width: 28px; height: 28px; border-radius: 999px; border: none;
        background: rgba(120, 120, 128, 0.14); color: inherit;
        font-size: 13px; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        flex-shrink: 0;
        transition: transform 100ms ease-out, background 120ms ease;
      }
      .close-btn:hover { background: rgba(120, 120, 128, 0.25); }
      .close-btn:active { transform: scale(0.92); }
      .list {
        display: flex; flex-direction: column; gap: 6px; margin-top: 10px;
      }
      .item {
        display: flex; align-items: center; gap: 8px;
        padding: 8px 10px; border-radius: 12px;
        background: rgba(120, 120, 128, 0.09);
        transition: background 120ms ease;
      }
      .item:hover { background: rgba(120, 120, 128, 0.15); }
      @media (prefers-color-scheme: dark) {
        .item { background: rgba(255, 255, 255, 0.08); }
        .item:hover { background: rgba(255, 255, 255, 0.14); }
      }
      .item-text { flex: 1; min-width: 0; }
      .item-title {
        font-size: 12.5px; font-weight: 600;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .item-meta {
        font-size: 11px; color: #55555C;
        font-variant-numeric: tabular-nums;
        margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      @media (prefers-color-scheme: dark) {
        .item-meta { color: #A1A1AA; }
      }
      .pill {
        border: none; border-radius: 999px; min-height: 28px; padding: 4px 11px;
        font-size: 12px; font-weight: 600; font-family: inherit; cursor: pointer;
        transition: transform 100ms ease-out, background 120ms ease, color 120ms ease;
        flex-shrink: 0;
      }
      .pill:active { transform: scale(0.94); }
      .pill-primary { background: rgba(0, 102, 204, 0.11); color: #0062CC; }
      .pill-primary:hover { background: #0066D6; color: #FFFFFF; }
      @media (prefers-color-scheme: dark) {
        .pill-primary { background: rgba(10, 132, 255, 0.2); color: #4DA3FF; }
        .pill-primary:hover { background: #006EE6; color: #FFFFFF; }
      }
      .pill-ghost {
        min-width: 28px; background: rgba(120, 120, 128, 0.16); color: inherit;
        padding: 4px 8px;
      }
      .pill-ghost:hover { background: rgba(120, 120, 128, 0.28); }
      .footer {
        display: flex; align-items: center; justify-content: space-between;
        margin-top: 10px; padding-top: 8px;
        border-top: 0.5px solid rgba(120, 120, 128, 0.22);
      }
      .link-btn {
        background: none; border: none; color: #0062CC;
        font-size: 12px; font-weight: 600; font-family: inherit; cursor: pointer; padding: 3px 0;
        transition: opacity 100ms ease;
      }
      .link-btn:hover { text-decoration: underline; }
      .link-btn:active { opacity: 0.6; }
      @media (prefers-color-scheme: dark) { .link-btn { color: #4DA3FF; } }
      .later-btn {
        background: none; border: none; color: #55555C;
        font-size: 12px; font-weight: 500; font-family: inherit; cursor: pointer; padding: 3px 0;
        transition: opacity 100ms ease;
      }
      .later-btn:active { opacity: 0.55; }
      @media (prefers-color-scheme: dark) { .later-btn { color: #A1A1AA; } }
    `;

    const card = document.createElement('div');
    card.className = 'glass-card';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Tab-Parkplatz Vorschläge');

    // Symmetrische Ein-/Ausblend-Bahn über echten Apple Spring (X-Achse: von rechts rein, nach rechts raus!)
    const OFF_X = 410;
    let dismissed = false;

    const applyX = (x) => {
      const progress = Math.max(0, Math.min(1, 1 - Math.max(0, x) / OFF_X));
      const scale = 0.96 + 0.04 * progress;
      card.style.transform = `translate3d(${x}px, 0, 0) scale(${scale})`;
      card.style.opacity = String(Math.max(0, Math.min(1, progress * 1.15)));
    };

    const springX = createSpring({
      value: isReducedMotion() ? 0 : OFF_X,
      onUpdate: applyX
    });

    const closeBanner = (rememberDismiss = false, releaseVelocity = 0) => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(activeBannerTimer);
      if (rememberDismiss && domain && mode === 'visit') {
        chrome.runtime.sendMessage({ type: 'DISMISS_PARK_SUGGESTION', domain }).catch(() => {});
      }
      springX.to(OFF_X, {
        velocity: releaseVelocity,
        dampingRatio: 1.0,
        response: 0.3,
        onRest: () => host.remove()
      });
    };

    // 1:1 Pointer-Capture Swipe-to-Dismiss mit Momentum-Projektion & Rubber-Banding
    let pointerId = null;
    let startClientX = 0;
    let startOffsetX = 0;
    let isDragging = false;
    let history = [];

    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      pointerId = e.pointerId;
      card.setPointerCapture(pointerId);
      springX.stop(); // Sofort unterbrechbar mitten im Flug!
      dismissed = false;
      clearTimeout(activeBannerTimer);
      startClientX = e.clientX;
      startOffsetX = springX.value; // Starte vom echten Live-Wert!
      isDragging = false;
      history = [{ x: e.clientX, t: performance.now() }];
    });

    card.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startClientX;
      if (!isDragging && Math.abs(dx) < 8) return; // 8px Hysterese
      isDragging = true;
      card.classList.add('dragging');

      const rawX = startOffsetX + dx;
      // Nach links: progressive Rubber-Band-Resistenz; nach rechts: 1:1 Tracking
      const mappedX = rawX < 0 ? -rubberband(-rawX, 240, 0.45) : rawX;
      springX.set(mappedX);

      const now = performance.now();
      history.push({ x: e.clientX, t: now });
      if (history.length > 6) history.shift();
    });

    const finishDrag = (e) => {
      if (e.pointerId !== pointerId) return;
      try { card.releasePointerCapture(pointerId); } catch (_) {}
      pointerId = null;
      card.classList.remove('dragging');
      if (!isDragging) return;
      isDragging = false;

      // Release-Velocity in px/s aus den letzten Samples berechnen
      let velocity = 0;
      if (history.length >= 2) {
        const first = history[0];
        const last = history[history.length - 1];
        const dtSec = (last.t - first.t) / 1000;
        if (dtSec > 0.005) velocity = (last.x - first.x) / dtSec;
      }

      // Apple Momentum-Projektion entscheidet: wegwerfen oder federnd zurück!
      const projectedX = springX.value + project(velocity, 0.994);
      if (projectedX > 150) {
        closeBanner(true, Math.max(velocity, 450));
      } else {
        // Zurückschnappen mit Velocity-Handoff & leichtem Momentum-Bounce (damping 0.84)
        springX.to(0, { velocity, dampingRatio: 0.84, response: 0.34 });
        startTimer();
      }
    };

    card.addEventListener('pointerup', finishDrag);
    card.addEventListener('pointercancel', finishDrag);

    // Top Meta Row: Source Pill + Swipe Hint
    const topMeta = document.createElement('div');
    topMeta.className = 'top-meta';

    const sourcePill = document.createElement('div');
    sourcePill.className = 'source-pill';
    sourcePill.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg><span>Tab-Parkplatz</span>';

    const swipeHint = document.createElement('span');
    swipeHint.className = 'swipe-hint';
    swipeHint.textContent = '→ Wischen zum Schließen';

    topMeta.appendChild(sourcePill);
    topMeta.appendChild(swipeHint);
    card.appendChild(topMeta);

    const head = document.createElement('div');
    head.className = 'head';

    const headLeft = document.createElement('div');
    headLeft.className = 'head-left';

    const badge = document.createElement('div');
    badge.className = 'app-badge';
    badge.innerHTML =
      '<svg viewBox="0 0 24 24"><rect x="5.5" y="2.5" width="13" height="3.2" rx="1.6" opacity="0.55"/><path fill-rule="evenodd" d="M6.2 7.2h11.6A3.2 3.2 0 0 1 21 10.4v7.4a3.2 3.2 0 0 1-3.2 3.2H6.2A3.2 3.2 0 0 1 3 17.8v-7.4a3.2 3.2 0 0 1 3.2-3.2ZM12 10.5l3.6 3.6-3.6 3.6-3.6-3.6 3.6-3.6Z"/></svg>';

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
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Schließen';
    closeBtn.setAttribute('aria-label', 'Banner schließen');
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
        const expStr = formatExpiryShort(m.parkedAt, m.keepForever, parkAutoDeleteHours);
        meta.textContent = expStr
          ? `${domPart}${expStr}`
          : `${domPart}Geparkt ${formatRelativeTime(m.parkedAt)}`;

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
        openNewBtn.type = 'button';
        openNewBtn.className = 'pill pill-ghost';
        openNewBtn.textContent = '+';
        openNewBtn.title = 'In neuem Tab aus dem Parkplatz öffnen';
        openNewBtn.setAttribute('aria-label', `${m.title || m.url} in neuem Tab öffnen`);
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

    // Kritisch gedämpfter Apple Spring-Eintritt (damping 1.0, response 0.36)
    applyX(isReducedMotion() ? 0 : OFF_X);
    springX.to(0, { dampingRatio: 1.0, response: 0.36 });

    const timeoutMs = matches.length > 0 ? 22000 : 4500;
    const startTimer = () => {
      clearTimeout(activeBannerTimer);
      activeBannerTimer = setTimeout(() => closeBanner(false), timeoutMs);
    };
    card.addEventListener('mouseenter', () => clearTimeout(activeBannerTimer));
    card.addEventListener('mouseleave', () => {
      if (!isDragging && !dismissed) startTimer();
    });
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
            parkAutoDeleteHours: resp.parkAutoDeleteHours || 0,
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

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const initialQ = urlParams.get('q') || urlParams.get('query');
      if (initialQ && initialQ.trim().length >= 2) {
        triggerSearchParkplatz(initialQ);
      }
    } catch (_) {}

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
      searchDebounce = setTimeout(() => triggerSearchParkplatz(val), 140);
    }, { capture: true, passive: true });

    return true;
  }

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
