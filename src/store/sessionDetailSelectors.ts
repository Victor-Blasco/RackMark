import {
  effectiveLoadKg,
  effectiveMuscleCredits,
  isCountedSet,
  isWorkSet,
  latestBodyWeight,
  loadTypeOf,
  musclesOf,
  resolveName,
} from '../lib/analysis';
import { isValidIsoDate, norm } from '../lib/seed';
import type { DayName, LoadType, SetRec, Settings } from '../types';
import { r1, routineColor, routineNames, type State } from '../ui/shared';
import { OTHER_CALENDAR_COLOR } from './adherenceCalendar';

/** Desglose de volumen y tonelaje acumulado para un grupo muscular dentro de una sesión. */
export interface SessionMuscleBreakdown {
  muscle: string;
  effectiveSets: number;
  directSets: number;
  tonnageKg: number;
  pctTonnage: number;
  exercises: string[];
}

/** Resumen individual de un ejercicio dentro del modal de detalle de sesión. */
export interface SessionExerciseBreakdown {
  name: string;
  primaryMuscle: string;
  setsCount: number;
  tonnageKg: number;
  setsSummary: string;
  loadType: LoadType;
}

/** Modelo completo para `<SessionDetailModal />` con resumen, grupos musculares y ejercicios. */
export interface SessionDetailViewModel {
  id: string;
  date: string;
  day: string;
  routineKey: DayName | 'Libre';
  color: string;
  totalSets: number;
  totalTonnageKg: number;
  exerciseCount: number;
  durMin?: number;
  avgHr?: number;
  kcal?: number;
  muscles: SessionMuscleBreakdown[];
  exercises: SessionExerciseBreakdown[];
}

function formatSetsSummary(sets: SetRec[], loadType: LoadType): string {
  if (!sets.length) return '';
  const allSame = sets.every((s) => s.w === sets[0].w && s.r === sets[0].r);
  const suffix = loadType === 'weighted' ? ' +BW' : loadType === 'assisted' ? ' −BW' : '';
  if (allSame) {
    return `${sets.length}×${sets[0].r} · ${r1(sets[0].w)} kg${suffix}`;
  }
  return sets.map((s) => `${r1(s.w)}×${s.r}`).join(' · ');
}

function canonicalNameForSession(rawName: string, settings: Settings): string {
  const k = norm(rawName);
  for (const d of Object.keys(settings.routines)) {
    const match = (settings.routines[d] ?? []).find((r) => norm(r.name) === k);
    if (match?.name.trim()) return match.name.trim();
  }
  return rawName;
}

/**
 * Construye el desglose completo de una sesión (series, tonelaje total, grupos musculares y ejercicios).
 *
 * @param state - Estado global con `strength`, `measures`, `settings` y `analysis`.
 * @param sessionId - Identificador de la sesión a inspeccionar.
 * @returns Modelo de detalle listo para pintar en `<SessionDetailModal />`, o `null` si no existe.
 */
export function buildSessionDetail(state: State, sessionId: string): SessionDetailViewModel | null {
  const analyzed = state.analysis.sessions.find((s) => s.id === sessionId);
  const rows = [...state.strength].filter((r) => r.sessionId === sessionId).sort((a, b) => a.ts - b.ts);
  if (!analyzed && !rows.length) return null;

  const bw = latestBodyWeight(state.measures);
  const routines = routineNames(state.settings);
  const muscleAcc = new Map<string, { effectiveSets: number; directSets: number; tonnageKg: number; exercises: Set<string> }>();
  const seenSigsByEx = new Map<string, Set<string>>();
  const exercises: SessionExerciseBreakdown[] = [];
  let computedSets = 0;
  let computedTonnage = 0;

  for (const row of rows) {
    const validSets = row.sets.filter((x) => Number.isFinite(x.w) && x.w >= 0 && Number.isFinite(x.r) && x.r > 0);
    if (!validSets.length || !isValidIsoDate(row.date)) continue;

    const name = canonicalNameForSession(resolveName(row.ref, state.settings), state.settings);
    const sig = validSets.map((x) => `${x.w}x${x.r}`).join('|');
    const seen = seenSigsByEx.get(name) ?? new Set<string>();
    if (seen.has(sig)) continue;
    seen.add(sig);
    seenSigsByEx.set(name, seen);

    const loadType = loadTypeOf(name, state.settings);
    const workSets = validSets.filter(isWorkSet);
    const counted = workSets.filter(isCountedSet);
    const creditSets = counted.length;
    const exTonnage = workSets.reduce((sum, s) => sum + effectiveLoadKg(s.w, loadType, bw) * s.r, 0);

    computedSets += validSets.length;
    computedTonnage += exTonnage;

    const m = musclesOf(name, state.settings);
    exercises.push({
      name,
      primaryMuscle: m?.p || 'Sin grupo',
      setsCount: validSets.length,
      tonnageKg: Math.round(exTonnage),
      setsSummary: formatSetsSummary(validSets, loadType),
      loadType,
    });

    if (m) {
      const credits = effectiveMuscleCredits(m);
      for (const [muscle, factor] of credits) {
        const cur = muscleAcc.get(muscle) ?? { effectiveSets: 0, directSets: 0, tonnageKg: 0, exercises: new Set<string>() };
        cur.effectiveSets += creditSets * factor;
        if (muscle === m.p) {
          cur.directSets += creditSets;
          cur.tonnageKg += exTonnage;
        }
        cur.exercises.add(name);
        muscleAcc.set(muscle, cur);
      }
    } else if (creditSets > 0 || exTonnage > 0) {
      const cur = muscleAcc.get('Sin grupo') ?? { effectiveSets: 0, directSets: 0, tonnageKg: 0, exercises: new Set<string>() };
      cur.effectiveSets += creditSets;
      cur.directSets += creditSets;
      cur.tonnageKg += exTonnage;
      cur.exercises.add(name);
      muscleAcc.set('Sin grupo', cur);
    }
  }

  const totalTonnageKg = Math.round(analyzed?.tonnageKg ?? computedTonnage);
  const totalSets = analyzed?.sets ?? computedSets;
  const routineKey = (analyzed?.day ?? rows.find((r) => r.day)?.day ?? 'Libre') as DayName | 'Libre';
  const rIdx = routineKey !== 'Libre' ? routines.indexOf(routineKey) : -1;
  const color = routineKey !== 'Libre' ? routineColor(routineKey, state.settings, Math.max(0, rIdx)) : OTHER_CALENDAR_COLOR;

  const muscles: SessionMuscleBreakdown[] = [...muscleAcc.entries()]
    .map(([muscle, v]) => {
      const roundedTonnage = Math.round(v.tonnageKg);
      return {
        muscle,
        effectiveSets: Math.round(v.effectiveSets * 10) / 10,
        directSets: v.directSets,
        tonnageKg: roundedTonnage,
        pctTonnage: totalTonnageKg > 0 ? Math.round((roundedTonnage / totalTonnageKg) * 100) : 0,
        exercises: [...v.exercises],
      };
    })
    .sort((a, b) => b.directSets - a.directSets || b.effectiveSets - a.effectiveSets || b.tonnageKg - a.tonnageKg);

  return {
    id: sessionId,
    date: analyzed?.date ?? rows[0].date,
    day: routineKey === 'Libre' ? 'Entreno libre' : routineKey,
    routineKey,
    color,
    totalSets,
    totalTonnageKg,
    exerciseCount: analyzed?.exercises.length ?? exercises.length,
    durMin: analyzed?.durMin,
    avgHr: analyzed?.avgHr,
    kcal: analyzed?.kcal,
    muscles,
    exercises,
  };
}
