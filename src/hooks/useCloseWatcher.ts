import { useEffect, useRef } from 'preact/hooks';
import { attachCloseWatcher } from '../store/backNavigation';

/**
 * Escucha peticiones de cierre de plataforma (`CloseWatcher`) mientras `active` sea `true`
 * en PWA/navegadores compatibles, sin interferir con Android nativo (`MainActivity.kt`).
 *
 * @param active - Indica si el overlay o subpantalla está abierto.
 * @param onClose - Callback que cierra el overlay activo.
 */
export function useCloseWatcher(active: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    return attachCloseWatcher(() => onCloseRef.current());
  }, [active]);
}
