import { useMemo, useState } from 'preact/hooks';
import { AiCoachPanel } from '../components/home/AiCoachPanel';
import { NoDataCard } from '../components/common/AiInsightBanner';
import { HomeChartsSection } from '../components/home/HomeChartsSection';
import { HomeHeroStrip } from '../components/home/HomeHeroStrip';
import { LoadControlSection } from '../components/home/LoadControlSection';
import { OnboardingHome } from '../components/home/OnboardingHome';
import { WearHandoffBanner } from '../components/workout/WearHandoffBanner';
import { buildBodyHomeChartConfig, buildHomeExChartConfig, buildHomeViewModel, filterExByRange } from '../store/homeSelectors';
import { useAppStore } from '../store/appStore';
import { linearTrendSeries, type State } from '../ui/shared';

interface HomeViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

/**
 * Vista principal `Resumen`: muestra bienvenida en el Día 1 o KPIs, Coach IA, gráficas y control de cargas.
 */
export function HomeView({ state: propState }: HomeViewProps) {
  const { state: storeState, plan, analytics, tour, cloudLogin, enterDemoMode, setTab, openSessionDetail, adoptRemoteWear } = useAppStore();
  const state = propState ?? storeState;
  const remoteWear = !state.liveWorkout && state.remoteWearLive?.status === 'active'
    ? state.remoteWearLive
    : undefined;
  const [showExTrend, setShowExTrend] = useState(false);
  const [showBodyTrend, setShowBodyTrend] = useState(false);
  const vm = useMemo(
    () => buildHomeViewModel(state),
    [state.strength, state.cardio, state.measures, state.wellbeing, state.settings, state.analysis, state.sel, state.ranges, state.customRanges, state.liveWorkout],
  );
  const canShowExTrend = useMemo(() => {
    const found = vm.cur ? state.analysis.exercises.get(vm.cur) : undefined;
    const sessions = found ? filterExByRange(found, vm.bounds).sessions : [];
    const allBw = sessions.length > 0 && sessions.every((x) => x.top === 0);
    return linearTrendSeries(sessions.map((x) => ({ date: x.date, value: allBw ? x.repsAtTop : x.top }))) != null;
  }, [state.analysis.exercises, vm.cur, vm.bounds.from, vm.bounds.to]);
  const canShowBodyTrend = useMemo(
    () =>
      linearTrendSeries(vm.ms.map((m) => ({ date: m.date, value: m.weight }))) != null
      || linearTrendSeries(vm.ms.map((m) => ({ date: m.date, value: m.bf }))) != null,
    [vm.ms],
  );
  const exChartCfg = useMemo(
    () => (showExTrend && canShowExTrend ? buildHomeExChartConfig(state, { showTrend: true }) : vm.homeExCfg),
    [state.analysis, state.sel, state.ranges, state.customRanges, showExTrend, canShowExTrend, vm.homeExCfg],
  );
  const bodyChartCfg = useMemo(
    () => (showBodyTrend && canShowBodyTrend ? buildBodyHomeChartConfig(vm.ms, state.measures, { showTrend: true }) : vm.bodyHomeCfg),
    [vm.ms, state.measures, showBodyTrend, canShowBodyTrend, vm.bodyHomeCfg],
  );

  if (vm.isOnboarding) {
    return (
      <OnboardingHome
        state={state}
        onOpenWizard={plan.openWizard}
        onStartWorkout={(d) => plan.startWorkout(d)}
        onGoLog={() => plan.openLog()}
        onNavigateTab={setTab}
        onEnterDemo={enterDemoMode}
        onStartTour={tour.start}
      />
    );
  }

  return (
    <div class="space-y-6">
      {remoteWear && <WearHandoffBanner remote={remoteWear} onContinue={adoptRemoteWear} />}
      {!state.strength.length && <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />}

      <HomeHeroStrip
        vm={vm}
        customRange={state.customRanges?.home}
        hasActiveWorkout={Boolean(state.liveWorkout)}
        onStartWorkout={() => plan.startWorkout(state.liveWorkout ? undefined : vm.nextRoutine)}
        onGoLog={() => plan.openLog()}
        onInspectLastSession={vm.lastS ? () => openSessionDetail(vm.lastS!.id) : undefined}
        onOpenBodyMetric={(metric) => {
          analytics.setBodyMetric(metric);
          setTab('body');
        }}
        onOpenWellbeing={() => analytics.openWellbeingModal()}
        onSelectRange={(key) => plan.setRange('home', key)}
        onChangeFrom={(val) => plan.setCustomRangeDate('home', 'from', val)}
        onChangeTo={(val) => plan.setCustomRangeDate('home', 'to', val)}
      />

      <AiCoachPanel
        state={state}
        tone={vm.tone}
        onToneChange={(t) => void plan.setAiTone(t)}
        onSelectTab={plan.setAiTab}
        onGenerate={plan.runAi}
        onRetry={plan.retryAi}
        onDismiss={plan.dismissAi}
        onCloudLogin={cloudLogin}
      />

      <HomeChartsSection
        selectedEx={vm.cur}
        rangeLabel={vm.bounds.label}
        exVerdict={vm.exVerdict}
        bodyVerdict={vm.bodyVerdict}
        exChartCfg={exChartCfg}
        bodyChartCfg={bodyChartCfg}
        showExTrend={showExTrend && canShowExTrend}
        canShowExTrend={canShowExTrend}
        onToggleExTrend={() => setShowExTrend((v) => !v)}
        showBodyTrend={showBodyTrend && canShowBodyTrend}
        canShowBodyTrend={canShowBodyTrend}
        onToggleBodyTrend={() => setShowBodyTrend((v) => !v)}
        onOpenPicker={plan.openHomeExercisePicker}
      />

      <LoadControlSection
        rows={vm.rows}
        suggestedDay={vm.nextRoutine}
        onOpenDetail={plan.openExDetail}
        onGoLog={() => plan.openLog()}
      />
    </div>
  );
}
