import { useEffect, useMemo, useState } from 'preact/hooks';
import { t, tMuscle, tPlural } from '../i18n';
import { useScrollFade } from '../hooks/useScrollFade';
import { AiInsightBanner, NoDataCard } from '../components/common/AiInsightBanner';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { RangePicker } from '../components/common/RangePicker';
import { Toggletip } from '../components/common/Toggletip';
import { ViewHeader } from '../components/common/ViewHeader';
import { useAppStore } from '../store/appStore';
import { buildVolumeViewModel, volumeCellStatus, volumeRangeForMuscle } from '../store/volumeSelectors';
import { r1, short, type State } from '../ui/shared';

interface VolumeViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

const MUSCLE_BTN_BASE =
  'inline-flex min-h-[44px] sm:min-h-0 items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

const VOLUME_STATUS_CLASS = {
  empty: 'text-gray-400',
  neutral: 'text-gray-300',
  low: 'text-rose-300',
  optimal: 'text-emeraldGreen',
  high: 'text-amberGold',
} as const;

function cellColor(v: number, isCurrentWeek: boolean, min: number, max: number, isAccessory: boolean): string {
  return VOLUME_STATUS_CLASS[volumeCellStatus(v, isCurrentWeek, min, max, isAccessory)];
}

/**
 * Vista `Volumen semanal`: series efectivas por músculo y tendencia histórica.
 */
