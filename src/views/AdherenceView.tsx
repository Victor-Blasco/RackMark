import { useEffect, useMemo, useState } from 'preact/hooks';
import { AdherenceCalendar } from '../components/adherence/AdherenceCalendar';
import { AdherenceSessionsList } from '../components/adherence/AdherenceSessionsList';
import { WellbeingSection } from '../components/adherence/WellbeingSection';
import { AiInsightBanner, NoDataCard } from '../components/common/AiInsightBanner';
import { RangePicker } from '../components/common/RangePicker';
import { SegmentedControl, type SegmentedOption } from '../components/common/SegmentedControl';
import { ViewHeader } from '../components/common/ViewHeader';
import { t, tDayName, tPlural } from '../i18n';
import { buildAdherenceViewModel } from '../store/adherenceSelectors';
import { useAppStore } from '../store/appStore';
import { r1, type State } from '../ui/shared';

interface AdherenceViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
  /** Sección inicial activa (`workouts` o `wellbeing`). */
  initialSection?: 'workouts' | 'wellbeing';
}

/**
 * Vista `Adherencia y bienestar`: constancia semanal, cardio, sueño, pulsaciones en reposo y pasos diarios.
 */
export function AdherenceView({ state: propState, initialSection = 'workouts' }: AdherenceViewProps) {
  const { state: storeState, plan, log, analytics, setTab, openSessionDetail } = useAppStore();
  const state = propState ?? storeState;
  const vm = useMemo(
    () => buildAdherenceViewModel(state),
    [state.strength, state.cardio, state.wellbeing, state.settings, state.analysis, state.ranges, state.customRanges],
  );
  const [section, setSection] = useState<'workouts' | 'wellbeing'>(initialSection);
  const sections: ReadonlyArray<SegmentedOption<'workouts' | 'wellbeing'>> = [
    {
      id: 'workouts',
      label: (
        <>
          <span class="sm:hidden">{t('adherence.tabCalendarShort')}</span>
          <span class="hidden sm:inline">{t('adherence.tabCalendarLong')}</span>
        </>
      ),
    },
    { id: 'wellbeing', label: t('adherence.tabWellbeing') },
  ];

  useEffect(() => {
    if (!state.adherenceScrollTs) return;
    setSection('workouts');
    const raf = requestAnimationFrame(() => {
      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      document.getElementById('adherence-sessions')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      analytics.consumeAdherenceScroll();
    });
    return () => cancelAnimationFrame(raf);
  }, [state.adherenceScrollTs]);

  return (
    <div class="space-y-5">
      <ViewHeader
        title={t('adherence.title')}
        subtitle={t('adherence.subtitle', { range: vm.bounds.label })}
        mobileLeft={
          <SegmentedControl
            options={sections}
            value={section}
            ariaLabel={t('adherence.sectionAria')}
            onChange={setSection}
          />
        }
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

      <div class="hidden lg:block">
        <SegmentedControl
          options={sections}
          value={section}
          ariaLabel={t('adherence.sectionAria')}
          onChange={setSection}
        />
      </div>

      {section === 'workouts' ? (
        <>
          {!vm.hasStrength && <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />}

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-1">
            <div>
              <span class="block text-xs text-gray-400">
                {vm.isCurrentWeekOnly ? t('adherence.thisWeek') : t('adherence.weeklyAvg', { range: vm.bounds.label })}
              </span>
              <span class="tabular-nums text-xl font-extrabold text-white">{r1(vm.avg)}</span>
              <span class="block text-xs text-gray-400">
                {tPlural('adherence.dayTrained', vm.isCurrentWeekOnly ? vm.avg : 2)}
              </span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">{tPlural('adherence.streakTarget', vm.targetDays)}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.streak}</span>
              <span class="block text-xs text-gray-400">{t('adherence.fullWeeks')}</span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">{t('adherence.split', { range: vm.bounds.label })}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">
                {vm.routines.map((r) => vm.counts[r] ?? 0).join('/')}
              </span>
              <span class="block text-xs text-gray-400">{vm.routines.map(tDayName).join(' · ')}</span>
            </div>
            <button
              type="button"
              title={t('cardio.addCardioAria')}
              onClick={() => analytics.openCardioModal()}
              class="min-w-0 min-h-[44px] -mx-2 -my-1 px-2 py-1 rounded-lg text-left hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue transition-colors"
            >
              <span class="block text-xs text-gray-400">{t('adherence.cardio', { range: vm.bounds.label })}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.cardioCount}</span>
              <span class="block text-xs tabular-nums text-gray-400">
                {r1(vm.cardioDistKm)} km · {Math.round(vm.cardioDurMin)} min
              </span>
            </button>
          </div>

          <AdherenceCalendar
            calendar={vm.calendar}
            bounds={vm.bounds}
            routines={vm.routines}
            settings={state.settings}
            onInspectSession={(id) => openSessionDetail(id)}
            onOpenWellbeing={(date) => analytics.openWellbeingModal(date)}
            onOpenCardio={(opts) => analytics.openCardioModal(opts)}
          />

          <AdherenceSessionsList
            sessions={vm.recentSessions}
            filters={vm.sessionFilters}
            rangeLabel={vm.bounds.label}
            weekFilter={state.adherenceWeekFilter}
            initialFilter={state.adherenceRoutineFilter}
            filterTrigger={state.adherenceScrollTs}
            onClearWeekFilter={() => analytics.clearAdherenceWeekFilter()}
            onInspectSession={(id) => openSessionDetail(id)}
            onOpenStrengthSession={(id, date, day) => void log.editHistorySession(id, date, day)}
          />
        </>
      ) : (
        <div class="space-y-5">
          <AiInsightBanner state={state} pattern={/recuperaci|sueñ|suen|neat|card|recovery|sleep|steps|fatigue/i} />
          <WellbeingSection
            rangeLabel={vm.bounds.label}
            wellStats={vm.wellStats}
            sleepChartCfg={vm.sleepChartCfg}
            sleepScheduleChartCfg={vm.sleepScheduleChartCfg}
            stepsChartCfg={vm.stepsChartCfg}
            stepsPoints={vm.stepsPoints}
            onOpenWellbeingModal={(date) => analytics.openWellbeingModal(date)}
          />
        </div>
      )}
    </div>
  );
}
