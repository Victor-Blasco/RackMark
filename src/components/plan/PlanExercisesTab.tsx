import { useState } from 'preact/hooks';
import { useScrollFade } from '../../hooks/useScrollFade';
import { t, tMuscle } from '../../i18n';
import type { PlanActions } from '../../store/planActions';
import { getExerciseMapData, getExerciseMapFacets } from '../../store/planSelectors';
import { fmtDate, type State } from '../../ui/shared';
import { SearchInput } from '../common/SearchInput';
import { SegmentedControl } from '../common/SegmentedControl';
import { ViewHeader } from '../common/ViewHeader';
import { PlanExerciseMapList } from './PlanExerciseMapList';
import { PlanMergeSection } from './PlanMergeSection';

type QuickFilter = 'none' | 'unassigned' | 'timed' | 'unilateral';

interface PlanExercisesTabProps {
  /** Estado global con ejercicios, alias y mapa muscular. */
  state: State;
  /** Lista completa de nombres conocidos para contador del catálogo. */
  allNames: string[];
  /** Acciones tipadas de edición de ejercicios y músculos. */
  actions: PlanActions;
}

/**
 * Pestaña `Ejercicios y músculos` dentro de Plan: mapeo de importados, fusiones y grupos musculares.
 */
export function PlanExercisesTab({ state, allNames, actions }: PlanExercisesTabProps) {
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('none');
  const unmappedCount = state.analysis.unmapped.length;
  const hiddenCount = state.settings.hiddenExercises?.length ?? 0;
  const mapRes = getExerciseMapData(state);
  const facets = getExerciseMapFacets(state);
  const facetsRef = useScrollFade([facets.length]);
  const [subLead, subTail = ''] = t('plan.exercisesSubtitle', { count: '\0' }).split('\0');

  const unassignedCount = mapRes.items.filter((i) => !i.primary).length;
  const timedCount = mapRes.items.filter((i) => i.isTimed).length;
  const unilateralCount = mapRes.items.filter((i) => i.isUnilateral).length;

  const activeQuick =
    (quickFilter === 'unassigned' && unassignedCount > 0)
    || (quickFilter === 'timed' && timedCount > 0)
    || (quickFilter === 'unilateral' && unilateralCount > 0)
      ? quickFilter
      : 'none';

  const visibleItems = activeQuick === 'unassigned'
    ? mapRes.items.filter((i) => !i.primary)
    : activeQuick === 'timed'
      ? mapRes.items.filter((i) => i.isTimed)
      : activeQuick === 'unilateral'
        ? mapRes.items.filter((i) => i.isUnilateral)
        : mapRes.items;

  const scopeValue = state.showAllExerciseMap ? 'all' : 'inUse';
  const hasQuickFilters = unassignedCount > 0 || timedCount > 0 || unilateralCount > 0;
  const hasActiveFilters = Boolean(state.exerciseMapSearch?.trim() || state.exerciseMapMuscle || activeQuick !== 'none');
  const resetKey = `${scopeValue}|${state.exerciseMapSearch ?? ''}|${state.exerciseMapMuscle ?? ''}|${activeQuick}`;

  const clearFilters = () => {
    actions.clearExerciseMapSearch();
    actions.setExerciseMapMuscle(undefined);
    setQuickFilter('none');
  };

  return (
    <>
      {unmappedCount > 0 && (
        <div class="rounded-2xl border border-amberGold/40 bg-amberGold/5 p-4 space-y-2">
          <h2 class="font-bold text-ink tabular-nums">{t('plan.unmappedTitle', { n: unmappedCount })}</h2>
          <p class="text-xs text-gray-300">{t('plan.unmappedDesc')}</p>
          <div class="grid grid-cols-1 gap-2 xl:grid-cols-2 xl:gap-x-6">
            {[...state.analysis.unmapped].sort((a, b) => b.last.localeCompare(a.last)).map((u) => (
              <div key={u.ref} class="flex items-center gap-2 text-sm">
                <span class="w-40 shrink-0 tabular-nums text-gray-400">{u.ref} · {u.n}× · {fmtDate(u.last)}</span>
                <input
                  class="inp"
                  list="exnames"
                  enterKeyHint="done"
                  placeholder={t('plan.unmappedPlaceholder')}
                  aria-label={t('plan.unmappedNameAria', { ref: u.ref })}
                  onChange={(e) => void actions.assignRefName(u.ref, e.currentTarget.value)}
                />
              </div>
            ))}
          </div>
          <datalist id="exnames">{allNames.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
      )}

      <div class="min-w-0 space-y-3">
        <div>
          <ViewHeader
            title={t('plan.exercisesTitleCount', { n: allNames.length })}
            subtitle={
              <>
                {subLead}
                <span id="exercise-map-count" aria-live="polite" class="tabular-nums">{mapRes.countText}</span>
                {subTail}
              </>
            }
            mobileLeft={
              <span class="text-xs font-medium text-gray-400 tabular-nums">
                {t('plan.exercisesMobileLeft', { n: allNames.length, count: mapRes.countText })}
              </span>
            }
            right={
              <div class="flex flex-wrap items-center gap-2">
                {hiddenCount > 0 && (
                  <button type="button" class="btn-sm" onClick={() => void actions.restoreDefaultExercises()}>
                    {t('plan.restoreDefaults', { n: hiddenCount })}
                  </button>
                )}
                <SegmentedControl
                  value={scopeValue}
                  ariaLabel={t('plan.scopeAria')}
                  variant="subtle"
                  options={[
                    {
                      id: 'inUse',
                      label: t('plan.scopeInUse'),
                      badge: <span class="tabular-nums text-[11px] opacity-80">{mapRes.inUseCount}</span>,
                    },
                    {
                      id: 'all',
                      label: t('plan.scopeAll'),
                      badge: <span class="tabular-nums text-[11px] opacity-80">{allNames.length}</span>,
                    },
                  ]}
                  onChange={(next) => {
                    if ((next === 'all') !== Boolean(state.showAllExerciseMap)) actions.toggleExerciseMapAll();
                  }}
                />
                <button type="button" class="btn-primary-sm" onClick={() => actions.openExerciseModal()}>
                  {t('plan.newExerciseCta')}
                </button>
              </div>
            }
          />
        </div>

        <div class="space-y-2 pb-1">
          <div class="flex items-center gap-2">
            <SearchInput
              id="exerciseMapSearch"
              value={state.exerciseMapSearch ?? ''}
              placeholder={t('plan.searchPlaceholder')}
              ariaLabel={t('plan.searchAria')}
              inputClass="inp min-w-0 w-full pr-10"
              onInput={actions.setExerciseMapSearch}
              onClear={actions.clearExerciseMapSearch}
            />
          </div>
          {(facets.length > 0 || hasQuickFilters) && (
            <div ref={facetsRef} class="flex gap-1.5 overflow-x-auto no-scrollbar scroll-fade-auto sm:flex-wrap pb-1" role="group" aria-label={t('plan.filterMuscleAria')}>
              <button
                type="button"
                aria-pressed={!state.exerciseMapMuscle && activeQuick === 'none' ? 'true' : 'false'}
                class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${!state.exerciseMapMuscle && activeQuick === 'none' ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-400 hover:text-ink'}`}
                onClick={() => {
                  actions.setExerciseMapMuscle(undefined);
                  setQuickFilter('none');
                }}
              >
                {t('plan.filterAll')}
              </button>
              {unassignedCount > 0 && (
                <button
                  type="button"
                  aria-pressed={activeQuick === 'unassigned' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${activeQuick === 'unassigned' ? 'border-amberGold/50 bg-amberGold/15 text-warning' : 'border-line text-gray-400 hover:text-ink'}`}
                  onClick={() => setQuickFilter((cur) => (cur === 'unassigned' ? 'none' : 'unassigned'))}
                >
                  {t('plan.filterUnassigned')} <span class="tabular-nums text-[11px]">{unassignedCount}</span>
                </button>
              )}
              {timedCount > 0 && (
                <button
                  type="button"
                  aria-pressed={activeQuick === 'timed' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${activeQuick === 'timed' ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-400 hover:text-ink'}`}
                  onClick={() => setQuickFilter((cur) => (cur === 'timed' ? 'none' : 'timed'))}
                >
                  {t('plan.filterTimed')} <span class="tabular-nums text-[11px]">{timedCount}</span>
                </button>
              )}
              {unilateralCount > 0 && (
                <button
                  type="button"
                  aria-pressed={activeQuick === 'unilateral' ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${activeQuick === 'unilateral' ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-400 hover:text-ink'}`}
                  onClick={() => setQuickFilter((cur) => (cur === 'unilateral' ? 'none' : 'unilateral'))}
                >
                  {t('plan.filterUnilateral')} <span class="tabular-nums text-[11px]">{unilateralCount}</span>
                </button>
              )}
              {facets.map((f) => (
                <button
                  key={f.name}
                  type="button"
                  aria-pressed={state.exerciseMapMuscle === f.name ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${state.exerciseMapMuscle === f.name ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-400 hover:text-ink'}`}
                  onClick={() => actions.setExerciseMapMuscle(f.name)}
                >
                  {tMuscle(f.name)} <span class="tabular-nums text-[11px]">{f.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div id="exercise-map-results">
          <PlanExerciseMapList
            items={visibleItems}
            resetKey={resetKey}
            showInUseBadge={Boolean(state.showAllExerciseMap)}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
            onRename={(oldName, newName) => actions.renameExercise(oldName, newName)}
            onDelete={(ex) => actions.deleteExercise(ex)}
            onChangePrimary={(ex, p) => void actions.changePrimaryMuscle(ex, p)}
            onToggleSecondary={(ex, sec) => void actions.toggleSecondaryMuscle(ex, sec)}
            onSetTrait={(ex, patch) => void actions.setExerciseTrait(ex, patch)}
          />
        </div>
      </div>

      <PlanMergeSection
        mergeFrom={state.mergeFrom ?? ''}
        mergeTo={state.mergeTo ?? ''}
        aliases={state.settings.aliases}
        onOpenPicker={actions.openMergeExercisePicker}
        onMerge={(from, to) => void actions.mergeExercises(from, to)}
        onUnmerge={(a) => void actions.unmergeExercise(a)}
      />
    </>
  );
}
