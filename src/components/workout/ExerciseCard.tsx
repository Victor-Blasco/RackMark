import { useEffect, useRef, useState } from 'preact/hooks';
import { t, tPlural } from '../../i18n';
import { effectiveLoadKg, isWorkSet } from '../../lib/analysis';
import { formatRoutineTargetBadge } from '../../lib/routineTarget';
import type { exerciseContext } from '../../store/exerciseCatalog';
import { getExerciseWeightStep } from '../../store/weightStepStorage';
import type { LiveWorkoutActions } from '../../store/workoutActions';
import type { LogExDraft, Settings } from '../../types';
import { fmtMMSS } from '../../ui/restAudio';
import { r1, todayIso } from '../../ui/shared';
import { ExercisePrescriptionBanner } from '../common/ExercisePrescriptionBanner';
import { Icon } from '../common/Icon';
import { ExerciseCardMenu } from './ExerciseCardMenu';
import { ExerciseHistoryDrawer } from './ExerciseHistoryDrawer';
import { RestTimePopover } from './RestTimePopover';
import { WorkoutSetsSection } from './WorkoutSetsSection';

interface ExerciseCardProps {
  /** Índice base 0 del ejercicio activo en la sesión. */
  curIdx: number;
  /** Datos editables del ejercicio actual y sus series. */
  exercise: LogExDraft;
  /** Contexto histórico, prescripción y contadores del ejercicio. */
  ctx: ReturnType<typeof exerciseContext>;
  /** Descanso objetivo configurado para el entrenamiento en segundos. */
  targetRestSec: number;
  /** Fecha ISO de la sesión en curso para filtrar el histórico previo de PRs. */
  sessionDate?: string;
  /** Ajustes del usuario para enriquecer la ficha de ejercicio con grupos musculares. */
  settings?: Settings;
  /** Pareja de superserie si el ejercicio actual está enlazado. */
  supersetPartner?: { idx: number; name: string; doneInEx: number; totalSets: number };
  /** Otros ejercicios de la sesión disponibles para enlazar en superserie. */
  supersetCandidates?: ReadonlyArray<{ idx: number; name: string; supersetId?: string }>;
  /** Acciones reactivas de manipulación de series y modales. */
  actions: LiveWorkoutActions;
}

