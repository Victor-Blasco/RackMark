import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface ModalShellProps {
  /** Identificador DOM único del modal. */
  id: string;
  /** Rol ARIA del diálogo (`dialog` nativo o `alertdialog`). */
  role?: 'dialog' | 'alertdialog';
  /** ID del título para `aria-labelledby`. */
  labelledBy: string;
  /** ID opcional de la descripción para `aria-describedby`. */
  describedBy?: string;
  /** Clases de espaciado del contenedor exterior fijo. */
  wrapperClass?: string;
  /** Clases extra opcionales aplicadas al `<dialog>` (p. ej. animación de apertura). */
  backdropClass?: string;
  /** Si el clic fuera del panel cierra el modal (por defecto `true`). */
  closeOnBackdrop?: boolean;
  /** Clases de anchura, borde y relleno del panel modal. */
  panelClass?: string;
  /** Si es `true` (defecto) el panel entero hace scroll; `false` delega el scroll al cuerpo interior para fijar cabecera/pie. */
  scrollInside?: boolean;
  /** Si es `true`, evita auto-enfocar el primer `<input>` en pantallas táctiles para no abrir el teclado de golpe. */
  avoidInputAutoFocusOnTouch?: boolean;
  /** Referencia opcional al `<dialog>` raíz para consultas DOM del llamador. */
  dialogRef?: RefObject<HTMLDialogElement | null>;
  /** Se ejecuta al pulsar Escape o hacer clic en el fondo (si aplica). */
  onClose: () => void;
  /** Contenido interno del diálogo modal. */
  children: ComponentChildren;
}

let lastPageTrigger: HTMLElement | null = null;

function isCoarsePointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * Contenedor modal accesible sobre `<dialog>` nativo (`showModal()`, top-layer, `::backdrop`,
 * contención de foco y cierre controlado por Preact).
 */
export function ModalShell({
  id,
  role = 'dialog',
  labelledBy,
  describedBy,
  wrapperClass = 'pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-3 sm:p-4',
  backdropClass = '',
  closeOnBackdrop = true,
  panelClass = 'max-w-md border-white/10 p-5 space-y-4',
  scrollInside = true,
  avoidInputAutoFocusOnTouch = true,
  dialogRef: externalRef,
  onClose,
  children,
}: ModalShellProps) {
  const internalRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const resolvedRef = externalRef ?? internalRef;
  const onCloseRef = useRef(onClose);
  const closeOnBackdropRef = useRef(closeOnBackdrop);
  const downOutsideRef = useRef(false);
  const unmountingRef = useRef(false);
  onCloseRef.current = onClose;
  closeOnBackdropRef.current = closeOnBackdrop;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const el = resolvedRef.current;
    if (!el) return;
    unmountingRef.current = false;

    const activeEl = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
    if (activeEl && !activeEl.closest('dialog')) {
      lastPageTrigger = activeEl;
    }

    const prevTrigger = activeEl && !el.contains(activeEl) ? activeEl : null;

    if (!el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    }

    const focusTimer = window.requestAnimationFrame(() => {
      const dialog = resolvedRef.current;
      if (!dialog?.open) return;
      if (avoidInputAutoFocusOnTouch && isCoarsePointer()) {
        dialog.focus({ preventScroll: true });
        return;
      }
      if (dialog.querySelector('[autofocus]')) return;
      const firstInput = dialog.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), textarea:not([disabled])');
      firstInput?.focus({ preventScroll: true });
    });

    const handleCancel = (e: Event) => {
      if (e.cancelable) e.preventDefault();
      onCloseRef.current();
    };
    const handleClose = () => {
      if (!unmountingRef.current) onCloseRef.current();
    };

    el.addEventListener('cancel', handleCancel);
    el.addEventListener('close', handleClose);

    return () => {
      unmountingRef.current = true;
      window.cancelAnimationFrame(focusTimer);
      el.removeEventListener('cancel', handleCancel);
      el.removeEventListener('close', handleClose);
      if (el.open) {
        if (typeof el.close === 'function') el.close();
        else el.removeAttribute('open');
      }
      if (document.activeElement === document.body || document.activeElement === null) {
        if (prevTrigger?.isConnected) {
          prevTrigger.focus({ preventScroll: true });
        } else if (!document.querySelector('dialog[open]')) {
          if (lastPageTrigger?.isConnected) {
            lastPageTrigger.focus({ preventScroll: true });
          } else {
            document.getElementById('main-content')?.focus({ preventScroll: true });
          }
        }
      }
    };
  }, [resolvedRef, avoidInputAutoFocusOnTouch]);

  useEffect(() => {
    const el = resolvedRef.current;
    if (!el) return;
    el.setAttribute('closedby', closeOnBackdrop ? 'any' : 'closerequest');
  }, [resolvedRef, closeOnBackdrop]);

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    let raf = 0;
    const applyViewport = () => {
      raf = 0;
      const el = resolvedRef.current;
      if (!el) return;
      el.style.height = `${Math.round(vv.height)}px`;
      el.style.top = `${Math.round(vv.offsetTop)}px`;
    };
    const scheduleSync = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(applyViewport);
    };
    applyViewport();
    vv.addEventListener('resize', scheduleSync, { passive: true });
    vv.addEventListener('scroll', scheduleSync, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      vv.removeEventListener('resize', scheduleSync);
      vv.removeEventListener('scroll', scheduleSync);
      const el = resolvedRef.current;
      if (el) {
        el.style.height = '';
        el.style.top = '';
      }
    };
  }, [resolvedRef]);

  const handlePointerDown = (e: PointerEvent) => {
    downOutsideRef.current = !panelRef.current?.contains(e.target as Node);
  };

  const handleClick = (e: MouseEvent) => {
    const startedOutside = downOutsideRef.current;
    downOutsideRef.current = false;
    if (!closeOnBackdropRef.current) return;
    const target = e.target as Node | null;
    const clickedOutside = !panelRef.current?.contains(target);
    // Fallback para navegadores sin closedby y eventos click sintéticos (p. ej. tests).
    if (clickedOutside && (startedOutside || e.target === resolvedRef.current)) {
      onCloseRef.current();
    }
  };

  return (
    <dialog
      id={id}
      ref={resolvedRef}
      open={typeof window === 'undefined' ? true : undefined}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      tabIndex={-1}
      class={`modal-shell-dialog focus:outline-none ${wrapperClass} ${backdropClass}`}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      <div
        ref={panelRef}
        class={`relative z-10 my-auto ${/\bmax-h-/.test(panelClass) ? '' : 'max-h-full '}w-full min-w-0 max-w-full rounded-2xl border bg-modalDark shadow-2xl origin-center popover-in ${scrollInside ? 'overflow-y-auto' : 'flex flex-col overflow-hidden'} ${panelClass}`}
      >
        {children}
      </div>
    </dialog>
  );
}
