import { t } from '../i18n';
import { isCountedSet, isWorkSet } from '../lib/analysis';
import { DEFAULT_WEIGHT_STEP, type LiveWorkout, type SetKind } from '../types';
import { buildWarmupSets, calcDropWeight, isCompletedSet } from './draftSetHelpers';
import type { ToastAction } from './types';
import { createWorkoutSetInputs, mapExercise } from './workoutSetInputs';
import { applyToggleLiveSet, type ToggleLiveSetOptions } from './workoutSetToggle';

/**
 * Crea las acciones inmutables de edición de series y notas para la sesión en vivo.
 *
 * @param getLive - Obtiene la sesión en vivo actual.
 * @param saveOnly - Persiste en `localStorage` sin forzar re-render.
 * @param commit - Persiste en `localStorage` y notifica a Preact.
 * @param toast - Muestra avisos al usuario ante validaciones (con acción opcional `Deshacer`).
 * @param getExerciseRestSec - Opcional: resuelve el descanso configurado en la rutina para un ejercicio.
 * @param scrollToTop - Opcional: desplaza la vista arriba al avanzar de ejercicio.
 * @returns Acciones tipadas para manipular series del ejercicio activo.
 */
export function createWorkoutSetActions(
  getLive: () => LiveWorkout | undefined,
  saveOnly: (live?: LiveWorkout) => void,
  commit: (live?: LiveWorkout) => void,
  toast: (msg: string, action?: ToastAction) => void,
  getExerciseRestSec?: (live: LiveWorkout, ei: number) => number | undefined,
  scrollToTop?: () => void,
  getExercisePrContext?: (live: LiveWorkout, ei: number) => ToggleLiveSetOptions['prContext'],
) {
  return {
    ...createWorkoutSetInputs(getLive, saveOnly, commit),

    addSet(ei: number) {
      const live = getLive();
      const ex = live?.exercises[ei];
      if (!live || !ex) return;
      const last = ex.sets.at(-1) ?? { w: 0, r: 8 };
      commit(mapExercise(live, ei, (item) => ({ ...item, sets: [...item.sets, { w: last.w, r: last.r, done: false }] })));
    },

    delSet(ei: number, si: number) {
      const live = getLive();
      const ex = live?.exercises[ei];
      const removedSet = ex?.sets[si];
      if (!live || !ex || !removedSet || ex.sets.length <= 1 || si < 0 || si >= ex.sets.length) return;
      const nextExercises = live.exercises.map((item, i) => {
        if (i !== ei) return item;
        const sets = item.sets.filter((_, j) => j !== si);
        return { ...item, sets, done: sets.some((x) => Boolean(x.done && x.r > 0)) };
      });
      let nextRestRef = live.restRef;
      if (nextRestRef?.ei === ei) {
        if (nextRestRef.si === si) nextRestRef = undefined;
        else if (nextRestRef.si > si) nextRestRef = { ...nextRestRef, si: nextRestRef.si - 1 };
      }
      commit({ ...live, exercises: nextExercises, restRef: nextRestRef });
      const exName = ex.name;
      const startedAt = live.startedAt;
      toast(t('workout.setDeleted', { n: si + 1 }), {
        label: t('workout.undo'),
        onAction: () => {
          const cur = getLive();
          if (!cur || cur.startedAt !== startedAt) return;
          const targetEi = cur.exercises[ei]?.name === exName ? ei : cur.exercises.findIndex((x) => x.name === exName);
          if (targetEi < 0) return;
          commit(mapExercise(cur, targetEi, (item) => {
            const idx = Math.min(si, item.sets.length);
            const sets = [...item.sets.slice(0, idx), removedSet, ...item.sets.slice(idx)];
            return { ...item, sets, done: sets.some((x) => Boolean(x.done && x.r > 0)) };
          }));
        },
      });
    },

    addExtraSetPrev() {
      const live = getLive();
      const prevIdx = live?.lastCompletedExIdx;
      const prevEx = prevIdx != null ? live?.exercises[prevIdx] : undefined;
      if (!live || prevIdx == null || !prevEx) return;
      const last = prevEx.sets.at(-1) ?? { w: 0, r: 8 };
      const nextLive = mapExercise(live, prevIdx, (item) => ({
        ...item,
        sets: [...item.sets, { w: last.w, r: last.r, done: false }],
      }));
      commit({ ...nextLive, curIdx: prevIdx, lastCompletedExIdx: undefined });
    },

    applyTargetWeight(ei: number, targetW: number) {
      const live = getLive();
      if (!live?.exercises[ei] || !Number.isFinite(targetW)) return;
      const nextW = Math.max(0, targetW);
      commit(mapExercise(live, ei, (item) => ({
        ...item,
        sets: item.sets.map((s) => (s.done || !isCountedSet(s) ? s : { ...s, w: nextW })),
      })));
    },

    toggleSet(ei: number, si: number, opts?: { deferAutoAdvance?: boolean }) {
      const live = getLive();
      if (!live) return;
      const exRest = getExerciseRestSec?.(live, ei);
      const prContext = getExercisePrContext?.(live, ei);
      const { nextLive, changed, advanced } = applyToggleLiveSet(live, ei, si, toast, exRest, {
        deferAutoAdvance: opts?.deferAutoAdvance,
        prContext,
      });
      if (!changed) return;
      commit(nextLive);
      if (advanced) scrollToTop?.();
    },

    setSetKind(ei: number, si: number, kind: SetKind) {
      const live = getLive();
      if (!live?.exercises[ei]?.sets[si]) return;
      commit(mapExercise(live, ei, (item) => ({
        ...item,
        sets: item.sets.map((s, j) => {
          if (j !== si) return s;
          if (kind === 'S') {
            const { kind: _k, ...rest } = s;
            return rest;
          }
          return { ...s, kind };
        }),
      })));
    },

    addDropSet(ei: number, si: number, weightStep = DEFAULT_WEIGHT_STEP) {
      const live = getLive();
      const ex = live?.exercises[ei];
      const base = ex?.sets[si];
      if (!live || !ex || !base) return;
      const dropW = calcDropWeight(base.w, weightStep);
      const dropSet = { w: dropW, r: base.r || 8, kind: 'D' as const, done: false };
      const nextRestRef = live.restRef?.ei === ei && live.restRef.si > si
        ? { ...live.restRef, si: live.restRef.si + 1 }
        : live.restRef;
      const nextLive = mapExercise({ ...live, restRef: nextRestRef }, ei, (item) => {
        const sets = [...item.sets.slice(0, si + 1), dropSet, ...item.sets.slice(si + 1)];
        return { ...item, sets, done: sets.some(isCompletedSet) };
      });
      commit(nextLive);
    },

    addWarmupSets(ei: number, weightStep = 2.5) {
      const live = getLive();
      const ex = live?.exercises[ei];
      if (!live || !ex || ex.sets.some((s) => s.kind === 'W')) return;
      const workWeight = ex.sets.find((s) => isWorkSet(s) && s.w > 0)?.w ?? 0;
      const warmups = buildWarmupSets(workWeight, weightStep);
      if (!warmups.length) return;
      const nextRestRef = live.restRef?.ei === ei
        ? { ...live.restRef, si: live.restRef.si + warmups.length }
        : live.restRef;
      const nextLive = mapExercise({ ...live, restRef: nextRestRef }, ei, (item) => ({
        ...item,
        sets: [...warmups, ...item.sets],
      }));
      commit(nextLive);
      const exName = ex.name;
      const startedAt = live.startedAt;
      const addedCount = warmups.length;
      toast(t('workout.warmupAddedToast', { n: addedCount }), {
        label: t('workout.undo'),
        onAction: () => {
          const cur = getLive();
          if (!cur || cur.startedAt !== startedAt) return;
          const targetEi = cur.exercises[ei]?.name === exName ? ei : cur.exercises.findIndex((x) => x.name === exName);
          if (targetEi < 0) return;
          const targetEx = cur.exercises[targetEi];
          let leadingWarmups = 0;
          while (leadingWarmups < addedCount && targetEx.sets[leadingWarmups]?.kind === 'W') leadingWarmups++;
          if (!leadingWarmups) return;
          let restoredRestRef = cur.restRef;
          if (restoredRestRef?.ei === targetEi) {
            if (restoredRestRef.si < leadingWarmups) restoredRestRef = undefined;
            else restoredRestRef = { ...restoredRestRef, si: restoredRestRef.si - leadingWarmups };
          }
          commit(mapExercise({ ...cur, restRef: restoredRestRef }, targetEi, (item) => {
            const sets = item.sets.slice(leadingWarmups);
            return { ...item, sets, done: sets.some(isCompletedSet) };
          }));
        },
      });
    },
  };
}
