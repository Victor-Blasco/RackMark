export const APP_USED_KEY = 'rackmark_used';

export interface LandingRedirectInput {
  search: string;
  isStandalone: boolean;
  hasUsedApp: boolean;
}

/**
 * Marca en `localStorage` que el usuario ya abrió la aplicación real
 * para redirigir futuras visitas a `/` directamente hacia `/app`.
 */
export function markAppUsed(storage: Pick<Storage, 'setItem'> | null | undefined = safeLocalStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(APP_USED_KEY, '1');
  } catch {
    // Ignora bloqueos de almacenamiento (modo privado o cuota).
  }
}

/**
 * Lee de forma segura si existe la marca de uso previo de la PWA.
 */
export function readAppUsed(storage: Pick<Storage, 'getItem'> | null | undefined = safeLocalStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(APP_USED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Resuelve si la visita a `/` debe redirigir a `/app` o quedarse en la landing.
 * Prioriza `?demo=1` (acceso directo a demo) y `?landing=1` (forzar landing).
 */
export function resolveLandingRedirect(input: LandingRedirectInput): string | null {
  const params = new URLSearchParams(input.search);
  if (params.get('demo') === '1') return '/app?demo=1';
  if (params.get('landing') === '1') return null;
  if (input.isStandalone || input.hasUsedApp) return '/app';
  return null;
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
