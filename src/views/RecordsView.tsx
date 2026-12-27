import { useEffect, useMemo, useState } from 'preact/hooks';
import { NoDataCard } from '../components/common/AiInsightBanner';
import { ListboxSelect } from '../components/common/ListboxSelect';
import { paginateItems, Pagination } from '../components/common/Pagination';
import { RangePicker } from '../components/common/RangePicker';
import { SearchInput } from '../components/common/SearchInput';
import { ViewHeader } from '../components/common/ViewHeader';
import { PrTimelineList } from '../components/records/PrTimelineList';
import { RecordsList } from '../components/records/RecordsList';
import { ExerciseHistoryDrawer } from '../components/workout/ExerciseHistoryDrawer';
import { useScrollFade } from '../hooks/useScrollFade';
import { t, tMuscle } from '../i18n';
import { useAppStore } from '../store/appStore';
import { buildRecordsViewModel, type RecordsSortKey } from '../store/recordsSelectors';
import { fmtDate, type State } from '../ui/shared';

interface RecordsViewProps {
  /** Estado explícito opcional para renderizado aislado en tests. */
  state?: State;
}

const PR_PAGE_SIZE = 5;
const RECORDS_PAGE_SIZE = 12;

/**
 * Vista unificada `Récords`: KPIs, PRs recientes con salto conseguido y muro de mejores marcas filtrables por rango.
 */
export function RecordsView({ state: propState }: RecordsViewProps) {
  const { state: storeState, plan, setTab } = useAppStore();
  const state = propState ?? storeState;
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [sort, setSort] = useState<RecordsSortKey>('recent');
  const [prPage, setPrPage] = useState(1);
  const [recordsPage, setRecordsPage] = useState(1);
  const [historyExName, setHistoryExName] = useState<string | null>(null);

  const vm = useMemo(
    () => buildRecordsViewModel(state, { query, muscle, sort }),
    [state.strength, state.analysis, state.settings, state.ranges, state.customRanges, query, muscle, sort],
  );
  const chipsRef = useScrollFade([vm.muscles.length]);

  useEffect(() => {
    setPrPage(1);
    setRecordsPage(1);
  }, [vm.bounds.key, query, muscle, sort]);

  const sortOptions = [
    { id: 'recent', label: t('records.sortRecent') },
    { id: 'e1rm', label: t('records.sortE1rm') },
    { id: 'weight', label: t('records.sortWeight') },
    { id: 'name', label: t('records.sortName') },
  ];

  const historyStats = historyExName ? state.analysis.exercises.get(historyExName) : undefined;
  const { slice: visiblePrs, page: safePrPage } = paginateItems(vm.timeline, prPage, PR_PAGE_SIZE);
  const { slice: visibleRecords, page: safeRecordsPage } = paginateItems(vm.records, recordsPage, RECORDS_PAGE_SIZE);

  return (
    <div class="space-y-6">
      <ViewHeader
        title={t('records.title')}
        subtitle={t('records.subtitle', { range: vm.bounds.label })}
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

      {!vm.hasStrength ? (
        <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />
      ) : (
        <>
          <div class="grid grid-cols-3 gap-4">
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

          <search class="space-y-2.5">
            <div class="flex flex-wrap items-center gap-2">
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
              <ListboxSelect
                ariaLabel={t('records.sortAria')}
                className="w-40 shrink-0"
                value={sort}
                options={sortOptions}
                onChange={(v) => setSort(v as RecordsSortKey)}
              />
            </div>
            {vm.muscles.length > 0 && (
              <div
                ref={chipsRef}
                role="group"
                aria-label={t('records.muscleFilterAria')}
                class="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-fade-auto sm:flex-wrap pb-0.5 whitespace-nowrap"
              >
                {['', ...vm.muscles].map((m) => {
                  const active = muscle === m;
                  return (
                    <button
                      key={m || 'all'}
                      type="button"
                      aria-pressed={active ? 'true' : 'false'}
                      class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${
                        active
                          ? 'border-electricBlue bg-electricBlue/15 text-blue-300'
                          : 'border-white/10 text-gray-300 hover:border-white/25 hover:text-white'
                      }`}
                      onClick={() => setMuscle(m)}
                    >
                      {m ? tMuscle(m) : t('records.allMuscles')}
                    </button>
                  );
                })}
              </div>
            )}
          </search>

          {vm.timeline.length > 0 && (
            <section class="space-y-2">
              <h2 class="text-sm font-extrabold text-white">
                {t('records.recentPrsTitle')}
                <span class="ml-2 text-xs font-semibold tabular-nums text-gray-400">{vm.timeline.length}</span>
              </h2>
              <PrTimelineList items={visiblePrs} onOpenHistory={setHistoryExName} />
              <Pagination
                page={safePrPage}
                totalItems={vm.timeline.length}
                pageSize={PR_PAGE_SIZE}
                ariaLabel={t('records.recentPrsTitle')}
                onPageChange={setPrPage}
              />
            </section>
          )}

          <section class="space-y-2">
            <h2 class="text-sm font-extrabold text-white">
              {t('records.bestMarksTitle')}
              <span class="ml-2 text-xs font-semibold tabular-nums text-gray-400">{vm.records.length}</span>
            </h2>
            <RecordsList records={visibleRecords} onOpenHistory={setHistoryExName} />
            <Pagination
              page={safeRecordsPage}
              totalItems={vm.records.length}
              pageSize={RECORDS_PAGE_SIZE}
              ariaLabel={t('records.bestMarksTitle')}
              onPageChange={setRecordsPage}
            />
          </section>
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
