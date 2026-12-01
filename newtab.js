// RAM Guard – 1:1 Chrome Omnibox New Tab + Tab-Parkplatz oben

const DEFAULT_SHORTCUTS = [
  { name: 'YouTube', url: 'https://www.youtube.com' },
  { name: 'GitHub', url: 'https://github.com' },
  { name: 'Gmail', url: 'https://mail.google.com' },
  { name: 'ChatGPT', url: 'https://chatgpt.com' }
];

// Fallback-Liste nur falls der lokale Chrome-Verlauf für eine bekannte Domain noch leer ist
const KNOWN_SITES = [
  { name: 'YouTube', host: 'youtube.com', url: 'https://www.youtube.com' },
  { name: 'GitHub', host: 'github.com', url: 'https://github.com' },
  { name: 'Gmail', host: 'mail.google.com', url: 'https://mail.google.com' },
  { name: 'Google Drive', host: 'drive.google.com', url: 'https://drive.google.com' },
  { name: 'WhatsApp Web', host: 'web.whatsapp.com', url: 'https://web.whatsapp.com' },
  { name: 'Spotify', host: 'open.spotify.com', url: 'https://open.spotify.com' },
  { name: 'ChatGPT', host: 'chatgpt.com', url: 'https://chatgpt.com' },
  { name: 'Reddit', host: 'reddit.com', url: 'https://www.reddit.com' },
  { name: 'Discord', host: 'discord.com', url: 'https://discord.com/app' },
  { name: 'Twitch', host: 'twitch.tv', url: 'https://www.twitch.tv' },
  { name: 'Netflix', host: 'netflix.com', url: 'https://www.netflix.com' },
  { name: 'Amazon', host: 'amazon.de', url: 'https://www.amazon.de' },
  { name: 'Wikipedia', host: 'de.wikipedia.org', url: 'https://de.wikipedia.org' },
  { name: 'Instagram', host: 'instagram.com', url: 'https://www.instagram.com' },
  { name: 'X / Twitter', host: 'x.com', url: 'https://x.com' }
];

let parkedTabs = [];
let parkAutoDeleteHours = 72;
let openTabs = [];
let shortcuts = [];
let flatResults = [];
let selectedIndex = 0;
let switchPillFocused = false;
let typedQuery = '';
let googleSuggestions = [];
let googleSuggestQuery = '';
let preloadedHistory = [];
let preloadedBookmarks = [];
let learnedShortcuts = {};
let unifiedChromeItems = [];
let historyQuery = '';
let suggestTimer = null;
let suggestAbort = null;
let panelOpen = false;

const $ = (id) => document.getElementById(id);

const SEARCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/></svg>';
const CLOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
const SWITCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 12h6"/><path d="m13 9 3 3-3 3"/></svg>';
const PARK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>';

function showResultsPanel() {
  const shell = $('omniboxShell');
  const panel = $('resultsPanel');
  if (!panelOpen) {
    panelOpen = true;
    panel.classList.remove('hidden');
    if (shell) shell.classList.add('open');
  }
}

function hideResultsPanel() {
  const shell = $('omniboxShell');
  const panel = $('resultsPanel');
  panelOpen = false;
  panel.classList.add('hidden');
  if (shell) shell.classList.remove('open');
}

// Undo Toast
let undoAction = null;
let undoTimer = null;

function showUndoToast(message, onUndo) {
  undoAction = onUndo;
  $('undoText').textContent = message;
  $('undoToast').classList.add('show');
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    $('undoToast').classList.remove('show');
    undoAction = null;
  }, 5000);
}

$('btnUndo').addEventListener('click', async () => {
  clearTimeout(undoTimer);
  $('undoToast').classList.remove('show');
  if (undoAction) {
    const fn = undoAction;
    undoAction = null;
    await fn();
  }
});

function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const c = $('clock');
  if (c) c.textContent = timeStr;
  const d = $('date');
  if (d) {
    d.textContent = now.toLocaleDateString('de-DE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });
  }
}

let currentLayout = 'centered';
let currentSettings = {
  newTabTheme: 'chrome',
  newTabLayout: 'centered',
  chromeThemeMode: 'system',
  chromeThemeSeed: '',
  chromeThemeUseDevice: true
};
let nativeChromeProfile = null;
let hasCustomShortcutsSaved = false;

const GOOGLE_APPS = [
  { name: 'Suche', url: 'https://www.google.com', domain: 'google.com' },
  { name: 'Maps', url: 'https://maps.google.com', domain: 'maps.google.com' },
  { name: 'YouTube', url: 'https://www.youtube.com', domain: 'youtube.com' },
  { name: 'Gmail', url: 'https://mail.google.com', domain: 'mail.google.com' },
  { name: 'Drive', url: 'https://drive.google.com', domain: 'drive.google.com' },
  { name: 'Kalender', url: 'https://calendar.google.com', domain: 'calendar.google.com' },
  { name: 'Docs', url: 'https://docs.google.com', domain: 'docs.google.com' },
  { name: 'Fotos', url: 'https://photos.google.com', domain: 'photos.google.com' },
  { name: 'Übersetzer', url: 'https://translate.google.com', domain: 'translate.google.com' },
  { name: 'Gemini', url: 'https://gemini.google.com', domain: 'gemini.google.com' }
];

function applyLayout(layout) {
  currentLayout = layout === 'top-left' ? 'top-left' : 'centered';
  const rootEl = document.documentElement || document.body;
  if (rootEl?.classList) {
    rootEl.classList.toggle('layout-top-left', currentLayout === 'top-left');
    rootEl.classList.toggle('layout-centered', currentLayout === 'centered');
  }
  const lbl = $('layoutLabel');
  if (lbl) lbl.textContent = currentLayout === 'top-left' ? 'Oben links' : 'Zentriert';
}

function updateGoogleLogo(scheme) {
  const img = $('googleLogo');
  const fb = $('googleLogoFallback');
  if (!img) return;
  const dark = scheme === 'dark';
  const svg = dark
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 272 92"><text x="136" y="70" text-anchor="middle" font-family="Product Sans, Segoe UI, Arial, sans-serif" font-size="76" font-weight="500" letter-spacing="-2.5" fill="#FFFFFF">Google</text></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 272 92"><text x="136" y="70" text-anchor="middle" font-family="Product Sans, Segoe UI, Arial, sans-serif" font-size="76" font-weight="600" letter-spacing="-2.5"><tspan fill="#4285F4">G</tspan><tspan fill="#EA4335">o</tspan><tspan fill="#FBBC05">o</tspan><tspan fill="#4285F4">g</tspan><tspan fill="#34A853">l</tspan><tspan fill="#EA4335">e</tspan></text></svg>`;
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (fb) fb.classList.add('hidden');
}

function applyFullTheme() {
  const theme = currentSettings.newTabTheme === 'apple' ? 'apple' : 'chrome';
  const layout = currentSettings.newTabLayout === 'top-left' ? 'top-left' : 'centered';
  applyLayout(layout);

  const prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const T = window.RAMGuardTheme;
  let scheme = prefersDark ? 'dark' : 'light';
  let tokens = null;
  let resolvedSeed = '';

  if (T) {
    const resolved = T.resolveTheme(currentSettings, nativeChromeProfile, prefersDark);
    scheme = resolved.scheme;
    tokens = resolved.tokens;
    resolvedSeed = resolved.seed;
    const state = { theme, layout, scheme, tokens };
    T.applyToDocument(state);
    T.saveCache(state);
  } else if (document.documentElement?.dataset) {
    document.documentElement.dataset.theme = theme;
  }

  updateGoogleLogo(scheme);
  const czLabel = $('customizeLabel');
  if (czLabel) czLabel.textContent = theme === 'apple' ? 'Anpassen' : 'Chrome anpassen';
  syncCustomizeUI(resolvedSeed);
}

