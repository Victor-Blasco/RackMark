import { useEffect, useState } from 'preact/hooks';
import { useScrollFade } from '../../hooks/useScrollFade';
import { t } from '../../i18n';
import { isoWeekStart } from '../../lib/analysis';
import type { AdherenceSessionFilter, AdherenceSessionItem } from '../../store/adherenceSessions';
import type { DayName } from '../../types';
import { short } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { AdherenceSessionRow } from './AdherenceSessionRow';

interface AdherenceSessionsListProps {
  /** Sesiones combinadas de fuerza y cardio del periodo actual, ordenadas descendentemente. */
  sessions: AdherenceSessionItem[];
  /** Chips de filtro por rutina y cardio. */
  filters: AdherenceSessionFilter[];
  /** Etiqueta del rango temporal activo. */
  rangeLabel: string;
  /** Lunes ISO opcional (`YYYY-MM-DD`) cuando se salta desde una semana concreta de `Volumen`. */
  weekFilter?: string | null;
  /** Filtro de rutina inicial al saltar desde la vista `Rutina`. */
  initialFilter?: string | null;
  /** Marca de tiempo que indica un salto nuevo para reaplicar el filtro inicial. */
  filterTrigger?: number;
  /** Limpia el filtro de semana para volver a mostrar todo el rango. */
  onClearWeekFilter?: () => void;
  /** Abre el modal con desglose por grupo muscular de una sesión de fuerza. */
  onInspectSession: (sessionId: string) => void;
  /** Abre una sesión de fuerza en la vista `Registrar hecho` para revisarla o editarla. */
  onOpenStrengthSession: (sessionId: string, date: string, day: DayName | 'Libre') => void;
}

const PAGE_SIZE = 12;

/**
 * Lista filtrable y compacta de sesiones recientes (rutinas de fuerza y cardio) en `Adherencia`.
 */
export function AdherenceSessionsList({
  sessions,
  filters,
  rangeLabel,
  weekFilter,
  initialFilter,
  filterTrigger,
  onClearWeekFilter,
  onInspectSession,
  onOpenStrengthSession,
}: AdherenceSessionsListProps) {
  const filtersRef = useScrollFade([filters.length]);
  const [filterId, setFilterId] = useState(() =>
    initialFilter && filters.some((f) => f.id === initialFilter) ? initialFilter : 'all',
  );
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (weekFilter) {
      setFilterId('all');
    } else if (initialFilter && filters.some((f) => f.id === initialFilter)) {
      setFilterId(initialFilter);
    }
  }, [rangeLabel, weekFilter, initialFilter, filterTrigger]);

  if (!sessions.length) {
    return (
      <section id="adherence-sessions" class="space-y-3 scroll-mt-4 cv-below-fold">
        <h2 class="font-bold text-white tabular-nums">{t('adherence.recentEmptyTitle')}</h2>
        <p class="text-xs text-gray-400">{t('adherence.recentEmptySub', { range: rangeLabel })}</p>
      </section>
    );
  }

  const activeFilter = filters.some((f) => f.id === filterId) ? filterId : 'all';
  const activeFilterLabel = filters.find((f) => f.id === activeFilter)?.label ?? t('adherence.thisFilter');
  const filtered = sessions.filter((s) => {
    if (weekFilter && isoWeekStart(s.date) !== weekFilter) return false;
    if (activeFilter === 'all') return true;
    if (activeFilter === 'cardio') return s.kind === 'cardio';
    return s.kind === 'strength' && s.routineKey === activeFilter;
  });
  const shown = filtered.slice(0, visibleCount);
  const remaining = filtered.length - shown.length;

  return (
    <section id="adherence-sessions" class="space-y-3 scroll-mt-4 cv-below-fold">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-bold text-white tabular-nums">{t('adherence.recentTitle', { n: filtered.length })}</h2>
          {weekFilter && (
            <button
              type="button"
              class="min-h-[44px] sm:min-h-[30px] inline-flex items-center gap-1.5 rounded-full border border-electricBlue/50 bg-electricBlue/15 px-3 py-1 text-xs font-semibold text-blue-200 hover:bg-electricBlue/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={onClearWeekFilter}
            >
              <span>{t('adherence.weekFilterBadge', { date: short(weekFilter) })}</span>
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div ref={filtersRef} role="radiogroup" aria-label={t('adherence.filterSessionsAria')} class="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-fade-auto sm:flex-wrap pb-0.5">
          {filters.map((f) => {
            const checked = f.id === activeFilter;
            const cls = checked
              ? 'border-electricBlue bg-electricBlue/20 text-blue-200'
              : 'border-white/10 bg-gray-900/70 text-gray-300 hover:border-white/25 hover:text-white';
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={checked ? 'true' : 'false'}
                tabIndex={checked ? 0 : -1}
                class={`min-h-[44px] sm:min-h-[34px] shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${cls}`}
                onClick={() => {
                  setFilterId(f.id);
                  setVisibleCount(PAGE_SIZE);
                }}
              >
                {f.color && <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: f.color }} aria-hidden="true" />}
                <span>{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {shown.length > 0 ? (
        <>
          <div class="divide-y divide-white/10">
            {shown.map((item) => (
              <AdherenceSessionRow
                key={`${item.kind}-${item.id}`}
                item={item}
                onInspectSession={onInspectSession}
                onOpenStrengthSession={onOpenStrengthSession}
              />
            ))}
          </div>
          {remaining > 0 && (
            <div class="flex justify-center pt-1">
              <button type="button" class="btn min-h-[44px] w-full sm:w-auto text-xs tabular-nums" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
                {t('adherence.showMore', { n: remaining })}
              </button>
            </div>
          )}
        </>
      ) : (
        <p class="py-4 text-center text-xs text-gray-400">
          {t('adherence.noFilteredSessions', {
            filter: activeFilterLabel,
            period: weekFilter ? t('adherence.theWeekOf', { date: short(weekFilter) }) : rangeLabel,
          })}
        </p>
      )}
    </section>
  );
}
