export interface LandingRedirectInput {
  search: string;
  isStandalone: boolean;
}

/**
 * Resuelve si una visita a `/` debe redirigir a `/app` o permanecer en la landing.
 * En navegador normal muestra siempre la landing; solo redirige en `?demo=1`
 * o al abrir una PWA ya instalada en modo `standalone` (salvo `?landing=1`).
 */
export function resolveLandingRedirect(input: LandingRedirectInput): string | null {
  const params = new URLSearchParams(input.search);
  if (params.get('demo') === '1') return '/app?demo=1';
  if (params.get('landing') === '1') return null;
  if (input.isStandalone) return '/app';
  return null;
}
