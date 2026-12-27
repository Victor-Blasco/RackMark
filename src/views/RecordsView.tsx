import { useMemo, useState } from 'preact/hooks';
import { NoDataCard } from '../components/common/AiInsightBanner';
import { ListboxSelect } from '../components/common/ListboxSelect';
import { RangePicker } from '../components/common/RangePicker';
import { SearchInput } from '../components/common/SearchInput';
import { SegmentedControl, type SegmentedOption } from '../components/common/SegmentedControl';
import { ViewHeader } from '../components/common/ViewHeader';
import { PrTimelineList } from '../components/records/PrTimelineList';
import { RecordsList } from '../components/records/RecordsList';
import { ExerciseHistoryDrawer } from '../components/workout/ExerciseHistoryDrawer';
import { t, tMuscle } from '../i18n';
import { useAppStore } from '../store/appStore';
import { buildRecordsViewModel, type RecordsSortKey } from '../store/recordsSelectors';
import { fmtDate, type State } from '../ui/shared';

interface RecordsViewProps {
  /** Estado explícito opcional para renderizado aislado en tests. */
  state?: State;
}

/**
 * Vista `Récords`: muro global de mejores marcas históricas y cronología reciente de PRs.
 */
export function RecordsView({ state: propState }: RecordsViewProps) {
  const { state: storeState, plan, setTab } = useAppStore();
  const state = propState ?? storeState;
  const [section, setSection] = useState<'best' | 'timeline'>('best');
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [sort, setSort] = useState<RecordsSortKey>('recent');
  const [historyExName, setHistoryExName] = useState<string | null>(null);

  const vm = useMemo(
    () => buildRecordsViewModel(state, { query, muscle, sort }),
    [state.strength, state.analysis, state.settings, state.ranges, state.customRanges, query, muscle, sort],
  );

  const sections: ReadonlyArray<SegmentedOption<'best' | 'timeline'>> = [
    { id: 'best', label: t('records.tabBest') },
    { id: 'timeline', label: t('records.tabTimeline') },
  ];

  const sortOptions = [
    { id: 'recent', label: t('records.sortRecent') },
    { id: 'e1rm', label: t('records.sortE1rm') },
    { id: 'weight', label: t('records.sortWeight') },
    { id: 'name', label: t('records.sortName') },
  ];

  const muscleOptions = [
    { id: '', label: t('records.allMuscles') },
    ...vm.muscles.map((m) => ({ id: m, label: tMuscle(m) })),
  ];

  const historyStats = historyExName ? state.analysis.exercises.get(historyExName) : undefined;

  return (
    <div class="space-y-5">
      <ViewHeader
        title={t('records.title')}
        subtitle={t('records.subtitle', { range: vm.bounds.label })}
        mobileLeft={
          <SegmentedControl
            options={sections}
            value={section}
            ariaLabel={t('records.sectionAria')}
            onChange={setSection}
          />
        }
        right={
          <RangePicker
            active={vm.bounds.key}
            custom={state.customRanges?.records}
            onSelectRange={(key) => plan.setRange('records', key)}
            onChangeFrom={(val) => plan.setCustomRangeDate('records', 'from', val)}
            onChangeTo={(val) => plan.setCustomRangeDate('records', 'to', val)}
          />
        }
      />

      <div class="hidden lg:block">
        <SegmentedControl
          options={sections}
          value={section}
          ariaLabel={t('records.sectionAria')}
          onChange={setSection}
        />
      </div>

      {!vm.hasStrength ? (
        <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />
      ) : (
        <>
          <div class="grid grid-cols-3 gap-4 pb-1">
            <div>
              <span class="block text-xs text-gray-400">{t('records.kpiPrsRange')}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.kpis.prsInRange}</span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">{t('records.kpiExercises')}</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.kpis.trackedExercises}</span>
            </div>
            <div class="min-w-0">
              <span class="block text-xs text-gray-400">{t('records.kpiLatest')}</span>
              <span class="block truncate tabular-nums text-base sm:text-xl font-extrabold text-white">
                {vm.kpis.latestPrDate ? fmtDate(vm.kpis.latestPrDate) : '—'}
              </span>
              {vm.kpis.latestPrName && (
                <span class="block truncate text-xs text-gray-400">{vm.kpis.latestPrName}</span>
              )}
            </div>
          </div>

          <search class="flex flex-wrap items-center gap-2">
            <div class="min-w-[180px] flex-1">
              <SearchInput
                id="recordsSearch"
                value={query}
                onInput={setQuery}
                onClear={() => setQuery('')}
                placeholder={t('records.searchPlaceholder')}
                ariaLabel={t('records.searchAria')}
              />
            </div>
            {vm.muscles.length > 0 && (
              <ListboxSelect
                ariaLabel={t('records.muscleFilterAria')}
                className="w-40 shrink-0"
                value={muscle}
                options={muscleOptions}
                onChange={setMuscle}
              />
            )}
            {section === 'best' && (
              <ListboxSelect
                ariaLabel={t('records.sortAria')}
                className="w-40 shrink-0"
                value={sort}
                options={sortOptions}
                onChange={(v) => setSort(v as RecordsSortKey)}
              />
            )}
          </search>

          {section === 'best' ? (
            <RecordsList records={vm.records} onOpenHistory={setHistoryExName} />
          ) : (
            <PrTimelineList items={vm.timeline} onOpenHistory={setHistoryExName} />
          )}
        </>
      )}

      <ExerciseHistoryDrawer
        open={Boolean(historyExName && historyStats)}
        exName={historyExName ?? ''}
        hist={historyStats}
        settings={state.settings}
        fixedNote={historyExName ? state.settings.notes[historyExName]?.trim() : undefined}
        onClose={() => setHistoryExName(null)}
      />
    </div>
  );
}
