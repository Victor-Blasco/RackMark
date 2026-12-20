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

/**
 * Controla con histéresis el compactado de la cabecera/barra móvil y la promoción
 * del título grande al hacer scroll en ventana.
 */
export function useMobileScrollChrome({
  disabled,
  resetKey,
}: UseMobileScrollChromeOptions): MobileScrollChromeState {
  const [compact, setCompact] = useState(false);
  const [titlePromoted, setTitlePromoted] = useState(false);
  const lastYRef = useRef(0);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  useEffect(() => {
    setCompact(false);
    setTitlePromoted(false);
    lastYRef.current = typeof window === 'undefined' ? 0 : (window.scrollY || 0);
  }, [resetKey]);

  useEffect(() => {
    if (disabled) setCompact(false);
  }, [disabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastYRef.current = window.scrollY || 0;

    const onScroll = () => {
      const y = window.scrollY || 0;
      const lastY = lastYRef.current;
      const delta = y - lastY;

      setTitlePromoted(y > 44);

      if (disabledRef.current) {
        setCompact(false);
        lastYRef.current = y;
        return;
      }

      if (y <= 24) {
        setCompact(false);
        lastYRef.current = y;
      } else if (y > 48 && delta > 6) {
        setCompact(true);
        lastYRef.current = y;
      } else if (delta < -6) {
        setCompact(false);
        lastYRef.current = y;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return { compact, titlePromoted };
}
