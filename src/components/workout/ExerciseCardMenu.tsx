import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import type { LoadType } from '../../types';
import { fmtMMSS } from '../../ui/restAudio';
import { Icon } from '../common/Icon';

interface ExerciseCardMenuProps {
  /** Indica si el menú está abierto. */
  open?: boolean;
  /** Referencia al botón disparador para anclar el popover en capa superior. */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Cierra el menú contextual. */
  onClose?: () => void;
  /** Nombre del ejercicio actual. */
  exName: string;
  /** Número de sesiones previas registradas (`0` si no hay historial). */
  historyCount?: number;
  /** Descanso objetivo en segundos para el inicio manual. */
  targetRestSec?: number;
  /** Tipo de carga configurado actualmente para el ejercicio. */
  loadType: LoadType;
  /** Pareja de superserie si el ejercicio actual ya está enlazado. */
  supersetPartner?: { idx: number; name: string };
  /** Otros ejercicios de la sesión disponibles para enlazar en superserie. */
  supersetCandidates?: ReadonlyArray<{ idx: number; name: string; supersetId?: string }>;
  /** Abre el drawer/sheet de historial rápido. */
  onOpenHistory?: () => void;
  /** Inicia manualmente el temporizador de descanso. */
  onStartRest?: () => void;
  /** Abre el selector para cambiar, añadir o añadir en superserie. */
  onOpenPicker?: (mode: 'swap' | 'add' | 'superset') => void;
  /** Enlaza el ejercicio actual en superserie con otro de la sesión. */
  onLinkSuperset?: (partnerIdx: number) => void;
  /** Desvincula la superserie del ejercicio actual. */
  onUnlinkSuperset?: () => void;
  /** Abre el modal de nota permanente. */
  onOpenFixedNote: () => void;
  /** Cambia el tipo de carga (`external`, `weighted`, `assisted`). */
  onSetLoadType: (loadType: LoadType) => void;
}

const MENU_ITEM =
  'min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-2 rounded-md px-2.5 text-left text-xs font-semibold text-gray-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

const LOAD_OPTS: ReadonlyArray<{ id: LoadType; label: string }> = [
  { id: 'external', label: 'Peso externo' },
  { id: 'weighted', label: 'Tu peso + lastre' },
  { id: 'assisted', label: 'Con ayuda' },
];

const noop = () => {};

