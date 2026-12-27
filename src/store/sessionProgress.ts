import { getIntlLocale, t } from '../i18n';
import { epley, formatDurationSec, formatSetValue, workSetsOrAll, type ExSession } from '../lib/analysis';
import type { LoadType, SetRec } from '../types';
import { r1 } from '../ui/shared';

export type ProgressTone = 'up' | 'flat' | 'down' | 'new';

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

  if (!prevSessions.length) {
    return { deltaLabel: t('workout.deltaNew'), tone: 'new', isPr: false, ...perfMeta };
  }

  const prevMaxW = Math.max(...prevSessions.map((s) => s.top));
  const prevMaxE1rm = Math.max(...prevSessions.map((s) => s.e1rm));
  const prevMaxReps = Math.max(0, ...prevSessions.map((s) => Math.max(0, ...workSetsOrAll(s.sets).map((x) => x.r))));
  const isPr = isTimed
    ? bestW > prevMaxW + 0.05 || (bestW === prevMaxW && maxReps > prevMaxReps)
    : bwOnly && prevMaxW === 0
      ? maxReps > prevMaxReps
      : bestW > prevMaxW + 0.05 || bestE1rm > prevMaxE1rm + 0.05;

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
