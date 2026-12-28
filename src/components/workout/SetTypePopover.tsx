import type { RefObject } from 'preact';
import { t } from '../../i18n';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import type { SetKind } from '../../types';

interface SetTypePopoverProps {
  /** Indica si el popover está visible. */
  open?: boolean;
  /** Referencia al botón disparador para anclar el popover en la capa superior. */
  triggerRef: RefObject<HTMLElement | null>;
  /** Cierra el popover tras light-dismiss, `Escape` o selección. */
  onClose: () => void;
  /** Tipo actual de la serie (`'S'` si no está definido). */
  kind: SetKind;
  /** Número de la siguiente drop en caso de añadir una desde una fila `D`. */
  nextDropNum: number;
  /** Cambia el tipo de la serie actual (`S`, `W`, `F`). */
  onSelectKind: (kind: SetKind) => void;
  /** Añade una subfila drop (`↳ D`) inmediatamente debajo de esta serie. */
  onAddDrop: () => void;
  /** Elimina esta fila drop cuando ya no se necesita. */
  onRemoveDrop?: () => void;
}

const OPT_CLS =
  'min-h-[44px] sm:min-h-[38px] w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/** Popover contextual para elegir tipo de serie (`S`, `W`, `F`) o encadenar subseries `↳ D`. */
export function SetTypePopover({
  open = true,
  triggerRef,
  onClose,
  kind,
  nextDropNum,
  onSelectKind,
  onAddDrop,
  onRemoveDrop,
}: SetTypePopoverProps) {
  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose,
    align: 'start',
  });

  if (!open) return null;

  return (
    <div
      ref={popoverRef}
      popover="auto"
      role="menu"
      aria-label={t('workout.setTypeAria')}
      style={popoverStyle}
      class="popover-floating origin-top-left popover-in w-60 rounded-xl border border-line-strong bg-modalDark p-1.5 shadow-2xl space-y-0.5"
    >
      {kind === 'D' ? (
        <>
          <button type="button" role="menuitem" class={OPT_CLS} onClick={onAddDrop}>
            <span>
              <b class="block text-ink">{t('workout.addAnotherDrop', { n: nextDropNum })}</b>
              <span class="block text-[11px] text-gray-400">{t('workout.dropDesc')}</span>
            </span>
            <span class="font-extrabold text-accent-text">+D</span>
          </button>
          {onRemoveDrop && (
            <button type="button" role="menuitem" class={OPT_CLS} onClick={onRemoveDrop}>
              <span>
                <b class="block text-danger">{t('workout.removeDrop')}</b>
                <span class="block text-[11px] text-gray-400">{t('workout.removeDropDesc')}</span>
              </span>
              <span class="font-extrabold text-danger">×</span>
            </button>
          )}
        </>
      ) : (
        <>
          <button type="button" role="menuitem" class={OPT_CLS} onClick={() => onSelectKind('S')}>
            <span>
              <b class="block text-ink">{t('workout.setNormal')}</b>
              <span class="block text-[11px] text-gray-400">{t('workout.setNormalDesc')}</span>
            </span>
            <span class="font-extrabold text-gray-200">S</span>
          </button>
          <button type="button" role="menuitem" class={OPT_CLS} onClick={() => onSelectKind('W')}>
            <span>
              <b class="block text-warning">{t('workout.setWarmup')}</b>
              <span class="block text-[11px] text-gray-400">{t('workout.setWarmupDesc')}</span>
            </span>
            <span class="font-extrabold text-warning">W</span>
          </button>
          <button type="button" role="menuitem" class={OPT_CLS} onClick={() => onSelectKind('F')}>
            <span>
              <b class="block text-intensity-text">{t('workout.setFailure')}</b>
              <span class="block text-[11px] text-gray-400">{t('workout.setFailureDesc')}</span>
            </span>
            <span class="font-extrabold text-intensity-text">F</span>
          </button>
          <button type="button" role="menuitem" class={OPT_CLS} onClick={onAddDrop}>
            <span>
              <b class="block text-accent-text">{t('workout.addDropSet')}</b>
              <span class="block text-[11px] text-gray-400">{t('workout.dropDesc')}</span>
            </span>
            <span class="font-extrabold text-accent-text">+D</span>
          </button>
          {onRemoveDrop && (
            <div class="border-t border-line pt-0.5">
              <button type="button" role="menuitem" class={OPT_CLS} onClick={onRemoveDrop}>
                <span>
                  <b class="block text-danger">{t('workout.removeSet')}</b>
                  <span class="block text-[11px] text-gray-400">{t('workout.removeSetDesc')}</span>
                </span>
                <span class="font-extrabold text-danger">×</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
