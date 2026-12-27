import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import { t } from '../../i18n';
import { Icon } from './Icon';

interface ToggletipProps {
  /** Etiqueta accesible del disparador y del panel de ayuda. */
  label: string;
  /** Texto visible opcional junto al icono `info`. */
  buttonText?: string;
  /** Encabezado opcional dentro del popover. */
  title?: string;
  /** Alineación horizontal preferida respecto al disparador. */
  align?: 'start' | 'end' | 'center';
  /** Clases de anchura del panel flotante. */
  panelClass?: string;
  /** Clases adicionales del botón disparador. */
  triggerClass?: string;
  /** Contenido explicativo del toggletip. */
  children: ComponentChildren;
}

const EXIT_MS = 110;

/**
 * Ayuda contextual flotante en *top-layer* (`popover="auto"` via `useViewportPopover`).
 * No desplaza el contenido (CLS = 0), funciona por toque y teclado, y se cierra con clic exterior o `Escape`.
 */
export function Toggletip({
  label,
  buttonText,
  title,
  align = 'start',
  panelClass = 'w-72 sm:w-80 max-w-[calc(100vw-24px)]',
  triggerClass = '',
  children,
}: ToggletipProps) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tipId = useId();

  const finishClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(false);
    setClosing(false);
  };

  const beginClose = () => {
    if (!open || closing) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      finishClose();
      return;
    }
    setClosing(true);
    closeTimerRef.current = setTimeout(finishClose, EXIT_MS);
  };

  useEffect(
    () => () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    },
    [],
  );

  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose: finishClose,
    align,
  });

  const toggle = () => {
    if (open && !closing) beginClose();
    else {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setClosing(false);
      setOpen(true);
    }
  };

  const handleCloseClick = () => {
    beginClose();
    triggerRef.current?.focus({ preventScroll: true });
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      beginClose();
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  const isExpanded = open && !closing;
  const originCls =
    align === 'end'
      ? 'origin-top-right'
      : align === 'center'
        ? 'origin-top'
        : 'origin-top-left';

  const baseTriggerCls = buttonText
    ? 'inline-flex min-h-[44px] sm:min-h-[28px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-0.5 text-xs font-semibold text-gray-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue'
    : 'inline-flex h-11 w-11 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';
  const iconStateCls = isExpanded
    ? 'bg-white/10 text-white'
    : 'text-gray-400 hover:bg-white/5 hover:text-white';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={buttonText ? undefined : label}
        title={label}
        aria-expanded={isExpanded ? 'true' : 'false'}
        aria-controls={isExpanded ? tipId : undefined}
        class={`${baseTriggerCls} ${buttonText ? (isExpanded ? 'border-white/25 text-white' : '') : iconStateCls} ${triggerClass}`}
        onClick={toggle}
      >
        <Icon name="info" className={buttonText ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} />
        {buttonText && <span>{buttonText}</span>}
      </button>
      {open && (
        <div
          id={tipId}
          ref={popoverRef}
          popover="auto"
          role="tooltip"
          style={popoverStyle}
          onKeyDown={handleKeyDown}
          class={`popover-floating ${originCls} ${closing ? 'popover-out' : 'popover-in'} z-50 ${panelClass} rounded-2xl border border-white/15 bg-cardDark p-3.5 text-xs text-gray-200 shadow-2xl space-y-2`}
        >
          <div class="flex items-start justify-between gap-2">
            <span class="font-bold text-white leading-snug">{title ?? label}</span>
            <button
              type="button"
              aria-label={t('ui.closeInfoAria')}
              class="inline-flex h-7 w-7 -mr-1.5 -mt-1.5 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={handleCloseClick}
            >
              <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
          <div class="leading-relaxed text-gray-300">{children}</div>
        </div>
      )}
    </>
  );
}
