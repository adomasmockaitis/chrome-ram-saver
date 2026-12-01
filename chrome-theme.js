// RAM Guard – Chrome-Theme-Engine (leitet die Farben des Neuen Tabs aus Chromes Theme-Farbe ab)
(function (root) {
  const CACHE_KEY = 'ramguard-theme-cache';

  // 15 Chrome-ähnliche Farbpaletten (wie im Chrome-"Anpassen"-Panel) + eigene Farbe
  const PALETTE = [
    '#0B4AA8', '#5F6368', '#2B4F8C', '#46506E',
    '#3C5A5B', '#00695C', '#2E7D32', '#556B4E',
    '#B59B00', '#C25E00', '#8D6E55', '#B02A4A',
    '#8A6A6A', '#9C3E91', '#6B4FBB'
  ];

  const TOKEN_KEYS = [
    '--bg', '--card', '--card-hover', '--omni-bg', '--omni-border', '--omni-row-hover', '--omni-indicator',
    '--omni-selection-bg', '--omni-link', '--omni-pill-border', '--omni-pill-hover', '--fill', '--fill-hover',
    '--sep', '--label', '--secondary', '--blue', '--blue-hover', '--blue-text', '--blue-soft', '--focus-ring'
  ];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  // Chrome speichert Farben als vorzeichenbehaftete 32-Bit-ARGB-Integer (z. B. -12303292) -> #RRGGBB
  function argbToHex(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    const u = n >>> 0;
    return rgbToHex((u >> 16) & 255, (u >> 8) & 255, u & 255);
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    const d = max - min;
    if (d > 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, s, l];
  }

  function hslToHex(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  // Passt die Helligkeit an, bis der Kontrast zu allen Hintergruenden >= 4.7:1 ist (dir: -1 dunkler, +1 heller)
  function fitLightness(h, s, startL, backgrounds, dir) {
    let l = startL;
    for (let i = 0; i < 60; i++) {
      const hex = hslToHex(h, s, l);
      if (backgrounds.every((bg) => contrast(hex, bg) >= 4.7)) return hex;
      l = clamp(l + dir * 0.01, 0, 1);
    }
    return hslToHex(h, s, l);
  }

  function luminance(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }

  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function rgba(hex, a) {
    const c = hexToRgb(hex) || [0, 0, 0];
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  }

  // scheme: 'light' | 'dark'; seed: '#RRGGBB' oder '' (Chrome-Standard-Grau)
  function buildTokens(seed, scheme) {
    const dark = scheme === 'dark';
    const rgb = hexToRgb(seed);

    if (!rgb) {
      return dark
        ? {
            '--bg': '#202124', '--card': '#292A2D', '--card-hover': '#313236', '--omni-bg': '#2B2D30',
            '--omni-border': 'rgba(255, 255, 255, 0.08)', '--omni-row-hover': 'rgba(255, 255, 255, 0.09)',
            '--omni-indicator': '#A8C7FA', '--omni-selection-bg': '#4C6B9E', '--omni-link': '#8AB4F8',
            '--omni-pill-border': 'rgba(255, 255, 255, 0.24)', '--omni-pill-hover': 'rgba(255, 255, 255, 0.1)',
            '--fill': 'rgba(255, 255, 255, 0.09)', '--fill-hover': 'rgba(255, 255, 255, 0.16)',
            '--sep': 'rgba(255, 255, 255, 0.1)', '--label': '#E8EAED', '--secondary': '#A8ADB4',
            '--blue': '#0B57D0', '--blue-hover': '#0A4DB8', '--blue-text': '#8AB4F8',
            '--blue-soft': 'rgba(138, 180, 248, 0.16)', '--focus-ring': 'rgba(168, 199, 250, 0.72)'
          }
        : {
            '--bg': '#FFFFFF', '--card': '#F1F3F4', '--card-hover': '#E8EAED', '--omni-bg': '#FFFFFF',
            '--omni-border': 'rgba(0, 0, 0, 0.1)', '--omni-row-hover': 'rgba(0, 0, 0, 0.06)',
            '--omni-indicator': '#1A73E8', '--omni-selection-bg': '#B4D5FE', '--omni-link': '#0B57D0',
            '--omni-pill-border': 'rgba(0, 0, 0, 0.24)', '--omni-pill-hover': 'rgba(0, 0, 0, 0.06)',
            '--fill': 'rgba(60, 64, 67, 0.08)', '--fill-hover': 'rgba(60, 64, 67, 0.16)',
            '--sep': 'rgba(60, 64, 67, 0.16)', '--label': '#1F1F1F', '--secondary': '#5F6368',
            '--blue': '#0B57D0', '--blue-hover': '#0A4DB8', '--blue-text': '#0B57D0',
            '--blue-soft': 'rgba(11, 87, 208, 0.1)', '--focus-ring': 'rgba(26, 115, 232, 0.55)'
          };
    }

    const [h, s0] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    const accentSat = clamp(s0, 0.55, 0.85);

    if (dark) {
      const sat = clamp(s0 * 0.3, 0.05, 0.22);
      const bg = hslToHex(h, sat, 0.215);
      const card = hslToHex(h, sat, 0.17);
      const omniBg = hslToHex(h, sat, 0.26);
      const accentText = fitLightness(h, accentSat, 0.8, [bg, card, omniBg], 1);
      const blue = fitLightness(h, accentSat, 0.4, ['#FFFFFF'], -1);
      return {
        '--bg': bg,
        '--card': card,
        '--card-hover': hslToHex(h, sat, 0.25),
        '--omni-bg': omniBg,
        '--omni-border': 'rgba(255, 255, 255, 0.08)',
        '--omni-row-hover': 'rgba(255, 255, 255, 0.09)',
        '--omni-indicator': accentText,
        '--omni-selection-bg': hslToHex(h, accentSat * 0.6, 0.4),
        '--omni-link': accentText,
        '--omni-pill-border': 'rgba(255, 255, 255, 0.24)',
        '--omni-pill-hover': 'rgba(255, 255, 255, 0.1)',
        '--fill': 'rgba(255, 255, 255, 0.09)',
        '--fill-hover': 'rgba(255, 255, 255, 0.16)',
        '--sep': 'rgba(255, 255, 255, 0.1)',
        '--label': '#E8EAED',
        '--secondary': '#B0B5BC',
        '--blue': blue,
        '--blue-hover': fitLightness(h, accentSat, 0.3, ['#FFFFFF'], -1),
        '--blue-text': accentText,
        '--blue-soft': rgba(accentText, 0.16),
        '--focus-ring': rgba(accentText, 0.72)
      };
    }

    const sat = clamp(s0 * 0.55, 0.1, 0.4);
    const lightSat = clamp(s0, 0.6, 0.9);
    const lbg = hslToHex(h, sat, 0.955);
    const lcard = hslToHex(h, sat, 0.985);
    const accentText = fitLightness(h, lightSat, 0.28, [lbg, lcard, '#FFFFFF'], -1);
    const lblue = fitLightness(h, lightSat, 0.4, ['#FFFFFF'], -1);
    return {
      '--bg': lbg,
      '--card': lcard,
      '--card-hover': hslToHex(h, sat, 0.92),
      '--omni-bg': '#FFFFFF',
      '--omni-border': 'rgba(0, 0, 0, 0.1)',
      '--omni-row-hover': 'rgba(0, 0, 0, 0.06)',
      '--omni-indicator': hslToHex(h, clamp(s0, 0.6, 0.9), 0.4),
      '--omni-selection-bg': hslToHex(h, 0.8, 0.88),
      '--omni-link': accentText,
      '--omni-pill-border': 'rgba(0, 0, 0, 0.24)',
      '--omni-pill-hover': 'rgba(0, 0, 0, 0.06)',
      '--fill': 'rgba(60, 64, 67, 0.08)',
      '--fill-hover': 'rgba(60, 64, 67, 0.16)',
      '--sep': 'rgba(60, 64, 67, 0.16)',
      '--label': '#1F1F1F',
      '--secondary': '#55595E',
      '--blue': lblue,
      '--blue-hover': fitLightness(h, lightSat, 0.3, ['#FFFFFF'], -1),
      '--blue-text': accentText,
      '--blue-soft': rgba(accentText, 0.1),
      '--focus-ring': rgba(accentText, 0.55)
    };
  }

  // Wählt Seed & Schema anhand der Einstellungen (+ optional Native-Profil)
  function resolveTheme(settings, nativeProfile, prefersDark) {
    const mode = settings.chromeThemeMode || 'system';
    let seed = '';
    let nativeScheme = 0;

    if (settings.chromeThemeUseDevice !== false && nativeProfile && nativeProfile.themeSeed) {
      seed = nativeProfile.themeSeed;
      nativeScheme = nativeProfile.colorScheme || 0; // 0 = System, 1 = Hell, 2 = Dunkel
    } else if (settings.chromeThemeSeed) {
      seed = settings.chromeThemeSeed;
    }

    let scheme;
    if (mode === 'light') scheme = 'light';
    else if (mode === 'dark') scheme = 'dark';
    else if (nativeScheme === 1) scheme = 'light';
    else if (nativeScheme === 2) scheme = 'dark';
    else scheme = prefersDark ? 'dark' : 'light';

    return { seed, scheme, tokens: buildTokens(seed, scheme) };
  }

  function applyToDocument(state) {
    // state: { theme: 'chrome'|'apple', layout: 'top-left'|'centered', scheme, tokens }
    const el = document.documentElement;
    el.dataset.theme = state.theme === 'apple' ? 'apple' : 'chrome';
    el.classList.toggle('layout-top-left', state.layout !== 'centered');
    el.classList.toggle('layout-centered', state.layout === 'centered');
    for (const key of TOKEN_KEYS) el.style.removeProperty(key);
    if (state.theme !== 'apple' && state.tokens) {
      for (const [k, v] of Object.entries(state.tokens)) el.style.setProperty(k, v);
      el.style.colorScheme = state.scheme;
    } else {
      el.style.colorScheme = 'light dark';
    }
  }

  function saveCache(state) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function applyCached() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) applyToDocument(JSON.parse(raw));
    } catch (_) {}
  }

  const api = {
    PALETTE, TOKEN_KEYS, buildTokens, resolveTheme, applyToDocument, applyCached, saveCache,
    argbToHex, hexToRgb, rgbToHex, hslToHex, rgbToHsl, contrast, luminance
  };
  root.RAMGuardTheme = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // Anti-Flash: letzte Farben sofort anwenden, bevor die Seite gezeichnet wird
  if (typeof document !== 'undefined' && document.documentElement && typeof localStorage !== 'undefined') applyCached();
})(typeof window !== 'undefined' ? window : globalThis);
