// RAM Guard – Manifest V3 Event-Driven Service Worker (v1.1.0)

const DEFAULT_SETTINGS = {
  freezeEnabled: true,
  freezeAfterMinutes: 5,
  parkEnabled: true,
  parkAfterMinutes: 30,
  parkAutoDeleteHours: 72, // 0 = Nie, 24 = 24 Std., 72 = 3 Tage, 168 = 1 Woche, 336 = 2 Wochen, 720 = 30 Tage

  // Angepinnte Tabs: 'ignore' | 'freeze_only' | 'custom_both'
  pinnedMode: 'ignore',
  pinnedFreezeMinutes: 30,
  pinnedParkMinutes: 120,

  protectAudible: true,
  protectForms: true,
  suggestParkedOnVisit: true,
  syncParkedToBookmarks: true,
  customNewTabEnabled: true,
  newTabLayout: 'top-left', // 'top-left' | 'centered'
  newTabTheme: 'chrome', // 'chrome' (1:1 Google/Chrome Neuer Tab) | 'apple' (Liquid Glass)
  chromeThemeMode: 'system', // 'system' | 'light' | 'dark'
  chromeThemeSeed: '', // Hex-Farbe aus der Chrome-Palette ('' = Chrome-Standard)
  chromeThemeUseDevice: true, // Farben automatisch aus dem lokalen Chrome-Profil übernehmen

  autoUpdateCheck: true,
  onboardingCompleted: false,

  autoCloseDuplicates: true,
  duplicatesScope: 'all', // 'all' | 'window'
  ignoreUrlHash: true,

  whitelist: [],

  ramWarningEnabled: true,
  ramWarningThresholdMB: 220,

  ultraModeEnabled: false,
  ultraBlockTrackers: true,
  ultraBlockAutoplay: true,
  ultraBlockFonts: false,
  ultraBlockMedia: false
};

const DEFAULT_STATS = {
  totalFrozen: 0,
  totalParked: 0,
  totalDuplicatesClosed: 0,
  estimatedSavedMB: 0
};

const ALARM_NAME = 'ramguard-tick';
const ALLOW_RULE_ID = 9000;
const BOOKMARK_FOLDER_NAME = '📦 RAM Guard Parkplatz';
const BOOKMARK_TITLE_SUFFIX = ' [📦 Parkplatz]';
const processingDuplicates = new Set();
let bookmarkSyncPromise = Promise.resolve();

// ---------- Storage Helpers ----------

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

async function saveSettings(newSettings) {
  const merged = { ...DEFAULT_SETTINGS, ...newSettings };
  await chrome.storage.local.set({ settings: merged });
  await scheduleUpdateCheck(merged);
  await applyUltraModeRules(merged);
  await cleanupExpiredParkedTabs(merged);
  await syncParkedBookmarks(merged);
  await updateBadge(merged);
  return merged;
}

async function getStats() {
  const { stats } = await chrome.storage.local.get('stats');
  return { ...DEFAULT_STATS, ...(stats || {}) };
}

async function incrementStats(delta) {
  const stats = await getStats();
  stats.totalFrozen += delta.frozen || 0;
  stats.totalParked += delta.parked || 0;
  stats.totalDuplicatesClosed += delta.duplicates || 0;
  stats.estimatedSavedMB += delta.savedMB || 0;
  await chrome.storage.local.set({ stats });
}

async function getSessionState() {
  const data = await chrome.storage.session.get([
    'tabActivity',
    'formDirtyTabs',
    'tabMemoryCache',
    'dismissedParkSuggestions'
  ]);
  return {
    tabActivity: data.tabActivity || {},
    formDirtyTabs: data.formDirtyTabs || {},
    tabMemoryCache: data.tabMemoryCache || {},
    dismissedParkSuggestions: data.dismissedParkSuggestions || {}
  };
}

async function setSessionState(patch) {
  await chrome.storage.session.set(patch);
}

// ---------- URL & Whitelist Helpers ----------

function isSystemUrl(url) {
  if (!url) return true;
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://') ||
    url.startsWith('view-source:')
  );
}

