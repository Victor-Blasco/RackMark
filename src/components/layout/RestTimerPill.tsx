import { useEffect, useRef, useState } from 'preact/hooks';
import { useRestTimer } from '../../hooks/useRestTimer';
import { fmtMMSS } from '../../ui/restAudio';
import { Icon } from '../common/Icon';

interface RestTimerBadgeProps {
  /** Marca temporal objetivo en milisegundos epoch. */
  restUntil?: number;
  /** Segundos restantes si el descanso está en pausa. */
  restPausedRemSec?: number;
  /** Duración objetivo configurada por defecto en segundos. */
  targetRestSec?: number;
  /** Clases CSS aplicables al badge visible cuando hay descanso activo. */
  className: string;
}

/** Insignia hoja que actualiza el reloj de descanso sin re-renderizar `AppShell`. */
export function RestTimerBadge({ restUntil, restPausedRemSec, targetRestSec, className }: RestTimerBadgeProps) {
  const { mode, remSec } = useRestTimer(restUntil, targetRestSec, restPausedRemSec);
  if ((mode !== 'running' && mode !== 'paused') || remSec <= 0) return null;
  return <span class={className}>{fmtMMSS(remSec)}</span>;
}

interface MobileTrainPillProps {
  /** Indica si la pestaña activa ya es `En vivo` o `Registrar hecho`. */
  inTrain: boolean;
  /** Indica si hay entreno en vivo (`live`), borrador en `Registrar hecho` (`draft`) o ninguno (`none`). */
  indicatorMode?: 'live' | 'draft' | 'none';
  /** Marca temporal objetivo del descanso activo en milisegundos epoch. */
  restUntil?: number;
  /** Segundos restantes si el descanso está en pausa. */
  restPausedRemSec?: number;
  /** Duración objetivo del descanso activo en segundos. */
  targetRestSec?: number;
  /** Si el menú rápido de `Entrenar` está desplegado para rotar el icono. */
  menuOpen?: boolean;
}

/** Pill del botón `Entrenar` en móvil: muestra el reloj de descanso al salir de `En vivo`. */
export function MobileTrainPill({ inTrain, indicatorMode = 'none', restUntil, restPausedRemSec, targetRestSec, menuOpen = false }: MobileTrainPillProps) {
  const { mode, remSec } = useRestTimer(restUntil, targetRestSec, restPausedRemSec);
  const showTimer = !inTrain && (mode === 'running' || mode === 'paused') && remSec > 0;
  const isPausedTimer = mode === 'paused' && showTimer;
  const bgCls = isPausedTimer ? 'bg-amberGold text-gray-950' : 'bg-electricBlue';
  const prevStateRef = useRef(`${showTimer}:${mode}`);
  const [pulseTick, setPulseTick] = useState(0);

  useEffect(() => {
    const key = `${showTimer}:${mode}`;
    if (prevStateRef.current !== key) {
      prevStateRef.current = key;
      setPulseTick((n) => n + 1);
    }
  }, [showTimer, mode]);

  return (
    <span
      key={pulseTick > 0 ? `p-${pulseTick}` : undefined}
      class={`relative inline-flex min-w-[44px] items-center justify-center rounded-full px-3 py-1 shadow-sm ${bgCls} ${inTrain ? 'ring-2 ring-blue-300/60' : ''} ${pulseTick > 0 ? 'bnav-pill-pulse' : ''}`}
      style={isPausedTimer ? undefined : { color: 'rgb(var(--c-accent-fg))' }}
    >
      {showTimer
        ? <span class="text-xs font-extrabold tabular-nums tracking-tight">{fmtMMSS(remSec)}</span>
        : <Icon name="play" className={`h-4 w-4 transition-transform duration-200 motion-reduce:transform-none ${menuOpen ? 'rotate-90' : ''}`} />}
      {indicatorMode === 'live' && (
        <span aria-hidden="true" data-indicator="live" class="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emeraldGreen ring-2 ring-navDark" />
      )}
      {indicatorMode === 'draft' && (
        <span
          aria-hidden="true"
          data-indicator="draft"
          class="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-navDark text-gray-200 ring-1 ring-white/25"
        >
          <Icon name="edit" className="h-2.5 w-2.5" />
        </span>
      )}
    </span>
  );
}

interface RestTimerWatcherProps {
  /** Marca temporal objetivo del descanso activo en milisegundos epoch. */
  restUntil?: number;
  /** Callback ejecutado exactamente una vez al expirar el descanso. */
  onExpire?: () => void;
}

/** Observador silencioso que dispara aviso al vencer `restUntil` sin re-renders periódicos del shell. */
export function RestTimerWatcher({ restUntil, onExpire }: RestTimerWatcherProps) {
  const firedForRef = useRef<number | undefined>(undefined);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (restUntil == null || restUntil <= Date.now()) return;
    if (firedForRef.current !== restUntil) firedForRef.current = undefined;
    const fireIfDue = () => {
      if (Date.now() < restUntil || firedForRef.current === restUntil) return false;
      firedForRef.current = restUntil;
      onExpireRef.current?.();
      return true;
    };
    const id = window.setTimeout(() => { fireIfDue(); }, Math.max(0, restUntil - Date.now()) + 20);
    const onVis = () => { fireIfDue(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [restUntil]);

  return null;
}
