import { useRestTimer } from '../../hooks/useRestTimer';
import { t } from '../../i18n';
import { fmtMMSS } from '../../ui/restAudio';

interface RestTimerBarProps {
  /** Marca temporal de fin de descanso activo en milisegundos epoch. */
  restUntil?: number;
  /** Segundos restantes guardados si el temporizador está pausado. */
  restPausedRemSec?: number;
  /** Descanso objetivo del ejercicio o sesión en segundos (`90` si se omite). */
  targetRestSec?: number;
  /** Duración total del descanso actualmente en curso o pausado en segundos. */
  restTotalSec?: number;
  /** Ajusta el temporizador activo sumando o restando segundos (`±30s`). */
  onAdjust?: (deltaSec: number) => void;
  /** Pausa o reanuda el temporizador activo. */
  onTogglePause?: () => void;
  /** Inicia un descanso manual con la duración configurada. */
  onStart?: (sec: number) => void;
  /** Detiene y registra el descanso pendiente. */
  onStop?: () => void;
}

/**
 * Barra de cronómetro de descanso entre series en sus estados activo, pausado, completado o en espera.
 */
export function RestTimerBar({
  restUntil,
  restPausedRemSec,
  targetRestSec = 90,
  restTotalSec,
  onAdjust,
  onTogglePause,
  onStart,
  onStop,
}: RestTimerBarProps) {
  const { mode, remSec, restSec } = useRestTimer(restUntil, targetRestSec, restPausedRemSec);

  if (mode === 'running' || mode === 'paused') {
    const isPaused = mode === 'paused';
    const totalSec = Math.max(1, restTotalSec ?? restSec, remSec);
    return (
      <div
        id="rest-timer-bar"
        data-rest-state={mode}
        class={`rounded-2xl border bg-cardDark p-4 space-y-3 shadow-sm ${isPaused ? 'border-amberGold/40' : 'border-line-strong'}`}
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <span
              class={`h-2.5 w-2.5 shrink-0 rounded-full ${isPaused ? 'bg-amberGold' : 'bg-electricBlue'}`}
              aria-hidden="true"
            />
            <span id="rest-timer-val" class="tabular-nums text-2xl font-extrabold leading-none text-ink">{fmtMMSS(remSec)}</span>
            <span
              key={mode}
              class={`state-swap-in text-xs font-bold uppercase tracking-wide ${isPaused ? 'text-warning' : 'text-accent-text'}`}
            >
              {isPaused ? t('workout.restPaused') : t('workout.restActive')}
            </span>
          </div>
          <button
            type="button"
            class="btn min-h-[44px] sm:min-h-[36px] px-3 text-xs font-bold"
            onClick={() => onStop?.()}
          >
            {t('workout.restSkip')}
          </button>
        </div>
        <progress
          class="rm-progress block h-1.5 w-full"
          value={remSec}
          max={totalSec}
          aria-label={t('workout.restProgressAria')}
          style={{
            '--progress-fill': isPaused ? 'rgb(var(--c-amber))' : 'rgb(var(--c-accent))',
          }}
        />
        <div class="grid grid-cols-3 gap-2 w-full sm:w-auto">
          <button type="button" class="btn min-h-[48px] sm:min-h-[44px] px-3 tabular-nums" aria-label={t('workout.restSub15Aria')} onClick={() => onAdjust?.(-15)}>−15s</button>
          <button
            type="button"
            class={`btn min-h-[48px] sm:min-h-[44px] px-3 ${isPaused ? 'border-amberGold/40 bg-amberGold/10 text-warning hover:border-amberGold' : 'btn-accent bg-electricBlue/10'}`}
            onClick={() => onTogglePause?.()}
          >
            <span key={isPaused ? 'resume' : 'pause'} class="state-swap-in">
              {isPaused ? t('workout.restResume') : t('workout.restPause')}
            </span>
          </button>
          <button type="button" class="btn min-h-[48px] sm:min-h-[44px] px-3 tabular-nums" aria-label={t('workout.restAdd15Aria')} onClick={() => onAdjust?.(15)}>+15s</button>
        </div>
      </div>
    );
  }

  if (mode === 'done') {
    return (
      <div id="rest-timer-bar" data-rest-state="done" role="status" aria-live="polite" class="rounded-2xl border border-emeraldGreen/40 bg-cardDark px-4 py-3 shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="h-2.5 w-2.5 rounded-full bg-emeraldGreen" aria-hidden="true" />
            <span class="text-sm font-bold text-positive">{t('workout.restDone')}</span>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" class="btn min-h-[44px] px-3 text-xs tabular-nums" onClick={() => onStart?.(restSec)}>{t('workout.restRepeat', { time: fmtMMSS(restSec) })}</button>
            <button type="button" class="btn min-h-[44px] px-3 text-xs" onClick={() => onStop?.()}>{t('common.close')}</button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
