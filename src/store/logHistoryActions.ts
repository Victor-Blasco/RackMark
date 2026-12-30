import { t, tPlural } from '../i18n';
import { consumeIsFirstWorkout, trackEvent } from '../lib/analytics';
import type { DayName, LogDraft } from '../types';
import type { State } from '../ui/shared';
import { persistRecords, removeRecords } from './demoSafeStorage';
import { manualSessionId } from './exerciseCatalog';
import { initLogDraft } from './logSelectors';
import { buildWorkoutSummary, persistCompletedSession } from './sessionPersistence';
import { humanizeError, type ConfirmModalOpts, type ToastAction, type WorkoutSummary } from './types';

/** Subconjunto de dependencias necesarias para guardar, editar o borrar sesiones en el historial. */
export interface LogHistoryDeps {
  getState: () => State;
  commitDraft: (draft?: LogDraft) => void;
  reload: () => Promise<void>;
  setTab: (tab: string) => void;
  queueSync: () => void;
  toast: (msg: string, action?: ToastAction) => void;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
  showSummary?: (summary: WorkoutSummary) => void;
  scrollToTop?: () => void;
}

/**
 * Crea las acciones de persistencia y gestión del historial de `Registrar hecho`.
 *
 * @param deps - Puentes de estado, almacenamiento local y sincronización.
 * @param ensureDraft - Garantiza un borrador activo.
 * @param confirmSwitchDraft - Confirma descartar cambios antes de cargar otra sesión.
 * @returns Manejadores para guardar, editar y eliminar sesiones históricas.
 */
export function createLogHistoryActions(
  deps: LogHistoryDeps,
  ensureDraft: () => LogDraft,
  confirmSwitchDraft: (nextDay: DayName | 'Libre', nextDate: string, nextSessionId?: string) => Promise<boolean>,
) {
  return {
    async saveSession() {
      const state = deps.getState();
      const draft = ensureDraft();
      const hasAnyDone = draft.exercises.some((ex) => ex.sets.some((s) => s.done && s.r > 0));
      const unmarkedWithNotes = draft.exercises.filter(
        (ex) => ex.note.trim().length > 0 && !ex.sets.some((s) => s.done && s.r > 0),
      );
      if (hasAnyDone && unmarkedWithNotes.length > 0) {
        const names = unmarkedWithNotes.map((e) => e.name).join(', ');
        const confirmed = await deps.askConfirm({
          title: t('log.unmarkedWithNotesTitle'),
          message: t('log.unmarkedWithNotesMsg', { names }),
          confirmLabel: t('log.saveWithoutThem'),
          danger: true,
        });
        if (!confirmed) return;
      }
      const sessionId = draft.sessionId ?? manualSessionId(draft.date, draft.day);
      const legacySid = `manual-${draft.date}`;
      const isEdit = state.strength.some(
        (r) =>
          r.sessionId === sessionId ||
          (r.id.startsWith('manual-') && r.sessionId === legacySid && (r.day ?? 'Libre') === draft.day),
      );
      const saved = await persistCompletedSession(
        state,
        {
          sessionId,
          day: draft.day,
          date: draft.date,
          exercises: draft.exercises,
          replaceExisting: true,
        },
        deps.toast,
      );
      if (!saved) return;
      const summary = !isEdit && deps.showSummary
        ? buildWorkoutSummary(state, { ...draft, startedAt: undefined }, saved, sessionId)
        : null;
      const savedDay = draft.day;
      deps.commitDraft(undefined);
      await deps.reload();
      if (savedDay !== 'Libre') deps.setTab(savedDay);
      deps.queueSync();
      trackEvent('workout_completed', {
        mode: savedDay === 'Libre' ? 'free' : 'log',
        is_first: state.demoMode ? false : consumeIsFirstWorkout(),
        demo: Boolean(state.demoMode),
        is_edit: isEdit,
      });
      if (summary && deps.showSummary) {
        deps.showSummary(summary);
      } else {
        deps.toast(tPlural('log.savedToast', saved));
      }
    },

    async editHistorySession(sessionId: string, date: string, day: DayName | 'Libre') {
      const nextDay = day || 'Libre';
      if (!(await confirmSwitchDraft(nextDay, date, sessionId || undefined))) return;
      deps.commitDraft(initLogDraft(deps.getState(), nextDay, date, sessionId || undefined));
      if (deps.getState().tab !== 'log') deps.setTab('log');
      deps.scrollToTop?.();
    },

    async deleteHistorySession(sessionId: string, date: string) {
      const state = deps.getState();
      const toDel = sessionId
        ? state.strength.filter((r) => r.sessionId === sessionId)
        : state.strength.filter((r) => r.date === date);
      if (!toDel.length) return;
      const confirmed = await deps.askConfirm({
        title: t('log.deleteTitle', { date }),
        message: tPlural('log.deleteMsg', toDel.length),
        confirmLabel: t('log.deleteConfirm'),
        danger: true,
      });
      if (!confirmed) return;
      const latestState = deps.getState();
      const freshToDel = sessionId
        ? latestState.strength.filter((r) => r.sessionId === sessionId)
        : latestState.strength.filter((r) => r.date === date);
      if (!freshToDel.length) return;
      const deletedRows = freshToDel.map((r) => structuredClone(r));
      const deletedAt = Date.now();
      await removeRecords(latestState, 'strength', freshToDel.map((r) => ({ key: r.id, date: r.date })), deletedAt);
      await deps.reload();
      const curDraft = deps.getState().logDraft;
      const editingDeleted = curDraft && (sessionId ? curDraft.sessionId === sessionId : curDraft.date === date);
      deps.commitDraft(editingDeleted ? undefined : curDraft);
      if (editingDeleted) deps.setTab('home');
      deps.queueSync();
      let undone = false;
      deps.toast(t('log.deletedToast'), {
        label: t('workout.undo'),
        durationMs: 8000,
        onAction: () => {
          if (undone) return;
          undone = true;
          const restoreAt = Math.max(Date.now(), deletedAt + 1);
          void (async () => {
            await persistRecords(deps.getState(), 'strength', deletedRows, restoreAt);
            await deps.reload();
            deps.queueSync();
            deps.toast(t('log.restoredToast'));
          })().catch((e) => {
            undone = false;
            deps.toast(t('log.undoError', { error: humanizeError(e) }));
          });
        },
      });
    },
  };
}
