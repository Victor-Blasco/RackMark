import type { LiveWorkout } from '../types';

/**
 * Devuelve una copia de la sesión en vivo registrando el descanso real transcurrido
 * en la serie vinculada y limpiando los campos del temporizador activo.
 *
 * @param live - Sesión en vivo actual.
 * @returns Nueva referencia de `LiveWorkout` sin temporizador pendiente.
 */
export function finalizePendingRest(live: LiveWorkout, now = Date.now()): LiveWorkout {
  const { restStartedAt, restUntil: _until, restPausedRemSec: _paused, restTotalSec: _total, restRef, ...restClean } = live;
  if (restStartedAt == null) {
    return restClean;
  }

  const elapsedSec = Math.min(1800, Math.max(1, Math.round((now - restStartedAt) / 1000)));
  if (!restRef) {
    return restClean;
  }

  const nextExercises = live.exercises.map((ex, ei) => {
    if (ei !== restRef.ei) return ex;
    const nextSets = ex.sets.map((s, si) => {
      if (si !== restRef.si) return s;
      const shouldFill = s.restSec == null || s.restSec === live.targetRestSec;
      return shouldFill ? { ...s, restSec: elapsedSec } : s;
    });
    return { ...ex, sets: nextSets };
  });

  return {
    ...restClean,
    exercises: nextExercises,
  };
}

/**
 * Crea el conjunto de acciones de temporizador de descanso para el entrenamiento en vivo.
 *
 * @param getLive - Obtiene la sesión en vivo actual.
 * @param commit - Persiste en `localStorage` y notifica a Preact.
 * @returns Acciones inmutables `startRest`, `adjustRest`, `stopRest` y `setRestPreset`.
 */
export function createWorkoutRestActions(
  getLive: () => LiveWorkout | undefined,
  commit: (live?: LiveWorkout) => void,
) {
  return {
    startRest(sec: number) {
      const live = getLive();
      if (!live) return;
      const base = finalizePendingRest(live);
      const targetRestSec = Math.max(15, sec || 90);
      const restStartedAt = Date.now();
      const { restPausedRemSec: _paused, ...cleanBase } = base;
      commit({
        ...cleanBase,
        targetRestSec,
        restTotalSec: targetRestSec,
        restStartedAt,
        restUntil: restStartedAt + targetRestSec * 1000,
      });
    },

    adjustRest(deltaSec: number, exactRestUntilMs?: number) {
      const live = getLive();
      if (!live) return;
      const now = Date.now();
      const prevTotal = live.restTotalSec ?? live.targetRestSec;
      if (exactRestUntilMs != null) {
        if (exactRestUntilMs <= now) {
          commit(finalizePendingRest(live));
          return;
        }
        const remSec = Math.ceil((exactRestUntilMs - now) / 1000);
        const { restPausedRemSec: _paused, ...restClean } = live;
        commit({
          ...restClean,
          restTotalSec: Math.max(prevTotal, remSec),
          restStartedAt: live.restStartedAt ?? now,
          restUntil: exactRestUntilMs,
        });
        return;
      }
      const delta = deltaSec || 0;
      if (live.restPausedRemSec != null) {
        if (delta < 0 && live.restPausedRemSec <= Math.abs(delta)) {
          commit(finalizePendingRest(live));
          return;
        }
        const nextRem = Math.max(1, live.restPausedRemSec + delta);
        commit({
          ...live,
          restTotalSec: delta > 0 ? Math.max(prevTotal, nextRem) : prevTotal,
          restPausedRemSec: nextRem,
        });
        return;
      }
      const remSec = live.restUntil != null ? Math.ceil((live.restUntil - now) / 1000) : 0;
      if (delta < 0 && live.restUntil != null && remSec <= Math.abs(delta)) {
        commit(finalizePendingRest(live));
        return;
      }
      const base = Math.max(now, live.restUntil ?? now);
      const nextUntil = Math.max(now + 1000, base + delta * 1000);
      const nextRem = Math.ceil((nextUntil - now) / 1000);
      commit({
        ...live,
        restTotalSec: delta > 0 ? Math.max(prevTotal, nextRem) : prevTotal,
        restStartedAt: live.restStartedAt ?? now,
        restUntil: nextUntil,
      });
    },

    togglePauseRest() {
      const live = getLive();
      if (!live) return;
      const now = Date.now();
      if (live.restPausedRemSec != null) {
        const { restPausedRemSec, ...rest } = live;
        commit({
          ...rest,
          restStartedAt: live.restStartedAt ?? now,
          restUntil: now + restPausedRemSec * 1000,
        });
        return;
      }
      if (live.restUntil != null && live.restUntil > now) {
        const rem = Math.max(1, Math.ceil((live.restUntil - now) / 1000));
        const { restUntil: _u, ...rest } = live;
        commit({ ...rest, restPausedRemSec: rem });
      }
    },

    stopRest() {
      const live = getLive();
      if (!live) return;
      commit(finalizePendingRest(live));
    },

    setRestPreset(sec: number) {
      const live = getLive();
      if (!live) return;
      commit({
        ...live,
        targetRestSec: Math.max(15, sec || 90),
      });
    },

    setExerciseRestSec(ei: number, sec: number) {
      const live = getLive();
      if (!live?.exercises[ei]) return;
      const clamped = Math.min(600, Math.max(15, Math.round(sec || 90)));
      commit({
        ...live,
        exercises: live.exercises.map((ex, idx) => (idx === ei ? { ...ex, restSec: clamped } : ex)),
      });
    },
  };
}
