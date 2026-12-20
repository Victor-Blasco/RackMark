import type { LiveWorkout } from '../types';

/** Tiempo máximo de inactividad tras la última repetición, serie o descanso antes del cierre automático. */
export const LIVE_INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000;

/**
 * Resuelve la marca temporal de la última actividad registrada en una sesión en vivo.
 * Considera `startedAt`, `lastActivityAt`, `restStartedAt` y `ex.meta.ts` para compatibilidad con borradores previos.
 *
 * @param live - Sesión en vivo actual.
 * @returns Marca temporal en milisegundos epoch de la última actividad conocida.
 */
export function resolveLiveLastActivityAt(live: LiveWorkout): number {
  let latest = live.startedAt;
  if (live.lastActivityAt != null && Number.isFinite(live.lastActivityAt)) {
    latest = Math.max(latest, live.lastActivityAt);
  }
  if (live.restStartedAt != null && Number.isFinite(live.restStartedAt)) {
    latest = Math.max(latest, live.restStartedAt);
  }
  for (const ex of live.exercises) {
    const ts = ex.meta?.ts;
    if (ts != null && Number.isFinite(ts)) {
      latest = Math.max(latest, ts);
    }
  }
  return latest;
}

/**
 * Calcula el instante exacto en que la sesión en vivo debe cerrarse por inactividad.
 * Si hay un descanso corriendo (no pausado), la cuenta de 1 hora empieza al finalizar ese descanso.
 *
 * @param live - Sesión en vivo actual.
 * @returns Marca temporal objetivo en milisegundos epoch.
 */
export function resolveLiveAutoCloseAt(live: LiveWorkout): number {
  const base = resolveLiveLastActivityAt(live);
  if (live.restPausedRemSec == null && live.restUntil != null && Number.isFinite(live.restUntil)) {
    return Math.max(base, live.restUntil) + LIVE_INACTIVITY_TIMEOUT_MS;
  }
  return base + LIVE_INACTIVITY_TIMEOUT_MS;
}

/**
 * Calcula el fin efectivo de la sesión al cerrarse automáticamente, sin sumar el tiempo muerto.
 *
 * @param live - Sesión en vivo actual.
 * @param now - Marca temporal actual en milisegundos epoch.
 * @returns Instante acotado al intervalo `[startedAt, now]`.
 */
export function resolveLiveEffectiveEndAt(live: LiveWorkout, now = Date.now()): number {
  const base = resolveLiveLastActivityAt(live);
  const candidate = live.restPausedRemSec == null && live.restUntil != null && Number.isFinite(live.restUntil)
    ? Math.max(base, Math.min(now, live.restUntil))
    : base;
  return Math.max(live.startedAt, Math.min(now, candidate));
}

/** Indica si la sesión en vivo ya superó el umbral de inactividad de 1 hora. */
export function isLiveWorkoutInactive(live: LiveWorkout, now = Date.now()): boolean {
  return now >= resolveLiveAutoCloseAt(live);
}

/** Dependencias para programar el cierre automático por inactividad de `En vivo`. */
export interface LiveInactivityMonitorDeps {
  getLive: () => LiveWorkout | undefined;
  isSuspended?: () => boolean;
  onExpire: () => unknown;
  now?: () => number;
  schedule?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancel?: (id: ReturnType<typeof setTimeout>) => void;
}

/** Controlador del temporizador de inactividad con métodos de sincronización, comprobación y limpieza. */
export interface LiveInactivityMonitor {
  sync: (forceReschedule?: boolean) => void;
  checkNow: () => void;
  dispose: () => void;
}

/**
 * Crea un monitor puro que programa un único timeout hacia `resolveLiveAutoCloseAt(live)`
 * y evita re-entrancias o bucles si el cierre queda pospuesto.
 *
 * @param deps - Lectura de la sesión, callback de expiración y reloj/timers inyectables para tests.
 * @returns Monitor con `sync`, `checkNow` y `dispose`.
 */
export function createLiveInactivityMonitor(deps: LiveInactivityMonitorDeps): LiveInactivityMonitor {
  const now = deps.now ?? (() => Date.now());
  const schedule = deps.schedule ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
  const cancel = deps.cancel ?? ((id) => globalThis.clearTimeout(id));

  let timerId: ReturnType<typeof setTimeout> | null = null;
  let scheduledTargetMs: number | null = null;
  let lastFiredTargetMs: number | null = null;
  let firing = false;

  const clearScheduled = () => {
    if (timerId != null) {
      cancel(timerId);
      timerId = null;
    }
    scheduledTargetMs = null;
  };

  const sync = (forceReschedule = false) => {
    const live = deps.getLive();
    if (deps.isSuspended?.() || !live) {
      clearScheduled();
      lastFiredTargetMs = null;
      return;
    }

    const target = resolveLiveAutoCloseAt(live);
    const remaining = target - now();

    if (remaining <= 0) {
      clearScheduled();
      if (firing || lastFiredTargetMs === target) return;
      firing = true;
      lastFiredTargetMs = target;
      void Promise.resolve(deps.onExpire()).finally(() => {
        firing = false;
        sync();
      });
      return;
    }

    lastFiredTargetMs = null;
    if (!forceReschedule && timerId != null && scheduledTargetMs === target) return;
    clearScheduled();
    scheduledTargetMs = target;
    timerId = schedule(() => {
      timerId = null;
      scheduledTargetMs = null;
      sync(true);
    }, remaining + 50);
  };

  return {
    sync,
    checkNow() {
      lastFiredTargetMs = null;
      sync(true);
    },
    dispose() {
      clearScheduled();
      lastFiredTargetMs = null;
      firing = false;
    },
  };
}
