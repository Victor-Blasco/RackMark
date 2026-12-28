import { consumeIsFirstWorkout, setsCountBucket, trackEvent } from '../lib/analytics';
import { findAnalyzedExercise, isTimedExercise, loadTypeOf } from '../lib/analysis';
import { t, tPlural } from '../i18n';
import { norm } from '../lib/seed';
import type { DayName, ExerciseTrait, LiveWorkout, LoadType } from '../types';
import type { State, WorkoutSummary } from '../ui/shared';
import { manualSessionId } from './exerciseCatalog';
import { isCompletedSet } from './draftSetHelpers';
import { buildWorkoutSummary, persistCompletedSession } from './sessionPersistence';
import type { ConfirmModalOpts, ToastAction } from './types';
import { createWorkoutPickerActions } from './workoutPickerActions';
import { createWorkoutRestActions, finalizePendingRest } from './workoutRestActions';
import { isLiveWorkoutInactive, resolveLiveEffectiveEndAt } from './workoutInactivity';
import { initLiveWorkout } from './workoutSelectors';
import { createWorkoutSetActions } from './workoutSetActions';

/** Dependencias necesarias para ejecutar acciones del entrenamiento en vivo. */
export interface WorkoutActionDeps {
  getState: () => State;
  saveLiveOnly: (live?: LiveWorkout) => void;
  commitLive: (live?: LiveWorkout) => void;
  reload: () => Promise<void>;
  setTab: (tab: string) => void;
  queueSync: () => void;
  toast: (msg: string, action?: ToastAction) => void;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
  openNoteModal: (exName: string) => void;
  setLoadType?: (exName: string, loadType: LoadType) => void;
  setExerciseTrait?: (exName: string, patch: Partial<ExerciseTrait>) => void;
  setWeightStep?: (exName: string, step: number) => void;
  saveRoutineRestSec?: (day: DayName, exName: string, restSec: number) => void;
  showSummary: (summary: WorkoutSummary) => void;
  scrollToTop?: () => void;
}

/** Tipo de retorno completo de las acciones de `En vivo`. */
export type LiveWorkoutActions = ReturnType<typeof createLiveWorkoutActions>;

/**
 * Crea el conjunto unificado de acciones reactivas e inmutables para la vista `En vivo`.
 *
 * @param deps - Puentes al estado, persistencia local, navegación y modales.
 * @returns Objeto con métodos tipados para manejar toda la sesión en vivo.
 */
