import { useRef, useState } from 'preact/hooks';
import { effectiveLoadKg } from '../../lib/analysis';
import type { exerciseContext } from '../../store/exerciseCatalog';
import type { LoadType, LogExDraft } from '../../types';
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
  /** Pareja de superserie si el ejercicio actual está enlazado. */
  supersetPartner?: { idx: number; name: string; doneInEx: number; totalSets: number };
  /** Otros ejercicios de la sesión disponibles para enlazar en superserie. */
  supersetCandidates?: ReadonlyArray<{ idx: number; name: string; supersetId?: string }>;
  /** Marca o desmarca todas las series válidas del ejercicio. */
  onToggleExercise: () => void;
  /** Sube o baja el ejercicio en la lista. */
  onMoveExercise: (dir: number) => void;
  /** Abre el modal de nota biomecánica fija del ejercicio. */
  onOpenFixedNote: () => void;
  /** Abre el historial rápido del ejercicio. */
  onOpenHistory: () => void;
  /** Enlaza el ejercicio actual en superserie con otro de la sesión. */
  onLinkSuperset: (partnerIdx: number) => void;
  /** Desvincula la superserie del ejercicio actual. */
  onUnlinkSuperset: () => void;
  /** Cambia el tipo de carga (`external`, `weighted`, `assisted`). */
  onSetLoadType: (loadType: LoadType) => void;
  /** Quita el ejercicio del borrador. */
  onRemoveExercise: () => void;
}

const HEADER_ICON_BTN =
  'flex h-11 min-w-[44px] w-11 sm:h-9 sm:min-w-0 sm:w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-white/5 hover:text-white disabled:opacity-25 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/** Cabecera interactiva compacta con flechas inline `^ / v`, quitar ejercicio, asa en escritorio y menú `⋯`. */
export function LogExerciseHeader({
  ei,
  total,
  exercise: ex,
  ctx,
  supersetPartner,
  supersetCandidates = [],
  onToggleExercise,
  onMoveExercise,
  onOpenFixedNote,
  onOpenHistory,
  onLinkSuperset,
  onUnlinkSuperset,
  onSetLoadType,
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
      <div class="flex items-start justify-between gap-1.5">
        <button type="button" aria-pressed={ctx.allDoneInEx ? 'true' : 'false'} class="flex flex-1 min-w-0 min-h-[44px] items-start gap-2.5 text-left rounded-lg py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue" onClick={onToggleExercise}>
          <span class={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${ctx.allDoneInEx ? 'border-emeraldGreen bg-emeraldGreen/20 text-emeraldGreen' : ctx.doneInEx > 0 ? 'border-electricBlue bg-electricBlue/20 text-blue-300' : 'border-gray-400 text-transparent'}`}>
            <Icon name="check" className="h-4 w-4" />
          </span>
          <span class="block min-w-0">
            <span class="block font-bold text-white leading-snug">
              {ex.name}{' '}
              {ctx.tgt && <span class="ml-1 tabular-nums text-[13px] font-normal text-gray-400">({ctx.tgt.sets}×{ctx.tgt.reps})</span>}{' '}
              <span class={`ml-1 tabular-nums text-xs font-semibold ${ctx.allDoneInEx ? 'text-emerald-300' : 'text-gray-400'}`}>
                {ctx.doneInEx}/{ex.sets.length}
              </span>
            </span>
            <span class="block tabular-nums text-xs sm:text-[13px] text-gray-400">{ctx.lastRef}</span>
            {ctx.loadType !== 'external' && ctx.bodyWeightKg != null && (
              <span class="mt-0.5 block text-[11px] text-blue-300 tabular-nums">
                Carga real S1: {r1(effectiveLoadKg(firstW, ctx.loadType, ctx.bodyWeightKg))} kg (BW {r1(ctx.bodyWeightKg)} kg)
              </span>
            )}
          </span>
        </button>

        <div class="relative flex shrink-0 items-center gap-0.5">
          <button type="button" data-sort-handle class="hidden sm:flex h-9 w-9 shrink-0 touch-none cursor-grab active:cursor-grabbing select-none items-center justify-center rounded-lg text-gray-400 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue" aria-label={`Arrastrar para reordenar ${ex.name}`} title="Arrastrar para reordenar">
            <Icon name="grip" className="h-4 w-4" />
          </button>
          <button type="button" class={HEADER_ICON_BTN} disabled={ei === 0} aria-label={`Subir ${ex.name}`} title="Subir" onClick={() => onMoveExercise(-1)}>
            <Icon name="caretUp" className="h-3.5 w-3.5" />
          </button>
          <button type="button" class={HEADER_ICON_BTN} disabled={ei === total - 1} aria-label={`Bajar ${ex.name}`} title="Bajar" onClick={() => onMoveExercise(1)}>
            <Icon name="caretDown" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            class={`${HEADER_ICON_BTN} hover:text-coralRed hover:bg-coralRed/10`}
            aria-label={`Quitar ${ex.name}`}
            title="Quitar ejercicio"
            onClick={onRemoveExercise}
          >
            <Icon name="trash" className="h-3.5 w-3.5" />
          </button>
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen ? 'true' : 'false'}
            aria-label={`Opciones de ${ex.name}`}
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
              supersetPartner={supersetPartner}
              supersetCandidates={supersetCandidates}
              onOpenHistory={() => act(onOpenHistory)}
              onLinkSuperset={(partnerIdx) => act(() => onLinkSuperset(partnerIdx))}
              onUnlinkSuperset={() => act(onUnlinkSuperset)}
              onOpenFixedNote={() => act(onOpenFixedNote)}
              onSetLoadType={(lt) => act(() => onSetLoadType(lt))}
            />
          )}
        </div>
      </div>

      {supersetPartner && (
        <button
          type="button"
          class="flex w-full min-h-[44px] sm:min-h-[38px] items-center justify-between gap-2 rounded-xl border border-electricBlue/35 bg-electricBlue/10 px-3 py-1 text-left transition-colors hover:bg-electricBlue/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          aria-label={`Ir al ejercicio enlazado en superserie: ${supersetPartner.name}`}
          onClick={() => {
            const target = document.getElementById(`log-ex-${supersetPartner.idx}`);
            target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            target?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
          }}
        >
          <span class="flex min-w-0 items-center gap-2 text-xs">
            <Icon name="refresh" className="h-3.5 w-3.5 shrink-0 text-blue-300" />
            <span class="shrink-0 font-bold uppercase tracking-wide text-blue-300">Superserie</span>
            <span class="truncate font-semibold text-white">{supersetPartner.name}</span>
          </span>
          <span class="shrink-0 text-xs font-bold tabular-nums text-blue-200">
            {supersetPartner.doneInEx}/{supersetPartner.totalSets} Ir →
          </span>
        </button>
      )}
    </div>
  );
}
