import { useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { effectiveLoadKg } from '../../lib/analysis';
import { formatRoutineTargetBadge } from '../../lib/routineTarget';
import type { exerciseContext } from '../../store/exerciseCatalog';
import type { ExerciseTrait, LoadType, LogExDraft } from '../../types';
import { r1 } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { ExerciseCardMenu } from '../workout/ExerciseCardMenu';

interface LogExerciseHeaderProps {
  /** Índice base 0 del ejercicio dentro del borrador. */
  ei: number;
  /** Número total de ejercicios en el borrador. */
  total: number;
  /** Datos del ejercicio editable. */
  exercise: LogExDraft;
  /** Contexto histórico, prescripción y contadores. */
  ctx: ReturnType<typeof exerciseContext>;
  /** Indica si el cuerpo del ejercicio está desplegado. */
  expanded: boolean;
  /** Pareja de superserie si el ejercicio actual está enlazado. */
  supersetPartner?: { idx: number; name: string; doneInEx: number; totalSets: number };
  /** Otros ejercicios de la sesión disponibles para enlazar en superserie. */
  supersetCandidates?: ReadonlyArray<{ idx: number; name: string; supersetId?: string }>;
  /** Despliega o pliega las series de este ejercicio. */
  onToggleExpand: () => void;
  /** Marca o desmarca todas las series válidas del ejercicio. */
  onToggleExercise: () => void;
  /** Sube o baja el ejercicio en la lista. */
  onMoveExercise: (dir: number) => void;
  /** Abre el modal de nota biomecánica fija del ejercicio. */
  onOpenFixedNote: () => void;
  /** Abre el historial rápido del ejercicio. */
  onOpenHistory: () => void;
  /** Inserta series automáticas de calentamiento al principio del ejercicio. */
  onAddWarmup?: () => void;
  /** Abre el buscador para añadir un ejercicio nuevo directamente en superserie. */
  onAddSupersetExercise?: () => void;
  /** Enlaza el ejercicio actual en superserie con otro de la sesión. */
  onLinkSuperset: (partnerIdx: number) => void;
  /** Desvincula la superserie del ejercicio actual. */
  onUnlinkSuperset: () => void;
  /** Cambia el tipo de carga (`external`, `weighted`, `assisted`). */
  onSetLoadType: (loadType: LoadType) => void;
  /** Cambia los rasgos `tracking` (`reps`/`time`) o `unilateral` del ejercicio. */
  onSetTrait?: (patch: Partial<ExerciseTrait>) => void;
  /** Quita el ejercicio del borrador. */
  onRemoveExercise: () => void;
}

const HEADER_ICON_BTN =
  'flex h-11 min-w-[44px] w-11 sm:h-9 sm:min-w-0 sm:w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-subtle hover:text-ink disabled:opacity-25 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/** Cabecera interactiva con checkbox de ejercicio, acordeón desplegable y menú `⋯`. */
export function LogExerciseHeader({
  ei,
  total,
  exercise: ex,
  ctx,
  expanded,
  supersetPartner,
  supersetCandidates = [],
  onToggleExpand,
  onToggleExercise,
  onMoveExercise,
  onOpenFixedNote,
  onOpenHistory,
  onAddWarmup,
  onAddSupersetExercise,
  onLinkSuperset,
  onUnlinkSuperset,
  onSetLoadType,
  onSetTrait,
  onRemoveExercise,
}: LogExerciseHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstW = ex.sets[0]?.w ?? 0;

  const act = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  return (
    <div class="space-y-1.5">
      <div class="flex items-center justify-between gap-1.5">
        <div class="flex flex-1 min-w-0 items-center gap-1.5">
          <button
            type="button"
            aria-pressed={ctx.allDoneInEx ? 'true' : 'false'}
            aria-label={ctx.allDoneInEx ? t('log.uncheckAllAria', { name: ex.name }) : t('log.toggleAllCheckAria', { name: ex.name })}
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onToggleExercise}
          >
            <span class={`flex h-7 w-7 items-center justify-center rounded-lg border ${ctx.allDoneInEx ? 'border-emeraldGreen bg-emeraldGreen/20 text-positive' : ctx.doneInEx > 0 ? 'border-electricBlue bg-electricBlue/20 text-accent-text' : 'border-gray-400 text-transparent'}`}>
              <Icon name="check" className="h-4 w-4" />
            </span>
          </button>

          <button
            type="button"
            aria-expanded={expanded ? 'true' : 'false'}
            aria-controls={`log-ex-body-${ei}`}
            class="flex flex-1 min-w-0 min-h-[44px] items-center justify-between gap-2 rounded-lg py-1 pr-1.5 text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onToggleExpand}
          >
            <span class="block min-w-0">
              <span class="block font-bold text-ink leading-snug">
                {ex.name}{' '}
                {ctx.isUnilateral && (
                  <span class="ml-0.5 rounded border border-line-strong px-1 py-0.5 text-[10px] font-semibold uppercase text-gray-300">
                    {t('workout.unilateralShort')}
                  </span>
                )}{' '}
                {ctx.tgt && <span class="ml-1 tabular-nums text-[13px] font-normal text-gray-400">({formatRoutineTargetBadge(ctx.tgt, ctx.isTimed)})</span>}{' '}
                <span class={`ml-1 tabular-nums text-xs font-semibold ${ctx.allDoneInEx ? 'text-positive' : 'text-gray-400'}`}>
                  {ctx.doneInEx}/{ex.sets.length}
                </span>
              </span>
              <span class="block tabular-nums text-xs sm:text-[13px] text-gray-400">{ctx.lastRef}</span>
              {ctx.loadType !== 'external' && ctx.bodyWeightKg != null && (
                <span class="mt-0.5 block text-[11px] text-accent-text tabular-nums">
                  {t('workout.realLoadLong', {
                    load: r1(effectiveLoadKg(firstW, ctx.loadType, ctx.bodyWeightKg)),
                    bw: r1(ctx.bodyWeightKg),
                  })}
                </span>
              )}
            </span>
            <Icon name={expanded ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
          </button>
        </div>

        <div class="relative flex shrink-0 items-center gap-0.5">
          <button type="button" data-sort-handle class="hidden sm:flex h-9 w-9 shrink-0 touch-none cursor-grab active:cursor-grabbing select-none items-center justify-center rounded-lg text-gray-400 hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue" aria-label={t('log.dragAria', { name: ex.name })} title={t('log.dragTitle')}>
            <Icon name="grip" className="h-4 w-4" />
          </button>
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen ? 'true' : 'false'}
            aria-label={t('workout.optionsAria', { name: ex.name })}
            class={HEADER_ICON_BTN}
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
              loadType={ctx.loadType}
              isTimed={ctx.isTimed}
              isUnilateral={ctx.isUnilateral}
              supersetPartner={supersetPartner}
              supersetCandidates={supersetCandidates}
              onOpenHistory={() => act(onOpenHistory)}
              onAddWarmup={onAddWarmup ? () => act(onAddWarmup) : undefined}
              onAddSupersetExercise={onAddSupersetExercise ? () => act(onAddSupersetExercise) : undefined}
              onLinkSuperset={(partnerIdx) => act(() => onLinkSuperset(partnerIdx))}
              onUnlinkSuperset={() => act(onUnlinkSuperset)}
              onOpenFixedNote={() => act(onOpenFixedNote)}
              onSetLoadType={(lt) => act(() => onSetLoadType(lt))}
              onSetTrait={onSetTrait ? (patch) => act(() => onSetTrait(patch)) : undefined}
              canMoveUp={ei > 0}
              canMoveDown={ei < total - 1}
              onMoveUp={() => act(() => onMoveExercise(-1))}
              onMoveDown={() => act(() => onMoveExercise(1))}
              onRemoveExercise={() => act(onRemoveExercise)}
            />
          )}
        </div>
      </div>

      {supersetPartner && (
        <button
          type="button"
          class="flex w-full min-h-[44px] sm:min-h-[38px] items-center justify-between gap-2 rounded-xl border border-electricBlue/35 bg-electricBlue/10 px-3 py-1 text-left transition-colors hover:bg-electricBlue/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          aria-label={t('log.goPartnerAria', { name: supersetPartner.name })}
          onClick={() => {
            const target = document.getElementById(`log-ex-${supersetPartner.idx}`);
            const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            target?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
            target?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
          }}
        >
          <span class="flex min-w-0 items-center gap-2 text-xs">
            <Icon name="refresh" className="h-3.5 w-3.5 shrink-0 text-accent-text" />
            <span class="shrink-0 font-bold uppercase tracking-wide text-accent-text">{t('workout.superset')}</span>
            <span class="truncate font-semibold text-ink">{supersetPartner.name}</span>
          </span>
          <span class="shrink-0 text-xs font-bold tabular-nums text-accent-text">
            {supersetPartner.doneInEx}/{supersetPartner.totalSets} {t('log.goShort')}
          </span>
        </button>
      )}
    </div>
  );
}
