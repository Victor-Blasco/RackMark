import { useEffect } from 'preact/hooks';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

/**
 * Mantiene la pantalla activa en navegador web mediante Screen Wake Lock API
 * mientras `enabled` sea verdadero y la pestaña permanezca visible.
 */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined') return;
    const wakeLock = (navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    }).wakeLock;
    if (!wakeLock?.request) return;

    let cancelled = false;
    let sentinel: WakeLockSentinelLike | null = null;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        sentinel = await wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release().catch(() => {});
          sentinel = null;
        }
      } catch {
        // Silencioso si el navegador o el ahorro de batería deniega Wake Lock
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
        void acquire();
      } else if (document.visibilityState !== 'visible' && sentinel) {
        const current = sentinel;
        sentinel = null;
        void current.release().catch(() => {});
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (sentinel) {
        const current = sentinel;
        sentinel = null;
        void current.release().catch(() => {});
      }
    };
  }, [enabled]);
}