function renderGoogleAppsPopover() {
  const pop = $('appsPopover');
  if (!pop || pop.children.length > 0) return;
  for (const app of GOOGLE_APPS) {
    const a = document.createElement('a');
    a.className = 'app-item';
    a.href = app.url;
    a.setAttribute('role', 'menuitem');
    const iconBox = document.createElement('span');
    iconBox.className = 'app-icon';
    const img = document.createElement('img');
    img.src = `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(app.domain)}`;
    img.alt = '';
    img.onerror = () => { iconBox.textContent = app.name.slice(0, 1); };
    iconBox.appendChild(img);
    const label = document.createElement('span');
    label.textContent = app.name;
    a.appendChild(iconBox);
    a.appendChild(label);
    pop.appendChild(a);
  }
}

function renderAccountAvatar(account) {
  const link = $('avatarLink');
  const img = $('avatarImg');
  const init = $('avatarInitial');
  const person = $('avatarPerson');
  if (!link || !img || !init || !person) return;

  if (account?.name || account?.email) {
    link.title = account.email ? `${account.name || account.email} (${account.email})` : account.name;
  }

  if (account?.pictureUrl) {
    img.src = account.pictureUrl;
    img.onload = () => {
      img.classList.remove('hidden');
      init.classList.add('hidden');
      person.classList.add('hidden');
    };
    img.onerror = () => {
      img.classList.add('hidden');
      const ch = (account.givenName || account.name || account.email || '').trim().slice(0, 1).toUpperCase();
      if (ch) {
        init.textContent = ch;
        init.classList.remove('hidden');
        person.classList.add('hidden');
      }
    };
  } else if (account?.givenName || account?.name || account?.email) {
    const ch = (account.givenName || account.name || account.email).trim().slice(0, 1).toUpperCase();
    init.textContent = ch;
    init.classList.remove('hidden');
    img.classList.add('hidden');
    person.classList.add('hidden');
  }
}

function buildCustomizePalette() {
  const wrap = $('czPalette');
  const T = window.RAMGuardTheme;
  if (!wrap || !T || wrap.children.length > 0) return;

  for (const hex of T.PALETTE) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.dataset.seed = hex;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    btn.title = hex;
    const disc = document.createElement('span');
    disc.className = 'disc';
    const [h, s] = T.rgbToHsl(...(T.hexToRgb(hex) || [90, 100, 130]));
    const lightHalf = T.hslToHex(h, Math.min(s, 0.75), 0.78);
    const mutedHalf = T.hslToHex(h, Math.min(s * 0.45, 0.3), 0.48);
    disc.style.background = `conic-gradient(from 90deg, ${mutedHalf} 0 90deg, ${lightHalf} 90deg 180deg, ${hex} 180deg 360deg)`;
    btn.appendChild(disc);
    btn.addEventListener('click', () => {
      updateNewTabSetting({ chromeThemeSeed: hex, chromeThemeUseDevice: false });
    });
    wrap.appendChild(btn);
  }

  // 16. Kachel: Eigene Farbe (Pipette)
  const custom = document.createElement('label');
  custom.className = 'swatch custom';
  custom.title = 'Eigene Farbe wählen';
  custom.innerHTML = '<span class="disc" aria-hidden="true">✎</span><input type="color" id="czCustomColor" aria-label="Eigene Farbe wählen">';
  wrap.appendChild(custom);
  const picker = $('czCustomColor');
  if (picker) {
    picker.addEventListener('input', (e) => {
      updateNewTabSetting({ chromeThemeSeed: e.target.value.toUpperCase(), chromeThemeUseDevice: false });
    });
  }
}

function syncCustomizeUI(resolvedSeed = '') {
  const setGroup = (id, val) => {
    const g = $(id);
    if (!g) return;
    g.querySelectorAll('button[data-value]').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.value === val));
    });
  };
  setGroup('czTheme', currentSettings.newTabTheme === 'apple' ? 'apple' : 'chrome');
  setGroup('czLayout', currentSettings.newTabLayout === 'top-left' ? 'top-left' : 'centered');
  setGroup('czMode', currentSettings.chromeThemeMode || 'system');

  const wrap = $('czPalette');
  const activeSeed = (currentSettings.chromeThemeUseDevice ? resolvedSeed : currentSettings.chromeThemeSeed || '').toUpperCase();
  if (wrap) {
    wrap.querySelectorAll('.swatch[data-seed]').forEach((btn) => {
      btn.setAttribute('aria-checked', String(btn.dataset.seed.toUpperCase() === activeSeed));
    });
  }
  const devToggle = $('czUseDevice');
  if (devToggle) devToggle.checked = currentSettings.chromeThemeUseDevice !== false;
  const hint = $('czDeviceHint');
  if (hint) {
    hint.textContent = nativeChromeProfile?.themeSeed
      ? `Aktiv aus Chrome-Profil (${nativeChromeProfile.profile})`
      : 'Farben direkt aus deinem Chrome-Profil (via Installer)';
  }
}

async function updateNewTabSetting(patch) {
  currentSettings = { ...currentSettings, ...patch };
  applyFullTheme();
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
    const merged = { ...(resp?.settings || {}), ...patch };
    await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings: merged });
  } catch (_) {}
}

async function saveShortcutsEverywhere(list) {
  hasCustomShortcutsSaved = true;
  await chrome.storage.local.set({ newTabShortcuts: list });
  try {
    if (chrome.storage.sync) {
      await chrome.storage.sync.set({ newTabShortcuts: list.slice(0, 12) });
    }
  } catch (_) {}
}

async function loadInitialShortcuts(localSaved) {
  if (Array.isArray(localSaved) && localSaved.length > 0) {
    hasCustomShortcutsSaved = true;
    return localSaved;
  }
  // 1) Sync-Speicher (falls auf anderem PC bereits eingerichtet)
  try {
    if (chrome.storage.sync) {
      const synced = await chrome.storage.sync.get('newTabShortcuts');
      if (Array.isArray(synced?.newTabShortcuts) && synced.newTabShortcuts.length > 0) {
        hasCustomShortcutsSaved = true;
        return synced.newTabShortcuts;
      }
    }
  } catch (_) {}

  // 2) Offizielle Chrome TopSites-API (automatisch auf jedem PC!)
  try {
    if (chrome.topSites?.get) {
      const top = await chrome.topSites.get();
      if (Array.isArray(top) && top.length > 0) {
        return top.slice(0, 8).map((t) => ({
          name: (t.title || formatCleanLink(t.url, 22)).slice(0, 26),
          url: t.url
        }));
      }
    }
  } catch (_) {}

  return [...DEFAULT_SHORTCUTS];
}

function formatCleanLink(url, maxLen = 68) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    let rest = (u.pathname === '/' ? '' : u.pathname) + u.search;
    try { rest = decodeURIComponent(rest); } catch (_) {}
    const full = host ? host + rest : rest.replace(/^\/+/, '');
    return full.length > maxLen ? full.slice(0, maxLen - 1) + '…' : full;
  } catch {
    return url;
  }
}

function normalizeUrlKey(url) {
  return String(url || '').split('#')[0].replace(/\/$/, '').toLowerCase();
}

async function fetchGoogleSuggestions(query) {
  if (suggestAbort) suggestAbort.abort();
  const q = query.trim();
  if (!q) {
    googleSuggestions = [];
    googleSuggestQuery = '';
    return;
  }
  suggestAbort = new AbortController();
  try {
    const resp = await fetch(
      `https://suggestqueries.google.com/complete/search?client=chrome&hl=de&q=${encodeURIComponent(q)}`,
      { signal: suggestAbort.signal, credentials: 'omit' }
    );
    if (!resp.ok) return;
    const data = await resp.json();
    const list = Array.isArray(data?.[1]) ? data[1] : [];
    if (typedQuery.trim() !== q) return;
    const qLower = q.toLowerCase();
    googleSuggestions = list
      .filter((s) => typeof s === 'string' && s.trim().toLowerCase() !== qLower)
      .slice(0, 6);
    googleSuggestQuery = q;
    renderSearchResults(false);
  } catch (_) {}
}