function extractDomain(url) {
  try {
    const u = new URL(url);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function getBaseDomain(hostname) {
  if (!hostname) return '';
  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;
  // Einfache Basisdomain-Erkennung (z. B. m.youtube.com -> youtube.com)
  const sld = parts[parts.length - 2];
  const tld = parts[parts.length - 1];
  if (['co', 'com', 'org', 'net', 'gov', 'edu'].includes(sld) && tld.length === 2 && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function sanitizeDomain(input) {
  if (!input || typeof input !== 'string') return '';
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split(':')[0];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return '';
  return d;
}

function isWhitelisted(url, whitelist) {
  if (!url || !Array.isArray(whitelist) || whitelist.length === 0) return false;
  const host = extractDomain(url);
  if (!host) return false;
  return whitelist.some((entry) => {
    const clean = sanitizeDomain(entry);
    if (!clean) return false;
    return host === clean || host.endsWith('.' + clean);
  });
}

function normalizeUrl(url, ignoreHash) {
  try {
    const u = new URL(url);
    if (ignoreHash) u.hash = '';
    return u.href;
  } catch {
    return url || '';
  }
}

function formatCleanLink(url, maxLen = 54) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    const pathAndQuery = (u.pathname === '/' ? '' : u.pathname) + u.search;
    const combined = host + pathAndQuery;
    return combined.length > maxLen ? combined.slice(0, maxLen - 1) + '…' : combined;
  } catch {
    return String(url || '').slice(0, maxLen);
  }
}

function highlightMatchXml(text, query) {
  const raw = String(text || '');
  const q = String(query || '').trim();
  if (!q) return escapeXml(raw);
  const idx = raw.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return escapeXml(raw);
  return (
    escapeXml(raw.slice(0, idx)) +
    '<match>' +
    escapeXml(raw.slice(idx, idx + q.length)) +
    '</match>' +
    escapeXml(raw.slice(idx + q.length))
  );
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ---------- Ultra-Sparmodus (declarativeNetRequest + Autoplay) ----------

async function applyUltraModeRules(settings) {
  const enableRulesetIds = [];
  const disableRulesetIds = [];

  const wantTrackers = settings.ultraModeEnabled && settings.ultraBlockTrackers;
  const wantFonts = settings.ultraModeEnabled && settings.ultraBlockFonts;
  const wantMedia = settings.ultraModeEnabled && settings.ultraBlockMedia;

  (wantTrackers ? enableRulesetIds : disableRulesetIds).push('ruleset_trackers');
  (wantFonts ? enableRulesetIds : disableRulesetIds).push('ruleset_fonts');
  (wantMedia ? enableRulesetIds : disableRulesetIds).push('ruleset_media');

  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds,
      disableRulesetIds
    });
  } catch (err) {
    console.warn('RAM Guard DNR ruleset update error:', err);
  }

  const validDomains = (settings.whitelist || [])
    .map(sanitizeDomain)
    .filter(Boolean);

  try {
    const removeRuleIds = [ALLOW_RULE_ID];
    const addRules = [];

    if (settings.ultraModeEnabled && validDomains.length > 0) {
      addRules.push({
        id: ALLOW_RULE_ID,
        priority: 100,
        action: { type: 'allow' },
        condition: {
          initiatorDomains: validDomains,
          resourceTypes: [
            'script', 'xmlhttprequest', 'sub_frame', 'image',
            'media', 'font', 'ping', 'websocket', 'stylesheet'
          ]
        }
      });
    }

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules
    });
  } catch (err) {
    console.warn('RAM Guard dynamic allow rule error:', err);
  }

  try {
    const tabs = await chrome.tabs.query({ discarded: false });
    for (const tab of tabs) {
      if (!tab.id || isSystemUrl(tab.url)) continue;
      const whitelisted = isWhitelisted(tab.url, settings.whitelist);
      const shouldBlock = settings.ultraModeEnabled && settings.ultraBlockAutoplay && !whitelisted;
      chrome.tabs.sendMessage(tab.id, { type: 'SET_AUTOPLAY_BLOCK', enabled: shouldBlock }).catch(() => {});
    }
  } catch (_) {}
}

// ---------- Protection Checks ----------

function getTabProtection(tab, settings, formDirtyTabs, actionType) {
  if (!tab || !tab.id) return 'Ungültiger Tab';
  if (isSystemUrl(tab.url)) return 'Systemseite';
  if (tab.active) return 'Aktiver Tab';
  if (isWhitelisted(tab.url, settings.whitelist)) return 'Whitelist';
  if (settings.protectAudible && tab.audible) return 'Spielt Audio';
  if (settings.protectForms && formDirtyTabs[tab.id]) return 'Ungespeicherte Eingabe';

  if (tab.pinned) {
    if (settings.pinnedMode === 'ignore') return 'Angepinnt (ignoriert)';
    if (settings.pinnedMode === 'freeze_only' && actionType === 'park') return 'Angepinnt (nie parken)';
  }

  return null;
}

// ---------- Core Actions: Freeze & Park ----------

async function freezeTab(tab, estimatedMB = 90) {
  if (!tab || !tab.id || tab.discarded || isSystemUrl(tab.url)) return false;
  try {
    await chrome.tabs.discard(tab.id);
    await incrementStats({ frozen: 1, savedMB: Math.max(40, Math.round(estimatedMB * 0.85)) });
    return true;
  } catch (err) {
    console.warn('Freeze failed for tab', tab.id, err);
    return false;
  }
}

async function parkTab(tab, reason = 'auto', estimatedMB = 110) {
  if (!tab || !tab.id || isSystemUrl(tab.url)) return false;

  const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
  const norm = normalizeUrl(tab.url, true);

  const filtered = parkedTabs.filter((item) => normalizeUrl(item.url, true) !== norm);
  filtered.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: tab.title || extractDomain(tab.url) || tab.url,
    url: tab.url,
    favIconUrl: tab.favIconUrl || '',
    parkedAt: Date.now(),
    reason
  });

  const trimmed = filtered.slice(0, 500);
  await chrome.storage.local.set({ parkedTabs: trimmed });

  try {
    await chrome.tabs.remove(tab.id);
    await incrementStats({ parked: 1, savedMB: tab.discarded ? 15 : Math.max(60, Math.round(estimatedMB)) });
    return true;
  } catch (err) {
    console.warn('Park remove failed for tab', tab.id, err);
    return false;
  }
}

async function removeParkedById(id) {
  const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
  const target = parkedTabs.find((x) => x.id === id);
  if (!target) return null;
  const remaining = parkedTabs.filter((x) => x.id !== id);
  await chrome.storage.local.set({ parkedTabs: remaining });
  return target;
}

async function removeParkedByUrl(url) {
  const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
  const norm = normalizeUrl(url, true);
  const remaining = parkedTabs.filter((x) => normalizeUrl(x.url, true) !== norm);
  if (remaining.length !== parkedTabs.length) {
    await chrome.storage.local.set({ parkedTabs: remaining });
  }
}

// Abgelaufene Parkplatz-Tabs automatisch löschen (außer gemerkte Tabs mit keepForever: true)
async function cleanupExpiredParkedTabs(settingsArg) {
  const settings = settingsArg || (await getSettings());
  const maxHours = Number(settings.parkAutoDeleteHours) || 0;
  if (maxHours <= 0) return 0;

  const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
  if (parkedTabs.length === 0) return 0;

  const maxAgeMs = maxHours * 3600 * 1000;
  const now = Date.now();
  const kept = parkedTabs.filter((item) => {
    if (item.keepForever) return true;
    const age = now - (item.parkedAt || now);
    return age < maxAgeMs;
  });

  const removedCount = parkedTabs.length - kept.length;
  if (removedCount > 0) {
    await chrome.storage.local.set({ parkedTabs: kept });
  }
  return removedCount;
}

