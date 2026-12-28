import { useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import type { RoutineSetSpec, SetKind } from '../../types';
import { Icon } from '../common/Icon';
import { SetTypePopover } from '../workout/SetTypePopover';

interface RoutineSetPlanRowProps {
  /** Índice base 0 de la serie dentro de la lista. */
  index: number;
  /** Etiqueta numerada visible en el chip (`W`, `S1`, `F2`, `↳D1`). */
  tagLabel: string;
  /** Número siguiente en caso de encadenar otra bajada `↳D`. */
  nextDropNum: number;
  /** Especificación actual de esta serie. */
  spec: RoutineSetSpec;
  /** Indica si el objetivo general está en modo rango (`true`) o reps fijas (`false`). */
  rangeMode: boolean;
  /** Valor de referencia heredado para el mínimo (o único) campo de reps. */
  defaultReps: number;
  /** Valor de referencia heredado para el máximo en modo rango. */
  defaultRepsMax?: number;
  /** Indica si la serie se mide por tiempo (segundos, máx. 600). */
  isTimed?: boolean;
  /** Indica si se puede eliminar esta serie. */
  canDelete: boolean;
  /** Indica si se pueden añadir más series (`< 20`). */
  canAddDrop: boolean;
  /** Cambia el tipo de serie (`S`, `W`, `F`). */
  onChangeKind: (kind: SetKind) => void;
  /** Añade una subserie descendente (`↳ D`) inmediatamente debajo de esta fila. */
  onAddDrop: () => void;
  /** Actualiza el override de reps (fijas o min/max) para esta serie. */
  onChangeReps: (reps?: number, repsMax?: number) => void;
  /** Elimina esta serie de la lista. */
  onDelete: () => void;
}

const KIND_BADGE: Record<SetKind, string> = {
  S: 'border-line-strong text-gray-200 bg-subtle',
  W: 'border-amberGold/50 text-warning bg-amberGold/10',
  F: 'border-intensity/50 text-intensity-text bg-intensity/10',
  D: 'border-electricBlue/50 text-accent-text bg-electricBlue/10',
};

const INP_CLS =
  'inp min-h-[44px] sm:min-h-[34px] w-12 px-1 py-0 text-center text-base sm:text-sm font-bold tabular-nums';

/**
 * Fila plana de una serie planificada dentro de `<RoutineExerciseModal />`,
 * reutilizando `<SetTypePopover />` para cambiar `S/W/F` o encadenar subseries `↳ D`.
 */
export function RoutineSetPlanRow({
  index,
  tagLabel,
  nextDropNum,
  spec,
  rangeMode,
  defaultReps,
  defaultRepsMax,
  isTimed = false,
  canDelete,
  canAddDrop,
  onChangeKind,
  onAddDrop,
  onChangeReps,
  onDelete,
}: RoutineSetPlanRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const kindShort: Record<SetKind, string> = {
    S: t('modal.reKindS'),
    W: t('modal.reKindW'),
    F: t('modal.reKindF'),
    D: t('modal.reKindD'),
  };

  const maxBound = isTimed ? 600 : 100;
  const parseOptInt = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const n = parseInt(trimmed, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(maxBound, n) : undefined;
  };

  const rowIndentCls = spec.kind === 'D'
    ? 'pl-2.5 border-l-2 border-electricBlue/70'
    : spec.kind === 'W'
      ? 'pl-2 border-l-2 border-amberGold/50'
      : '';

  return (
    <div class={`flex items-center justify-between gap-2 py-2 ${rowIndentCls}`}>
      <div class="flex min-w-0 items-center gap-2">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen ? 'true' : 'false'}
          aria-label={t('modal.reRowKindAria', { n: index + 1, kind: kindShort[spec.kind], tag: tagLabel })}
          class={`flex min-h-[44px] sm:min-h-[34px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border px-1.5 text-xs font-extrabold tabular-nums transition-colors hover:border-electricBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${KIND_BADGE[spec.kind]}`}
          onClick={() => setMenuOpen((o) => !o)}
        >
          {tagLabel}
        </button>
        <span class={`truncate text-xs font-semibold ${spec.kind === 'D' ? 'text-accent-text' : 'text-gray-300'}`}>
          {kindShort[spec.kind]}
        </span>
        {menuOpen && (
          <SetTypePopover
            open={menuOpen}
            triggerRef={triggerRef}
            onClose={() => setMenuOpen(false)}
            kind={spec.kind}
            nextDropNum={nextDropNum}
            onSelectKind={(nextKind) => {
              onChangeKind(nextKind);
              setMenuOpen(false);
              requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
            }}
            onAddDrop={() => {
              if (canAddDrop) onAddDrop();
              setMenuOpen(false);
              requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
            }}
            onRemoveDrop={canDelete ? () => {
              onDelete();
              setMenuOpen(false);
            } : undefined}
          />
        )}
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <input
          type="number"
          min="1"
          max={maxBound}
          inputMode="numeric"
          placeholder={String(defaultReps)}
          aria-label={
            isTimed
              ? t('workout.secAria', { n: index + 1 })
              : (rangeMode ? t('modal.reRowMinRepsAria', { n: index + 1 }) : t('modal.reRowRepsAria', { n: index + 1 }))
          }
          class={INP_CLS}
          value={spec.reps != null ? String(spec.reps) : ''}
          onInput={(e) => {
            const nextMin = parseOptInt(e.currentTarget.value);
            onChangeReps(nextMin, nextMin != null ? spec.repsMax : undefined);
          }}
        />
        {rangeMode && (
          <>
            <span class="text-xs text-gray-400" aria-hidden="true">–</span>
            <input
              type="number"
              min="1"
              max={maxBound}
              inputMode="numeric"
              placeholder={String(defaultRepsMax ?? defaultReps)}
              aria-label={isTimed ? t('modal.reSecRangeLabel') : t('modal.reRowMaxRepsAria', { n: index + 1 })}
              class={INP_CLS}
              value={spec.repsMax != null ? String(spec.repsMax) : ''}
              onInput={(e) => {
                const nextMax = parseOptInt(e.currentTarget.value);
                onChangeReps(spec.reps ?? (nextMax != null ? defaultReps : undefined), nextMax);
              }}
            />
          </>
        )}
        <button
          type="button"
          disabled={!canDelete}
          aria-label={t('modal.reRowDeleteAria', { n: index + 1 })}
          class="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] items-center justify-center rounded-lg text-gray-400 hover:bg-coralRed/10 hover:text-danger disabled:opacity-25 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={onDelete}
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
