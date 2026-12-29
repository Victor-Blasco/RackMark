import { useEffect, useState } from 'preact/hooks';
import { t, tDayName, tPlural } from '../../i18n';
import { fmtElapsed } from '../../store/workoutSelectors';
import type { LiveHeartRate } from '../../types';
import { r1 } from '../../ui/shared';
import { Icon } from '../common/Icon';

interface ElapsedClockProps {
  /** Marca epoch de inicio de sesión; si falta se muestra `fallback`. */
  startedAt?: number;
  /** Etiqueta estática de respaldo cuando no se pasa `startedAt`. */
  fallback: string;
}

/** Reloj hoja que actualiza `#live-elapsed` al cambiar de minuto sin re-renderizar toda la vista. */
function ElapsedClock({ startedAt, fallback }: ElapsedClockProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (startedAt == null) return;
    let timerId: number | undefined;
    const scheduleNext = () => {
      const elapsedMs = Math.max(0, Date.now() - startedAt);
      const waitMs = Math.max(100, 60000 - (elapsedMs % 60000) + 50);
      timerId = window.setTimeout(() => {
        setTick((n) => n + 1);
        scheduleNext();
      }, waitMs);
    };
    const onVis = () => {
      if (!document.hidden) {
        if (timerId != null) window.clearTimeout(timerId);
        setTick((n) => n + 1);
        scheduleNext();
      }
    };
    scheduleNext();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timerId != null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [startedAt]);

  return <span id="live-elapsed">{startedAt != null ? fmtElapsed(startedAt) : fallback}</span>;
}

interface LiveHeaderProps {
  /** Nombre de la rutina o `'Libre'`. */
  day: string;
  /** Color identificativo de la rutina. */
  dayColor: string;
  /** Índice base 0 del ejercicio actual. */
  curIdx: number;
  /** Número total de ejercicios en la sesión. */
  total: number;
  /** Series completadas hasta el momento. */
  doneSetsCount: number;
  /** Series totales de la sesión actual. */
  totalSetsCount: number;
  /** Tiempo transcurrido formateado (`14 min`). */
  elapsedLabel: string;
  /** Marca epoch de inicio de sesión para refrescar el minuto automáticamente. */
  startedAt?: number;
  /** Tonelaje acumulado en series completadas hasta ahora. */
  tonnageKg?: number;
  /** Telemetría de frecuencia cardíaca en vivo recibida desde Wear OS. */
  hr?: LiveHeartRate;
  /** Indica si el menú de ejercicios está desplegado. */
  menuOpen: boolean;
  /** Alterna el menú hamburguesa de ejercicios. */
  onToggleMenu: () => void;
  /** Degrada el botón Terminar a acento secundario cuando otro CTA domina la vista. */
  secondarySave?: boolean;
  /** Guarda el entrenamiento en IndexedDB. */
  onSave: () => void;
  /** Sale/descarta la sesión cuando aún no hay series marcadas. */
  onDiscard?: () => void;
}

/**
 * Cabecera compacta de la sesión en vivo con menú de ejercicios y guardar.
 */
export function LiveHeader({
  day,
  dayColor,
  curIdx,
  total,
  doneSetsCount,
  totalSetsCount,
  elapsedLabel,
  startedAt,
  tonnageKg = 0,
  hr,
  menuOpen,
  onToggleMenu,
  secondarySave = false,
  onSave,
  onDiscard,
}: LiveHeaderProps) {
  const finishCls = doneSetsCount === 0 ? 'btn' : secondarySave ? 'btn btn-accent' : 'btn-primary';
  const isZero = doneSetsCount === 0;
  const allDone = totalSetsCount > 0 && doneSetsCount >= totalSetsCount;
  return (
    <div class={totalSetsCount > 0 ? 'pb-3 space-y-2.5' : 'pb-3 border-b border-line'}>
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-expanded={menuOpen ? 'true' : 'false'}
            aria-controls="live-ex-menu"
            aria-label={menuOpen ? t('workout.closeMenuAria') : t('workout.openMenuAria')}
            class={`flex h-11 shrink-0 items-center gap-2 rounded-xl border px-2 sm:px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${menuOpen ? 'border-electricBlue bg-electricBlue/20 text-ink' : 'border-line-strong bg-subtle text-gray-100 hover:bg-subtle-hover'}`}
            onClick={onToggleMenu}
          >
            <Icon name="menu" className="h-4 w-4" />
            <span class="tabular-nums">{total ? `${curIdx + 1}/${total}` : '0'}</span>
          </button>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dayColor }} aria-hidden="true" />
              <h1 class="truncate text-sm font-extrabold text-ink">{tDayName(day)}</h1>
            </div>
            <p class="flex flex-wrap items-center gap-x-1 text-[11px] leading-tight text-gray-400 tabular-nums">
              <span id="liveCountSummary" class="whitespace-nowrap">{doneSetsCount}/{tPlural('common.sets', totalSetsCount)}</span>
              <span class="whitespace-nowrap"><span aria-hidden="true">· </span><ElapsedClock startedAt={startedAt} fallback={elapsedLabel} /></span>
              {tonnageKg > 0 && (
                <span class="whitespace-nowrap">
                  <span aria-hidden="true">· </span>
                  <span id="live-tonnage">{tonnageKg >= 1000 ? `${r1(tonnageKg / 1000)} t` : `${Math.round(tonnageKg)} kg`}</span>
                </span>
              )}
              {hr?.currentBpm != null && hr.currentBpm > 0 && (
                <span class="whitespace-nowrap text-ink-muted">
                  <span aria-hidden="true">· </span>
                  <span class="num-col">{t('workout.wearHrUnit', { bpm: hr.currentBpm })}</span>
                </span>
              )}
            </p>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <button type="button" class={`${finishCls} min-h-[44px] px-3 text-xs sm:text-sm`} onClick={isZero ? (onDiscard ?? onSave) : onSave}>
            <Icon name={isZero ? 'close' : 'save'} className="h-4 w-4" />
            <span id="liveFinishLabel" class="tabular-nums">
              {isZero ? t('workout.exit') : t('workout.finishCount', { n: doneSetsCount })}
            </span>
          </button>
        </div>
      </div>
      {totalSetsCount > 0 && (
        <progress
          class="rm-progress block h-1 w-full"
          value={Math.min(totalSetsCount, doneSetsCount)}
          max={totalSetsCount}
          aria-label={t('workout.sessionProgressAria')}
          style={{
            '--progress-fill': allDone ? 'rgb(var(--c-emerald))' : 'rgb(var(--c-accent))',
          }}
        />
      )}
    </div>
  );
}
