import { useEffect, useRef, useState } from 'preact/hooks';
import { useScrollFade } from '../../hooks/useScrollFade';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import { getLocale, t, tMeasureLabel, type TranslationKey } from '../../i18n';
import type { Measure, MEASURE_FIELDS, NumericMeasureKey } from '../../types';
import { fmtDate } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { paginateItems, Pagination } from '../common/Pagination';
import { SegmentedControl } from '../common/SegmentedControl';
import { MeasuresHistoryMobileList } from './MeasuresHistoryMobileList';

const PAGE_SIZE = 10;

const MENU_ITEM =
  'min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-2 rounded-md px-2.5 text-left text-xs font-semibold text-gray-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

interface MeasureRowActionsProps {
  /** Fecha ISO de la medición asociada a la fila. */
  date: string;
  /** Abre la medición en el formulario de edición. */
  onEdit: () => void;
  /** Solicita borrar la medición. */
  onDelete: () => void;
}

function MeasureRowActions({ date, onEdit, onDelete }: MeasureRowActionsProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose: () => setOpen(false),
    align: 'end',
  });

  const act = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div class="inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        aria-label={t('body.rowOptionsAria', { date: fmtDate(date) })}
        class="icon-btn sm:h-8 sm:w-8"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="dotsVertical" className="h-4 w-4" />
      </button>
      {open && (
        <div
          ref={popoverRef}
          popover="auto"
          role="menu"
          aria-label={t('body.rowMenuAria', { date: fmtDate(date) })}
          style={popoverStyle}
          class="popover-floating origin-top-right popover-in w-40 rounded-xl border border-white/15 bg-modalDark p-1.5 shadow-2xl space-y-0.5"
        >
          <button type="button" role="menuitem" class={MENU_ITEM} onClick={() => act(onEdit)}>
            <Icon name="edit" className="h-3.5 w-3.5 text-blue-300" /> {t('body.editShort')}
          </button>
          <div class="my-1 border-t border-white/10" role="separator" />
          <button type="button" role="menuitem" class={`${MENU_ITEM} text-coralRed hover:bg-coralRed/10`} onClick={() => act(onDelete)}>
            <Icon name="trash" className="h-3.5 w-3.5" /> {t('common.delete')}
          </button>
        </div>
      )}
    </div>
  );
}

type MeasureFieldDef = (typeof MEASURE_FIELDS)[number];
type MeasureGroupId = 'basic' | 'upper' | 'lower' | 'all';

function desktopColLabel(key: NumericMeasureKey): string {
  if (key === 'weight') return t('body.colWeightKg');
  if (key === 'muscle') return t('body.colMuscleKg');
  if (key === 'kneeL') return t('body.colKneeL');
  if (key === 'kneeR') return t('body.colKneeR');
  return tMeasureLabel(key);
}

const GROUP_DEFS: { id: MeasureGroupId; labelKey: TranslationKey; keys: (keyof Measure)[] }[] = [
  { id: 'basic', labelKey: 'body.groupBasic', keys: ['weight', 'bf', 'muscle', 'waist'] },
  { id: 'upper', labelKey: 'body.groupUpper', keys: ['torso', 'shoulders', 'armL', 'armR'] },
  { id: 'lower', labelKey: 'body.groupLower', keys: ['glute', 'thighL', 'thighR', 'kneeL', 'kneeR', 'calfL', 'calfR'] },
];

interface MeasuresHistoryTableProps {
  /** Mediciones del rango ya ordenadas cronológicamente de más reciente a más antigua. */
  measuresDesc: Measure[];
  /** Total histórico de mediciones sin filtrar. */
  totalMeasures: number;
  /** Indica si existe un filtro temporal distinto de `Todo`. */
  hasFilter: boolean;
  /** Etiqueta del periodo seleccionado. */
  rangeLabel: string;
  /** Columnas visibles en la tabla según los campos presentes en el rango. */
  tableCols: MeasureFieldDef[];
  /** Fecha actualmente cargada en el formulario de edición para destacarla en la tabla. */
  activeDate: string;
  /** Carga una medición en el formulario superior. */
  onEditMeasure: (date: string) => void;
  /** Elimina una medición previa confirmación. */
  onDeleteMeasure: (date: string) => void;
}

/**
 * Historial cronológico inverso de mediciones corporales: lista desplegable en móvil
 * y tabla por grupos sin truncar con columna `Fecha` fija en escritorio.
 */
