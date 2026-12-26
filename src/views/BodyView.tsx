import { useMemo, useState } from 'preact/hooks';
import { AiInsightBanner } from '../components/common/AiInsightBanner';
import { RangePicker } from '../components/common/RangePicker';
import { ViewHeader } from '../components/common/ViewHeader';
import { BodyChartsSection } from '../components/body/BodyChartsSection';
import { MeasuresHistoryTable } from '../components/body/MeasuresHistoryTable';
import { getLocale, t } from '../i18n';
import { useAppStore } from '../store/appStore';
import { buildBodyViewModel, buildCompChartConfig, buildPerimChartConfig, getPerimLabel } from '../store/bodySelectors';
import { linearTrendSeries, r1, short, type State } from '../ui/shared';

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
  const [pickedPerim, setPickedPerim] = useState(false);
  const [showBf, setShowBf] = useState(false);
  const [showTrend, setShowTrend] = useState(false);
  const locale = getLocale();
  const vm = useMemo(
    () => buildBodyViewModel(state),
    [state.measures, state.settings, state.ranges, state.customRanges, state.measureDate, state.measureDraft, state.measurePerimOpen, state.bodyMetric, state.perimeter, locale],
  );
  const currentPerimHasData = vm.msInRange.some((m) => vm.pk.keys.some((k) => m[k] != null));
  const effectivePerimeter = pickedPerim || currentPerimHasData ? state.perimeter : vm.defaultPerimeter;
  const effectivePerimeterLabel = getPerimLabel(effectivePerimeter);
  const includeBf = showBf || (!vm.hasCompWeight && !vm.hasCompMuscle);
  const canShowTrend = useMemo(() => {
    const comp = vm.msInRange.filter((m) => m.weight != null || m.bf != null || m.muscle != null);
    const hasMainTrend = vm.activeCompMode === 'muscle'
      ? linearTrendSeries(comp.map((m) => ({ date: m.date, value: m.muscle }))) != null
      : linearTrendSeries(comp.map((m) => ({ date: m.date, value: m.weight }))) != null;
    const hasBfTrend = includeBf && linearTrendSeries(comp.map((m) => ({ date: m.date, value: m.bf }))) != null;
    return hasMainTrend || hasBfTrend;
  }, [vm.msInRange, vm.activeCompMode, includeBf]);

  const compCfg = useMemo(
    () => buildCompChartConfig(vm.msInRange, vm.activeCompMode, state.measures, { includeBf, showTrend: showTrend && canShowTrend }),
    [state.measures, vm.bounds.from, vm.bounds.to, vm.activeCompMode, includeBf, showTrend, canShowTrend, locale],
  );
  const perimCfg = useMemo(
    () => buildPerimChartConfig(state, vm.msInRange, effectivePerimeter),
    [state.measures, vm.bounds.from, vm.bounds.to, effectivePerimeter, locale],
  );

  return (
    <div class="space-y-5">
      <ViewHeader
        title={t('body.title')}
        subtitle={t('body.subtitle', { suffix: vm.hasFilter ? ` · ${vm.bounds.label}` : '' })}
        mobileLeft={
          <span class="text-xs font-medium text-gray-400">
            {t('body.mobileLeft', { suffix: vm.hasFilter ? ` · ${vm.bounds.label}` : '' })}
          </span>
        }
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
        pattern={/composici|cuerpo|antropo|composition|physique|weight/i}
        aside={
          vm.ms.length > 0 ? (
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span class="block text-xs text-gray-400">{t('body.lastRecord')}</span>
                <span class="tabular-nums text-lg font-extrabold text-white">
                  {short(vm.measuresDesc[0]?.date ?? '')}
                  {vm.measuresDesc[0]?.weight != null ? ` · ${r1(vm.measuresDesc[0].weight)} kg` : ''}
                </span>
              </div>
              <button type="button" class="btn-primary min-h-[44px]" onClick={() => analytics.openMeasureModal()}>
                {t('body.logTodayCta')}
              </button>
            </div>
          ) : (
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span class="block text-xs text-gray-400">{t('body.lastRecord')}</span>
                <span class="tabular-nums text-lg font-extrabold text-white">—</span>
                <span class="block text-xs text-gray-400">{t('body.noMeasuresYet')}</span>
              </div>
              <button type="button" class="btn-primary min-h-[44px]" onClick={() => analytics.openMeasureModal()}>
                {t('body.logFirstCta')}
              </button>
            </div>
          )
        }
      />

      <BodyChartsSection
        compCount={vm.compCount}
        hasCompWeight={vm.hasCompWeight}
        hasCompMuscle={vm.hasCompMuscle}
        hasCompBf={vm.hasCompBf}
        showBf={showBf}
        onToggleBf={() => setShowBf((v) => !v)}
        showTrend={showTrend && canShowTrend}
        canShowTrend={canShowTrend}
        onToggleTrend={() => setShowTrend((v) => !v)}
        activeCompMode={vm.activeCompMode}
        compVerdict={vm.compVerdict}
        compCfg={compCfg}
        perimCfg={perimCfg}
        activePerimeter={effectivePerimeter}
        perimeterLabel={effectivePerimeterLabel}
        hasAnyPerim={vm.hasAnyPerimChart}
        totalMeasures={vm.ms.length}
        hasFilter={vm.hasFilter}
        rangeLabel={vm.bounds.label}
        onChangeCompMode={analytics.setBodyMetric}
        onChangePerimeter={(p) => {
          setPickedPerim(true);
          analytics.setPerimeter(p);
        }}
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
