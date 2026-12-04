import { useMemo } from 'preact/hooks';
import { AiInsightBanner } from '../components/common/AiInsightBanner';
import { RangePicker } from '../components/common/RangePicker';
import { ViewHeader } from '../components/common/ViewHeader';
import { BodyChartsSection } from '../components/body/BodyChartsSection';
import { MeasuresHistoryTable } from '../components/body/MeasuresHistoryTable';
import { useAppStore } from '../store/appStore';
import { buildBodyViewModel, buildCompChartConfig, buildPerimChartConfig } from '../store/bodySelectors';
import { r1, short, type State } from '../ui/shared';

interface BodyViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

/**
 * Vista `Cuerpo y medidas`: composición corporal, perímetros, gráficas e historial con edición modal.
 */
export function BodyView({ state: propState }: BodyViewProps) {
  const { state: storeState, plan, analytics } = useAppStore();
  const state = propState ?? storeState;
  const vm = useMemo(
    () => buildBodyViewModel(state),
    [state.measures, state.settings, state.ranges, state.customRanges, state.measureDate, state.measureDraft, state.measurePerimOpen, state.bodyMetric, state.perimeter],
  );

  const compCfg = useMemo(
    () => buildCompChartConfig(vm.msInRange, vm.activeCompMode, state.measures),
    [state.measures, vm.bounds.from, vm.bounds.to, vm.activeCompMode],
  );
  const perimCfg = useMemo(
    () => buildPerimChartConfig(state, vm.msInRange),
    [state.measures, vm.bounds.from, vm.bounds.to, state.perimeter],
  );

  return (
    <div class="space-y-5">
      <ViewHeader
        title="Cuerpo y medidas"
        subtitle={`Peso con media móvil de 7 días, composición corporal y perímetros${vm.hasFilter ? ` · ${vm.bounds.label}` : ''}.`}
        right={
          <RangePicker
            active={vm.bounds.key}
            custom={state.customRanges?.body}
            onSelectRange={(key) => plan.setRange('body', key)}
            onChangeFrom={(val) => plan.setCustomRangeDate('body', 'from', val)}
            onChangeTo={(val) => plan.setCustomRangeDate('body', 'to', val)}
          />
        }
      />

      <AiInsightBanner
        state={state}
        pattern={/composici|cuerpo|antropo/i}
        aside={
          vm.ms.length > 0 ? (
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span class="block text-xs text-gray-400">Último registro</span>
                <span class="tabular-nums text-lg font-extrabold text-white">
                  {short(vm.measuresDesc[0]?.date ?? '')}
                  {vm.measuresDesc[0]?.weight != null ? ` · ${r1(vm.measuresDesc[0].weight)} kg` : ''}
                </span>
              </div>
              <button type="button" class="btn-primary min-h-[44px]" onClick={() => analytics.openMeasureModal()}>
                + Registrar peso / medidas de hoy
              </button>
            </div>
          ) : (
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span class="block text-xs text-gray-400">Último registro</span>
                <span class="tabular-nums text-lg font-extrabold text-white">—</span>
                <span class="block text-xs text-gray-400">Sin mediciones aún</span>
              </div>
              <button type="button" class="btn-primary min-h-[44px]" onClick={() => analytics.openMeasureModal()}>
                + Registrar primera medición
              </button>
            </div>
          )
        }
      />

      <BodyChartsSection
        compCount={vm.compCount}
        hasCompWeight={vm.hasCompWeight}
        hasCompMuscle={vm.hasCompMuscle}
        activeCompMode={vm.activeCompMode}
        compVerdict={vm.compVerdict}
        hasAnyPerim={vm.hasAnyPerim}
        compCfg={compCfg}
        perimCfg={perimCfg}
        activePerimeter={state.perimeter}
        perimeterLabel={vm.pk.label}
        totalMeasures={vm.ms.length}
        hasFilter={vm.hasFilter}
        rangeLabel={vm.bounds.label}
        onChangeCompMode={analytics.setBodyMetric}
        onChangePerimeter={analytics.setPerimeter}
      />

      <MeasuresHistoryTable
        measuresDesc={vm.measuresDesc}
        totalMeasures={vm.ms.length}
        hasFilter={vm.hasFilter}
        rangeLabel={vm.bounds.label}
        tableCols={vm.tableCols}
        activeDate={state.activeModal?.type === 'measure' ? vm.activeDate : ''}
        onEditMeasure={analytics.editMeasure}
        onDeleteMeasure={(date) => void analytics.deleteMeasure(date)}
      />
    </div>
  );
}
