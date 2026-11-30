// RAM Guard – Apple Liquid-Glass New Tab & Spotlight Search

const DEFAULT_SHORTCUTS = [
  { name: 'YouTube', url: 'https://www.youtube.com' },
  { name: 'GitHub', url: 'https://github.com' },
  { name: 'Gmail', url: 'https://mail.google.com' },
  { name: 'ChatGPT', url: 'https://chatgpt.com' }
];

// Bekannte Standard-Websites für sofortige #1-Erkennung beim Eintippen (z. B. "you" -> youtube.com)
const KNOWN_SITES = [
  { name: 'YouTube', host: 'youtube.com', url: 'https://www.youtube.com' },
  { name: 'YouTube Studio', host: 'studio.youtube.com', url: 'https://studio.youtube.com' },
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
let shortcuts = [];
let flatResults = [];
let selectedIndex = 0;
let googleSuggestions = [];
let googleSuggestQuery = '';
let suggestTimer = null;
let suggestAbort = null;

const $ = (id) => document.getElementById(id);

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
      { signal: suggestAbort.signal }
    );
    if (!resp.ok) return;
    const data = await resp.json();
    const list = Array.isArray(data?.[1]) ? data[1] : [];
    // Nur anwenden, wenn der Nutzer noch denselben Text im Feld hat
    if ($('searchInput').value.trim() !== q) return;
    const qLower = q.toLowerCase();
    googleSuggestions = list
      .filter((s) => typeof s === 'string' && s.trim().toLowerCase() !== qLower)
      .slice(0, 6);
    googleSuggestQuery = q;
    renderSearchResults();
  } catch (_) {}
}

function getFavicon(url) {
  try {
    const host = new URL(url).hostname;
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

function looksLikeMathOrQuestion(q) {
  return /\s/.test(q) || /[=+\-*/^?()]/.test(q);
}

function resolvePrimarySite(query) {
  const q = query.trim().toLowerCase();
  if (!q || looksLikeMathOrQuestion(q)) return null;

  // 1) Direkte Domain-Eingabe (z. B. "tu-darmstadt.de" oder "https://...")
  if (/^https?:\/\//i.test(q)) {
    return { label: formatCleanLink(q), url: q, sub: 'Website direkt öffnen' };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q)) {
    return { label: q, url: `https://${q}`, sub: 'Website direkt öffnen' };
  }

  // 2) Passender Shortcut des Nutzers
  const scMatch = shortcuts.find(
    (s) => s.name.toLowerCase().startsWith(q) || formatCleanLink(s.url).toLowerCase().startsWith(q)
  );
  if (scMatch) {
    return { label: formatCleanLink(scMatch.url), url: scMatch.url, sub: `${scMatch.name} · Standard-Website` };
  }

  // 3) Bekannte Website (z. B. "y" / "you" -> youtube.com, "git" -> github.com)
  const known = KNOWN_SITES.find(
    (s) => s.host.startsWith(q) || s.name.toLowerCase().startsWith(q)
  );
  if (known) {
    return { label: known.host, url: known.url, sub: `${known.name} · Standard-Website` };
  }

  // 4) Basisdomain eines geparkten Tabs (z. B. Nutzer tippt "kaufl" und hat kaufland.de geparkt)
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
      return { label: host, url: `${u.protocol}//${u.hostname}`, sub: 'Standard-Website öffnen' };
    } catch (_) {}
  }

  return null;
}

function findMatchingParked(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);

  // Primär Link/Domain matchen
  const urlMatches = parkedTabs.filter((item) => {
    const clean = formatCleanLink(item.url, 220).toLowerCase();
    return tokens.every((t) => clean.includes(t));
  });

  // Titel nur ergänzen bei >= 3 Zeichen
  const titleMatches =
    q.length >= 3
      ? parkedTabs.filter((item) => {
          if (urlMatches.includes(item)) return false;
          const title = (item.title || '').toLowerCase();
          return tokens.every((t) => title.includes(t));
        })
      : [];

  return [...urlMatches, ...titleMatches].slice(0, 6);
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

function executeResult(res) {
  if (!res) return;
  if (res.kind === 'parked') {
    openParkedTab(res.item, false);
  } else {
    window.location.href = res.url;
  }
}

