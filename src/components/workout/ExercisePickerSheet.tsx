import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getLocale, t, tMuscle } from '../../i18n';
import { musclesOf } from '../../lib/analysis';
import { norm } from '../../lib/seed';
import type { Settings } from '../../types';
import { filterSelectionOptions } from '../../ui/selection';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';
import { SearchInput } from '../common/SearchInput';

interface ExercisePickerSheetProps {
  /** Modo de apertura: añadir ejercicio adicional, sustituir el actual o añadir en superserie. */
  mode: 'add' | 'swap' | 'superset';
  /** Nombre del ejercicio actual (en modo `swap` o `superset`). */
  currentExName?: string;
  /** Ejercicios disponibles no presentes todavía en la sesión. */
  available: string[];
  /** Sugerencias afines al grupo muscular del día o del ejercicio sustituido. */
  quickSuggestions: string[];
  /** Ejercicios usados recientemente presentes en `available`. */
  recentExercises?: string[];
  /** Ajustes del usuario para enriquecer búsqueda y subtítulo muscular. */
  settings?: Settings;
  /** Término actual del campo de búsqueda. */
  query: string;
  onQueryChange: (q: string) => void;
  onPick: (name: string) => void;
  /** Abre la ficha rápida de historial/PRs del ejercicio antes de seleccionarlo. */
  onInspect?: (name: string) => void;
  onClose: () => void;
}

