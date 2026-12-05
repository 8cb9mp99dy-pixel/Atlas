// Theme: 'system' | 'light' | 'dark'. Kept on this device for now; from Phase 1 it also lives
// in atlas_settings so every device follows. Applied without a reload.

const KEY = 'atlas-theme';
export const THEMES = ['system', 'light', 'dark'];

/** Which theme is drawn for a preference and the system setting. Pure. */
export function resolveTheme(pref, systemDark) {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemDark ? 'dark' : 'light';
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getThemePref() {
  try {
    const t = localStorage.getItem(KEY);
    return THEMES.includes(t) ? t : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(pref = getThemePref()) {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(pref, media().matches);
  root.dataset.themePref = pref;
}

export function setThemePref(pref) {
  if (!THEMES.includes(pref)) return;
  try { localStorage.setItem(KEY, pref); } catch { /* private mode: still applied for this visit */ }
  applyTheme(pref);
}

export function watchSystemTheme() {
  media().addEventListener('change', () => applyTheme());
}
