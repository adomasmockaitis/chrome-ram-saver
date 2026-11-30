// RAM Guard – Apple Liquid-Glass New Tab & Spotlight Search

const DEFAULT_SHORTCUTS = [
  { name: 'YouTube', url: 'https://www.youtube.com' },
  { name: 'GitHub', url: 'https://github.com' },
  { name: 'Gmail', url: 'https://mail.google.com' },
  { name: 'ChatGPT', url: 'https://chatgpt.com' }
];

// Bekannte Standard-Websites für sofortige #1-Erkennung beim Eintippen (z. B. "you" -> youtube.com)
const KNOWN_SITES = [
  { name: 'YouTube', host: 'youtube.com', url: 'https://www.youtube.com', searchUrl: 'https://www.youtube.com/results?search_query=', triggers: ['youtube', 'yt'] },
  { name: 'YouTube Studio', host: 'studio.youtube.com', url: 'https://studio.youtube.com' },
  { name: 'GitHub', host: 'github.com', url: 'https://github.com', searchUrl: 'https://github.com/search?q=', triggers: ['github', 'gh'] },
  { name: 'Gmail', host: 'mail.google.com', url: 'https://mail.google.com', searchUrl: 'https://mail.google.com/mail/u/0/#search/', triggers: ['gmail'] },
  { name: 'Google Drive', host: 'drive.google.com', url: 'https://drive.google.com', searchUrl: 'https://drive.google.com/drive/search?q=', triggers: ['drive'] },
  { name: 'WhatsApp Web', host: 'web.whatsapp.com', url: 'https://web.whatsapp.com' },
  { name: 'Spotify', host: 'open.spotify.com', url: 'https://open.spotify.com', searchUrl: 'https://open.spotify.com/search/', triggers: ['spotify'] },
  { name: 'ChatGPT', host: 'chatgpt.com', url: 'https://chatgpt.com' },
  { name: 'Reddit', host: 'reddit.com', url: 'https://www.reddit.com', searchUrl: 'https://www.reddit.com/search/?q=', triggers: ['reddit'] },
  { name: 'Discord', host: 'discord.com', url: 'https://discord.com/app' },
  { name: 'Twitch', host: 'twitch.tv', url: 'https://www.twitch.tv', searchUrl: 'https://www.twitch.tv/search?term=', triggers: ['twitch'] },
  { name: 'Netflix', host: 'netflix.com', url: 'https://www.netflix.com', searchUrl: 'https://www.netflix.com/search?q=', triggers: ['netflix'] },
  { name: 'Amazon', host: 'amazon.de', url: 'https://www.amazon.de', searchUrl: 'https://www.amazon.de/s?k=', triggers: ['amazon'] },
  { name: 'Wikipedia', host: 'de.wikipedia.org', url: 'https://de.wikipedia.org', searchUrl: 'https://de.wikipedia.org/w/index.php?search=', triggers: ['wikipedia', 'wiki'] },
  { name: 'Instagram', host: 'instagram.com', url: 'https://www.instagram.com' },
  { name: 'X / Twitter', host: 'x.com', url: 'https://x.com', searchUrl: 'https://x.com/search?q=', triggers: ['twitter', 'x.com'] }
];

let activeSiteSearch = null;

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
let preloadedHistory = []; // Sofort-Cache der letzten 600 Verlaufseinträge für 0ms-Ranking!
let preloadedBookmarks = [];
let learnedShortcuts = {}; // Eigenes Chrome-"Shortcuts"-Gedächtnis: merkt sich, was du bei "y", "yo", ... anklickst!
let historyPages = [];
let historySearches = [];
let bookmarkMatches = [];
let historyQuery = '';
let suggestTimer = null;
let suggestAbort = null;

const $ = (id) => document.getElementById(id);
const { AppleSpring, project, rubberband } = window.RAMGuardPhysics;

// Interruptible Springs für das Results-Overlay, sanfte Höhen-Animation, gleitenden Auswahl-Balken & Modal-Sheet
let panelOpen = false;
let resultsInnerEl = null;
let resultsItemsEl = null;
let selectionPillEl = null;

function ensureResultsStructure() {
  const panel = $('resultsPanel');
  if (!resultsInnerEl || !panel.contains(resultsInnerEl)) {
    panel.innerHTML = '';
    resultsInnerEl = document.createElement('div');
    resultsInnerEl.className = 'results-inner';
    selectionPillEl = document.createElement('div');
    selectionPillEl.className = 'selection-pill';
    resultsItemsEl = document.createElement('div');
    resultsItemsEl.className = 'results-items';
    resultsInnerEl.appendChild(selectionPillEl);
    resultsInnerEl.appendChild(resultsItemsEl);
    panel.appendChild(resultsInnerEl);
  }
}

const panelSpring = new AppleSpring({
  value: 0,
  dampingRatio: 1.0,
  response: 0.34,
  onUpdate: (p) => {
    const panel = $('resultsPanel');
    if (!panel) return;
    const clamped = Math.max(0, Math.min(1, p));
    const scale = 0.97 + 0.03 * clamped;
    const ty = -8 * (1 - clamped);
    panel.style.transform = `translate3d(0, ${ty}px, 0) scale(${scale})`;
    panel.style.opacity = String(clamped);
  }
});

// Dynamische, sanfte Höhen-Spring-Animation (wächst & schrumpft fließend statt zu blinken/springen!)
const panelHeightSpring = new AppleSpring({
  value: 0,
  dampingRatio: 1.0,
  response: 0.38,
  onUpdate: (h) => {
    const panel = $('resultsPanel');
    if (!panel || !panelOpen) return;
    panel.style.height = `${Math.max(44, Math.round(h))}px`;
  }
});

const selTopSpring = new AppleSpring({
  value: 0,
  dampingRatio: 1.0,
  response: 0.24,
  onUpdate: (y) => {
    if (selectionPillEl) selectionPillEl.style.transform = `translate3d(0, ${y}px, 0)`;
  }
});

