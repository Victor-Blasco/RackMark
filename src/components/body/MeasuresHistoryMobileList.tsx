import { useState } from 'preact/hooks';
import { t, tMeasureLabel } from '../../i18n';
import { getPerimGroups, PERIM_ALL_KEYS } from '../../store/bodyChartConfigs';
import { BASIC_MEASURE_KEYS, MEASURE_FIELDS, type Measure, type NumericMeasureKey } from '../../types';
import { fmtDate, r1 } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { SwipeRevealRow } from '../common/SwipeRevealRow';

interface MeasuresHistoryMobileListProps {
  /** Mediciones del rango ya ordenadas cronológicamente de más reciente a más antigua. */
  measuresDesc: Measure[];
  /** Fecha actualmente cargada en el formulario de edición para destacarla. */
  activeDate: string;
  /** Carga una medición en el formulario superior. */
  onEditMeasure: (date: string) => void;
  /** Elimina una medición previa confirmación. */
  onDeleteMeasure: (date: string) => void;
}

const FIELD_BY_KEY = new Map(MEASURE_FIELDS.map((f) => [f.key, f]));

function basicShortLabel(key: NumericMeasureKey): string {
  return key === 'muscle' ? t('body.shortMuscle') : tMeasureLabel(key);
}

/**
 * Lista móvil legible para el historial de mediciones con métricas básicas etiquetadas
 * y acordeón expandible por fecha para los perímetros detallados.
 */
export function MeasuresHistoryMobileList({
  measuresDesc,
  activeDate,
  onEditMeasure,
  onDeleteMeasure,
}: MeasuresHistoryMobileListProps) {
  const [openDates, setOpenDates] = useState<Record<string, boolean>>({});
  const perimGroups = getPerimGroups();

  const toggleDate = (date: string) =>
    setOpenDates((prev) => ({ ...prev, [date]: !prev[date] }));

  return (
    <div class="md:hidden divide-y divide-white/10">
      {measuresDesc.map((m) => {
        const basics = BASIC_MEASURE_KEYS.filter((k) => m[k] != null);
        const perimCount = PERIM_ALL_KEYS.filter((k) => m[k] != null).length;
        const isOpen = Boolean(openDates[m.date]);
        const isActive = m.date === activeDate;
        const panelId = `perim-row-${m.date}`;
        const dateLabel = fmtDate(m.date);

        return (
          <SwipeRevealRow
            key={m.date}
            enabled
            panelLabel={t('body.rowActionsAria', { date: dateLabel })}
            actions={[
              {
                id: 'edit',
                label: t('body.editShort'),
                ariaLabel: t('body.editAria', { date: dateLabel }),
                icon: 'edit',
                tone: 'accent',
                onAction: () => onEditMeasure(m.date),
              },
              {
                id: 'delete',
                label: t('body.deleteShort'),
                ariaLabel: t('body.deleteAria', { date: dateLabel }),
                icon: 'trash',
                tone: 'danger',
                onAction: () => onDeleteMeasure(m.date),
              },
            ]}
            contentClass={`py-3 space-y-2.5 ${isActive ? 'border-l-2 border-electricBlue pl-2.5' : ''}`}
          >
            {({ expanded, toggle }) => (
              <>
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <span class="font-semibold text-white tabular-nums">{dateLabel}</span>
                    {m.note && <p class="text-xs text-amberGold break-words">{m.note}</p>}
                  </div>
                  <button
                    type="button"
                    class="icon-btn shrink-0 text-gray-300 hover:bg-white/5"
                    aria-label={t('body.rowActionsAria', { date: dateLabel })}
                    aria-expanded={expanded ? 'true' : 'false'}
                    onClick={toggle}
                  >
                    <Icon name="dotsVertical" className="h-4 w-4" />
                  </button>
                </div>

            {basics.length > 0 && (
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2">
                {basics.map((k) => {
                  const f = FIELD_BY_KEY.get(k);
                  const val = m[k];
                  if (!f || typeof val !== 'number') return null;
                  return (
                    <div key={k}>
                      <span class="block text-[11px] uppercase text-gray-400">{basicShortLabel(k)}</span>
                      <span class="text-sm font-bold text-gray-100 tabular-nums">{r1(val)} {f.unit}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {perimCount > 0 && (
              <div>
                <button
                  type="button"
                  aria-expanded={isOpen ? 'true' : 'false'}
                  aria-controls={panelId}
                  class="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue rounded"
                  onClick={() => toggleDate(m.date)}
                >
                  <span>{isOpen ? t('body.hidePerimAccordion') : t('body.showPerimAccordion', { n: perimCount })}</span>
                  <Icon name="caretDown" className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                <Collapsible id={panelId} open={isOpen} keepMounted>
                  <div class="pt-1 pb-1.5 space-y-2.5 border-t border-white/[0.06]">
                    {perimGroups.map((g) => {
                      const items = g.keys.filter((k) => typeof m[k] === 'number');
                      if (!items.length) return null;
                      return (
                        <div key={g.title} class="space-y-1">
                          <p class="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{g.title}</p>
                          <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                            {items.map((k) => {
                              const f = FIELD_BY_KEY.get(k);
                              const val = m[k];
                              if (!f || typeof val !== 'number') return null;
                              return (
                                <div key={k} class="flex items-baseline justify-between gap-2 text-xs">
                                  <span class="text-gray-400">{tMeasureLabel(k)}</span>
                                  <span class="font-semibold text-gray-100 tabular-nums shrink-0">{r1(val)} {f.unit}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Collapsible>
              </div>
            )}
              </>
            )}
          </SwipeRevealRow>
        );
      })}
    </div>
  );
}
