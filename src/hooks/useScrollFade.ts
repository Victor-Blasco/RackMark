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
    const update = () => syncFadeAttributes(el);
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return ref;
}