// ---------- Chrome Adressleisten-Sync über eigenen Parkplatz-Lesezeichenordner ----------
// Dadurch schlägt Chrome beim ganz normalen Eintippen (z. B. "youtube") sofort
// "[📦 Parkplatz] ..." direkt neben den Google-Vorschlägen vor – ganz ohne Kürzel!

async function getOtherBookmarksParentId() {
  const tree = await chrome.bookmarks.getTree();
  const rootChildren = tree?.[0]?.children || [];
  // ID "2" ist in Chrome standardmäßig "Weitere Lesezeichen" (lässt Lesezeichenleiste sauber!)
  const other = rootChildren.find((c) => c.id === '2') || rootChildren[rootChildren.length - 1];
  return other?.id || '1';
}

async function findAllParkplatzFolders() {
  const tree = await chrome.bookmarks.getTree();
  const found = [];
  const walk = (nodes) => {
    for (const node of nodes || []) {
      if (!node.url && (node.title === BOOKMARK_FOLDER_NAME || node.title === 'RAM Guard Parkplatz')) {
        found.push(node);
      }
      if (node.children) walk(node.children);
    }
  };
  walk(tree);
  return found;
}

function syncParkedBookmarks(settingsArg) {
  bookmarkSyncPromise = bookmarkSyncPromise
    .then(async () => {
      if (!chrome.bookmarks) return;
      const settings = settingsArg || (await getSettings());
      const allFolders = await findAllParkplatzFolders();

      if (!settings.syncParkedToBookmarks) {
        for (const f of allFolders) {
          await chrome.bookmarks.removeTree(f.id).catch(() => {});
        }
        return;
      }

      // Eventuelle doppelte Parkplatz-Ordner sauber entfernen
      const primaryFolder = allFolders[0] || null;
      for (let i = 1; i < allFolders.length; i++) {
        await chrome.bookmarks.removeTree(allFolders[i].id).catch(() => {});
      }

      const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
      let folderId = primaryFolder?.id;

      if (!folderId) {
        if (parkedTabs.length === 0) return;
        const parentId = await getOtherBookmarksParentId();
        const created = await chrome.bookmarks.create({
          parentId,
          title: BOOKMARK_FOLDER_NAME
        });
        folderId = created.id;
      }

      const children = await chrome.bookmarks.getChildren(folderId);
      const desiredByNorm = new Map();
      for (const item of parkedTabs) {
        if (!item?.url || isSystemUrl(item.url)) continue;
        const norm = normalizeUrl(item.url, true);
        if (!desiredByNorm.has(norm)) desiredByNorm.set(norm, item);
      }

      const existingByNorm = new Map();
      for (const child of children) {
        if (!child.url) continue;
        const norm = normalizeUrl(child.url, true);
        const desiredItem = desiredByNorm.get(norm);
        const wantedTitle = desiredItem
          ? `${formatCleanLink(desiredItem.url, 56)}${BOOKMARK_TITLE_SUFFIX}`
          : null;

        // Löschen wenn nicht mehr geparkt, doppelt ODER alter Titel (erzwingt frischen Chrome-Adressleisten-Index!)
        if (!desiredItem || existingByNorm.has(norm) || child.title !== wantedTitle) {
          await chrome.bookmarks.remove(child.id).catch(() => {});
        } else {
          existingByNorm.set(norm, child);
        }
      }

      for (const [norm, item] of desiredByNorm.entries()) {
        if (existingByNorm.has(norm)) continue;
        const linkLabel = formatCleanLink(item.url, 56);
        const wantedTitle = `${linkLabel}${BOOKMARK_TITLE_SUFFIX}`;
        await chrome.bookmarks.create({
          parentId: folderId,
          title: wantedTitle,
          url: item.url
        }).catch(() => {});
      }
    })
    .catch((err) => console.warn('RAM Guard bookmark sync error:', err));

  return bookmarkSyncPromise;
}

async function freezeOtherTabs(windowOnly = false) {
  const settings = await getSettings();
  const { formDirtyTabs, tabMemoryCache } = await getSessionState();
  const query = windowOnly ? { currentWindow: true } : {};
  const tabs = await chrome.tabs.query(query);

  let count = 0;
  for (const tab of tabs) {
    if (tab.discarded || tab.active) continue;
    const reason = getTabProtection(tab, settings, formDirtyTabs, 'freeze');
    if (reason) continue;
    const est = tabMemoryCache[tab.id]?.estimatedMB || 90;
    if (await freezeTab(tab, est)) count++;
  }
  await updateBadge(settings);
  return count;
}

async function parkOtherTabs(windowOnly = false) {
  const settings = await getSettings();
  const { formDirtyTabs, tabMemoryCache } = await getSessionState();
  const query = windowOnly ? { currentWindow: true } : {};
  const tabs = await chrome.tabs.query(query);

  let count = 0;
  for (const tab of tabs) {
    if (tab.active) continue;
    const reason = getTabProtection(tab, settings, formDirtyTabs, 'park');
    if (reason) continue;
    const est = tabMemoryCache[tab.id]?.estimatedMB || 110;
    if (await parkTab(tab, 'manual', est)) count++;
  }
  await updateBadge(settings);
  return count;
}

// ---------- Omnibox: Direkt beim Tippen ("p youtube") geparkte Tabs vorschlagen ----------

chrome.omnibox.setDefaultSuggestion({
  description: '📦 Tab-Parkplatz durchsuchen – einfach Suchbegriff eintippen (z. B. youtube) oder Enter für Übersicht'
});

chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const q = (text || '').trim().toLowerCase();
  const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');

  // Primär nach Link / Domain filtern (keine zufälligen Titel-Treffer wie "Your Repositories" bei "y")
  const urlMatches = parkedTabs.filter((item) => {
    if (!q) return true;
    const cleanLink = formatCleanLink(item.url, 200).toLowerCase();
    return cleanLink.includes(q);
  });

  // Nur falls im Link nichts passt und der Suchbegriff mind. 3 Zeichen lang ist, im Titel suchen
  const matches = (
    urlMatches.length > 0 || q.length < 3
      ? urlMatches
      : parkedTabs.filter((item) => (item.title || '').toLowerCase().includes(q))
  ).slice(0, 6);

  if (matches.length === 0) {
    suggest([
      {
        content: '__OPEN_PARKPLATZ__',
        description: q
          ? `Keine geparkten Links für "${escapeXml(q)}" – Enter öffnet den Tab-Parkplatz`
          : 'Tab-Parkplatz ist leer – Enter öffnet die Übersicht'
      }
    ]);
    return;
  }

  suggest(
    matches.map((item) => {
      const linkLabel = formatCleanLink(item.url, 60);
      const title = (item.title || '').slice(0, 42);
      const titleSuffix = title ? ` <dim>– ${escapeXml(title)}</dim>` : '';
      return {
        content: `parked:${item.id}`,
        description: `📦 <url>${highlightMatchXml(linkLabel, q)}</url>${titleSuffix} <dim>[Parkplatz]</dim>`
      };
    })
  );
});

chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
  const openUrl = async (url) => {
    if (disposition === 'currentTab') {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active?.id) {
        await chrome.tabs.update(active.id, { url });
        return;
      }
    }
    if (disposition === 'newBackgroundTab') {
      await chrome.tabs.create({ url, active: false });
    } else {
      await chrome.tabs.create({ url, active: true });
    }
  };

  if (!text || text === '__OPEN_PARKPLATZ__') {
    await openUrl(chrome.runtime.getURL('parkplatz.html'));
    return;
  }

  if (text.startsWith('parked:')) {
    const id = text.slice('parked:'.length);
    const restored = await removeParkedById(id);
    if (restored?.url) {
      await openUrl(restored.url);
      return;
    }
  }

  // Fallback: ersten passenden geparkten Tab öffnen oder Parkplatz mit Suchbegriff
  const q = text.trim().toLowerCase();
  const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
  const firstMatch = parkedTabs.find(
    (item) => (item.title || '').toLowerCase().includes(q) || (item.url || '').toLowerCase().includes(q)
  );

  if (firstMatch) {
    await removeParkedById(firstMatch.id);
    await openUrl(firstMatch.url);
  } else {
    await openUrl(`${chrome.runtime.getURL('parkplatz.html')}?q=${encodeURIComponent(text.trim())}`);
  }
});

// ---------- Duplicate Tab Killer (Lautlos, ohne Pop-up) ----------

async function handlePotentialDuplicate(tab) {
  if (!tab || !tab.id || !tab.url || isSystemUrl(tab.url)) return;
  if (processingDuplicates.has(tab.id)) return;

  const settings = await getSettings();
  if (!settings.autoCloseDuplicates) return;

  processingDuplicates.add(tab.id);
  try {
    const query = settings.duplicatesScope === 'window' ? { windowId: tab.windowId } : {};
    const allTabs = await chrome.tabs.query(query);
    const targetUrl = normalizeUrl(tab.url, settings.ignoreUrlHash);

    const existing = allTabs.find(
      (t) =>
        t.id !== tab.id &&
        t.url &&
        !isSystemUrl(t.url) &&
        normalizeUrl(t.url, settings.ignoreUrlHash) === targetUrl
    );

    if (!existing) return;

    const wasActive = tab.active;
    await chrome.tabs.remove(tab.id).catch(() => {});
    await incrementStats({ duplicates: 1, savedMB: 85 });

    if (wasActive && existing.id) {
      await chrome.tabs.update(existing.id, { active: true }).catch(() => {});
      if (existing.windowId !== tab.windowId) {
        await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
      }
    }
  } finally {
    setTimeout(() => processingDuplicates.delete(tab.id), 1500);
  }
}

// ---------- RAM Measurement & Warning ----------

async function measureTabMemory(tabId) {
  try {
    const resp = await chrome.tabs.sendMessage(tabId, { type: 'MEASURE_MEMORY' });
    if (resp && typeof resp.estimatedMB === 'number') {
      return {
        estimatedMB: resp.estimatedMB,
        jsHeapMB: resp.jsHeapMB || 0,
        domNodes: resp.domNodes || 0,
        formDirty: !!resp.formDirty,
        updatedAt: Date.now()
      };
    }
  } catch (_) {}
  return null;
}

async function maybeWarnHighRam(tab, mem, settings, tabActivity) {
  if (!settings.ramWarningEnabled) return;
  if (!mem || mem.estimatedMB < settings.ramWarningThresholdMB) return;
  if (tab.pinned && settings.pinnedMode === 'ignore') return;
  if (isWhitelisted(tab.url, settings.whitelist)) return;
  if (settings.protectAudible && tab.audible) return;

  const entry = tabActivity[tab.id] || { lastActiveAt: Date.now() };
  const now = Date.now();
  if (entry.warnedAt && now - entry.warnedAt < 30 * 60 * 1000) return;

  entry.warnedAt = now;
  tabActivity[tab.id] = entry;

  const title = (tab.title || extractDomain(tab.url) || 'Tab').slice(0, 48);
  const heapInfo = mem.jsHeapMB > 0 ? ` (JS-Heap: ${mem.jsHeapMB} MB)` : '';

  try {
    chrome.notifications.create(`ramwarn:${tab.id}:${now}`, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: `RAM-Warnung: ~${mem.estimatedMB} MB`,
      message: `"${title}" verbraucht viel Speicher${heapInfo}.`,
      buttons: [
        { title: 'Tab jetzt einfrieren' },
        { title: 'Ignorieren' }
      ],
      priority: 1
    });
  } catch (err) {
    console.warn('Notification error:', err);
  }
}

// ---------- Periodic Tick (Alarms) ----------

