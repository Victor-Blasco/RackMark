import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { formatSetValue } from '../../lib/analysis';
import type { SetKind, SetRec } from '../../types';
import { fmtMMSS } from '../../ui/restAudio';
import { r1 } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { StepperInput } from '../common/StepperInput';
import { SwipeRevealRow } from '../common/SwipeRevealRow';
import { SetTypePopover } from './SetTypePopover';

interface SetRowProps {
  /** Índice base 0 de la serie dentro del ejercicio. */
  setIndex: number;
  /** Etiqueta de tipo y numeración visible (`S1`, `W`, `F2`, `↳D1`). */
  tagLabel: string;
  /** Índice de la siguiente drop en caso de encadenar desde una fila `D`. */
  nextDropNum: number;
  /** Indica si la serie puede eliminarse. */
  canDelete: boolean;
  /** Datos de la serie actual. */
  set: SetRec;
  /** Marca de la misma serie en la sesión anterior, si existe. */
  prevSet?: SetRec;
  /** Descanso objetivo del ejercicio en segundos. */
  targetRestSec: number;
  /** Incremento en kg aplicado por los botones `−` y `+` de peso (`2.5` por defecto). */
  weightStep?: number;
  /** Indica si la serie se mide en segundos en lugar de repeticiones. */
  isTimed?: boolean;
  /** Muestra los campos secundarios de RIR y descanso real. */
  showDetails: boolean;
  /** Ajusta el peso sumando o restando un delta. */
  onStepWeight: (delta: number) => void;
  /** Actualiza el peso al escribir o confirmar al perder foco. */
  onWeightChange: (raw: string, finalize: boolean) => void;
  /** Ajusta las repeticiones sumando o restando un delta. */
  onStepReps: (delta: number) => void;
  /** Actualiza las repeticiones al escribir o confirmar al perder foco. */
  onRepsChange: (raw: string, finalize: boolean) => void;
  /** Alterna el estado completado de la serie. */
  onToggleDone: () => void;
  /** Actualiza el valor de RIR de la serie. */
  onRirChange: (raw: string) => void;
  /** Actualiza el descanso real en segundos de la serie. */
  onRestChange: (raw: string) => void;
  /** Cambia el tipo de serie (`S`, `W`, `F`). */
  onSelectKind: (kind: SetKind) => void;
  /** Añade una subserie drop inmediatamente debajo. */
  onAddDrop: () => void;
  /** Elimina la subserie drop actual. */
  onRemoveDrop: () => void;
}

const STEP_BTN =
  'flex min-h-[48px] sm:min-h-[44px] w-8 min-[390px]:w-9 sm:w-10 shrink-0 items-center justify-center border border-white/15 bg-white/5 text-base font-bold text-gray-200 hover:border-electricBlue active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';
const EXTRA_INP =
  'min-h-[44px] sm:min-h-0 rounded-lg border border-white/15 bg-transparent py-1.5 sm:py-1 text-center text-base sm:text-sm font-semibold tabular-nums text-white focus:border-electricBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/**
 * Fila interactiva compacta de una serie individual en `En vivo` (altura primaria `>= 48px`)
 * con `RIR` y `Desc. real` desplegables bajo demanda.
 */
