import { t, tDayName, tPlural } from '../../i18n';
import { countRemoteLiveSets, type WearLiveStateV1 } from '../../lib/wearLiveSync';
import { fmtElapsed } from '../../store/workoutSelectors';
import { Icon } from '../common/Icon';

interface WearHandoffBannerProps {
  /** Sesión activa recibida desde el reloj Wear OS. */
  remote: WearLiveStateV1;
  /** `conflict` cuando el móvil ya tiene otra sesión distinta abierta. */
  mode?: 'handoff' | 'conflict';
  /** Adopta la sesión del reloj en el móvil y abre `En vivo`. */
  onContinue: () => void;
}

/**
 * Banner sobrio para continuar en el móvil un entrenamiento iniciado en el reloj Wear OS.
 */
export function WearHandoffBanner({ remote, mode = 'handoff', onContinue }: WearHandoffBannerProps) {
  const { done: doneSets, total: totalSets } = countRemoteLiveSets(remote);
  const elapsed = fmtElapsed(remote.startedAtMs);
  const bpm = remote.hr?.currentBpm;
  const isConflict = mode === 'conflict';

  return (
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-electricBlue/40 bg-electricBlue/[0.08] p-4"
      role="region"
      aria-label={t(isConflict ? 'workout.wearConflictBannerTitle' : 'workout.wearHandoffTitle')}
    >
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-electricBlue/15 text-accent-text">
          <Icon name="watch" className="h-5 w-5" />
        </div>
        <div class="min-w-0 space-y-0.5">
          <p class="text-xs font-semibold text-accent-text">
            {t(isConflict ? 'workout.wearConflictBannerTitle' : 'workout.wearHandoffTitle')}
          </p>
          <p class="truncate text-sm font-extrabold text-ink">{tDayName(remote.day)}</p>
          <p class="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted tabular-nums">
            <span class="whitespace-nowrap">{doneSets}/{tPlural('common.sets', totalSets)}</span>
            <span aria-hidden="true">·</span>
            <span class="whitespace-nowrap">{elapsed}</span>
            {bpm != null && bpm > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span class="whitespace-nowrap">{t('workout.wearHrUnit', { bpm })}</span>
              </>
            )}
          </p>
        </div>
      </div>

      <button
        type="button"
        class={`${isConflict ? 'btn btn-accent' : 'btn-primary'} min-h-[44px] shrink-0 px-3.5 text-xs sm:text-sm`}
        onClick={onContinue}
      >
        {t(isConflict ? 'workout.wearSwitchToWatch' : 'workout.wearContinueHere')}
      </button>
    </div>
  );
}
