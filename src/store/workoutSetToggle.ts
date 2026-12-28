import { t } from '../i18n';
import { epley, formatDurationSec, isWorkSet, type ExSession } from '../lib/analysis';
import type { LiveWorkout, LoadType } from '../types';
import { r1 } from '../ui/shared';
import { fillZeroPendingWorkSets, findNextPendingExIdx, isCompletedSet } from './draftSetHelpers';
import {
  buildExercisePrBaseline,
  detectSetPr,
  extendPrBaselineWithSet,
  type SetPrKind,
} from './sessionProgress';
import { finalizePendingRest } from './workoutRestActions';

/** Opciones adicionales al marcar o desmarcar una serie en vivo. */
export interface ToggleLiveSetOptions {
  /** Pospone el salto automático al siguiente ejercicio cuando hay paneles desplegados. */
  deferAutoAdvance?: boolean;
  /** Contexto histórico del ejercicio para detectar récords personales inmediatos. */
  prContext?: {
    prevSessions: ExSession[];
    loadType: LoadType;
    isTimed: boolean;
  };
}

const clearRestFields = (live: LiveWorkout): LiveWorkout => {
  const { restStartedAt: _s, restUntil: _u, restPausedRemSec: _p, restTotalSec: _t, restRef: _r, ...rest } = live;
  return rest;
};

const countDoneSets = (live: LiveWorkout) =>
  live.exercises.reduce((sum, item) => sum + item.sets.filter(isCompletedSet).length, 0);

const isAllDone = (live: LiveWorkout) =>
  live.exercises.length > 0 &&
  live.exercises.every((e) => e.sets.length > 0 && e.sets.every(isCompletedSet));

/**
 * Genera de forma inmutable la siguiente instantánea de sesión al marcar o
 * desmarcar una serie, gestionando PR inmediato, descanso automático y avance de ejercicio.
 *
 * @param live - Sesión en vivo actual.
 * @param ei - Índice del ejercicio.
 * @param si - Índice de la serie.
 * @param toast - Callback de aviso si faltan repeticiones, se logra PR o se completa el entreno.
 * @param exerciseRestSec - Descanso objetivo específico del ejercicio en segundos.
 * @param opts - Opciones para posponer auto-avance (`deferAutoAdvance`) y detectar PR (`prContext`).
 * @returns Objeto `{ nextLive, changed, advanced, prKind }` con la nueva referencia.
 */
