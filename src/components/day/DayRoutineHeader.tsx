import { t, tPlural } from '../../i18n';
import { Icon } from '../common/Icon';
import { RangePicker } from '../common/RangePicker';
import { SegmentedControl } from '../common/SegmentedControl';
import { fmtDate, type DateBounds, type RangeKey } from '../../ui/shared';
import { DayRoutineOptionsMenu } from './DayRoutineOptionsMenu';

interface DayRoutineHeaderProps {
  day: string;
  dayColor: string;
  weekdaysLabel?: string;
  sessCount: number;
  lastSess?: { id?: string; date: string; sets: number; durMin?: number; avgHr?: number; maxHr?: number; kcal?: number };
  bounds: DateBounds;
  hasFilter: boolean;
  customRange?: { from?: string; to?: string };
  unmappedCount: number;
  isEmpty?: boolean;
  tplOpen: boolean;
  simOpen: boolean;
  showingExtra: boolean;
  primaryCount: number;
  extraCount: number;
  onInspectLastSession?: () => void;
  onOpenAllSessions?: () => void;
  onOpenUnmapped: () => void;
  onAddExercise: () => void;
  onToggleTemplates: () => void;
  onNewRoutine: () => void;
  onEditRoutine: () => void;
  onToggleSim: () => void;
  onOpenCatalog: () => void;
  onDeleteRoutine: () => void;
  onOpenLog: () => void;
  onStartWorkout: () => void;
  onSetScope: (scope: 'routine' | 'extra') => void;
  onSelectRange: (k: RangeKey) => void;
  onChangeFrom: (val: string) => void;
  onChangeTo: (val: string) => void;
}

/** Cabecera de `Rutina` con resumen de última sesión, menú compacto de opciones y filtros. */
export function DayRoutineHeader({
  day, dayColor, weekdaysLabel, sessCount, lastSess, bounds, customRange, unmappedCount, isEmpty,
  tplOpen, simOpen, showingExtra, primaryCount, extraCount,
  onInspectLastSession, onOpenAllSessions,
  onOpenUnmapped, onAddExercise, onToggleTemplates, onNewRoutine, onEditRoutine,
  onToggleSim, onOpenCatalog, onDeleteRoutine, onOpenLog, onStartWorkout, onSetScope,
  onSelectRange, onChangeFrom, onChangeTo,
}: DayRoutineHeaderProps) {
  const hideSessionControls = Boolean(isEmpty && sessCount === 0);
  const optionsMenu = (
    <DayRoutineOptionsMenu
      day={day}
      tplOpen={tplOpen}
      simOpen={simOpen}
      onAddExercise={onAddExercise}
      onToggleTemplates={onToggleTemplates}
      onNewRoutine={onNewRoutine}
      onEditRoutine={onEditRoutine}
      onToggleSim={onToggleSim}
      onOpenCatalog={onOpenCatalog}
      onDeleteRoutine={onDeleteRoutine}
    />
  );

  return (
    <section class="pb-4 border-b border-white/10 space-y-3">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2.5">
          <div class="flex min-w-0 items-center gap-2">
            <span class="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: dayColor }} aria-hidden="true" />
            <h1 class="truncate text-lg font-extrabold text-white">{t('nav.routineTitle', { name: day })}</h1>
            {weekdaysLabel && <span class="shrink-0 text-xs font-semibold text-gray-400">· {weekdaysLabel}</span>}
          </div>
          {hideSessionControls ? (
            <div class="shrink-0 flex items-center gap-2">
              {unmappedCount > 0 && (
                <button type="button" class="btn-sm border-amberGold/40 text-amberGold tabular-nums" onClick={onOpenUnmapped}>
                  {t('day.unmappedCount', { n: unmappedCount })}
                </button>
              )}
              {optionsMenu}
            </div>
          ) : (
            <div class="shrink-0">
              <RangePicker
                active={bounds.key}
                custom={customRange}
                onSelectRange={onSelectRange}
                onChangeFrom={onChangeFrom}
                onChangeTo={onChangeTo}
              />
            </div>
          )}
        </div>

        {!hideSessionControls && (
          <div class="space-y-1">
            <p class="text-xs sm:text-sm text-gray-400 tabular-nums">
              {tPlural('day.sessions', sessCount)}
              {lastSess ? (
                <>
                  {' · '}{t('day.lastHeader', { date: fmtDate(lastSess.date), sets: tPlural('common.sets', lastSess.sets) })}
                  {lastSess.durMin ? ` · ${Math.round(lastSess.durMin)} min` : ''}
                  {lastSess.avgHr ? ` · ${lastSess.maxHr ? t('day.hrMaxLabel', { avg: lastSess.avgHr, max: lastSess.maxHr }) : t('day.hrLabel', { avg: lastSess.avgHr })}` : ''}
                  {lastSess.kcal ? ` · ${lastSess.kcal} kcal` : ''}
                </>
              ) : ` · ${t('day.noSessionsRange', { range: bounds.label })}`}
            </p>
            {((lastSess && onInspectLastSession) || (onOpenAllSessions && sessCount > 0)) && (
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                {lastSess && onInspectLastSession && (
                  <button
                    type="button"
                    aria-label={t('day.inspectLastAria', { day, date: fmtDate(lastSess.date) })}
                    class="inline-flex min-h-[44px] sm:min-h-[32px] items-center rounded-lg px-1 -mx-1 text-xs font-semibold text-blue-300 hover:text-white underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                    onClick={onInspectLastSession}
                  >
                    {t('day.viewSummaryArrow')}
                  </button>
                )}
                {onOpenAllSessions && sessCount > 0 && (
                  <button
                    type="button"
                    class="inline-flex min-h-[44px] sm:min-h-[32px] items-center rounded-lg px-1 -mx-1 text-xs font-semibold text-blue-300 hover:text-white underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                    onClick={onOpenAllSessions}
                  >
                    {t('day.viewAllArrow')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!hideSessionControls && (
        <div class="flex flex-wrap items-center justify-between gap-2">
          {extraCount > 0 && primaryCount > 0 ? (
            <SegmentedControl
              role="tablist"
              options={[
                { id: 'routine' as const, label: t('day.inRoutine', { n: primaryCount }) },
                { id: 'extra' as const, label: t('day.extraRoutine', { n: extraCount }) },
              ]}
              value={showingExtra ? 'extra' : 'routine'}
              ariaLabel={t('day.filterAria')}
              className="inline-flex rounded-xl border border-white/10 bg-gray-900/70 p-1 gap-1"
              buttonClassName="min-h-[44px] sm:min-h-[34px] px-3 py-1.5 text-xs tabular-nums"
              onChange={onSetScope}
            />
          ) : primaryCount === 0 && extraCount > 0 ? (
            <span class="text-xs font-semibold text-amberGold tabular-nums">{t('day.onlyExtra', { n: extraCount })}</span>
          ) : <span />}
          <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {unmappedCount > 0 && (
              <button type="button" class="btn-sm border-amberGold/40 text-amberGold tabular-nums" onClick={onOpenUnmapped}>
                {t('day.unmappedCount', { n: unmappedCount })}
              </button>
            )}
            {optionsMenu}
            <button type="button" class="btn-sm sm:text-sm" onClick={onOpenLog}>{t('nav.log')}</button>
            <button type="button" class="btn-primary-sm flex-1 sm:flex-initial sm:text-sm whitespace-nowrap" onClick={onStartWorkout}>
              <Icon name="play" className="h-3.5 w-3.5" /> {t('home.startNamed', { day })}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
