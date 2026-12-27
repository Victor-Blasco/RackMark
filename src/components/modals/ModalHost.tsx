import { lazy, Suspense } from 'preact/compat';
import { isTimedExercise } from '../../lib/analysis';
import { useAppStore } from '../../store/appStore';
import { buildBodyViewModel } from '../../store/bodySelectors';
import { buildSessionDetail } from '../../store/sessionDetailSelectors';
import { buildVolumeDetail } from '../../store/volumeDetailSelectors';
import { resolveActiveModal } from '../../store/types';
import { routineNames, type State } from '../../ui/shared';

const AuthModal = lazy(() => import('./AuthModal').then((m) => ({ default: m.AuthModal })));
const CardioModal = lazy(() => import('./CardioModal').then((m) => ({ default: m.CardioModal })));
const ConfirmModal = lazy(() => import('./ConfirmModal').then((m) => ({ default: m.ConfirmModal })));
const ExerciseModal = lazy(() => import('./ExerciseModal').then((m) => ({ default: m.ExerciseModal })));
const ExercisePickerModals = lazy(() => import('./ExercisePickerModals').then((m) => ({ default: m.ExercisePickerModals })));
const MeasureModal = lazy(() => import('./MeasureModal').then((m) => ({ default: m.MeasureModal })));
const NoteModal = lazy(() => import('./NoteModal').then((m) => ({ default: m.NoteModal })));
const RoutineExerciseModal = lazy(() => import('./RoutineExerciseModal').then((m) => ({ default: m.RoutineExerciseModal })));
const RoutineModal = lazy(() => import('./RoutineModal').then((m) => ({ default: m.RoutineModal })));
const SessionDetailModal = lazy(() => import('./SessionDetailModal').then((m) => ({ default: m.SessionDetailModal })));
const VolumeMuscleModal = lazy(() => import('./VolumeMuscleModal').then((m) => ({ default: m.VolumeMuscleModal })));
const WellbeingModal = lazy(() => import('./WellbeingModal').then((m) => ({ default: m.WellbeingModal })));
const WizardModal = lazy(() => import('./WizardModal').then((m) => ({ default: m.WizardModal })));
const WorkoutSummaryModal = lazy(() => import('./WorkoutSummaryModal').then((m) => ({ default: m.WorkoutSummaryModal })));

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

  let content = null;
  switch (modal.type) {
    case 'auth':
      content = (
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
      break;
    case 'confirm':
      content = (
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
      break;
    case 'note':
      content = (
        <NoteModal
          exName={modal.exName}
          value={modal.value}
          onSave={(val) => store.saveNoteModal(modal.exName, val)}
          onClose={store.closeModal}
        />
      );
      break;
    case 'measure': {
      const measureState = modal.date && !state.measureDate ? { ...state, measureDate: modal.date } : state;
      content = (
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
      break;
    }
    case 'wellbeing':
      content = (
        <WellbeingModal
          initialDate={modal.date}
          wellbeing={state.wellbeing}
          onSave={store.analytics.saveWellbeing}
          onDelete={store.analytics.deleteWellbeing}
          onClose={store.closeModal}
        />
      );
      break;
    case 'cardio': {
      const existing = modal.id ? state.cardio.find((c) => c.id === modal.id) : undefined;
      content = (
        <CardioModal
          existing={existing}
          initialDate={modal.date}
          onSave={store.analytics.saveCardio}
          onDelete={store.analytics.deleteCardio}
          onClose={store.closeModal}
        />
      );
      break;
    }
    case 'sessionDetail':
      content = (
        <SessionDetailModal
          detail={buildSessionDetail(state, modal.sessionId)}
          onEditSession={(id, date, day) => void store.log.editHistorySession(id, date, day)}
          onClose={store.closeModal}
        />
      );
      break;
    case 'volumeDetail':
      content = (
        <VolumeMuscleModal
          detail={buildVolumeDetail(state, modal.muscle, modal.weekStart)}
          onInspectSession={store.openSessionDetail}
          onOpenWeekSessions={(weekStart) => store.analytics.openSessionsFromVolume(weekStart)}
          onClose={store.closeModal}
        />
      );
      break;
    case 'workoutSummary':
      content = (
        <WorkoutSummaryModal
          summary={modal.summary}
          routineExNames={modal.summary.day !== 'Libre' ? (state.settings.routines[modal.summary.day] ?? []).map((r) => r.name) : []}
          onAddExtraToRoutine={(day, name, sets, reps) => void store.plan.quickAddToRoutine(day, name, sets, reps)}
          onSaveSessionNote={(sid, note) => void store.saveSessionNote(sid, note)}
          onClose={store.closeWorkoutSummary}
        />
      );
      break;
    case 'wizard':
      content = (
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
      break;
    case 'routine':
      content = (
        <RoutineModal
          mode={modal.mode}
          initialName={modal.name}
          initialSub={modal.sub}
          initialColor={modal.color}
          initialWeekdays={modal.weekdays}
          onSave={store.plan.saveRoutineModal}
          onClose={store.closeModal}
        />
      );
      break;
    case 'exercise':
      content = (
        <ExerciseModal
          routines={routineNames(state.settings)}
          defaultRoutine={modal.routine ?? ''}
          initialName={modal.initialName}
          fromLog={modal.fromLog}
          onSave={store.plan.saveExerciseModal}
          onClose={store.closeModal}
        />
      );
      break;
    case 'routineExercise': {
      const list = state.settings.routines[modal.day] ?? [];
      const row = list[modal.rowIdx];
      if (!row) return null;
      content = (
        <RoutineExerciseModal
          day={modal.day}
          rowIdx={modal.rowIdx}
          totalRows={list.length}
          exercise={row}
          isTimed={isTimedExercise(row.name, state.settings)}
          onSave={(nextEx) => store.plan.saveRoutineExercise(modal.day, modal.rowIdx, nextEx)}
          onMove={(dir) => void store.plan.moveRoutineRow(modal.day, modal.rowIdx, dir)}
          onDelete={() => void store.plan.deleteRoutineRow(modal.day, modal.rowIdx)}
          onClose={store.closeModal}
        />
      );
      break;
    }
    default:
      content = <ExercisePickerModals state={state} modal={modal} store={store} />;
      break;
  }

  return <Suspense fallback={null}>{content}</Suspense>;
}
