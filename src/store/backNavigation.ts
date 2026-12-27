import { isNativeAndroid } from '../lib/nativeBridge';

/** Evento cancelable emitido en `window` al pulsar atrás para cerrar drawers o subpantallas locales. */
export const BACK_EVENT = 'rackmark:back';

interface CloseWatcherLike {
  addEventListener: (type: 'close', listener: () => void) => void;
  destroy: () => void;
}

type CloseWatcherCtor = new () => CloseWatcherLike;

/**
 * Conecta un `CloseWatcher` en PWA/navegadores compatibles para cerrar overlays
 * que no usan `<dialog>` ni `popover="auto"` mediante el gesto/botón Atrás del sistema.
 *
 * @param onClose - Callback ejecutado al recibirse una petición de cierre.
 * @returns Función de limpieza que destruye el watcher activo (o no-op si no aplica).
 */
export function attachCloseWatcher(onClose: () => void): () => void {
  if (typeof window === 'undefined' || isNativeAndroid()) return () => {};
  const Ctor = (window as Window & { CloseWatcher?: CloseWatcherCtor }).CloseWatcher;
  if (typeof Ctor !== 'function') return () => {};
  try {
    const watcher = new Ctor();
    watcher.addEventListener('close', onClose);
    return () => {
      try {
        watcher.destroy();
      } catch {
        /* ignora si ya fue destruido */
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * Crea una pila ligera de navegación por pestañas con `'home'` (`Resumen`) siempre en la raíz (`[0]`).
 *
 * @param initialTab - Pestaña inicial al abrir la app.
 * @param maxDepth - Profundidad máxima retenida (manteniendo `'home'` como índice `0`).
 * @returns Métodos para apilar, retroceder, sincronizar tras `popstate` e inspeccionar la pila.
 */
export function createBackNavigationStack(initialTab = 'home', maxDepth = 20) {
  const limit = Math.max(2, maxDepth);
  let stack: string[] = initialTab && initialTab !== 'home' ? ['home', initialTab] : ['home'];

  const trim = () => {
    if (stack.length <= limit) return;
    stack = ['home', ...stack.slice(-(limit - 1))];
  };

  return {
    push(tab: string): void {
      if (!tab || tab === 'home') {
        stack = ['home'];
        return;
      }
      if (stack[stack.length - 1] === tab) return;
      stack = ['home', ...stack.slice(1).filter((t) => t !== tab), tab];
      trim();
    },

    pop(): string | null {
      if (stack.length <= 1) return null;
      stack.pop();
      return stack[stack.length - 1] ?? 'home';
    },

    syncToTab(tab: string): void {
      if (!tab || tab === 'home') {
        stack = ['home'];
        return;
      }
      const idx = stack.indexOf(tab);
      if (idx >= 0) {
        stack = stack.slice(0, idx + 1);
        return;
      }
      stack = ['home', tab];
    },

    current(): string {
      return stack[stack.length - 1] ?? 'home';
    },

    depth(): number {
      return stack.length - 1;
    },

    snapshot(): string[] {
      return [...stack];
    },
  };
}