const selHeightSpring = new AppleSpring({
  value: 38,
  dampingRatio: 1.0,
  response: 0.24,
  onUpdate: (h) => {
    if (selectionPillEl) selectionPillEl.style.height = `${Math.max(0, h)}px`;
  }
});

function animatePanelHeight(immediate = false) {
  const panel = $('resultsPanel');
  if (!panel || !resultsInnerEl) return;
  const maxH = Math.min(window.innerHeight * 0.68, 520);
  // 12px padding (6px oben + 6px unten) + 2px border
  const targetH = Math.min(resultsInnerEl.scrollHeight + 14, maxH);
  if (immediate || panelHeightSpring.value <= 1) {
    panelHeightSpring.set(targetH);
  } else {
    panelHeightSpring.to(targetH, { dampingRatio: 1.0, response: 0.38 });
  }
}

function showResultsPanel() {
  const panel = $('resultsPanel');
  const wasClosed = !panelOpen;
  if (wasClosed) {
    panelOpen = true;
    panel.classList.remove('hidden');
  }
  animatePanelHeight(wasClosed);
  if (wasClosed) {
    panelSpring.to(1, { dampingRatio: 1.0, response: 0.34, onRest: null });
  }
}

function hideResultsPanel() {
  if (!panelOpen) return;
  panelOpen = false;
  panelSpring.to(0, {
    dampingRatio: 1.0,
    response: 0.26,
    onRest: () => {
      if (!panelOpen) {
        $('resultsPanel').classList.add('hidden');
        $('resultsPanel').style.height = '';
        panelHeightSpring.set(0);
      }
    }
  });
}

// Undo Toast (Agency & Forgiveness)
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
  $('clock').textContent = timeStr;
  const mini = $('miniClock');
  if (mini) mini.textContent = timeStr;
  $('date').textContent = now.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
}

let currentLayout = 'top-left';

function applyLayout(layout) {
  currentLayout = layout === 'centered' ? 'centered' : 'top-left';
  document.body.classList.toggle('layout-top-left', currentLayout === 'top-left');
  document.body.classList.toggle('layout-centered', currentLayout === 'centered');
  const lbl = $('layoutLabel');
  if (lbl) lbl.textContent = currentLayout === 'top-left' ? 'Oben links' : 'Zentriert';
}

function formatCleanLink(url, maxLen = 58) {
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
    // Nur anwenden, wenn der Nutzer noch denselben Text getippt hat
    if (typedQuery.trim() !== q) return;
    const qLower = q.toLowerCase();
    googleSuggestions = list
      .filter((s) => typeof s === 'string' && s.trim().toLowerCase() !== qLower)
      .slice(0, 6);
    googleSuggestQuery = q;
    renderSearchResults(false);
  } catch (_) {}
}

// Lokalen Chrome-Verlauf abfragen (1:1 wie Chromes Adressleiste: frühere Suchen mit Uhr-Symbol + besuchte URLs)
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

// Eigenes Chrome-"Shortcuts"-Gedächtnis: lernt aus jedem Klick ("y" -> BastiGHG / yt to mp3 player)
async function recordLearnedShortcut(query, url, title, kind) {
  const q = (query || '').trim().toLowerCase();
  if (!q || !url) return;
  // Für den Prefix (z. B. "y", "yo", "you") Klick-Score erhöhen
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
  return Math.min(entry.clicks, 20) * 60;
}

// Universelle Chrome-Matching-Klassifizierung (Stufe 0 = kein Treffer, 1 = Domain-Start, 2 = Pfad/Titel-Start, 3 = Volltext bei >=3 Zeichen)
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
      // UUIDs und lange Hex-IDs herausfiltern (verhindert z. B. ChatGPT /c/f0f2...-a117 bei "a")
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

  // Bei kurzen Eingaben (1-2 Zeichen, 1 Wort): streng wie Chrome für ALLE Buchstaben A-Z!
  if (tokens.length === 1 && tokens[0].length <= 2) {
    const tok = tokens[0];

    // Stufe 1 (stärkster Treffer): Domain oder Subdomain-Segment startet mit Eingabe
    // z. B. "a" -> amazon.de, adomas.com, aistudio.google.com | "y" -> youtube.com, studio.youtube.com
    if (host && (host.startsWith(tok) || hostParts.some((p) => p.length > 2 && p.startsWith(tok)))) {
      return 1;
    }

    // Bei file:// nur den Dateinamen (nie C:/Users/adoma/Downloads!)
    if (isFile) {
      if (cleanPathSegs.length > 0 && cleanPathSegs[0].startsWith(tok)) return 2;
      if (titleLower.startsWith(tok)) return 2;
      return 0;
    }

    // Stufe 2: Sauberes Pfad-Segment startet mit Eingabe (z. B. gemini.google.com/u/1/app -> "app", youtube.com/@awesomeworld12 -> "awesomeworld12")
    if (cleanPathSegs.some((seg) => seg.length >= 2 && seg.startsWith(tok))) {
      return 2;
    }

    // Stufe 2b: Allererstes Wort des Seitentitels startet mit Eingabe (z. B. "Awesome World", "BastiGHG", "Amazon.de" – NIE "auf" mitten im Satz oder E-Mail nach "Inbox (29) -")
    const firstWordMatch = titleLower.match(/^(?:\(\d+\)\s*)?([a-z0-9äöüß]+)/i);
    if (firstWordMatch && firstWordMatch[1].length >= 2 && firstWordMatch[1].startsWith(tok)) {
      return 2;
    }

    return 0;
  }

  // Bei längeren Suchbegriffen (3+ Zeichen oder mehrere Wörter): saubere Volltext-Suche über Host, Pfad, Query & Titel (ohne UUIDs / Windows-Ordner)
  const hay = `${host} ${cleanPathSegs.join(' ')} ${queryValues.join(' ')} ${titleLower}`;
  if (!tokens.every((t) => hay.includes(t))) return 0;
  if (host && host.startsWith(tokens[0])) return 1;
  return 2;
}

