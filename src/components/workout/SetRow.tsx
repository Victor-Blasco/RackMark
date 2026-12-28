import { useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { formatSetValue } from '../../lib/analysis';
import type { SetPrKind } from '../../store/sessionProgress';
import type { SetKind, SetRec } from '../../types';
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
  /** Destaca la primera serie pendiente en `En vivo`. */
  isActive?: boolean;
  /** Tipo de récord personal batido por esta serie completada. */
  prKind?: SetPrKind | null;
  /** Descanso objetivo del ejercicio en segundos. */
  targetRestSec: number;
  /** Incremento en kg aplicado por los botones `−` y `+` de peso (`2.5` por defecto). */
  weightStep?: number;
  /** Indica si la serie se mide en segundos en lugar de repeticiones. */
  isTimed?: boolean;
  /** Muestra los campos secundarios de RIR y descanso real. */
  showDetails: boolean;
  /** Muestra los campos desplegables Izquierda / Derecha para ejercicios unilaterales. */
  showSides?: boolean;
  /** Ajusta el peso sumando o restando un delta. */
  onStepWeight: (delta: number) => void;
  /** Actualiza el peso al escribir o confirmar al perder foco. */
  onWeightChange: (raw: string, finalize: boolean) => void;
  /** Ajusta las repeticiones sumando o restando un delta. */
  onStepReps: (delta: number) => void;
  /** Actualiza las repeticiones al escribir o confirmar al perder foco. */
  onRepsChange: (raw: string, finalize: boolean) => void;
  /** Actualiza el desglose opcional por lado (`rL` / `rR`). */
  onSideRepsChange?: (side: 'rL' | 'rR', raw: string) => void;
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
  'flex min-h-[48px] sm:min-h-[44px] w-8 min-[430px]:w-9 sm:w-10 shrink-0 items-center justify-center border border-line-strong bg-subtle text-base font-bold text-gray-200 hover:border-electricBlue active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';
const EXTRA_INP =
  'min-h-[44px] sm:min-h-0 rounded-lg border border-line-strong bg-transparent py-1.5 sm:py-1 text-center text-base sm:text-sm font-semibold tabular-nums text-ink focus:border-electricBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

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
  isActive = false,
  prKind = null,
  targetRestSec,
  weightStep = 2.5,
  isTimed = false,
  showDetails,
  showSides = false,
  onStepWeight,
  onWeightChange,
  onStepReps,
  onRepsChange,
  onSideRepsChange,
  onToggleDone,
  onRirChange,
  onRestChange,
  onSelectKind,
  onAddDrop,
  onRemoveDrop,
}: SetRowProps) {
  const n = setIndex + 1;
  const kind: SetKind = s.kind ?? 'S';
  const activePending = Boolean(isActive && !s.done);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const repsInputRef = useRef<HTMLInputElement>(null);
  const prLabel = prKind === 'weight'
    ? t('workout.prBadgeWeight')
    : prKind === 'e1rm'
      ? t('workout.prBadgeE1rm')
      : prKind === 'reps'
        ? t('workout.prBadgeReps')
        : prKind === 'time'
          ? t('workout.prBadgeTime')
          : null;
  const tagCls = kind === 'W'
    ? 'border-amberGold/50 text-warning bg-amberGold/10'
    : kind === 'D'
      ? 'border-electricBlue/50 text-accent-text bg-electricBlue/10'
      : kind === 'F'
        ? 'border-intensity/50 text-intensity-text bg-intensity/10'
        : s.done
          ? 'border-emeraldGreen/50 text-positive'
          : activePending
            ? 'border-electricBlue/60 bg-electricBlue/10 text-accent-text'
            : 'border-line-strong text-gray-300';
  const rowBorderCls = kind === 'D'
    ? `pl-3 border-l-2 ${activePending ? 'border-electricBlue' : 'border-electricBlue/70'}`
    : kind === 'W'
      ? `pl-2 border-l-2 ${activePending ? 'border-amberGold' : 'border-amberGold/50'}`
      : 'pl-2';
  const okBtnCls = s.done
    ? 'set-confirm-pulse border-emeraldGreen bg-emeraldGreen text-ink-dark'
    : activePending
      ? 'border-electricBlue/70 bg-electricBlue/15 text-accent-text hover:bg-electricBlue/25'
      : 'border-line-strong bg-subtle text-gray-200 hover:border-emeraldGreen/60';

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
      contentClass={`relative py-2 transition-colors ${rowBorderCls}`}
    >
      {s.done && kind !== 'W' && kind !== 'D' && (
        <span aria-hidden="true" class="pointer-events-none absolute left-0 top-2 bottom-2 w-1 rounded-full bg-emeraldGreen" />
      )}
      {activePending && kind !== 'W' && kind !== 'D' && (
        <span aria-hidden="true" class="pointer-events-none absolute left-0 top-2 bottom-2 w-1 rounded-full bg-electricBlue" />
      )}
      {((prevSet && prevSet.r > 0) || prLabel) && (
        <div class="mb-1 flex items-center justify-between gap-2 px-0 text-[11px] text-gray-400 tabular-nums">
          <span>
            {prevSet && prevSet.r > 0 && (
              <>
                {t('workout.prevShort')} {prevSet.kind && prevSet.kind !== 'S' ? `${prevSet.kind} ` : ''}
                {formatSetValue(prevSet.w, prevSet.r, isTimed, r1, { rL: prevSet.rL, rR: prevSet.rR })}
              </>
            )}
          </span>
          {prKind && prLabel && (
            <span
              data-pr-kind={prKind}
              class="state-swap-in inline-flex shrink-0 items-center gap-1 rounded bg-emeraldGreen/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-positive"
            >
              <Icon name="trendUp" className="h-3 w-3" />
              {prLabel}
            </span>
          )}
        </div>
      )}
      <div class="flex items-center gap-2" data-active-set={activePending ? 'true' : undefined}>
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
          wrapClass={`flex-[1.35] min-w-0 transition-opacity ${s.done ? 'opacity-75' : ''}`}
          name={`set-${n}-weight`}
          value={s.w}
          step="0.5"
          inputMode="decimal"
          inputAria={t('workout.weightKgAria', { n })}
          delta={weightStep}
          decAria={t('workout.decWeightAria', { n, step: r1(weightStep) })}
          incAria={t('workout.incWeightAria', { n, step: r1(weightStep) })}
          btnClass={STEP_BTN}
          inputClass="inp-stepper border-line-strong bg-transparent min-h-[48px] sm:min-h-[44px] min-w-[54px] px-0.5"
          enterKeyHint="next"
          onEnterKey={() => repsInputRef.current?.focus()}
          onStep={onStepWeight}
          onInputValue={(raw) => onWeightChange(raw, false)}
          onBlurValue={(raw) => onWeightChange(raw, true)}
        />

        <StepperInput
          label={isTimed ? t('workout.secLabel') : t('workout.repsLabel')}
          labelClass="sr-only"
          wrapClass={`flex-[0.95] min-w-0 transition-opacity ${s.done ? 'opacity-75' : ''}`}
          name={`set-${n}-reps`}
          value={s.r}
          step={isTimed ? '5' : '1'}
          inputMode="numeric"
          inputAria={isTimed ? t('workout.secAria', { n }) : t('workout.repsAria', { n })}
          delta={isTimed ? 5 : 1}
          decAria={isTimed ? t('workout.decSecAria', { n }) : t('workout.decRepsAria', { n })}
          incAria={isTimed ? t('workout.incSecAria', { n }) : t('workout.incRepsAria', { n })}
          btnClass={STEP_BTN}
          inputClass="inp-stepper border-line-strong bg-transparent min-h-[48px] sm:min-h-[44px] min-w-[30px] sm:min-w-[36px] px-0 sm:px-0.5"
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
          aria-current={activePending ? 'step' : undefined}
          aria-label={s.done ? t('workout.unmarkSetAria', { n }) : t('workout.markSetAria', { n })}
          class={`flex min-h-[48px] min-w-[44px] min-[410px]:min-w-[48px] sm:min-h-[44px] sm:min-w-[80px] sm:px-2.5 shrink-0 items-center justify-center gap-1 rounded-xl border text-xs font-bold transition-colors active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${okBtnCls}`}
          style={{ touchAction: 'manipulation' }}
          onClick={onToggleDone}
        >
          <span key={s.done ? 'done' : 'todo'} class="state-swap-in inline-flex items-center gap-1">
            <Icon name="check" className="h-4 w-4" />
            <span class="hidden sm:inline">{s.done ? t('workout.setDone') : t('workout.setReady')}</span>
          </span>
        </button>
      </div>

      {onSideRepsChange && (
        <Collapsible open={showSides} keepMounted>
          <div class="flex flex-wrap items-center gap-4 pl-6 pt-2 pb-1 text-xs text-gray-400">
            <label class="inline-flex items-center gap-2">
              <span>{t('workout.sideLeftShort')}</span>
              <input
                name={`set-${n}-left`}
                autoComplete="off"
                class={`${EXTRA_INP} w-14`}
                type="number"
                step="1"
                min="0"
                max={isTimed ? 3600 : 200}
                inputMode="numeric"
                enterKeyHint="next"
                value={s.rL ?? ''}
                placeholder={String(s.r || '')}
                aria-label={t('workout.sideLeftAria', { n })}
                onInput={(e) => onSideRepsChange('rL', e.currentTarget.value)}
              />
              {isTimed && <span>s</span>}
            </label>
            <label class="inline-flex items-center gap-2">
              <span>{t('workout.sideRightShort')}</span>
              <input
                name={`set-${n}-right`}
                autoComplete="off"
                class={`${EXTRA_INP} w-14`}
                type="number"
                step="1"
                min="0"
                max={isTimed ? 3600 : 200}
                inputMode="numeric"
                enterKeyHint="done"
                value={s.rR ?? ''}
                placeholder={String(s.r || '')}
                aria-label={t('workout.sideRightAria', { n })}
                onInput={(e) => onSideRepsChange('rR', e.currentTarget.value)}
              />
              {isTimed && <span>s</span>}
            </label>
          </div>
        </Collapsible>
      )}

      <Collapsible open={showDetails} keepMounted>
        <div class="flex flex-wrap items-center gap-4 pl-6 pt-2 pb-1 text-xs text-gray-400">
          <label class="inline-flex items-center gap-2">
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
          <label class="inline-flex items-center gap-2">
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
