import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import type { ExerciseTrait, LoadType } from '../../types';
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
  /** Indica si el ejercicio se mide por tiempo (segundos). */
  isTimed?: boolean;
  /** Indica si el ejercicio es unilateral (`c/lado`). */
  isUnilateral?: boolean;
  /** Pareja de superserie si el ejercicio actual ya está enlazado. */
  supersetPartner?: { idx: number; name: string };
  /** Otros ejercicios de la sesión disponibles para enlazar en superserie. */
  supersetCandidates?: ReadonlyArray<{ idx: number; name: string; supersetId?: string }>;
  /** Abre el drawer/sheet de historial rápido. */
  onOpenHistory?: () => void;
  /** Inicia manualmente el temporizador de descanso. */
  onStartRest?: () => void;
  /** Inserta series automáticas de calentamiento al principio del ejercicio. */
  onAddWarmup?: () => void;
  /** Abre el selector para cambiar, añadir o añadir en superserie. */
  onOpenPicker?: (mode: 'swap' | 'add' | 'superset') => void;
  /** Atajo opcional para añadir un nuevo ejercicio directamente en superserie. */
  onAddSupersetExercise?: () => void;
  /** Enlaza el ejercicio actual en superserie con otro de la sesión. */
  onLinkSuperset?: (partnerIdx: number) => void;
  /** Desvincula la superserie del ejercicio actual. */
  onUnlinkSuperset?: () => void;
  /** Abre el modal de nota permanente. */
  onOpenFixedNote: () => void;
  /** Cambia el tipo de carga (`external`, `weighted`, `assisted`). */
  onSetLoadType: (loadType: LoadType) => void;
  /** Actualiza los rasgos `tracking` (`reps`/`time`) o `unilateral` del ejercicio. */
  onSetTrait?: (patch: Partial<ExerciseTrait>) => void;
  /** Indica si se puede subir el ejercicio una posición. */
  canMoveUp?: boolean;
  /** Indica si se puede bajar el ejercicio una posición. */
  canMoveDown?: boolean;
  /** Sube el ejercicio una posición en la sesión. */
  onMoveUp?: () => void;
  /** Baja el ejercicio una posición en la sesión. */
  onMoveDown?: () => void;
  /** Quita el ejercicio de la sesión actual. */
  onRemoveExercise?: () => void;
}

