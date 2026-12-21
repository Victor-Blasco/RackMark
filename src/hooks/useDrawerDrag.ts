import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface UseDrawerDragOptions {
  /** Indica si el bottom sheet está abierto y admite arrastre vertical. */
  open: boolean;
  /** Referencia al nodo del panel deslizante que recibe `transform`. */
  sheetRef: RefObject<HTMLDivElement | null>;
  /** Callback de cierre cuando el gesto supera el umbral de distancia o velocidad. */
  onClose: () => void;
  /** Callback opcional al iniciar el arrastre (p. ej. para dar por terminada la animación de entrada). */
  onDragStart?: () => void;
}

interface UseDrawerDragResult {
  /** Manejadores de puntero para asignar al tirador del cajón. */
  dragHandlers: {
    onPointerDown: (e: PointerEvent) => void;
    onPointerMove: (e: PointerEvent) => void;
    onPointerUp: () => void;
    onPointerCancel: () => void;
    onLostPointerCapture: () => void;
  };
  /** Limpia manualmente los estilos temporales de arrastre en el cajón y en `#app-shell-content`. */
  resetDragStyles: () => void;
  /** Indica si el cierre actual se disparó mediante un gesto de arrastre. */
  wasDraggedCloseRef: RefObject<boolean>;
}

const getShellEl = (): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.getElementById('app-shell-content');

/**
 * Gestiona el arrastre vertical táctil de un bottom sheet móvil escribiendo `transform`
 * directamente vía `requestAnimationFrame` para evitar re-renders por píxel.
 */
export function useDrawerDrag({
  open,
  sheetRef,
  onClose,
  onDragStart,
}: UseDrawerDragOptions): UseDrawerDragResult {
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTsRef = useRef(0);
  const dragDeltaRef = useRef(0);
  const rafRef = useRef(0);
  const resetTimerRef = useRef<number | undefined>(undefined);
  const wasDraggedCloseRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onDragStartRef = useRef(onDragStart);
  onCloseRef.current = onClose;
  onDragStartRef.current = onDragStart;

  const cancelPendingFrame = () => {
    if (rafRef.current && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  };

  const clearResetTimer = () => {
    if (resetTimerRef.current !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = undefined;
    }
  };

  const resetDragStyles = () => {
    cancelPendingFrame();
    clearResetTimer();
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.style.transition = '';
      sheet.style.transform = '';
    }
    const shell = getShellEl();
    if (shell) {
      delete shell.dataset.drawerDragging;
      shell.style.transform = '';
    }
  };

  useEffect(() => {
    if (open) {
      wasDraggedCloseRef.current = false;
      dragStartYRef.current = null;
      dragDeltaRef.current = 0;
      resetDragStyles();
    }
    return () => {
      cancelPendingFrame();
      clearResetTimer();
      const shell = getShellEl();
      if (shell) {
        delete shell.dataset.drawerDragging;
        shell.style.transform = '';
      }
    };
  }, [open]);

  const onPointerDown = (e: PointerEvent) => {
    if (!open || (typeof window !== 'undefined' && window.innerWidth >= 1024)) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="tab"]')) return;
    clearResetTimer();
    dragStartYRef.current = e.clientY;
    dragStartTsRef.current = Date.now();
    dragDeltaRef.current = 0;
    onDragStartRef.current?.();
    const sheet = sheetRef.current;
    if (sheet) sheet.style.transition = 'none';
    const shell = getShellEl();
    if (shell) shell.dataset.drawerDragging = 'true';
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      // Fallback en entornos sin soporte completo de pointer capture
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (dragStartYRef.current == null) return;
    const dy = Math.max(0, e.clientY - dragStartYRef.current);
    dragDeltaRef.current = dy;
    if (rafRef.current || typeof window === 'undefined') return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      const curDy = dragDeltaRef.current;
      const sheet = sheetRef.current;
      if (sheet) sheet.style.transform = `translate3d(0, ${curDy}px, 0)`;
      const shell = getShellEl();
      if (shell) {
        const progress = Math.min(1, curDy / 260);
        shell.style.transform = `scale(${(0.97 + 0.03 * progress).toFixed(4)})`;
      }
    });
  };

  const onPointerEnd = () => {
    if (dragStartYRef.current == null) return;
    cancelPendingFrame();
    const dy = dragDeltaRef.current;
    const elapsed = Math.max(1, Date.now() - dragStartTsRef.current);
    const velocity = dy / elapsed;
    dragStartYRef.current = null;
    dragDeltaRef.current = 0;
    const shell = getShellEl();
    if (shell) {
      delete shell.dataset.drawerDragging;
      shell.style.transform = '';
    }
    const sheet = sheetRef.current;

    if (dy > 80 || (dy > 32 && velocity > 0.45)) {
      wasDraggedCloseRef.current = true;
      if (sheet) {
        sheet.style.transition = 'transform 180ms ease-in';
        sheet.style.transform = 'translate3d(0, 100%, 0)';
      }
      onCloseRef.current();
      return;
    }

    if (sheet) {
      sheet.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      sheet.style.transform = 'translate3d(0, 0, 0)';
      const clearInline = () => {
        if (dragStartYRef.current != null) return;
        sheet.style.transition = '';
        sheet.style.transform = '';
      };
      sheet.addEventListener('transitionend', clearInline, { once: true });
      if (typeof window !== 'undefined') {
        resetTimerRef.current = window.setTimeout(clearInline, 210);
      }
    }
  };

  return {
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onLostPointerCapture: onPointerEnd,
    },
    resetDragStyles,
    wasDraggedCloseRef,
  };
}
