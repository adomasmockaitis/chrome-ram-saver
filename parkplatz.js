let parkedTabs = [];
let parkAutoDeleteHours = 72;

const $ = (id) => document.getElementById(id);

function formatExpiryLabel(item) {
  if (item.keepForever) return { text: '★ Gemerkt · läuft nicht ab', cls: 'kept' };
  if (!parkAutoDeleteHours || parkAutoDeleteHours <= 0) return null;
  const expiresAt = (item.parkedAt || Date.now()) + parkAutoDeleteHours * 3600 * 1000;
  const remainMs = expiresAt - Date.now();
  if (remainMs <= 0) return { text: 'Wird gleich gelöscht', cls: 'soon' };
  const remainMin = Math.ceil(remainMs / 60000);
  if (remainMin < 60) return { text: `Wird in ${remainMin} Min. gelöscht`, cls: 'soon' };
  const remainHrs = Math.floor(remainMin / 60);
  if (remainHrs < 24) {
    return { text: `Wird in ${remainHrs} Std. gelöscht`, cls: remainHrs <= 6 ? 'soon' : '' };
  }
  const days = Math.floor(remainHrs / 24);
  const hrs = remainHrs % 24;
  return {
    text: hrs > 0 ? `Wird in ${days} Tg. ${hrs} Std. gelöscht` : `Wird in ${days} Tg. gelöscht`,
    cls: ''
  };
}

let toastTimer = null;
function showToast(msg, onUndo = null) {
  const t = $('toast');
  t.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = msg;
  t.appendChild(span);

  if (typeof onUndo === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = 'Rückgängig';
    btn.onclick = async () => {
      clearTimeout(toastTimer);
      t.classList.remove('show');
      await onUndo();
    };
    t.appendChild(btn);
  }

  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), onUndo ? 5000 : 2200);
}

function formatDate(ts) {
  try {
    return new Date(ts).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

async function saveParked(list) {
  parkedTabs = list;
  await chrome.storage.local.set({ parkedTabs });
  render();
}

async function restoreItem(item, removeFromList = true) {
  await chrome.tabs.create({ url: item.url, active: false });
  if (removeFromList) {
    await saveParked(parkedTabs.filter((x) => x.id !== item.id));
    showToast('Tab aus Parkplatz geholt');
  } else {
    showToast('Im Hintergrund geöffnet (behalten)');
  }
}

function render() {
  const q = ($('searchInput').value || '').trim().toLowerCase();
  const filtered = parkedTabs.filter(
    (item) =>
      !q ||
      (item.title || '').toLowerCase().includes(q) ||
      (item.url || '').toLowerCase().includes(q)
  );

  $('countLabel').textContent = parkedTabs.length;
  const listEl = $('parkedList');
  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const isEmpty = parkedTabs.length === 0;
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `
      <h3>${isEmpty ? 'Tab-Parkplatz ist leer' : 'Keine Treffer für diese Suche'}</h3>
      <p>${isEmpty
        ? 'Lange inaktive Tabs landen hier automatisch (Stufe 2) – oder per Klick auf „Alle parken“ im Popup.'
        : 'Prüfe den Suchbegriff oder setze den Filter zurück, um alle geparkten Tabs anzuzeigen.'}</p>
      <div class="empty-actions"></div>
    `;
    const actionsWrap = empty.querySelector('.empty-actions');
    if (isEmpty) {
      const optLink = document.createElement('a');
      optLink.className = 'btn btn-tinted btn-sm';
      optLink.href = 'options.html';
      optLink.textContent = 'Park-Timer konfigurieren';
      actionsWrap.appendChild(optLink);
    } else {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-tinted btn-sm';
      clearBtn.textContent = 'Suche zurücksetzen';
      clearBtn.onclick = () => {
        $('searchInput').value = '';
        render();
        $('searchInput').focus();
      };
      actionsWrap.appendChild(clearBtn);
    }
    listEl.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement('div');
    row.className = 'parked-item';
    row.setAttribute('role', 'listitem');

    const fav = document.createElement('img');
    fav.src = item.favIconUrl || 'icons/icon16.png';
    fav.alt = '';
    fav.onerror = () => { fav.src = 'icons/icon16.png'; };

    const info = document.createElement('div');
    info.className = 'parked-info';

    const title = document.createElement('a');
    title.className = 'parked-title';
    title.href = item.url;
    title.textContent = item.title || item.url;
    title.title = item.url;
    title.onclick = (e) => {
      e.preventDefault();
      restoreItem(item, true);
    };

    const meta = document.createElement('div');
    meta.className = 'parked-meta';

    const domSpan = document.createElement('span');
    domSpan.textContent = getDomain(item.url);

    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatDate(item.parkedAt);

    const reasonSpan = document.createElement('span');
    reasonSpan.className = `badge-reason${item.reason === 'manual' ? ' manual' : ''}`;
    reasonSpan.textContent = item.reason === 'manual' ? 'Manuell' : 'Auto-Timer';

    meta.appendChild(domSpan);
    meta.appendChild(timeSpan);
    meta.appendChild(reasonSpan);

    const exp = formatExpiryLabel(item);
    if (exp) {
      const expSpan = document.createElement('span');
      expSpan.className = `badge-expiry${exp.cls ? ' ' + exp.cls : ''}`;
      expSpan.textContent = exp.text;
      meta.appendChild(expSpan);
    }

    info.appendChild(title);
    info.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'parked-actions';

    const btnStar = document.createElement('button');
    btnStar.type = 'button';
    btnStar.className = `btn btn-sm btn-keep-pin${item.keepForever ? ' active' : ''}`;
    btnStar.textContent = item.keepForever ? '★ Gemerkt' : '☆ Merken';
    btnStar.setAttribute('aria-pressed', String(!!item.keepForever));
    btnStar.title = item.keepForever
      ? 'Automatische Löschung wieder aktivieren'
      : 'Merken – wird niemals automatisch gelöscht';
    btnStar.onclick = async () => {
      const next = parkedTabs.map((x) =>
        x.id === item.id ? { ...x, keepForever: !x.keepForever } : x
      );
      await saveParked(next);
      showToast(!item.keepForever ? 'Gemerkt – wird nicht automatisch gelöscht' : 'Merk-Schutz entfernt');
    };

    // HIG buttons.md: Subtle tinted row action (elevates to solid accent on hover) so only 1 prominent button leads the page
    const btnOpen = document.createElement('button');
    btnOpen.type = 'button';
    btnOpen.className = 'btn btn-tinted btn-sm';
    btnOpen.textContent = 'Öffnen';
    btnOpen.onclick = () => restoreItem(item, true);

    const btnKeep = document.createElement('button');
    btnKeep.type = 'button';
    btnKeep.className = 'btn btn-sm';
    btnKeep.textContent = 'Behalten';
    btnKeep.title = 'Öffnen, aber im Parkplatz behalten';
    btnKeep.onclick = () => restoreItem(item, false);

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn btn-danger btn-sm btn-icon';
    btnDel.textContent = '✕';
    btnDel.title = 'Aus Parkplatz löschen';
    btnDel.setAttribute('aria-label', `${item.title || item.url} aus Parkplatz löschen`);
    btnDel.onclick = async () => {
      const snapshot = [...parkedTabs];
      await saveParked(parkedTabs.filter((x) => x.id !== item.id));
      showToast('Eintrag gelöscht', async () => {
        await saveParked(snapshot);
        showToast('Wiederhergestellt');
      });
    };

    actions.appendChild(btnStar);
    actions.appendChild(btnOpen);
    actions.appendChild(btnKeep);
    actions.appendChild(btnDel);

    row.appendChild(fav);
    row.appendChild(info);
    row.appendChild(actions);
    listEl.appendChild(row);
  }
}

$('searchInput').addEventListener('input', render);

// macOS / Desktop Konvention (settings.md): Strg+, / Cmd+, öffnet Einstellungen
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === ',') {
    e.preventDefault();
    window.location.href = 'options.html';
  }
});

