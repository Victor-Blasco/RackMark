import { t, tDayName } from '../i18n';
import { trackEvent } from '../lib/analytics';
import type { DayName, LiveWorkout, LogDraft } from '../types';
import { routineNames, todayIso, type State } from '../ui/shared';
import { confirmStartOverRemoteWear, confirmSwitchLogDraft } from './draftSetHelpers';
import { initLogDraft } from './logSelectors';
import type { ConfirmModalOpts } from './types';
import { initLiveWorkout } from './workoutSelectors';

/** Dependencias para lanzar entrenos, limpiar borradores y sincronizar nombres de rutina. */
export interface WorkoutLaunchDeps {
  getState: () => State;
  setTab: (tab: string) => void;
  render: () => void;
  saveDraft: (draft?: LogDraft) => void;
  saveLive: (live?: LiveWorkout) => void;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
  scrollToTop?: () => void;
}

/** Tipo de retorno del lanzador de sesiones en vivo y registro manual. */
export type WorkoutLaunchActions = ReturnType<typeof createWorkoutLaunchActions>;

/** Devuelve un aviso contextual si alguna rutina afectada tiene un entreno o borrador activo. */
export function activeWorkoutWarning(state: State, removedNames: string[]): string | undefined {
  const removed = new Set(removedNames);
  const activeDay = [state.liveWorkout?.day, state.logDraft?.day].find((d): d is string => Boolean(d && removed.has(d)));
  if (!activeDay) return undefined;
  return t('workout.activeWarn', { day: tDayName(activeDay) });
}

/**
 * Gestiona la apertura y limpieza de sesiones (`En vivo` y `Registrar hecho`) sin depender de `workoutController`.
 *
 * @param deps - Puentes de estado, persistencia temporal en `localStorage` y confirmaciones.
 * @returns Métodos declarativos para lanzar rutinas o limpiar borradores activos.
 */
export function createWorkoutLaunchActions(deps: WorkoutLaunchDeps) {
  const state = () => deps.getState();

  const confirmSwitchDraft = (nextDay: DayName | 'Libre', nextDate: string) =>
    confirmSwitchLogDraft(state().logDraft, nextDay, nextDate, deps.askConfirm);

  return {
    clearActiveWorkouts() {
      const S = state();
      S.logDraft = undefined;
      deps.saveDraft(undefined);
      S.liveWorkout = undefined;
      deps.saveLive(undefined);
    },

    syncWorkoutRoutineNames(oldName?: string, newName?: string) {
      const S = state();
      if (oldName && newName) {
        if (S.logDraft?.day === oldName) {
          S.logDraft = { ...S.logDraft, day: newName };
          deps.saveDraft(S.logDraft);
        }
        if (S.liveWorkout?.day === oldName) {
          S.liveWorkout = { ...S.liveWorkout, day: newName };
          deps.saveLive(S.liveWorkout);
        }
        return;
      }
      if (S.liveWorkout && S.liveWorkout.day !== 'Libre' && !S.settings.routines[S.liveWorkout.day]) {
        S.liveWorkout = { ...S.liveWorkout, day: 'Libre' };
        deps.saveLive(S.liveWorkout);
      }
      if (S.logDraft && S.logDraft.day !== 'Libre' && !S.settings.routines[S.logDraft.day]) {
        S.logDraft = { ...S.logDraft, day: 'Libre' };
        deps.saveDraft(S.logDraft);
      }
    },

    async startWorkoutDay(day?: DayName) {
      const S = state();
      if (day) {
        if (S.liveWorkout && S.liveWorkout.day !== day) {
          const hasDone = S.liveWorkout.exercises.some((e) => e.sets.some((s) => s.done && s.r > 0));
          if (hasDone) {
            const ok = await deps.askConfirm({
              title: t('workout.inProgressTitle'),
              message: t('workout.inProgressMessage', { current: tDayName(S.liveWorkout.day), next: tDayName(day) }),
              confirmLabel: t('workout.startNewConfirm'),
              danger: true,
            });
            if (!ok) {
              deps.setTab('workout');
              deps.render();
              return;
            }
          }
        }
        if (!S.liveWorkout && S.remoteWearLive?.status === 'active') {
          const ok = await confirmStartOverRemoteWear(S.remoteWearLive, day, deps.askConfirm);
          if (!ok) {
            deps.setTab('workout');
            deps.render();
            return;
          }
        }
        if (!S.liveWorkout || S.liveWorkout.day !== day) {
          S.liveWorkout = initLiveWorkout(S, day);
          deps.saveLive(S.liveWorkout);
          trackEvent('live_started', { mode: 'live' });
        }
      }
      deps.setTab('workout');
      deps.render();
      deps.scrollToTop?.();
    },

    async openLogDay(day?: DayName) {
      const S = state();
      const today = todayIso();
      if (day) {
        const sameDraft = S.logDraft && S.logDraft.day === day && S.logDraft.date === today;
        if (!sameDraft) {
          if (!(await confirmSwitchDraft(day, today))) return;
          S.logDraft = initLogDraft(S, day, today);
          deps.saveDraft(S.logDraft);
        }
      } else if (!S.logDraft) {
        S.logDraft = initLogDraft(S, routineNames(S.settings)[0] ?? 'Libre', today);
        deps.saveDraft(S.logDraft);
      }
      deps.setTab('log');
      deps.render();
      deps.scrollToTop?.();
    },
  };
}
