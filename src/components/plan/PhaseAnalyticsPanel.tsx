import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { buildMonthGrid, formatMonthTitle, type CalendarGridDay } from '../../store/adherenceCalendar';
import { buildPhaseAnalytics } from '../../store/phaseSelectors';
import type { DateBounds, State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { MonthCalendarGrid } from '../common/MonthCalendarGrid';
import { ViewHeader } from '../common/ViewHeader';
import { PhaseKpiRow } from './PhaseKpiRow';

interface PhaseAnalyticsPanelProps {
  /** Estado global con fases, fuerza, cardio y medidas. */
  state: State;
  /** Bloque opcional de gestión de fases mostrado en la segunda columna en escritorio. */
  managePhases?: ComponentChildren;
}

/**
 * Análisis visual de fases: chips con color sobrio, calendario *lowkey* con bandas translúcidas y 4 KPIs neutros.
 */
export function PhaseAnalyticsPanel({ state, managePhases }: PhaseAnalyticsPanelProps) {
  const emptyBounds: DateBounds = { key: 'Todo', from: null, to: null, label: t('range.Todo') };
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const vm = useMemo(
    () => buildPhaseAnalytics(state, selectedId),
    [state.settings, state.measures, state.strength, state.cardio, state.analysis, selectedId],
  );
  const [monthIdx, setMonthIdx] = useState(vm.defaultMonthIdx);
  const tablistRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMonthIdx(vm.defaultMonthIdx);
  }, [vm.active.id, vm.defaultMonthIdx]);

  const activeYm = vm.months[Math.min(monthIdx, Math.max(0, vm.months.length - 1))] ?? vm.today.slice(0, 7);
  const prevYm = monthIdx > 0 ? vm.months[monthIdx - 1] : undefined;

  const onTabKeyDown = (e: KeyboardEvent, idx: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !vm.blocks.length) return;
    e.preventDefault();
    const nextIdx = e.key === 'ArrowRight'
      ? (idx + 1) % vm.blocks.length
      : e.key === 'ArrowLeft'
        ? (idx - 1 + vm.blocks.length) % vm.blocks.length
        : e.key === 'Home' ? 0 : vm.blocks.length - 1;
    const nextBlock = vm.blocks[nextIdx];
    if (!nextBlock) return;
    setSelectedId(nextBlock.id);
    tablistRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus();
  };

  const renderPhaseDay = (c: CalendarGridDay, colIdx: number) => {
    if (!c.inMonth) {
      return (
        <div
          key={c.iso}
          aria-hidden="true"
          class="flex min-h-[44px] items-center justify-center text-xs sm:text-sm tabular-nums text-gray-400/50"
        >
          {c.dayNum}
        </div>
      );
    }

    const phase = vm.phaseForDate(c.iso);
    const isSel = phase?.id === vm.active.id;
    const curYm = c.iso.slice(0, 7);
    const prevIso = new Date(Date.parse(`${c.iso}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
    const nextIso = new Date(Date.parse(`${c.iso}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    const prevPhase = prevIso.slice(0, 7) === curYm ? vm.phaseForDate(prevIso) : undefined;
    const nextPhase = nextIso.slice(0, 7) === curYm ? vm.phaseForDate(nextIso) : undefined;
    const isStart = Boolean(phase) && (phase?.id !== prevPhase?.id || colIdx === 0);
    const isEnd = Boolean(phase) && (phase?.id !== nextPhase?.id || colIdx === 6);
    const trained = vm.trainedDates.has(c.iso);
    const bandRoundCls = `${isStart ? 'rounded-l-full' : ''} ${isEnd ? 'rounded-r-full' : ''}`;
    const bandStyle = phase
      ? { backgroundColor: isSel ? `${phase.color}24` : `${phase.color}10` }
      : undefined;
    const circleStyle = phase && trained
      ? {
          backgroundColor: isSel ? `${phase.color}38` : `${phase.color}20`,
          borderColor: phase.color,
        }
      : undefined;
    const circleCls = phase && trained
      ? isSel
        ? 'border-2 text-gray-100 font-extrabold'
        : 'border text-gray-100 font-bold'
      : phase
        ? isSel
          ? 'text-white font-semibold'
          : 'text-gray-200 font-medium'
        : 'text-gray-300';

    return (
      <button
        key={c.iso}
        type="button"
        disabled={!phase}
        aria-label={t('plan.phaseDayAria', {
          iso: c.iso,
          phase: phase ? ` · ${phase.name}` : '',
          trained: trained ? t('plan.phaseDayTrainedSuffix') : '',
        })}
        aria-pressed={isSel ? 'true' : undefined}
        onClick={() => phase && setSelectedId(phase.id)}
        class="relative flex min-h-[44px] items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
      >
        <span
          class={`flex h-9 w-full items-center justify-center transition-colors ${bandRoundCls}`}
          style={bandStyle}
        >
          <span
            class={`flex h-9 w-9 items-center justify-center rounded-full text-xs sm:text-sm tabular-nums transition-transform ${circleCls} ${c.isToday ? 'ring-1 ring-white/40' : ''}`}
            style={circleStyle}
          >
            {c.dayNum}
          </span>
        </span>
      </button>
    );
  };

  return (
    <section class="space-y-4">
      <ViewHeader
        title={t('plan.headerPhasesTitle')}
        subtitle={`${vm.active.name} · ${vm.rangeLabel}`}
        right={
          <div ref={tablistRef} class="flex flex-wrap gap-1.5" role="tablist" aria-label={t('plan.configuredPhasesAria')}>
            {vm.blocks.map((b, idx) => {
              const on = b.id === vm.active.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="tab"
                  tabIndex={on ? 0 : -1}
                  aria-selected={on ? 'true' : 'false'}
                  onClick={() => setSelectedId(b.id)}
                  onKeyDown={(e) => onTabKeyDown(e, idx)}
                  class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${on ? 'border-white/30 bg-cardDark text-white' : 'border-white/10 text-gray-400 hover:text-white'}`}
                >
                  <span class="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: b.color }} aria-hidden="true" />
                  <span>{b.name}</span>
                </button>
              );
            })}
          </div>
        }
      />

      <div class="pb-4 border-b border-white/10 space-y-3">
        <div class="hidden lg:flex items-center justify-between gap-2">
          <span class="text-xs text-gray-400">{t('plan.phaseCalendarHint')}</span>
          <div class="flex items-center gap-1">
            <button type="button" class="icon-btn border border-white/10 bg-white/[0.03]" disabled={monthIdx <= 0} aria-label={t('plan.phasePrevMonthAria')} onClick={() => setMonthIdx((i) => Math.max(0, i - 1))}>
              <Icon name="caretLeft" className="h-4 w-4" />
            </button>
            <button type="button" class="icon-btn border border-white/10 bg-white/[0.03]" disabled={monthIdx >= vm.months.length - 1} aria-label={t('plan.phaseNextMonthAria')} onClick={() => setMonthIdx((i) => Math.min(vm.months.length - 1, i + 1))}>
              <Icon name="caretRight" className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div class="lg:hidden">
          <MonthCalendarGrid
            title={formatMonthTitle(activeYm)}
            subtitle={t('plan.phaseCalendarSubtitle')}
            cells={buildMonthGrid(activeYm, vm.today, emptyBounds, {})}
            showNav
            canPrev={monthIdx > 0}
            canNext={monthIdx < vm.months.length - 1}
            onPrev={() => setMonthIdx((i) => Math.max(0, i - 1))}
            onNext={() => setMonthIdx((i) => Math.min(vm.months.length - 1, i + 1))}
            renderDay={renderPhaseDay}
          />
        </div>
        <div class={`hidden lg:grid gap-6 ${prevYm ? 'lg:grid-cols-2' : 'lg:grid-cols-1 max-w-md'}`}>
          {prevYm && <MonthCalendarGrid title={formatMonthTitle(prevYm)} cells={buildMonthGrid(prevYm, vm.today, emptyBounds, {})} renderDay={renderPhaseDay} />}
          <MonthCalendarGrid title={formatMonthTitle(activeYm)} cells={buildMonthGrid(activeYm, vm.today, emptyBounds, {})} renderDay={renderPhaseDay} />
        </div>
      </div>

      <PhaseKpiRow vm={vm} />

      {(vm.lifts.length > 0 || managePhases) && (
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-12 pt-4 border-t border-white/10 items-start">
          <div class={managePhases ? 'lg:col-span-6 space-y-2' : 'lg:col-span-12 space-y-2'}>
            <h2 class="text-sm font-bold text-white">{t('plan.progressInPhase', { name: vm.active.name })}</h2>
            {vm.lifts.length > 0 ? (
              <div class="divide-y divide-white/10 border-y border-white/10">
                {vm.lifts.map((l) => (
                  <div key={l.name} class="flex items-center justify-between gap-4 py-2.5 text-xs sm:text-sm">
                    <span class="text-gray-200 truncate">{l.name}</span>
                    <span class={`shrink-0 tabular-nums font-bold ${l.deltaPct > 1 ? 'text-emerald-300' : l.deltaPct < -1 ? 'text-rose-300' : 'text-gray-300'}`}>{l.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p class="py-3 text-xs text-gray-400">{t('plan.phaseNoComparable')}</p>
            )}
          </div>
          {managePhases && (
            <div class="lg:col-span-6 lg:border-l lg:border-white/10 lg:pl-6">
              {managePhases}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
