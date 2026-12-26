import { useState } from 'preact/hooks';
import { useScrollFade } from '../../hooks/useScrollFade';
import { t, tMuscle, tPlural } from '../../i18n';
import { MUSCLES } from '../../lib/seed';
import { getPlanCatalogData } from '../../store/planSelectors';
import type { State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';
import { SearchInput } from '../common/SearchInput';
import { PlanCatalogList } from '../plan/PlanCatalogList';

interface AddRoutineExerciseModalProps {
  /** Estado global con catálogo, rutinas y mapa muscular. */
  state: State;
  /** Rutina o ámbito destino seleccionado. */
  routine: string;
  /** Título personalizado del modal. */
  title?: string;
  /** Subtítulo contador personalizado. */
  countLabel?: string;
  /** Subconjunto opcional de ejercicios filtrables. */
  candidates?: string[];
  /** Nombres ya seleccionados si difieren de `settings.routines`. */
  existingNames?: string[];
  /** Etiqueta positiva (`+ Añadir` / `Elegir`). */
  addLabel?: string;
  /** Etiqueta de estado presente (`Añadido` / `Actual`). */
  addedLabel?: string;
  onAdd: (routine: string, name: string) => void | Promise<void>;
  onRemove?: (routine: string, name: string) => void | Promise<void>;
  onCreateExercise?: (routine: string, initialName?: string) => void;
  onClose: () => void;
}

/** Modal buscador multi-músculo para añadir o elegir ejercicios del catálogo. */
export function AddRoutineExerciseModal({
  state, routine, title, countLabel, candidates, existingNames, addLabel, addedLabel, onAdd, onRemove, onCreateExercise, onClose,
}: AddRoutineExerciseModalProps) {
  const [query, setQuery] = useState('');
  const [selectedMuscles, setSelectedMuscles] = useState<string[]>([]);
  const [extraLimit, setExtraLimit] = useState(0);
  const musclesRef = useScrollFade();

  const toggleMuscle = (m: string) => {
    setExtraLimit(0);
    setSelectedMuscles((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const sourceNames = existingNames ?? (state.settings.routines[routine] ?? []).map((r) => r.name);
  const existingCounts = new Map<string, number>();
  for (const name of sourceNames) {
    if (name) existingCounts.set(name, (existingCounts.get(name) ?? 0) + 1);
  }
  const hasFilters = Boolean(query.trim() || selectedMuscles.length);
  const visibleLimit = (hasFilters ? 40 : 15) + extraLimit;
  const catalog = getPlanCatalogData(state, { query, muscles: selectedMuscles, routine, candidates, limit: visibleLimit });
  const remainingCount = Math.max(0, catalog.totalMatches - catalog.items.length);

  return (
    <ModalShell
      id="add-routine-ex-modal"
      labelledBy="addRoutineExTitle"
      scrollInside={false}
      avoidInputAutoFocusOnTouch
      wrapperClass="pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-3 sm:p-4"
      panelClass="max-w-xl border-white/10 max-h-[72dvh] sm:max-h-[80dvh]"
      onClose={onClose}
    >
      <div class="shrink-0 flex items-start justify-between gap-2 border-b border-white/10 px-4 pt-3.5 pb-2.5 sm:px-5">
        <div class="min-w-0">
          <h2 id="addRoutineExTitle" class="text-base font-extrabold text-white truncate">{title ?? t('modal.addExTitle', { routine })}</h2>
          <p class="text-xs text-gray-400">
            <span class="tabular-nums">{countLabel ?? tPlural('modal.addExCount', sourceNames.length)}</span>
            {' · '}
            <span id="planCatalogCount" aria-live="polite" class="tabular-nums">{catalog.countText}</span>
          </p>
        </div>
        <button type="button" aria-label={t('modal.closeAria')} class="icon-btn" onClick={onClose}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div class="flex flex-1 min-h-0 flex-col-reverse sm:flex-col">
        <div class="shrink-0 flex flex-col-reverse sm:flex-col gap-2 border-t sm:border-t-0 sm:border-b border-white/10 bg-modalDark px-4 py-2.5 sm:px-5">
          <SearchInput
            id="planExSearch"
            value={query}
            placeholder={t('modal.addExSearchPh')}
            ariaLabel={t('modal.addExSearchAria')}
            clearBtnClass="icon-btn absolute right-1 top-1/2 -translate-y-1/2 sm:h-9 sm:w-9"
            clearIconClass="h-3.5 w-3.5"
            onInput={(v) => { setExtraLimit(0); setQuery(v); }}
            onClear={() => { setExtraLimit(0); setQuery(''); }}
          />

          <div ref={musclesRef} role="group" aria-label={t('modal.addExFilterAria')} class="flex gap-1.5 overflow-x-auto no-scrollbar scroll-fade-auto sm:flex-wrap">
            <button
              type="button"
              aria-pressed={selectedMuscles.length === 0}
              class={`min-h-[44px] sm:min-h-[32px] shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${selectedMuscles.length === 0 ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 bg-gray-900/70 text-gray-400 hover:text-white'}`}
              onClick={() => { setExtraLimit(0); setSelectedMuscles([]); }}
            >
              {t('modal.addExAll')}
            </button>
            {MUSCLES.map((m) => {
              const active = selectedMuscles.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  class={`min-h-[44px] sm:min-h-[32px] shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 bg-gray-900/70 text-gray-300 hover:border-white/25'}`}
                  onClick={() => toggleMuscle(m)}
                >
                  {tMuscle(m)}
                </button>
              );
            })}
          </div>
        </div>

        <div id="planCatalogList" class="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 divide-y divide-white/[0.06]">
          <PlanCatalogList
            items={catalog.items}
            targetRoutine={routine}
            searchQuery={query}
            existingCounts={existingCounts}
            hasActiveFilters={hasFilters}
            onClearFilters={() => { setExtraLimit(0); setQuery(''); setSelectedMuscles([]); }}
            onCreateExercise={onCreateExercise ? () => onCreateExercise(routine, query.trim() || undefined) : undefined}
            addLabel={addLabel}
            addedLabel={addedLabel}
            remainingCount={remainingCount}
            onShowMore={() => setExtraLimit((n) => n + 25)}
            onQuickAdd={(r, name) => void onAdd(r, name)}
            onQuickRemove={onRemove ? (r, name) => void onRemove(r, name) : undefined}
          />
        </div>
      </div>

      <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-modalDark px-4 py-3 sm:px-5">
        {onCreateExercise && (
          <div class="flex flex-wrap items-center gap-2">
            <span class="hidden sm:inline text-xs text-gray-400">{t('modal.addExNotFound')}</span>
            <button type="button" class="btn-sm btn-accent" onClick={() => onCreateExercise(routine, query.trim() || undefined)}>{t('modal.addExCreate')}</button>
          </div>
        )}
        <button type="button" class="btn-sm ml-auto shrink-0" onClick={onClose}>{t('modal.addExDone')}</button>
      </div>
    </ModalShell>
  );
}
