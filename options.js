let currentSettings = null;

const $ = (id) => document.getElementById(id);
const PANE_STORAGE_KEY = 'ramguard_settings_pane';

let toastTimer = null;
function showToast(msg = 'Einstellungen gesichert') {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- macOS Settings Pane Navigation (merkt sich letzte Ansicht per HIG settings.md) ----------

const sidebarTabs = Array.from(document.querySelectorAll('.sidebar-item[data-pane]'));
const panes = Array.from(document.querySelectorAll('.settings-pane'));

function activatePane(paneId, persist = true) {
  const targetTab = sidebarTabs.find((btn) => btn.dataset.pane === paneId) || sidebarTabs[0];
  if (!targetTab) return;
  const id = targetTab.dataset.pane;

  for (const btn of sidebarTabs) {
    const isActive = btn.dataset.pane === id;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  }
  for (const pane of panes) {
    pane.classList.toggle('active', pane.id === `pane-${id}`);
  }
  if (persist) {
    try { localStorage.setItem(PANE_STORAGE_KEY, id); } catch (_) {}
  }
}

sidebarTabs.forEach((btn, idx) => {
  btn.addEventListener('click', () => activatePane(btn.dataset.pane));
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = sidebarTabs[(idx + 1) % sidebarTabs.length];
      activatePane(next.dataset.pane);
      next.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = sidebarTabs[(idx - 1 + sidebarTabs.length) % sidebarTabs.length];
      activatePane(prev.dataset.pane);
      prev.focus();
    }
  });
});

try {
  const hashPane = window.location.hash.replace(/^#/, '');
  const savedPane = localStorage.getItem(PANE_STORAGE_KEY);
  if (hashPane && sidebarTabs.some((b) => b.dataset.pane === hashPane)) {
    activatePane(hashPane, true);
  } else if (savedPane) {
    activatePane(savedPane, false);
  }
} catch (_) {}

// ---------- Settings Form Logic ----------

function cleanDomain(input) {
  let d = (input || '').trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split(':')[0];
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) ? d : '';
}

function updatePinnedRows() {
  const mode = $('pinnedMode').value;
  $('pinnedFreezeRow').classList.toggle('hidden', mode === 'ignore');
  $('pinnedParkRow').classList.toggle('hidden', mode !== 'custom_both');
}

function renderWhitelist() {
  const container = $('whitelistChips');
  container.innerHTML = '';
  const list = currentSettings.whitelist || [];

  if (list.length === 0) {
    container.innerHTML = '<small style="color:var(--label-secondary);">Noch keine Websites auf der Whitelist.</small>';
    return;
  }

  for (const domain of list) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = domain;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '×';
    btn.title = `${domain} entfernen`;
    btn.setAttribute('aria-label', `${domain} von der Whitelist entfernen`);
    btn.onclick = async () => {
      currentSettings.whitelist = currentSettings.whitelist.filter((d) => d !== domain);
      renderWhitelist();
      await saveAll('Domain entfernt');
    };

    chip.appendChild(btn);
    container.appendChild(chip);
  }
}

