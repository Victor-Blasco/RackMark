import type { ToastAction } from '../store/types';
import type { AppContext } from './context';

const MAX_TOASTS = 3;
const TOAST_TTL_MS = 5000;
const TOAST_ACTION_TTL_MS = 6000;

/** Dependencias necesarias para gestionar la cola de notificaciones toast. */
export interface ToastControllerDeps {
  readonly state: AppContext['state'];
  renderChrome: () => void;
  /** Planificador de temporizador inyectable para tests. */
  schedule?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  /** Cancelador de temporizador inyectable para tests. */
  cancel?: (id: ReturnType<typeof setTimeout>) => void;
}

/** Controlador de la cola visual de notificaciones toast con deduplicación y expiración automática. */
export interface ToastController {
  toast: (msg: string, action?: ToastAction) => void;
  dismissToast: (id: number) => void;
}

/**
 * Crea el controlador de toasts manteniendo un máximo de 3 avisos simultáneos,
 * deduplicación de mensajes simples y sincronización con `state.toast` / `state.toastAction`.
 *
 * @param deps - Estado global, re-render ligero y temporizadores opcionales.
 * @returns Métodos `toast` y `dismissToast`.
 */
export function createToastController(deps: ToastControllerDeps): ToastController {
  const S = deps.state;
  const schedule = deps.schedule ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
  const cancel = deps.cancel ?? ((id) => globalThis.clearTimeout(id));
  let toastSeq = 0;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();

  const syncLegacyState = () => {
    const active = S.toasts ?? [];
    const latest = active[active.length - 1];
    S.toast = latest?.message;
    S.toastAction = latest?.action;
  };

  const clearTimer = (id: number) => {
    const timer = timers.get(id);
    if (timer !== undefined) {
      cancel(timer);
      timers.delete(id);
    }
  };

  const dismissToast = (id: number) => {
    clearTimer(id);
    const active = (S.toasts ?? []).filter((item) => item.id !== id);
    S.toasts = active.length ? active : undefined;
    syncLegacyState();
    deps.renderChrome();
  };

  const scheduleTimer = (id: number, delayMs: number) => {
    clearTimer(id);
    timers.set(id, schedule(() => dismissToast(id), delayMs));
  };

  return {
    dismissToast,

    toast(msg: string, action?: ToastAction) {
      const current = [...(S.toasts ?? [])];
      if (!action) {
        const existing = current.find((item) => !item.action && item.message === msg);
        if (existing) {
          scheduleTimer(existing.id, TOAST_TTL_MS);
          return;
        }
      }
      if (current.length >= MAX_TOASTS) {
        const evictIdx = current.findIndex((item) => !item.action);
        const [removed] = current.splice(evictIdx >= 0 ? evictIdx : 0, 1);
        clearTimer(removed.id);
      }
      const id = ++toastSeq;
      current.push({
        id,
        message: msg,
        action: action
          ? {
              label: action.label,
              onAction: () => {
                dismissToast(id);
                action.onAction();
              },
            }
          : undefined,
      });
      S.toasts = current;
      syncLegacyState();
      deps.renderChrome();
      scheduleTimer(id, action ? TOAST_ACTION_TTL_MS : TOAST_TTL_MS);
    },
  };
}