/** Vista plana y compacta del único ejercicio activo en `En vivo` con menú `⋯`, series en 1 fila y toggles. */
export function ExerciseCard({
  curIdx,
  exercise: ex,
  ctx,
  targetRestSec,
  sessionDate = todayIso(),
  settings,
  supersetPartner,
  supersetCandidates = [],
  actions,
}: ExerciseCardProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restBtnRef = useRef<HTMLButtonElement>(null);
  const historyBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setHistoryOpen(false);
    setMenuOpen(false);
    setRestOpen(false);
  }, [ex.name]);

  const act = (fn: () => void) => { setMenuOpen(false); fn(); };
  const closeHistory = () => {
    setHistoryOpen(false);
    requestAnimationFrame(() => historyBtnRef.current?.focus({ preventScroll: true }));
  };
  const firstW = ex.sets[0]?.w ?? 0;
  const cleanPrescription = ctx.prescription.replace(/\s*\(últimas?:[^)]+\)/gi, '').replace(/\s{2,}/g, ' ').trim();
  const canAddWarmup = !ex.sets.some((s) => s.kind === 'W') && ex.sets.some((s) => isWorkSet(s) && s.w > 0);

  return (
    <section aria-label={t('workout.currentExAria', { name: ex.name })} class="space-y-4">
      <div class="space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <h2 class="flex flex-wrap items-center gap-2 text-xl font-extrabold text-ink leading-tight">
              <span>{ex.name}</span>
              {ctx.isUnilateral && (
                <span class="rounded border border-line-strong px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-300">
                  {t('workout.unilateralShort')}
                </span>
              )}
            </h2>
            <p class="mt-0.5 text-xs text-gray-300 tabular-nums">
              {ctx.tgt && <><span class="text-gray-400">{t('workout.targetLabel', { target: formatRoutineTargetBadge(ctx.tgt, ctx.isTimed) })}</span> · </>}
              {ctx.lastRef}
            </p>
            {ctx.loadType !== 'external' && ctx.bodyWeightKg != null && (
              <p class="mt-0.5 text-[11px] text-accent-text tabular-nums">
                {t('workout.realLoad', { load: r1(effectiveLoadKg(firstW, ctx.loadType, ctx.bodyWeightKg)), bw: r1(ctx.bodyWeightKg) })}
              </p>
            )}
          </div>
          <div class="relative flex shrink-0 items-center gap-2">
            <span class={`text-xs font-bold tabular-nums ${ctx.allDoneInEx ? 'text-positive' : 'text-gray-400'}`}>
              {ctx.doneInEx}/{tPlural('common.sets', ex.sets.length)}
            </span>
            <button
              ref={restBtnRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={restOpen ? 'true' : 'false'}
              aria-label={t('workout.restChipAria', { time: fmtMMSS(targetRestSec) })}
              title={t('workout.restPopoverTitle')}
              style={{ touchAction: 'manipulation' }}
              class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 rounded-lg border px-2 text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${restOpen ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-300 hover:border-line-strong hover:text-ink'}`}
              onClick={() => {
                setMenuOpen(false);
                setRestOpen((o) => !o);
              }}
            >
              <Icon name="timer" className="h-3.5 w-3.5" />
              <span>{fmtMMSS(targetRestSec)}</span>
            </button>
            {restOpen && (
              <RestTimePopover
                open={restOpen}
                triggerRef={restBtnRef}
                restSec={targetRestSec}
                routineRestSec={ctx.tgt?.restSec}
                canSaveToRoutine={Boolean(ctx.tgt)}
                onChangeRest={(sec) => actions.setExerciseRestSec(curIdx, sec)}
                onStartRest={(sec) => {
                  actions.setExerciseRestSec(curIdx, sec);
                  actions.startRest(sec);
                }}
                onSaveToRoutine={(sec) => actions.saveExerciseRestToRoutine(curIdx, sec)}
                onClose={() => setRestOpen(false)}
              />
            )}
            {ctx.hist && ctx.hist.n > 0 && (
              <button
                ref={historyBtnRef}
                type="button"
                aria-label={t('workout.historyPrsAria', { name: ex.name, n: ctx.hist.n })}
                title={t('workout.historyPrsTitle', { n: ctx.hist.n })}
                class="flex h-11 min-w-[44px] w-11 sm:h-9 sm:min-w-0 sm:w-8 items-center justify-center rounded-lg text-accent-text active:bg-subtle-hover sm:hover:bg-subtle sm:hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => setHistoryOpen(true)}
              >
                <Icon name="chart" className="h-4 w-4" />
              </button>
            )}
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen ? 'true' : 'false'}
              aria-label={t('workout.optionsAria', { name: ex.name })}
              class="flex h-11 min-w-[44px] w-11 sm:h-9 sm:min-w-0 sm:w-8 items-center justify-center rounded-lg text-gray-400 active:bg-subtle-hover sm:hover:bg-subtle sm:hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Icon name="dotsVertical" className="h-4 w-4" />
            </button>
            {menuOpen && (
              <ExerciseCardMenu
                open={menuOpen}
                triggerRef={triggerRef}
                onClose={() => setMenuOpen(false)}
                exName={ex.name}
                historyCount={ctx.hist?.n ?? 0}
                targetRestSec={targetRestSec}
                loadType={ctx.loadType}
                isTimed={ctx.isTimed}
                isUnilateral={ctx.isUnilateral}
                supersetPartner={supersetPartner}
                supersetCandidates={supersetCandidates}
                onStartRest={() => act(() => actions.startRest(targetRestSec))}
                onAddWarmup={canAddWarmup ? () => act(() => actions.addWarmupSets(curIdx, getExerciseWeightStep(ex.name, settings))) : undefined}
                onOpenPicker={(mode) => act(() => actions.openPicker(mode))}
                onLinkSuperset={(partnerIdx) => act(() => actions.linkSuperset(curIdx, partnerIdx))}
                onUnlinkSuperset={() => act(() => actions.unlinkSuperset(curIdx))}
                onOpenFixedNote={() => act(() => actions.openFixedNote(ex.name))}
                onSetLoadType={(lt) => act(() => actions.setLoadType(ex.name, lt))}
                onSetTrait={(patch) => act(() => actions.setExerciseTrait(ex.name, patch))}
                onRemoveExercise={() => act(() => void actions.removeExercise(curIdx))}
              />
            )}
          </div>
        </div>

        {supersetPartner && (
          <button
            type="button"
            class="flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl border border-electricBlue/35 bg-electricBlue/10 px-3 py-2 text-left transition-colors hover:bg-electricBlue/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => actions.selectExercise(supersetPartner.idx)}
          >
            <span class="flex min-w-0 items-center gap-2 text-xs">
              <Icon name="refresh" className="h-3.5 w-3.5 shrink-0 text-accent-text" />
              <span class="shrink-0 font-bold uppercase tracking-wide text-accent-text">{t('workout.superset')}</span>
              <span class="truncate font-semibold text-ink">{supersetPartner.name}</span>
            </span>
            <span class="flex shrink-0 items-center gap-1 text-xs font-bold tabular-nums text-accent-text">
              <span>{supersetPartner.doneInEx}/{supersetPartner.totalSets}</span>
              <span>{t('workout.switch')}</span>
              <Icon name="caretRight" className="h-3.5 w-3.5" />
            </span>
          </button>
        )}

        <ExercisePrescriptionBanner
          prescription={cleanPrescription} targetW={ctx.showApplyBtn ? ctx.targetW : null}
          fixedNote={ctx.fixedNote} firstTimeHint={!ctx.hist && ex.sets.every((s) => s.w === 0)}
          onApplyTarget={(w) => actions.applyTargetWeight(curIdx, w)}
        />
      </div>

      <WorkoutSetsSection
        exName={ex.name}
        sets={ex.sets}
        prevSets={ctx.hist?.last?.sets}
        prevSessions={ctx.hist?.sessions.filter((s) => s.date < sessionDate)}
        highlightActiveSet
        note={ex.note}
        loadType={ctx.loadType}
        isTimed={ctx.isTimed}
        enableStopwatch
        isUnilateral={ctx.isUnilateral}
        targetRestSec={targetRestSec}
        settings={settings}
        onChangeWeightStep={(step) => actions.setWeightStep?.(ex.name, step)}
        resetOnExerciseChange
        onStepWeight={(si, d) => actions.stepWeight(curIdx, si, d)}
        onWeightChange={(si, raw, fin) => actions.updateWeight(curIdx, si, raw, fin)}
        onStepReps={(si, d) => actions.stepReps(curIdx, si, d)}
        onRepsChange={(si, raw, fin) => actions.updateReps(curIdx, si, raw, fin)}
        onSideRepsChange={(si, side, raw) => actions.updateSideReps(curIdx, si, side, raw)}
        onToggleDone={(si, opts) => actions.toggleSet(curIdx, si, opts)}
        onRirChange={(si, raw) => actions.updateRir(curIdx, si, raw)}
        onRestChange={(si, raw) => actions.updateRest(curIdx, si, raw)}
        onSelectKind={(si, k) => actions.setSetKind(curIdx, si, k)}
        onAddDrop={(si, step) => actions.addDropSet(curIdx, si, step)}
        onRemoveSet={(si) => actions.delSet(curIdx, si)}
        onAddSet={() => actions.addSet(curIdx)}
        onUpdateNote={(note, finalize) => actions.updateNote(curIdx, note, finalize)}
      />
      <ExerciseHistoryDrawer
        open={historyOpen}
        exName={ex.name}
        hist={ctx.hist}
        settings={settings}
        fixedNote={ctx.fixedNote}
        onEditFixedNote={() => {
          setHistoryOpen(false);
          actions.openFixedNote(ex.name);
        }}
        onClose={closeHistory}
      />
    </section>
  );
}