function populateForm(s) {
  currentSettings = { ...s, whitelist: [...(s.whitelist || [])] };

  $('freezeEnabled').checked = !!s.freezeEnabled;
  $('freezeAfterMinutes').value = s.freezeAfterMinutes;
  $('parkEnabled').checked = !!s.parkEnabled;
  $('parkAfterMinutes').value = s.parkAfterMinutes;
  $('parkAutoDeleteHours').value = String(s.parkAutoDeleteHours ?? 72);

  $('suggestParkedOnVisit').checked = s.suggestParkedOnVisit !== false;
  $('syncParkedToBookmarks').checked = s.syncParkedToBookmarks !== false;
  $('customNewTabEnabled').checked = s.customNewTabEnabled !== false;
  $('newTabTheme').value = s.newTabTheme || 'chrome';
  $('newTabLayout').value = s.newTabLayout || 'centered';
  $('chromeThemeMode').value = s.chromeThemeMode || 'system';
  $('chromeThemeUseDevice').checked = s.chromeThemeUseDevice !== false;
  $('autoUpdateCheck').checked = s.autoUpdateCheck !== false;

  $('pinnedMode').value = s.pinnedMode || 'ignore';
  $('pinnedFreezeMinutes').value = s.pinnedFreezeMinutes;
  $('pinnedParkMinutes').value = s.pinnedParkMinutes;
  updatePinnedRows();

  $('protectAudible').checked = !!s.protectAudible;
  $('protectForms').checked = !!s.protectForms;

  $('autoCloseDuplicates').checked = !!s.autoCloseDuplicates;
  $('duplicatesScope').value = s.duplicatesScope || 'all';
  $('ignoreUrlHash').checked = !!s.ignoreUrlHash;

  $('ramWarningEnabled').checked = !!s.ramWarningEnabled;
  $('ramWarningThresholdMB').value = s.ramWarningThresholdMB;

  $('ultraModeEnabled').checked = !!s.ultraModeEnabled;
  $('ultraBlockTrackers').checked = !!s.ultraBlockTrackers;
  $('ultraBlockAutoplay').checked = !!s.ultraBlockAutoplay;
  $('ultraBlockFonts').checked = !!s.ultraBlockFonts;
  $('ultraBlockMedia').checked = !!s.ultraBlockMedia;

  renderWhitelist();
}

async function saveAll(toastText = 'Gesichert') {
  const freezeMin = Math.max(1, Number($('freezeAfterMinutes').value) || 5);
  const parkMin = Math.max(2, Number($('parkAfterMinutes').value) || 30);
  const pinnedFreezeMin = Math.max(1, Number($('pinnedFreezeMinutes').value) || 30);
  const pinnedParkMin = Math.max(2, Number($('pinnedParkMinutes').value) || 120);
  const ramThresh = Math.max(80, Number($('ramWarningThresholdMB').value) || 220);

  const updated = {
    freezeEnabled: $('freezeEnabled').checked,
    freezeAfterMinutes: freezeMin,
    parkEnabled: $('parkEnabled').checked,
    parkAfterMinutes: parkMin,
    parkAutoDeleteHours: Number($('parkAutoDeleteHours').value) || 0,

    suggestParkedOnVisit: $('suggestParkedOnVisit').checked,
    syncParkedToBookmarks: $('syncParkedToBookmarks').checked,
    customNewTabEnabled: $('customNewTabEnabled').checked,
    newTabTheme: $('newTabTheme').value || 'chrome',
    newTabLayout: $('newTabLayout').value || 'centered',
    chromeThemeMode: $('chromeThemeMode').value || 'system',
    chromeThemeSeed: currentSettings.chromeThemeSeed || '',
    chromeThemeUseDevice: $('chromeThemeUseDevice').checked,
    autoUpdateCheck: $('autoUpdateCheck').checked,
    onboardingCompleted: !!currentSettings.onboardingCompleted,

    pinnedMode: $('pinnedMode').value,
    pinnedFreezeMinutes: pinnedFreezeMin,
    pinnedParkMinutes: pinnedParkMin,

    protectAudible: $('protectAudible').checked,
    protectForms: $('protectForms').checked,

    autoCloseDuplicates: $('autoCloseDuplicates').checked,
    duplicatesScope: $('duplicatesScope').value,
    ignoreUrlHash: $('ignoreUrlHash').checked,

    whitelist: currentSettings.whitelist,

    ramWarningEnabled: $('ramWarningEnabled').checked,
    ramWarningThresholdMB: ramThresh,

    ultraModeEnabled: $('ultraModeEnabled').checked,
    ultraBlockTrackers: $('ultraBlockTrackers').checked,
    ultraBlockAutoplay: $('ultraBlockAutoplay').checked,
    ultraBlockFonts: $('ultraBlockFonts').checked,
    ultraBlockMedia: $('ultraBlockMedia').checked
  };

  const resp = await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings: updated });
  if (resp?.settings) {
    currentSettings = resp.settings;
    showToast(toastText);
  }
}