export function VolumeView({ state: propState }: VolumeViewProps) {
  const { state: storeState, plan, analytics, setTab } = useAppStore();
  const state = propState ?? storeState;
  const vm = useMemo(
    () => buildVolumeViewModel(state),
    [state.strength, state.settings, state.ranges, state.customRanges, state.muscleSel],
  );
  const [showAllWeeks, setShowAllWeeks] = useState(false);
  const [showAllMuscles, setShowAllMuscles] = useState(false);

  const visibleWeeks = showAllWeeks || vm.weeks.length <= 6 ? vm.weeks : vm.weeks.slice(-6);
  const scrollRef = useScrollFade([visibleWeeks.length, vm.bounds.key, vm.bounds.from, vm.bounds.to]);
  const activeMuscles = vm.muscles.filter((m) => visibleWeeks.some((w) => (vm.vol.get(m)?.get(w) ?? 0) > 0));
  const hasInactiveMuscles = activeMuscles.length > 0 && activeMuscles.length < vm.muscles.length;
  const visibleMuscles = showAllMuscles || !hasInactiveMuscles ? vm.muscles : activeMuscles;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
  }, [visibleWeeks.length, vm.bounds.key, vm.bounds.from, vm.bounds.to]);

  const weeksLabel = tPlural('volume.weeks', vm.weeks.length);

  return (
    <div class="space-y-5">
      <ViewHeader
        title={t('volume.title')}
        subtitle={t('volume.subtitle', { weeks: weeksLabel, range: vm.bounds.label })}
        mobileLeft={
          <span class="text-xs font-medium text-gray-400">
            {t('volume.mobileLeft', { weeks: weeksLabel, range: vm.bounds.label })}
          </span>
        }
        right={
          <RangePicker
            active={vm.bounds.key}
            custom={state.customRanges?.volume}
            onSelectRange={(key) => plan.setRange('volume', key)}
            onChangeFrom={(val) => plan.setCustomRangeDate('volume', 'from', val)}
            onChangeTo={(val) => plan.setCustomRangeDate('volume', 'to', val)}
          />
        }
      />

      {!vm.hasStrength && <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />}

      <AiInsightBanner
        state={state}
        pattern={/rendimiento|fuerza|sobrecarga|ppl|volumen|strength|overload|volume/i}
        aside={
          <div class="grid grid-cols-2 gap-4">
            <div>
              <span class="block text-xs text-gray-400">{t('volume.optimalRange')}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">
                {vm.range.min}–{vm.range.max}
              </span>
              <span class="block text-xs text-gray-400">
                {vm.range.isLightPlan ? t('volume.optimalLight') : t('volume.optimalNormal')}
              </span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">{t('volume.period')}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.weeks.length}</span>
              <span class="block text-xs text-gray-400">{t('volume.periodSub', { range: vm.bounds.label })}</span>
            </div>
            {vm.summaryText && (
              <p class="col-span-2 text-xs text-gray-300 leading-relaxed">{vm.summaryText}</p>
            )}
          </div>
        }
      />

      <div class="pb-5 border-b border-white/10 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-bold text-white">{t('volume.tableTitle')}</h2>
          <button
            type="button"
            class="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-300 hover:bg-electricBlue/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => analytics.openSessionsFromVolume()}
          >
            {t('volume.viewSessionsArrow')}
          </button>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              <span class="text-rose-300">{t('volume.legendLow', { min: vm.range.min })}</span> ·{' '}
              <span class="text-emeraldGreen">{t('volume.legendOptimal', { min: vm.range.min, max: vm.range.max })}</span> ·{' '}
              <span class="text-amberGold">{t('volume.legendHigh', { max: vm.range.max })}</span>
              {vm.range.isLightPlan && t('volume.legendLight')}
            </span>
            <Toggletip label={t('volume.howCounted')} buttonText={t('volume.howCounted')}>
              {t('volume.helpBody')}
            </Toggletip>
          </div>
          {(vm.weeks.length > 6 || hasInactiveMuscles) && (
            <div class="flex flex-wrap items-center gap-1.5">
              {vm.weeks.length > 6 && (
                <button
                  type="button"
                  aria-pressed={showAllWeeks ? 'true' : 'false'}
                  class="min-h-[44px] sm:min-h-[28px] rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-xs font-semibold text-gray-300 hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue tabular-nums"
                  onClick={() => setShowAllWeeks((v) => !v)}
                >
                  {showAllWeeks ? t('volume.showLast6Weeks') : t('volume.showAllWeeks', { n: vm.weeks.length })}
                </button>
              )}
              {hasInactiveMuscles && (
                <button
                  type="button"
                  aria-pressed={showAllMuscles ? 'true' : 'false'}
                  class="min-h-[44px] sm:min-h-[28px] rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-xs font-semibold text-gray-300 hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue tabular-nums"
                  onClick={() => setShowAllMuscles((v) => !v)}
                >
                  {showAllMuscles ? t('volume.showTrainedOnly') : t('volume.showAllMuscles', { n: vm.muscles.length })}
                </button>
              )}
            </div>
          )}
        </div>
        <p class="text-xs text-gray-400">
          {t('volume.instructions')}
          {visibleWeeks.length > 5 && <span class="lg:hidden">{t('volume.scrollHint', { n: visibleWeeks.length })}</span>}
        </p>
        {visibleWeeks.length > 0 ? (
          <div
            ref={scrollRef}
            tabIndex={0}
            role="region"
            aria-label={t('volume.tableTitle')}
            data-sticky-left="1"
            class="relative overflow-x-auto scroll-fade-auto pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue rounded-lg"
          >
            <table class="w-full text-center text-xs sm:text-sm border-separate border-spacing-0">
              <caption class="sr-only">{t('volume.tableTitle')}</caption>
              <thead class="text-xs text-gray-400">
                <tr>
                  <th scope="col" class="sticky left-0 z-10 align-top bg-bgDark py-2 pr-3 text-left whitespace-nowrap border-r border-white/10 shadow-[8px_0_12px_-6px_rgb(var(--c-bg))]">
                    {t('volume.colMuscle')}
                  </th>
                  {visibleWeeks.map((w) => (
                    <th key={w} scope="col" class="align-top min-w-[3.5rem] sm:min-w-[3.75rem] px-1.5 py-1 tabular-nums font-medium whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={t('volume.weekHeaderAria', {
                          date: short(w),
                          current: w === vm.curWeek ? ` ${t('volume.currentWeek')}` : '',
                        })}
                        title={t('volume.weekHeaderTitle', { date: short(w) })}
                        class="flex w-full min-h-[44px] sm:min-h-[34px] flex-col items-center justify-start rounded-lg px-1.5 py-1 text-center hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                        onClick={() => analytics.openSessionsFromVolume(w)}
                      >
                        <span class="underline decoration-white/20 underline-offset-2">{short(w)}</span>
                        {' '}
                        {w === vm.curWeek && <span class="block text-[10px] font-semibold text-blue-300">{t('volume.currentWeek')}</span>}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleMuscles.map((m) => {
                  const active = m === vm.sel;
                  const activeCls = active
                    ? 'border-electricBlue bg-electricBlue/15 text-blue-300'
                    : 'border-white/10 bg-white/[0.03] text-gray-200 hover:border-white/25 hover:text-white';
                  const rowRange = volumeRangeForMuscle(m, vm.range);
                  const latestWeek = visibleWeeks.includes(vm.curWeek)
                    ? vm.curWeek
                    : visibleWeeks[visibleWeeks.length - 1];
                  const latestVal = latestWeek ? (vm.vol.get(m)?.get(latestWeek) ?? 0) : 0;
                  const barStatus = volumeCellStatus(latestVal, latestWeek === vm.curWeek, rowRange.min, rowRange.max, rowRange.isAccessory);
                  const barFill =
                    barStatus === 'low'
                      ? 'rgb(var(--c-coral))'
                      : barStatus === 'optimal'
                        ? 'rgb(var(--c-emerald))'
                        : barStatus === 'high'
                          ? 'rgb(var(--c-amber))'
                          : 'rgb(var(--c-accent))';
                  return (
                    <tr key={m}>
                      <th scope="row" class="sticky left-0 z-10 bg-bgDark py-2 pr-3 text-left font-normal whitespace-nowrap border-t border-gray-800 border-r border-r-white/10 shadow-[8px_0_12px_-6px_rgb(var(--c-bg))]">
                        <button
                          type="button"
                          aria-pressed={active ? 'true' : 'false'}
                          class={`${MUSCLE_BTN_BASE} ${activeCls}`}
                          onClick={() => analytics.selectMuscle(m)}
                        >
                          {tMuscle(m)}
                        </button>
                        <progress
                          class="rm-progress mt-1 block h-1 w-full max-w-[5.5rem]"
                          value={Math.min(Math.max(1, rowRange.max), latestVal)}
                          max={Math.max(1, rowRange.max)}
                          aria-hidden="true"
                          style={{ '--progress-fill': barFill }}
                        />
                      </th>
                      {visibleWeeks.map((w) => {
                        const v = vm.vol.get(m)?.get(w) ?? 0;
                        const isCurrentWeek = w === vm.curWeek;
                        const mRange = volumeRangeForMuscle(m, vm.range);
                        const statusSr = !isCurrentWeek && !mRange.isAccessory && v > 0 && v < mRange.min
                          ? t('volume.cellLowSr')
                          : v > mRange.max
                            ? t('volume.cellHighSr')
                            : '';
                        return (
                          <td key={w} class={`border-t border-gray-800 min-w-[3.5rem] sm:min-w-[3.75rem] px-1 py-0.5 tabular-nums font-bold whitespace-nowrap ${cellColor(v, isCurrentWeek, mRange.min, mRange.max, mRange.isAccessory)}`}>
                            {v > 0 ? (
                              <button
                                type="button"
                                aria-label={t('volume.cellAria', {
                                  muscle: tMuscle(m),
                                  date: short(w),
                                  sets: tPlural('volume.effectiveSets', v, { val: r1(v) }),
                                  status: statusSr,
                                })}
                                title={t('volume.cellTitle', { muscle: tMuscle(m), date: short(w) })}
                                class="inline-flex min-h-[44px] sm:min-h-[34px] min-w-[44px] sm:min-w-[34px] w-full items-center justify-center rounded-lg px-2 py-1 tabular-nums font-bold underline decoration-dotted decoration-gray-400/60 underline-offset-4 transition-colors hover:bg-white/10 hover:decoration-solid active:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                                onClick={() => analytics.openVolumeDetail(m, w)}
                              >
                                {r1(v)}
                                {statusSr && <span class="sr-only">{statusSr}</span>}
                              </button>
                            ) : (
                              '·'
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div class="rounded-xl border border-dashed border-white/10 min-h-[140px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
            <p class="text-sm font-semibold text-gray-300">{t('volume.emptyRange', { range: vm.bounds.label })}</p>
            <p class="text-xs text-gray-400">{t('volume.emptySub')}</p>
          </div>
        )}
      </div>

      <div class="space-y-2">
        <h2 class="mb-2 font-bold text-white">{t('volume.trendTitle', { muscle: tMuscle(vm.sel) })}</h2>
        {vm.hasStrength && vm.weeks.length > 0 ? (
          <div class="chart-box"><ChartCanvas id="c-vol" config={vm.volChartCfg} /></div>
        ) : (
          <div class="rounded-xl border border-dashed border-white/10 min-h-[140px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
            <p class="text-sm font-semibold text-gray-300">{t('volume.emptyTrendTitle', { muscle: tMuscle(vm.sel) })}</p>
            <p class="text-xs text-gray-400">{t('volume.emptyTrendSub')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