/** Modal centrado sobre `<dialog>` nativo para buscar, crear o intercambiar ejercicio en `En vivo`. */
export function ExercisePickerSheet({
  mode, currentExName, available, quickSuggestions, recentExercises = [], settings, query, onQueryChange, onPick, onInspect, onClose,
}: ExercisePickerSheetProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [muscleFilter, setMuscleFilter] = useState('Todos');
  const trimmed = query.trim();

  const locale = getLocale();
  const baseOptions = useMemo(
    () => available.map((name) => {
      const m = settings ? musclesOf(name, settings) : null;
      return {
        id: name,
        label: name,
        subtitle: m?.p,
        aliases: m ? [m.p, tMuscle(m.p), ...m.s, ...m.s.map(tMuscle)] : undefined,
      };
    }),
    [available, settings, locale],
  );
  const muscleChips = useMemo(() => {
    const set = new Set<string>();
    for (const opt of baseOptions) if (opt.subtitle) set.add(opt.subtitle);
    return [...set].sort((a, b) => tMuscle(a).localeCompare(tMuscle(b), locale));
  }, [baseOptions, locale]);
  const recentSet = useMemo(() => new Set(recentExercises), [recentExercises]);
  const filterChips = useMemo(
    () => ['Todos', ...(recentExercises.length > 0 ? ['__recent__'] : []), ...muscleChips],
    [recentExercises.length, muscleChips],
  );
  const options = useMemo(() => {
    const searched = filterSelectionOptions(baseOptions, query);
    if (muscleFilter === 'Todos') return searched;
    if (muscleFilter === '__recent__') return searched.filter((opt) => recentSet.has(opt.id));
    return searched.filter((opt) => opt.subtitle === muscleFilter);
  }, [baseOptions, query, muscleFilter, recentSet]);
  const canCreate = useMemo(() => Boolean(trimmed) && !available.some((n) => norm(n) === norm(trimmed)), [available, trimmed]);
  const title = mode === 'swap' && currentExName
    ? t('workout.pickSwapTitle', { name: currentExName })
    : mode === 'superset' && currentExName
      ? t('workout.pickSupersetWithTitle', { name: currentExName })
      : mode === 'superset'
        ? t('workout.pickSupersetTitle')
        : t('workout.pickAddTitle');
  const activeOptionId = options[activeIdx] ? `live-pick-opt-${activeIdx}` : undefined;

  useEffect(() => { setActiveIdx(0); }, [query, mode, muscleFilter]);
  useEffect(() => { setMuscleFilter('Todos'); }, [mode]);

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOptionId]);

  const onSearchKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setActiveIdx((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      const target = options[activeIdx]?.id ?? (canCreate ? trimmed : '');
      if (target) { e.preventDefault(); onPick(target); }
    }
  };

  return (
    <ModalShell
      id="live-ex-picker-modal"
      labelledBy="livePickerTitle"
      scrollInside={false}
      avoidInputAutoFocusOnTouch
      panelClass="max-w-xl border-white/10 max-h-[76dvh] sm:max-h-[82dvh]"
      onClose={onClose}
    >
      <div class="shrink-0 flex items-start justify-between gap-2 border-b border-white/10 px-4 pt-3.5 pb-2.5 sm:px-5">
        <div class="min-w-0">
          <h2 id="livePickerTitle" class="text-base font-extrabold text-white truncate">{title}</h2>
          {mode === 'swap' && (
            <p class="text-xs text-gray-400 mt-0.5">{t('workout.pickSwapSub')}</p>
          )}
          {mode === 'superset' && (
            <p class="text-xs text-gray-400 mt-0.5">{t('workout.pickSupersetSub')}</p>
          )}
          {mode === 'add' && (
            <p class="text-xs text-gray-400 mt-0.5 tabular-nums">
              {trimmed || muscleFilter !== 'Todos' ? t('workout.pickResultsCount', { n: options.length }) : t('workout.pickAllCount', { n: available.length })}
            </p>
          )}
        </div>
        <button type="button" aria-label={t('workout.closePickerAria')} class="icon-btn shrink-0" onClick={onClose}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div class="flex flex-1 min-h-0 min-w-0 flex-col-reverse sm:flex-col">
        <div class="shrink-0 min-w-0 flex flex-col-reverse sm:flex-col gap-2 border-t sm:border-t-0 sm:border-b border-white/10 bg-modalDark px-4 py-2.5 sm:px-5">
          <SearchInput
            id="livePickerSearch"
            inputRef={searchRef}
            value={query}
            placeholder={t('workout.searchPlaceholder')}
            ariaLabel={t('workout.searchAria')}
            inputClass="inp w-full min-h-[44px] pr-10"
            comboboxProps={{ role: 'combobox', ariaControls: 'livePickerList', ariaActiveDescendant: activeOptionId }}
            onInput={onQueryChange}
            onClear={() => onQueryChange('')}
            onKeyDown={onSearchKeyDown}
          />

          {filterChips.length > 1 && (
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-fade-auto pb-0.5 whitespace-nowrap" role="group" aria-label={t('workout.filterMuscleAria')}>
              {filterChips.map((m) => {
                const active = muscleFilter === m;
                const chipLabel = m === 'Todos' ? t('workout.filterAll') : m === '__recent__' ? t('workout.filterRecent') : tMuscle(m);
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={active ? 'true' : 'false'}
                    class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15 text-blue-300' : 'border-white/10 text-gray-300 hover:text-white'}`}
                    onClick={() => setMuscleFilter(m)}
                  >
                    {chipLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div class="flex-1 min-h-0 overflow-y-auto px-4 py-2.5 sm:px-5 space-y-3">
          {!trimmed && muscleFilter === 'Todos' && quickSuggestions.length > 0 && (
            <div class="space-y-1.5">
              <p class="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t('workout.suggested')}</p>
              <div class="flex flex-wrap gap-1.5">
                {quickSuggestions.map((n) => (
                  <button key={n} type="button" class="btn-sm rounded-full font-medium text-gray-100" onClick={() => onPick(n)}>{n}</button>
                ))}
              </div>
            </div>
          )}

          <div class="space-y-1.5">
            {mode !== 'add' && (
              <div class="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                <span aria-live="polite" class="tabular-nums">
                  {trimmed || muscleFilter !== 'Todos' ? t('workout.pickResultsCount', { n: options.length }) : t('workout.pickAllCount', { n: available.length })}
                </span>
                {options.length > 0 && <span class="hidden sm:inline">{t('workout.tapToSelect')}</span>}
              </div>
            )}

            <div id="livePickerList" role="grid" data-manual-nav="true" aria-label={t('workout.availableListAria')} class="divide-y divide-white/[0.06] border-y border-white/10">
              {options.length > 0 ? options.map((opt, idx) => (
                <div key={opt.id} role="row" tabIndex={-1} aria-selected={idx === activeIdx ? 'true' : 'false'} class={`flex items-center ${idx === activeIdx ? 'bg-electricBlue/15' : 'hover:bg-white/[0.06]'}`}>
                  <button
                    id={`live-pick-opt-${idx}`}
                    type="button"
                    role="gridcell"
                    class={`flex min-h-[44px] flex-1 min-w-0 items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${idx === activeIdx ? 'text-white' : 'text-gray-100'}`}
                    onClick={() => onPick(opt.id)}
                  >
                    <span class="min-w-0 truncate">
                      <span class="font-medium">{opt.label}</span>
                      {opt.subtitle && <span class="ml-1.5 text-xs text-gray-400">· {tMuscle(opt.subtitle)}</span>}
                    </span>
                    <Icon name="plus" className="h-4 w-4 shrink-0 text-blue-300" />
                  </button>
                  {onInspect && (
                    <button
                      type="button"
                      role="gridcell"
                      aria-label={t('workout.inspectAria', { name: opt.label })}
                      class="flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] shrink-0 items-center justify-center border-l border-white/[0.06] text-gray-400 hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                      onClick={() => onInspect(opt.id)}
                    >
                      <Icon name="info" className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )) : (
                <p class="px-3 py-3 text-xs text-gray-400">{trimmed ? t('workout.noMatches', { q: trimmed }) : t('workout.noAvailable')}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-modalDark px-4 py-3 sm:px-5">
        {canCreate && (
          <button id="livePickerCreate" type="button" class="btn-sm btn-accent min-h-[44px] sm:min-h-[34px]" onClick={() => onPick(trimmed)}>
            <Icon name="plus" className="h-4 w-4" /> {t('workout.createAndUse', { name: trimmed })}
          </button>
        )}
        <button type="button" class="btn-sm ml-auto shrink-0" onClick={onClose}>{t('common.cancel')}</button>
      </div>
    </ModalShell>
  );
}
