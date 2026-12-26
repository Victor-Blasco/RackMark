import { useState } from 'preact/hooks';
import { t, tMuscle, tPlural } from '../../i18n';
import { MUSCLES } from '../../lib/seed';
import { useAppStore } from '../../store/appStore';
import { plannedVolumeBreakdown } from '../../store/planSelectors';
import { volumeRangeForMuscle, volumeRangeForProfile } from '../../store/volumeSelectors';
import { r1, routineNames, type State } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { PlanVolumeFreqList } from './PlanVolumeFreqList';

interface PlanSidebarWidgetsProps {
  /** Estado global con rutinas y mapa muscular. */
  state: State;
  /** Si es `true`, omite el contenedor lateral de escritorio para embeberlo en línea. */
  inline?: boolean;
}

/**
 * Panel lateral o embebido de frecuencia semanal por rutina y simulador de volumen muscular.
 */
export function PlanSidebarWidgets({ state, inline = false }: PlanSidebarWidgetsProps) {
  const { plan } = useAppStore();
  const [openMuscle, setOpenMuscle] = useState<string | null>(null);
  const s = state.settings;
  const routines = routineNames(s);
  const { totals: volMap, byMuscle, unmapped, totalWeeklySessions, totalPlannedSets } = plannedVolumeBreakdown(s);
  const { min: minSets, max: maxSets, isLightPlan } = volumeRangeForProfile(s.profile);

  const handleFreq = (day: string, freq: number) => void plan.changeRoutineFreq(day, freq);
  const handleCatalog = () => plan.openPlanTab('exercises');
  const unmappedPreview = unmapped.slice(0, 3).map((u) => u.exercise).join(', ');

  const card = (
    <div class="rounded-2xl border border-white/10 bg-cardDark p-4 space-y-3">
      <div class="flex items-baseline justify-between gap-2">
        <h2 class="text-sm font-bold text-white">{t('plan.simTitle')}</h2>
        <span class="tabular-nums text-xs font-semibold text-gray-400">
          {tPlural('plan.simSummary', totalPlannedSets, { days: totalWeeklySessions })}
        </span>
      </div>
      <p class="text-[11px] text-gray-400">
        {t('plan.simLegendLead')}<span class="text-coralRed">↓ &lt;{minSets}</span> · <span class="text-emeraldGreen">✓ {minSets}–{maxSets}</span> · <span class="text-amberGold">↑ &gt;{maxSets}</span>
        {isLightPlan && t('plan.simLightSuffix')}{t('plan.simLegendTail')}
      </p>

      <PlanVolumeFreqList
        state={state}
        routines={routines}
        totalSessions={totalWeeklySessions}
        profileDays={s.profile.daysPerWeek}
        onChangeFreq={handleFreq}
        onDistributeProfileDays={() => void plan.distributeFreqsToProfileDays()}
        onSyncProfileDays={(d) => void plan.syncProfileDaysToPlan(d)}
      />

      {unmapped.length > 0 && (
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs text-amber-200">
          <p class="min-w-0 flex-1 leading-snug">
            {tPlural('plan.unmappedCount', unmapped.length, { preview: unmappedPreview, ellipsis: unmapped.length > 3 ? '…' : '' })}
          </p>
          <button type="button" class="text-xs font-bold text-amberGold underline underline-offset-4 hover:text-amber-200 shrink-0" onClick={handleCatalog}>
            {t('plan.assignMuscle')}
          </button>
        </div>
      )}

      <div class="space-y-1 border-t border-white/10 pt-2.5">
        {MUSCLES.map((m) => {
          const v = volMap.get(m) ?? 0;
          const items = byMuscle.get(m) ?? [];
          const isOpen = openMuscle === m;
          const mRange = volumeRangeForMuscle(m, { min: minSets, max: maxSets });
          const textCol = v === 0
            ? 'text-gray-400'
            : v < mRange.min
              ? mRange.isAccessory ? 'text-gray-300' : 'text-coralRed'
              : v <= mRange.max
                ? 'text-emeraldGreen'
                : 'text-amberGold';
          const barCol = v === 0
            ? 'bg-white/10'
            : v < mRange.min
              ? mRange.isAccessory ? 'bg-gray-400' : 'bg-coralRed'
              : v <= mRange.max
                ? 'bg-emeraldGreen'
                : 'bg-amberGold';
          const cue = v === 0 ? '' : v < mRange.min ? (mRange.isAccessory ? '' : '↓ ') : v <= mRange.max ? '✓ ' : '↑ ';
          const srLabel = v === 0 ? t('plan.srNoSets') : v < mRange.min ? (mRange.isAccessory ? t('plan.srAccessory') : t('plan.srLow')) : v <= mRange.max ? t('plan.srOptimal') : t('plan.srHigh');
          const pct = Math.min(100, Math.round((v / (mRange.max + 2)) * 100));
          const muscleLabel = tMuscle(m);

          return (
            <div key={m}>
              <button
                type="button"
                aria-expanded={isOpen ? 'true' : 'false'}
                class="grid w-full min-h-[44px] sm:min-h-[30px] grid-cols-[96px_1fr_auto] items-center gap-2 rounded-lg px-1 -mx-1 text-left text-xs hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => setOpenMuscle(isOpen ? null : m)}
              >
                <span class="truncate text-gray-200">{muscleLabel}</span>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div class={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none ${barCol}`} style={{ transform: `scaleX(${pct / 100})` }} />
                </div>
                <span class="inline-flex items-center gap-1 tabular-nums font-bold">
                  <span class={`transition-colors duration-200 ${textCol}`}>{cue}{r1(v)}<span class="sr-only">{srLabel}</span></span>
                  <Icon name="caretDown" className={`h-3 w-3 text-gray-400 transition-transform duration-200 motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} />
                </span>
              </button>
              <Collapsible open={isOpen}>
                <div class="mb-1.5 mt-0.5 space-y-1 border-l border-white/10 pl-2.5 text-[11px] text-gray-300">
                  {items.length === 0 ? (
                    <p class="py-0.5 text-gray-400">{t('plan.noActiveExForMuscle', { muscle: muscleLabel })}</p>
                  ) : (
                    items.map((it, idx) => (
                      <div key={`${it.routine}-${it.exercise}-${idx}`} class="flex items-center justify-between gap-2">
                        <span class="min-w-0 truncate">
                          <span class="text-gray-400">{it.routine}{it.freq !== 1 ? ` (${it.freq}×)` : ''} ·</span>{' '}
                          {it.exercise}
                          {it.factor < 1 && <span class="text-gray-400">{t('plan.secondaryCredit')}</span>}
                        </span>
                        <span class="shrink-0 tabular-nums font-semibold text-white">{r1(it.effective)}</span>
                      </div>
                    ))
                  )}
                </div>
              </Collapsible>
            </div>
          );
        })}
      </div>
    </div>
  );

  return inline ? card : <aside class="lg:col-span-4 lg:sticky lg:top-6">{card}</aside>;
}
