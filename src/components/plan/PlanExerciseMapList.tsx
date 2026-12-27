import { useEffect, useState } from 'preact/hooks';
import { t, tMuscle } from '../../i18n';
import type { ExerciseMapItem } from '../../store/planSelectors';
import type { ExerciseTrait } from '../../types';
import { paginateItems, Pagination } from '../common/Pagination';
import { PlanExerciseMapEditor } from './PlanExerciseMapEditor';
import { PlanExerciseMapRow } from './PlanExerciseMapRow';

const PAGE_SIZE = 12;

interface PlanExerciseMapListProps {
  /** Ejercicios visibles en el editor de mapa muscular. */
  items: ExerciseMapItem[];
  /** Clave derivada de filtros/búsqueda/alcance para volver a la página 1 al cambiar. */
  resetKey?: string;
  /** Muestra insignia discreta `En uso` cuando se explora todo el catálogo. */
  showInUseBadge?: boolean;
  /** Indica si hay filtros o búsqueda activos (para ofrecer limpiar en estado vacío). */
  hasActiveFilters?: boolean;
  /** Limpia búsqueda y filtros activos desde el estado vacío. */
  onClearFilters?: () => void;
  /** Renombra un ejercicio en catálogo, rutinas e historial. */
  onRename?: (oldName: string, newName: string) => Promise<string | undefined>;
  /** Elimina por completo un ejercicio tras confirmación. */
  onDelete?: (exName: string) => Promise<boolean> | undefined;
  /** Cambia el músculo principal de un ejercicio. */
  onChangePrimary?: (exName: string, primary: string) => void;
  /** Alterna un músculo secundario de un ejercicio en un toque. */
  onToggleSecondary?: (exName: string, muscle: string) => void;
  /** Actualiza los rasgos `tracking`/`unilateral` del ejercicio. */
  onSetTrait?: (exName: string, patch: Partial<ExerciseTrait>) => void;
}

/**
 * Catálogo paginado de ejercicios: acordeón en móvil y maestro-detalle con editor fijo en escritorio.
 */
