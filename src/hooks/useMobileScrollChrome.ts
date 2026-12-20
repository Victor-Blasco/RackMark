import { useEffect, useRef, useState } from 'preact/hooks';

interface UseMobileScrollChromeOptions {
  /** Desactiva el compactado automático (p. ej. durante `En vivo` o con un modal abierto). */
  disabled: boolean;
  /** Clave de vista/subvista que reinicia el estado expandido al navegar. */
  resetKey: string;
}

interface MobileScrollChromeState {
  /** Indica si la cabecera doble y la barra inferior deben compactarse al bajar scroll. */
  compact: boolean;
  /** Indica si el título grande de la vista ya salió del área visible y debe mostrarse en la cabecera. */
  titlePromoted: boolean;
}

const COMPACT_TRIGGER_Y = 48;
const EXPAND_TOP_Y = 24;
const SCROLL_DELTA_THRESHOLD = 20;
const TOGGLE_COOLDOWN_MS = 220;

/**
 * Controla con histéresis acumulada el compactado de la cabecera/barra móvil y la promoción
 * del título grande al hacer scroll en ventana.
 */
export function useMobileScrollChrome({
  disabled,
  resetKey,
}: UseMobileScrollChromeOptions): MobileScrollChromeState {
  const [compact, setCompact] = useState(false);
  const [titlePromoted, setTitlePromoted] = useState(false);
  const lastYRef = useRef(0);
  const accumDeltaRef = useRef(0);
  const lastToggleAtRef = useRef(0);
  const compactRef = useRef(false);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const updateCompact = (next: boolean) => {
    if (compactRef.current === next) return;
    compactRef.current = next;
    lastToggleAtRef.current = performance.now();
    accumDeltaRef.current = 0;
    setCompact(next);
  };

  useEffect(() => {
    compactRef.current = false;
    accumDeltaRef.current = 0;
    lastToggleAtRef.current = 0;
    setCompact(false);
    setTitlePromoted(false);
    lastYRef.current = typeof window === 'undefined' ? 0 : (window.scrollY || 0);
  }, [resetKey]);

  useEffect(() => {
    if (disabled) updateCompact(false);
  }, [disabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastYRef.current = window.scrollY || 0;

    const onScroll = () => {
      const y = Math.max(0, window.scrollY || 0);
      const lastY = lastYRef.current;
      const delta = y - lastY;
      lastYRef.current = y;

      setTitlePromoted(y > 44);

      if (disabledRef.current) {
        updateCompact(false);
        return;
      }

      if (y <= EXPAND_TOP_Y) {
        updateCompact(false);
        return;
      }

      if (performance.now() - lastToggleAtRef.current < TOGGLE_COOLDOWN_MS) return;
      if (delta === 0) return;

      // Acumula desplazamiento en la misma dirección para ignorar micro-rebotes.
      if ((delta > 0 && accumDeltaRef.current < 0) || (delta < 0 && accumDeltaRef.current > 0)) {
        accumDeltaRef.current = 0;
      }
      accumDeltaRef.current += delta;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const nearBottom = maxScroll > 0 && y >= maxScroll - 4;

      if (y > COMPACT_TRIGGER_Y && accumDeltaRef.current >= SCROLL_DELTA_THRESHOLD) {
        updateCompact(true);
      } else if (!nearBottom && accumDeltaRef.current <= -SCROLL_DELTA_THRESHOLD) {
        updateCompact(false);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return { compact, titlePromoted };
}
