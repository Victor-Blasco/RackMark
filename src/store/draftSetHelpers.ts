import { t } from '../i18n';
import { isCountedSet } from '../lib/analysis';
import type { DayName, LogDraft, LogExDraft, SetRec } from '../types';
import { manualSessionId } from './exerciseCatalog';
import type { ConfirmModalOpts } from './types';

/** Comprueba si una serie tiene check marcado y al menos 1 repetición válida. */
export const isCompletedSet = (s: SetRec): boolean => Boolean(s.done && s.r > 0);

/**
 * Calcula series de calentamiento (`W`) escaladas al peso de trabajo y redondeadas
 * al incremento activo del ejercicio, sin duplicar pesos ni alcanzar la carga efectiva.
 *
 * @param workWeight - Peso de la primera serie de trabajo en kg.
 * @param weightStep - Incremento de carga en kg (`2.5` por defecto).
 * @returns Lista ordenada de series `W` listas para insertar arriba.
 */
export function buildWarmupSets(workWeight: number, weightStep = 2.5): SetRec[] {
  if (!Number.isFinite(workWeight) || workWeight <= 0) return [];
  const step = weightStep > 0 ? weightStep : 2.5;
  const ramp = workWeight >= 40
    ? [
        { pct: 0.5, r: 8 },
        { pct: 0.7, r: 5 },
        { pct: 0.85, r: 2 },
      ]
    : [
        { pct: 0.6, r: 8 },
        { pct: 0.8, r: 4 },
      ];
  const out: SetRec[] = [];
  const seen = new Set<number>();
  for (const item of ramp) {
    const raw = Math.round((workWeight * item.pct) / step) * step;
    const rounded = Math.round(raw * 100) / 100;
    if (rounded < step || rounded >= workWeight || seen.has(rounded)) continue;
    seen.add(rounded);
    out.push({ w: rounded, r: item.r, done: false, kind: 'W' });
  }
  return out;
}

/** Propaga el peso confirmado de una serie de trabajo a las siguientes series de trabajo pendientes a 0 kg. */
export function fillZeroPendingWorkSets(sets: SetRec[], fromIdx: number, weight: number): SetRec[] {
  const src = sets[fromIdx];
  if (!src || weight <= 0 || !isCountedSet(src)) return sets;
  let changed = false;
  const next = sets.map((s, i) => {
    if (i > fromIdx && !isCompletedSet(s) && isCountedSet(s) && s.w === 0) {
      changed = true;
      return { ...s, w: weight };
    }
    return s;
  });
  return changed ? next : sets;
}

/** Genera el siguiente identificador `ss-N` libre para agrupar superseries en una sesión. */
export function nextSupersetId(exercises: LogExDraft[]): string {
  const used = new Set(exercises.map((e) => e.supersetId).filter(Boolean));
  let n = 1;
  while (used.has(`ss-${n}`)) n++;
  return `ss-${n}`;
}

/** Elimina los enlaces de superserie que involucren a cualquiera de los índices indicados. */
export function clearSupersetLinks(exercises: LogExDraft[], indices: number[]): LogExDraft[] {
  const idsToClear = new Set(
    indices
      .map((i) => exercises[i]?.supersetId)
      .filter((id): id is string => Boolean(id)),
  );
  if (idsToClear.size === 0) return exercises;
  return exercises.map((ex) => {
    if (!ex.supersetId || !idsToClear.has(ex.supersetId)) return ex;
    const { supersetId: _ss, ...rest } = ex;
    return rest;
  });
}

/** Enlaza dos ejercicios en superserie limpiando enlaces previos conflictivos. */
export function linkExercisesSuperset(exercises: LogExDraft[], idxA: number, idxB: number): LogExDraft[] | null {
  if (!exercises[idxA] || !exercises[idxB] || idxA === idxB) return null;
  const cleaned = clearSupersetLinks(exercises, [idxA, idxB]);
  const ssId = nextSupersetId(cleaned);
  return cleaned.map((ex, i) => (i === idxA || i === idxB ? { ...ex, supersetId: ssId } : ex));
}

