import { useEffect, useRef, useState } from 'preact/hooks';
import { effectiveLoadKg } from '../../lib/analysis';
import type { exerciseContext } from '../../store/exerciseCatalog';
import type { LiveWorkoutActions } from '../../store/workoutActions';
import type { LogExDraft, Settings } from '../../types';
import { fmtMMSS } from '../../ui/restAudio';
import { r1 } from '../../ui/shared';
import { ExercisePrescriptionBanner } from '../common/ExercisePrescriptionBanner';
import { Icon } from '../common/Icon';
import { ExerciseCardMenu } from './ExerciseCardMenu';
import { ExerciseHistoryDrawer } from './ExerciseHistoryDrawer';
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
  settings,
  supersetPartner,
  supersetCandidates = [],
  actions,
}: ExerciseCardProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const historyOriginRef = useRef<'pill' | 'menu'>('pill');

  useEffect(() => {
    setHistoryOpen(false);
    setMenuOpen(false);
  }, [ex.name]);

  const act = (fn: () => void) => { setMenuOpen(false); fn(); };
  const closeHistory = () => {
    const fromMenu = historyOriginRef.current === 'menu';
    setHistoryOpen(false);
    if (fromMenu) requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  };
  const firstW = ex.sets[0]?.w ?? 0;
  const cleanPrescription = ctx.prescription.replace(/\s*\(últimas?:[^)]+\)/gi, '').replace(/\s{2,}/g, ' ').trim();

  return (
    <section aria-label={`Ejercicio actual: ${ex.name}`} class="space-y-2.5 pt-1">
      <div class="space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <h2 class="text-xl font-extrabold text-white leading-tight">{ex.name}</h2>
            <p class="mt-0.5 text-xs text-gray-300 tabular-nums">
              {ctx.tgt && <><span class="text-gray-400">Objetivo {ctx.tgt.sets}×{ctx.tgt.reps}</span> · </>}
              {ctx.lastRef}
            </p>
            {ctx.loadType !== 'external' && ctx.bodyWeightKg != null && (
              <p class="mt-0.5 text-[11px] text-blue-300 tabular-nums">
                Carga real S1: {r1(effectiveLoadKg(firstW, ctx.loadType, ctx.bodyWeightKg))} kg (BW {r1(ctx.bodyWeightKg)} kg)
              </p>
            )}
          </div>
          <div class="relative flex shrink-0 items-center gap-1">
            <span class={`text-xs font-bold tabular-nums ${ctx.allDoneInEx ? 'text-emerald-300' : 'text-gray-400'}`}>
              {ctx.doneInEx}/{ex.sets.length} {ex.sets.length === 1 ? 'serie' : 'series'}
            </span>
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen ? 'true' : 'false'}
              aria-label={`Opciones de ${ex.name}`}
              class="flex h-11 min-w-[44px] w-11 sm:h-9 sm:min-w-0 sm:w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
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
                supersetPartner={supersetPartner}
                supersetCandidates={supersetCandidates}
                onOpenHistory={() => act(() => { historyOriginRef.current = 'menu'; setHistoryOpen(true); })}
                onStartRest={() => act(() => actions.startRest(targetRestSec))}
                onOpenPicker={(mode) => act(() => actions.openPicker(mode))}
                onLinkSuperset={(partnerIdx) => act(() => actions.linkSuperset(curIdx, partnerIdx))}
                onUnlinkSuperset={() => act(() => actions.unlinkSuperset(curIdx))}
                onOpenFixedNote={() => act(() => actions.openFixedNote(ex.name))}
                onSetLoadType={(lt) => act(() => actions.setLoadType(ex.name, lt))}
              />
            )}
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            type="button"
            class="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 text-xs font-semibold text-gray-200 tabular-nums transition-colors hover:border-electricBlue hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => actions.startRest(targetRestSec)}
          >
            <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" />
            <span>Descanso {fmtMMSS(targetRestSec)}</span>
          </button>
          <button
            type="button"
            class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${ctx.fixedNote ? 'border-electricBlue/50 bg-electricBlue/10 text-blue-300' : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25 hover:text-white'}`}
            onClick={() => actions.openFixedNote(ex.name)}
          >
            <Icon name="note" className="h-3.5 w-3.5" />
            <span>{ctx.fixedNote ? 'Nota fija' : '+ Nota fija'}</span>
          </button>
          {ctx.hist && ctx.hist.n > 0 && (
            <button
              type="button"
              class="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 text-xs font-semibold text-gray-200 transition-colors hover:border-electricBlue hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={() => { historyOriginRef.current = 'pill'; setHistoryOpen(true); }}
            >
              <Icon name="chart" className="h-3.5 w-3.5 text-blue-300" />
              <span>Ficha / PRs</span>
            </button>
          )}
        </div>

        {supersetPartner && (
          <button
            type="button"
            class="flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl border border-electricBlue/35 bg-electricBlue/10 px-3 py-1.5 text-left transition-colors hover:bg-electricBlue/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => actions.selectExercise(supersetPartner.idx)}
          >
            <span class="flex min-w-0 items-center gap-2 text-xs">
              <Icon name="refresh" className="h-3.5 w-3.5 shrink-0 text-blue-300" />
              <span class="shrink-0 font-bold uppercase tracking-wide text-blue-300">Superserie</span>
              <span class="truncate font-semibold text-white">{supersetPartner.name}</span>
            </span>
            <span class="flex shrink-0 items-center gap-1 text-xs font-bold tabular-nums text-blue-200">
              <span>{supersetPartner.doneInEx}/{supersetPartner.totalSets}</span>
              <span>Cambiar</span>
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
        note={ex.note}
        loadType={ctx.loadType}
        targetRestSec={targetRestSec}
        resetOnExerciseChange
        onStepWeight={(si, d) => actions.stepWeight(curIdx, si, d)}
        onWeightChange={(si, raw, fin) => actions.updateWeight(curIdx, si, raw, fin)}
        onStepReps={(si, d) => actions.stepReps(curIdx, si, d)}
        onRepsChange={(si, raw, fin) => actions.updateReps(curIdx, si, raw, fin)}
        onToggleDone={(si) => actions.toggleSet(curIdx, si)}
        onRirChange={(si, raw) => actions.updateRir(curIdx, si, raw)}
        onRestChange={(si, raw) => actions.updateRest(curIdx, si, raw)}
        onSelectKind={(si, k) => actions.setSetKind(curIdx, si, k)}
        onAddDrop={(si) => actions.addDropSet(curIdx, si)}
        onRemoveSet={(si) => actions.delSet(curIdx, si)}
        onAddSet={() => actions.addSet(curIdx)}
        onUpdateNote={(note) => actions.updateNote(curIdx, note)}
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