export function PlanExerciseMapList({
  items,
  resetKey,
  showInUseBadge = false,
  hasActiveFilters = false,
  onClearFilters,
  onRename,
  onDelete,
  onChangePrimary,
  onToggleSecondary,
  onSetTrait,
}: PlanExerciseMapListProps) {
  const [page, setPage] = useState(1);
  const [expandedEx, setExpandedEx] = useState<string | null>(null);
  const [selectedEx, setSelectedEx] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const paged = paginateItems(items, page, PAGE_SIZE);

  useEffect(() => {
    if (paged.page !== page) setPage(paged.page);
  }, [paged.page, page]);

  if (!items.length) {
    return (
      <div class="py-8 text-center space-y-3 border-y border-line">
        <p class="text-xs text-ink-muted">{t('plan.noMapMatches')}</p>
        {hasActiveFilters && onClearFilters && (
          <button type="button" class="btn-sm" onClick={onClearFilters}>
            {t('plan.clearFilters')}
          </button>
        )}
      </div>
    );
  }

  const activeItem = paged.slice.find((i) => i.name === selectedEx) ?? paged.slice[0];

  const handleRenamed = (newName: string) => {
    setExpandedEx(newName);
    setSelectedEx(newName);
  };

  const onOptionKeyDown = (e: KeyboardEvent, idx: number, name: string) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      setSelectedEx(name);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || !paged.slice.length) return;
    e.preventDefault();
    e.stopPropagation();
    const nextIdx = e.key === 'ArrowDown'
      ? (idx + 1) % paged.slice.length
      : e.key === 'ArrowUp'
        ? (idx - 1 + paged.slice.length) % paged.slice.length
        : e.key === 'Home' ? 0 : paged.slice.length - 1;
    const next = paged.slice[nextIdx];
    if (!next) return;
    setSelectedEx(next.name);
    const el = document.getElementById(`ex-catalog-opt-${nextIdx}`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div class="space-y-3">
      <div class="lg:hidden space-y-3">
        <div class="border-y border-line">
          {paged.slice.map((item, idx) => (
            <PlanExerciseMapRow
              key={item.name}
              item={item}
              idx={idx}
              open={expandedEx === item.name}
              onToggle={() => setExpandedEx((cur) => (cur === item.name ? null : item.name))}
              onRenamed={handleRenamed}
              onRename={onRename}
              onDelete={onDelete}
              onChangePrimary={onChangePrimary}
              onToggleSecondary={onToggleSecondary}
              onSetTrait={onSetTrait}
            />
          ))}
        </div>
        <Pagination page={paged.page} totalItems={items.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </div>

      <div class="hidden lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <div class="lg:col-span-5 space-y-3">
          <div
            class="rounded-2xl border border-line bg-cardDark divide-y divide-line overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            role="listbox"
            aria-orientation="vertical"
            aria-label={t('plan.catalogListAria')}
          >
            {paged.slice.map((item, idx) => {
              const selected = activeItem?.name === item.name;
              return (
                <button
                  key={item.name}
                  id={`ex-catalog-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={selected ? 'true' : 'false'}
                  tabIndex={selected ? 0 : -1}
                  class={`flex min-h-[56px] w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-electricBlue ${selected ? 'border-l-2 border-l-electricBlue bg-electricBlue/10' : 'border-l-2 border-l-transparent hover:bg-subtle'}`}
                  onClick={() => setSelectedEx(item.name)}
                  onKeyDown={(e) => onOptionKeyDown(e, idx, item.name)}
                >
                  <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ink leading-snug">
                      <span class="truncate">{item.name}</span>
                      {showInUseBadge && item.inUse && (
                        <span class="shrink-0 rounded bg-emeraldGreen/15 px-1.5 py-0.5 text-[10px] font-bold text-positive">
                          {t('plan.inUseBadge')}
                        </span>
                      )}
                      {item.isTimed && (
                        <span class="shrink-0 rounded border border-line-strong px-1.5 py-0.5 text-[10px] font-semibold text-gray-300">{t('workout.secLabel')}</span>
                      )}
                      {item.isUnilateral && (
                        <span class="shrink-0 rounded border border-line-strong px-1.5 py-0.5 text-[10px] font-semibold text-gray-300">{t('workout.unilateralShort')}</span>
                      )}
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {item.primary ? (
                        <span class="rounded-md border border-electricBlue/35 bg-electricBlue/15 px-2 py-0.5 font-bold text-accent-text">{tMuscle(item.primary)}</span>
                      ) : (
                        <span class="rounded-md border border-amberGold/40 bg-amberGold/10 px-2 py-0.5 font-semibold text-warning">{t('plan.noPrimaryMuscle')}</span>
                      )}
                      {item.secondary.map((sec) => (
                        <span key={sec} class="rounded-md bg-subtle-hover px-2 py-0.5 text-gray-300">{tMuscle(sec)}</span>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <Pagination page={paged.page} totalItems={items.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
        </div>

        {activeItem && (
          <div class="lg:col-span-7 lg:sticky lg:top-6 rounded-2xl border border-line bg-cardDark p-4 space-y-4">
            <div class="space-y-1.5 border-b border-line pb-3">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-bold text-ink">{activeItem.name}</h3>
                {showInUseBadge && activeItem.inUse && (
                  <span class="rounded bg-emeraldGreen/15 px-2 py-0.5 text-[11px] font-bold text-positive">
                    {t('plan.inUseBadge')}
                  </span>
                )}
                {activeItem.isTimed && (
                  <span class="rounded border border-line-strong px-1.5 py-0.5 text-[10px] font-semibold text-gray-300">{t('workout.secLabel')}</span>
                )}
                {activeItem.isUnilateral && (
                  <span class="rounded border border-line-strong px-1.5 py-0.5 text-[10px] font-semibold text-gray-300">{t('workout.unilateralShort')}</span>
                )}
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                {activeItem.primary ? (
                  <span class="rounded-md border border-electricBlue/35 bg-electricBlue/15 px-2 py-0.5 font-bold text-accent-text">{tMuscle(activeItem.primary)}</span>
                ) : (
                  <span class="rounded-md border border-amberGold/40 bg-amberGold/10 px-2 py-0.5 font-semibold text-warning">{t('plan.noPrimaryMuscle')}</span>
                )}
                {activeItem.secondary.map((sec) => (
                  <span key={sec} class="rounded-md bg-subtle-hover px-2 py-0.5 text-gray-300">{tMuscle(sec)}</span>
                ))}
              </div>
            </div>

            <PlanExerciseMapEditor
              embedded
              item={activeItem}
              idx={1000}
              open
              onRenamed={handleRenamed}
              onRename={onRename}
              onDelete={onDelete}
              onChangePrimary={onChangePrimary}
              onToggleSecondary={onToggleSecondary}
              onSetTrait={onSetTrait}
            />
          </div>
        )}
      </div>
    </div>
  );
}
