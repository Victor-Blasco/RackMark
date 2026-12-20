import { useAppStore } from '../../store/appStore';
import { buildBodyViewModel } from '../../store/bodySelectors';
import { buildSessionDetail } from '../../store/sessionDetailSelectors';
import { buildVolumeDetail } from '../../store/volumeDetailSelectors';
import { resolveActiveModal } from '../../store/types';
import { routineNames, type State } from '../../ui/shared';
import { AuthModal } from './AuthModal';
import { ConfirmModal } from './ConfirmModal';
import { ExerciseModal } from './ExerciseModal';
import { ExercisePickerModals } from './ExercisePickerModals';
import { MeasureModal } from './MeasureModal';
import { NoteModal } from './NoteModal';
import { RoutineExerciseModal } from './RoutineExerciseModal';
import { RoutineModal } from './RoutineModal';
import { SessionDetailModal } from './SessionDetailModal';
import { TourPromptModal } from './TourPromptModal';
import { VolumeMuscleModal } from './VolumeMuscleModal';
import { WellbeingModal } from './WellbeingModal';
import { WizardModal } from './WizardModal';
import { WorkoutSummaryModal } from './WorkoutSummaryModal';

interface ModalHostProps {
  /** Estado explícito opcional (útil en `renderToString` durante tests). */
  state?: State;
}

/**
 * Renderiza declarativamente todos los modales definidos en `ActiveModal`.
 */
export function ModalHost({ state: propState }: ModalHostProps) {
  const store = useAppStore();
  const state = propState ?? store.state;
  const modal = resolveActiveModal(state);
  if (!modal) return null;

  switch (modal.type) {
    case 'auth':
      return (
        <AuthModal
          initialMode={modal.mode}
          demoMode={state.demoMode}
          disabled={state.syncing}
          onGoogleLogin={store.dataSync.cloudLogin}
          onEmailLogin={store.dataSync.cloudEmailLogin}
          onEmailSignUp={store.dataSync.cloudEmailSignUp}
          onResetPassword={store.dataSync.cloudResetPassword}
          onExitDemo={store.exitDemoMode}
          onClose={store.closeModal}
        />
      );
    case 'confirm':
      return (
        <ConfirmModal
          title={modal.title}
          message={modal.message}
          confirmLabel={modal.confirmLabel}
          danger={modal.danger}
          onConfirm={() => {
            store.resolveConfirm(true);
          }}
          onCancel={() => store.resolveConfirm(false)}
        />
      );
    case 'note':
      return (
        <NoteModal
          exName={modal.exName}
          value={modal.value}
          onSave={(val) => store.saveNoteModal(modal.exName, val)}
          onClose={store.closeModal}
        />
      );
    case 'measure': {
      const measureState = modal.date && !state.measureDate ? { ...state, measureDate: modal.date } : state;
      return (
        <MeasureModal
          vm={buildBodyViewModel(measureState)}
          onChangeDate={store.analytics.setMeasureDate}
          onClearDate={store.analytics.clearMeasureDate}
          onTogglePerim={store.analytics.toggleMeasurePerim}
          onUpdateDraft={store.analytics.updateMeasureDraft}
          onSubmitMeasure={store.analytics.saveMeasure}
          onClose={store.closeModal}
        />
      );
    }
    case 'wellbeing':
      return (
        <WellbeingModal
          initialDate={modal.date}
          wellbeing={state.wellbeing}
          onSave={store.analytics.saveWellbeing}
          onDelete={store.analytics.deleteWellbeing}
          onClose={store.closeModal}
        />
      );
    case 'sessionDetail':
      return (
        <SessionDetailModal
          detail={buildSessionDetail(state, modal.sessionId)}
          onEditSession={(id, date, day) => void store.log.editHistorySession(id, date, day)}
          onClose={store.closeModal}
        />
      );
    case 'volumeDetail':
      return (
        <VolumeMuscleModal
          detail={buildVolumeDetail(state, modal.muscle, modal.weekStart)}
          onInspectSession={store.openSessionDetail}
          onOpenWeekSessions={(weekStart) => store.analytics.openSessionsFromVolume(weekStart)}
          onClose={store.closeModal}
        />
      );
    case 'tourPrompt':
      return (
        <TourPromptModal
          onStartTour={store.tour.start}
          onDismiss={store.tour.dismissPrompt}
        />
      );
    case 'workoutSummary':
      return (
        <WorkoutSummaryModal
          summary={modal.summary}
          routineExNames={modal.summary.day !== 'Libre' ? (state.settings.routines[modal.summary.day] ?? []).map((r) => r.name) : []}
          onAddExtraToRoutine={(day, name, sets, reps) => void store.plan.quickAddToRoutine(day, name, sets, reps)}
          onSaveSessionNote={(sid, note) => void store.saveSessionNote(sid, note)}
          onClose={store.closeWorkoutSummary}
        />
      );
    case 'wizard':
      return (
        <WizardModal
          draft={modal.draft}
          onboardingCompleted={state.settings.onboardingCompleted}
          hasRoutines={Object.keys(state.settings.routines).length > 0}
          onPatch={store.wizard.updateDraft}
          onBack={store.wizard.back}
          onSubmitStep={store.wizard.submitStep}
          onSkip={store.wizard.skip}
        />
      );
    case 'routine':
      return (
        <RoutineModal
          mode={modal.mode}
          initialName={modal.name}
          initialSub={modal.sub}
          initialColor={modal.color}
          onSave={store.plan.saveRoutineModal}
          onClose={store.closeModal}
        />
      );
    case 'exercise':
      return (
        <ExerciseModal
          routines={routineNames(state.settings)}
          defaultRoutine={modal.routine ?? ''}
          initialName={modal.initialName}
          fromLog={modal.fromLog}
          onSave={store.plan.saveExerciseModal}
          onClose={store.closeModal}
        />
      );
    case 'routineExercise': {
      const list = state.settings.routines[modal.day] ?? [];
      const row = list[modal.rowIdx];
      if (!row) return null;
      return (
        <RoutineExerciseModal
          day={modal.day}
          rowIdx={modal.rowIdx}
          totalRows={list.length}
          exercise={row}
          onSave={(nextEx) => store.plan.saveRoutineExercise(modal.day, modal.rowIdx, nextEx)}
          onMove={(dir) => void store.plan.moveRoutineRow(modal.day, modal.rowIdx, dir)}
          onDelete={() => void store.plan.deleteRoutineRow(modal.day, modal.rowIdx)}
          onClose={store.closeModal}
        />
      );
    }
    default:
      return <ExercisePickerModals state={state} modal={modal} store={store} />;
  }
}