function extractSearchQueryFromUrl(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    if (/(^|\.)google\.[a-z.]+$/.test(h) && u.pathname === '/search') {
      return (u.searchParams.get('q') || '').trim();
    }
    if (/(^|\.)bing\.com$/.test(h) && u.pathname === '/search') {
      return (u.searchParams.get('q') || '').trim();
    }
    if (/(^|\.)duckduckgo\.com$/.test(h) && u.searchParams.has('q')) {
      return (u.searchParams.get('q') || '').trim();
    }
  } catch (_) {}
  return '';
}

// Eigenes Chrome-"Shortcuts"-Gedächtnis: lernt aus jedem Klick
async function recordLearnedShortcut(query, url, title, kind) {
  const q = (query || '').trim().toLowerCase();
  if (!q || !url) return;
  const prefixes = new Set([q]);
  if (q.length >= 2) prefixes.add(q.slice(0, 1));
  if (q.length >= 3) prefixes.add(q.slice(0, 2));

  const cleanUrl = url.split('#')[0];
  for (const p of prefixes) {
    const bucket = learnedShortcuts[p] || {};
    const prev = bucket[cleanUrl] || { url: cleanUrl, title: title || '', kind, clicks: 0, lastAt: 0 };
    prev.clicks += p === q ? 2 : 1;
    prev.lastAt = Date.now();
    if (title) prev.title = title;
    bucket[cleanUrl] = prev;
    learnedShortcuts[p] = bucket;
  }
  try {
    await chrome.storage.local.set({ omniboxShortcuts: learnedShortcuts });
  } catch (_) {}
}

function getLearnedBoost(queryLower, url) {
  const bucket = learnedShortcuts[queryLower];
  if (!bucket) return 0;
  const entry = bucket[String(url || '').split('#')[0]];
  if (!entry) return 0;
  return Math.min(entry.clicks, 20) * 85;
}

// ---------- 1:1 Chromium Omnibox Matching & Unified Scoring ----------
// Orientiert sich direkt an Chromium HistoryURLProvider + HistoryQuickProvider + BookmarkProvider + SearchProvider:
// Tier 1 = Host startet exakt mit Eingabe (z. B. "a" -> amazon.de, adomas-mockaitis.rf.gd, aistudio.google.com, adomas.com, adomasmockaitis.github.io)
// Tier 2 = Subdomain-Segment (studio.youtube.com bei "y")
// Tier 3 = Sauberes Pfad-Segment oder erstes Titelwort startet mit Eingabe (z. B. gemini.google.com/u/1/app bei "a", BastiGHG bei "b")

function getChromeMatchTier(url, title, queryLower) {
  const tokens = queryLower.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;

  let host = '';
  let cleanPathSegs = [];
  let queryValues = [];
  let isFile = false;

  try {
    const u = new URL(url);
    if (u.protocol === 'file:') {
      isFile = true;
      let fname = u.pathname.split('/').filter(Boolean).pop() || '';
      try { fname = decodeURIComponent(fname); } catch (_) {}
      cleanPathSegs = fname.toLowerCase().split(/[\s._\-]+/).filter(Boolean);
    } else {
      host = u.hostname.replace(/^www\./, '').toLowerCase();
      let path = u.pathname === '/' ? '' : u.pathname;
      try { path = decodeURIComponent(path); } catch (_) {}
      const rawSegs = path.toLowerCase().split('/').filter(Boolean);
      cleanPathSegs = rawSegs
        .filter((seg) => !/^[0-9a-f]{8}-[0-9a-f-]{12,}$/i.test(seg) && !/^[0-9a-f]{12,}$/i.test(seg))
        .map((seg) => seg.replace(/^@/, ''));
      const keepParams = ['q', 'search_query', 'k', 'term', 'tab'];
      for (const [k, v] of u.searchParams.entries()) {
        if (keepParams.includes(k.toLowerCase())) queryValues.push(v.toLowerCase());
      }
    }
  } catch (_) {}

  const hostParts = host ? host.split('.') : [];
  const titleLower = (title || '').trim().toLowerCase();

  if (tokens.length === 1 && tokens[0].length <= 2) {
    const tok = tokens[0];
    if (host && host.startsWith(tok)) return 1;
    if (host && hostParts.some((p) => p.length > 2 && p.startsWith(tok))) return 2;

    if (isFile) {
      if (cleanPathSegs.length > 0 && cleanPathSegs[0].startsWith(tok)) return 3;
      if (titleLower.startsWith(tok)) return 3;
      return 0;
    }

    if (cleanPathSegs.some((seg) => seg.length >= 2 && seg.startsWith(tok))) return 3;

    const firstWordMatch = titleLower.match(/^(?:\(\d+\)\s*)?([a-z0-9äöüß]+)/i);
    if (firstWordMatch && firstWordMatch[1].length >= 2 && firstWordMatch[1].startsWith(tok)) {
      return 3;
    }
    return 0;
  }

  // Bei 3+ Zeichen oder mehreren Wörtern: Volltext-Suche über Host, Pfad, Query & Titel
  const hay = `${host} ${cleanPathSegs.join(' ')} ${queryValues.join(' ')} ${titleLower}`;
  if (!tokens.every((t) => hay.includes(t))) return 0;
  if (host && host.startsWith(tokens[0])) return 1;
  if (host && hostParts.some((p) => p.startsWith(tokens[0]))) return 2;
  return 3;
}

function matchesChromeQuery(url, title, queryLower) {
  return getChromeMatchTier(url, title, queryLower) > 0;
}

