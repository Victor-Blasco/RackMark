import { t } from '../i18n';
import { isValidIsoDate, norm } from '../lib/seed';
import type { DayName, ExerciseTrait, LoadType, LogDraft, LogExDraft } from '../types';
import { routineNames, todayIso, type State } from '../ui/shared';
import { confirmSwitchLogDraft, linkExercisesSuperset, unlinkExerciseSuperset } from './draftSetHelpers';
import { defaultSetsForEx } from './exerciseCatalog';
import { createLogHistoryActions } from './logHistoryActions';
import { createLogInputActions } from './logInputActions';
import { initLogDraft } from './logSelectors';
import { createLogSetActions } from './logSetActions';
import type { ConfirmModalOpts, ToastAction, WorkoutSummary } from './types';

/** Dependencias necesarias para ejecutar acciones en `Registrar hecho`. */
export interface LogActionDeps {
  getState: () => State;
  saveDraftOnly: (draft?: LogDraft) => void;
  commitDraft: (draft?: LogDraft) => void;
  reload: () => Promise<void>;
  setTab: (tab: string) => void;
  queueSync: () => void;
  toast: (msg: string, action?: ToastAction) => void;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
  openNoteModal: (exName: string) => void;
  setLoadType?: (exName: string, loadType: LoadType) => void;
  setExerciseTrait?: (exName: string, patch: Partial<ExerciseTrait>) => void;
  setWeightStep?: (exName: string, step: number) => void;
  onStartLiveTab: () => void;
  onOpenExercisePicker: (supersetForIdx?: number) => void;
  showSummary?: (summary: WorkoutSummary) => void;
  scrollToTop?: () => void;
}

/** Tipo de retorno completo de las acciones de `Registrar hecho`. */
export type LogWorkoutActions = ReturnType<typeof createLogWorkoutActions>;

/**
 * Crea el conjunto de acciones reactivas e inmutables para `Registrar hecho`.
 *
 * @param deps - Puentes al estado, persistencia, confirmaciones y navegación.
 * @returns Métodos tipados para editar borradores históricos sin temporizadores activos.
 */
