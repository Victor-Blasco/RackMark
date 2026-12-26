import { t, tDayName } from '../i18n';
import {
  countEffectiveSets,
  effectiveLoadKg,
  effectiveMuscleCredits,
  findAnalyzedExercise,
  isWorkSet,
  latestBodyWeight,
  loadTypeOf,
  musclesOf,
  resolveName,
} from '../lib/analysis';
import { plannedEffectiveSets } from '../lib/routineTarget';
import { isValidIsoDate, norm } from '../lib/seed';
import type { DayName, LoadType, Settings } from '../types';
import { routineColor, routineNames, type State } from '../ui/shared';
import { OTHER_CALENDAR_COLOR } from './adherenceCalendar';
import {
  compareExerciseProgress,
  formatSetsSummary,
  formatSessionDelta,
  type MetricDelta,
  type ProgressTone,
} from './sessionProgress';

/** Desglose de volumen y tonelaje acumulado para un grupo muscular dentro de una sesión. */
export interface SessionMuscleBreakdown {
  muscle: string;
  effectiveSets: number;
  plannedSets?: number;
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
  totalReps: number;
  setsSummary: string;
  loadType: LoadType;
  e1rm?: number;
  maxReps?: number;
  deltaLabel?: string;
  tone?: ProgressTone;
  isPr?: boolean;
  note?: string;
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
  totalReps: number;
  exerciseCount: number;
  prCount: number;
  improvedCount: number;
  hasRoutinePlan: boolean;
  prevSetsDelta?: MetricDelta;
  prevTonnageDelta?: MetricDelta;
  durMin?: number;
  avgHr?: number;
  kcal?: number;
  muscles: SessionMuscleBreakdown[];
  exercises: SessionExerciseBreakdown[];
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

  const sessionDate = analyzed?.date ?? rows[0]?.date ?? '';
  const bw = latestBodyWeight(state.measures);
  const routines = routineNames(state.settings);
  const noGroupLabel = t('modal.sdNoGroup');
  const muscleAcc = new Map<string, { effectiveSets: number; directSets: number; tonnageKg: number; exercises: Set<string> }>();
  const seenSigsByEx = new Map<string, Set<string>>();
  const exercises: SessionExerciseBreakdown[] = [];
  let computedSets = 0;
  let computedTonnage = 0;
  let totalReps = 0;
  let prCount = 0;
  let improvedCount = 0;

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
    const activeForStats = workSets.length ? workSets : validSets;
    const creditSets = countEffectiveSets(workSets);
    const exReps = activeForStats.reduce((sum, s) => sum + s.r, 0);
    const exTonnage = workSets.reduce((sum, s) => sum + effectiveLoadKg(s.w, loadType, bw) * s.r, 0);

    computedSets += workSets.length;
    computedTonnage += exTonnage;
    totalReps += exReps;

    const exHist = findAnalyzedExercise(state.analysis, name);
    const prevSessions = exHist ? exHist.sessions.filter((s) => s.date < sessionDate) : [];
    const prog = compareExerciseProgress(activeForStats, prevSessions, loadType);
    if (prog.isPr) prCount++;
    if (prog.tone === 'up') improvedCount++;
    const cleanNote = row.note?.trim();

    const m = musclesOf(name, state.settings);
    exercises.push({
      name,
      primaryMuscle: m?.p || noGroupLabel,
      setsCount: activeForStats.length,
      tonnageKg: Math.round(exTonnage),
      totalReps: exReps,
      setsSummary: formatSetsSummary(activeForStats, loadType),
      loadType,
      ...(prog.e1rm != null ? { e1rm: prog.e1rm } : {}),
      ...(prog.maxReps != null ? { maxReps: prog.maxReps } : {}),
      deltaLabel: prog.deltaLabel,
      tone: prog.tone,
      isPr: prog.isPr,
      ...(cleanNote ? { note: cleanNote } : {}),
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
      const cur = muscleAcc.get(noGroupLabel) ?? { effectiveSets: 0, directSets: 0, tonnageKg: 0, exercises: new Set<string>() };
      cur.effectiveSets += creditSets;
      cur.directSets += creditSets;
      cur.tonnageKg += exTonnage;
      cur.exercises.add(name);
      muscleAcc.set(noGroupLabel, cur);
    }
  }

