import { isValidTab } from './navigation';
import { buildTourDemoLiveWorkout, buildTourDemoRoutines, markTourSeen, TOUR_STEPS } from './tourSteps';
import type { State } from './types';

/** Dependencias necesarias para controlar el flujo del tutorial guiado. */
export interface TourActionDeps {
  getState: () => State;
  setTab: (tab: string) => void;
  render: () => void;
  toast: (msg: string) => void;
}

/** Tipo de retorno completo de las acciones del tutorial guiado. */
export type TourActions = ReturnType<typeof createTourActions>;

/**
 * Crea la máquina de estados inmutable del spotlight tour de 6 pasos.
 *
 * @param deps - Puentes de estado, navegación, renderizado y avisos.
 * @returns Métodos para iniciar, avanzar, retroceder, omitir o finalizar el tutorial.
 */
export function createTourActions(deps: TourActionDeps) {
  const closeAndReturn = (completed: boolean) => {
    const S = deps.getState();
    const hadLive = Boolean(S.tour?.savedLiveWorkout);
    const rawReturn = S.tour?.returnTab && S.tour.returnTab !== 'tour' && isValidTab(S, S.tour.returnTab)
      ? S.tour.returnTab
      : 'home';
    const targetTab = completed && rawReturn === 'home' && !hadLive ? 'workout' : rawReturn;
    S.liveWorkout = S.tour?.savedLiveWorkout;
    if (S.tour?.savedRoutines) S.settings = { ...S.settings, routines: S.tour.savedRoutines };
    markTourSeen();
    S.tour = undefined;
    deps.setTab(targetTab);
    deps.toast(
      completed
        ? 'Tutorial completado. Puedes repetirlo cuando quieras en Ajustes.'
        : 'Tutorial omitido. Puedes verlo cuando quieras en Ajustes.',
    );
  };

  const applyStepState = (S: State, nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    const step = TOUR_STEPS[clamped];
    if (!step) return;
    const prevReturn = S.tour?.returnTab ?? (isValidTab(S, S.tab) ? S.tab : 'home');
    const savedRoutines = S.tour?.savedRoutines ?? S.settings.routines;
    S.tour = {
      stepIdx: clamped,
      returnTab: prevReturn,
      savedLiveWorkout: S.tour?.savedLiveWorkout,
      savedRoutines,
    };
    S.liveWorkout = step.demoLive ? buildTourDemoLiveWorkout(S) : undefined;
    const hasUserRoutines = Object.values(savedRoutines).some((rows) => rows.length > 0);
    S.settings = {
      ...S.settings,
      routines: step.demoRoutine && !hasUserRoutines ? buildTourDemoRoutines() : savedRoutines,
    };
    deps.setTab(step.resolveTab(S));
  };

  return {
    start() {
      const S = deps.getState();
      const returnTab = isValidTab(S, S.tab) ? S.tab : 'home';
      S.activeModal = null;
      S.tour = {
        stepIdx: 0,
        returnTab,
        savedLiveWorkout: S.liveWorkout,
        savedRoutines: S.settings.routines,
      };
      applyStepState(S, 0);
    },

    next() {
      const S = deps.getState();
      if (!S.tour) return;
      if (S.tour.stepIdx >= TOUR_STEPS.length - 1) {
        closeAndReturn(true);
        return;
      }
      applyStepState(S, S.tour.stepIdx + 1);
    },

    prev() {
      const S = deps.getState();
      if (!S.tour || S.tour.stepIdx <= 0) return;
      applyStepState(S, S.tour.stepIdx - 1);
    },

    skip: () => closeAndReturn(false),
    finish: () => closeAndReturn(true),
  };
}
