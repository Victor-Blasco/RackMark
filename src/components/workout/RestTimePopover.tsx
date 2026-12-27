import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import { t } from '../../i18n';
import { fmtMMSS } from '../../ui/restAudio';
import { Icon } from '../common/Icon';

interface RestTimePopoverProps {
  /** Indica si el popover está abierto. */
  open: boolean;
  /** Referencia al chip disparador para anclar el popover en capa superior. */
  triggerRef: RefObject<HTMLElement | null>;
  /** Descanso activo del ejercicio en segundos. */
  restSec: number;
  /** Descanso guardado en la rutina para este ejercicio, si existe. */
  routineRestSec?: number;
  /** Indica si el ejercicio pertenece a una rutina y permite guardar el descanso. */
  canSaveToRoutine: boolean;
  /** Actualiza el descanso del ejercicio en la sesión de hoy. */
  onChangeRest: (sec: number) => void;
  /** Inicia inmediatamente un descanso con la duración elegida. */
  onStartRest: (sec: number) => void;
  /** Guarda el descanso elegido en la rutina del día. */
  onSaveToRoutine?: (sec: number) => void;
  /** Cierra el popover. */
  onClose: () => void;
}

const PRESETS = [60, 90, 120, 180] as const;

/**
 * Micro-popover en *top-layer* (`popover="auto"`) para ajustar el descanso objetivo del ejercicio
 * activo durante `En vivo`, iniciarlo al instante o guardarlo opcionalmente en la rutina.
 */
export function RestTimePopover({
  open,
  triggerRef,
  restSec,
  routineRestSec,
  canSaveToRoutine,
  onChangeRest,
  onStartRest,
  onSaveToRoutine,
  onClose,
}: RestTimePopoverProps) {
  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose,
    align: 'end',
  });
  const activePresetRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const target =
        activePresetRef.current ??
        popoverRef.current?.querySelector<HTMLElement>('button');
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, popoverRef]);

  if (!open) return null;

  const showSaveRoutine = canSaveToRoutine && Boolean(onSaveToRoutine) && restSec !== (routineRestSec ?? 90);
  const clamp = (sec: number) => Math.min(600, Math.max(15, sec));

  return (
    <div
      ref={popoverRef}
      popover="auto"
      role="dialog"
      aria-label={t('workout.restPopoverTitle')}
      style={popoverStyle}
      class="popover-floating origin-top-right popover-in w-64 rounded-xl border border-line-strong bg-modalDark p-3 shadow-2xl space-y-2.5"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-semibold text-gray-300">{t('workout.restPopoverTitle')}</span>
        <span class="tabular-nums text-base font-extrabold text-ink">{fmtMMSS(restSec)}</span>
      </div>

      <div class="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          class="btn min-h-[44px] sm:min-h-[36px] text-xs font-bold tabular-nums"
          aria-label={t('workout.restSub15Aria')}
          onClick={() => onChangeRest(clamp(restSec - 15))}
        >
          −15s
        </button>
        <button
          type="button"
          class="btn min-h-[44px] sm:min-h-[36px] text-xs font-bold tabular-nums"
          aria-label={t('workout.restAdd15Aria')}
          onClick={() => onChangeRest(clamp(restSec + 15))}
        >
          +15s
        </button>
      </div>

      <div class="grid grid-cols-4 gap-1">
        {PRESETS.map((preset) => {
          const isActive = restSec === preset;
          return (
            <button
              key={preset}
              ref={isActive ? activePresetRef : undefined}
              type="button"
              aria-pressed={isActive ? 'true' : 'false'}
              class={`min-h-[44px] sm:min-h-[34px] rounded-lg border text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${isActive ? 'border-electricBlue bg-electricBlue/20 text-accent-text' : 'border-line text-gray-300 hover:border-line-strong hover:text-ink'}`}
              onClick={() => onChangeRest(preset)}
            >
              {fmtMMSS(preset)}
            </button>
          );
        })}
      </div>

      <div class="space-y-1.5 pt-0.5">
        <button
          type="button"
          class="btn-primary w-full min-h-[44px] sm:min-h-[38px] text-xs font-bold"
          onClick={() => {
            onStartRest(restSec);
            onClose();
          }}
        >
          <Icon name="play" className="h-3.5 w-3.5" /> {t('workout.restStartNow')}
        </button>
        {showSaveRoutine && (
          <button
            type="button"
            class="btn w-full min-h-[44px] sm:min-h-[36px] text-xs font-semibold"
            onClick={() => {
              onSaveToRoutine?.(restSec);
              onClose();
            }}
          >
            <Icon name="save" className="h-3.5 w-3.5" /> {t('workout.restSaveRoutine')}
          </button>
        )}
      </div>
    </div>
  );
}