const MENU_ITEM =
  'min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-2 rounded-md px-2.5 text-left text-xs font-semibold text-gray-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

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
  isTimed = false,
  isUnilateral = false,
  supersetPartner,
  supersetCandidates = [],
  onOpenHistory,
  onStartRest,
  onAddWarmup,
  onOpenPicker,
  onAddSupersetExercise,
  onLinkSuperset,
  onUnlinkSuperset,
  onOpenFixedNote,
  onSetLoadType,
  onSetTrait,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  onRemoveExercise,
}: ExerciseCardMenuProps) {
  const [ssOpen, setSsOpen] = useState(false);
  const openSupersetPicker = onAddSupersetExercise ?? (onOpenPicker ? () => onOpenPicker('superset') : undefined);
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
    const cur = document.activeElement as HTMLElement | null;
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && cur?.getAttribute('role') === 'menuitemradio') {
      const group = cur.closest('[role="group"]');
      const radios = [...(group?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
      if (radios.length > 1) {
        e.preventDefault();
        const rIdx = radios.indexOf(cur);
        const step = e.key === 'ArrowRight' ? 1 : -1;
        radios[(rIdx + step + radios.length) % radios.length]?.focus();
        return;
      }
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = [...(popoverRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? [])];
    if (!items.length) return;
    e.preventDefault();
    const idx = cur ? items.indexOf(cur) : -1;
    let next = 0;
    if (e.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length;
    else if (e.key === 'ArrowUp') next = idx <= 0 ? items.length - 1 : idx - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    items[next]?.focus();
  };

  const loadOpts: ReadonlyArray<{ id: LoadType; label: string }> = [
    { id: 'external', label: t('workout.loadExternal') },
    { id: 'weighted', label: t('workout.loadWeighted') },
    { id: 'assisted', label: t('workout.loadAssisted') },
  ];

  return (
    <div
      ref={popoverRef}
      popover="auto"
      role="menu"
      aria-label={t('workout.actionsAria', { name: exName })}
      style={popoverStyle}
      onKeyDown={onMenuKeyDown}
      class="popover-floating origin-top-right popover-in w-64 rounded-xl border border-white/15 bg-modalDark p-1.5 shadow-2xl space-y-0.5"
    >
      {onOpenHistory && (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onOpenHistory}>
          <Icon name="chart" className="h-3.5 w-3.5 text-emerald-300" /> {t('workout.historyCount', { n: historyCount })}
        </button>
      )}
      {onStartRest && (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onStartRest}>
          <Icon name="play" className="h-3.5 w-3.5 text-blue-300" /> {t('workout.startRest', { time: fmtMMSS(targetRestSec) })}
        </button>
      )}
      {onAddWarmup && (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onAddWarmup}>
          <Icon name="plus" className="h-3.5 w-3.5 text-amberGold" /> {t('workout.addWarmup')}
        </button>
      )}
      {supersetPartner ? (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={onUnlinkSuperset}>
          <Icon name="close" className="h-3.5 w-3.5 text-rose-300" /> {t('workout.unlinkSuperset')}
        </button>
      ) : supersetCandidates.length === 0 && openSupersetPicker ? (
        <button type="button" role="menuitem" class={MENU_ITEM} onClick={openSupersetPicker}>
          <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" /> {t('workout.linkSuperset')}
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
              <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" /> {t('workout.linkSuperset')}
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
              {openSupersetPicker && (
                <button
                  type="button"
                  role="menuitem"
                  class="min-h-[44px] sm:min-h-[36px] w-full flex items-center gap-1.5 rounded-md px-2 text-left text-xs font-semibold text-blue-300 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onClick={openSupersetPicker}
                >
                  <Icon name="plus" className="h-3.5 w-3.5 shrink-0" /> {t('workout.addNewSuperset')}
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
      {onOpenPicker && (
        <>
          <button type="button" role="menuitem" class={MENU_ITEM} onClick={() => onOpenPicker('swap')}>
            <Icon name="refresh" className="h-3.5 w-3.5 text-blue-300" /> {t('workout.swapEx')}
          </button>
          <button type="button" role="menuitem" class={MENU_ITEM} onClick={() => onOpenPicker('add')}>
            <Icon name="plus" className="h-3.5 w-3.5 text-blue-300" /> {t('workout.addEx')}
          </button>
        </>
      )}
      <button type="button" role="menuitem" class={MENU_ITEM} onClick={onOpenFixedNote}>
        <Icon name="note" className="h-3.5 w-3.5 text-gray-400" /> {t('workout.myNotesAlways')}
      </button>
      <div class="border-t border-white/10 pt-1.5 mt-1 px-1.5 pb-1">
        <span class="block text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1">{t('workout.loadType')}</span>
        <div class="grid grid-cols-3 gap-1" role="group" aria-label={t('workout.loadTypeAria', { name: exName })}>
          {loadOpts.map((opt) => (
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
        {onSetTrait && (
          <div class="grid grid-cols-2 gap-1 mt-1.5" role="group" aria-label={t('workout.traitsAria', { name: exName })}>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={isTimed ? 'true' : 'false'}
              class={`min-h-[44px] rounded-lg border px-1.5 text-[11px] font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${isTimed ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 text-gray-400 hover:text-white'}`}
              onClick={() => onSetTrait({ tracking: isTimed ? 'reps' : 'time' })}
            >
              {t('workout.traitTimed')}
            </button>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={isUnilateral ? 'true' : 'false'}
              class={`min-h-[44px] rounded-lg border px-1.5 text-[11px] font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${isUnilateral ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 text-gray-400 hover:text-white'}`}
              onClick={() => onSetTrait({ unilateral: !isUnilateral })}
            >
              {t('workout.traitUnilateral')}
            </button>
          </div>
        )}
      </div>
      {(onMoveUp || onMoveDown || onRemoveExercise) && (
        <div class="border-t border-white/10 pt-1 mt-1 space-y-0.5">
          {onMoveUp && (
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveUp}
              aria-label={t('workout.moveUpAria', { name: exName })}
              class={`${MENU_ITEM} disabled:opacity-35 disabled:pointer-events-none`}
              onClick={onMoveUp}
            >
              <Icon name="caretUp" className="h-3.5 w-3.5 text-gray-400" /> {t('workout.moveUp')}
            </button>
          )}
          {onMoveDown && (
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveDown}
              aria-label={t('workout.moveDownAria', { name: exName })}
              class={`${MENU_ITEM} disabled:opacity-35 disabled:pointer-events-none`}
              onClick={onMoveDown}
            >
              <Icon name="caretDown" className="h-3.5 w-3.5 text-gray-400" /> {t('workout.moveDown')}
            </button>
          )}
          {onRemoveExercise && (
            <button
              type="button"
              role="menuitem"
              aria-label={t('workout.removeAria', { name: exName })}
              class={`${MENU_ITEM} text-rose-300 hover:bg-coralRed/10`}
              onClick={onRemoveExercise}
            >
              <Icon name="trash" className="h-3.5 w-3.5 text-rose-300" /> {t('workout.removeFromSession')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