function matchesChromeQuery(url, title, queryLower) {
  return getChromeMatchTier(url, title, queryLower) > 0;
}

// Universelle Chrome-Scoring-Funktion für ALLE Buchstaben A-Z
function scoreHistoryItem(item, queryLower) {
  const tier = getChromeMatchTier(item.url, item.title, queryLower);
  const now = Date.now();
  const ageHours = Math.max(0.1, (now - (item.lastVisitTime || 0)) / 3600000);
  const recencyBonus = ageHours < 24 ? 45 : ageHours < 168 ? 25 : ageHours < 720 ? 10 : 0;

  // Domain-Start (Tier 1) schlägt IMMER bloße Pfad-/Titel-Treffer auf fremden Domains!
  let score =
    (tier === 1 ? 1000 : tier === 2 ? 320 : 0) +
    getLearnedBoost(queryLower, item.url) +
    (item.typedCount || 0) * 55 +
    Math.min(item.visitCount || 1, 60) * 3.5 +
    recencyBonus;

  try {
    const u = new URL(item.url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    // Exakter Domain-Anfang (amazon.de, adomas.com, aistudio.google.com) noch stärker als Subdomain-Teil
    if (host.startsWith(queryLower)) score += 260;
    // Startseite (/) gegenüber tiefen Unterseiten bevorzugen
    if (u.pathname === '/' && !u.search) score += 80;
    if (u.pathname.startsWith('/@')) score += 50;
    // Kurze, saubere Pfade bevorzugen gegenüber langen Parameter-URLs
    if (u.search.length > 40) score -= 35;
  } catch (_) {}

  return score;
}

function rankHistorySnapshot(items, query) {
  const qLower = query.trim().toLowerCase();
  if (!qLower) return { searches: [], pages: [] };
  const tokens = qLower.split(/\s+/).filter(Boolean);
  const seenSearches = new Set();
  const seenUrls = new Set();
  const searches = [];
  const scoredPages = [];

  for (const item of items) {
    if (!item.url || item.url.startsWith('chrome://') || item.url.startsWith('chrome-extension://')) continue;

    const pastSearch = extractSearchQueryFromUrl(item.url);
    if (pastSearch) {
      const key = pastSearch.toLowerCase();
      // Frühere Suche wie Chrome: bei kurzen Eingaben MUSS sie damit anfangen
      const searchMatches =
        qLower.length <= 2
          ? key.startsWith(qLower)
          : tokens.every((t) => key.startsWith(t) || key.includes(' ' + t));
      if (searchMatches && !seenSearches.has(key)) {
        seenSearches.add(key);
        searches.push({
          term: pastSearch,
          score: getLearnedBoost(qLower, item.url) + (item.visitCount || 1) * 8 + (item.lastVisitTime || 0) / 1e11
        });
      }
      continue;
    }

    const tier = getChromeMatchTier(item.url, item.title, qLower);
    if (tier === 0) continue;

    const norm = item.url.split('#')[0];
    if (seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    scoredPages.push({ item, tier, score: scoreHistoryItem(item, qLower) });
  }

  searches.sort((a, b) => b.score - a.score);
  scoredPages.sort((a, b) => b.score - a.score);

  // Universelle Diversitäts-Bremse (gilt für JEDE Domain: max. 2 Einträge pro Host & max. 1 pro Subpfad!)
  const diversePages = [];
  const hostCounts = new Map();
  const segCounts = new Map();
  for (const entry of scoredPages) {
    let hostKey = entry.item.url;
    let segKey = entry.item.url;
    let isChannel = false;
    try {
      const u = new URL(entry.item.url);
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
    diversePages.push(entry.item);
    if (diversePages.length >= 10) break;
  }

  return {
    searches: searches.slice(0, 2).map((s) => s.term),
    pages: diversePages
  };
}

function queryLocalCacheInstant(query) {
  const q = query.trim();
  if (!q) {
    historyPages = [];
    historySearches = [];
    bookmarkMatches = [];
    return;
  }
  const ranked = rankHistorySnapshot(preloadedHistory, q);
  historySearches = ranked.searches;
  historyPages = ranked.pages;
  historyQuery = q;

  const qLower = q.toLowerCase();
  // Lesezeichen mit exakt derselben universellen Chrome-Regel + Tier-1 zuerst
  bookmarkMatches = preloadedBookmarks
    .map((b) => ({ b, tier: getChromeMatchTier(b.url, b.title, qLower) }))
    .filter((x) => x.tier > 0)
    .sort((a, b) => a.tier - b.tier)
    .slice(0, 3)
    .map((x) => x.b);
}

async function preloadChromeData() {
  if (chrome.history) {
    try {
      preloadedHistory = await chrome.history.search({
        text: '',
        maxResults: 2500,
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
      maxResults: 1000,
      startTime: 0
    });
    if (typedQuery.trim() !== q) return;

    // Mit Preload-Cache zusammenführen für maximale Abdeckung & Chrome-gleiche Sortierung
    const combinedMap = new Map();
    for (const it of [...preloadedHistory, ...items]) {
      if (it.url && !combinedMap.has(it.url)) combinedMap.set(it.url, it);
    }
    const ranked = rankHistorySnapshot([...combinedMap.values()], q);
    historySearches = ranked.searches;
    historyPages = ranked.pages;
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

function findOpenTabForUrl(url) {
  if (!url || openTabs.length === 0) return null;
  const cleanTarget = url.split('#')[0].replace(/\/$/, '').toLowerCase();
  const exact = openTabs.find((t) => t.url.split('#')[0].replace(/\/$/, '').toLowerCase() === cleanTarget);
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

function getFavicon(url) {
  try {
    let host = new URL(url).hostname.toLowerCase();
    // studio.youtube.com liefert bei Google's Favicon-Dienst oft das "G"-Icon -> youtube.com nutzen!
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

function resolvePrimarySite(query) {
  const q = query.trim().toLowerCase();
  if (!q || looksLikeMathOrQuestion(q)) return null;

  // 1) Direkte Domain-Eingabe (z. B. "tu-darmstadt.de" oder "https://...")
  if (/^https?:\/\//i.test(q)) {
    return { label: formatCleanLink(q), name: formatCleanLink(q), url: q };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q)) {
    return { label: q, name: q, url: `https://${q}` };
  }

  // 2) Meistbesuchte Domain aus dem eigenen Chrome-Verlauf gewinnt #1 (exakt wie Chrome!)
  const domainScores = new Map();
  for (const h of historyPages) {
    try {
      const u = new URL(h.url);
      const host = u.hostname.replace(/^www\./, '').toLowerCase();
      if (!host.startsWith(q)) continue;
      const prev = domainScores.get(host) || { host, origin: `${u.protocol}//${u.hostname}`, score: 0, title: '' };
      prev.score += (h.typedCount || 0) * 40 + (h.visitCount || 1) * 3;
      if (u.pathname === '/' && h.title) prev.title = h.title;
      domainScores.set(host, prev);
    } catch (_) {}
  }
  if (domainScores.size > 0) {
    const best = [...domainScores.values()].sort((a, b) => b.score - a.score)[0];
    const knownMeta = KNOWN_SITES.find((s) => s.host === best.host);
    return {
      label: best.host,
      name: knownMeta?.name || best.title || best.host,
      url: knownMeta?.url || best.origin
    };
  }

  // 3) Passender Shortcut des Nutzers
  const scMatch = shortcuts.find(
    (s) => s.name.toLowerCase().startsWith(q) || formatCleanLink(s.url).toLowerCase().startsWith(q)
  );
  if (scMatch) {
    return { label: formatCleanLink(scMatch.url), name: scMatch.name, url: scMatch.url };
  }

  // 4) Bekannte Standard-Website (z. B. "y" / "you" -> youtube.com, "git" -> github.com)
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

// Sicheres Fett-Markieren der getippten Buchstaben (exakt wie Chrome: "YouTube - youtube.com")
function appendHighlighted(container, text, query) {
  const raw = String(text || '');
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!raw || tokens.length === 0) {
    container.textContent = raw;
    return;
  }
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = raw.split(re);
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    if (i % 2 === 1) {
      const b = document.createElement('b');
      b.textContent = parts[i];
      container.appendChild(b);
    } else {
      container.appendChild(document.createTextNode(parts[i]));
    }
  }
}

// Bereinigte Such-URL ohne zufällige Tracking-Parameter (z. B. sca_esv, ved, ei)
function getSearchableUrlText(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    let path = u.pathname === '/' ? '' : u.pathname;
    try { path = decodeURIComponent(path); } catch (_) {}
    const keepParams = ['q', 'search_query', 'k', 'term', 'v', 'tab', 'id'];
    const meaningful = [];
    for (const [k, v] of u.searchParams.entries()) {
      if (keepParams.includes(k.toLowerCase())) meaningful.push(v);
    }
    return `${host}${path} ${meaningful.join(' ')}`.toLowerCase();
  } catch {
    return String(url || '').toLowerCase();
  }
}

function findMatchingParked(query) {
  const qLower = query.trim().toLowerCase();
  if (!qLower) return [];

  // Dynamisches Limit: 1–2 Zeichen -> max. 3; 3–4 Zeichen -> max. 5; 5+ Zeichen -> bis zu 8
  const limit = qLower.length <= 2 ? 3 : qLower.length <= 4 ? 5 : 8;

  // Exakt dieselbe universelle Chrome-Matching-Regel (ignoriert Windows-Ordner C:/Users/adoma/, UUIDs & Tracking-Hashes!)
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
  if (primarySite && !activeSiteSearch) {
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
  if (!primarySite || activeSiteSearch || !typedQuery || /\s/.test(typedQuery)) return;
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

function setSiteSearch(site) {
  activeSiteSearch = site;
  const chip = $('siteSearchChip');
  const input = $('searchInput');
  if (site) {
    $('siteChipIcon').src = getFavicon(site.url);
    $('siteChipLabel').textContent = `In ${site.name} suchen`;
    chip.classList.remove('hidden');
    input.placeholder = `Auf ${site.name} suchen…`;
  } else {
    chip.classList.add('hidden');
    input.placeholder = 'Website, Tab-Parkplatz oder Google durchsuchen…';
  }
}

$('btnClearSiteChip').addEventListener('click', () => {
  setSiteSearch(null);
  renderSearchResults();
  $('searchInput').focus();
});

function renderSearchResults(allowAutocomplete = false) {
  const raw = activeSiteSearch ? $('searchInput').value : typedQuery;
  const q = raw.trim();
  const panel = $('resultsPanel');
  $('btnClearSearch').classList.toggle('hidden', $('searchInput').value.length === 0 && !activeSiteSearch);

  if (!q && !activeSiteSearch) {
    updateSearchLeadingIcon(null);
    switchPillFocused = false;
    hideResultsPanel();
    flatResults = [];
    selectedIndex = 0;
    return;
  }

  // Sonderfall: Aktive Seiten-Suche (z. B. "youtube" + Leertaste -> "In YouTube suchen")
  if (activeSiteSearch) {
    const targetUrl = q
      ? `${activeSiteSearch.searchUrl}${encodeURIComponent(q)}`
      : activeSiteSearch.url;
    const parkedOnSite = parkedTabs
      .filter((item) => {
        const clean = formatCleanLink(item.url, 220).toLowerCase();
        if (!clean.includes(activeSiteSearch.host)) return false;
        if (!q) return true;
        return clean.includes(q.toLowerCase()) || (item.title || '').toLowerCase().includes(q.toLowerCase());
      })
      .slice(0, 4);

    flatResults = [];
    ensureResultsStructure();
    resultsItemsEl.innerHTML = '';

    const addSiteGroup = (label, isPark, items) => {
      const group = document.createElement('div');
      group.className = 'res-group';
      const head = document.createElement('div');
      head.className = `res-group-label${isPark ? ' park-label' : ''}`;
      head.textContent = label;
      group.appendChild(head);
      for (const item of items) {
        const idx = flatResults.length;
        flatResults.push(item);
        const row = document.createElement('div');
        row.className = `res-item${idx === selectedIndex ? ' selected' : ''}`;
        row.dataset.index = String(idx);
        const iconBox = document.createElement('div');
        iconBox.className = `res-icon ${item.kind}`;
        const img = document.createElement('img');
        img.src = item.iconImg;
        img.onerror = () => { img.src = 'icons/icon48.png'; };
        iconBox.appendChild(img);
        const textWrap = document.createElement('div');
        textWrap.className = 'res-text';
        const prim = document.createElement('div');
        prim.className = 'res-primary';
        prim.textContent = item.primary;
        textWrap.appendChild(prim);
        if (item.secondary) {
          const sec = document.createElement('div');
          sec.className = 'res-secondary';
          sec.textContent = item.secondary;
          textWrap.appendChild(sec);
        }
        const badge = document.createElement('span');
        badge.className = `res-badge${isPark ? ' park' : ''}`;
        badge.textContent = item.badge;
        row.appendChild(iconBox);
        row.appendChild(textWrap);
        row.appendChild(badge);
        row.addEventListener('pointerenter', () => {
          selectedIndex = idx;
          updateSelectedHighlight(true);
        });
        row.addEventListener('click', () => executeResult(item));
        group.appendChild(row);
      }
      resultsItemsEl.appendChild(group);
    };

    addSiteGroup(`Suche auf ${activeSiteSearch.name}`, false, [
      {
        kind: 'site',
        primary: q ? `${q}` : `${activeSiteSearch.name} öffnen`,
        secondary: q ? `Direkt auf ${activeSiteSearch.host} suchen` : activeSiteSearch.host,
        url: targetUrl,
        iconImg: getFavicon(activeSiteSearch.url),
        badge: activeSiteSearch.name
      }
    ]);

    if (parkedOnSite.length > 0) {
      addSiteGroup(
        `Geparkt auf ${activeSiteSearch.name} (${parkedOnSite.length})`,
        true,
        parkedOnSite.map((m) => ({
          kind: 'parked',
          item: m,
          primary: formatCleanLink(m.url, 62),
          secondary: `${m.title || ''} · ${formatRelativeTime(m.parkedAt)}`,
          url: m.url,
          iconImg: m.favIconUrl || getFavicon(m.url),
          badge: 'Holen'
        }))
      );
    }

    if (selectedIndex >= flatResults.length) selectedIndex = 0;
    const wasAlreadyOpen = panelOpen;
    showResultsPanel();
    updateSelectedHighlight(wasAlreadyOpen);
    return;
  }

  const primarySite = resolvePrimarySite(q);
  updateSearchLeadingIcon(primarySite);
  if (allowAutocomplete) applyInlineAutocomplete(primarySite);

  const parkedMatches = findMatchingParked(q);
  const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;

  flatResults = [];
  ensureResultsStructure();
  resultsItemsEl.innerHTML = '';

  const buildGroup = (label, isPark, items) => {
    const group = document.createElement('div');
    group.className = 'res-group';

    const head = document.createElement('div');
    head.className = `res-group-label${isPark ? ' park-label' : ''}`;
    head.textContent = label;
    group.appendChild(head);

    for (const item of items) {
      const idx = flatResults.length;
      flatResults.push(item);

      const row = document.createElement('div');
      row.className = `res-item${item.compact ? ' compact' : ''}${idx === selectedIndex ? ' selected' : ''}`;
      row.dataset.index = String(idx);

      const iconBox = document.createElement('div');
      iconBox.className = `res-icon ${item.kind}`;
      if (item.iconImg) {
        const img = document.createElement('img');
        img.src = item.iconImg;
        img.onerror = () => { img.src = 'icons/icon48.png'; };
        iconBox.appendChild(img);
      } else {
        iconBox.innerHTML = item.iconSvg;
      }

      const textWrap = document.createElement('div');
      textWrap.className = 'res-text';

      const prim = document.createElement('span');
      prim.className = 'res-primary';
      appendHighlighted(prim, item.primary, q);
      textWrap.appendChild(prim);

      if (item.inlineLink) {
        const sep = document.createElement('span');
        sep.className = 'res-sep';
        sep.textContent = '–';
        const linkEl = document.createElement('span');
        linkEl.className = 'res-link';
        appendHighlighted(linkEl, item.inlineLink, q);
        textWrap.appendChild(sep);
        textWrap.appendChild(linkEl);
      } else if (item.inlineMeta) {
        const sep = document.createElement('span');
        sep.className = 'res-sep';
        sep.textContent = '–';
        const metaEl = document.createElement('span');
        metaEl.className = 'res-meta-dim';
        metaEl.textContent = item.inlineMeta;
        textWrap.appendChild(sep);
        textWrap.appendChild(metaEl);
      }

      row.appendChild(iconBox);
      row.appendChild(textWrap);

      // Falls Zeile 1 bereits in einem anderen Tab offen ist: eigener "Zu diesem Tab wechseln"-Button (Tab-Taste!)
      if (item.switchTab) {
        const swBtn = document.createElement('button');
        swBtn.type = 'button';
        swBtn.className = `switch-tab-pill${idx === selectedIndex && switchPillFocused ? ' focused' : ''}`;
        swBtn.dataset.switchFor = String(idx);
        swBtn.innerHTML =
          '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 12h6"/><path d="m13 9 3 3-3 3"/></svg><span>Zu diesem Tab wechseln</span>';
        swBtn.title = 'Tab drücken oder klicken, um zum offenen Tab zu wechseln';
        swBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          switchToExistingTab(item.switchTab.id, item.switchTab.windowId);
        });
        row.appendChild(swBtn);
      } else if (item.badge) {
        const badge = document.createElement('span');
        badge.className = `res-badge${isPark ? ' park' : ''}`;
        badge.textContent = item.badge;
        row.appendChild(badge);
      }

      row.addEventListener('pointerenter', () => {
        selectedIndex = idx;
        switchPillFocused = false;
        updateSelectedHighlight(true);
      });
      row.addEventListener('click', () => executeResult(item));

      group.appendChild(row);
    }

    resultsItemsEl.appendChild(group);
  };

  // 1) Standard-Website (einzeilig wie Chrome: "YouTube – youtube.com [Zu diesem Tab wechseln]")
  if (primarySite) {
    const existingOpen = findOpenTabForUrl(primarySite.url);
    buildGroup('Website', false, [
      {
        kind: 'site',
        compact: true,
        primary: primarySite.name || primarySite.label,
        inlineLink: primarySite.name !== primarySite.label ? primarySite.label : '',
        url: primarySite.url,
        iconImg: existingOpen?.favIconUrl || getFavicon(primarySite.url),
        badge: existingOpen ? '' : 'Öffnen',
        switchTab: existingOpen ? { id: existingOpen.id, windowId: existingOpen.windowId } : null
      }
    ]);
  }

  // 2) Aus deinem Tab-Parkplatz (immer direkt oben unter Website, einzeilig + Ablauf-Countdown!)
  if (parkedMatches.length > 0) {
    buildGroup(
      `Aus deinem Tab-Parkplatz (${parkedMatches.length})`,
      true,
      parkedMatches.map((m) => ({
        kind: 'parked',
        compact: true,
        item: m,
        primary: formatCleanLink(m.url, 48),
        inlineMeta: formatExpiryShort(m),
        url: m.url,
        iconImg: m.favIconUrl || getFavicon(m.url),
        badge: 'Holen'
      }))
    );
  }

  // 3) 1:1 wie Chromes Adressleiste: frühere Suchen (🕒), besuchte Top-Seiten (z. B. YouTube Studio, BastiGHG), offene Tabs, Lesezeichen & Google (🔍)
  const searchSvg = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>';
  const clockHistorySvg = '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';

  const seenUrls = new Set(parkedMatches.map((p) => p.url.split('#')[0].replace(/\/$/, '').toLowerCase()));
  if (primarySite) seenUrls.add(primarySite.url.split('#')[0].replace(/\/$/, '').toLowerCase());

  const chromeUnifiedItems = [];

  // a) Frühere eigene Suchen mit Uhr-Symbol (🕒) – z. B. "yt to mp3 player – Google-Suche"
  const pastSearchList = historySearches.filter((s) => s.toLowerCase() !== q.toLowerCase()).slice(0, 2);
  const pastLowerSet = new Set([q.toLowerCase(), ...pastSearchList.map((s) => s.toLowerCase())]);
  for (const term of pastSearchList) {
    chromeUnifiedItems.push({
      kind: 'history-search',
      compact: true,
      primary: term,
      inlineMeta: 'Google-Suche',
      url: `https://www.google.com/search?q=${encodeURIComponent(term)}`,
      iconSvg: clockHistorySvg,
      badge: ''
    });
  }

  // b) Passende offene Tabs (mit strengem Chrome-Matching!) & Verlauf (kompakt, max. 4-5 Treffer wie in Chrome)
  const qLower = q.toLowerCase();
  const matchingOpenTabs = openTabs
    .filter((t) => {
      const key = t.url.split('#')[0].replace(/\/$/, '').toLowerCase();
      if (seenUrls.has(key)) return false;
      return matchesChromeQuery(t.url, t.title, qLower);
    })
    .slice(0, 1);

  for (const t of matchingOpenTabs) {
    seenUrls.add(t.url.split('#')[0].replace(/\/$/, '').toLowerCase());
    chromeUnifiedItems.push({
      kind: 'switch-tab',
      compact: true,
      tabId: t.id,
      windowId: t.windowId,
      primary: t.title || formatCleanLink(t.url, 40),
      inlineLink: formatCleanLink(t.url, 42),
      url: t.url,
      iconImg: t.favIconUrl || getFavicon(t.url),
      badge: 'Zu Tab wechseln'
    });
  }

  // Verlauf-Treffer vor offenen/Lesezeichen-Lärm, max. 5 relevante Chrome-Zeilen (exakt wie Chromes Adressleiste!)
  let histCount = 0;
  for (const h of historyPages) {
    if (histCount >= 5) break;
    const key = h.url.split('#')[0].replace(/\/$/, '').toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    histCount++;
    chromeUnifiedItems.push({
      kind: 'history',
      compact: true,
      primary: h.title || formatCleanLink(h.url, 44),
      inlineLink: formatCleanLink(h.url, 44),
      url: h.url,
      iconImg: getFavicon(h.url),
      badge: ''
    });
  }

  let bmCount = 0;
  for (const bm of bookmarkMatches) {
    if (bmCount >= 2 || chromeUnifiedItems.length >= 8) break;
    const key = bm.url.split('#')[0].replace(/\/$/, '').toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    bmCount++;
    chromeUnifiedItems.push({
      kind: 'history',
      compact: true,
      primary: bm.title || formatCleanLink(bm.url, 44),
      inlineLink: formatCleanLink(bm.url, 44),
      url: bm.url,
      iconImg: getFavicon(bm.url),
      badge: '★'
    });
  }

  // c) Google-Suche & Live-Google-Vorschläge (kompakt begrenzt, damit die ganze Liste wie bei Chrome auf 1 Blick passt)
  chromeUnifiedItems.push({
    kind: 'google',
    compact: true,
    primary: q,
    inlineMeta: 'Google-Suche',
    url: googleUrl,
    iconSvg: searchSvg,
    badge: ''
  });

  const liveLimit = Math.max(1, 8 - chromeUnifiedItems.length);
  const liveList = googleSuggestions.filter((s) => !pastLowerSet.has(s.toLowerCase())).slice(0, liveLimit);
  for (const suggestion of liveList) {
    chromeUnifiedItems.push({
      kind: 'google',
      compact: true,
      primary: suggestion,
      inlineMeta: '',
      url: `https://www.google.com/search?q=${encodeURIComponent(suggestion)}`,
      iconSvg: searchSvg,
      badge: ''
    });
  }

  buildGroup('Verlauf & Google', false, chromeUnifiedItems);

  if (selectedIndex >= flatResults.length) selectedIndex = 0;
  const wasAlreadyOpen = panelOpen;
  showResultsPanel();
  updateSelectedHighlight(wasAlreadyOpen);
}

function updateSelectedHighlight(animate = true) {
  let activeRow = null;
  document.querySelectorAll('.res-item').forEach((el) => {
    const isSel = Number(el.dataset.index) === selectedIndex;
    el.classList.toggle('selected', isSel);
    if (isSel) activeRow = el;
  });
  document.querySelectorAll('.switch-tab-pill').forEach((btn) => {
    const isBtnFocused = switchPillFocused && Number(btn.dataset.switchFor) === selectedIndex;
    btn.classList.toggle('focused', isBtnFocused);
  });

  if (activeRow && selectionPillEl) {
    const inner = selectionPillEl.parentElement;
    const top = activeRow.getBoundingClientRect().top - inner.getBoundingClientRect().top;
    const height = activeRow.offsetHeight;
    selectionPillEl.classList.add('active');
    if (animate) {
      selTopSpring.to(top, { dampingRatio: 1.0, response: 0.2 });
      selHeightSpring.to(height, { dampingRatio: 1.0, response: 0.2 });
    } else {
      selTopSpring.set(top);
      selHeightSpring.set(height);
    }
  }
}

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
      await chrome.storage.local.set({ newTabShortcuts: shortcuts });
      renderShortcuts();
      showUndoToast(`„${removed.name}“ entfernt`, async () => {
        shortcuts.splice(Math.min(removedIdx, shortcuts.length), 0, removed);
        await chrome.storage.local.set({ newTabShortcuts: shortcuts });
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
  addTile.onclick = (e) => openShortcutModal(e.currentTarget);
  grid.appendChild(addTile);
}

function renderRecentParked() {
  $('parkCount').textContent = parkedTabs.length;
  const sec = $('recentParkedSection');
  const list = $('recentParkedList');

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
    historyPages = [];
    historySearches = [];
    bookmarkMatches = [];
    historyQuery = '';
  } else {
    // 0ms Sofort-Abfrage aus vorgeladenem Chrome-Verlauf & Lesezeichen!
    queryLocalCacheInstant(q);
  }

  // Inline-Autocomplete nur beim Vorwärtstippen am Ende des Feldes (nie gegen Backspace kämpfen!)
  renderSearchResults(!isDelete && atEnd);

  if (q.length >= 1) {
    fetchChromeHistory(q);
  }
  clearTimeout(suggestTimer);
  if (q.length >= 1) {
    suggestTimer = setTimeout(() => fetchGoogleSuggestions(q), 60);
  }
});

$('searchInput').addEventListener('focus', () => {
  if (typedQuery.trim()) renderSearchResults(false);
});

document.addEventListener('click', (e) => {
  if (!e.target.closest?.('#spotlightWrap')) {
    hideResultsPanel();
  }
});

$('searchInput').addEventListener('keydown', (e) => {
  // "youtube" + Leertaste -> Site-Search-Chip aktivieren ("In YouTube suchen")
  if (e.key === ' ' && !activeSiteSearch) {
    const word = typedQuery.trim().toLowerCase();
    const matchedSite = KNOWN_SITES.find(
      (s) => s.searchUrl && (s.triggers?.includes(word) || s.host === word)
    );
    if (matchedSite) {
      e.preventDefault();
      $('searchInput').value = '';
      typedQuery = '';
      selectedIndex = 0;
      switchPillFocused = false;
      setSiteSearch(matchedSite);
      renderSearchResults(false);
      return;
    }
  }

  // Backspace bei leerem Feld entfernt den Site-Search-Chip wieder
  if (e.key === 'Backspace' && activeSiteSearch && $('searchInput').value === '') {
    e.preventDefault();
    setSiteSearch(null);
    renderSearchResults(false);
    return;
  }

  if (e.key === 'Escape') {
    $('searchInput').value = '';
    typedQuery = '';
    switchPillFocused = false;
    setSiteSearch(null);
    renderSearchResults(false);
    return;
  }
  if (flatResults.length === 0) return;

  // Tab: Wenn auf Zeile 1 ein "Zu diesem Tab wechseln"-Button ist, fokussiert 1x Tab ihn (Enter wechselt sofort & schließt neuen Tab!),
  // ein weiterer Tab geht weiter nach unten durch alle Vorschläge – 1:1 wie in Chrome!
  if (e.key === 'Tab') {
    e.preventDefault();
    const curItem = flatResults[selectedIndex];
    if (!e.shiftKey) {
      if (curItem?.switchTab && !switchPillFocused) {
        switchPillFocused = true;
        updateSelectedHighlight(true);
        return;
      }
      switchPillFocused = false;
      selectedIndex = (selectedIndex + 1) % flatResults.length;
    } else {
      if (switchPillFocused) {
        switchPillFocused = false;
        updateSelectedHighlight(true);
        return;
      }
      selectedIndex = (selectedIndex - 1 + flatResults.length) % flatResults.length;
      if (flatResults[selectedIndex]?.switchTab) {
        switchPillFocused = true;
      }
    }
    updateSelectedHighlight(true);
    return;
  }

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    switchPillFocused = false;
    selectedIndex = (selectedIndex + 1) % flatResults.length;
    updateSelectedHighlight(true);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    switchPillFocused = false;
    selectedIndex = (selectedIndex - 1 + flatResults.length) % flatResults.length;
    updateSelectedHighlight(true);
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
  setSiteSearch(null);
  renderSearchResults(false);
  $('searchInput').focus();
});

// ---------- Apple Modal Sheet mit Trigger-Verankerung, Push-Back & Drag-to-Dismiss ----------

let modalOpen = false;
const modalYSpring = new AppleSpring({
  value: 28,
  dampingRatio: 1.0,
  response: 0.32,
  onUpdate: (y) => {
    const card = $('modalCard');
    if (!card) return;
    const p = Math.max(0, Math.min(1, 1 - Math.max(0, y) / 140));
    card.style.transform = `translate3d(0, ${y}px, 0) scale(${0.95 + 0.05 * p})`;
  }
});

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

function openShortcutModal(triggerEl) {
  const backdrop = $('shortcutModal');
  const card = $('modalCard');
  $('scName').value = '';
  $('scUrl').value = '';
  validateShortcutForm();

  // Räumliche Verankerung am auslösenden Button (§7 Spatial Consistency)
  if (triggerEl) {
    const r = triggerEl.getBoundingClientRect();
    const ox = Math.round(((r.left + r.width / 2) / window.innerWidth) * 100);
    const oy = Math.round(((r.top + r.height / 2) / window.innerHeight) * 100);
    card.style.transformOrigin = `${ox}% ${oy}%`;
  } else {
    card.style.transformOrigin = 'center center';
  }

  modalOpen = true;
  backdrop.classList.remove('hidden');
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => backdrop.classList.add('open'));
  modalYSpring.set(36);
  modalYSpring.to(0, { dampingRatio: 1.0, response: 0.34, onRest: null });
  $('scName').focus();
}

function closeShortcutModal(velocity = 0) {
  if (!modalOpen) return;
  modalOpen = false;
  const backdrop = $('shortcutModal');
  backdrop.classList.remove('open');
  document.body.classList.remove('modal-open');
  modalYSpring.to(140, {
    velocity,
    dampingRatio: 1.0,
    response: 0.26,
    onRest: () => {
      if (!modalOpen) backdrop.classList.add('hidden');
    }
  });
}

// 1:1 Drag-Down-to-Dismiss am Modal-Sheet mit Rubber-Banding nach oben
(() => {
  const card = $('modalCard');
  let pid = null;
  let startY = 0;
  let startVal = 0;
  let dragging = false;
  let pts = [];

  card.addEventListener('pointerdown', (e) => {
    if (e.target.closest('input, button')) return;
    pid = e.pointerId;
    card.setPointerCapture(pid);
    modalYSpring.stop();
    startY = e.clientY;
    startVal = modalYSpring.value;
    dragging = false;
    pts = [{ y: e.clientY, t: performance.now() }];
  });

  card.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const dy = e.clientY - startY;
    if (!dragging && Math.abs(dy) < 6) return;
    dragging = true;
    const rawY = startVal + dy;
    modalYSpring.set(rawY < 0 ? -rubberband(-rawY, 180, 0.45) : rawY);
    pts.push({ y: e.clientY, t: performance.now() });
    if (pts.length > 6) pts.shift();
  });

  const endDrag = (e) => {
    if (e.pointerId !== pid) return;
    try { card.releasePointerCapture(pid); } catch (_) {}
    pid = null;
    if (!dragging) return;
    dragging = false;
    let vel = 0;
    if (pts.length >= 2) {
      const dt = (pts[pts.length - 1].t - pts[0].t) / 1000;
      if (dt > 0.005) vel = (pts[pts.length - 1].y - pts[0].y) / dt;
    }
    if (modalYSpring.value + project(vel, 0.992) > 95) {
      closeShortcutModal(Math.max(vel, 350));
    } else {
      modalYSpring.to(0, { velocity: vel, dampingRatio: 0.85, response: 0.32 });
    }
  };

  card.addEventListener('pointerup', endDrag);
  card.addEventListener('pointercancel', endDrag);
})();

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
  await chrome.storage.local.set({ newTabShortcuts: shortcuts });
  closeShortcutModal();
  renderShortcuts();
});

