import { t, tMuscle } from '../../i18n';
import { formatDurationSec } from '../../lib/analysis';
import type { ExercisePrRecord } from '../../store/recordsSelectors';
import { fmtDate, r1 } from '../../ui/shared';

interface RecordsListProps {
  /** Lista filtrada y ordenada de mejores marcas por ejercicio. */
  records: ExercisePrRecord[];
  /** Abre el historial detallado del ejercicio seleccionado. */
  onOpenHistory: (exName: string) => void;
}

/**
 * Lista plana de mejores marcas históricas por ejercicio (`1RM estimado`, peso máx., reps o tiempo).
 */
export function RecordsList({ records, onOpenHistory }: RecordsListProps) {
  if (!records.length) {
    return <p class="py-6 text-center text-sm text-gray-400">{t('records.emptyFiltered')}</p>;
  }

  return (
    <ul class="divide-y divide-white/10 border-y border-white/10">
      {records.map((rec) => {
        const primaryMetric = rec.isTimed
          ? rec.bestWeight > 0
            ? `${r1(rec.bestWeight)} kg`
            : formatDurationSec(rec.bestReps)
          : rec.bestWeight > 0
            ? `${r1(rec.bestE1rm)} kg`
            : `${rec.bestReps} reps`;
        const primaryLabel = rec.isTimed
          ? rec.bestWeight > 0
            ? t('records.colMaxWeight')
            : t('records.colMaxTime')
          : rec.bestWeight > 0
            ? t('records.colE1rm')
            : t('records.colMaxReps');
        const subMetric = rec.isTimed
          ? rec.bestWeight > 0
            ? `${formatDurationSec(rec.bestWeightReps)} · ${t('records.maxShort', { val: formatDurationSec(rec.bestReps) })}`
            : ''
          : rec.bestWeight > 0
            ? `${t('records.maxShort', { val: `${r1(rec.bestWeight)}×${rec.bestWeightReps}` })}`
            : '';

        return (
          <li key={rec.name}>
            <button
              type="button"
              class="flex w-full min-h-[56px] items-center justify-between gap-3 py-3 px-1.5 -mx-1.5 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={() => onOpenHistory(rec.name)}
            >
              <span class="min-w-0 flex-1 space-y-0.5">
                <span class="flex flex-wrap items-center gap-1.5">
                  <span class="truncate text-sm font-bold text-white">{rec.name}</span>
                  {rec.isUnilateral && (
                    <span class="rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-gray-300">
                      {t('workout.unilateralShort')}
                    </span>
                  )}
                </span>
                <span class="block text-xs text-gray-400 tabular-nums">
                  {rec.primaryMuscle ? `${tMuscle(rec.primaryMuscle)} · ` : ''}
                  {rec.latestPrDate ? fmtDate(rec.latestPrDate) : '—'}
                </span>
              </span>
              <span class="shrink-0 text-right tabular-nums">
                <span class="block text-sm font-extrabold text-white">{primaryMetric}</span>
                <span class="block text-[11px] text-gray-400">
                  {subMetric || primaryLabel}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
