let currentData = null;

function formatMB(mb) {
  if (!mb || mb <= 0) return '0 MB';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

function showStatus(text) {
  const bar = document.getElementById('statusBar');
  bar.textContent = text;
  setTimeout(() => {
    if (bar.textContent === text) bar.textContent = '';
  }, 2800);
}

function renderDashboard(data) {
  currentData = data;
  const { settings, stats, parkedCount, totalTabs, frozenCount, activeTab, tabs } = data;

  document.getElementById('statOpen').textContent = totalTabs;
  document.getElementById('statFrozen').textContent = frozenCount;
  document.getElementById('statSaved').textContent = formatMB(stats.estimatedSavedMB);
  document.getElementById('parkedCountBadge').textContent = parkedCount;
  document.getElementById('dupStat').textContent = `${stats.totalDuplicatesClosed} Duplikate entfernt`;

  // Whitelist-Reihe für aktuellen Tab
  const domainEl = document.getElementById('currentDomain');
  const statusEl = document.getElementById('whitelistStatus');
  const wlBtn = document.getElementById('btnToggleWhitelist');

  if (activeTab && !activeTab.isSystem && activeTab.domain) {
    domainEl.textContent = activeTab.domain;
    wlBtn.disabled = false;
    if (activeTab.whitelisted) {
      statusEl.textContent = 'Auf Whitelist (geschützt)';
      wlBtn.textContent = '✓ Geschützt';
      wlBtn.classList.add('active');
    } else {
      statusEl.textContent = 'Wird automatisch verwaltet';
      wlBtn.textContent = '+ Whitelist';
      wlBtn.classList.remove('active');
    }
  } else {
    domainEl.textContent = 'Systemseite';
    statusEl.textContent = 'Automatisch geschützt';
    wlBtn.textContent = 'System';
    wlBtn.disabled = true;
    wlBtn.classList.remove('active');
  }

  // Ultra-Sparmodus
  const ultraToggle = document.getElementById('toggleUltra');
  ultraToggle.checked = !!settings.ultraModeEnabled;
  const ultraDesc = document.getElementById('ultraDesc');
  if (settings.ultraModeEnabled) {
    const activeParts = [];
    if (settings.ultraBlockTrackers) activeParts.push('Tracker');
    if (settings.ultraBlockAutoplay) activeParts.push('Autoplay');
    if (settings.ultraBlockFonts) activeParts.push('Fonts');
    if (settings.ultraBlockMedia) activeParts.push('Medien');
    ultraDesc.textContent = `Aktiv: ${activeParts.join(', ') || 'Keine Module'}`;
  } else {
    ultraDesc.textContent = 'Aus (Details in den Einstellungen)';
  }

  // Tab-Liste
  const listEl = document.getElementById('tabList');
  listEl.innerHTML = '';

  if (!tabs || tabs.length === 0) {
    listEl.innerHTML = '<div class="empty">Keine Web-Tabs offen.</div>';
    return;
  }

  for (const tab of tabs) {
    const isHeavy = !tab.discarded && tab.estimatedMB >= settings.ramWarningThresholdMB && !(tab.pinned && settings.pinnedMode === 'ignore');

    const item = document.createElement('div');
    item.className = `tab-item${isHeavy ? ' heavy' : ''}${tab.discarded ? ' frozen' : ''}`;

    const fav = document.createElement('img');
    fav.className = 'tab-fav';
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
      badges.appendChild(makeTag('❄ Eingefroren (0 MB)', 'frozen'));
    } else if (tab.estimatedMB > 0) {
      const cls = isHeavy ? 'ram-high' : (tab.estimatedMB >= 130 ? 'ram-med' : 'ram-low');
      const heapStr = tab.jsHeapMB > 0 ? ` · JS ${tab.jsHeapMB} MB` : '';
      badges.appendChild(makeTag(`~${tab.estimatedMB} MB${heapStr}`, cls));
    } else {
      badges.appendChild(makeTag('Aktiv', ''));
    }

    if (tab.pinned) badges.appendChild(makeTag('📌 Angepinnt', 'pin'));
    if (tab.audible) badges.appendChild(makeTag('🔊 Audio', ''));
    if (tab.formDirty) badges.appendChild(makeTag('✎ Eingabe geschützt', 'form'));
    if (tab.whitelisted) badges.appendChild(makeTag('★ Whitelist', ''));

    meta.appendChild(title);
    meta.appendChild(badges);

    const btns = document.createElement('div');
    btns.className = 'tab-btns';

    if (!tab.active && !tab.discarded) {
      const freezeBtn = document.createElement('button');
      freezeBtn.className = 'mini-btn';
      freezeBtn.textContent = '❄';
      freezeBtn.title = 'Diesen Tab einfrieren';
      freezeBtn.onclick = async () => {
        await chrome.runtime.sendMessage({ type: 'FREEZE_TAB', tabId: tab.id, estimatedMB: tab.estimatedMB });
        showStatus('Tab eingefroren!');
        loadDashboard();
      };
      btns.appendChild(freezeBtn);
    }

    if (!tab.active) {
      const parkBtn = document.createElement('button');
      parkBtn.className = 'mini-btn';
      parkBtn.textContent = '📦';
      parkBtn.title = 'Diesen Tab in den Parkplatz verschieben';
      parkBtn.onclick = async () => {
        await chrome.runtime.sendMessage({ type: 'PARK_TAB', tabId: tab.id, estimatedMB: tab.estimatedMB });
        showStatus('Tab geparkt (0 RAM)!');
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
  showStatus(`${resp?.count || 0} Tab(s) eingefroren!`);
  loadDashboard();
});

document.getElementById('btnParkOthers').addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'PARK_OTHERS', windowOnly: false });
  showStatus(`${resp?.count || 0} Tab(s) in den Parkplatz verschoben!`);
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
  showStatus(enabled ? 'Ultra-Sparmodus aktiviert!' : 'Ultra-Sparmodus deaktiviert (Tabs ggf. neu laden)');
  loadDashboard();
});

document.getElementById('btnParkplatz').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('parkplatz.html') });
});

document.getElementById('btnOptions').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

loadDashboard();
