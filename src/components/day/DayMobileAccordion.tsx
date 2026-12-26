import type { ChartConfiguration } from 'chart.js';
import { t } from '../../i18n';
import { formatWorkSetsText, type ExStats } from '../../lib/analysis';
import { formatRoutineTargetBadge } from '../../lib/routineTarget';
import { norm } from '../../lib/seed';
import { STATUS_STYLE } from '../../store/homeSelectors';
import type { AiEntry, RoutineEx } from '../../types';
import { short } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { DayExerciseDetail } from './DayExerciseDetail';

interface DayMobileAccordionProps {
  exercises: ExStats[];
  routineRows?: RoutineEx[];
  mobileCur?: string;
  rangeLabel: string;
  aiDate?: string;
  userNotes: Record<string, string>;
  mobileChartCfg: ChartConfiguration | null;
  mobileCanTrend?: boolean;
  showTrend?: boolean;
  onToggleTrend?: () => void;
  aiFor: (ex: ExStats) => AiEntry | undefined;
  onSelectEx: (name: string) => void;
  onStartWorkout: () => void;
  onEditNote: (exName: string) => void;
  onEditRoutineEx?: (idx: number) => void;
  onAddToRoutine?: (exName: string) => void;
}

/** Acordeón móvil de ejercicios para pantallas pequeñas (`< lg`) con acceso discreto al modal de edición. */
export function DayMobileAccordion({
  exercises, routineRows = [], mobileCur, rangeLabel, aiDate, userNotes,
  mobileChartCfg, mobileCanTrend = false, showTrend = false, onToggleTrend, aiFor, onSelectEx, onStartWorkout, onEditNote, onEditRoutineEx, onAddToRoutine,
}: DayMobileAccordionProps) {
  return (
    <div class="lg:hidden space-y-3">
      {exercises.map((x, idx) => {
        const open = x.name === mobileCur;
        const st = STATUS_STYLE[x.statusColor] ?? STATUS_STYLE.gray;
        const advice = aiFor(x);
        const rIdx = routineRows.findIndex((r) => norm(r.name) === norm(x.name));
        const rRow = rIdx >= 0 ? routineRows[rIdx] : undefined;
        const summary = x.last
          ? `${short(x.last.date)} · ${formatWorkSetsText(x.last.sets)}`
          : x.n === 0 && x.target
            ? t('day.summaryPending', { target: formatRoutineTargetBadge(x.target) })
            : t('day.summaryEmptyRange', { range: rangeLabel });
        return (
          <div key={x.name} class={`collapsible-inner rounded-2xl border ${open ? 'border-electricBlue/60' : 'border-white/10'} bg-cardDark overflow-hidden`}>
            <div class="p-3.5 flex items-center justify-between gap-1.5">
              <button
                type="button"
                aria-expanded={open ? 'true' : 'false'}
                aria-controls={`day-mob-panel-${idx}`}
                class="min-h-[44px] min-w-0 flex-1 text-left flex items-center justify-between gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onSelectEx(open ? '__closed__' : x.name)}
              >
                <div class="min-w-0 space-y-0.5">
                  <p class="min-h-[2.75em] text-sm font-bold leading-snug text-white line-clamp-2 break-words" title={x.name}>{x.name}</p>
                  <p class="text-[13px] font-medium text-gray-300 tabular-nums truncate">{summary}</p>
                </div>
                <span class={`shrink-0 inline-flex items-center gap-1 text-[11px] font-bold ${st.text}`} title={advice?.status ?? x.status}>
                  <span class={`h-2 w-2 rounded-full ${st.dot}`} aria-hidden="true" />
                  <span aria-hidden="true">{st.glyph}</span>
                  <span class="sr-only">{advice?.status ?? x.status}</span>
                </span>
              </button>
              <div class="shrink-0 flex items-center gap-0.5">
                {rRow ? (
                  <>
                    <span class="text-xs font-medium text-gray-400 tabular-nums px-1">{formatRoutineTargetBadge(rRow)}</span>
                    {onEditRoutineEx && (
                      <button
                        type="button"
                        aria-label={t('day.editInRoutineAria', { name: x.name })}
                        title={t('day.editInRoutineTitle')}
                        class="flex min-h-[44px] min-w-[44px] h-11 w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditRoutineEx(rIdx);
                        }}
                      >
                        <Icon name="edit" className="h-4 w-4" />
                      </button>
                    )}
                  </>
                ) : onAddToRoutine ? (
                  <button
                    type="button"
                    aria-label={t('day.addToRoutineAria', { name: x.name })}
                    class="inline-flex min-h-[44px] items-center rounded-xl border border-electricBlue/40 bg-electricBlue/10 px-2.5 text-xs font-semibold text-electricBlue hover:bg-electricBlue/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                    onClick={() => onAddToRoutine(x.name)}
                  >
                    {t('day.addShort')}
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-expanded={open ? 'true' : 'false'}
                  aria-controls={`day-mob-panel-${idx}`}
                  aria-label={open ? t('day.collapseAria', { name: x.name }) : t('day.expandAria', { name: x.name })}
                  class="flex min-h-[44px] min-w-[44px] h-11 w-11 items-center justify-center rounded-lg text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onClick={() => onSelectEx(open ? '__closed__' : x.name)}
                >
                  <Icon name="caretDown" className={`h-4 w-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180 text-white' : ''}`} />
                </button>
              </div>
            </div>
            <Collapsible open={open}>
              <div id={`day-mob-panel-${idx}`}>
                <DayExerciseDetail
                  exercise={x}
                  aiAdvice={advice}
                  userNote={userNotes[x.name]?.trim() ?? ''}
                  aiDate={aiDate}
                  canvasId={`c-day-mob-${idx}`}
                  historyLimit={8}
                  rangeLabel={rangeLabel}
                  chartConfig={mobileChartCfg}
                  showTrend={showTrend && mobileCanTrend}
                  canShowTrend={mobileCanTrend}
                  onToggleTrend={onToggleTrend}
                  embedded
                  onStartWorkout={onStartWorkout}
                  onEditNote={() => onEditNote(x.name)}
                />
              </div>
            </Collapsible>
          </div>
        );
      })}
    </div>
  );
}