// Tastatur-Aktivierung für Import-Label
const importLabel = $('importFile')?.closest('label');
if (importLabel) {
  importLabel.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $('importFile').click();
    }
  });
}

$('btnRestoreAll').addEventListener('click', async () => {
  if (parkedTabs.length === 0) return;
  if (parkedTabs.length > 15 && !confirm(`Wirklich alle ${parkedTabs.length} Tabs wieder öffnen? Das verbraucht wieder entsprechend RAM.`)) {
    return;
  }
  const toOpen = [...parkedTabs];
  for (const item of toOpen) {
    await chrome.tabs.create({ url: item.url, active: false });
  }
  await saveParked([]);
  showToast(`${toOpen.length} Tab(s) wiederhergestellt`);
});

$('btnClearAll').addEventListener('click', async () => {
  if (parkedTabs.length === 0) return;
  const snapshot = [...parkedTabs];
  await saveParked([]);
  showToast(`${snapshot.length} geparkte Tab(s) entfernt`, async () => {
    await saveParked(snapshot);
    showToast('Parkplatz wiederhergestellt');
  });
});

$('btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(parkedTabs, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ram-guard-parkplatz-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error('Invalid');
    const valid = parsed.filter((x) => x && typeof x.url === 'string' && /^https?:\/\//i.test(x.url));
    const merged = [
      ...valid.map((x) => ({
        id: x.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: x.title || x.url,
        url: x.url,
        favIconUrl: x.favIconUrl || '',
        parkedAt: x.parkedAt || Date.now(),
        reason: x.reason || 'manual',
        keepForever: !!x.keepForever
      })),
      ...parkedTabs
    ];
    await saveParked(merged.slice(0, 500));
    showToast(`${valid.length} Tab(s) importiert`);
  } catch {
    showToast('Ungültige JSON-Datei');
  }
  e.target.value = '';
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.parkedTabs) {
    parkedTabs = changes.parkedTabs.newValue || [];
    render();
  }
  if (area === 'local' && changes.settings) {
    parkAutoDeleteHours = Number(changes.settings.newValue?.parkAutoDeleteHours ?? 72);
    render();
  }
});

(async () => {
  const params = new URLSearchParams(window.location.search);
  const qParam = params.get('q');
  if (qParam) $('searchInput').value = qParam;

  const data = await chrome.storage.local.get(['parkedTabs', 'settings']);
  parkedTabs = data.parkedTabs || [];
  parkAutoDeleteHours = Number(data.settings?.parkAutoDeleteHours ?? 72);
  render();
})();