// Exakte Chromium-inspirierte Relevanz-Berechnung (typedCount + visitCount + recency + bookmark + URL-Sauberkeit)
function scoreUrlCandidate(item, queryLower, isBookmark = false) {
  const tier = getChromeMatchTier(item.url, item.title, queryLower);
  if (tier === 0) return 0;

  const now = Date.now();
  const ageDays = Math.max(0, (now - (item.lastVisitTime || 0)) / 86400000);
  // Chromium HQP Recency-Faktor: sanft abfallend statt extreme Dominanz der letzten Stunde
  const recencyScore = ageDays < 1 ? 140 : ageDays < 4 ? 115 : ageDays < 14 ? 85 : ageDays < 45 ? 55 : ageDays < 120 ? 30 : 12;

  const typed = item.typedCount || 0;
  const visits = item.visitCount || (isBookmark ? 3 : 1);

  // Chromium HistoryURLProvider: Direkt getippte URLs (typedCount >= 1) erhalten massiven Vorsprung!
  const typedScore = typed > 0 ? 420 + Math.min(Math.log2(typed + 1) * 140, 420) : 0;
  const visitScore = Math.min(Math.log2(visits + 1) * 95, 480);
  const bookmarkScore = isBookmark ? 340 : 0;
  const tierBase = tier === 1 ? 1100 : tier === 2 ? 780 : 340;

  let score = tierBase + typedScore + visitScore + recencyScore + bookmarkScore + getLearnedBoost(queryLower, item.url);

  try {
    const u = new URL(item.url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const pathLen = u.pathname === '/' ? 0 : u.pathname.length;
    const isRoot = pathLen === 0 && !u.search;
    if (isRoot) score += 160;
    else if (pathLen <= 24 && !u.search) score += 70;
    else if (u.pathname.startsWith('/@')) score += 65;

    // Zu lange/kryptische Chat- oder Tracking-Unterseiten abwerten (z. B. /app/7f8a9b...)
    const lastSeg = u.pathname.split('/').filter(Boolean).pop() || '';
    if (/^[0-9a-z_-]{14,}$/i.test(lastSeg) && /[0-9]/.test(lastSeg) && host !== 'youtube.com') {
      score -= 220;
    }
    if (u.search.length > 60) score -= 45;
  } catch (_) {}

  return score;
}

function findOpenTabForUrl(url) {
  if (!url || openTabs.length === 0) return null;
  const cleanTarget = normalizeUrlKey(url);
  const exact = openTabs.find((t) => normalizeUrlKey(t.url) === cleanTarget);
  if (exact) return exact;
  try {
    const targetU = new URL(url);
    if (targetU.pathname === '/' && !targetU.search) {
      const host = targetU.hostname.replace(/^www\./, '').toLowerCase();
      return openTabs.find((t) => {
        try {
          const u = new URL(t.url);
          return u.hostname.replace(/^www\./, '').toLowerCase() === host && u.pathname === '/';
        } catch {
          return false;
        }
      }) || null;
    }
  } catch (_) {}
  return null;
}

function findOpenTabForSearch(term) {
  if (!term || openTabs.length === 0) return null;
  const target = term.trim().toLowerCase();
  return openTabs.find((t) => extractSearchQueryFromUrl(t.url).toLowerCase() === target) || null;
}

// Einheitliches Chrome-Ranking über Verlauf + Lesezeichen + frühere Suchen (alles in EINER Rangliste wie Chrome!)
function buildUnifiedChromeRanking(historyItems, bookmarkItems, query) {
  const qLower = query.trim().toLowerCase();
  if (!qLower) return [];
  const tokens = qLower.split(/\s+/).filter(Boolean);

  const bookmarkUrlSet = new Set(bookmarkItems.map((b) => normalizeUrlKey(b.url)));
  const candidates = [];
  const seenUrlKeys = new Set();
  const seenSearchKeys = new Set();

  // 1) Verlauf (Websites + frühere Google-Suchen)
  for (const item of historyItems) {
    if (!item.url || item.url.startsWith('chrome://') || item.url.startsWith('chrome-extension://')) continue;

    const pastSearch = extractSearchQueryFromUrl(item.url);
    if (pastSearch) {
      const sKey = pastSearch.toLowerCase();
      const searchMatches =
        qLower.length <= 2
          ? sKey.startsWith(qLower)
          : tokens.every((t) => sKey.startsWith(t) || sKey.includes(' ' + t));
      if (searchMatches && !seenSearchKeys.has(sKey)) {
        seenSearchKeys.add(sKey);
        const now = Date.now();
        const ageHours = Math.max(0.05, (now - (item.lastVisitTime || 0)) / 3600000);
        const openSearchTab = findOpenTabForSearch(pastSearch);
        // Nur sehr frische, offene oder häufig wiederholte Suchen konkurrieren mit getippten Websites – exakt wie Chrome!
        const recencyBoost = ageHours < 2 ? 360 : ageHours < 12 ? 210 : ageHours < 48 ? 110 : 40;
        const openBoost = openSearchTab ? 680 : 0;
        const freqBoost = Math.min((item.visitCount || 1) * 90, 450);
        const score = 760 + recencyBoost + openBoost + freqBoost + getLearnedBoost(qLower, item.url);

        candidates.push({
          kind: 'history-search',
          term: pastSearch,
          url: openSearchTab?.url || `https://www.google.com/search?q=${encodeURIComponent(pastSearch)}`,
          title: pastSearch,
          score,
          switchTab: openSearchTab ? { id: openSearchTab.id, windowId: openSearchTab.windowId } : null
        });
      }
      continue;
    }

    const urlKey = normalizeUrlKey(item.url);
    if (seenUrlKeys.has(urlKey)) continue;
    const isBm = bookmarkUrlSet.has(urlKey);
    const score = scoreUrlCandidate(item, qLower, isBm);
    if (score <= 0) continue;

    seenUrlKeys.add(urlKey);
    candidates.push({
      kind: 'history',
      url: item.url,
      title: item.title || '',
      typedCount: item.typedCount || 0,
      visitCount: item.visitCount || 1,
      lastVisitTime: item.lastVisitTime || 0,
      isBookmark: isBm,
      score
    });
  }

  // 2) Lesezeichen, die nicht in den jüngsten History-Items enthalten waren (wie Chromes BookmarkProvider!)
  for (const bm of bookmarkItems) {
    if (!bm.url) continue;
    const urlKey = normalizeUrlKey(bm.url);
    if (seenUrlKeys.has(urlKey)) continue;
    const score = scoreUrlCandidate({ url: bm.url, title: bm.title, visitCount: 4, typedCount: 0, lastVisitTime: bm.dateAdded || 0 }, qLower, true);
    if (score <= 0) continue;
    seenUrlKeys.add(urlKey);
    candidates.push({
      kind: 'history',
      url: bm.url,
      title: bm.title || '',
      typedCount: 0,
      visitCount: 4,
      lastVisitTime: bm.dateAdded || 0,
      isBookmark: true,
      score
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  // Diversitäts-Regel wie Chrome (verhindert 4x identische Subpfade derselben Domain)
  const diverse = [];
  const hostCounts = new Map();
  const segCounts = new Map();
  let searchCount = 0;

  for (const c of candidates) {
    if (c.kind === 'history-search') {
      if (searchCount >= 2) continue;
      searchCount++;
      diverse.push(c);
      if (diverse.length >= 16) break;
      continue;
    }

    let hostKey = c.url;
    let segKey = c.url;
    let isChannel = false;
    try {
      const u = new URL(c.url);
      hostKey = u.hostname.replace(/^www\./, '').toLowerCase();
      const firstSeg = u.pathname.split('/').filter(Boolean)[0] || '';
      isChannel = hostKey === 'youtube.com' && firstSeg.startsWith('@');
      segKey = `${hostKey}/${firstSeg}`;
    } catch (_) {}

    const hostLimit = hostKey === 'youtube.com' ? 4 : 2;
    const segLimit = isChannel ? 1 : hostKey.startsWith('studio.') ? 1 : 2;

    if ((hostCounts.get(hostKey) || 0) >= hostLimit) continue;
    if ((segCounts.get(segKey) || 0) >= segLimit) continue;

    hostCounts.set(hostKey, (hostCounts.get(hostKey) || 0) + 1);
    segCounts.set(segKey, (segCounts.get(segKey) || 0) + 1);
    diverse.push(c);
    if (diverse.length >= 16) break;
  }

  return diverse;
}

function queryLocalCacheInstant(query) {
  const q = query.trim();
  if (!q) {
    unifiedChromeItems = [];
    historyQuery = '';
    return;
  }
  unifiedChromeItems = buildUnifiedChromeRanking(preloadedHistory, preloadedBookmarks, q);
  historyQuery = q;
}

async function preloadChromeData() {
  if (chrome.history) {
    try {
      // 10.000 Einträge decken Monate an direkt getippten URLs ab (z. B. adomas-mockaitis.rf.gd, adomas.com, hangul-studio)
      preloadedHistory = await chrome.history.search({
        text: '',
        maxResults: 10000,
        startTime: 0
      });
    } catch (_) {
      preloadedHistory = [];
    }
  }
  if (chrome.bookmarks) {
    try {
      const tree = await chrome.bookmarks.getTree();
      const flat = [];
      const walk = (nodes, inParkFolder = false) => {
        for (const n of nodes || []) {
          const isPark = !n.url && (n.title === '📦 RAM Guard Parkplatz' || n.title === 'RAM Guard Parkplatz');
          if (n.url && !inParkFolder && !n.url.startsWith('chrome://') && !(n.title || '').includes('[📦 Parkplatz]')) {
            flat.push(n);
          }
          if (n.children) walk(n.children, inParkFolder || isPark);
        }
      };
      walk(tree, false);
      preloadedBookmarks = flat;
    } catch (_) {
      preloadedBookmarks = [];
    }
  }
}

async function fetchChromeHistory(query) {
  if (!chrome.history) return;
  const q = query.trim();
  if (!q) return;

  try {
    const items = await chrome.history.search({
      text: q,
      maxResults: 1500,
      startTime: 0
    });
    if (typedQuery.trim() !== q) return;

    const combinedMap = new Map();
    for (const it of [...preloadedHistory, ...items]) {
      if (it.url && !combinedMap.has(it.url)) combinedMap.set(it.url, it);
    }
    unifiedChromeItems = buildUnifiedChromeRanking([...combinedMap.values()], preloadedBookmarks, q);
    historyQuery = q;
    renderSearchResults(false);
  } catch (_) {}
}

async function refreshOpenTabs() {
  try {
    const current = await chrome.tabs.getCurrent();
    const all = await chrome.tabs.query({});
    openTabs = all.filter(
      (t) =>
        t.id !== current?.id &&
        t.url &&
        !t.url.startsWith('chrome://') &&
        !t.url.startsWith('chrome-extension://')
    );
  } catch (_) {
    openTabs = [];
  }
}

function getFavicon(url) {
  try {
    let host = new URL(url).hostname.toLowerCase();
    if (host.endsWith('.youtube.com')) host = 'www.youtube.com';
    return `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}`;
  } catch {
    return 'icons/icon48.png';
  }
}

function formatRelativeTime(ts) {
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  const hours = Math.round(diffMin / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  return `vor ${Math.round(hours / 24)} Tg.`;
}

function formatExpiryShort(item) {
  if (item.keepForever) return '★ Gemerkt';
  if (!parkAutoDeleteHours || parkAutoDeleteHours <= 0) return `Geparkt ${formatRelativeTime(item.parkedAt)}`;
  const remainMs = (item.parkedAt || Date.now()) + parkAutoDeleteHours * 3600 * 1000 - Date.now();
  if (remainMs <= 0) return 'wird gleich gelöscht';
  const mins = Math.ceil(remainMs / 60000);
  if (mins < 60) return `wird in ${mins} Min. gelöscht`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `wird in ${hrs} Std. gelöscht`;
  const days = Math.floor(hrs / 24);
  return `wird in ${days} Tg. gelöscht`;
}

function looksLikeMathOrQuestion(q) {
  return /\s/.test(q) || /[=+\-*/^?()]/.test(q);
}

// Ermittelt Zeile 1 (Inline-Autocomplete) exakt wie Chromes HistoryURLProvider
function resolvePrimarySite(query) {
  const q = query.trim().toLowerCase();
  if (!q || looksLikeMathOrQuestion(q)) return null;

  // 1) Direkte URL / Domain
  if (/^https?:\/\//i.test(q)) {
    return { label: formatCleanLink(q), name: formatCleanLink(q), url: q };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q)) {
    return { label: q, name: q, url: `https://${q}` };
  }

  // 2) Meistgetippte / meistbesuchte Domain aus dem eigenen Verlauf (mit echtem Seitentitel!)
  const domainScores = new Map();
  const sourcePool = [...preloadedHistory, ...unifiedChromeItems.filter((x) => x.kind === 'history')];
  const seenForDomain = new Set();

  for (const h of sourcePool) {
    if (!h.url || h.url.startsWith('chrome')) continue;
    const uk = normalizeUrlKey(h.url);
    if (seenForDomain.has(uk)) continue;
    seenForDomain.add(uk);
    try {
      const u = new URL(h.url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      const host = u.hostname.replace(/^www\./, '').toLowerCase();
      if (!host.startsWith(q)) continue;

      const prev = domainScores.get(host) || {
        host,
        origin: `${u.protocol}//${u.hostname}`,
        score: 0,
        title: '',
        rootUrl: ''
      };
      const typed = h.typedCount || 0;
      const visits = h.visitCount || 1;
      prev.score += typed * 120 + visits * 5 + getLearnedBoost(q, h.url);
      if (u.pathname === '/' && !u.search) {
        prev.score += 180;
        if (h.title) prev.title = h.title;
        prev.rootUrl = h.url;
      } else if (!prev.title && h.title) {
        prev.title = h.title;
      }
      domainScores.set(host, prev);
    } catch (_) {}
  }

  if (domainScores.size > 0) {
    const best = [...domainScores.values()].sort((a, b) => b.score - a.score)[0];
    const knownMeta = KNOWN_SITES.find((s) => s.host === best.host);
    // Echter Seitentitel aus Chromes Verlauf (z. B. "Amazon.de: Günstige Preise...") vor Fallback!
    return {
      label: best.host,
      name: best.title || knownMeta?.name || best.host,
      url: best.rootUrl || knownMeta?.url || best.origin
    };
  }

  // 3) Shortcut des Nutzers
  const scMatch = shortcuts.find(
    (s) => s.name.toLowerCase().startsWith(q) || formatCleanLink(s.url).toLowerCase().startsWith(q)
  );
  if (scMatch) {
    return { label: formatCleanLink(scMatch.url), name: scMatch.name, url: scMatch.url };
  }

  // 4) Fallback bekannte Websites
  const known = KNOWN_SITES.find(
    (s) => s.host.startsWith(q) || s.name.toLowerCase().startsWith(q)
  );
  if (known) {
    return { label: known.host, name: known.name, url: known.url };
  }

  // 5) Basisdomain eines geparkten Tabs
  const parkedHostMatch = parkedTabs.find((p) => {
    try {
      const h = new URL(p.url).hostname.replace(/^www\./, '').toLowerCase();
      return h.startsWith(q);
    } catch {
      return false;
    }
  });
  if (parkedHostMatch) {
    try {
      const u = new URL(parkedHostMatch.url);
      const host = u.hostname.replace(/^www\./, '');
      return { label: host, name: host, url: `${u.protocol}//${u.hostname}` };
    } catch (_) {}
  }

  return null;
}

// Exaktes Chrome-Fettmarkieren: nur Wort-/Segment-Anfänge (wie "**A**mazon.de – **a**mazon.de", nie mitten im Wort!)
function appendHighlighted(container, text, query) {
  const raw = String(text || '');
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!raw || tokens.length === 0) {
    container.textContent = raw;
    return;
  }

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Bei kurzen 1-2-Zeichen-Eingaben wie Chrome nur am Wort-/Pfad-Anfang fett markieren
  const shortOnly = tokens.every((t) => t.length <= 2);
  const re = shortOnly
    ? new RegExp(`(^|[\\s/.\\-_:|(\\[@])(${escaped.join('|')})`, 'gi')
    : new RegExp(`(${escaped.join('|')})`, 'gi');

  let lastIdx = 0;
  let match;
  while ((match = re.exec(raw)) !== null) {
    const prefix = shortOnly ? match[1] : '';
    const hit = shortOnly ? match[2] : match[1];
    const hitStart = match.index + prefix.length;
    if (hitStart > lastIdx) {
      container.appendChild(document.createTextNode(raw.slice(lastIdx, hitStart)));
    }
    const b = document.createElement('b');
    b.textContent = hit;
    container.appendChild(b);
    lastIdx = hitStart + hit.length;
  }
  if (lastIdx < raw.length) {
    container.appendChild(document.createTextNode(raw.slice(lastIdx)));
  }
}

function findMatchingParked(query) {
  const qLower = query.trim().toLowerCase();
  if (!qLower) return [];
  const limit = qLower.length <= 2 ? 3 : qLower.length <= 4 ? 5 : 6;
  const scored = parkedTabs
    .map((item) => ({ item, tier: getChromeMatchTier(item.url, item.title, qLower) }))
    .filter((x) => x.tier > 0)
    .sort((a, b) => a.tier - b.tier);
  return scored.slice(0, limit).map((x) => x.item);
}

async function openParkedTab(item, newTab = false) {
  const remaining = parkedTabs.filter((x) => x.id !== item.id);
  parkedTabs = remaining;
  await chrome.storage.local.set({ parkedTabs: remaining });
  if (newTab) {
    window.open(item.url, '_blank');
    renderRecentParked();
    renderSearchResults();
  } else {
    window.location.href = item.url;
  }
}

async function switchToExistingTab(tabId, windowId) {
  try {
    await chrome.tabs.update(tabId, { active: true });
    if (windowId) await chrome.windows.update(windowId, { focused: true });
    const current = await chrome.tabs.getCurrent();
    if (current?.id && current.id !== tabId) {
      await chrome.tabs.remove(current.id).catch(() => {});
    }
    return true;
  } catch (_) {
    return false;
  }
}

async function executeResult(res) {
  if (!res) return;
  if (typedQuery.trim() && res.url) {
    await recordLearnedShortcut(typedQuery, res.url, res.primary, res.kind);
  }
  if (res.kind === 'switch-tab' && res.tabId) {
    if (await switchToExistingTab(res.tabId, res.windowId)) return;
  }
  if (res.kind === 'parked') {
    openParkedTab(res.item, false);
  } else {
    window.location.href = res.url;
  }
}

function updateSearchLeadingIcon(primarySite) {
  const svg = $('searchIconSvg');
  const fav = $('searchIconFav');
  if (primarySite) {
    fav.src = getFavicon(primarySite.url);
    fav.classList.remove('hidden');
    svg.classList.add('hidden');
  } else {
    fav.classList.add('hidden');
    svg.classList.remove('hidden');
  }
}

function applyInlineAutocomplete(primarySite) {
  const input = $('searchInput');
  if (!primarySite || !typedQuery || /\s/.test(typedQuery)) return;
  const label = primarySite.label || '';
  if (
    label.length > typedQuery.length &&
    label.toLowerCase().startsWith(typedQuery.toLowerCase())
  ) {
    const completion = label.slice(typedQuery.length);
    input.value = typedQuery + completion;
    try {
      input.setSelectionRange(typedQuery.length, input.value.length);
    } catch (_) {}
  }
}

function renderSearchResults(allowAutocomplete = false) {
  const q = typedQuery.trim();
  const panel = $('resultsPanel');
  $('btnClearSearch').classList.toggle('hidden', $('searchInput').value.length === 0);

  if (!q) {
    updateSearchLeadingIcon(null);
    switchPillFocused = false;
    hideResultsPanel();
    flatResults = [];
    selectedIndex = 0;
    return;
  }

  const primarySite = resolvePrimarySite(q);
  updateSearchLeadingIcon(primarySite);
  if (allowAutocomplete) applyInlineAutocomplete(primarySite);

  const parkedMatches = findMatchingParked(q);
  const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  const qLower = q.toLowerCase();

  const seenUrls = new Set();
  const seenSearchTerms = new Set();
  const rows = [];

  // 1) Zeile 1 – Exakt wie Chrome (Website mit echtem Seitentitel ODER direkte Google-Suche)
  if (primarySite) {
    const existingOpen = findOpenTabForUrl(primarySite.url);
    seenUrls.add(normalizeUrlKey(primarySite.url));
    rows.push({
      kind: 'site',
      primary: primarySite.name || primarySite.label,
      inlineLink: primarySite.name !== primarySite.label ? primarySite.label : '',
      url: primarySite.url,
      iconImg: existingOpen?.favIconUrl || getFavicon(primarySite.url),
      switchTab: existingOpen ? { id: existingOpen.id, windowId: existingOpen.windowId } : null
    });
  } else {
    seenSearchTerms.add(qLower);
    rows.push({
      kind: 'google',
      primary: q,
      inlineMeta: 'Google-Suche',
      url: googleUrl,
      iconSvg: SEARCH_SVG
    });
  }

  // 2) Direkt unter Zeile 1: Passende Tabs aus dem Parkplatz (einziges Extra über Chrome hinaus!)
  for (const m of parkedMatches) {
    seenUrls.add(normalizeUrlKey(m.url));
    rows.push({
      kind: 'parked',
      item: m,
      primary: formatCleanLink(m.url, 56),
      inlineMeta: formatExpiryShort(m),
      url: m.url,
      iconImg: m.favIconUrl || getFavicon(m.url),
      isParked: true
    });
  }

  // 3) Einheitliche Chrome-Omnibox-Liste (Verlauf + Lesezeichen + frühere Suchen nach 1:1 Chrome-Score)
  const MAX_CHROME_ROWS = 8;
  let chromeRowsCount = 1; // Zeile 1 zählt bereits

  for (const item of unifiedChromeItems) {
    if (chromeRowsCount >= MAX_CHROME_ROWS) break;

    if (item.kind === 'history-search') {
      const sKey = item.term.toLowerCase();
      if (seenSearchTerms.has(sKey)) continue;
      seenSearchTerms.add(sKey);
      chromeRowsCount++;
      rows.push({
        kind: 'history-search',
        primary: item.term,
        inlineMeta: 'Google-Suche',
        url: item.url,
        iconSvg: CLOCK_SVG,
        switchTab: item.switchTab || null
      });
    } else {
      const uKey = normalizeUrlKey(item.url);
      if (seenUrls.has(uKey)) continue;
      seenUrls.add(uKey);
      const existingOpen = findOpenTabForUrl(item.url);
      chromeRowsCount++;
      rows.push({
        kind: 'history',
        primary: item.title || formatCleanLink(item.url, 50),
        inlineLink: formatCleanLink(item.url, 54),
        url: item.url,
        iconImg: existingOpen?.favIconUrl || getFavicon(item.url),
        switchTab: existingOpen ? { id: existingOpen.id, windowId: existingOpen.windowId } : null
      });
    }
  }

  // 4) Google-Suche & Live-Vorschläge füllen die restlichen Plätze bis exakt 8 Chrome-Zeilen auf (wie Chrome!)
  if (primarySite && chromeRowsCount < MAX_CHROME_ROWS && !seenSearchTerms.has(qLower)) {
    seenSearchTerms.add(qLower);
    chromeRowsCount++;
    rows.push({
      kind: 'google',
      primary: q,
      inlineMeta: 'Google-Suche',
      url: googleUrl,
      iconSvg: SEARCH_SVG
    });
  }

  for (const suggestion of googleSuggestions) {
    if (chromeRowsCount >= MAX_CHROME_ROWS) break;
    const sKey = suggestion.toLowerCase();
    if (seenSearchTerms.has(sKey)) continue;
    seenSearchTerms.add(sKey);
    chromeRowsCount++;
    rows.push({
      kind: 'google',
      primary: suggestion,
      inlineMeta: '',
      url: `https://www.google.com/search?q=${encodeURIComponent(suggestion)}`,
      iconSvg: SEARCH_SVG
    });
  }

  // DOM rendern – 1:1 flache, saubere Chrome-Zeilen ohne überflüssige Überschriften oder Extra-Buttons
  flatResults = rows;
  if (selectedIndex >= flatResults.length) selectedIndex = 0;

  panel.innerHTML = '';

  rows.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = `omni-row${item.isParked ? ' is-parked' : ''}${idx === selectedIndex ? ' selected' : ''}`;
    row.dataset.index = String(idx);
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(idx === selectedIndex));

    const iconWrap = document.createElement('div');
    iconWrap.className = 'omni-icon';
    if (item.iconImg) {
      const img = document.createElement('img');
      img.src = item.iconImg;
      img.alt = '';
      img.onerror = () => { img.src = 'icons/icon48.png'; };
      iconWrap.appendChild(img);
    } else {
      iconWrap.innerHTML = item.iconSvg;
    }

    const content = document.createElement('div');
    content.className = 'omni-content';

    const prim = document.createElement('span');
    prim.className = 'omni-primary';
    appendHighlighted(prim, item.primary, q);
    content.appendChild(prim);

    if (item.isParked) {
      const parkTag = document.createElement('span');
      parkTag.className = 'park-inline-tag';
      parkTag.innerHTML = `${PARK_SVG}<span>Parkplatz</span>`;
      content.appendChild(parkTag);

      if (item.inlineMeta) {
        const sep = document.createElement('span');
        sep.className = 'omni-sep';
        sep.textContent = '–';
        const metaEl = document.createElement('span');
        metaEl.className = 'omni-meta';
        metaEl.textContent = item.inlineMeta;
        content.appendChild(sep);
        content.appendChild(metaEl);
      }
    } else if (item.inlineLink) {
      const sep = document.createElement('span');
      sep.className = 'omni-sep';
      sep.textContent = '-';
      const linkEl = document.createElement('span');
      linkEl.className = 'omni-link';
      appendHighlighted(linkEl, item.inlineLink, q);
      content.appendChild(sep);
      content.appendChild(linkEl);
    } else if (item.inlineMeta) {
      const sep = document.createElement('span');
      sep.className = 'omni-sep';
      sep.textContent = '-';
      const metaEl = document.createElement('span');
      metaEl.className = 'omni-meta';
      metaEl.textContent = item.inlineMeta;
      content.appendChild(sep);
      content.appendChild(metaEl);
    }

    // Inline "Zu diesem Tab wechseln"-Pille direkt neben dem Text – 1:1 wie in Chrome!
    if (item.switchTab) {
      const swBtn = document.createElement('button');
      swBtn.type = 'button';
      swBtn.className = `switch-tab-pill${idx === selectedIndex && switchPillFocused ? ' focused' : ''}`;
      swBtn.dataset.switchFor = String(idx);
      swBtn.innerHTML = `${SWITCH_SVG}<span>Zu diesem Tab wechseln</span>`;
      swBtn.title = 'Tab drücken oder klicken, um zum offenen Tab zu wechseln';
      swBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        switchToExistingTab(item.switchTab.id, item.switchTab.windowId);
      });
      content.appendChild(swBtn);
    }

    row.appendChild(iconWrap);
    row.appendChild(content);

    row.addEventListener('pointerenter', () => {
      selectedIndex = idx;
      switchPillFocused = false;
      updateSelectedHighlight();
    });
    row.addEventListener('click', () => executeResult(item));

    panel.appendChild(row);
  });

  showResultsPanel();
}

