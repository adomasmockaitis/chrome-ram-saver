const $ = (id) => document.getElementById(id);

let currentStep = 1;
const TOTAL_STEPS = 5;

let selectedTheme = 'chrome';
let selectedFreeze = 5;
let selectedPark = 30;
const selectedWhitelist = new Set();

function renderStep() {
  document.querySelectorAll('.ob-step').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.step) === currentStep);
  });

  const dots = document.querySelectorAll('#obProgress .ob-dot');
  dots.forEach((dot, idx) => {
    const n = idx + 1;
    dot.classList.toggle('active', n === currentStep);
    dot.classList.toggle('done', n < currentStep);
  });

  $('stepCounter').textContent = `Schritt ${currentStep} von ${TOTAL_STEPS} · Schnelleinrichtung`;
  $('btnPrev').classList.toggle('hidden', currentStep === 1);
  $('btnSkip').classList.toggle('hidden', currentStep === TOTAL_STEPS);

  const nextBtn = $('btnNext');
  if (currentStep === TOTAL_STEPS) {
    nextBtn.textContent = 'Los geht’s';
  } else if (currentStep === TOTAL_STEPS - 1) {
    nextBtn.textContent = 'Speichern & Abschließen';
  } else {
    nextBtn.textContent = 'Weiter';
  }
}

// Schritt 1: Design-Auswahl
document.querySelectorAll('#themeChoices .choice-card').forEach((card) => {
  card.addEventListener('click', () => {
    selectedTheme = card.dataset.theme === 'apple' ? 'apple' : 'chrome';
    document.querySelectorAll('#themeChoices .choice-card').forEach((c) => {
      c.setAttribute('aria-checked', String(c === card));
    });
  });
});

// Schritt 2: Spar-Profil
document.querySelectorAll('#profileChoices .choice-card').forEach((card) => {
  card.addEventListener('click', () => {
    selectedFreeze = Number(card.dataset.freeze) || 5;
    selectedPark = Number(card.dataset.park) || 30;
    document.querySelectorAll('#profileChoices .choice-card').forEach((c) => {
      c.setAttribute('aria-checked', String(c === card));
    });
  });
});

// Schritt 3: Whitelist-Chips
function addWlDomain(raw) {
  let d = (raw || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split(':')[0];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return '';
  selectedWhitelist.add(d);
  return d;
}

$('obWhitelistChips').addEventListener('click', (e) => {
  const btn = e.target.closest?.('.wl-chip-btn[data-domain]');
  if (!btn) return;
  const domain = btn.dataset.domain;
  if (selectedWhitelist.has(domain)) {
    selectedWhitelist.delete(domain);
    btn.setAttribute('aria-pressed', 'false');
  } else {
    selectedWhitelist.add(domain);
    btn.setAttribute('aria-pressed', 'true');
  }
});

$('obAddCustomWl').addEventListener('click', () => {
  const inp = $('obCustomWhitelist');
  const added = addWlDomain(inp.value);
  if (!added) return;
  inp.value = '';
  const existing = document.querySelector(`#obWhitelistChips .wl-chip-btn[data-domain="${added}"]`);
  if (existing) {
    existing.setAttribute('aria-pressed', 'true');
    return;
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'wl-chip-btn';
  btn.dataset.domain = added;
  btn.setAttribute('aria-pressed', 'true');
  btn.textContent = added;
  $('obWhitelistChips').appendChild(btn);
});

$('obCustomWhitelist').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('obAddCustomWl').click();
  }
});

async function saveOnboardingSettings(markComplete = true) {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  const base = resp?.settings || {};

  // Bestehende Whitelist nicht überschreiben, sondern sinnvoll vereinen
  const mergedWl = Array.from(new Set([...(base.whitelist || []), ...selectedWhitelist]));

  const nextSettings = {
    ...base,
    freezeAfterMinutes: selectedFreeze,
    parkAfterMinutes: selectedPark,
    parkAutoDeleteHours: Number($('obParkAutoDelete').value ?? 72),
    customNewTabEnabled: $('obCustomNewTab').checked,
    newTabTheme: selectedTheme,
    newTabLayout: selectedTheme === 'chrome' ? 'centered' : (base.newTabLayout || 'centered'),
    chromeThemeUseDevice: $('obUseDeviceColors').checked,
    protectAudible: $('obProtectAudible').checked,
    protectForms: $('obProtectForms').checked,
    pinnedMode: $('obPinnedMode').value || 'ignore',
    whitelist: mergedWl,
    ultraModeEnabled: $('obUltraMode').checked,
    autoUpdateCheck: $('obAutoUpdate').checked,
    onboardingCompleted: markComplete
  };

  await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings: nextSettings });
  return nextSettings;
}

function finishOnboarding(settings) {
  if (settings?.customNewTabEnabled !== false) {
    window.location.href = chrome.runtime.getURL('newtab.html');
  } else {
    window.location.href = chrome.runtime.getURL('options.html');
  }
}

$('btnPrev').addEventListener('click', () => {
  if (currentStep > 1) {
    currentStep--;
    renderStep();
  }
});

$('btnNext').addEventListener('click', async () => {
  if (currentStep < TOTAL_STEPS - 1) {
    currentStep++;
    renderStep();
    return;
  }
  if (currentStep === TOTAL_STEPS - 1) {
    await saveOnboardingSettings(true);
    const themeName = selectedTheme === 'chrome' ? 'Chrome-1:1-Look' : 'Apple Liquid Glass';
    $('obSummaryText').textContent = `Aktiv: ${themeName} · Einfrieren nach ${selectedFreeze} Min., Parken nach ${selectedPark} Min.`;
    currentStep = TOTAL_STEPS;
    renderStep();
    return;
  }
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  finishOnboarding(resp?.settings);
});

$('btnSkip').addEventListener('click', async () => {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  const base = resp?.settings || {};
  const saved = await chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    settings: { ...base, onboardingCompleted: true }
  });
  finishOnboarding(saved?.settings || base);
});

// Vorbelegen falls Assistent später erneut aus den Einstellungen gestartet wurde
(async () => {
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
    const s = resp?.settings;
    if (s) {
      selectedTheme = s.newTabTheme === 'apple' ? 'apple' : 'chrome';
      document.querySelectorAll('#themeChoices .choice-card').forEach((c) => {
        c.setAttribute('aria-checked', String(c.dataset.theme === selectedTheme));
      });
      $('obCustomNewTab').checked = s.customNewTabEnabled !== false;
      $('obUseDeviceColors').checked = s.chromeThemeUseDevice !== false;
      $('obParkAutoDelete').value = String(s.parkAutoDeleteHours ?? 72);
      $('obProtectAudible').checked = s.protectAudible !== false;
      $('obProtectForms').checked = s.protectForms !== false;
      $('obPinnedMode').value = s.pinnedMode || 'ignore';
      $('obUltraMode').checked = !!s.ultraModeEnabled;
      $('obAutoUpdate').checked = s.autoUpdateCheck !== false;
      (s.whitelist || []).forEach((d) => {
        selectedWhitelist.add(d);
        const btn = document.querySelector(`#obWhitelistChips .wl-chip-btn[data-domain="${d}"]`);
        if (btn) btn.setAttribute('aria-pressed', 'true');
      });
    }
  } catch (_) {}
  renderStep();
})();
