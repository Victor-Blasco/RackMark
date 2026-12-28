import { getIntlLocale, t } from '../i18n';
import { epley, formatDurationSec, formatSetValue, isWorkSet, workSetsOrAll, type ExSession } from '../lib/analysis';
import type { LoadType, SetRec } from '../types';
import { r1 } from '../ui/shared';
import { isCompletedSet } from './draftSetHelpers';

export type ProgressTone = 'up' | 'flat' | 'down' | 'new';
export type SetPrKind = 'weight' | 'e1rm' | 'reps' | 'time';

export interface ExercisePrBaseline {
  maxW: number;
  maxE1rm: number;
  maxReps: number;
}

export interface MetricDelta {
  label: string;
  tone: 'up' | 'flat' | 'down';
}

export interface ExerciseProgressDelta {
  deltaLabel: string;
  tone: ProgressTone;
  isPr: boolean;
  e1rm?: number;
  maxReps?: number;
}

/** Formatea una lista compacta de series (`3×8 · 82,5 kg`, `20×10/8` o `3×45s`). */
export function formatSetsSummary(sets: SetRec[], loadType: LoadType, isTimed = false): string {
  const visible = workSetsOrAll(sets);
  if (!visible.length) return '';
  const hasAsym = (s: SetRec) => s.rL != null && s.rR != null && s.rL !== s.rR;
  const allSame = visible.every((s) => s.w === visible[0].w && s.r === visible[0].r && !hasAsym(s));
  const suffix = loadType === 'weighted' ? ' +BW' : loadType === 'assisted' ? ' −BW' : '';
  if (allSame) {
    if (isTimed) {
      return visible[0].w > 0
        ? `${visible.length}×${formatDurationSec(visible[0].r)} · ${r1(visible[0].w)} kg${suffix}`
        : `${visible.length}×${formatDurationSec(visible[0].r)}`;
    }
    return `${visible.length}×${visible[0].r} · ${r1(visible[0].w)} kg${suffix}`;
  }
  return visible
    .map((s) => `${s.kind === 'D' ? 'D ' : ''}${formatSetValue(s.w, s.r, isTimed, r1, { rL: s.rL, rR: s.rR })}`)
    .join(' · ');
}

/** Construye la línea base histórica de récords a partir de sesiones previas. */
export function buildExercisePrBaseline(prevSessions: ExSession[]): ExercisePrBaseline | null {
  if (!prevSessions.length) return null;
  return {
    maxW: Math.max(...prevSessions.map((s) => s.top)),
    maxE1rm: Math.max(...prevSessions.map((s) => s.e1rm)),
    maxReps: Math.max(0, ...prevSessions.map((s) => Math.max(0, ...workSetsOrAll(s.sets).map((x) => x.r)))),
  };
}

/** Extiende la línea base de récords incorporando una serie de trabajo completada. */
export function extendPrBaselineWithSet(
  baseline: ExercisePrBaseline,
  set: SetRec,
  isTimed = false,
): ExercisePrBaseline {
  return {
    maxW: Math.max(baseline.maxW, set.w),
    maxE1rm: isTimed ? baseline.maxE1rm : Math.max(baseline.maxE1rm, Math.round(epley(set.w, set.r) * 10) / 10),
    maxReps: Math.max(baseline.maxReps, set.r),
  };
}

/** Detecta si una serie completada supera la línea base histórica del ejercicio. */
export function detectSetPr(
  set: SetRec,
  baseline: ExercisePrBaseline | null,
  loadType: LoadType,
  isTimed = false,
): SetPrKind | null {
  if (!baseline || !isCompletedSet(set) || !isWorkSet(set)) return null;
  if (isTimed) {
    if (set.w > baseline.maxW + 0.05) return 'weight';
    if (set.w === baseline.maxW && set.r > baseline.maxReps) return 'time';
    return null;
  }
  if (set.w === 0 && loadType !== 'assisted') {
    return baseline.maxW === 0 && set.r > baseline.maxReps ? 'reps' : null;
  }
  if (set.w > baseline.maxW + 0.05) return 'weight';
  const setE1rm = Math.round(epley(set.w, set.r) * 10) / 10;
  return setE1rm > baseline.maxE1rm + 0.05 ? 'e1rm' : null;
}

/** Calcula los badges PR secuenciales por serie evitando duplicados en marcas empatadas. */
export function computeSetPrBadges(
  sets: SetRec[],
  prevSessions: ExSession[],
  loadType: LoadType,
  isTimed = false,
): (SetPrKind | null)[] {
  const initial = buildExercisePrBaseline(prevSessions);
  if (!initial) return sets.map(() => null);
  let running = initial;
  return sets.map((s) => {
    if (!isCompletedSet(s) || !isWorkSet(s)) return null;
    const pr = detectSetPr(s, running, loadType, isTimed);
    running = extendPrBaselineWithSet(running, s, isTimed);
    return pr;
  });
}