function updateSelectedHighlight() {
  document.querySelectorAll('.omni-row').forEach((el) => {
    const isSel = Number(el.dataset.index) === selectedIndex;
    el.classList.toggle('selected', isSel);
    el.setAttribute('aria-selected', String(isSel));
  });
  document.querySelectorAll('.switch-tab-pill').forEach((btn) => {
    const isBtnFocused = switchPillFocused && Number(btn.dataset.switchFor) === selectedIndex;
    btn.classList.toggle('focused', isBtnFocused);
  });
}

// ---------- Schnellzugriffe & Parkplatz-Vorschau ----------

function renderShortcuts() {
  const grid = $('shortcutsGrid');
  grid.innerHTML = '';

  for (let i = 0; i < shortcuts.length; i++) {
    const sc = shortcuts[i];
    const tile = document.createElement('a');
    tile.className = 'sc-tile';
    tile.href = sc.url;

    const icon = document.createElement('div');
    icon.className = 'sc-icon';
    const img = document.createElement('img');
    img.src = getFavicon(sc.url);
    img.alt = '';
    img.onerror = () => { img.src = 'icons/icon48.png'; };
    icon.appendChild(img);

    const name = document.createElement('span');
    name.className = 'sc-name';
    name.textContent = sc.name;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'sc-del';
    del.textContent = '×';
    del.title = `${sc.name} entfernen`;
    del.setAttribute('aria-label', `Schnellzugriff „${sc.name}“ entfernen`);
    del.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const removed = shortcuts[i];
      const removedIdx = i;
      shortcuts.splice(i, 1);
      await saveShortcutsEverywhere(shortcuts);
      renderShortcuts();
      showUndoToast(`„${removed.name}“ entfernt`, async () => {
        shortcuts.splice(Math.min(removedIdx, shortcuts.length), 0, removed);
        await saveShortcutsEverywhere(shortcuts);
        renderShortcuts();
      });
    };

    tile.appendChild(icon);
    tile.appendChild(name);
    tile.appendChild(del);
    grid.appendChild(tile);
  }

  const addTile = document.createElement('button');
  addTile.className = 'sc-tile';
  addTile.type = 'button';
  addTile.innerHTML = '<div class="sc-icon add">+</div><span class="sc-name">Hinzufügen</span>';
  addTile.onclick = () => openShortcutModal();
  grid.appendChild(addTile);
}