async function runPeriodicCheck() {
  const settings = await getSettings();
  const state = await getSessionState();
  const { tabActivity, formDirtyTabs, tabMemoryCache } = state;

  const tabs = await chrome.tabs.query({});
  const now = Date.now();
  const activeTabIds = new Set();

  for (const tab of tabs) {
    if (!tab.id) continue;
    activeTabIds.add(tab.id);

    if (!tabActivity[tab.id]) {
      tabActivity[tab.id] = { lastActiveAt: now };
    }

    if (tab.active) {
      tabActivity[tab.id].lastActiveAt = now;
    }

    if (isSystemUrl(tab.url)) continue;

    let mem = tabMemoryCache[tab.id];
    if (!tab.discarded) {
      const measured = await measureTabMemory(tab.id);
      if (measured) {
        mem = measured;
        tabMemoryCache[tab.id] = measured;
        if (measured.formDirty) formDirtyTabs[tab.id] = true;
        await maybeWarnHighRam(tab, measured, settings, tabActivity);
      }
    }

    if (tab.active) continue;

    const inactiveMinutes = (now - (tabActivity[tab.id]?.lastActiveAt || now)) / 60000;

    const isPinned = !!tab.pinned;
    let freezeLimit = settings.freezeAfterMinutes;
    let parkLimit = settings.parkAfterMinutes;

    if (isPinned) {
      if (settings.pinnedMode === 'ignore') continue;
      freezeLimit = settings.pinnedFreezeMinutes;
      parkLimit = settings.pinnedMode === 'custom_both' ? settings.pinnedParkMinutes : Infinity;
    }

    if (settings.parkEnabled && inactiveMinutes >= parkLimit) {
      const parkBlockReason = getTabProtection(tab, settings, formDirtyTabs, 'park');
      if (!parkBlockReason) {
        await parkTab(tab, 'auto', mem?.estimatedMB || 110);
        delete tabActivity[tab.id];
        delete formDirtyTabs[tab.id];
        delete tabMemoryCache[tab.id];
        continue;
      }
    }

    if (settings.freezeEnabled && !tab.discarded && inactiveMinutes >= freezeLimit) {
      const freezeBlockReason = getTabProtection(tab, settings, formDirtyTabs, 'freeze');
      if (!freezeBlockReason) {
        await freezeTab(tab, mem?.estimatedMB || 90);
      }
    }
  }

  for (const idStr of Object.keys(tabActivity)) {
    if (!activeTabIds.has(Number(idStr))) delete tabActivity[idStr];
  }
  for (const idStr of Object.keys(formDirtyTabs)) {
    if (!activeTabIds.has(Number(idStr))) delete formDirtyTabs[idStr];
  }
  for (const idStr of Object.keys(tabMemoryCache)) {
    if (!activeTabIds.has(Number(idStr))) delete tabMemoryCache[idStr];
  }

  await setSessionState({ tabActivity, formDirtyTabs, tabMemoryCache });
  await cleanupExpiredParkedTabs(settings);
  await updateBadge(settings);
}

async function updateBadge(settingsArg) {
  const settings = settingsArg || (await getSettings());
  try {
    const tabs = await chrome.tabs.query({});
    const frozenCount = tabs.filter((t) => t.discarded).length;

    if (settings.ultraModeEnabled) {
      await chrome.action.setBadgeText({ text: frozenCount > 0 ? `${frozenCount}U` : 'U' });
      await chrome.action.setBadgeBackgroundColor({ color: '#34C759' });
    } else if (frozenCount > 0) {
      await chrome.action.setBadgeText({ text: String(frozenCount) });
      await chrome.action.setBadgeBackgroundColor({ color: '#007AFF' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch (_) {}
}

// ---------- Initialization & Event Listeners ----------

async function initExtension() {
  const settings = await getSettings();
  await chrome.storage.local.set({ settings });
  await applyUltraModeRules(settings);
  await cleanupExpiredParkedTabs(settings);
  await syncParkedBookmarks(settings);

  const { tabActivity } = await getSessionState();
  const tabs = await chrome.tabs.query({});
  const now = Date.now();
  for (const tab of tabs) {
    if (tab.id && !tabActivity[tab.id]) {
      tabActivity[tab.id] = { lastActiveAt: now };
    }
  }
  await setSessionState({ tabActivity });

  await chrome.alarms.clear(ALARM_NAME);
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  await scheduleUpdateCheck(settings);
  await updateBadge(settings);
}

chrome.runtime.onInstalled.addListener(async (details) => {
  await initExtension();

  if (details.reason === 'install') {
    // Erststart: geführtes Einrichtungs-Onboarding öffnen
    const { settings } = await chrome.storage.local.get('settings');
    if (!settings?.onboardingCompleted) {
      chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
    }
  } else if (details.reason === 'update' && compareVersions(details.previousVersion || '0', '1.9.0') < 0) {
    // Einmalige Migration auf das 1:1-Chrome-Neuer-Tab-Design (zentriert wie das Original; jederzeit umschaltbar)
    const settings = await getSettings();
    await saveSettings({ ...settings, newTabTheme: 'chrome', newTabLayout: 'centered', onboardingCompleted: true });
  }
  checkForUpdate(false).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  initExtension();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.parkedTabs) {
    syncParkedBookmarks();
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    runPeriodicCheck();
  } else if (alarm.name === UPDATE_ALARM) {
    checkForUpdate(false).catch(() => {});
  }
});

// ---------- Täglicher Update-Check (GitHub Releases) & 1-Klick-Update per Native Messaging ----------

const UPDATE_ALARM = 'ramguard-update-check';
const UPDATE_REPO = 'adomasmockaitis/chrome-ram-saver';
const NATIVE_HOST = 'com.ramguard.updater';

function compareVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

async function scheduleUpdateCheck(settings) {
  const s = settings || (await getSettings());
  if (s.autoUpdateCheck) {
    const existing = await chrome.alarms.get(UPDATE_ALARM);
    if (!existing) chrome.alarms.create(UPDATE_ALARM, { delayInMinutes: 2, periodInMinutes: 24 * 60 });
  } else {
    await chrome.alarms.clear(UPDATE_ALARM);
  }
}

async function checkForUpdate(manual) {
  const settings = await getSettings();
  if (!manual && !settings.autoUpdateCheck) return null;

  const currentVersion = chrome.runtime.getManifest().version;
  let info;
  try {
    const resp = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const rel = await resp.json();
    const latestVersion = String(rel.tag_name || '').replace(/^v/i, '');
    info = {
      ok: true,
      checkedAt: Date.now(),
      currentVersion,
      latestVersion,
      available: compareVersions(latestVersion, currentVersion) > 0,
      url: rel.html_url || `https://github.com/${UPDATE_REPO}/releases/latest`
    };
  } catch (err) {
    info = { ok: false, checkedAt: Date.now(), currentVersion, error: String(err?.message || err) };
  }

  const prev = (await chrome.storage.local.get('updateInfo')).updateInfo || {};
  await chrome.storage.local.set({ updateInfo: info });

  if (info.available && !manual && prev.notifiedVersion !== info.latestVersion) {
    chrome.notifications.create(`ramupdate:${info.latestVersion}`, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: `RAM Guard v${info.latestVersion} verfügbar`,
      message: 'Willst du RAM Guard jetzt updaten?',
      buttons: [{ title: 'Jetzt updaten' }, { title: 'Später' }],
      requireInteraction: false
    });
    await chrome.storage.local.set({ updateInfo: { ...info, notifiedVersion: info.latestVersion } });
  } else if (prev.notifiedVersion && info.available) {
    await chrome.storage.local.set({ updateInfo: { ...info, notifiedVersion: prev.notifiedVersion } });
  }
  return info;
}

function sendNative(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendNativeMessage(NATIVE_HOST, message, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, native: false, error: chrome.runtime.lastError.message });
        } else {
          resolve({ native: true, ...(resp || { ok: false }) });
        }
      });
    } catch (err) {
      resolve({ ok: false, native: false, error: String(err?.message || err) });
    }
  });
}

