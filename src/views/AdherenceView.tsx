import { useEffect } from 'preact/hooks';
import { AdherenceCalendar } from '../components/adherence/AdherenceCalendar';
import { AdherenceSessionsList } from '../components/adherence/AdherenceSessionsList';
import { WellbeingSection } from '../components/adherence/WellbeingSection';
import { AiInsightBanner, NoDataCard } from '../components/common/AiInsightBanner';
import { RangePicker } from '../components/common/RangePicker';
import { ViewHeader } from '../components/common/ViewHeader';
import { buildAdherenceViewModel } from '../store/adherenceSelectors';
import { useAppStore } from '../store/appStore';
import { r1, type State } from '../ui/shared';

interface AdherenceViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

/**
 * Vista `Adherencia y bienestar`: constancia semanal, cardio, sueño, HRV y pasos diarios.
 */
export function AdherenceView({ state: propState }: AdherenceViewProps) {
  const { state: storeState, plan, log, analytics, setTab, openSessionDetail } = useAppStore();
  const state = propState ?? storeState;
  const vm = buildAdherenceViewModel(state);

  useEffect(() => {
    if (!state.adherenceScrollTs) return;
    const raf = requestAnimationFrame(() => {
      document.getElementById('adherence-sessions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(raf);
  }, [state.adherenceScrollTs]);

  if (vm.isEmpty) {
    return (
      <div data-tour="analytics-main" class="space-y-5">
        <ViewHeader
          title="Adherencia y bienestar"
          subtitle="Constancia semanal, cardio, sueño y actividad diaria."
        />
        <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />
      </div>
    );
  }

  return (
    <div class="space-y-5">
      <div data-tour="analytics-main" class="space-y-5">
        {!vm.hasStrength && <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />}

      <ViewHeader
        title="Adherencia y bienestar"
        subtitle={`Constancia semanal, cardio, sueño y actividad diaria (${vm.bounds.label}).`}
        right={
          <RangePicker
            active={vm.bounds.key}
            custom={state.customRanges?.adherence}
            onSelectRange={(key) => plan.setRange('adherence', key)}
            onChangeFrom={(val) => plan.setCustomRangeDate('adherence', 'from', val)}
            onChangeTo={(val) => plan.setCustomRangeDate('adherence', 'to', val)}
          />
        }
      />

      <AiInsightBanner
        state={state}
        pattern={/recuperaci|sueñ|suen|neat|card/i}
        aside={
          <div class="grid grid-cols-2 gap-4">
            <div>
              <span class="block text-xs text-gray-400">
                {vm.isCurrentWeekOnly ? 'Esta semana' : `Media semanal (${vm.bounds.label})`}
              </span>
              <span class="tabular-nums text-xl font-extrabold text-white">{r1(vm.avg)}</span>
              <span class="block text-xs text-gray-400">
                {vm.isCurrentWeekOnly && vm.avg === 1 ? 'día entrenado' : 'días entrenados'}
              </span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">Racha ≥{vm.targetDays} {vm.targetDays === 1 ? 'día' : 'días'}/sem.</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.streak}</span>
              <span class="block text-xs text-gray-400">semanas completas</span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">Reparto ({vm.bounds.label})</span>
              <span class="tabular-nums text-xl font-extrabold text-white">
                {vm.routines.map((r) => vm.counts[r] ?? 0).join('/')}
              </span>
              <span class="block text-xs text-gray-400">{vm.routines.join(' · ')}</span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">Cardio ({vm.bounds.label})</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.cardioCount}</span>
              <span class="block text-xs tabular-nums text-gray-400">
                {r1(vm.cardioDistKm)} km · {Math.round(vm.cardioDurMin)} min
              </span>
            </div>
          </div>
        }
      />
      </div>

      <AdherenceCalendar
        calendar={vm.calendar}
        bounds={vm.bounds}
        routines={vm.routines}
        settings={state.settings}
        onInspectSession={(id) => openSessionDetail(id)}
        onOpenWellbeing={(date) => analytics.openWellbeingModal(date)}
      />

      <WellbeingSection
        rangeLabel={vm.bounds.label}
        wellStats={vm.wellStats}
        sleepChartCfg={vm.sleepChartCfg}
        sleepScheduleChartCfg={vm.sleepScheduleChartCfg}
        stepsChartCfg={vm.stepsChartCfg}
        onOpenWellbeingModal={(date) => analytics.openWellbeingModal(date)}
      />

      <AdherenceSessionsList
        sessions={vm.recentSessions}
        filters={vm.sessionFilters}
        rangeLabel={vm.bounds.label}
        weekFilter={state.adherenceWeekFilter}
        onClearWeekFilter={() => analytics.clearAdherenceWeekFilter()}
        onInspectSession={(id) => openSessionDetail(id)}
        onOpenStrengthSession={(id, date, day) => void log.editHistorySession(id, date, day)}
      />
    </div>
  );
}