function renderRecentParked() {
  const cnt = $('parkCount');
  if (cnt) cnt.textContent = parkedTabs.length;
  const sec = $('recentParkedSection');
  const list = $('recentParkedList');
  if (!sec || !list) return;

  if (parkedTabs.length === 0) {
    sec.classList.add('hidden');
    return;
  }

  sec.classList.remove('hidden');
  list.innerHTML = '';

  for (const item of parkedTabs.slice(0, 4)) {
    const row = document.createElement('div');
    row.className = 'recent-row';

    const fav = document.createElement('img');
    fav.src = item.favIconUrl || getFavicon(item.url);
    fav.alt = '';
    fav.onerror = () => { fav.src = 'icons/icon48.png'; };

    const meta = document.createElement('div');
    meta.className = 'recent-meta';

    const title = document.createElement('div');
    title.className = 'recent-title';
    title.textContent = formatCleanLink(item.url, 60);

    const sub = document.createElement('div');
    sub.className = 'recent-sub';
    sub.textContent = `${item.title || ''} · ${formatExpiryShort(item)}`;

    meta.appendChild(title);
    meta.appendChild(sub);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn tinted';
    btn.textContent = 'Holen';
    btn.onclick = () => openParkedTab(item, false);

    row.appendChild(fav);
    row.appendChild(meta);
    row.appendChild(btn);
    list.appendChild(row);
  }
}