async function runUpdate() {
  const resp = await sendNative({ action: 'update' });
  if (resp.ok) {
    const { updateInfo } = await chrome.storage.local.get('updateInfo');
    await chrome.storage.local.set({ updateInfo: { ...(updateInfo || {}), available: false, justUpdated: resp.version } });
    // Kurze Pause, damit die Antwort noch die UI erreicht, dann Extension mit den neuen Dateien neu laden
    setTimeout(() => chrome.runtime.reload(), 500);
    return { ok: true, version: resp.version };
  }
  // Fallback ohne Native Host (z. B. per git clone installiert): Release-Seite mit install-ram-guard.bat öffnen
  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  await chrome.tabs.create({ url: updateInfo?.url || `https://github.com/${UPDATE_REPO}/releases/latest` });
  return { ok: false, fallback: true, error: resp.error };
}

function detectBrowserHint() {
  const ua = (self.navigator && navigator.userAgent) || '';
  if (/Edg\//.test(ua)) return 'edge';
  if (self.navigator && navigator.brave) return 'brave';
  return 'chrome';
}

// Chrome-Profil (Theme-Farbe, Avatar, Verknüpfungen) aus dem Native Host, mit 10-Minuten-Cache
async function getChromeProfile(force) {
  const { chromeProfileCache } = await chrome.storage.local.get('chromeProfileCache');
  const fresh = chromeProfileCache && Date.now() - chromeProfileCache.fetchedAt < 10 * 60 * 1000;
  if (fresh && !force) return { ok: true, profile: chromeProfileCache.profile, cached: true };

  const resp = await sendNative({ action: 'getChromeProfile', browser: detectBrowserHint() });
  if (resp.ok && resp.profile) {
    await chrome.storage.local.set({ chromeProfileCache: { fetchedAt: Date.now(), profile: resp.profile } });
    return { ok: true, profile: resp.profile };
  }
  return { ok: false, native: resp.native !== false, error: resp.error, profile: chromeProfileCache?.profile || null };
}

chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (!notificationId.startsWith('ramupdate:')) return;
  chrome.notifications.clear(notificationId);
  if (buttonIndex === 0) runUpdate();
});

chrome.notifications.onClicked.addListener((notificationId) => {
  if (!notificationId.startsWith('ramupdate:')) return;
  chrome.notifications.clear(notificationId);
  chrome.tabs.create({ url: chrome.runtime.getURL('options.html#shortcuts') });
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const { tabActivity } = await getSessionState();
  tabActivity[tabId] = { ...(tabActivity[tabId] || {}), lastActiveAt: Date.now() };
  await setSessionState({ tabActivity });
  await updateBadge();
});

chrome.tabs.onCreated.addListener(async (tab) => {
  if (!tab.id) return;
  const { tabActivity } = await getSessionState();
  tabActivity[tab.id] = { lastActiveAt: Date.now() };
  await setSessionState({ tabActivity });

  const isDefaultNewTab =
    tab.pendingUrl === 'chrome://newtab/' ||
    tab.url === 'chrome://newtab/' ||
    tab.pendingUrl === 'chrome://newtab' ||
    tab.url === 'chrome://newtab';
  if (isDefaultNewTab && !tab.incognito) {
    const settings = await getSettings();
    if (settings.customNewTabEnabled) {
      try {
        await chrome.tabs.create({
          url: chrome.runtime.getURL('newtab.html'),
          index: tab.index,
          windowId: tab.windowId,
          active: true
        });
        await chrome.tabs.remove(tab.id).catch(() => {});
      } catch (_) {
        chrome.tabs.update(tab.id, { url: chrome.runtime.getURL('newtab.html') }).catch(() => {});
      }
    }
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading') {
    const { formDirtyTabs } = await getSessionState();
    if (formDirtyTabs[tabId]) {
      delete formDirtyTabs[tabId];
      await setSessionState({ formDirtyTabs });
    }
  }

  if (changeInfo.url || changeInfo.status === 'complete') {
    handlePotentialDuplicate(tab);
  }

  if (typeof changeInfo.discarded === 'boolean') {
    updateBadge();
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { tabActivity, formDirtyTabs, tabMemoryCache } = await getSessionState();
  delete tabActivity[tabId];
  delete formDirtyTabs[tabId];
  delete tabMemoryCache[tabId];
  await setSessionState({ tabActivity, formDirtyTabs, tabMemoryCache });
  await updateBadge();
});

chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (!notificationId.startsWith('ramwarn:')) return;
  const parts = notificationId.split(':');
  const tabId = Number(parts[1]);
  chrome.notifications.clear(notificationId);

  if (buttonIndex === 0 && tabId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab && !tab.active) {
        const { tabMemoryCache } = await getSessionState();
        await freezeTab(tab, tabMemoryCache[tabId]?.estimatedMB || 180);
        await updateBadge();
      } else if (tab && tab.active) {
        const allTabs = await chrome.tabs.query({ windowId: tab.windowId });
        const other = allTabs.find((t) => t.id !== tab.id);
        if (other) {
          await chrome.tabs.update(other.id, { active: true });
          await freezeTab(tab, 180);
          await updateBadge();
        }
      }
    } catch (_) {}
  } else if (buttonIndex === 1 && tabId) {
    const { tabActivity } = await getSessionState();
    tabActivity[tabId] = {
      ...(tabActivity[tabId] || { lastActiveAt: Date.now() }),
      warnedAt: Date.now() + 30 * 60 * 1000
    };
    await setSessionState({ tabActivity });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'freeze-others') {
    await freezeOtherTabs(false);
  } else if (command === 'park-others') {
    await parkOtherTabs(false);
  } else if (command === 'open-parkplatz') {
    chrome.tabs.create({ url: chrome.runtime.getURL('parkplatz.html') });
  }
});

