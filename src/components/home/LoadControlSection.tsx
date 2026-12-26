import { useState } from 'preact/hooks';
import { t, tDayName } from '../../i18n';
import { formatWorkSetsText, type ExStats } from '../../lib/analysis';
import type { DayName } from '../../types';
import { short } from '../../ui/shared';
import { getStatusLegend } from '../../ui/statusLegend';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { SegmentedControl } from '../common/SegmentedControl';
import { StatusInline } from '../common/StatusBadge';

/** Fila preparada del bloque de control de cargas. */
export interface LoadControlRow {
  d: DayName;
  c: string;
  e: ExStats;
  aiStatus?: string;
}

type LoadFilter = 'today' | 'action' | 'all';

const isActionRow = (r: LoadControlRow): boolean =>
  r.e.statusColor === 'coralRed' ||
  r.e.statusCode === 'raise_load' ||
  r.e.statusCode === 'add_load_or_reps' ||
  r.e.statusCode === 'load_change' ||
  r.e.status === 'Subir carga' ||
  r.e.status === 'Añadir lastre o reps' ||
  r.e.status === 'Cambio de carga';

interface LoadControlSectionProps {
  /** Filas de ejercicios analizados agrupados por día de rutina. */
  rows: LoadControlRow[];
  /** Rutina sugerida para hoy, usada para enfocar la tabla por defecto. */
  suggestedDay?: string;
  /** Abre la vista de detalle de una rutina en un ejercicio concreto. */
  onOpenDetail: (day: DayName, exName: string) => void;
  /** Abre la vista `Registrar hecho`. */
  onGoLog: () => void;
}

/**
 * Sección inferior de `Resumen` con tabla de escritorio y listado móvil de progresión.
 */