export function MeasuresHistoryTable({
  measuresDesc, totalMeasures, hasFilter, rangeLabel, tableCols, activeDate, onEditMeasure, onDeleteMeasure,
}: MeasuresHistoryTableProps) {
  const [group, setGroup] = useState<MeasureGroupId>('basic');
  const [page, setPage] = useState(1);
  const locale = getLocale();

  useEffect(() => {
    setPage(1);
  }, [rangeLabel, measuresDesc.length]);

  const { slice: pageItems, page: safePage } = paginateItems(measuresDesc, page, PAGE_SIZE);

  const groups = GROUP_DEFS.map((g) => ({ id: g.id, label: t(g.labelKey), keys: g.keys }));
  const availableGroups = groups.filter((g) => tableCols.some((c) => g.keys.includes(c.key)));
  const tabs: { id: MeasureGroupId; label: string }[] = availableGroups.length > 1
    ? [...availableGroups.map(({ id, label }) => ({ id, label })), { id: 'all', label: t('body.groupAll') }]
    : availableGroups.map(({ id, label }) => ({ id, label }));

  const activeTab = tabs.some((tTab) => tTab.id === group) ? group : (tabs[0]?.id ?? 'all');
  const activeGroupDef = groups.find((g) => g.id === activeTab);
  const desktopCols = activeTab === 'all' || !activeGroupDef
    ? tableCols
    : tableCols.filter((c) => activeGroupDef.keys.includes(c.key));
  const tableScrollRef = useScrollFade([desktopCols.length, pageItems.length]);

  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-bold text-white tabular-nums">
          {t('body.historyTitle', {
            count: measuresDesc.length,
            suffix: hasFilter ? t('body.historyOfTotal', { total: totalMeasures }) : '',
          })}
        </h2>
        {measuresDesc.length > 0 && tabs.length > 1 && (
          <SegmentedControl
            role="radiogroup"
            options={tabs}
            value={activeTab}
            ariaLabel={t('body.historyColsAria')}
            className="hidden md:inline-flex items-center gap-1 rounded-xl border border-white/10 bg-gray-900/70 p-1"
            buttonClassName="px-2.5 py-1 text-xs"
            onChange={setGroup}
          />
        )}
      </div>

      {measuresDesc.length > 0 ? (
        <>
          <MeasuresHistoryMobileList
            measuresDesc={pageItems}
            activeDate={activeDate}
            onEditMeasure={onEditMeasure}
            onDeleteMeasure={onDeleteMeasure}
          />
          <div
            ref={tableScrollRef}
            tabIndex={0}
            role="region"
            aria-label={t('body.historyRegionAria')}
            class="relative hidden md:block overflow-x-auto rounded-lg scroll-fade-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          >
            <table class="w-full text-right text-sm border-collapse">
              <caption class="sr-only">{t('body.historyRegionAria')}</caption>
              <thead class="text-xs uppercase text-gray-400">
                <tr>
                  <th scope="col" class="sticky left-0 z-10 bg-bgDark py-2 pr-3 text-left whitespace-nowrap border-r border-white/10 shadow-[8px_0_12px_-6px_rgb(var(--c-bg))]">{t('body.dateLabel')}</th>
                  {desktopCols.map((f) => (
                    <th key={f.key} scope="col" class="px-2.5 py-2 whitespace-nowrap font-semibold" title={`${tMeasureLabel(f.key)} (${f.unit})`}>
                      {desktopColLabel(f.key)}
                    </th>
                  ))}
                  <th scope="col" class="w-12 pl-2 whitespace-nowrap"><span class="sr-only">{t('body.actionsSr')}</span></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((m) => {
                  const isActive = m.date === activeDate;
                  const stickyCls = isActive ? 'bg-cardDark border-l-2 border-l-electricBlue pl-2' : 'bg-bgDark';
                  return (
                    <tr key={m.date} class={`border-t border-gray-800 tabular-nums ${isActive ? 'bg-cardDark' : 'hover:bg-white/[0.02]'}`}>
                      <td class={`sticky left-0 z-10 py-2 pr-3 text-left font-medium text-gray-200 whitespace-nowrap border-r border-white/10 shadow-[8px_0_12px_-6px_rgb(var(--c-bg))] ${stickyCls}`}>
                        <button
                          type="button"
                          class="text-left font-medium text-gray-200 hover:text-blue-300 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                          aria-label={t('body.editAria', { date: fmtDate(m.date) })}
                          onClick={() => onEditMeasure(m.date)}
                        >
                          {fmtDate(m.date)}
                        </button>
                        {m.note && <div class="max-w-[14rem] truncate text-xs font-normal text-amberGold" title={m.note}>{m.note}</div>}
                      </td>
                      {desktopCols.map((f) => (
                        <td key={f.key} class="px-2.5 py-2 whitespace-nowrap font-medium text-gray-100 tabular-nums">
                          {typeof m[f.key] === 'number'
                            ? (locale === 'en'
                              ? (m[f.key] as number).toFixed(1)
                              : (m[f.key] as number).toFixed(1).replace('.', ','))
                            : '—'}
                        </td>
                      ))}
                      <td class="pl-2 text-right whitespace-nowrap">
                        <MeasureRowActions
                          date={m.date}
                          onEdit={() => onEditMeasure(m.date)}
                          onDelete={() => onDeleteMeasure(m.date)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            totalItems={measuresDesc.length}
            pageSize={PAGE_SIZE}
            ariaLabel={t('body.historyRegionAria')}
            onPageChange={setPage}
          />
        </>
      ) : (
        <p class="py-6 text-center text-sm text-gray-400">
          {totalMeasures > 0 ? t('body.emptyHistoryRange', { range: rangeLabel }) : t('body.emptyHistory')}
        </p>
      )}
    </div>
  );
}