export function SetRow({
  setIndex,
  tagLabel,
  nextDropNum,
  canDelete,
  set: s,
  prevSet,
  targetRestSec,
  weightStep = 2.5,
  isTimed = false,
  showDetails,
  onStepWeight,
  onWeightChange,
  onStepReps,
  onRepsChange,
  onToggleDone,
  onRirChange,
  onRestChange,
  onSelectKind,
  onAddDrop,
  onRemoveDrop,
}: SetRowProps) {
  const n = setIndex + 1;
  const kind: SetKind = s.kind ?? 'S';
  const [open, setOpen] = useState(false);
  const [swStart, setSwStart] = useState<number | null>(null);
  const [swSec, setSwSec] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const repsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (swStart == null) return;
    const tick = () => setSwSec(Math.max(0, Math.floor((Date.now() - swStart) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [swStart]);

  useEffect(() => {
    if (!isTimed && swStart != null) {
      setSwStart(null);
      setSwSec(0);
    }
  }, [isTimed, swStart]);

  const toggleStopwatch = () => {
    if (swStart == null) {
      setSwSec(0);
      setSwStart(Date.now());
      return;
    }
    const elapsed = Math.max(1, Math.round((Date.now() - swStart) / 1000));
    setSwStart(null);
    setSwSec(0);
    onRepsChange(String(elapsed), true);
  };
  const tagCls = kind === 'W'
    ? 'border-amberGold/50 text-amberGold bg-amberGold/10'
    : kind === 'D'
      ? 'border-electricBlue/50 text-blue-300 bg-electricBlue/10'
      : kind === 'F'
        ? 'border-coralRed/50 text-rose-300 bg-coralRed/10'
        : s.done
          ? 'border-emeraldGreen/50 text-emerald-300'
          : 'border-white/15 text-gray-300';

  return (
    <SwipeRevealRow
      enabled={canDelete && !open}
      panelLabel={t('workout.setActionsAria', { n })}
      actions={[
        {
          id: 'delete',
          label: t('common.delete'),
          ariaLabel: t('workout.deleteSetAria', { n }),
          icon: 'trash',
          tone: 'danger',
          onAction: onRemoveDrop,
        },
      ]}
      contentClass={`relative py-2 transition-colors ${kind === 'D' ? 'pl-2.5 border-l-2 border-electricBlue/70' : kind === 'W' ? 'pl-2 border-l-2 border-amberGold/50' : ''} ${s.done ? 'bg-emeraldGreen/10 px-1' : ''}`}
    >
      {prevSet && prevSet.r > 0 && (
        <div class="mb-1 flex items-center justify-between px-0.5 text-[11px] text-gray-400 tabular-nums">
          <span>
            {t('workout.prevShort')} {prevSet.kind && prevSet.kind !== 'S' ? `${prevSet.kind} ` : ''}
            {formatSetValue(prevSet.w, prevSet.r, isTimed, r1)}
          </span>
        </div>
      )}
      <div class="flex items-center gap-1">
        <div class="shrink-0">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open ? 'true' : 'false'}
            aria-label={t('workout.setTagAria', { n, tag: tagLabel, done: s.done ? t('workout.doneSuffix') : '' })}
            class={`flex min-h-[48px] sm:min-h-[44px] min-w-[44px] w-11 px-1 items-center justify-center rounded-lg border text-[11px] font-extrabold tabular-nums transition-colors hover:border-electricBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${tagCls}`}
            onClick={() => setOpen((v) => !v)}
          >
            {tagLabel}
          </button>
          {open && (
            <SetTypePopover
              open={open}
              triggerRef={triggerRef}
              onClose={() => setOpen(false)}
              kind={kind}
              nextDropNum={nextDropNum}
              onSelectKind={(k) => { setOpen(false); onSelectKind(k); }}
              onAddDrop={() => { setOpen(false); onAddDrop(); }}
              onRemoveDrop={canDelete ? () => { setOpen(false); onRemoveDrop(); } : undefined}
            />
          )}
        </div>

        <StepperInput
          label={t('workout.weightKgLabel')}
          labelClass="sr-only"
          wrapClass="flex-[1.4] min-w-0"
          name={`set-${n}-weight`}
          value={s.w}
          step="0.5"
          inputMode="decimal"
          inputAria={t('workout.weightKgAria', { n })}
          delta={weightStep}
          decAria={t('workout.decWeightAria', { n, step: r1(weightStep) })}
          incAria={t('workout.incWeightAria', { n, step: r1(weightStep) })}
          btnClass={STEP_BTN}
          inputClass="inp-stepper border-white/15 bg-transparent min-h-[48px] sm:min-h-[44px] min-w-[54px] px-0.5"
          enterKeyHint="next"
          onEnterKey={() => repsInputRef.current?.focus()}
          onStep={onStepWeight}
          onInputValue={(raw) => onWeightChange(raw, false)}
          onBlurValue={(raw) => onWeightChange(raw, true)}
        />

        <StepperInput
          label={isTimed ? t('workout.secLabel') : t('workout.repsLabel')}
          labelClass="sr-only"
          wrapClass="flex-[0.9] min-w-0"
          name={`set-${n}-reps`}
          value={s.r}
          step={isTimed ? '5' : '1'}
          inputMode="numeric"
          inputAria={isTimed ? t('workout.secAria', { n }) : t('workout.repsAria', { n })}
          delta={isTimed ? 5 : 1}
          decAria={isTimed ? t('workout.decSecAria', { n }) : t('workout.decRepsAria', { n })}
          incAria={isTimed ? t('workout.incSecAria', { n }) : t('workout.incRepsAria', { n })}
          btnClass={STEP_BTN}
          inputClass="inp-stepper border-white/15 bg-transparent min-h-[48px] sm:min-h-[44px] min-w-[30px] sm:min-w-[36px] px-0 sm:px-0.5"
          inputRef={repsInputRef}
          enterKeyHint="done"
          onEnterKey={() => { if (!s.done) onToggleDone(); }}
          onStep={onStepReps}
          onInputValue={(raw) => onRepsChange(raw, false)}
          onBlurValue={(raw) => onRepsChange(raw, true)}
        />

        <button
          type="button"
          aria-pressed={s.done ? 'true' : 'false'}
          aria-label={s.done ? t('workout.unmarkSetAria', { n }) : t('workout.markSetAria', { n })}
          class={`flex min-h-[48px] min-w-[44px] min-[410px]:min-w-[48px] sm:min-h-[44px] sm:min-w-[80px] sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-xl border text-xs font-bold transition-colors active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${s.done ? 'set-confirm-pulse border-emeraldGreen bg-emeraldGreen text-gray-950' : 'border-white/15 bg-white/5 text-gray-200 hover:border-emeraldGreen/60'}`}
          style={{ touchAction: 'manipulation' }}
          onClick={onToggleDone}
        >
          <span key={s.done ? 'done' : 'todo'} class="state-swap-in inline-flex items-center gap-1">
            <Icon name="check" className="h-4 w-4" />
            <span class="hidden sm:inline">{s.done ? t('workout.setDone') : t('workout.setReady')}</span>
          </span>
        </button>
      </div>

      {isTimed && (
        <div class="mt-1.5 flex items-center justify-end">
          <button
            type="button"
            aria-label={swStart != null ? t('workout.stopwatchStopAria', { n }) : t('workout.stopwatchStartAria', { n })}
            style={{ touchAction: 'manipulation' }}
            class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs tabular-nums transition-colors active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${swStart != null ? 'border-electricBlue bg-electricBlue/20 font-bold text-blue-200' : 'border-white/15 bg-white/5 font-semibold text-gray-300 hover:border-electricBlue hover:text-white'}`}
            onClick={toggleStopwatch}
          >
            <Icon name="timer" className="h-3.5 w-3.5 shrink-0" />
            <span>
              {swStart != null
                ? `${fmtMMSS(swSec)} · ${t('workout.stopwatchStopTitle')}`
                : t('workout.stopwatchStartTitle')}
            </span>
          </button>
        </div>
      )}

      <Collapsible open={showDetails} keepMounted>
        <div class="flex flex-wrap items-center gap-4 pl-6 pt-2 pb-0.5 text-xs text-gray-400">
          <label class="inline-flex items-center gap-1.5">
            <span title={t('workout.rirTitle')}>RIR</span>
            <input
              name={`set-${n}-rir`}
              autoComplete="off"
              class={`${EXTRA_INP} w-12`}
              type="number"
              step="1"
              min="0"
              max="10"
              inputMode="numeric"
              enterKeyHint="done"
              value={s.rir ?? ''}
              placeholder="—"
              aria-label={t('workout.rirAria', { n })}
              onInput={(e) => onRirChange(e.currentTarget.value)}
            />
          </label>
          <label class="inline-flex items-center gap-1.5">
            <span title={t('workout.restRealTitle')}>{t('workout.restRealLabel')}</span>
            <input
              name={`set-${n}-rest`}
              autoComplete="off"
              class={`${EXTRA_INP} w-16`}
              type="number"
              step="5"
              min="0"
              max="1800"
              inputMode="numeric"
              enterKeyHint="done"
              value={s.restSec ?? ''}
              placeholder={String(targetRestSec)}
              aria-label={t('workout.restSecAria', { n })}
              onInput={(e) => onRestChange(e.currentTarget.value)}
            />
            <span>s</span>
          </label>
        </div>
      </Collapsible>
    </SwipeRevealRow>
  );
}
