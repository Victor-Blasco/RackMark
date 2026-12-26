import { t } from '../../i18n';
import type { ExStats } from '../../lib/analysis';
import { formatRoutineTargetBadge } from '../../lib/routineTarget';
import { STATUS_STYLE } from '../../store/homeSelectors';
import type { AiEntry, RoutineEx } from '../../types';
import { Icon } from '../common/Icon';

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
  /** Selecciona este ejercicio en el panel detalle. */
  onSelect: () => void;
  /** Navegación por teclado dentro del listbox. */
  onKeyDown: (ev: KeyboardEvent) => void;
  /** Abre el modal de edición detallada del ejercicio de rutina. */
  onEditRoutineEx?: (idx: number) => void;
  /** Añade un ejercicio fuera de rutina al día actual. */
  onAddToRoutine?: (exName: string) => void;
}

/** Fila seleccionable del listbox de escritorio con acceso discreto al modal de edición del ejercicio. */
export function DayDesktopOption({
  idx,
  exercise: x,
  selected: sel,
  summary,
  advice,
  routineRow: rRow,
  routineIdx: rIdx,
  onSelect,
  onKeyDown,
  onEditRoutineEx,
  onAddToRoutine,
}: DayDesktopOptionProps) {
  const st = STATUS_STYLE[x.statusColor] ?? STATUS_STYLE.gray;

  return (
    <div
      class={`group w-full px-4 py-3.5 transition-colors space-y-1.5 first:rounded-t-2xl last:rounded-b-2xl ${sel ? 'bg-electricBlue/10 shadow-[inset_3px_0_0_rgb(var(--c-accent))]' : 'hover:bg-white/[0.03]'}`}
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
          <span class="min-h-[2.75em] text-sm font-bold leading-snug text-white line-clamp-2 break-words" title={x.name}>{x.name}</span>
          <span class={`inline-flex shrink-0 items-center gap-1 text-[11px] font-bold ${st.text}`} title={advice?.status ?? x.status}>
            <span class={`h-2 w-2 rounded-full ${st.dot}`} aria-hidden="true" />
            <span aria-hidden="true">{st.glyph}</span>
            <span class="sr-only">{advice?.status ?? x.status}</span>
          </span>
        </div>
        <p class="mt-1 text-[13px] font-medium text-gray-300 tabular-nums truncate">{summary}</p>
      </div>

      <div class="flex items-center justify-end gap-1">
        {rRow ? (
          <>
            <span class="text-xs text-gray-400 tabular-nums">{formatRoutineTargetBadge(rRow)}</span>
            {onEditRoutineEx && (
              <button
                type="button"
                aria-label={t('day.editInRoutineAria', { name: x.name })}
                title={t('day.editInRoutineTitle')}
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 opacity-75 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditRoutineEx(rIdx);
                }}
              >
                <Icon name="edit" className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        ) : (
          <div class="flex items-center gap-1.5">
            <span class="text-xs text-gray-400 tabular-nums">{t('day.sessionsShort', { n: x.n })}</span>
            {onAddToRoutine && (
              <button
                type="button"
                aria-label={t('day.addToRoutineAria', { name: x.name })}
                class="min-h-[44px] sm:min-h-[30px] rounded-lg border border-electricBlue/40 bg-electricBlue/10 px-2.5 py-1 text-xs font-semibold text-electricBlue hover:bg-electricBlue/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onAddToRoutine(x.name)}
              >
                {t('day.addShort')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
