import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { musclesOf } from '../../lib/analysis';
import { norm } from '../../lib/seed';
import type { Settings } from '../../types';
import { filterSelectionOptions } from '../../ui/selection';
import { Icon } from '../common/Icon';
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

/** Panel transitorio de 1 toque para buscar, crear o intercambiar ejercicio en `En vivo`. */
export function ExercisePickerSheet({
  mode, currentExName, available, quickSuggestions, settings, query, onQueryChange, onPick, onInspect, onClose,
}: ExercisePickerSheetProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  const hasCurrentRef = useRef(Boolean(currentExName));
  onCloseRef.current = onClose;
  hasCurrentRef.current = Boolean(currentExName);
  const [activeIdx, setActiveIdx] = useState(0);
  const [muscleFilter, setMuscleFilter] = useState('Todos');
  const trimmed = query.trim();

  const closeAndRestoreFocus = () => {
    const prev = prevFocusedRef.current;
    onCloseRef.current();
    if (prev?.isConnected && !prev.closest('[inert]')) {
      requestAnimationFrame(() => {
        if (prev.isConnected && !prev.closest('[inert]')) prev.focus({ preventScroll: true });
      });
    }
  };
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  const baseOptions = useMemo(
    () => available.map((name) => {
      const m = settings ? musclesOf(name, settings) : null;
      return { id: name, label: name, subtitle: m?.p, aliases: m ? [m.p, ...m.s] : undefined };
    }),
    [available, settings],
  );
  const muscleChips = useMemo(() => {
    const set = new Set<string>();
    for (const opt of baseOptions) if (opt.subtitle) set.add(opt.subtitle);
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [baseOptions]);
  const options = useMemo(() => {
    const searched = filterSelectionOptions(baseOptions, query);
    return muscleFilter === 'Todos' ? searched : searched.filter((opt) => opt.subtitle === muscleFilter);
  }, [baseOptions, query, muscleFilter]);
  const canCreate = useMemo(() => Boolean(trimmed) && !available.some((n) => norm(n) === norm(trimmed)), [available, trimmed]);
  const title = mode === 'swap' && currentExName
    ? `Cambiar "${currentExName}" por otro`
    : mode === 'superset' && currentExName
      ? `Añadir en superserie con "${currentExName}"`
      : mode === 'superset'
        ? 'Añadir ejercicio en superserie'
        : 'Añadir ejercicio a este entreno';
  const activeOptionId = options[activeIdx] ? `live-pick-opt-${activeIdx}` : undefined;

  useEffect(() => { setActiveIdx(0); }, [query, mode, muscleFilter]);
  useEffect(() => { setMuscleFilter('Todos'); }, [mode]);

  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      prevFocusedRef.current = active;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !hasCurrentRef.current || e.defaultPrevented) return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      closeAndRestoreFocus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOptionId]);

  useEffect(() => {
    const isTouch =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    if (!isTouch) searchRef.current?.focus({ preventScroll: true });
  }, [mode, currentExName]);

  const onSearchKeyDown = (e: KeyboardEvent) => {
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
    <section aria-label={title} class="rounded-2xl border border-electricBlue/40 bg-floatDark p-3.5 shadow-xl shadow-black/40 space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-extrabold text-white">{title}</h3>
          {mode === 'swap' && (
            <p class="text-[11px] text-gray-400 mt-0.5">Solo para hoy (no modifica tu rutina base).</p>
          )}
          {mode === 'superset' && (
            <p class="text-[11px] text-gray-400 mt-0.5">Se insertará a continuación y se enlazará con el ejercicio actual.</p>
          )}
        </div>
        {currentExName && (
          <button type="button" class="min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg px-2.5 text-xs font-semibold text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue" onClick={closeAndRestoreFocus}>Cancelar</button>
        )}
      </div>

      {!trimmed && quickSuggestions.length > 0 && (
        <div class="space-y-1.5">
          <p class="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Sugeridos</p>
          <div class="flex flex-wrap gap-1.5">
            {quickSuggestions.map((n) => <button key={n} type="button" class="btn-sm rounded-full font-medium text-gray-100" onClick={() => onPick(n)}>{n}</button>)}
          </div>
        </div>
      )}

      <div class="flex flex-col gap-2">
        <div class="order-2 sm:order-1 flex flex-col-reverse sm:flex-col gap-2 pt-2 sm:pt-0 border-t border-white/10 sm:border-t-0">
          <SearchInput
            id="livePickerSearch"
            inputRef={searchRef}
            value={query}
            placeholder="Buscar ejercicio o músculo…"
            ariaLabel="Buscar o crear ejercicio"
            inputClass="inp w-full min-h-[44px] pr-10"
            comboboxProps={{ role: 'combobox', ariaControls: 'livePickerList', ariaActiveDescendant: activeOptionId }}
            onInput={onQueryChange}
            onClear={() => onQueryChange('')}
            onKeyDown={onSearchKeyDown}
          />

          {muscleChips.length > 1 && (
            <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-fade-auto pb-0.5 whitespace-nowrap" role="group" aria-label="Filtrar por músculo">
              {['Todos', ...muscleChips].map((m) => {
                const active = muscleFilter === m;
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={active ? 'true' : 'false'}
                    class={`min-h-[44px] sm:min-h-[34px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15 text-blue-300' : 'border-white/10 text-gray-300 hover:text-white'}`}
                    onClick={() => setMuscleFilter(m)}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div class="order-1 sm:order-2 space-y-2">
          <div class="flex items-center justify-between gap-2 text-[11px] text-gray-400">
            <span aria-live="polite" class="tabular-nums">
              {trimmed || muscleFilter !== 'Todos' ? `Resultados (${options.length})` : `Todos los ejercicios (${available.length})`}
            </span>
            {options.length > 0 && <span class="hidden sm:inline">Toca un ejercicio para seleccionarlo</span>}
          </div>

          <div id="livePickerList" role="grid" data-manual-nav="true" aria-label="Ejercicios disponibles" class="max-h-56 overflow-y-auto divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-gray-900/70">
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
                    {opt.subtitle && <span class="ml-1.5 text-xs text-gray-400">· {opt.subtitle}</span>}
                  </span>
                  <Icon name="plus" className="h-4 w-4 shrink-0 text-blue-300" />
                </button>
                {onInspect && (
                  <button
                    type="button"
                    role="gridcell"
                    aria-label={`Ver ficha de ${opt.label}`}
                    class="flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] shrink-0 items-center justify-center border-l border-white/[0.06] text-gray-400 hover:text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                    onClick={() => onInspect(opt.id)}
                  >
                    <Icon name="info" className="h-4 w-4" />
                  </button>
                )}
              </div>
            )) : (
              <p class="px-3 py-3 text-xs text-gray-400">{trimmed ? `Sin ejercicios que coincidan con «${trimmed}».` : 'Sin ejercicios disponibles.'}</p>
            )}
          </div>

          {canCreate && (
            <button id="livePickerCreate" type="button" class="btn btn-accent min-h-[44px] w-full justify-start" onClick={() => onPick(trimmed)}>
              <Icon name="plus" className="h-4 w-4" /> Crear y usar «{trimmed}»
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
