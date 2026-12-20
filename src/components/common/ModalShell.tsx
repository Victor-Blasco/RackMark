import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface ModalShellProps {
  /** Identificador DOM único del modal. */
  id: string;
  /** Rol ARIA del diálogo (`dialog` o `alertdialog`). */
  role?: 'dialog' | 'alertdialog';
  /** ID del título para `aria-labelledby`. */
  labelledBy: string;
  /** ID opcional de la descripción para `aria-describedby`. */
  describedBy?: string;
  /** Clases de espaciado del contenedor exterior fijo. */
  wrapperClass?: string;
  /** Clases extra para el fondo atenuado (p. ej. animación de apertura). */
  backdropClass?: string;
  /** Si el clic fuera del panel cierra el modal (por defecto `true`). */
  closeOnBackdrop?: boolean;
  /** Clases de anchura, borde y relleno del panel modal. */
  panelClass?: string;
  /** Si es `true` (defecto) el panel entero hace scroll; `false` delega el scroll al cuerpo interior para fijar cabecera/pie. */
  scrollInside?: boolean;
  /** Si es `true`, evita auto-enfocar el primer `<input>` en pantallas táctiles para no abrir el teclado de golpe. */
  avoidInputAutoFocusOnTouch?: boolean;
  /** Referencia opcional al contenedor raíz para consultas DOM del llamador. */
  dialogRef?: RefObject<HTMLDivElement | null>;
  /** Se ejecuta al pulsar Escape o hacer clic en el fondo (si aplica). */
  onClose: () => void;
  /** Contenido interno del diálogo modal. */
  children: ComponentChildren;
}

/**
 * Contenedor modal accesible con foco atrapado, cierre por `Escape` y fondo atenuado.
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
  avoidInputAutoFocusOnTouch = false,
  dialogRef: externalRef,
  onClose,
  children,
}: ModalShellProps) {
  const internalRef = useRef<HTMLDivElement>(null);
  const resolvedRef = externalRef ?? internalRef;
  useFocusTrap(resolvedRef, true, onClose, { avoidInputOnTouch: avoidInputAutoFocusOnTouch });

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

  return (
    <div
      id={id}
      ref={resolvedRef}
      role={role}
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      tabIndex={-1}
      class={`fixed inset-x-0 top-0 h-[100dvh] z-50 flex items-center justify-center overflow-y-auto focus:outline-none ${wrapperClass}`}
    >
      <div
        class={`fixed inset-0 bg-black/80 backdrop-in ${backdropClass}`}
        aria-hidden="true"
        onClick={closeOnBackdrop ? onClose : undefined}
      />
      <div class={`relative z-10 my-auto ${/\bmax-h-/.test(panelClass) ? '' : 'max-h-full '}w-full rounded-2xl border bg-modalDark shadow-2xl origin-center popover-in ${scrollInside ? 'overflow-y-auto' : 'flex flex-col overflow-hidden'} ${panelClass}`}>
        {children}
      </div>
    </div>
  );
}
