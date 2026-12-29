import { useState } from 'preact/hooks';
import { isWorkSet } from '../../lib/analysis';
import type { exerciseContext } from '../../store/exerciseCatalog';
import type { LogWorkoutActions } from '../../store/logActions';
import { getExerciseWeightStep } from '../../store/weightStepStorage';
import type { LogExDraft, Settings } from '../../types';
import { Collapsible } from '../common/Collapsible';
import { ExercisePrescriptionBanner } from '../common/ExercisePrescriptionBanner';
import { ExerciseHistoryDrawer } from '../workout/ExerciseHistoryDrawer';
import { WorkoutSetsSection } from '../workout/WorkoutSetsSection';
import { LogExerciseHeader } from './LogExerciseHeader';

interface LogExerciseCardProps {
  /** Índice base 0 del ejercicio dentro del borrador. */
  ei: number;
  /** Número total de ejercicios del borrador para deshabilitar Subir/Bajar. */
  total: number;
  /** Datos del ejercicio y sus series editables. */
  exercise: LogExDraft;
  /** Contexto histórico, prescripción y notas del ejercicio. */
  ctx: ReturnType<typeof exerciseContext>;
  /** Fecha ISO de la sesión para filtrar el histórico previo de PRs. */
  sessionDate?: string;
  /** Ajustes del usuario para músculos e incrementos de peso sincronizados. */
  settings?: Settings;
  /** Pareja de superserie si el ejercicio actual está enlazado. */
  supersetPartner?: { idx: number; name: string; doneInEx: number; totalSets: number };
  /** Otros ejercicios de la sesión disponibles para enlazar en superserie. */
  supersetCandidates?: ReadonlyArray<{ idx: number; name: string; supersetId?: string }>;
  /** Acciones reactivas del borrador histórico. */
  actions: LogWorkoutActions;
  /** Callback opcional de reordenamiento con animación FLIP. */
  onMoveExercise?: (dir: number) => void;
}

/**
 * Bloque de ejercicio dentro de `Registrar hecho` reciclando `WorkoutSetsSection`, `ExerciseCardMenu` y `ExerciseHistoryDrawer`.
 */
export function LogExerciseCard({
  ei,
  total,
  exercise: ex,
  ctx,
  sessionDate,
  settings,
  supersetPartner,
  supersetCandidates = [],
  actions,
  onMoveExercise,
}: LogExerciseCardProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [expanded, setExpanded] = useState(ei === 0);

  const borderCls = ctx.allDoneInEx ? 'border-emeraldGreen/50' : ctx.doneInEx > 0 ? 'border-electricBlue/50' : 'border-line';
  const targetRestSec = ctx.tgt?.restSec ?? 90;
  const canAddWarmup = !ex.sets.some((s) => s.kind === 'W') && ex.sets.some((s) => isWorkSet(s) && s.w > 0);

  return (
    <div id={`log-ex-${ei}`} data-sort-item data-sort-idx={ei} data-sort-key={ex.name} class={`border-t pt-4 sm:rounded-2xl sm:border sm:bg-cardDark sm:p-4 transition-colors ${borderCls}`}>
      <LogExerciseHeader
        ei={ei}
        total={total}
        exercise={ex}
        ctx={ctx}
        expanded={expanded}
        supersetPartner={supersetPartner}
        supersetCandidates={supersetCandidates}
        onToggleExpand={() => setExpanded((v) => !v)}
        onToggleExercise={() => actions.toggleExercise(ei)}
        onMoveExercise={onMoveExercise ?? ((dir) => actions.moveExercise(ei, dir))}
        onOpenFixedNote={() => actions.openFixedNote(ex.name)}
        onOpenHistory={() => setHistoryOpen(true)}
        onAddWarmup={canAddWarmup ? () => actions.addWarmupSets(ei, getExerciseWeightStep(ex.name, settings)) : undefined}
        onAddSupersetExercise={() => actions.openExercisePicker(ei)}
        onLinkSuperset={(partnerIdx) => actions.linkSuperset(ei, partnerIdx)}
        onUnlinkSuperset={() => actions.unlinkSuperset(ei)}
        onSetLoadType={(lt) => actions.setLoadType(ex.name, lt)}
        onSetTrait={(patch) => actions.setExerciseTrait(ex.name, patch)}
        onRemoveExercise={() => actions.removeExercise(ei)}
      />

      <Collapsible open={expanded} keepMounted>
        <div id={`log-ex-body-${ei}`} class="space-y-2.5 pt-2.5">
          <ExercisePrescriptionBanner
            prescription={ctx.prescription}
            targetW={ctx.showApplyBtn ? ctx.targetW : null}
            fixedNote={ctx.fixedNote}
            onApplyTarget={(w) => actions.applyTargetWeight(ei, w)}
          />

          <WorkoutSetsSection
            exName={ex.name}
            sets={ex.sets}
            prevSessions={sessionDate ? ctx.hist?.sessions.filter((s) => s.date < sessionDate) : undefined}
            note={ex.note}
            loadType={ctx.loadType}
            isTimed={ctx.isTimed}
            isUnilateral={ctx.isUnilateral}
            targetRestSec={targetRestSec}
            settings={settings}
            onChangeWeightStep={(step) => actions.setWeightStep?.(ex.name, step)}
            onStepWeight={(si, d) => actions.stepWeight(ei, si, d)}
            onWeightChange={(si, raw, fin) => actions.updateWeight(ei, si, raw, fin)}
            onStepReps={(si, d) => actions.stepReps(ei, si, d)}
            onRepsChange={(si, raw, fin) => actions.updateReps(ei, si, raw, fin)}
            onSideRepsChange={(si, side, raw) => actions.updateSideReps(ei, si, side, raw)}
            onToggleDone={(si) => actions.toggleSet(ei, si)}
            onRirChange={(si, raw) => actions.updateRir(ei, si, raw)}
            onRestChange={(si, raw) => actions.updateRest(ei, si, raw)}
            onSelectKind={(si, k) => actions.setSetKind(ei, si, k)}
            onAddDrop={(si, step) => actions.addDropSet(ei, si, step)}
            onRemoveSet={(si) => actions.delSet(ei, si)}
            onAddSet={() => actions.addSet(ei)}
            onUpdateNote={(note, finalize) => actions.updateNote(ei, note, finalize)}
          />
        </div>
      </Collapsible>

      <ExerciseHistoryDrawer open={historyOpen} exName={ex.name} hist={ctx.hist} settings={settings} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