// ---------- Messages from Content Scripts & UI ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'FORM_DIRTY' && sender.tab?.id) {
      const { formDirtyTabs } = await getSessionState();
      if (msg.dirty) {
        formDirtyTabs[sender.tab.id] = true;
      } else {
        delete formDirtyTabs[sender.tab.id];
      }
      await setSessionState({ formDirtyTabs });
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'GET_PAGE_ULTRA_STATE') {
      const settings = await getSettings();
      const whitelisted = isWhitelisted(sender.tab?.url || '', settings.whitelist);
      sendResponse({
        blockAutoplay: settings.ultraModeEnabled && settings.ultraBlockAutoplay && !whitelisted
      });
      return;
    }

    // Smart Parkplatz-Vorschlag beim Besuch einer Website
    if (msg.type === 'CHECK_PARKED_FOR_URL') {
      const settings = await getSettings();
      const pageUrl = msg.url || sender.tab?.url || '';
      if (!settings.suggestParkedOnVisit || !pageUrl || isSystemUrl(pageUrl)) {
        sendResponse({ matches: [] });
        return;
      }

      const currentHost = extractDomain(pageUrl);
      const currentBase = getBaseDomain(currentHost);
      if (!currentBase) {
        sendResponse({ matches: [] });
        return;
      }

      const { dismissedParkSuggestions } = await getSessionState();
      const dismissedUntil = dismissedParkSuggestions[currentBase] || 0;
      if (Date.now() < dismissedUntil) {
        sendResponse({ matches: [] });
        return;
      }

      const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
      const currentNorm = normalizeUrl(pageUrl, true);

      // Alle geparkten Tabs derselben Basisdomain finden (exakte aktuelle URL ggf. direkt aufräumen)
      const exactMatch = parkedTabs.find((item) => normalizeUrl(item.url, true) === currentNorm);
      const otherMatches = parkedTabs.filter((item) => {
        const itemBase = getBaseDomain(extractDomain(item.url));
        return itemBase === currentBase && normalizeUrl(item.url, true) !== currentNorm;
      });

      // Falls der Nutzer genau die geparkte URL selbst wieder eingetippt hat, aus dem Parkplatz austragen
      if (exactMatch) {
        await removeParkedByUrl(pageUrl);
      }

      sendResponse({
        domain: currentBase,
        exactRestored: !!exactMatch,
        parkAutoDeleteHours: Number(settings.parkAutoDeleteHours) || 0,
        totalMatches: otherMatches.length,
        matches: otherMatches.slice(0, 3).map((m) => ({
          id: m.id,
          title: m.title,
          url: m.url,
          favIconUrl: m.favIconUrl || '',
          parkedAt: m.parkedAt,
          keepForever: !!m.keepForever
        }))
      });
      return;
    }

    // Live-Suche im Tab-Parkplatz (z. B. beim Tippen in der Google-Suche)
    if (msg.type === 'SEARCH_PARKED_TABS') {
      const settings = await getSettings();
      if (!settings.suggestParkedOnVisit) {
        sendResponse({ matches: [], totalMatches: 0 });
        return;
      }
      const q = (msg.query || '').trim().toLowerCase();
      if (q.length < 2) {
        sendResponse({ matches: [], totalMatches: 0 });
        return;
      }
      const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
      const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
      const urlMatches = parkedTabs.filter((item) => {
        const cleanLink = formatCleanLink(item.url, 220).toLowerCase();
        return tokens.every((tok) => cleanLink.includes(tok));
      });
      const titleMatches =
        q.length >= 3
          ? parkedTabs.filter((item) => {
              if (urlMatches.includes(item)) return false;
              const title = (item.title || '').toLowerCase();
              return tokens.every((tok) => title.includes(tok));
            })
          : [];
      const matches = [...urlMatches, ...titleMatches];
      sendResponse({
        query: msg.query.trim(),
        parkAutoDeleteHours: Number(settings.parkAutoDeleteHours) || 0,
        totalMatches: matches.length,
        matches: matches.slice(0, 4).map((m) => ({
          id: m.id,
          title: m.title,
          url: m.url,
          domain: extractDomain(m.url),
          favIconUrl: m.favIconUrl || '',
          parkedAt: m.parkedAt,
          keepForever: !!m.keepForever
        }))
      });
      return;
    }

    if (msg.type === 'RESTORE_PARKED_FROM_BANNER') {
      const item = await removeParkedById(msg.id);
      if (!item) {
        sendResponse({ ok: false });
        return;
      }
      if (msg.inNewTab) {
        await chrome.tabs.create({ url: item.url, active: true });
      } else if (sender.tab?.id) {
        await chrome.tabs.update(sender.tab.id, { url: item.url });
      } else {
        await chrome.tabs.create({ url: item.url, active: true });
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'DISMISS_PARK_SUGGESTION') {
      const domain = msg.domain;
      if (domain) {
        const { dismissedParkSuggestions } = await getSessionState();
        // 10 Minuten Ruhe für diese Domain
        dismissedParkSuggestions[domain] = Date.now() + 10 * 60 * 1000;
        await setSessionState({ dismissedParkSuggestions });
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'OPEN_PARKPLATZ_FILTERED') {
      const q = msg.domain ? `?q=${encodeURIComponent(msg.domain)}` : '';
      await chrome.tabs.create({ url: `${chrome.runtime.getURL('parkplatz.html')}${q}` });
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'GET_DASHBOARD_DATA') {
      const settings = await getSettings();
      syncParkedBookmarks(settings);
      const stats = await getStats();
      const { parkedTabs = [] } = await chrome.storage.local.get('parkedTabs');
      const { tabActivity, formDirtyTabs, tabMemoryCache } = await getSessionState();
      const tabs = await chrome.tabs.query({});

      const measuredMap = { ...tabMemoryCache };
      await Promise.all(
        tabs
          .filter((t) => !t.discarded && !isSystemUrl(t.url))
          .slice(0, 25)
          .map(async (t) => {
            const m = await Promise.race([
              measureTabMemory(t.id),
              new Promise((r) => setTimeout(() => r(null), 250))
            ]);
            if (m) measuredMap[t.id] = m;
          })
      );
      await setSessionState({ tabMemoryCache: measuredMap });

      const tabList = tabs
        .filter((t) => !isSystemUrl(t.url))
        .map((t) => {
          const m = measuredMap[t.id] || null;
          return {
            id: t.id,
            title: t.title || extractDomain(t.url) || 'Tab',
            url: t.url,
            domain: extractDomain(t.url),
            favIconUrl: t.favIconUrl || '',
            active: t.active,
            pinned: t.pinned,
            audible: t.audible,
            discarded: t.discarded,
            formDirty: !!formDirtyTabs[t.id],
            whitelisted: isWhitelisted(t.url, settings.whitelist),
            estimatedMB: t.discarded ? 0 : (m?.estimatedMB || 0),
            jsHeapMB: t.discarded ? 0 : (m?.jsHeapMB || 0),
            lastActiveAt: tabActivity[t.id]?.lastActiveAt || Date.now()
          };
        })
        .sort((a, b) => b.estimatedMB - a.estimatedMB);

      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

      sendResponse({
        settings,
        stats,
        parkedCount: parkedTabs.length,
        totalTabs: tabs.length,
        frozenCount: tabs.filter((t) => t.discarded).length,
        activeTab: activeTab
          ? {
              id: activeTab.id,
              url: activeTab.url || '',
              domain: extractDomain(activeTab.url || ''),
              isSystem: isSystemUrl(activeTab.url || ''),
              whitelisted: isWhitelisted(activeTab.url || '', settings.whitelist)
            }
          : null,
        tabs: tabList
      });
      return;
    }

    if (msg.type === 'FREEZE_OTHERS') {
      const count = await freezeOtherTabs(!!msg.windowOnly);
      sendResponse({ count });
      return;
    }

    if (msg.type === 'PARK_OTHERS') {
      const count = await parkOtherTabs(!!msg.windowOnly);
      sendResponse({ count });
      return;
    }

    if (msg.type === 'FREEZE_TAB') {
      const tab = await chrome.tabs.get(msg.tabId).catch(() => null);
      const ok = tab ? await freezeTab(tab, msg.estimatedMB || 90) : false;
      await updateBadge();
      sendResponse({ ok });
      return;
    }

    if (msg.type === 'PARK_TAB') {
      const tab = await chrome.tabs.get(msg.tabId).catch(() => null);
      const ok = tab ? await parkTab(tab, 'manual', msg.estimatedMB || 110) : false;
      await updateBadge();
      sendResponse({ ok });
      return;
    }

    if (msg.type === 'TOGGLE_WHITELIST_DOMAIN') {
      const domain = sanitizeDomain(msg.domain);
      if (!domain) {
        sendResponse({ ok: false });
        return;
      }
      const settings = await getSettings();
      const exists = settings.whitelist.some((d) => sanitizeDomain(d) === domain);
      if (exists) {
        settings.whitelist = settings.whitelist.filter((d) => sanitizeDomain(d) !== domain);
      } else {
        settings.whitelist = [...settings.whitelist, domain];
      }
      await saveSettings(settings);
      sendResponse({ ok: true, whitelisted: !exists });
      return;
    }

    if (msg.type === 'TOGGLE_ULTRA_MODE') {
      const settings = await getSettings();
      settings.ultraModeEnabled = !!msg.enabled;
      await saveSettings(settings);
      sendResponse({ ok: true, ultraModeEnabled: settings.ultraModeEnabled });
      return;
    }

    if (msg.type === 'SAVE_SETTINGS') {
      const saved = await saveSettings(msg.settings);
      sendResponse({ ok: true, settings: saved });
      return;
    }

    if (msg.type === 'GET_SETTINGS') {
      const settings = await getSettings();
      sendResponse({ settings });
      return;
    }

    if (msg.type === 'CHECK_UPDATE') {
      const info = await checkForUpdate(true);
      sendResponse({ ok: true, info });
      return;
    }

    if (msg.type === 'RUN_UPDATE') {
      sendResponse(await runUpdate());
      return;
    }

    if (msg.type === 'GET_CHROME_PROFILE') {
      sendResponse(await getChromeProfile(!!msg.force));
      return;
    }

    if (msg.type === 'RESET_STATS') {
      await chrome.storage.local.set({ stats: { ...DEFAULT_STATS } });
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false });
  })();

  return true;
});
