let currentData = null;

const SNOWFLAKE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"/></svg>';
const ARCHIVE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>';

function formatMB(mb) {
  if (!mb || mb <= 0) return '0 MB';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

let toastTimer = null;
function showStatus(text) {
  const el = document.getElementById('statusToast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function renderDashboard(data) {
  currentData = data;
  const { settings, stats, parkedCount, totalTabs, frozenCount, activeTab, tabs } = data;

  document.getElementById('statOpen').textContent = totalTabs;
  document.getElementById('statFrozen').textContent = frozenCount;
  document.getElementById('statSaved').textContent = formatMB(stats.estimatedSavedMB);
  document.getElementById('parkedCountBadge').textContent = parkedCount;
  document.getElementById('btnParkplatz').setAttribute('aria-label', `Tab-Parkplatz öffnen (${parkedCount} geparkte Tabs)`);
  document.getElementById('dupStat').textContent = `${stats.totalDuplicatesClosed} Duplikate`;

  const domainEl = document.getElementById('currentDomain');
  const statusEl = document.getElementById('whitelistStatus');
  const wlBtn = document.getElementById('btnToggleWhitelist');

  if (activeTab && !activeTab.isSystem && activeTab.domain) {
    domainEl.textContent = activeTab.domain;
    wlBtn.disabled = false;
    if (activeTab.whitelisted) {
      statusEl.textContent = 'Auf Whitelist geschützt';
      wlBtn.textContent = '✓ Geschützt';
      wlBtn.classList.add('active');
      wlBtn.setAttribute('aria-pressed', 'true');
    } else {
      statusEl.textContent = 'Automatisch verwaltet';
      wlBtn.textContent = '+ Whitelist';
      wlBtn.classList.remove('active');
      wlBtn.setAttribute('aria-pressed', 'false');
    }
  } else {
    domainEl.textContent = 'Systemseite';
    statusEl.textContent = 'Automatisch geschützt';
    wlBtn.textContent = 'System';
    wlBtn.disabled = true;
    wlBtn.classList.remove('active');
    wlBtn.setAttribute('aria-pressed', 'false');
  }

  const ultraToggle = document.getElementById('toggleUltra');
  ultraToggle.checked = !!settings.ultraModeEnabled;
  const ultraDesc = document.getElementById('ultraDesc');
  if (settings.ultraModeEnabled) {
    const activeParts = [];
    if (settings.ultraBlockTrackers) activeParts.push('Tracker');
    if (settings.ultraBlockAutoplay) activeParts.push('Autoplay');
    if (settings.ultraBlockFonts) activeParts.push('Fonts');
    if (settings.ultraBlockMedia) activeParts.push('Medien');
    ultraDesc.textContent = `Aktiv: ${activeParts.join(' · ') || 'Keine Module'}`;
  } else {
    ultraDesc.textContent = 'Aus – Details in den Einstellungen';
  }

  const listEl = document.getElementById('tabList');
  listEl.innerHTML = '';

  if (!tabs || tabs.length === 0) {
    listEl.innerHTML = '<div class="empty">Keine Web-Tabs geöffnet.</div>';
    return;
  }

  for (const tab of tabs) {
    const isHeavy =
      !tab.discarded &&
      tab.estimatedMB >= settings.ramWarningThresholdMB &&
      !(tab.pinned && settings.pinnedMode === 'ignore');

    const item = document.createElement('div');
    item.className = `tab-item${isHeavy ? ' heavy' : ''}${tab.discarded ? ' frozen' : ''}`;
    item.setAttribute('role', 'listitem');

    const fav = document.createElement('img');
    fav.className = 'tab-fav';
    fav.alt = '';
    fav.src = tab.favIconUrl || 'icons/icon16.png';
    fav.onerror = () => { fav.src = 'icons/icon16.png'; };

    const meta = document.createElement('div');
    meta.className = 'tab-meta';

    const title = document.createElement('div');
    title.className = 'tab-title';
    title.textContent = tab.title;
    title.title = `${tab.title}\n${tab.url}`;

    const badges = document.createElement('div');
    badges.className = 'tab-badges';

    if (tab.discarded) {
      badges.appendChild(makeTag('Eingefroren · 0 MB', 'frozen'));
    } else if (tab.estimatedMB > 0) {
      const cls = isHeavy ? 'ram-high' : (tab.estimatedMB >= 130 ? 'ram-med' : 'ram-low');
      const heapStr = tab.jsHeapMB > 0 ? ` · JS ${tab.jsHeapMB} MB` : '';
      const prefix = isHeavy ? '⚠ ' : '';
      badges.appendChild(makeTag(`${prefix}~${tab.estimatedMB} MB${heapStr}`, cls));
    } else {
      badges.appendChild(makeTag('Aktiv', ''));
    }

    if (tab.pinned) badges.appendChild(makeTag('Angepinnt', 'pin'));
    if (tab.audible) badges.appendChild(makeTag('Audio', ''));
    if (tab.formDirty) badges.appendChild(makeTag('Eingabe', 'form'));
    if (tab.whitelisted) badges.appendChild(makeTag('Whitelist', ''));

    meta.appendChild(title);
    meta.appendChild(badges);

    const btns = document.createElement('div');
    btns.className = 'tab-btns';

    if (!tab.active && !tab.discarded) {
      const freezeBtn = document.createElement('button');
      freezeBtn.type = 'button';
      freezeBtn.className = 'mini-btn';
      freezeBtn.innerHTML = SNOWFLAKE_SVG;
      freezeBtn.title = 'Diesen Tab einfrieren';
      freezeBtn.setAttribute('aria-label', `Tab „${tab.title}“ einfrieren`);
      freezeBtn.onclick = async () => {
        await chrome.runtime.sendMessage({ type: 'FREEZE_TAB', tabId: tab.id, estimatedMB: tab.estimatedMB });
        showStatus('Tab eingefroren');
        loadDashboard();
      };
      btns.appendChild(freezeBtn);
    }

    if (!tab.active) {
      const parkBtn = document.createElement('button');
      parkBtn.type = 'button';
      parkBtn.className = 'mini-btn';
      parkBtn.innerHTML = ARCHIVE_SVG;
      parkBtn.title = 'Diesen Tab in den Parkplatz verschieben';
      parkBtn.setAttribute('aria-label', `Tab „${tab.title}“ parken`);
      parkBtn.onclick = async () => {
        await chrome.runtime.sendMessage({ type: 'PARK_TAB', tabId: tab.id, estimatedMB: tab.estimatedMB });
        showStatus('Tab geparkt (0 RAM)');
        loadDashboard();
      };
      btns.appendChild(parkBtn);
    }

    item.appendChild(fav);
    item.appendChild(meta);
    item.appendChild(btns);
    listEl.appendChild(item);
  }
}

function makeTag(text, extraClass) {
  const span = document.createElement('span');
  span.className = `tag ${extraClass}`.trim();
  span.textContent = text;
  return span;
}

async function loadDashboard() {
  const data = await chrome.runtime.sendMessage({ type: 'GET_DASHBOARD_DATA' });
  if (data) renderDashboard(data);
}

document.getElementById('btnFreezeOthers').addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'FREEZE_OTHERS', windowOnly: false });
  showStatus(`${resp?.count || 0} Tab(s) eingefroren`);
  loadDashboard();
});