export function createLiveWorkoutActions(deps: WorkoutActionDeps) {
  const getLive = () => deps.getState().liveWorkout;
  let saveInFlight = false;
  let manualSaveConfirmOpen = false;

  const touchLive = (live?: LiveWorkout): LiveWorkout | undefined =>
    live ? { ...live, lastActivityAt: Date.now() } : undefined;
  const saveActivityOnly = (live?: LiveWorkout) => deps.saveLiveOnly(touchLive(live));
  const commitActivity = (live?: LiveWorkout) => deps.commitLive(touchLive(live));

  const persistLiveSession = async (curLive: LiveWorkout, endedAt: number, autoClosed: boolean): Promise<boolean> => {
    const latestState = deps.getState();
    const validEx = curLive.exercises.filter((e) => e.sets.some(isCompletedSet));
    const totalDurMin = Math.max(1, Math.round((endedAt - curLive.startedAt) / 60000));
    const perExDur = validEx.length > 0 ? Math.max(0.2, Math.round((totalDurMin / validEx.length) * 10) / 10) : undefined;
    const baseSid = manualSessionId(curLive.date, curLive.day);
    const hasCollision = latestState.strength.some((r) => r.sessionId === baseSid);
    const sessionId = hasCollision
      ? `${baseSid}-${Math.floor(curLive.startedAt / 1000).toString(36)}`
      : baseSid;

    const saved = await persistCompletedSession(
      latestState,
      {
        sessionId,
        day: curLive.day,
        date: curLive.date,
        exercises: curLive.exercises,
        defaultDurPerEx: perExDur,
        tsBase: curLive.startedAt,
      },
      deps.toast,
    );
    if (!saved) return false;

    const summary = buildWorkoutSummary(latestState, curLive, saved, sessionId, endedAt);
    deps.commitLive(undefined);
    await deps.reload();
    deps.queueSync();

    const mode = curLive.day === 'Libre' ? 'free' : 'live';
    const isFirst = latestState.demoMode ? false : consumeIsFirstWorkout();
    const demo = Boolean(latestState.demoMode);

    if (!autoClosed) {
      if (curLive.day !== 'Libre') {
        deps.setTab(curLive.day);
      }
      deps.showSummary(summary);
      trackEvent('workout_completed', { mode, is_first: isFirst, demo });
      return true;
    }

    trackEvent('workout_completed', { mode, is_first: isFirst, demo, auto_closed: true });
    const afterState = deps.getState();
    const msg = t('workout.autoClosedSaved');
    if (afterState.tab === 'workout' && !afterState.activeModal) {
      deps.showSummary(summary);
      deps.toast(msg);
    } else {
      deps.toast(msg, { label: t('workout.viewSummary'), onAction: () => deps.showSummary(summary) });
    }
    return true;
  };

  const selectExercise = (idx: number) => {
    const live = getLive();
    if (!live?.exercises.length) return;
    deps.commitLive({
      ...live,
      curIdx: Math.min(Math.max(0, idx), live.exercises.length - 1),
      lastCompletedExIdx: undefined,
      pickerMode: undefined,
      exMenuOpen: undefined,
    });
    deps.scrollToTop?.();
  };

  const getExRestSec = (live: LiveWorkout, ei: number) => {
    const ex = live.exercises[ei];
    if (!ex) return undefined;
    if (ex.restSec != null) return ex.restSec;
    if (live.day === 'Libre') return undefined;
    const rows = deps.getState().settings.routines[live.day] ?? [];
    return rows.find((r) => norm(r.name) === norm(ex.name))?.restSec;
  };

  const getExPrContext = (live: LiveWorkout, ei: number) => {
    const ex = live.exercises[ei];
    if (!ex) return undefined;
    const state = deps.getState();
    const hist = findAnalyzedExercise(state.analysis, ex.name);
    const prevSessions = hist ? hist.sessions.filter((s) => s.date < live.date) : [];
    return {
      prevSessions,
      loadType: loadTypeOf(ex.name, state.settings),
      isTimed: isTimedExercise(ex.name, state.settings),
    };
  };

  return {
    ...createWorkoutRestActions(getLive, commitActivity),
    ...createWorkoutSetActions(getLive, saveActivityOnly, commitActivity, deps.toast, getExRestSec, deps.scrollToTop, getExPrContext),
    ...createWorkoutPickerActions(deps.getState, getLive, deps.commitLive, deps.toast, deps.askConfirm),
    selectExercise,

    start(day: DayName | 'Libre' = 'Libre') {
      deps.commitLive(initLiveWorkout(deps.getState(), day));
      trackEvent('live_started', { mode: day === 'Libre' ? 'free' : 'live' });
      deps.scrollToTop?.();
    },

    async discard() {
      const live = getLive();
      if (!live) return;
      const hasDone = live.exercises.some((e) => e.sets.some(isCompletedSet));
      if (hasDone) {
        const confirmed = await deps.askConfirm({
          title: t('workout.discardTitle'),
          message: t('workout.discardMessage'),
          confirmLabel: t('workout.discardConfirm'),
          danger: true,
        });
        if (!confirmed) return;
      }
      const doneCount = live.exercises.reduce((acc, e) => acc + e.sets.filter(isCompletedSet).length, 0);
      deps.commitLive(undefined);
      trackEvent('live_abandoned', { sets_bucket: setsCountBucket(doneCount) });
      deps.toast(t('workout.discardedToast'));
    },

    async save() {
      if (saveInFlight) return;
      const state = deps.getState();
      const live = state.liveWorkout;
      if (!live) return;

      const doneSets = live.exercises.reduce((acc, e) => acc + e.sets.filter(isCompletedSet).length, 0);
      const totalSets = live.exercises.reduce((acc, e) => acc + e.sets.length, 0);
      if (doneSets > 0 && doneSets < totalSets) {
        const pending = totalSets - doneSets;
        manualSaveConfirmOpen = true;
        let confirmed = false;
        try {
          confirmed = await deps.askConfirm({
            title: t('workout.finishTitle'),
            message: tPlural('workout.finishMessage', pending, { done: doneSets, total: totalSets }),
            confirmLabel: t('workout.finishConfirm'),
          });
        } finally {
          manualSaveConfirmOpen = false;
        }
        if (!confirmed) return;
      }

      saveInFlight = true;
      try {
        const latestState = deps.getState();
        const curLive = finalizePendingRest(latestState.liveWorkout ?? live);
        await persistLiveSession(curLive, Date.now(), false);
      } finally {
        saveInFlight = false;
      }
    },

    async closeIfInactive(now = Date.now()): Promise<'saved' | 'discarded' | 'none'> {
      if (saveInFlight || manualSaveConfirmOpen) return 'none';
      const state = deps.getState();
      if (state.tour) return 'none';
      const live = state.liveWorkout;
      if (!live || !isLiveWorkoutInactive(live, now)) return 'none';

      const doneSets = live.exercises.reduce((acc, e) => acc + e.sets.filter(isCompletedSet).length, 0);
      if (doneSets === 0) {
        deps.commitLive(undefined);
        trackEvent('live_abandoned', { sets_bucket: setsCountBucket(0), reason: 'inactivity' });
        deps.toast(t('workout.autoClosedEmpty'));
        return 'discarded';
      }

      saveInFlight = true;
      try {
        const endedAt = resolveLiveEffectiveEndAt(live, now);
        const restEndAt = live.restPausedRemSec == null && live.restUntil != null && Number.isFinite(live.restUntil)
          ? Math.min(now, live.restUntil)
          : endedAt;
        const curLive = finalizePendingRest(live, restEndAt);
        const saved = await persistLiveSession(curLive, endedAt, true);
        return saved ? 'saved' : 'none';
      } finally {
        saveInFlight = false;
      }
    },

    prevExercise() {
      const live = getLive();
      if (live && live.curIdx > 0) selectExercise(live.curIdx - 1);
    },

    nextExercise() {
      const live = getLive();
      if (live && live.curIdx < live.exercises.length - 1) selectExercise(live.curIdx + 1);
    },

    openFixedNote: (exName: string) => deps.openNoteModal(exName),
    setLoadType: (exName: string, loadType: LoadType) => deps.setLoadType?.(exName, loadType),
    setExerciseTrait: (exName: string, patch: Partial<ExerciseTrait>) => deps.setExerciseTrait?.(exName, patch),
    setWeightStep: (exName: string, step: number) => deps.setWeightStep?.(exName, step),
    saveExerciseRestToRoutine: (ei: number, sec: number) => {
      const live = getLive();
      const ex = live?.exercises[ei];
      if (!live || !ex) return;
      const clamped = Math.min(600, Math.max(15, Math.round(sec || 90)));
      commitActivity({
        ...live,
        exercises: live.exercises.map((item, idx) => (idx === ei ? { ...item, restSec: clamped } : item)),
      });
      if (live.day !== 'Libre') {
        deps.saveRoutineRestSec?.(live.day, ex.name, clamped);
      }
    },
  };
}
