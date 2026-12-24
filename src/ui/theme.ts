import { syncNativeSystemBars } from '../lib/nativeBridge';
import type { ThemeMode } from '../types';

import { CHART_COLORS, PERIMETER_PALETTE, PERIMETER_PALETTE_LIGHT, THEME_SURFACE_COLORS } from './palette';

export const THEME_STORAGE_KEY = 'gymapp_theme';

/** Color principal de las gráficas según el tema efectivo del DOM (`#2DD4BF` oscuro, `#0F766E` claro). */
export function chartAccentColor(): string {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') {
    return CHART_COLORS.accentLight;
  }
  return CHART_COLORS.accentDark;
}

/** Color ámbar para series secundarias (p. ej. % grasa) adaptado al tema efectivo. */
export function chartAmberColor(): string {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') {
    return CHART_COLORS.amberLight;
  }
  return CHART_COLORS.amber;
}

/** Paleta de perímetros adaptada al contraste del tema efectivo. */
export function chartPerimeterPalette(): readonly string[] {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') {
    return PERIMETER_PALETTE_LIGHT;
  }
  return PERIMETER_PALETTE;
}

/** Color atenuado del acento principal para series en segundo plano cuando el foco está en la tendencia. */
export function chartAccentMutedColor(): string {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') {
    return 'rgba(15, 118, 110, 0.22)';
  }
  return 'rgba(45, 212, 191, 0.24)';
}

/** Color atenuado neutro para series secundarias cuando el foco está en la tendencia. */
export function chartNeutralMutedColor(): string {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') {
    return 'rgba(75, 94, 101, 0.18)';
  }
  return 'rgba(148, 163, 168, 0.2)';
}

/** Lee el tema guardado en `localStorage` para evitar parpadeos antes de cargar IndexedDB. */
export function readStoredTheme(): ThemeMode {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_STORAGE_KEY) : null;
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {
    // Almacenamiento local no disponible (SSR o navegación privada restrictiva)
  }
  return 'system';
}

/** Resuelve el tema efectivo (`'dark'` o `'light'`) teniendo en cuenta la preferencia del sistema. */
export function resolveEffectiveTheme(mode: ThemeMode = 'system'): 'dark' | 'light' {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
  }
  return mode === 'light' ? 'light' : 'dark';
}

/** Aplica el tema efectivo en `<html>`, `<meta name="theme-color">` y defaults de Chart.js. */
export function applyTheme(mode: ThemeMode = 'system'): 'dark' | 'light' {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignorar error de cuota o modo privado
  }

  const resolved = resolveEffectiveTheme(mode);
  const surfaceColor = resolved === 'light' ? THEME_SURFACE_COLORS.light : THEME_SURFACE_COLORS.dark;

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');
    root.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', surfaceColor);
  }
  syncNativeSystemBars(resolved, surfaceColor);

  return resolved;
}

/** Aplica el tema inicial y escucha cambios del sistema cuando el usuario elige `system`. */
export function initThemeListener(getMode: () => ThemeMode, onSystemChange?: () => void): () => void {
  applyTheme(readStoredTheme());
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const handler = () => {
    if (getMode() === 'system') {
      applyTheme('system');
      onSystemChange?.();
    }
  };
  mq.addEventListener?.('change', handler);
  return () => mq.removeEventListener?.('change', handler);
}
