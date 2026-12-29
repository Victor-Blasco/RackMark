import { useEffect, useRef, useState } from 'preact/hooks';
import { t, tDayName, tPlural } from '../../i18n';
import { expandSetPlan, normalizeRoutineEx } from '../../lib/routineTarget';
import type { DayName, RoutineEx, RoutineSetSpec } from '../../types';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';
import { SegmentedControl } from '../common/SegmentedControl';
import { RoutineSetPlanRow } from './RoutineSetPlanRow';

interface RoutineExerciseModalProps {
  /** Rutina a la que pertenece el ejercicio. */
  day: DayName;
  /** Posición actual (base 0) del ejercicio dentro de la rutina. */
  rowIdx: number;
  /** Total de ejercicios en la rutina (para habilitar/deshabilitar Subir y Bajar). */
  totalRows: number;
  /** Configuración actual del ejercicio en la rutina. */
  exercise: RoutineEx;
  /** Indica si el ejercicio se mide por tiempo (segundos, máx. 600). */
  isTimed?: boolean;
  /** Guarda los cambios normalizados en la rutina. */
  onSave: (nextEx: RoutineEx) => void | Promise<void>;
  /** Desplaza el ejercicio arriba (`-1`) o abajo (`+1`) dentro de la rutina. */
  onMove: (dir: number) => void;
  /** Quita este ejercicio de la rutina y cierra el modal. */
  onDelete: () => void;
  /** Cierra el modal sin guardar cambios. */
  onClose: () => void;
}

function computeRowMeta(rows: RoutineSetSpec[]): { tagLabel: string; nextDropNum: number }[] {
  const totalWarm = rows.filter((s) => s.kind === 'W').length;
  let warmIdx = 0;
  return rows.map((s, si) => {
    let effIdx = 0;
    for (let j = 0; j <= si; j++) if (rows[j].kind !== 'W' && rows[j].kind !== 'D') effIdx++;
    let dropIdx = 0;
    for (let j = si; j >= 0 && rows[j].kind === 'D'; j--) dropIdx++;
    let tagLabel: string;
    if (s.kind === 'W') {
      warmIdx++;
      tagLabel = totalWarm > 1 ? `W${warmIdx}` : 'W';
    } else if (s.kind === 'D') {
      tagLabel = `↳D${dropIdx}`;
    } else {
      tagLabel = `${s.kind === 'F' ? 'F' : 'S'}${effIdx}`;
    }
    return { tagLabel, nextDropNum: dropIdx + 1 };
  });
}

/**
 * Modal unificado para editar un ejercicio dentro de una rutina:
 * objetivo de reps fijas o rango, descanso, series (`W/S/F/D`), reordenación y borrado.
 */
