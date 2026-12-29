import type { ToastAction } from '../store/types';
import type { AppContext } from './context';

const MAX_TOASTS = 3;
const TOAST_TTL_MS = 5000;
const TOAST_ACTION_TTL_MS = 6000;

interface ToastTimerEntry {
  timer?: ReturnType<typeof setTimeout>;
  remainingMs: number;
  startedAt: number;
  paused: boolean;
}

/** Dependencias necesarias para gestionar la cola de notificaciones toast. */
export interface ToastControllerDeps {
  readonly state: AppContext['state'];
  renderChrome: () => void;
  /** Planificador de temporizador inyectable para tests. */
  schedule?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  /** Cancelador de temporizador inyectable para tests. */
  cancel?: (id: ReturnType<typeof setTimeout>) => void;
  /** Reloj epoch ms inyectable para tests. */
  now?: () => number;
}

/** Controlador de la cola visual de notificaciones toast con deduplicación, pausa y expiración automática. */
export interface ToastController {
  toast: (msg: string, action?: ToastAction) => void;
  dismissToast: (id: number) => void;
  pauseToast: (id: number) => void;
  resumeToast: (id: number) => void;
}

/**
 * Crea el controlador de toasts manteniendo un máximo de 3 avisos simultáneos,
 * deduplicación de mensajes simples, pausa por foco/puntero y sincronización con `state.toast` / `state.toastAction`.
 *
 * @param deps - Estado global, re-render ligero y temporizadores opcionales.
 * @returns Métodos `toast`, `dismissToast`, `pauseToast` y `resumeToast`.
 */
export function createToastController(deps: ToastControllerDeps): ToastController {
  const S = deps.state;
  const schedule = deps.schedule ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
  const cancel = deps.cancel ?? ((id) => globalThis.clearTimeout(id));
  const now = deps.now ?? Date.now;
  let toastSeq = 0;
  const timers = new Map<number, ToastTimerEntry>();

  const syncLegacyState = () => {
    const active = S.toasts ?? [];
    const latest = active[active.length - 1];
    S.toast = latest?.message;
    S.toastAction = latest?.action;
  };

  const clearTimer = (id: number) => {
    const entry = timers.get(id);
    if (entry?.timer !== undefined) {
      cancel(entry.timer);
      entry.timer = undefined;
    }
    timers.delete(id);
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
    const safeDelay = Math.max(0, delayMs);
    const entry: ToastTimerEntry = {
      remainingMs: safeDelay,
      startedAt: now(),
      paused: false,
    };
    entry.timer = schedule(() => dismissToast(id), safeDelay);
    timers.set(id, entry);
  };

  const pauseToast = (id: number) => {
    const entry = timers.get(id);
    if (!entry || entry.paused) return;
    const elapsed = Math.max(0, now() - entry.startedAt);
    entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
    entry.paused = true;
    if (entry.timer !== undefined) {
      cancel(entry.timer);
      entry.timer = undefined;
    }
  };

  const resumeToast = (id: number) => {
    const entry = timers.get(id);
    if (!entry?.paused) return;
    entry.paused = false;
    entry.startedAt = now();
    const delay = entry.remainingMs > 0 ? entry.remainingMs : 1000;
    entry.remainingMs = delay;
    entry.timer = schedule(() => dismissToast(id), delay);
  };

  return {
    dismissToast,
    pauseToast,
    resumeToast,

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
              ...(action.durationMs != null ? { durationMs: action.durationMs } : {}),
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
      const ttl = action ? (action.durationMs ?? TOAST_ACTION_TTL_MS) : TOAST_TTL_MS;
      scheduleTimer(id, ttl);
    },
  };
}
