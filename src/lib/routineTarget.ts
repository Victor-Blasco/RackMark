import type { RoutineEx, RoutineSetSpec, SetKind } from '../types';

const VALID_KINDS = new Set<SetKind>(['W', 'S', 'F', 'D']);

/** Devuelve el número de series no-calentamiento (`S`/`F`/`D`) configuradas en la rutina. */
export function effectiveSetsCount(r: Pick<RoutineEx, 'sets' | 'setPlan'>): number {
  if (!r.setPlan?.length) return Math.max(0, Math.round(r.sets || 0));
  return r.setPlan.filter((s) => s.kind !== 'W').length;
}

/** Crédito planificado para volumen semanal (coherente con `effectiveSetCredit`: `W=0`, `D=0.5`, `S/F=1`). */
export function plannedEffectiveSets(r: Pick<RoutineEx, 'sets' | 'setPlan'>): number {
  if (!r.setPlan?.length) return Math.max(0, Math.round(r.sets || 0));
  return Math.round(r.setPlan.reduce((sum, s) => sum + (s.kind === 'W' ? 0 : s.kind === 'D' ? 0.5 : 1), 0) * 10) / 10;
}

/** Número de series principales (`S`/`F`, excluyendo `W` y subseries `D`) usadas para evaluar progresión de carga. */
export function targetMainSetsCount(r?: Pick<RoutineEx, 'sets' | 'setPlan'>): number {
  if (!r) return 2;
  if (!r.setPlan?.length) return Math.max(1, Math.round(r.sets || 1));
  const main = r.setPlan.filter((s) => s.kind === 'S' || s.kind === 'F').length;
  return main > 0 ? main : Math.max(1, effectiveSetsCount(r));
}

/** Devuelve el número de series de calentamiento (`W`) configuradas en un ejercicio de rutina. */
export function warmupSetsCount(r: Pick<RoutineEx, 'setPlan'>): number {
  if (!r.setPlan?.length) return 0;
  return r.setPlan.filter((s) => s.kind === 'W').length;
}

/** Formatea un objetivo de repeticiones fijo (`"8"`), rango (`"8–12"`), o tiempo (`"45s"`, `"30–45s"`). */
export function formatRepsTarget(reps: number, repsMax?: number, isTimed = false): string {
  const min = Math.max(1, Math.round(reps || 1));
  const suffix = isTimed ? 's' : '';
  if (repsMax != null && Number.isFinite(repsMax) && Math.round(repsMax) > min) {
    return `${min}–${Math.round(repsMax)}${suffix}`;
  }
  return `${min}${suffix}`;
}

/**
 * Formatea un resumen compacto y legible de la prescripción de un ejercicio de rutina
 * (p. ej. `"3×8–12"`, `"1W + 3×8–12"`, `"1W + 2S + 1F · 8–10"`, `"3×45s"`).
 */
export function formatRoutineTargetBadge(
  r: Pick<RoutineEx, 'sets' | 'reps' | 'repsMax' | 'restSec' | 'setPlan'>,
  isTimed = false,
): string {
  const repsStr = formatRepsTarget(r.reps, r.repsMax, isTimed);
  if (!r.setPlan?.length) {
    return `${r.sets}×${repsStr}`;
  }
  const counts: Record<SetKind, number> = { W: 0, S: 0, F: 0, D: 0 };
  for (const s of r.setPlan) counts[s.kind]++;
  const eff = counts.S + counts.F + counts.D;
  if (counts.F === 0 && counts.D === 0 && eff > 0) {
    return counts.W > 0 ? `${counts.W}W + ${eff}×${repsStr}` : `${eff}×${repsStr}`;
  }
  const parts: string[] = [];
  if (counts.W > 0) parts.push(`${counts.W}W`);
  if (counts.S > 0) parts.push(`${counts.S}S`);
  if (counts.F > 0) parts.push(`${counts.F}F`);
  if (counts.D > 0) parts.push(`${counts.D}D`);
  return `${parts.join(' + ')} · ${repsStr}`;
}

/** Expande un `RoutineEx` en filas editables (`W`/`S`/`F`/`D`) para inicializar el editor modal. */
export function expandSetPlan(r: Pick<RoutineEx, 'sets' | 'setPlan'>): RoutineSetSpec[] {
  if (r.setPlan?.length) {
    return r.setPlan.map((s) => ({
      kind: VALID_KINDS.has(s.kind) ? s.kind : 'S',
      ...(s.reps != null ? { reps: s.reps } : {}),
      ...(s.repsMax != null ? { repsMax: s.repsMax } : {}),
    }));
  }
  const count = Math.max(1, Math.min(20, Math.round(r.sets || 3)));
  return Array.from({ length: count }, () => ({ kind: 'S' as const }));
}

function cleanRepsPair(rawReps: number, rawMax?: number): { reps: number; repsMax?: number } {
  const reps = Math.max(1, Math.min(600, Math.round(Number(rawReps) || 1)));
  const maxVal = rawMax != null && Number.isFinite(rawMax) ? Math.min(600, Math.round(rawMax)) : undefined;
  return maxVal != null && maxVal > reps ? { reps, repsMax: maxVal } : { reps };
}

/**
 * Normaliza un `RoutineEx` garantizando invariantes de rangos, tipos de serie y sincronización de `sets`.
 * Omite `setPlan` cuando todas las series son `'S'` sin overrides para mantener el JSON compacto.
 */
export function normalizeRoutineEx(input: RoutineEx): RoutineEx {
  const name = input.name.trim().slice(0, 80);
  const baseReps = cleanRepsPair(input.reps, input.repsMax);
  const cleanRest = input.restSec != null && Number.isFinite(input.restSec) && input.restSec >= 15
    ? Math.min(1800, Math.round(input.restSec))
    : undefined;

  let cleanPlan: RoutineSetSpec[] | undefined;
  if (Array.isArray(input.setPlan) && input.setPlan.length > 0) {
    const rows = input.setPlan.slice(0, 20).map((item): RoutineSetSpec => {
      const kind: SetKind = VALID_KINDS.has(item.kind) ? item.kind : 'S';
      if (item.reps == null || !Number.isFinite(item.reps) || item.reps <= 0) {
        return { kind };
      }
      const pair = cleanRepsPair(item.reps, item.repsMax);
      return { kind, reps: pair.reps, ...(pair.repsMax != null ? { repsMax: pair.repsMax } : {}) };
    });
    const hasCustom = rows.some((row) => row.kind !== 'S' || row.reps != null);
    if (hasCustom) cleanPlan = rows;
  }

  const eff = cleanPlan
    ? Math.max(1, cleanPlan.filter((s) => s.kind !== 'W').length)
    : Math.max(1, Math.min(20, Math.round(input.sets || 1)));

  return {
    name,
    sets: eff,
    reps: baseReps.reps,
    ...(baseReps.repsMax != null ? { repsMax: baseReps.repsMax } : {}),
    ...(cleanRest != null ? { restSec: cleanRest } : {}),
    ...(cleanPlan ? { setPlan: cleanPlan } : {}),
  };
}
