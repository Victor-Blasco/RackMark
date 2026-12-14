import { useEffect, useRef } from 'preact/hooks';

const EDGE_TOLERANCE_PX = 2;

function syncFadeAttributes(el: HTMLElement): void {
  const canLeft = el.scrollLeft > EDGE_TOLERANCE_PX;
  const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - EDGE_TOLERANCE_PX;
  if (canLeft) el.setAttribute('data-fade-left', '1');
  else el.removeAttribute('data-fade-left');
  if (canRight) el.setAttribute('data-fade-right', '1');
  else el.removeAttribute('data-fade-right');
}

/**
 * Marca `data-fade-left` y `data-fade-right` en un contenedor horizontal solo cuando existe
 * desbordamiento real en ese lado, evitando máscaras visuales cuando todo el contenido cabe.
 *
 * @param deps - Dependencias que alteran el ancho del contenido interno.
 * @returns Ref que debe asociarse al elemento con `overflow-x-auto` y `.scroll-fade-auto`.
 */
export function useScrollFade<T extends HTMLElement = HTMLDivElement>(deps: unknown[] = []) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let rafId = 0;
    const update = () => {
      rafId = 0;
      syncFadeAttributes(el);
    };
    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(update);
    };
    update();
    el.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleUpdate) : null;
    ro?.observe(el);
    for (const child of Array.from(el.children)) {
      ro?.observe(child);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return ref;
}
