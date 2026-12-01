import { AdherenceCalendar } from '../components/adherence/AdherenceCalendar';
import { AdherenceSessionsList } from '../components/adherence/AdherenceSessionsList';
import { AiInsightBanner, NoDataCard } from '../components/common/AiInsightBanner';
import { ChartCanvas } from '../components/common/ChartCanvas';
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
  const { state: storeState, plan, log, setTab } = useAppStore();
  const state = propState ?? storeState;
  const vm = buildAdherenceViewModel(state);

  if (vm.isEmpty) {
    return <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />;
  }

  return (
    <div class="space-y-5">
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

      <AdherenceCalendar
        calendar={vm.calendar}
        bounds={vm.bounds}
        routines={vm.routines}
        settings={state.settings}
      />

      {(vm.sleepChartCfg || vm.stepsChartCfg) && (
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2 pb-5 border-b border-white/10">
          {vm.sleepChartCfg && (
            <div class="min-w-0 space-y-2">
              <div>
                <h3 class="font-bold text-white">Sueño y recuperación · HRV ({vm.bounds.label})</h3>
                <p class="text-xs text-gray-400 mt-0.5">HRV (variabilidad cardíaca): valores más altos suelen indicar mejor recuperación.</p>
              </div>
              <div class="chart-box"><ChartCanvas id="c-well-sleep" config={vm.sleepChartCfg} /></div>
            </div>
          )}
          {vm.stepsChartCfg && (
            <div class="min-w-0 space-y-2">
              <h3 class="mb-2 font-bold text-white">Pasos diarios ({vm.bounds.label})</h3>
              <div class="chart-box"><ChartCanvas id="c-well-steps" config={vm.stepsChartCfg} /></div>
            </div>
          )}
        </div>
      )}

      <AdherenceSessionsList
        sessions={vm.recentSessions}
        filters={vm.sessionFilters}
        rangeLabel={vm.bounds.label}
        onOpenStrengthSession={(id, date, day) => void log.editHistorySession(id, date, day)}
      />
    </div>
  );
}
