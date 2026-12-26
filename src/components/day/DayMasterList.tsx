import type { ChartConfiguration } from 'chart.js';
import { t } from '../../i18n';
import { formatWorkSetsText, type ExStats } from '../../lib/analysis';
import { formatRoutineTargetBadge } from '../../lib/routineTarget';
import { norm } from '../../lib/seed';
import type { AiEntry, RoutineEx } from '../../types';
import { short } from '../../ui/shared';
import { DayDesktopOption } from './DayDesktopOption';
import { DayExerciseDetail } from './DayExerciseDetail';
import { DayMobileAccordion } from './DayMobileAccordion';

interface DayMasterListProps {
  day: string;
  exercises: ExStats[];
  routineRows?: RoutineEx[];
  desktopCur?: string;
  mobileCur?: string;
  desktopEx?: ExStats;
  desktopChartCfg: ChartConfiguration | null;
  desktopCanTrend?: boolean;
  mobileChartCfg: ChartConfiguration | null;
  mobileCanTrend?: boolean;
  showTrend?: boolean;
  onToggleTrend?: () => void;
  rangeLabel: string;
  aiDate?: string;
  userNotes: Record<string, string>;
  aiFor: (ex: ExStats) => AiEntry | undefined;
  onSelectEx: (name: string) => void;
  onStartWorkout: () => void;
  onEditNote: (exName: string) => void;
  onEditRoutineEx?: (idx: number) => void;
  onAddToRoutine?: (exName: string) => void;
}

const lastSummary = (x: ExStats, rangeLabel: string) => {
  if (x.last) return `${short(x.last.date)} · ${formatWorkSetsText(x.last.sets)}`;
  if (x.n === 0 && x.target) return t('day.summaryPending', { target: formatRoutineTargetBadge(x.target) });
  return t('day.summaryEmptyRange', { range: rangeLabel });
};

/**
 * Maestro-detalle adaptable: acordeón vertical en móvil y `role="listbox"` + panel fijo en escritorio.
 */
export function DayMasterList(props: DayMasterListProps) {
  const {
    day, exercises, routineRows = [], desktopCur, desktopEx, desktopChartCfg,
    desktopCanTrend = false, showTrend = false, onToggleTrend,
    rangeLabel, aiDate, userNotes, aiFor, onSelectEx, onStartWorkout, onEditNote,
    onEditRoutineEx, onAddToRoutine,
  } = props;

  const onOptionKeyDown = (e: KeyboardEvent, idx: number, name: string) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      onSelectEx(name);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || !exercises.length) return;
    e.preventDefault();
    e.stopPropagation();
    const nextIdx = e.key === 'ArrowDown'
      ? (idx + 1) % exercises.length
      : e.key === 'ArrowUp'
        ? (idx - 1 + exercises.length) % exercises.length
        : e.key === 'Home' ? 0 : exercises.length - 1;
    const next = exercises[nextIdx];
    if (!next) return;
    onSelectEx(next.name);
    const el = document.getElementById(`day-opt-${nextIdx}`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <>
      <DayMobileAccordion {...props} />

      <div class="hidden lg:grid lg:grid-cols-12 lg:gap-5 xl:gap-6 lg:items-start">
        <div
          class="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-6 rounded-2xl border border-white/10 bg-cardDark divide-y divide-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          role="listbox"
          aria-orientation="vertical"
          aria-label={t('day.listAria', { day })}
          onKeyDown={(ev) => {
            const curIdx = Math.max(0, exercises.findIndex((x) => x.name === desktopCur));
            onOptionKeyDown(ev, curIdx, exercises[curIdx]?.name ?? '');
          }}
        >
          {exercises.map((x, idx) => {
            const rIdx = routineRows.findIndex((r) => norm(r.name) === norm(x.name));
            return (
              <DayDesktopOption
                key={x.name}
                idx={idx}
                exercise={x}
                selected={x.name === desktopCur}
                summary={lastSummary(x, rangeLabel)}
                advice={aiFor(x)}
                routineRow={rIdx >= 0 ? routineRows[rIdx] : undefined}
                routineIdx={rIdx}
                onSelect={() => onSelectEx(x.name)}
                onKeyDown={(ev) => onOptionKeyDown(ev, idx, x.name)}
                onEditRoutineEx={onEditRoutineEx}
                onAddToRoutine={onAddToRoutine}
              />
            );
          })}
        </div>
        <div class="lg:col-span-7 xl:col-span-8 lg:sticky lg:top-6">
          {desktopEx && (
            <div key={desktopEx.name} class="detail-enter">
              <DayExerciseDetail
                exercise={desktopEx}
                aiAdvice={aiFor(desktopEx)}
                userNote={userNotes[desktopEx.name]?.trim() ?? ''}
                aiDate={aiDate}
                canvasId="c-day"
                historyLimit={20}
                rangeLabel={rangeLabel}
                chartConfig={desktopChartCfg}
                showTrend={showTrend && desktopCanTrend}
                canShowTrend={desktopCanTrend}
                onToggleTrend={onToggleTrend}
                onStartWorkout={onStartWorkout}
                onEditNote={() => onEditNote(desktopEx.name)}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
