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
  onAdjust,
  onTogglePause,
  onStart,
  onStop,
}: RestTimerBarProps) {
  const { mode, remSec, restSec } = useRestTimer(restUntil, targetRestSec, restPausedRemSec);

  if (mode === 'running' || mode === 'paused') {
    const isPaused = mode === 'paused';
    const pct = Math.max(0, Math.min(100, Math.round((remSec / Math.max(1, restSec)) * 100)));
    return (
      <div
        id="rest-timer-bar"
        data-rest-state={mode}
        class={`border-l-4 rounded-r-xl overflow-hidden ${isPaused ? 'border-amberGold bg-amberGold/10' : 'border-electricBlue bg-electricBlue/10'}`}
      >
        <div class="h-1 w-full bg-white/10 overflow-hidden" aria-hidden="true">
          <div
            class={`h-full w-full origin-left transition-transform duration-300 motion-reduce:transition-none ${isPaused ? 'bg-amberGold' : 'bg-electricBlue'}`}
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>
        <div class="px-3 py-2.5 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span id="rest-timer-val" class="tabular-nums text-2xl font-extrabold text-white">{fmtMMSS(remSec)}</span>
              <span
                key={mode}
                class={`state-swap-in text-xs font-semibold uppercase tracking-wide ${isPaused ? 'text-amberGold' : 'text-blue-300'}`}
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
          <div class="grid grid-cols-3 gap-1.5 w-full sm:w-auto">
            <button type="button" class="btn min-h-[48px] sm:min-h-[44px] px-3 tabular-nums" aria-label={t('workout.restSub15Aria')} onClick={() => onAdjust?.(-15)}>−15s</button>
            <button type="button" class="btn min-h-[48px] sm:min-h-[44px] px-3 border-electricBlue/50 text-blue-200 hover:border-electricBlue" onClick={() => onTogglePause?.()}>
              <span key={isPaused ? 'resume' : 'pause'} class="state-swap-in">
                {isPaused ? t('workout.restResume') : t('workout.restPause')}
              </span>
            </button>
            <button type="button" class="btn min-h-[48px] sm:min-h-[44px] px-3 tabular-nums" aria-label={t('workout.restAdd15Aria')} onClick={() => onAdjust?.(15)}>+15s</button>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'done') {
    return (
      <div id="rest-timer-bar" data-rest-state="done" role="status" aria-live="polite" class="border-l-4 border-emeraldGreen bg-emeraldGreen/10 px-3 py-2 rounded-r-xl">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="h-2.5 w-2.5 rounded-full bg-emeraldGreen" aria-hidden="true" />
            <span class="text-sm font-bold text-emerald-300">{t('workout.restDone')}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" class="btn min-h-[44px] px-3 text-xs tabular-nums" onClick={() => onStart?.(restSec)}>{t('workout.restRepeat', { time: fmtMMSS(restSec) })}</button>
            <button type="button" class="btn min-h-[44px] px-3 text-xs" onClick={() => onStop?.()}>{t('common.close')}</button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