// ---------- Events ----------

$('searchInput').addEventListener('input', (e) => {
  selectedIndex = 0;
  switchPillFocused = false;
  const input = $('searchInput');
  const isDelete = !!(e.inputType && e.inputType.startsWith('delete'));
  const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

  typedQuery = input.value;
  const q = typedQuery.trim();
  if (!q) {
    googleSuggestions = [];
    googleSuggestQuery = '';
    unifiedChromeItems = [];
    historyQuery = '';
  } else {
    queryLocalCacheInstant(q);
  }

  renderSearchResults(!isDelete && atEnd);

  if (q.length >= 1) {
    fetchChromeHistory(q);
  }
  clearTimeout(suggestTimer);
  if (q.length >= 1) {
    suggestTimer = setTimeout(() => fetchGoogleSuggestions(q), 65);
  }
});

$('searchInput').addEventListener('focus', () => {
  if (typedQuery.trim()) renderSearchResults(false);
});

document.addEventListener('click', (e) => {
  if (!e.target.closest?.('#spotlightWrap')) {
    hideResultsPanel();
  }
  const appsPop = $('appsPopover');
  if (appsPop && !appsPop.classList.contains('hidden') && !e.target.closest?.('.apps-wrap')) {
    appsPop.classList.add('hidden');
    $('btnApps')?.setAttribute('aria-expanded', 'false');
  }
  const czPanel = $('customizePanel');
  if (czPanel && !czPanel.classList.contains('hidden') && !e.target.closest?.('#customizePanel') && !e.target.closest?.('#btnCustomize')) {
    czPanel.classList.add('hidden');
    $('btnCustomize')?.setAttribute('aria-expanded', 'false');
  }
});

$('searchInput').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('searchInput').value = '';
    typedQuery = '';
    switchPillFocused = false;
    renderSearchResults(false);
    return;
  }
  if (flatResults.length === 0) return;

  // Tab: Fokus auf "Zu diesem Tab wechseln" falls vorhanden (Enter wechselt sofort & schließt neuen Tab),
  // sonst weiter zur nächsten Zeile – 1:1 wie in Chrome!
  if (e.key === 'Tab') {
    e.preventDefault();
    const curItem = flatResults[selectedIndex];
    if (!e.shiftKey) {
      if (curItem?.switchTab && !switchPillFocused) {
        switchPillFocused = true;
        updateSelectedHighlight();
        return;
      }
      switchPillFocused = false;
      selectedIndex = (selectedIndex + 1) % flatResults.length;
    } else {
      if (switchPillFocused) {
        switchPillFocused = false;
        updateSelectedHighlight();
        return;
      }
      selectedIndex = (selectedIndex - 1 + flatResults.length) % flatResults.length;
      if (flatResults[selectedIndex]?.switchTab) {
        switchPillFocused = true;
      }
    }
    updateSelectedHighlight();
    return;
  }

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    switchPillFocused = false;
    selectedIndex = (selectedIndex + 1) % flatResults.length;
    updateSelectedHighlight();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    switchPillFocused = false;
    selectedIndex = (selectedIndex - 1 + flatResults.length) % flatResults.length;
    updateSelectedHighlight();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const cur = flatResults[selectedIndex] || flatResults[0];
    if (switchPillFocused && cur?.switchTab) {
      switchToExistingTab(cur.switchTab.id, cur.switchTab.windowId);
      return;
    }
    executeResult(cur);
  }
});

