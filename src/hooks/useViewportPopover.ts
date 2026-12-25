import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

type PopoverElement = HTMLDivElement & {
  showPopover?: (options?: { source?: HTMLElement }) => void;
  hidePopover?: () => void;
};

interface UseViewportPopoverOptions {
  /** Indica si el popover debe mostrarse en la capa superior. */
  open: boolean;
  /** Referencia al elemento disparador para anclar las coordenadas. */
  triggerRef: RefObject<HTMLElement | null>;
  /** Callback de cierre sincronizado con light-dismiss, `Escape` o clic exterior. */
  onClose: () => void;
  /** Alineación horizontal preferida respecto al disparador. */
  align?: 'start' | 'end' | 'center';
  /** Separación vertical en píxeles respecto al disparador. */
  offset?: number;
  /** Margen inferior reservado (p. ej. barra de navegación móvil). */
  bottomSafePx?: number;
}

interface UseViewportPopoverResult {
  /** Referencia que debe asignarse al contenedor `<div popover="auto">`. */
  popoverRef: RefObject<HTMLDivElement | null>;
  /** Estilos base compatibles con SSR y capa `top-layer`. */
  popoverStyle: Record<string, string>;
}

const BASE_POPOVER_STYLE: Record<string, string> = {
  position: 'fixed',
  margin: '0',
};

/**
 * Coordina un `<div popover="auto">` en la capa *top-layer* del navegador,
 * posicionándolo con `position: fixed` dentro del viewport visible (invirtiendo
 * hacia arriba si falta espacio bajo el disparador) y con fallback si el entorno
 * no soporta la Popover API.
 */
export function useViewportPopover({
  open,
  triggerRef,
  onClose,
  align = 'start',
  offset = 6,
  bottomSafePx,
}: UseViewportPopoverOptions): UseViewportPopoverResult {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const el = popoverRef.current as PopoverElement | null;
    const trigger = triggerRef.current;
    if (!el || !trigger) return;

    const supportsPopover = typeof el.showPopover === 'function';
    if (supportsPopover) {
      try {
        if (!el.matches(':popover-open')) {
          try {
            el.showPopover?.({ source: trigger });
          } catch {
            el.showPopover?.();
          }
        }
      } catch {
        // Ignora errores si el nodo no está conectado en entornos de prueba
      }
    }

    const updatePosition = () => {
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const edgePad = vw < 1024 ? 12 : 8;
      const safeBottom = bottomSafePx ?? (vw < 1024 ? 76 : 12);
      const popW = el.offsetWidth || el.getBoundingClientRect().width || 220;
      const popH = el.offsetHeight || el.getBoundingClientRect().height || 160;

      const rawLeft =
        align === 'end'
          ? rect.right - popW
          : align === 'center'
            ? rect.left + rect.width / 2 - popW / 2
            : rect.left;
      const maxLeft = Math.max(edgePad, vw - popW - edgePad);
      const left = Math.max(edgePad, Math.min(rawLeft, maxLeft));

      const spaceBelow = vh - safeBottom - (rect.bottom + offset);
      const spaceAbove = rect.top - offset - edgePad;
      const flipUp = spaceBelow < popH && spaceAbove > spaceBelow;
      const rawTop = flipUp ? rect.top - offset - popH : rect.bottom + offset;
      const maxTop = Math.max(edgePad, vh - safeBottom - popH);
      const top = Math.max(edgePad, Math.min(rawTop, maxTop));

      el.style.position = 'fixed';
      el.style.margin = '0';
      el.style.top = `${Math.round(top)}px`;
      el.style.left = `${Math.round(left)}px`;
    };

    let raf = 0;
    const schedulePosition = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        updatePosition();
      });
    };

    updatePosition();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => schedulePosition())
        : null;
    ro?.observe(el);
    window.addEventListener('resize', schedulePosition, { passive: true });
    window.addEventListener('scroll', schedulePosition, { capture: true, passive: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', schedulePosition);
      window.removeEventListener('scroll', schedulePosition, true);
      if (supportsPopover) {
        try {
          if (el.matches(':popover-open')) el.hidePopover?.();
        } catch {
          // Ignora errores al desmontar fuera de documento
        }
      }
    };
  }, [open, triggerRef, align, offset, bottomSafePx]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const el = popoverRef.current as PopoverElement | null;
    const trigger = triggerRef.current;
    if (!el) return;

    const supportsPopover = typeof el.showPopover === 'function';
    if (supportsPopover) {
      let suppressTimer: number | undefined;
      const stopTriggerReopen = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      const clearSuppressedClick = () => {
        if (suppressTimer !== undefined) {
          window.clearTimeout(suppressTimer);
          suppressTimer = undefined;
        }
        trigger?.removeEventListener('click', stopTriggerReopen, true);
      };
      const onTriggerPointerDown = () => {
        if (!trigger) return;
        clearSuppressedClick();
        trigger.addEventListener('click', stopTriggerReopen, { capture: true, once: true });
        suppressTimer = window.setTimeout(clearSuppressedClick, 400);
      };
      const onToggle = (ev: Event) => {
        const state = (ev as Event & { newState?: string }).newState;
        if (state === 'closed') {
          const active = document.activeElement;
          onCloseRef.current();
          if (
            trigger?.isConnected &&
            (!active || active === document.body || el.contains(active))
          ) {
            trigger.focus({ preventScroll: true });
          }
        }
      };

      el.addEventListener('toggle', onToggle);
      trigger?.addEventListener('pointerdown', onTriggerPointerDown);
      return () => {
        el.removeEventListener('toggle', onToggle);
        trigger?.removeEventListener('pointerdown', onTriggerPointerDown);
        clearSuppressedClick();
      };
    }

    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (el.contains(target) || trigger?.contains(target)) return;
      onCloseRef.current();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      onCloseRef.current();
      trigger?.focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, triggerRef]);

  return { popoverRef, popoverStyle: BASE_POPOVER_STYLE };
}
