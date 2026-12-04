import { isValidTab } from './navigation';
import { buildTourDemoLiveWorkout, markTourSeen, TOUR_STEPS } from './tourSteps';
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
 * Crea la máquina de estados inmutable del spotlight tour de 9 pasos.
 *
 * @param deps - Puentes de estado, navegación, renderizado y avisos.
 * @returns Métodos para iniciar, avanzar, retroceder, omitir o finalizar el tutorial.
 */
export function createTourActions(deps: TourActionDeps) {
  const closeAndReturn = (completed: boolean) => {
    const S = deps.getState();
    const fallback = S.tour?.returnTab && S.tour.returnTab !== 'tour' && isValidTab(S, S.tour.returnTab)
      ? S.tour.returnTab
      : 'home';
    S.liveWorkout = S.tour?.savedLiveWorkout;
    S.planTab = S.tour?.savedPlanTab;
    markTourSeen();
    S.tour = undefined;
    deps.setTab(fallback);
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
    S.tour = {
      stepIdx: clamped,
      returnTab: prevReturn,
      savedLiveWorkout: S.tour?.savedLiveWorkout,
      savedPlanTab: S.tour?.savedPlanTab,
    };
    S.liveWorkout = step.demoLive ? buildTourDemoLiveWorkout(S) : undefined;
    if (step.planTab) S.planTab = step.planTab;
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
        savedPlanTab: S.planTab,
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

    dismissPrompt() {
      const S = deps.getState();
      markTourSeen();
      if (S.activeModal?.type === 'tourPrompt') S.activeModal = null;
      deps.render();
      deps.toast('Cuando quieras puedes lanzar el tutorial desde Ajustes.');
    },
  };
}
