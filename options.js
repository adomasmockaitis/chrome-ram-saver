let currentSettings = null;

const $ = (id) => document.getElementById(id);

let toastTimer = null;
function showToast(msg = 'Einstellungen gesichert') {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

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
    btn.textContent = '×';
    btn.title = `${domain} entfernen`;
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
  $('newTabLayout').value = s.newTabLayout || 'top-left';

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

async function saveAll(toastText = 'Einstellungen gesichert') {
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
    newTabLayout: $('newTabLayout').value || 'top-left',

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

$('btnSave').addEventListener('click', () => saveAll());
$('btnSaveTop').addEventListener('click', () => saveAll());

document.querySelectorAll('input[type="checkbox"], input[type="number"], select').forEach((el) => {
  if (el.id === 'pinnedMode') return;
  el.addEventListener('change', () => saveAll());
});

$('btnResetStats').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'RESET_STATS' });
  showToast('Statistiken zurückgesetzt');
});

(async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  if (resp?.settings) populateForm(resp.settings);
})();