// Return bestätigt das Modal-Sheet, Escape schließt es (HIG buttons.md / sheets.md)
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

$('btnToggleLayout').addEventListener('click', async () => {
  const next = currentLayout === 'top-left' ? 'centered' : 'top-left';
  applyLayout(next);
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  const settings = { ...(resp?.settings || {}), newTabLayout: next };
  await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings });
  $('searchInput').focus();
});

// macOS/Desktop Konvention (settings.md): Strg+, / Cmd+, öffnet Einstellungen;
// Tippen irgendwo auf der Seite fokussiert direkt das Suchfeld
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
  // Aktuellen Tab auf Google weiterleiten; jeder künftige Neue Tab ist wieder 100 % Chrome-Standard!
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
    parkAutoDeleteHours = Number(changes.settings.newValue?.parkAutoDeleteHours ?? 72);
    renderRecentParked();
    if ($('searchInput').value.trim()) renderSearchResults();
  }
});

(async () => {
  updateClock();
  setInterval(updateClock, 15000);

  const data = await chrome.storage.local.get(['parkedTabs', 'newTabShortcuts', 'settings', 'omniboxShortcuts']);
  parkedTabs = data.parkedTabs || [];
  learnedShortcuts = data.omniboxShortcuts || {};
  parkAutoDeleteHours = Number(data.settings?.parkAutoDeleteHours ?? 72);
  shortcuts = Array.isArray(data.newTabShortcuts) ? data.newTabShortcuts : [...DEFAULT_SHORTCUTS];
  applyLayout(data.settings?.newTabLayout || 'top-left');

  renderShortcuts();
  renderRecentParked();
  preloadChromeData();
  await refreshOpenTabs();

  try {
    const tabs = await chrome.tabs.query({});
    const frozen = tabs.filter((t) => t.discarded).length;
    $('statsText').textContent = `${tabs.length} Tabs · ${frozen} eingefroren`;
  } catch (_) {}

  const input = $('searchInput');
  input.focus();
  requestAnimationFrame(() => input.focus());
  setTimeout(() => input.focus(), 60);
})();