document.getElementById('btnParkOthers').addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'PARK_OTHERS', windowOnly: false });
  showStatus(`${resp?.count || 0} Tab(s) geparkt`);
  loadDashboard();
});

document.getElementById('btnToggleWhitelist').addEventListener('click', async () => {
  if (!currentData?.activeTab?.domain) return;
  const resp = await chrome.runtime.sendMessage({
    type: 'TOGGLE_WHITELIST_DOMAIN',
    domain: currentData.activeTab.domain
  });
  showStatus(resp?.whitelisted ? 'Zur Whitelist hinzugefügt' : 'Von Whitelist entfernt');
  loadDashboard();
});

document.getElementById('toggleUltra').addEventListener('change', async (e) => {
  const enabled = e.target.checked;
  await chrome.runtime.sendMessage({ type: 'TOGGLE_ULTRA_MODE', enabled });
  showStatus(enabled ? 'Ultra-Sparmodus aktiviert' : 'Ultra-Sparmodus aus (F5 für offene Tabs)');
  loadDashboard();
});

document.getElementById('btnParkplatz').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('parkplatz.html') });
});

document.getElementById('btnOptions').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

loadDashboard();

// ---------- Update-Karte (täglicher GitHub-Check, 1-Klick-Update via Native Messaging) ----------

function cmpVersion(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

async function renderUpdateCard() {
  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  const current = chrome.runtime.getManifest().version;
  const card = document.getElementById('updateCard');
  const available = updateInfo?.latestVersion && cmpVersion(updateInfo.latestVersion, current) > 0;
  card.classList.toggle('hidden', !available);
  document.querySelector('.popup').classList.toggle('has-update', !!available);
  if (available) {
    document.getElementById('updateTitle').textContent = `Update v${updateInfo.latestVersion} verfügbar`;
    document.getElementById('updateSub').textContent = `Installiert: v${current}`;
  }
}

document.getElementById('btnRunUpdate').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = 'Lädt …';
  const resp = await chrome.runtime.sendMessage({ type: 'RUN_UPDATE' });
  if (resp?.ok) {
    btn.textContent = 'Neu laden …';
    showStatus(`v${resp.version} installiert – lädt neu`);
  } else {
    btn.disabled = false;
    btn.textContent = 'Jetzt updaten';
    showStatus('Release-Seite geöffnet (install-ram-guard.bat laden)');
  }
});

renderUpdateCard();