/** Menú contextual `⋯` en capa superior (`popover="auto"`) reutilizable para `En vivo` y `Registrar hecho`. */
export function ExerciseCardMenu({
  open = true,
  triggerRef,
  onClose,
  exName,
  historyCount = 0,
  targetRestSec = 90,
  loadType,
  supersetPartner,
  supersetCandidates = [],
  onOpenHistory,
  onStartRest,
  onOpenPicker,
  onLinkSuperset,
  onUnlinkSuperset,
  onOpenFixedNote,
  onSetLoadType,
}: ExerciseCardMenuProps) {
  const [ssOpen, setSsOpen] = useState(false);
  const fallbackTriggerRef = useRef<HTMLElement | null>(null);
  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef: triggerRef ?? fallbackTriggerRef,
    onClose: onClose ?? noop,
    align: 'end',
  });

  useEffect(() => {
    if (!open) {
      setSsOpen(false);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const first = popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"]');
      first?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, popoverRef]);

  if (!open) return null;

  const onMenuKeyDown = (e: KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [])];
    if (!items.length) return;
    e.preventDefault();
    const cur = document.activeElement as HTMLElement | null;
    const idx = cur ? items.indexOf(cur) : -1;
    let next = 0;
    if (e.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length;
    else if (e.key === 'ArrowUp') next = idx <= 0 ? items.length - 1 : idx - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    items[next]?.focus();
  };

  return (
    <div
      ref={popoverRef}
      popover="auto"
      role="menu"
      aria-label={`Acciones de ${exName}`}
      style={popoverStyle}
      onKeyDown={onMenuKeyDown}
      class="popover-floating origin-top-right popover-in w-64 rounded-xl border border-white/15 bg-modalDark p-1.5 shadow-2xl space-y-0.5"
    >
      {onOpenHistory && (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onOpenHistory}>
          <Icon name="chart" className="h-3.5 w-3.5 text-emerald-300" /> Historial ({historyCount})
        </button>
      )}
      {onStartRest && (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onStartRest}>
          <Icon name="play" className="h-3.5 w-3.5 text-blue-300" /> Iniciar descanso ({fmtMMSS(targetRestSec)})
        </button>
      )}
      {supersetPartner ? (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onUnlinkSuperset}>
          <Icon name="close" className="h-3.5 w-3.5 text-rose-300" /> Quitar superserie
        </button>
      ) : supersetCandidates.length === 0 && onOpenPicker ? (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={() => onOpenPicker('superset')}>
          <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" /> Enlazar en superserie
        </button>
      ) : supersetCandidates.length > 0 ? (
        <div>
          <button
            type="button"
            role="menuitem"
            aria-expanded={ssOpen ? 'true' : 'false'}
            class={`${MENU_ITEM} justify-between`}
            onClick={() => setSsOpen((o) => !o)}
          >
            <span class="flex items-center gap-2">
              <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" /> Enlazar en superserie
            </span>
            <Icon name={ssOpen ? 'caretUp' : 'caretDown'} className="h-3.5 w-3.5 text-gray-400" />
          </button>
          {ssOpen && (
            <div class="mt-0.5 ml-2 border-l border-white/10 pl-1.5 space-y-0.5 max-h-44 overflow-y-auto">
              {supersetCandidates.map((cand) => (
                <button
                  key={`${cand.idx}-${cand.name}`}
                  type="button"
                  role="menuitem"
                  class="min-h-[44px] sm:min-h-[36px] w-full flex items-center justify-between gap-2 rounded-md px-2 text-left text-xs font-medium text-gray-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onClick={() => onLinkSuperset?.(cand.idx)}
                >
                  <span class="truncate">{cand.name}</span>
                  {cand.supersetId && <span class="shrink-0 text-[10px] font-bold text-gray-400">SS</span>}
                </button>
              ))}
              {onOpenPicker && (
                <button
                  type="button"
                  role="menuitem"
                  class="min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-1.5 rounded-md px-2 text-left text-xs font-semibold text-blue-300 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onClick={() => onOpenPicker('superset')}
                >
                  <Icon name="plus" className="h-3.5 w-3.5 shrink-0" /> Añadir nuevo en superserie
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
      {onOpenPicker && (
        <>
          <button type="button" role="menuitem" class={MENU_ITEM} onClick={() => onOpenPicker('swap')}>
            <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" /> Cambiar ejercicio
          </button>
          <button type="button" role="menuitem" class={MENU_ITEM} onClick={() => onOpenPicker('add')}>
            <Icon name="plus" className="h-3.5 w-3.5 text-blue-300" /> Añadir ejercicio
          </button>
        </>
      )}
      <button type="button" role="menuitem" class={MENU_ITEM} onClick={onOpenFixedNote}>
        <Icon name="edit" className="h-3.5 w-3.5 text-gray-400" /> Nota fija (siempre)
      </button>
      <div class="border-t border-white/10 pt-1.5 mt-1 px-1.5 pb-1">
        <span class="block text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1">Tipo de carga</span>
        <div class="grid grid-cols-3 gap-1" role="group" aria-label={`Tipo de carga de ${exName}`}>
          {LOAD_OPTS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="menuitemradio"
              aria-checked={loadType === opt.id ? 'true' : 'false'}
              class={`min-h-[44px] rounded-lg border px-1 text-[11px] font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${loadType === opt.id ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 text-gray-400 hover:text-white'}`}
              onClick={() => onSetLoadType(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