  const totalTonnageKg = Math.round(analyzed?.tonnageKg ?? computedTonnage);
  const totalSets = analyzed?.sets ?? computedSets;
  const routineKey = (analyzed?.day ?? rows.find((r) => r.day)?.day ?? 'Libre') as DayName | 'Libre';
  const rIdx = routineKey !== 'Libre' ? routines.indexOf(routineKey) : -1;
  const color = routineKey !== 'Libre' ? routineColor(routineKey, state.settings, Math.max(0, rIdx)) : OTHER_CALENDAR_COLOR;

  const routineRows = routineKey !== 'Libre' ? (state.settings.routines[routineKey] ?? []) : [];
  const hasRoutinePlan = routineRows.length > 0;
  const plannedByMuscle = new Map<string, number>();
  for (const r of routineRows) {
    const rm = musclesOf(r.name, state.settings);
    const effSets = plannedEffectiveSets(r);
    if (!rm || !(effSets > 0)) continue;
    for (const [muscle, factor] of effectiveMuscleCredits(rm)) {
      plannedByMuscle.set(muscle, (plannedByMuscle.get(muscle) ?? 0) + effSets * factor);
    }
  }

  const muscles: SessionMuscleBreakdown[] = [...muscleAcc.entries()]
    .map(([muscle, v]) => {
      const roundedTonnage = Math.round(v.tonnageKg);
      const plannedRaw = plannedByMuscle.get(muscle);
      const plannedSets = plannedRaw && plannedRaw > 0 ? Math.round(plannedRaw * 10) / 10 : undefined;
      return {
        muscle,
        effectiveSets: Math.round(v.effectiveSets * 10) / 10,
        ...(plannedSets != null ? { plannedSets } : {}),
        directSets: v.directSets,
        tonnageKg: roundedTonnage,
        pctTonnage: totalTonnageKg > 0 ? Math.round((roundedTonnage / totalTonnageKg) * 100) : 0,
        exercises: [...v.exercises],
      };
    })
    .sort((a, b) => b.directSets - a.directSets || b.effectiveSets - a.effectiveSets || b.tonnageKg - a.tonnageKg);

  const prevRoutineSess = routineKey !== 'Libre'
    ? state.analysis.sessions.findLast((s) => s.id !== sessionId && s.day === routineKey && s.date < sessionDate)
    : undefined;
  const prevSetsDelta = formatSessionDelta(totalSets, prevRoutineSess?.sets, 'sets');
  let prevTonnageDelta = totalTonnageKg > 0
    ? formatSessionDelta(totalTonnageKg, prevRoutineSess?.tonnageKg, 'kg', true)
    : undefined;
  if (!prevTonnageDelta && totalTonnageKg === 0 && totalReps > 0 && prevRoutineSess) {
    const prevReps = state.strength
      .filter((r) => r.sessionId === prevRoutineSess.id)
      .reduce((acc, r) => acc + r.sets.filter((s) => s.kind !== 'W' && s.r > 0).reduce((a, s) => a + s.r, 0), 0);
    if (prevReps > 0) prevTonnageDelta = formatSessionDelta(totalReps, prevReps, 'reps', true);
  }

  return {
    id: sessionId,
    date: sessionDate,
    day: routineKey === 'Libre' ? tDayName('Libre') : routineKey,
    routineKey,
    color,
    totalSets,
    totalTonnageKg,
    totalReps,
    exerciseCount: analyzed?.exercises.length ?? exercises.length,
    prCount,
    improvedCount,
    hasRoutinePlan,
    ...(prevSetsDelta ? { prevSetsDelta } : {}),
    ...(prevTonnageDelta ? { prevTonnageDelta } : {}),
    durMin: analyzed?.durMin,
    avgHr: analyzed?.avgHr,
    kcal: analyzed?.kcal,
    muscles,
    exercises,
  };
}
