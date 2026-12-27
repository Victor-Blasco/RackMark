import { t, tMuscle } from '../../i18n';
import type { PrKind, PrTimelineItem } from '../../store/recordsSelectors';
import { fmtDate } from '../../ui/shared';

interface PrTimelineListProps {
  /** Lista cronológica descendente de récords personales conseguidos. */
  items: PrTimelineItem[];
  /** Abre el historial detallado del ejercicio pulsado. */
  onOpenHistory: (exName: string) => void;
}

const kindBadgeLabel = (kind: PrKind): string => {
  if (kind === 'weight') return t('records.kindWeight');
  if (kind === 'e1rm') return t('records.kindE1rm');
  if (kind === 'time') return t('records.kindTime');
  return t('records.kindReps');
};

/**
 * Cronología reciente de PRs conseguidos, filtrable por rango temporal y grupo muscular.
 */
export function PrTimelineList({ items, onOpenHistory }: PrTimelineListProps) {
  if (!items.length) {
    return <p class="py-6 text-center text-sm text-gray-400">{t('records.emptyTimeline')}</p>;
  }

  return (
    <ul class="divide-y divide-white/10 border-y border-white/10">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            class="flex w-full min-h-[56px] items-center justify-between gap-3 py-3 px-1.5 -mx-1.5 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => onOpenHistory(item.name)}
          >
            <span class="min-w-0 flex-1 space-y-0.5">
              <span class="flex flex-wrap items-center gap-1.5">
                <span class="truncate text-sm font-bold text-white">{item.name}</span>
                <span class="rounded border border-emeraldGreen/40 bg-emeraldGreen/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  {kindBadgeLabel(item.kind)}
                </span>
              </span>
              <span class="block text-xs text-gray-400 tabular-nums">
                {fmtDate(item.date)}
                {item.primaryMuscle ? ` · ${tMuscle(item.primaryMuscle)}` : ''}
              </span>
            </span>
            <span class="shrink-0 text-right tabular-nums">
              <span class="block text-sm font-extrabold text-emeraldGreen">{item.valueLabel}</span>
              {item.detailLabel && <span class="block text-[11px] text-gray-400">{item.detailLabel}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