function renderSearchResults() {
  const raw = $('searchInput').value;
  const q = raw.trim();
  const panel = $('resultsPanel');
  $('btnClearSearch').classList.toggle('hidden', raw.length === 0);

  if (!q) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    flatResults = [];
    selectedIndex = 0;
    return;
  }

  const primarySite = resolvePrimarySite(q);
  const parkedMatches = findMatchingParked(q);
  const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;

  flatResults = [];
  panel.innerHTML = '';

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
      row.className = `res-item${idx === selectedIndex ? ' selected' : ''}`;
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

      const prim = document.createElement('div');
      prim.className = 'res-primary';
      prim.textContent = item.primary;

      const sec = document.createElement('div');
      sec.className = 'res-secondary';
      sec.textContent = item.secondary;

      textWrap.appendChild(prim);
      textWrap.appendChild(sec);

      const badge = document.createElement('span');
      badge.className = `res-badge${isPark ? ' park' : ''}`;
      badge.textContent = item.badge;

      row.appendChild(iconBox);
      row.appendChild(textWrap);
      row.appendChild(badge);

      row.addEventListener('mouseenter', () => {
        selectedIndex = idx;
        updateSelectedHighlight();
      });
      row.addEventListener('click', () => executeResult(item));

      group.appendChild(row);
    }

    panel.appendChild(group);
  };

  // Feste Wunsch-Reihenfolge: Website -> Tab-Parkplatz -> Google-Suche & Live-Vorschläge
  if (primarySite) {
    buildGroup('Website', false, [
      {
        kind: 'site',
        primary: primarySite.label,
        secondary: primarySite.sub,
        url: primarySite.url,
        iconImg: getFavicon(primarySite.url),
        badge: 'Öffnen'
      }
    ]);
  }

  if (parkedMatches.length > 0) {
    buildGroup(
      `Aus deinem Tab-Parkplatz (${parkedMatches.length})`,
      true,
      parkedMatches.map((m) => ({
        kind: 'parked',
        item: m,
        primary: formatCleanLink(m.url, 62),
        secondary: `${m.title || ''} · Geparkt ${formatRelativeTime(m.parkedAt)}`,
        url: m.url,
        iconImg: m.favIconUrl || getFavicon(m.url),
        badge: 'Aus Parkplatz holen'
      }))
    );
  }

  const searchSvg = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>';
  const liveList = googleSuggestQuery === q ? googleSuggestions : [];
  const googleItems = [
    {
      kind: 'google',
      primary: q,
      secondary: 'Google-Suche',
      url: googleUrl,
      iconSvg: searchSvg,
      badge: 'Google'
    },
    ...liveList.map((suggestion) => ({
      kind: 'google',
      primary: suggestion,
      secondary: 'Google-Vorschlag',
      url: `https://www.google.com/search?q=${encodeURIComponent(suggestion)}`,
      iconSvg: searchSvg,
      badge: 'Suche'
    }))
  ];

  buildGroup('Google-Vorschläge', false, googleItems);

  if (selectedIndex >= flatResults.length) selectedIndex = 0;
  updateSelectedHighlight();
  panel.classList.remove('hidden');
}

function updateSelectedHighlight() {
  document.querySelectorAll('.res-item').forEach((el) => {
    el.classList.toggle('selected', Number(el.dataset.index) === selectedIndex);
  });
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
    del.className = 'sc-del';
    del.textContent = '×';
    del.title = 'Entfernen';
    del.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      shortcuts.splice(i, 1);
      await chrome.storage.local.set({ newTabShortcuts: shortcuts });
      renderShortcuts();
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
  addTile.onclick = () => {
    $('scName').value = '';
    $('scUrl').value = '';
    $('shortcutModal').classList.remove('hidden');
    $('scName').focus();
  };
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
    sub.textContent = `${item.title || ''} · ${formatRelativeTime(item.parkedAt)}`;

    meta.appendChild(title);
    meta.appendChild(sub);

    const btn = document.createElement('button');
    btn.className = 'pill-btn primary';
    btn.textContent = 'Holen';
    btn.onclick = () => openParkedTab(item, false);

    row.appendChild(fav);
    row.appendChild(meta);
    row.appendChild(btn);
    list.appendChild(row);
  }
}

// ---------- Events ----------

$('searchInput').addEventListener('input', () => {
  selectedIndex = 0;
  const q = $('searchInput').value.trim();
  if (!q) {
    googleSuggestions = [];
    googleSuggestQuery = '';
  }
  renderSearchResults();
  clearTimeout(suggestTimer);
  if (q.length >= 1) {
    suggestTimer = setTimeout(() => fetchGoogleSuggestions(q), 110);
  }
});

$('searchInput').addEventListener('focus', () => {
  if ($('searchInput').value.trim()) renderSearchResults();
});

document.addEventListener('click', (e) => {
  if (!e.target.closest?.('#spotlightWrap')) {
    $('resultsPanel').classList.add('hidden');
  }
});

$('searchInput').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('searchInput').value = '';
    renderSearchResults();
    return;
  }
  if (flatResults.length === 0) return;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    selectedIndex = (selectedIndex + 1) % flatResults.length;
    updateSelectedHighlight();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    selectedIndex = (selectedIndex - 1 + flatResults.length) % flatResults.length;
    updateSelectedHighlight();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    executeResult(flatResults[selectedIndex] || flatResults[0]);
  }
});

$('btnClearSearch').addEventListener('click', () => {
  $('searchInput').value = '';
  renderSearchResults();
  $('searchInput').focus();
});

$('btnCancelSc').addEventListener('click', () => $('shortcutModal').classList.add('hidden'));

$('btnSaveSc').addEventListener('click', async () => {
  const name = $('scName').value.trim();
  let url = $('scUrl').value.trim();
  if (!url) return;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  shortcuts.push({ name: name || formatCleanLink(url, 20), url });
  await chrome.storage.local.set({ newTabShortcuts: shortcuts });
  $('shortcutModal').classList.add('hidden');
  renderShortcuts();
});

$('btnToggleLayout').addEventListener('click', async () => {
  const next = currentLayout === 'top-left' ? 'centered' : 'top-left';
  applyLayout(next);
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  const settings = { ...(resp?.settings || {}), newTabLayout: next };
  await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings });
  $('searchInput').focus();
});

// Falls der Nutzer irgendwo auf der Seite zu tippen beginnt, automatisch ins Suchfeld fokussieren
document.addEventListener('keydown', (e) => {
  if (!$('shortcutModal').classList.contains('hidden')) return;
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
});

(async () => {
  updateClock();
  setInterval(updateClock, 15000);

  const data = await chrome.storage.local.get(['parkedTabs', 'newTabShortcuts', 'settings']);
  parkedTabs = data.parkedTabs || [];
  shortcuts = Array.isArray(data.newTabShortcuts) ? data.newTabShortcuts : [...DEFAULT_SHORTCUTS];
  applyLayout(data.settings?.newTabLayout || 'top-left');

  renderShortcuts();
  renderRecentParked();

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