$('btnClearSearch').addEventListener('click', () => {
  $('searchInput').value = '';
  typedQuery = '';
  switchPillFocused = false;
  renderSearchResults(false);
  $('searchInput').focus();
});

// ---------- Schnellzugriff-Modal ----------

function validateShortcutForm() {
  const raw = $('scUrl').value.trim();
  const hint = $('scValidation');
  const btn = $('btnSaveSc');
  if (!raw) {
    hint.textContent = '';
    hint.className = 'inline-hint';
    btn.disabled = true;
    return false;
  }
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(candidate);
    if (!u.hostname.includes('.')) throw new Error('Domain');
    hint.textContent = `Öffnet ${u.hostname.replace(/^www\./, '')}`;
    hint.className = 'inline-hint';
    btn.disabled = false;
    return true;
  } catch {
    hint.textContent = 'Bitte gültige Domain eingeben (z. B. youtube.com)';
    hint.className = 'inline-hint error';
    btn.disabled = true;
    return false;
  }
}

$('scUrl').addEventListener('input', validateShortcutForm);

function openShortcutModal() {
  const backdrop = $('shortcutModal');
  $('scName').value = '';
  $('scUrl').value = '';
  validateShortcutForm();
  backdrop.classList.remove('hidden');
  requestAnimationFrame(() => backdrop.classList.add('open'));
  $('scName').focus();
}

function closeShortcutModal() {
  const backdrop = $('shortcutModal');
  backdrop.classList.remove('open');
  backdrop.classList.add('hidden');
}

$('shortcutModal').addEventListener('click', (e) => {
  if (e.target === $('shortcutModal')) closeShortcutModal();
});

$('btnCancelSc').addEventListener('click', () => closeShortcutModal());

$('btnSaveSc').addEventListener('click', async () => {
  if (!validateShortcutForm()) return;
  const name = $('scName').value.trim();
  let url = $('scUrl').value.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  shortcuts.push({ name: name || formatCleanLink(url, 20), url });
  await saveShortcutsEverywhere(shortcuts);
  closeShortcutModal();
  renderShortcuts();
});

['scName', 'scUrl'].forEach((id) => {
  $(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!$('btnSaveSc').disabled) $('btnSaveSc').click();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeShortcutModal();
    }
  });
});

$('btnToggleLayout')?.addEventListener('click', async () => {
  const next = currentLayout === 'top-left' ? 'centered' : 'top-left';
  await updateNewTabSetting({ newTabLayout: next });
  $('searchInput').focus();
});

// Google-Apps-Popover (9 Punkte)
$('btnApps')?.addEventListener('click', (e) => {
  e.stopPropagation();
  renderGoogleAppsPopover();
  const pop = $('appsPopover');
  const open = pop.classList.toggle('hidden') === false;
  $('btnApps').setAttribute('aria-expanded', String(open));
});

// „Chrome anpassen“-Panel
$('btnCustomize')?.addEventListener('click', (e) => {
  e.stopPropagation();
  buildCustomizePalette();
  syncCustomizeUI(nativeChromeProfile?.themeSeed || '');
  const panel = $('customizePanel');
  const open = panel.classList.toggle('hidden') === false;
  $('btnCustomize').setAttribute('aria-expanded', String(open));
});

$('czTheme')?.addEventListener('click', (e) => {
  const btn = e.target.closest?.('button[data-value]');
  if (btn) updateNewTabSetting({ newTabTheme: btn.dataset.value });
});

$('czLayout')?.addEventListener('click', (e) => {
  const btn = e.target.closest?.('button[data-value]');
  if (btn) updateNewTabSetting({ newTabLayout: btn.dataset.value });
});

$('czMode')?.addEventListener('click', (e) => {
  const btn = e.target.closest?.('button[data-value]');
  if (btn) updateNewTabSetting({ chromeThemeMode: btn.dataset.value });
});

$('czUseDevice')?.addEventListener('change', (e) => {
  updateNewTabSetting({ chromeThemeUseDevice: e.target.checked });
});

if (window.matchMedia) {
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyFullTheme());
  } catch (_) {}
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === ',') {
    e.preventDefault();
    window.location.href = 'options.html';
    return;
  }
  if (!$('shortcutModal').classList.contains('hidden')) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeShortcutModal();
    }
    return;
  }
  if (document.activeElement === $('searchInput')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.length === 1) {
    $('searchInput').focus();
  }
});

$('btnDisableNewTab').addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  const settings = { ...(resp?.settings || {}), customNewTabEnabled: false };
  await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings });
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id) {
    chrome.tabs.update(tab.id, { url: 'chrome://new-tab-page' }).catch(() => {
      window.location.replace('https://www.google.com');
    });
  } else {
    window.location.replace('https://www.google.com');
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.parkedTabs) {
    parkedTabs = changes.parkedTabs.newValue || [];
    renderRecentParked();
    if ($('searchInput').value.trim()) renderSearchResults();
  }
  if (area === 'local' && changes.settings) {
    const s = changes.settings.newValue || {};
    currentSettings = { ...currentSettings, ...s };
    parkAutoDeleteHours = Number(s.parkAutoDeleteHours ?? 72);
    applyFullTheme();
    renderRecentParked();
    if ($('searchInput').value.trim()) renderSearchResults();
  }
});

(async () => {
  updateClock();
  setInterval(updateClock, 15000);

  const data = await chrome.storage.local.get(['parkedTabs', 'newTabShortcuts', 'settings', 'omniboxShortcuts', 'chromeProfileCache']);
  parkedTabs = data.parkedTabs || [];
  learnedShortcuts = data.omniboxShortcuts || {};
  currentSettings = { ...currentSettings, ...(data.settings || {}) };
  nativeChromeProfile = data.chromeProfileCache?.profile || null;
  parkAutoDeleteHours = Number(currentSettings.parkAutoDeleteHours ?? 72);

  applyFullTheme();
  if (nativeChromeProfile?.account) renderAccountAvatar(nativeChromeProfile.account);

  shortcuts = await loadInitialShortcuts(data.newTabShortcuts);
  // Falls der Nutzer noch keine eigenen RAM-Guard-Shortcuts editiert hat, übernimm Chrome custom_links!
  if (!hasCustomShortcutsSaved && nativeChromeProfile?.customLinks?.length > 0) {
    shortcuts = nativeChromeProfile.customLinks.slice(0, 10).map((l) => ({
      name: l.title || formatCleanLink(l.url, 22),
      url: l.url
    }));
  }

  renderShortcuts();
  renderRecentParked();
  preloadChromeData();
  await refreshOpenTabs();

  // Im Hintergrund frisches Chrome-Profil über Native Messaging abrufen (Farbe, Avatar, Chrome-Verknüpfungen)
  chrome.runtime.sendMessage({ type: 'GET_CHROME_PROFILE' }).then((resp) => {
    if (resp?.ok && resp.profile) {
      nativeChromeProfile = resp.profile;
      applyFullTheme();
      if (resp.profile.account) renderAccountAvatar(resp.profile.account);
      if (!hasCustomShortcutsSaved && Array.isArray(resp.profile.customLinks) && resp.profile.customLinks.length > 0) {
        shortcuts = resp.profile.customLinks.slice(0, 10).map((l) => ({
          name: l.title || formatCleanLink(l.url, 22),
          url: l.url
        }));
        renderShortcuts();
      }
    }
  }).catch(() => {});

  const input = $('searchInput');
  input.focus();
  requestAnimationFrame(() => input.focus());
  setTimeout(() => input.focus(), 60);
})();
