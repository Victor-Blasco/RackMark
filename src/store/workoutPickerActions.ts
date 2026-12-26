import { t, tPlural } from '../i18n';
import { norm } from '../lib/seed';
import type { LiveWorkout, LogExDraft } from '../types';
import type { State } from '../ui/shared';
import {
  clearSupersetLinks,
  linkExercisesSuperset,
  nextSupersetId,
  unlinkExerciseSuperset,
} from './draftSetHelpers';
import { allExerciseNames, defaultSetsForEx } from './exerciseCatalog';
import type { ConfirmModalOpts, ToastAction } from './types';

/**
 * Crea las acciones inmutables del menú hamburguesa y selector de ejercicios en `En vivo`.
 *
 * @param getState - Lee el estado global actual.
 * @param getLive - Obtiene la sesión en vivo activa.
 * @param commitLive - Persiste en `localStorage` y notifica a Preact.
 * @param toast - Muestra avisos breves al añadir, cambiar o quitar ejercicios.
 * @param askConfirm - Diálogo opcional para confirmar sustitución o borrado con series hechas.
 * @returns Manejadores de apertura, búsqueda y selección de ejercicios en vivo.
 */
export function createWorkoutPickerActions(
  getState: () => State,
  getLive: () => LiveWorkout | undefined,
  commitLive: (live?: LiveWorkout) => void,
  toast: (msg: string, action?: ToastAction) => void,
  askConfirm?: (opts: ConfirmModalOpts) => Promise<boolean>,
) {
  return {
    toggleMenu() {
      const live = getLive();
      if (!live) return;
      const exMenuOpen = !live.exMenuOpen;
      commitLive({
        ...live,
        exMenuOpen,
        pickerMode: exMenuOpen ? undefined : live.pickerMode,
      });
    },

    openPicker(mode: 'add' | 'swap' | 'superset') {
      const live = getLive();
      if (!live) return;
      commitLive({
        ...live,
        pickerMode: mode,
        pickerQuery: undefined,
        exMenuOpen: undefined,
      });
    },

    linkSuperset(ei: number, partnerIdx: number) {
      const live = getLive();
      if (!live) return;
      const a = live.exercises[ei];
      const b = live.exercises[partnerIdx];
      const nextExercises = linkExercisesSuperset(live.exercises, ei, partnerIdx);
      if (!a || !b || !nextExercises) return;
      commitLive({
        ...live,
        lastActivityAt: Date.now(),
        exercises: nextExercises,
        exMenuOpen: undefined,
        pickerMode: undefined,
        pickerQuery: undefined,
      });
      toast(t('workout.supersetLinked', { a: a.name, b: b.name }));
    },

    unlinkSuperset(ei: number) {
      const live = getLive();
      if (!live) return;
      const nextExercises = unlinkExerciseSuperset(live.exercises, ei);
      if (!nextExercises) return;
      commitLive({
        ...live,
        lastActivityAt: Date.now(),
        exercises: nextExercises,
        exMenuOpen: undefined,
      });
      toast(t('workout.supersetUnlinked'));
    },

    closePicker() {
      const live = getLive();
      if (!live) return;
      commitLive({
        ...live,
        pickerMode: undefined,
        pickerQuery: undefined,
      });
    },

    setPickerQuery(query: string) {
      const live = getLive();
      if (!live) return;
      commitLive({
        ...live,
        pickerQuery: query,
      });
    },

    async pickExercise(rawName: string) {
      const state = getState();
      const live = state.liveWorkout;
      const trimmed = rawName.trim();
      if (!live?.pickerMode) return;
      if (!trimmed) {
        toast(t('workout.pickPrompt'));
        return;
      }
      const name = allExerciseNames(state).find((x) => norm(x) === norm(trimmed)) ?? trimmed;

      const curEx = live.exercises[live.curIdx];
      const curDone = curEx ? curEx.sets.filter((s) => s.done && s.r > 0).length : 0;
      if (live.pickerMode === 'swap' && curEx && curDone > 0 && askConfirm) {
        const ok = await askConfirm({
          title: t('workout.swapDoneTitle'),
          message: tPlural('workout.swapDoneMessage', curDone, { from: curEx.name, to: name }),
          confirmLabel: t('workout.swapConfirmToday'),
        });
        if (!ok) return;
      }

      const latestLive = getLive() ?? live;
      const latestState = getState();
      const planned = latestLive.day !== 'Libre'
        ? latestState.settings.routines[latestLive.day]?.find((x) => norm(x.name) === norm(name))
        : undefined;
      const exDraft: LogExDraft = {
        name,
        done: false,
        sets: defaultSetsForEx(latestState, name, planned?.sets ?? 3, planned?.reps ?? 10, false),
        note: '',
      };

      let nextExercises: LogExDraft[];
      let nextIdx = latestLive.curIdx;
      let nextRestRef = latestLive.restRef;
      if (latestLive.pickerMode === 'swap' && latestLive.exercises[latestLive.curIdx]) {
        const prevSsId = latestLive.exercises[latestLive.curIdx].supersetId;
        const swappedDraft: LogExDraft = prevSsId ? { ...exDraft, supersetId: prevSsId } : exDraft;
        nextExercises = latestLive.exercises.map((ex, i) => (i === latestLive.curIdx ? swappedDraft : ex));
        if (nextRestRef?.ei === latestLive.curIdx) nextRestRef = undefined;
        toast(latestLive.day !== 'Libre' ? t('workout.swappedToday', { name }) : t('workout.swapped', { name }));
      } else if (latestLive.pickerMode === 'superset' && latestLive.exercises[latestLive.curIdx]) {
        const curIdx = latestLive.curIdx;
        const curName = latestLive.exercises[curIdx].name;
        const cleaned = clearSupersetLinks(latestLive.exercises, [curIdx]);
        const ssId = nextSupersetId(cleaned);
        const linkedCur: LogExDraft = { ...cleaned[curIdx], supersetId: ssId };
        const linkedNew: LogExDraft = { ...exDraft, supersetId: ssId };
        const insertIdx = curIdx + 1;
        nextExercises = [
          ...cleaned.slice(0, curIdx),
          linkedCur,
          linkedNew,
          ...cleaned.slice(insertIdx),
        ];
        if (nextRestRef && nextRestRef.ei >= insertIdx) nextRestRef = { ...nextRestRef, ei: nextRestRef.ei + 1 };
        nextIdx = curIdx;
        toast(t('workout.supersetCreated', { a: curName, b: name }));
      } else {
        nextIdx = latestLive.exercises.length ? Math.min(latestLive.curIdx + 1, latestLive.exercises.length) : 0;
        nextExercises = [
          ...latestLive.exercises.slice(0, nextIdx),
          exDraft,
          ...latestLive.exercises.slice(nextIdx),
        ];
        if (nextRestRef && nextRestRef.ei >= nextIdx) nextRestRef = { ...nextRestRef, ei: nextRestRef.ei + 1 };
        toast(latestLive.day !== 'Libre' ? t('workout.addedToday', { name }) : t('workout.added', { name }));
      }

      commitLive({
        ...latestLive,
        lastActivityAt: Date.now(),
        exercises: nextExercises,
        curIdx: nextIdx,
        restRef: nextRestRef,
        lastCompletedExIdx: undefined,
        pickerMode: undefined,
        pickerQuery: undefined,
        exMenuOpen: undefined,
      });
    },

    clearPrevBanner() {
      const live = getLive();
      if (!live) return;
      commitLive({
        ...live,
        lastCompletedExIdx: undefined,
      });
    },

    async removeExercise(ei: number) {
      const live = getLive();
      const target = live?.exercises[ei];
      if (!live || !target) return;

      const doneCount = target.sets.filter((s) => s.done && s.r > 0).length;
      if (doneCount > 0 && askConfirm) {
        const ok = await askConfirm({
          title: t('workout.removeExTitle'),
          message: tPlural('workout.removeExMessage', doneCount, { name: target.name }),
          confirmLabel: t('workout.removeExConfirm'),
          danger: true,
        });
        if (!ok) return;
      }

      const latestLive = getLive();
      if (!latestLive || latestLive.startedAt !== live.startedAt) return;
      const idx = latestLive.exercises[ei]?.name === target.name
        ? ei
        : latestLive.exercises.findIndex((ex) => ex.name === target.name);
      if (idx < 0) return;

      const removedEx = latestLive.exercises[idx];
      const partnerId = removedEx.supersetId;
      const partnerName = partnerId
        ? latestLive.exercises.find((ex, i) => i !== idx && ex.supersetId === partnerId)?.name
        : undefined;
      const cleaned = clearSupersetLinks(latestLive.exercises, [idx]);
      const nextExercises = cleaned.filter((_, i) => i !== idx);

      let nextCurIdx = idx < latestLive.curIdx ? latestLive.curIdx - 1 : latestLive.curIdx;
      nextCurIdx = Math.min(Math.max(0, nextCurIdx), Math.max(0, nextExercises.length - 1));

      let nextRestRef = latestLive.restRef;
      let clearTimer = false;
      if (nextRestRef) {
        if (nextRestRef.ei === idx) {
          nextRestRef = undefined;
          clearTimer = true;
        } else if (nextRestRef.ei > idx) {
          nextRestRef = { ...nextRestRef, ei: nextRestRef.ei - 1 };
        }
      }

      let nextLastCompleted = latestLive.lastCompletedExIdx;
      if (nextLastCompleted != null) {
        if (nextLastCompleted === idx) nextLastCompleted = undefined;
        else if (nextLastCompleted > idx) nextLastCompleted -= 1;
      }

      const baseLive = clearTimer
        ? (() => {
            const { restStartedAt: _s, restUntil: _u, restPausedRemSec: _p, restRef: _r, ...rest } = latestLive;
            return rest;
          })()
        : latestLive;

      commitLive({
        ...baseLive,
        lastActivityAt: Date.now(),
        exercises: nextExercises,
        curIdx: nextCurIdx,
        restRef: nextRestRef,
        lastCompletedExIdx: nextLastCompleted,
        exMenuOpen: undefined,
      });

      const startedAt = latestLive.startedAt;
      if (doneCount === 0) {
        toast(t('workout.removedFromSessionToast', { name: removedEx.name }), {
          label: t('workout.undo'),
          onAction: () => {
            const cur = getLive();
            if (!cur || cur.startedAt !== startedAt) return;
            const insertIdx = Math.min(idx, cur.exercises.length);
            const restoredExercises = [
              ...cur.exercises.slice(0, insertIdx),
              removedEx,
              ...cur.exercises.slice(insertIdx),
            ].map((ex, i) => {
              if (partnerId && partnerName && i !== insertIdx && ex.name === partnerName && !ex.supersetId) {
                return { ...ex, supersetId: partnerId };
              }
              return ex;
            });
            const restoredRestRef = cur.restRef && cur.restRef.ei >= insertIdx
              ? { ...cur.restRef, ei: cur.restRef.ei + 1 }
              : cur.restRef;
            const restoredLastCompleted = cur.lastCompletedExIdx != null && cur.lastCompletedExIdx >= insertIdx
              ? cur.lastCompletedExIdx + 1
              : cur.lastCompletedExIdx;
            commitLive({
              ...cur,
              lastActivityAt: Date.now(),
              exercises: restoredExercises,
              curIdx: insertIdx,
              restRef: restoredRestRef,
              lastCompletedExIdx: restoredLastCompleted,
            });
          },
        });
      } else {
        toast(t('workout.removedFromSessionToast', { name: removedEx.name }));
      }
    },
  };
}