export function RoutineExerciseModal({
  day,
  rowIdx,
  totalRows,
  exercise,
  isTimed = false,
  onSave,
  onMove,
  onDelete,
  onClose,
}: RoutineExerciseModalProps) {
  const hasRange = exercise.repsMax != null && exercise.repsMax > exercise.reps;
  const [rangeMode, setRangeMode] = useState<'fixed' | 'range'>(hasRange ? 'range' : 'fixed');
  const [repsMinRaw, setRepsMinRaw] = useState(String(exercise.reps));
  const [repsMaxRaw, setRepsMaxRaw] = useState(String(exercise.repsMax ?? exercise.reps + 2));
  const [restMinRaw, setRestMinRaw] = useState(exercise.restSec != null ? String(Math.floor(exercise.restSec / 60)) : '');
  const [restRemRaw, setRestRemRaw] = useState(exercise.restSec != null ? String(exercise.restSec % 60).padStart(2, '0') : '');
  const nextRowKeyRef = useRef(1);
  const attachKeys = (specs: RoutineSetSpec[]) => specs.map((s) => ({ ...s, _key: nextRowKeyRef.current++ }));
  const [setRows, setSetRows] = useState<(RoutineSetSpec & { _key: number })[]>(() => attachKeys(expandSetPlan(exercise)));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const nextRange = exercise.repsMax != null && exercise.repsMax > exercise.reps;
    setRangeMode(nextRange ? 'range' : 'fixed');
    setRepsMinRaw(String(exercise.reps));
    setRepsMaxRaw(String(exercise.repsMax ?? exercise.reps + 2));
    setRestMinRaw(exercise.restSec != null ? String(Math.floor(exercise.restSec / 60)) : '');
    setRestRemRaw(exercise.restSec != null ? String(exercise.restSec % 60).padStart(2, '0') : '');
    setSetRows(attachKeys(expandSetPlan(exercise)));
    setError(null);
  }, [day, exercise]);

  const maxBound = isTimed ? 600 : 100;
  const parsedMin = Math.max(1, Math.min(maxBound, parseInt(repsMinRaw || '0', 10) || exercise.reps));
  const parsedMax = Math.max(1, Math.min(maxBound, parseInt(repsMaxRaw || '0', 10) || parsedMin + 2));
  const mainCount = setRows.filter((s) => s.kind === 'S' || s.kind === 'F').length;
  const warmCount = setRows.filter((s) => s.kind === 'W').length;
  const dropCount = setRows.filter((s) => s.kind === 'D').length;
  const rowMeta = computeRowMeta(setRows);

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    const minVal = parseInt(repsMinRaw, 10);
    if (!Number.isFinite(minVal) || minVal < 1 || minVal > maxBound) {
      setError(isTimed ? t('modal.reErrSec') : t('modal.reErrReps'));
      return;
    }
    let maxVal: number | undefined;
    if (rangeMode === 'range') {
      const rawMax = parseInt(repsMaxRaw, 10);
      if (!Number.isFinite(rawMax) || rawMax <= minVal || rawMax > maxBound) {
        setError(isTimed ? t('modal.reErrSecMax', { min: minVal }) : t('modal.reErrMax', { min: minVal }));
        return;
      }
      maxVal = rawMax;
    }
    if (mainCount < 1) {
      setError(t('modal.reErrMainSet'));
      return;
    }
    const hasRest = restMinRaw.trim() !== '' || restRemRaw.trim() !== '';
    const rm = Math.max(0, Math.min(15, parseInt(restMinRaw || '0', 10) || 0));
    const rs = Math.max(0, Math.min(59, parseInt(restRemRaw || '0', 10) || 0));
    const restTotal = rm * 60 + rs;
    if (hasRest && restTotal > 0 && restTotal < 15) {
      setError(t('modal.reErrRest'));
      return;
    }

    const next = normalizeRoutineEx({
      name: exercise.name,
      sets: mainCount,
      reps: minVal,
      ...(maxVal != null ? { repsMax: maxVal } : {}),
      ...(hasRest && restTotal >= 15 ? { restSec: restTotal } : {}),
      setPlan: setRows.map(({ _key, ...spec }) => spec),
    });
    void onSave(next);
  };

  return (
    <ModalShell
      id="rx-modal"
      labelledBy="rxModalTitle"
      scrollInside={false}
      panelClass="max-w-md border-line"
      onClose={onClose}
    >
      <form id="f-routine-exercise" class="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
        <div class="flex items-start justify-between gap-2 border-b border-line px-5 py-4">
          <div class="min-w-0">
            <p class="text-[11px] font-bold uppercase tracking-wider text-gray-400">{t('modal.reSubtitle', { day: tDayName(day), idx: rowIdx + 1, total: totalRows })}</p>
            <h2 id="rxModalTitle" class="mt-0.5 truncate text-base font-extrabold text-ink">{exercise.name}</h2>
          </div>
          <button type="button" aria-label={t('modal.closeAria')} class="icon-btn shrink-0" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div class="shrink-0 border-b border-line px-5 py-2.5">
            <p role="alert" class="rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2 text-xs font-medium text-danger">
              {error}
            </p>
          </div>
        )}

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-5">

          <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="lbl mb-0">{t('modal.reTargetLabel')}</span>
              <SegmentedControl
                role="radiogroup"
                variant="subtle"
                ariaLabel={t('modal.reModeAria')}
                options={[
                  { id: 'fixed', label: t('modal.reFixed') },
                  { id: 'range', label: t('modal.reRange') },
                ]}
                value={rangeMode}
                onChange={(val) => {
                  setRangeMode(val);
                  setError(null);
                  if (val === 'range' && parsedMax <= parsedMin) {
                    setRepsMaxRaw(String(Math.min(maxBound, parsedMin + 2)));
                  }
                }}
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <span class="lbl">
                  {isTimed
                    ? (rangeMode === 'range' ? t('modal.reSecRangeLabel') : t('modal.reSecLabel'))
                    : (rangeMode === 'range' ? t('modal.reRangeLabel') : t('modal.reRepsLabel'))}
                </span>
                <div class="flex items-center gap-1.5">
                  <input
                    id="rxRepsMin"
                    type="number"
                    min="1"
                    max={maxBound}
                    inputMode="numeric"
                    aria-label={
                      isTimed
                        ? (rangeMode === 'range' ? t('modal.reSecRangeLabel') : t('modal.reSecLabel'))
                        : (rangeMode === 'range' ? t('modal.reMinRepsAria') : t('modal.reRepsAria'))
                    }
                    class="inp min-h-[44px] sm:min-h-[38px] text-center font-bold tabular-nums text-base sm:text-sm"
                    value={repsMinRaw}
                    onInput={(e) => { setRepsMinRaw(e.currentTarget.value); setError(null); }}
                  />
                  {rangeMode === 'range' && (
                    <>
                      <span class="text-sm text-gray-400" aria-hidden="true">–</span>
                      <input
                        id="rxRepsMax"
                        type="number"
                        min="2"
                        max={maxBound}
                        inputMode="numeric"
                        aria-label={isTimed ? t('modal.reSecRangeLabel') : t('modal.reMaxRepsAria')}
                        class="inp min-h-[44px] sm:min-h-[38px] text-center font-bold tabular-nums text-base sm:text-sm"
                        value={repsMaxRaw}
                        onInput={(e) => { setRepsMaxRaw(e.currentTarget.value); setError(null); }}
                      />
                    </>
                  )}
                </div>
              </div>

              <div>
                <span class="lbl">{t('modal.reRestLabel')}</span>
                <div class="flex items-center gap-1">
                  <input
                    type="number"
                    min="0"
                    max="15"
                    inputMode="numeric"
                    placeholder="1"
                    aria-label={t('modal.reRestMinAria')}
                    class="inp min-h-[44px] sm:min-h-[38px] text-center font-semibold tabular-nums text-base sm:text-sm"
                    value={restMinRaw}
                    onInput={(e) => { setRestMinRaw(e.currentTarget.value); setError(null); }}
                  />
                  <span class="text-sm font-bold text-gray-400" aria-hidden="true">:</span>
                  <input
                    type="number"
                    min="0"
                    max="59"
                    step="5"
                    inputMode="numeric"
                    placeholder="30"
                    aria-label={t('modal.reRestSecAria')}
                    class="inp min-h-[44px] sm:min-h-[38px] text-center font-semibold tabular-nums text-base sm:text-sm"
                    value={restRemRaw}
                    onInput={(e) => { setRestRemRaw(e.currentTarget.value); setError(null); }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div class="border-t border-line pt-4 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-xs font-bold uppercase tracking-wider text-gray-400">{t('modal.reSetsTitle', { n: setRows.length })}</h3>
                <p class="text-[11px] text-gray-400 tabular-nums">
                  {tPlural('modal.reMain', mainCount)}
                  {warmCount > 0 ? t('modal.reWarm', { n: warmCount }) : ''}
                  {dropCount > 0 ? tPlural('modal.reDrop', dropCount) : ''}
                </p>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-1.5">
                <button
                  type="button"
                  disabled={setRows.length >= 20}
                  class="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 rounded-xl border border-amberGold/40 bg-amberGold/10 px-2.5 text-xs font-semibold text-warning hover:bg-amberGold/20 disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onClick={() => {
                    setError(null);
                    setSetRows((prev) => {
                      if (prev.length >= 20) return prev;
                      let insertAt = 0;
                      while (insertAt < prev.length && prev[insertAt].kind === 'W') insertAt++;
                      const inserted: RoutineSetSpec & { _key: number } = { kind: 'W', _key: nextRowKeyRef.current++ };
                      return [...prev.slice(0, insertAt), inserted, ...prev.slice(insertAt)];
                    });
                  }}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" /> {t('modal.reAddWarmup')}
                </button>
                <button
                  type="button"
                  disabled={setRows.length >= 20}
                  class="btn-sm min-h-[44px] sm:min-h-[34px] disabled:opacity-35"
                  onClick={() => {
                    setError(null);
                    setSetRows((prev) => [...prev, { kind: 'S', _key: nextRowKeyRef.current++ }]);
                  }}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" /> {t('modal.reAddSet')}
                </button>
              </div>
            </div>

            <div class="divide-y divide-line border-y border-line">
              {setRows.map((spec, idx) => (
                <RoutineSetPlanRow
                  key={spec._key}
                  index={idx}
                  tagLabel={rowMeta[idx].tagLabel}
                  nextDropNum={rowMeta[idx].nextDropNum}
                  spec={spec}
                  rangeMode={rangeMode === 'range'}
                  defaultReps={parsedMin}
                  defaultRepsMax={rangeMode === 'range' && parsedMax > parsedMin ? parsedMax : undefined}
                  isTimed={isTimed}
                  canDelete={setRows.length > 1 && (spec.kind === 'W' || spec.kind === 'D' || mainCount > 1)}
                  canAddDrop={setRows.length < 20}
                  onChangeKind={(nextKind) => {
                    setError(null);
                    setSetRows((prev) => prev.map((row, i) => (i === idx ? { ...row, kind: nextKind } : row)));
                  }}
                  onAddDrop={() => {
                    setError(null);
                    setSetRows((prev) => {
                      if (prev.length >= 20) return prev;
                      const inserted = { kind: 'D' as const, _key: nextRowKeyRef.current++ };
                      return [...prev.slice(0, idx + 1), inserted, ...prev.slice(idx + 1)];
                    });
                  }}
                  onChangeReps={(reps, repsMax) => {
                    setError(null);
                    setSetRows((prev) => prev.map((row, i) => {
                      if (i !== idx) return row;
                      const base: RoutineSetSpec & { _key: number } = { kind: row.kind, _key: row._key };
                      if (reps != null) base.reps = reps;
                      if (repsMax != null) base.repsMax = repsMax;
                      return base;
                    }));
                  }}
                  onDelete={() => {
                    setError(null);
                    setSetRows((prev) => prev.filter((_, i) => i !== idx));
                  }}
                />
              ))}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                disabled={rowIdx === 0}
                aria-label={t('modal.reMoveUpAria', { name: exercise.name, day: tDayName(day) })}
                class="btn-sm min-h-[44px] sm:min-h-[34px] disabled:opacity-30"
                onClick={() => onMove(-1)}
              >
                <Icon name="caretUp" className="h-3.5 w-3.5" /> {t('modal.reMoveUp')}
              </button>
              <button
                type="button"
                disabled={rowIdx >= totalRows - 1}
                aria-label={t('modal.reMoveDownAria', { name: exercise.name, day: tDayName(day) })}
                class="btn-sm min-h-[44px] sm:min-h-[34px] disabled:opacity-30"
                onClick={() => onMove(1)}
              >
                <Icon name="caretDown" className="h-3.5 w-3.5" /> {t('modal.reMoveDown')}
              </button>
            </div>
            <button
              type="button"
              class="btn-danger btn-sm min-h-[44px] sm:min-h-[34px]"
              onClick={onDelete}
            >
              <Icon name="trash" className="h-3.5 w-3.5" /> {t('modal.reRemoveFrom', { day: tDayName(day) })}
            </button>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" class="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" class="btn-primary">
            <Icon name="save" className="h-4 w-4" /> {t('common.save')}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
