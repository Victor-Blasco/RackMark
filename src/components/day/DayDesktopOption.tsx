import type { ExStats } from '../../lib/analysis';
import { STATUS_STYLE } from '../../store/homeSelectors';
import type { AiEntry, RoutineEx } from '../../types';
import { DayOrganizeControls } from './DayOrganizeControls';
import { InlineTargetEditor } from './InlineTargetEditor';

interface DayDesktopOptionProps {
  /** Índice base 0 de la opción dentro del listbox. */
  idx: number;
  /** Estadísticas del ejercicio mostrado. */
  exercise: ExStats;
  /** Indica si el ejercicio está seleccionado en el detalle. */
  selected: boolean;
  /** Resumen breve de la última sesión o estado objetivo. */
  summary: string;
  /** Consejo IA opcional para este ejercicio. */
  advice?: AiEntry;
  /** Fila de rutina si el ejercicio pertenece a la rutina actual. */
  routineRow?: RoutineEx;
  /** Índice dentro de `settings.routines[day]`. */
  routineIdx: number;
  /** Total de ejercicios en la rutina actual. */
  routineTotal: number;
  /** Activa los botones de reordenar y borrar fila. */
  organizeMode: boolean;
  /** Selecciona este ejercicio en el panel detalle. */
  onSelect: () => void;
  /** Navegación por teclado dentro del listbox. */
  onKeyDown: (ev: KeyboardEvent) => void;
  /** Guarda series, repeticiones y descanso objetivo in-situ. */
  onUpdateTarget?: (idx: number, setsRaw: string, repsRaw: string, restSec?: number) => void;
  /** Mueve la fila hacia arriba o abajo. */
  onMoveRow?: (idx: number, dir: number) => void;
  /** Elimina la fila de la rutina. */
  onDeleteRow?: (idx: number) => void;
  /** Añade un ejercicio fuera de rutina al día actual. */
  onAddToRoutine?: (exName: string) => void;
}

/** Fila seleccionable del listbox de escritorio con controles hermanos para edición `3×8 ✎` y orden. */
export function DayDesktopOption({
  idx,
  exercise: x,
  selected: sel,
  summary,
  advice,
  routineRow: rRow,
  routineIdx: rIdx,
  routineTotal,
  organizeMode,
  onSelect,
  onKeyDown,
  onUpdateTarget,
  onMoveRow,
  onDeleteRow,
  onAddToRoutine,
}: DayDesktopOptionProps) {
  const st = STATUS_STYLE[x.statusColor] ?? STATUS_STYLE.gray;

  return (
    <div
      data-sort-item
      data-sort-key={x.name}
      class={`group w-full px-4 py-3.5 transition-colors space-y-2 first:rounded-t-2xl last:rounded-b-2xl ${sel ? 'bg-electricBlue/10 shadow-[inset_3px_0_0_rgb(var(--c-accent))]' : 'hover:bg-white/[0.03]'}`}
    >
      <div
        id={`day-opt-${idx}`}
        role="option"
        tabIndex={sel ? 0 : -1}
        aria-selected={sel ? 'true' : 'false'}
        class="cursor-pointer rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
        onClick={onSelect}
        onKeyDown={onKeyDown}
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-bold text-white truncate">{x.name}</span>
          <span class={`inline-flex shrink-0 items-center gap-1 text-[11px] font-bold ${st.text}`} title={advice?.status ?? x.status}>
            <span class={`h-2 w-2 rounded-full ${st.dot}`} aria-hidden="true" />
            <span aria-hidden="true">{st.glyph}</span>
            <span class="sr-only">{advice?.status ?? x.status}</span>
          </span>
        </div>
        <p class="mt-1 text-[13px] font-medium text-gray-300 tabular-nums truncate">{summary}</p>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-1.5">
        {rRow ? (
          organizeMode && onUpdateTarget ? (
            <InlineTargetEditor
              exName={x.name}
              sets={rRow.sets}
              reps={rRow.reps}
              restSec={rRow.restSec}
              subtle={!sel}
              onSave={(s, r, rest) => onUpdateTarget(rIdx, s, r, rest)}
            />
          ) : (
            <span class="text-xs text-gray-400 tabular-nums">{rRow.sets}×{rRow.reps}</span>
          )
        ) : (
          <div class="flex items-center gap-1.5">
            <span class="text-xs text-gray-400 tabular-nums">{x.n} ses.</span>
            {onAddToRoutine && (
              <button
                type="button"
                aria-label={`Añadir ${x.name} a la rutina`}
                class="min-h-[44px] sm:min-h-[30px] rounded-lg border border-electricBlue/40 bg-electricBlue/10 px-2.5 py-1 text-xs font-semibold text-electricBlue hover:bg-electricBlue/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onAddToRoutine(x.name)}
              >
                + Añadir
              </button>
            )}
          </div>
        )}
        {organizeMode && rRow && onMoveRow && onDeleteRow && (
          <DayOrganizeControls
            exName={x.name}
            idx={rIdx}
            total={routineTotal}
            onMoveRow={onMoveRow}
            onDeleteRow={onDeleteRow}
          />
        )}
      </div>
    </div>
  );
}