export function createLogWorkoutActions(deps: LogActionDeps) {
  const ensureDraft = (): LogDraft => {
    const state = deps.getState();
    return state.logDraft ?? initLogDraft(state, routineNames(state.settings)[0] ?? 'Libre', todayIso());
  };

  const confirmSwitchDraft = (nextDay: DayName | 'Libre', nextDate: string, nextSessionId?: string) =>
    confirmSwitchLogDraft(deps.getState().logDraft, nextDay, nextDate, deps.askConfirm, nextSessionId);

  return {
    ...createLogSetActions(ensureDraft, deps.commitDraft, deps.toast),
    ...createLogInputActions(ensureDraft, deps.saveDraftOnly, deps.commitDraft),
    ...createLogHistoryActions(deps, ensureDraft, confirmSwitchDraft),
    openLiveWorkoutTab: () => deps.onStartLiveTab(),
    openExercisePicker: (supersetForIdx?: number) => {
      if (!deps.getState().logDraft) deps.saveDraftOnly(ensureDraft());
      deps.onOpenExercisePicker(typeof supersetForIdx === 'number' ? supersetForIdx : undefined);
    },
    openFixedNote: (exName: string) => deps.openNoteModal(exName),

    async changeDate(rawDate: string) {
      const state = deps.getState();
      if (!isValidIsoDate(rawDate)) {
        deps.toast(t('log.invalidDate'));
        deps.commitDraft(state.logDraft);
        return;
      }
      const day = ensureDraft().day;
      if (!(await confirmSwitchDraft(day, rawDate))) {
        deps.commitDraft(deps.getState().logDraft);
        return;
      }
      deps.commitDraft(initLogDraft(deps.getState(), day, rawDate));
    },

    async selectDay(day: DayName | 'Libre') {
      const date = ensureDraft().date;
      if (!(await confirmSwitchDraft(day, date))) return;
      deps.commitDraft(initLogDraft(deps.getState(), day, date));
    },

    async resetDraft() {
      const confirmed = await deps.askConfirm({
        title: t('log.resetTitle'),
        message: t('log.resetMessage'),
        confirmLabel: t('log.resetConfirm'),
        danger: true,
      });
      if (!confirmed) return;
      const cur = ensureDraft();
      deps.commitDraft(initLogDraft(deps.getState(), cur.day, cur.date, cur.sessionId));
    },

    async discardDraft() {
      const cur = deps.getState().logDraft;
      if (cur?.dirty) {
        const confirmed = await deps.askConfirm({
          title: t('log.exitUnsavedTitle'),
          message: t('log.exitUnsavedMessage'),
          confirmLabel: t('log.exitUnsavedTitle'),
          danger: true,
        });
        if (!confirmed) return;
      }
      const prev = deps.getState().prevTab;
      deps.commitDraft(undefined);
      deps.setTab(prev && prev !== 'log' ? prev : 'home');
      if (cur) deps.toast(t('log.discardedToast'));
    },

    addExerciseByName(rawName: string, fallbackSets?: number, fallbackReps?: number) {
      const clean = rawName.trim();
      if (!clean) return;
      const state = deps.getState();
      const draft = ensureDraft();
      if (draft.exercises.some((e) => norm(e.name) === norm(clean))) {
        deps.toast(t('log.alreadyInSession', { name: clean }));
        return;
      }
      const nextEx: LogExDraft = {
        name: clean,
        done: false,
        sets: defaultSetsForEx(state, clean, fallbackSets, fallbackReps, false),
        note: '',
      };
      deps.commitDraft({ ...draft, dirty: true, exercises: [...draft.exercises, nextEx] });
    },

    addExerciseInSuperset(ei: number, rawName: string, fallbackSets?: number, fallbackReps?: number) {
      const clean = rawName.trim();
      if (!clean) return;
      const state = deps.getState();
      const draft = ensureDraft();
      const source = draft.exercises[ei];
      if (!source) return;
      const existingIdx = draft.exercises.findIndex((e) => norm(e.name) === norm(clean));
      let nextExercises = draft.exercises;
      let partnerIdx = existingIdx;
      if (existingIdx < 0) {
        const nextEx: LogExDraft = {
          name: clean,
          done: false,
          sets: defaultSetsForEx(state, clean, fallbackSets, fallbackReps, false),
          note: '',
        };
        partnerIdx = draft.exercises.length;
        nextExercises = [...draft.exercises, nextEx];
      } else if (existingIdx === ei) {
        return;
      }
      const linked = linkExercisesSuperset(nextExercises, ei, partnerIdx);
      if (!linked) return;
      const partner = linked[partnerIdx];
      deps.commitDraft({ ...draft, dirty: true, exercises: linked });
      deps.toast(t('workout.supersetLinked', { a: source.name, b: partner.name }));
    },

    linkSuperset(ei: number, partnerIdx: number) {
      const draft = ensureDraft();
      const a = draft.exercises[ei];
      const b = draft.exercises[partnerIdx];
      const nextExercises = linkExercisesSuperset(draft.exercises, ei, partnerIdx);
      if (!a || !b || !nextExercises) return;
      deps.commitDraft({ ...draft, dirty: true, exercises: nextExercises });
      deps.toast(t('workout.supersetLinked', { a: a.name, b: b.name }));
    },

    unlinkSuperset(ei: number) {
      const draft = ensureDraft();
      const nextExercises = unlinkExerciseSuperset(draft.exercises, ei);
      if (!nextExercises) return;
      deps.commitDraft({ ...draft, dirty: true, exercises: nextExercises });
      deps.toast(t('workout.supersetUnlinked'));
    },

    setLoadType: (exName: string, loadType: LoadType) => deps.setLoadType?.(exName, loadType),
    setExerciseTrait: (exName: string, patch: Partial<ExerciseTrait>) => deps.setExerciseTrait?.(exName, patch),
    setWeightStep: (exName: string, step: number) => deps.setWeightStep?.(exName, step),
  };
}