/** Desvincula la superserie del ejercicio indicado (y su pareja). */
export function unlinkExerciseSuperset(exercises: LogExDraft[], idx: number): LogExDraft[] | null {
  if (!exercises[idx]?.supersetId) return null;
  return clearSupersetLinks(exercises, [idx]);
}

/** Calcula pareja activa y lista de candidatos de superserie para un ejercicio de la sesión. */
export function resolveSupersetMeta(exercises: LogExDraft[], idx: number) {
  const current = exercises[idx];
  const partnerIdx = current?.supersetId
    ? exercises.findIndex((e, i) => i !== idx && e.supersetId === current.supersetId)
    : -1;
  const partnerEx = partnerIdx >= 0 ? exercises[partnerIdx] : undefined;
  const supersetPartner = partnerEx
    ? {
        idx: partnerIdx,
        name: partnerEx.name,
        doneInEx: partnerEx.sets.filter(isCompletedSet).length,
        totalSets: partnerEx.sets.length,
      }
    : undefined;
  const supersetCandidates = exercises
    .map((e, i) => ({ idx: i, name: e.name, supersetId: e.supersetId }))
    .filter((c) => c.idx !== idx);
  return { supersetPartner, supersetCandidates };
}

/** Parsea y acota un entero opcional (`0..max`); devuelve `undefined` si el campo está vacío. */
export function clampOptionalInt(raw: string, max: number, min = 0): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return Math.min(max, Math.max(min, Math.round(Number(trimmed) || 0)));
}

/** Actualiza o elimina un campo entero opcional (`rir` o `restSec`) de una serie. */
export function setOptionalSetInt(set: SetRec, key: 'rir' | 'restSec', raw: string, max: number): SetRec {
  const val = clampOptionalInt(raw, max);
  if (val == null) {
    const { [key]: _removed, ...rest } = set;
    return rest;
  }
  return { ...set, [key]: val };
}

/**
 * Actualiza el desglose opcional por lado (`rL` / `rR`) de una serie unilateral.
 * Si ambos lados están definidos, sincroniza `r = Math.min(rL, rR)` (lado limitante).
 */
export function setOptionalSideReps(set: SetRec, side: 'rL' | 'rR', raw: string, max = 3600): SetRec {
  const val = clampOptionalInt(raw, max, 0);
  const nextL = side === 'rL' ? val : set.rL;
  const nextR = side === 'rR' ? val : set.rR;
  const { rL: _oldL, rR: _oldR, ...base } = set;
  if (nextL == null && nextR == null) return base;
  const withSides: SetRec = {
    ...base,
    ...(nextL != null ? { rL: nextL } : {}),
    ...(nextR != null ? { rR: nextR } : {}),
  };
  if (nextL != null && nextR != null) {
    withSides.r = Math.min(nextL, nextR);
  }
  return withSides;
}

/** Solicita confirmación si el borrador histórico tiene cambios sin guardar y se va a cambiar de sesión. */
export async function confirmSwitchLogDraft(
  cur: LogDraft | undefined,
  nextDay: DayName | 'Libre',
  nextDate: string,
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>,
  nextSessionId?: string,
): Promise<boolean> {
  if (!cur?.dirty) return true;
  const targetSid = nextSessionId ?? manualSessionId(nextDate, nextDay);
  const curSid = cur.sessionId ?? manualSessionId(cur.date, cur.day);
  if (cur.day === nextDay && cur.date === nextDate && curSid === targetSid) return true;
  return askConfirm({
    title: t('log.switchUnsavedTitle'),
    message: t('log.switchUnsavedMsg'),
    confirmLabel: t('log.switchUnsavedConfirm'),
    danger: true,
  });
}