export function LoadControlSection({ rows, suggestedDay, onOpenDetail, onGoLog }: LoadControlSectionProps) {
  const todayRows = suggestedDay ? rows.filter((r) => r.d === suggestedDay) : [];
  const hasToday = todayRows.length > 0 && todayRows.length < rows.length;
  const [legendOpen, setLegendOpen] = useState(false);
  const [filter, setFilter] = useState<LoadFilter>(hasToday ? 'today' : 'all');
  const statusLegend = getStatusLegend();

  const actionCount = rows.filter(isActionRow).length;
  const hasAction = actionCount > 0 && actionCount < rows.length;
  const filterOpts: ReadonlyArray<{ id: LoadFilter; label: string }> = [
    ...(hasToday ? [{ id: 'today' as const, label: t('home.filterToday', { day: tDayName(suggestedDay!), n: todayRows.length }) }] : []),
    ...(hasAction ? [{ id: 'action' as const, label: t('home.filterAction', { n: actionCount }) }] : []),
    { id: 'all', label: t('home.filterAll', { n: rows.length }) },
  ];
  const showFilter = rows.length > 0 && filterOpts.length > 1;
  const activeFilter: LoadFilter =
    filter === 'today' && hasToday
      ? 'today'
      : filter === 'action' && hasAction
        ? 'action'
        : 'all';
  const visibleRows =
    activeFilter === 'today'
      ? todayRows
      : activeFilter === 'action'
        ? rows.filter(isActionRow)
        : rows;

  return (
    <section class="space-y-3 cv-below-fold">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <h2 class="text-base font-bold text-white">{t('home.progressTitle')}</h2>
          <button
            type="button"
            aria-expanded={legendOpen ? 'true' : 'false'}
            aria-controls="load-status-legend"
            aria-label={t('home.legendAria')}
            title={t('home.legendAria')}
            class={`inline-flex h-11 w-11 sm:h-7 sm:w-7 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${legendOpen ? 'bg-white/10 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
            onClick={() => setLegendOpen((v) => !v)}
          >
            <Icon name="info" className="h-4 w-4" />
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          {showFilter && (
            <SegmentedControl
              options={filterOpts}
              value={activeFilter}
              ariaLabel={t('home.filterAria')}
              variant="subtle"
              className="inline-flex rounded-xl border border-white/10 bg-gray-950/60 p-1 text-xs"
              buttonClassName="min-h-[44px] sm:min-h-[32px] px-2.5 py-1 tabular-nums"
              onChange={setFilter}
            />
          )}
          {rows.length === 0 && (
            <button type="button" class="btn-sm btn-accent sm:text-sm" onClick={onGoLog}>{t('home.logWorkoutCta')}</button>
          )}
        </div>
      </div>

      <Collapsible open={legendOpen} keepMounted>
        <div id="load-status-legend" class="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs sm:grid-cols-2">
          {statusLegend.map((item) => (
            <div key={item.label} class="flex items-start gap-2">
              <span class={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.dot}`} aria-hidden="true" />
              <p class="text-gray-300 leading-relaxed">
                <strong class="text-white">{item.label}:</strong> {item.desc}
              </p>
            </div>
          ))}
        </div>
      </Collapsible>

      {rows.length === 0 ? (
        <div class="border-t border-white/10 py-6 text-center space-y-2">
          <p class="text-sm text-gray-400">{t('home.emptyProgress')}</p>
          <button type="button" class="btn-sm btn-accent" onClick={onGoLog}>{t('home.logFirstWorkoutCta')}</button>
        </div>
      ) : (
        <>
          <div class="md:hidden divide-y divide-white/10">
            {visibleRows.map(({ d, c, e, aiStatus }) => (
              <button
                key={`${d}|${e.name}`}
                type="button"
                class="w-full text-left py-3 space-y-1.5 px-1 -mx-1 hover:bg-white/[0.03] active:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onOpenDetail(d, e.name)}
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-2">
                    <span class="inline-flex min-w-[3rem] max-w-[6.5rem] shrink-0 items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-white">
                      <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c }} aria-hidden="true" />
                      <span class="truncate">{tDayName(d)}</span>
                    </span>
                    <span class="truncate text-[15px] font-semibold text-white" title={e.name}>{e.name}</span>
                  </div>
                  <span class="shrink-0 rounded-md bg-white/[0.06] px-2 py-0.5 tabular-nums text-[13px] font-semibold text-gray-200">
                    {e.target ? `${e.target.sets}×${e.target.reps}` : '—'}
                  </span>
                </div>
                <div class="pl-1 tabular-nums text-sm font-medium text-gray-200 truncate">
                  {e.last ? `${short(e.last.date)} · ${formatWorkSetsText(e.last.sets)}` : t('home.noRecords')}
                </div>
                <div class="pl-1 pt-0.5 truncate"><StatusInline stats={e} aiStatus={aiStatus} /></div>
              </button>
            ))}
          </div>

          <div class="hidden md:block overflow-x-auto">
            <table class="table-fixed w-full text-left text-sm">
              <caption class="sr-only">{t('home.tableCaption')}</caption>
              <thead class="text-xs uppercase text-gray-400 border-b border-white/15">
                <tr>
                  <th scope="col" class="w-[40%] py-2.5 pr-3">{t('home.colExercise')}</th>
                  <th scope="col" class="w-[34%] pr-3">{t('home.colLastSession')}</th>
                  <th scope="col" class="w-[26%]">{t('home.colStatus')}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-white/10">
                {visibleRows.map(({ d, c, e, aiStatus }) => {
                  const setsTxt = e.last ? formatWorkSetsText(e.last.sets) : '';
                  return (
                    <tr
                      key={`${d}|${e.name}`}
                      class="hover:bg-white/[0.03] transition-colors"
                    >
                      <td class="py-3 pr-3">
                        <button
                          type="button"
                          class="block w-full truncate text-left font-semibold text-white hover:text-blue-300 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                          title={e.name}
                          onClick={() => onOpenDetail(d, e.name)}
                        >
                          {e.name}
                        </button>
                        <div class="mt-0.5 flex items-center gap-1.5 truncate text-xs text-gray-400 tabular-nums">
                          <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c }} aria-hidden="true" />
                          <span class="font-bold text-white">{tDayName(d)}</span>
                          {e.target ? <span>· {t('home.objShort', { target: `${e.target.sets}×${e.target.reps}` })}</span> : null}
                        </div>
                      </td>
                      <td class="py-3 pr-3">
                        <div class="truncate tabular-nums text-sm font-medium text-gray-100" title={setsTxt}>
                          {setsTxt || t('home.noRecords')}
                        </div>
                        {e.last && (
                          <div class="mt-0.5 tabular-nums text-xs text-gray-400">{short(e.last.date)}</div>
                        )}
                      </td>
                      <td class="py-3 truncate" title={aiStatus ?? e.status}><StatusInline stats={e} aiStatus={aiStatus} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