/** Calcula si un ejercicio logró PR histórico y su delta frente a la sesión inmediatamente anterior. */
export function compareExerciseProgress(
  workSets: SetRec[],
  prevSessions: ExSession[],
  loadType: LoadType,
  isTimed = false,
): ExerciseProgressDelta {
  if (!workSets.length) {
    return { deltaLabel: '—', tone: 'flat', isPr: false };
  }
  const bestW = Math.max(...workSets.map((s) => s.w));
  const bestE1rm = isTimed ? 0 : Math.round(Math.max(...workSets.map((s) => epley(s.w, s.r))) * 10) / 10;
  const maxReps = Math.max(...workSets.map((s) => s.r));
  const totalReps = workSets.reduce((sum, s) => sum + s.r, 0);
  const curVol = isTimed ? totalReps : workSets.reduce((sum, s) => sum + s.w * s.r, 0);
  const bwOnly = bestW === 0 && loadType !== 'assisted';
  const perfMeta = isTimed || bwOnly ? { maxReps } : { e1rm: bestE1rm };

  const baseline = buildExercisePrBaseline(prevSessions);
  if (!baseline) {
    return { deltaLabel: t('workout.deltaNew'), tone: 'new', isPr: false, ...perfMeta };
  }

  const isPr = isTimed
    ? bestW > baseline.maxW + 0.05 || (bestW === baseline.maxW && maxReps > baseline.maxReps)
    : bwOnly && baseline.maxW === 0
      ? maxReps > baseline.maxReps
      : bestW > baseline.maxW + 0.05 || bestE1rm > baseline.maxE1rm + 0.05;

  const prev = prevSessions[prevSessions.length - 1];
  const prevActive = workSetsOrAll(prev.sets);
  const prevReps = prevActive.reduce((sum, s) => sum + s.r, 0);

  const dW = Math.round((bestW - prev.top) * 10) / 10;
  const dR = totalReps - prevReps;
  const dV = Math.round(curVol - prev.volume);

  if (dW !== 0) {
    return { deltaLabel: `${dW > 0 ? '+' : '−'}${r1(Math.abs(dW))} kg`, tone: dW > 0 ? 'up' : 'down', isPr, ...perfMeta };
  }
  if (dR !== 0) {
    const unit = isTimed ? 's' : ' reps';
    return { deltaLabel: `${dR > 0 ? '+' : '−'}${Math.abs(dR)}${unit}`, tone: dR > 0 ? 'up' : 'down', isPr, ...perfMeta };
  }
  if (dV !== 0) {
    return {
      deltaLabel: `${dV > 0 ? '+' : '−'}${Math.abs(dV).toLocaleString(getIntlLocale())} kg vol.`,
      tone: dV > 0 ? 'up' : 'down',
      isPr,
      ...perfMeta,
    };
  }
  return { deltaLabel: t('workout.deltaSame'), tone: 'flat', isPr, ...perfMeta };
}

/** Formatea la variación global de una métrica frente a la sesión previa de la misma rutina. */
export function formatSessionDelta(
  cur: number,
  prev: number | undefined,
  kind: 'sets' | 'kg' | 'reps',
  includePct = false,
): MetricDelta | undefined {
  if (prev == null || (prev <= 0 && cur <= 0)) return undefined;
  const diff = Math.round(cur - prev);
  if (diff === 0) return { label: t('workout.deltaSamePrev'), tone: 'flat' };
  const tone: 'up' | 'down' = diff > 0 ? 'up' : 'down';
  const sign = diff > 0 ? '+' : '−';
  const abs = Math.abs(diff);

  if (kind === 'sets') return { label: t('workout.deltaVsPrev', { sign, val: abs }), tone };
  const unit = kind === 'reps' ? 'reps' : 'kg';

  if (includePct && prev > 0) {
    const pct = Math.round((abs / prev) * 1000) / 10;
    return { label: `${sign}${abs.toLocaleString(getIntlLocale())} ${unit} (${sign}${r1(pct)}%)`, tone };
  }
  if (!includePct && kind === 'kg' && prev > 0) {
    const pct = Math.round((abs / prev) * 1000) / 10;
    return { label: t('workout.deltaVsPrev', { sign, val: `${r1(pct)}%` }), tone };
  }
  return { label: t('workout.deltaUnitVsPrev', { sign, val: abs.toLocaleString(getIntlLocale()), unit }), tone };
}