async function addWhitelistDomain(raw) {
  const d = cleanDomain(raw);
  if (!d) {
    showToast('Bitte gültige Domain eingeben (z. B. youtube.com)');
    return;
  }
  if (!currentSettings.whitelist.includes(d)) {
    currentSettings.whitelist.push(d);
    renderWhitelist();
    await saveAll(`${d} hinzugefügt`);
  } else {
    showToast(`${d} ist bereits geschützt`);
  }
}

$('pinnedMode').addEventListener('change', () => {
  updatePinnedRows();
  saveAll();
});

$('btnAddWhitelist').addEventListener('click', () => {
  const input = $('whitelistInput');
  addWhitelistDomain(input.value);
  input.value = '';
  const hint = $('whitelistHint');
  if (hint) { hint.textContent = ''; hint.className = 'inline-validation'; }
});

$('whitelistInput').addEventListener('input', (e) => {
  const hint = $('whitelistHint');
  if (!hint) return;
  const raw = e.target.value.trim();
  if (!raw) {
    hint.textContent = '';
    hint.className = 'inline-validation';
    return;
  }
  const clean = cleanDomain(raw);
  if (clean) {
    hint.textContent = currentSettings?.whitelist?.includes(clean)
      ? `${clean} ist bereits auf der Whitelist`
      : `Schützt ${clean} (inkl. Subdomains)`;
    hint.className = 'inline-validation';
  } else {
    hint.textContent = 'Bitte gültige Domain eingeben (z. B. youtube.com)';
    hint.className = 'inline-validation error';
  }
});

$('whitelistInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    addWhitelistDomain(e.target.value);
    e.target.value = '';
    const hint = $('whitelistHint');
    if (hint) { hint.textContent = ''; hint.className = 'inline-validation'; }
  }
});

$('quickAddBtns').addEventListener('click', (e) => {
  const domain = e.target?.dataset?.domain;
  if (domain) addWhitelistDomain(domain);
});

document.querySelectorAll('input[type="checkbox"], input[type="number"], select').forEach((el) => {
  if (el.id === 'pinnedMode') return;
  el.addEventListener('change', () => saveAll());
});

$('btnResetStats').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'RESET_STATS' });
  showToast('Statistiken zurückgesetzt');
});

$('btnRestartOnboarding').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
});

function renderUpdateStatus(info) {
  const txt = $('updateStatusText');
  const applyBtn = $('btnApplyUpdate');
  const cur = chrome.runtime.getManifest().version;
  if (!info || !info.checkedAt) {
    txt.textContent = `Installiert: v${cur} · Bereit für Update-Prüfung`;
    applyBtn.classList.add('hidden');
    return;
  }
  const time = new Date(info.checkedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (info.ok && info.available) {
    txt.textContent = `v${info.latestVersion} verfügbar! (Installiert: v${cur})`;
    applyBtn.classList.remove('hidden');
  } else if (info.ok) {
    txt.textContent = `Installiert: v${cur} · Aktuell (geprüft um ${time})`;
    applyBtn.classList.add('hidden');
  } else {
    txt.textContent = `Installiert: v${cur} · Prüfung fehlgeschlagen`;
    applyBtn.classList.add('hidden');
  }
}

$('btnCheckUpdate').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = 'Prüfe …';
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'CHECK_UPDATE' });
    renderUpdateStatus(resp?.info);
    if (resp?.info?.available) showToast(`v${resp.info.latestVersion} verfügbar!`);
    else if (resp?.info?.ok) showToast('RAM Guard ist auf dem neuesten Stand');
    else showToast('Update-Prüfung fehlgeschlagen');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Nach Updates suchen';
  }
});

$('btnApplyUpdate').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = 'Lädt …';
  const resp = await chrome.runtime.sendMessage({ type: 'RUN_UPDATE' });
  if (resp?.ok) {
    btn.textContent = 'Lädt neu …';
    showToast(`v${resp.version} installiert`);
  } else {
    btn.disabled = false;
    btn.textContent = 'Jetzt updaten';
    showToast('Release-Seite geöffnet (install-ram-guard.bat laden)');
  }
});

(async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  if (resp?.settings) populateForm(resp.settings);
  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  renderUpdateStatus(updateInfo);
})();