export function applyToggleLiveSet(
  live: LiveWorkout,
  ei: number,
  si: number,
  toast: (msg: string) => void,
  exerciseRestSec?: number,
  opts?: ToggleLiveSetOptions,
): { nextLive: LiveWorkout; changed: boolean; advanced: boolean; prKind?: SetPrKind } {
  const ex = live.exercises[ei];
  const s = ex?.sets[si];
  if (!ex || !s) {
    return { nextLive: live, changed: false, advanced: false };
  }

  if (!s.done && !(s.r > 0)) {
    toast(t('workout.minOneRep'));
    return { nextLive: live, changed: false, advanced: false };
  }

  const wasAllDone = isAllDone(live);
  const nextDone = !s.done;
  let prKind: SetPrKind | undefined;
  if (nextDone && opts?.prContext?.prevSessions.length) {
    let baseline = buildExercisePrBaseline(opts.prContext.prevSessions);
    if (baseline) {
      for (let j = 0; j < ex.sets.length; j++) {
        if (j === si) continue;
        const other = ex.sets[j];
        if (isCompletedSet(other) && isWorkSet(other)) {
          baseline = extendPrBaselineWithSet(baseline, other, opts.prContext.isTimed);
        }
      }
      prKind = detectSetPr({ ...s, done: true }, baseline, opts.prContext.loadType, opts.prContext.isTimed) ?? undefined;
    }
  }
  let workingLive = nextDone ? finalizePendingRest(live) : live;
  const maxExTs = workingLive.exercises.reduce((m, item) => Math.max(m, item.meta?.ts ?? 0), 0);

  const nextExercises = workingLive.exercises.map((item, idx) => {
    if (idx !== ei) return item;
    const markedSets = item.sets.map((set, setIdx) => (setIdx === si ? { ...set, done: nextDone } : set));
    const nextSets = nextDone ? fillZeroPendingWorkSets(markedSets, si, s.w) : markedSets;
    const hasDone = nextSets.some(isCompletedSet);
    let nextMeta = item.meta;
    if (nextDone && !nextMeta?.ts) {
      nextMeta = { ...nextMeta, ts: Math.max(Date.now(), maxExTs + 1) };
    } else if (!hasDone && nextMeta?.ts != null) {
      const { ts: _t, ...restMeta } = nextMeta;
      nextMeta = Object.keys(restMeta).length ? restMeta : undefined;
    }
    const { meta: _prevMeta, ...itemBase } = item;
    return {
      ...itemBase,
      sets: nextSets,
      done: hasDone,
      ...(nextMeta ? { meta: nextMeta } : {}),
    };
  });

  workingLive = { ...workingLive, exercises: nextExercises };
  let advanced = false;
  let toastShown = false;

  if (nextDone) {
    try {
      if (typeof navigator !== 'undefined') navigator.vibrate?.(prKind ? [20, 40, 30] : 15);
    } catch {
      /* vibración opcional según navegador */
    }

    const curEx = nextExercises[ei];
    const nextSet = curEx.sets[si + 1];
    const hasPendingDrop = nextSet?.kind === 'D' && !isCompletedSet(nextSet);
    const hasMore = nextExercises.some((e) => e.sets.some((x) => !isCompletedSet(x)));
    const exDone = curEx.sets.every(isCompletedSet);

    const partnerIdx = curEx.supersetId
      ? nextExercises.findIndex((e, i) => i !== ei && e.supersetId === curEx.supersetId)
      : -1;
    const partnerEx = partnerIdx >= 0 ? nextExercises[partnerIdx] : undefined;
    const curDoneCount = curEx.sets.filter(isCompletedSet).length;
    const partnerDoneCount = partnerEx ? partnerEx.sets.filter(isCompletedSet).length : 0;
    const partnerHasPending = Boolean(partnerEx?.sets.some((x) => !isCompletedSet(x)));
    const shouldJumpToPartner = !hasPendingDrop && partnerHasPending && partnerDoneCount < curDoneCount;

    if (shouldJumpToPartner && partnerEx) {
      workingLive = {
        ...clearRestFields(workingLive),
        curIdx: partnerIdx,
        exMenuOpen: undefined,
        pickerMode: undefined,
        lastCompletedExIdx: exDone ? ei : undefined,
      };
      advanced = true;
      toastShown = true;
      toast(t('workout.supersetJump', { name: partnerEx.name }));
    } else {
      if (hasPendingDrop) {
        workingLive = clearRestFields(workingLive);
        toastShown = true;
        toast(t('workout.dropNoRest'));
      } else if (hasMore) {
        const restStartedAt = Date.now();
        const restDur = Math.max(15, exerciseRestSec ?? workingLive.targetRestSec);
        const { restPausedRemSec: _p, ...cleanLive } = workingLive;
        workingLive = {
          ...cleanLive,
          restTotalSec: restDur,
          restStartedAt,
          restUntil: restStartedAt + restDur * 1000,
          restRef: { ei, si },
        };
      } else {
        workingLive = clearRestFields(workingLive);
      }

      const nextIdx = exDone
        ? (partnerIdx >= 0 && partnerHasPending ? partnerIdx : findNextPendingExIdx(workingLive.exercises, ei))
        : -1;
      const shouldReturnToPartner = !exDone && !hasPendingDrop && partnerIdx >= 0 && partnerHasPending && Boolean(partnerEx);
      if (exDone) {
        if (opts?.deferAutoAdvance && partnerIdx < 0) {
          workingLive = {
            ...workingLive,
            lastCompletedExIdx: undefined,
          };
        } else {
          advanced = nextIdx >= 0;
          workingLive = {
            ...workingLive,
            lastCompletedExIdx: ei,
            ...(nextIdx >= 0 ? { curIdx: nextIdx, exMenuOpen: undefined, pickerMode: undefined } : {}),
          };
        }
      } else if (shouldReturnToPartner && partnerEx) {
        advanced = true;
        workingLive = {
          ...workingLive,
          curIdx: partnerIdx,
          exMenuOpen: undefined,
          pickerMode: undefined,
          lastCompletedExIdx: undefined,
        };
        toastShown = true;
        toast(t('workout.roundDoneReturn', { name: partnerEx.name }));
      } else {
        workingLive = {
          ...workingLive,
          lastCompletedExIdx: undefined,
        };
      }
    }
  } else {
    if (workingLive.restRef?.ei === ei && workingLive.restRef?.si === si) {
      workingLive = clearRestFields(workingLive);
    }
    if (workingLive.lastCompletedExIdx === ei) {
      workingLive = {
        ...workingLive,
        lastCompletedExIdx: undefined,
      };
    }
  }

  if (!wasAllDone && isAllDone(workingLive)) {
    const mins = Math.max(1, Math.round((Date.now() - workingLive.startedAt) / 60000));
    toastShown = true;
    toast(t('workout.allDoneToast', { sets: countDoneSets(workingLive), mins }));
  }

  if (nextDone && prKind && !toastShown) {
    if (prKind === 'weight') toast(t('workout.prToastWeight', { w: r1(s.w) }));
    else if (prKind === 'e1rm') toast(t('workout.prToastE1rm', { e1rm: r1(Math.round(epley(s.w, s.r) * 10) / 10) }));
    else if (prKind === 'reps') toast(t('workout.prToastReps', { r: s.r }));
    else toast(t('workout.prToastTime', { time: formatDurationSec(s.r) }));
  }

  return { nextLive: workingLive, changed: true, advanced, ...(prKind ? { prKind } : {}) };
}
