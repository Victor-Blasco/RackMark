import { trackEvent } from '../lib/analytics';
import { parseDecimal } from '../lib/seed';
import type { Measure, Settings } from '../types';
import { todayIso, type State } from '../ui/shared';
import { persistRecords, persistSettingsState } from './demoSafeStorage';
import { applyRoutineTemplateToState } from './routineTemplate';
import {
  createWizardDraft,
  daysActivityFactor,
  goalCalorieDelta,
  goalPhaseName,
  resolveWizardPhases,
  type WizardDraft,
} from './wizardSelectors';

export { applyRoutineTemplateToState };

/** Dependencias para controlar el asistente de configuración inicial. */
export interface WizardActionDeps {
  getState: () => State;
  getLastRoutine: () => string;
  setLastRoutine: (day: string) => void;
  persist: () => Promise<void>;
  reload: () => Promise<void>;
  render: () => void;
  syncWorkoutRoutineNames: (oldName?: string, newName?: string) => void;
  queueSync: () => void;
  toast: (msg: string) => void;
  openWizardModal: (draft: WizardDraft) => void;
  closeWizardModal: () => void;
}

/** Tipo de retorno completo de las acciones del asistente inicial. */
export type WizardActions = ReturnType<typeof createWizardActions>;

/**
 * Crea las acciones inmutables paso a paso del asistente de bienvenida.
 *
 * @param deps - Puentes de persistencia, sincronización y apertura/cierre de modal.
 * @returns Acciones para abrir, editar pasos, retroceder, omitir y finalizar el wizard.
 */
export function createWizardActions(deps: WizardActionDeps) {
  const getDraft = (): WizardDraft | undefined => {
    const modal = deps.getState().activeModal;
    return modal?.type === 'wizard' ? modal.draft : undefined;
  };

  return {
    open: () => deps.openWizardModal(createWizardDraft(deps.getState())),

    skip() {
      deps.closeWizardModal();
      deps.render();
    },

    back() {
      const w = getDraft();
      if (!w || w.step <= 1) return;
      deps.openWizardModal({ ...w, step: 1, anim: 'prev', error: undefined });
    },

    updateDraft(patch: Partial<WizardDraft>) {
      const w = getDraft();
      if (!w) return;
      deps.openWizardModal({ ...w, ...patch, anim: undefined, error: undefined });
    },

    async submitStep() {
      const state = deps.getState();
      const w = getDraft();
      if (!w) return;

      if (w.step === 1) {
        deps.openWizardModal({ ...w, step: 2, anim: 'next', error: undefined });
        return;
      }

      const age = w.age.trim() ? parseDecimal(w.age) : undefined;
      if (w.age.trim() && (age == null || age < 12 || age > 110)) {
        deps.openWizardModal({ ...w, error: 'Introduce una edad válida (12–110 años).' });
        return;
      }
      const height = w.height.trim() ? parseDecimal(w.height) : undefined;
      if (w.height.trim() && (height == null || height < 100 || height > 250)) {
        deps.openWizardModal({ ...w, error: 'Introduce una altura válida (100–250 cm).' });
        return;
      }
      const weightVal = w.weight.trim() ? parseDecimal(w.weight) : undefined;
      if (w.weight.trim() && (weightVal == null || weightVal < 25 || weightVal > 300)) {
        deps.openWizardModal({ ...w, error: 'Introduce un peso válido (25–300 kg).' });
        return;
      }

      const wasOnboarded = Boolean(state.settings.onboardingCompleted);
      const today = todayIso();
      if (w.templateKey !== 'keep' && w.templateKey !== 'none') {
        applyRoutineTemplateToState(state, w.templateKey, deps.getLastRoutine, deps.setLastRoutine, deps.syncWorkoutRoutineNames, w.daysPerWeek);
        trackEvent('routine_created', { source: 'wizard' });
      }

      const nextProfile: Settings['profile'] = {
        goal: w.goal,
        experience: w.experience,
        daysPerWeek: w.daysPerWeek,
        ...(w.sex === 'hombre' || w.sex === 'mujer' ? { sex: w.sex } : {}),
        ...(age != null ? { age: Math.round(age) } : {}),
        ...(height != null ? { height: Math.round(height) } : {}),
      };

      const nextSettings = {
        ...state.settings,
        profile: nextProfile,
        aiTone: w.aiTone,
        onboardingCompleted: true,
        phases: resolveWizardPhases(state.settings.phases, wasOnboarded, state.strength.length > 0, goalPhaseName(w.goal), today),
      };
      state.calcDraft = { ...state.calcDraft, act: daysActivityFactor(w.daysPerWeek), goal: goalCalorieDelta(w.goal) };

      const bfVal = parseDecimal(w.bf);
      const waistVal = parseDecimal(w.waist);
      if (weightVal != null || bfVal != null || waistVal != null) {
        const m: Measure = { ...(state.measures.find((x) => x.date === today) ?? { date: today }) };
        if (weightVal != null && weightVal >= 20 && weightVal <= 350) m.weight = weightVal;
        if (bfVal != null && bfVal >= 2 && bfVal <= 70) m.bf = bfVal;
        if (waistVal != null && waistVal >= 35 && waistVal <= 220) m.waist = waistVal;
        await persistRecords(state, 'measures', [m]);
      }

      state.activeModal = null;
      await persistSettingsState(state, nextSettings);
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast('Plan listo. Ya puedes empezar tu primera sesión.');
    },
  };
}
