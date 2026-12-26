import { t } from '../i18n';
import {
  countEffectiveSets,
  effectiveMuscleCredits,
  isoWeekStart,
  isWorkSet,
  loadTypeOf,
  musclesOf,
  resolveName,
} from '../lib/analysis';
import { isValidIsoDate, norm } from '../lib/seed';
import type { DayName, LoadType, SetRec, Settings } from '../types';
import { resolveRange, routineColor, routineNames, todayIso, type State } from '../ui/shared';
import { OTHER_CALENDAR_COLOR } from './adherenceCalendar';
import { formatSetsSummary } from './sessionProgress';
import { volumeRangeForMuscle, volumeRangeForProfile } from './volumeSelectors';

/** Aportación individual de un ejercicio al volumen semanal de un grupo muscular. */
export interface VolumeDetailExercise {
  name: string;
  role: 'primary' | 'secondary';
  factor: 1 | 0.5;
  workSetsCount: number;
  rawEffectiveSets: number;
  effectiveSets: number;
  setsSummary: string;
}

/** Sesión que aportó series efectivas a un grupo muscular durante una semana concreta. */
export interface VolumeDetailSession {
  sessionId: string;
  date: string;
  day: string;
  routineKey: DayName | 'Libre';
  color: string;
  effectiveSets: number;
  exercises: VolumeDetailExercise[];
}

/** Modelo completo para `<VolumeMuscleModal />` con resumen semanal, sesiones y ejercicios. */
export interface VolumeDetailViewModel {
  muscle: string;
  weekStart: string;
  weekEnd: string;
  isCurrentWeek: boolean;
  boundsLabel: string;
  clippedByRange: boolean;
  totalEffectiveSets: number;
  directSets: number;
  supportSets: number;
  uniqueExerciseCount: number;
  range: { min: number; max: number; isAccessory: boolean };
  sessions: VolumeDetailSession[];
}

interface ExerciseAcc {
  name: string;
  factor: 1 | 0.5;
  sets: SetRec[];
  loadType: LoadType;
  workSetsCount: number;
  rawEffectiveSets: number;
  effectiveSets: number;
}

interface SessionAcc {
  sessionId: string;
  date: string;
  firstTs: number;
  rowDay?: DayName;
  effectiveSets: number;
  exercises: Map<string, ExerciseAcc>;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

function addDaysUtc(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildCanonicalNames(settings: Settings): Map<string, string> {
  const map = new Map<string, string>();
  for (const d of Object.keys(settings.routines)) {
    for (const r of settings.routines[d] ?? []) {
      const trimmed = r.name.trim();
      if (trimmed && !map.has(norm(trimmed))) map.set(norm(trimmed), trimmed);
    }
  }
  return map;
}

/**
 * Desglosa los ejercicios y sesiones que aportaron series efectivas a un músculo en una semana ISO.
 * Replica el filtrado temporal y deduplicación de `weeklyVolume()` para garantizar paridad exacta con la tabla.
 *
 * @param state - Estado global con `strength`, `settings` y `analysis`.
 * @param muscle - Nombre del grupo muscular seleccionado.
 * @param weekStart - Fecha ISO (`YYYY-MM-DD`) de inicio de la semana (lunes).
 * @returns Modelo de detalle semanal listo para pintar en `<VolumeMuscleModal />`, o `null` si la entrada no es válida.
 */
export function buildVolumeDetail(
  state: State,
  muscle: string,
  weekStart: string,
): VolumeDetailViewModel | null {
  if (!muscle || !isValidIsoDate(weekStart)) return null;

  const weekEnd = addDaysUtc(weekStart, 6);
  const bounds = resolveRange(state, 'volume', '3M');
  const clippedByRange = Boolean((bounds.from && bounds.from > weekStart) || (bounds.to && bounds.to < weekEnd));
  const isCurrentWeek = weekStart === isoWeekStart(todayIso());
  const range = volumeRangeForMuscle(muscle, volumeRangeForProfile(state.settings.profile));

  const canonicalByNorm = buildCanonicalNames(state.settings);
  const analyzedById = new Map(state.analysis.sessions.map((s) => [s.id, s]));
  const routines = routineNames(state.settings);
  const seenDaySigs = new Set<string>();
  const uniqueExercises = new Set<string>();
  const sessionMap = new Map<string, SessionAcc>();

  let totalEffectiveSets = 0;
  let directSets = 0;
  let supportSets = 0;

  for (const row of state.strength.toSorted((a, b) => a.ts - b.ts)) {
    if (!row || !isValidIsoDate(row.date) || !Array.isArray(row.sets)) continue;
    if (bounds.from && row.date < bounds.from) continue;
    if (bounds.to && row.date > bounds.to) continue;

    const validSets = row.sets.filter((x) =>
      x && Number.isFinite(x.w) && x.w >= 0 && Number.isFinite(x.r) && x.r > 0 && isWorkSet(x),
    );
    if (!validSets.length) continue;

    const resolved = resolveName(row.ref, state.settings);
    const k = norm(resolved);
    const sigKey = `${k}|${row.date}|${validSets.map((x) => `${x.w}x${x.r}`).join('|')}`;
    if (seenDaySigs.has(sigKey)) continue;
    seenDaySigs.add(sigKey);

    if (isoWeekStart(row.date) !== weekStart) continue;

    const m = musclesOf(resolved, state.settings);
    if (!m) continue;
    const credit = effectiveMuscleCredits(m).find(([mus]) => mus === muscle);
    if (!credit) continue;

    const factor: 1 | 0.5 = credit[1] === 1 ? 1 : 0.5;
    const rawEff = countEffectiveSets(validSets);
    const eff = rawEff * factor;
    const displayName = canonicalByNorm.get(k) ?? resolved;
    const loadType = loadTypeOf(displayName, state.settings);

    totalEffectiveSets += eff;
    if (factor === 1) directSets += eff;
    else supportSets += eff;
    uniqueExercises.add(k);

    const analyzed = analyzedById.get(row.sessionId);
    const sessionDate = analyzed?.date && isoWeekStart(analyzed.date) === weekStart ? analyzed.date : row.date;
    const sessionAcc = sessionMap.get(row.sessionId) ?? {
      sessionId: row.sessionId,
      date: sessionDate,
      firstTs: row.ts,
      rowDay: row.day,
      effectiveSets: 0,
      exercises: new Map<string, ExerciseAcc>(),
    };
    if (!sessionAcc.rowDay && row.day) sessionAcc.rowDay = row.day;
    if (row.ts < sessionAcc.firstTs) sessionAcc.firstTs = row.ts;
    sessionAcc.effectiveSets += eff;

    const exKey = `${k}|${factor}`;
    const exAcc = sessionAcc.exercises.get(exKey) ?? {
      name: displayName,
      factor,
      sets: [],
      loadType,
      workSetsCount: 0,
      rawEffectiveSets: 0,
      effectiveSets: 0,
    };
    exAcc.sets.push(...validSets);
    exAcc.workSetsCount += validSets.length;
    exAcc.rawEffectiveSets += rawEff;
    exAcc.effectiveSets += eff;
    sessionAcc.exercises.set(exKey, exAcc);
    sessionMap.set(row.sessionId, sessionAcc);
  }

  const sessions: VolumeDetailSession[] = [...sessionMap.values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.firstTs - b.firstTs)
    .map((s) => {
      const analyzed = analyzedById.get(s.sessionId);
      const routineKey = (analyzed?.day ?? s.rowDay ?? 'Libre') as DayName | 'Libre';
      const rIdx = routineKey !== 'Libre' ? routines.indexOf(routineKey) : -1;
      const color = routineKey !== 'Libre'
        ? routineColor(routineKey, state.settings, Math.max(0, rIdx))
        : OTHER_CALENDAR_COLOR;

      return {
        sessionId: s.sessionId,
        date: s.date,
        day: routineKey === 'Libre' ? t('volume.freeWorkoutLabel') : routineKey,
        routineKey,
        color,
        effectiveSets: round1(s.effectiveSets),
        exercises: [...s.exercises.values()].map((ex) => ({
          name: ex.name,
          role: ex.factor === 1 ? 'primary' : 'secondary',
          factor: ex.factor,
          workSetsCount: ex.workSetsCount,
          rawEffectiveSets: round1(ex.rawEffectiveSets),
          effectiveSets: round1(ex.effectiveSets),
          setsSummary: formatSetsSummary(ex.sets, ex.loadType),
        })),
      };
    });

  return {
    muscle,
    weekStart,
    weekEnd,
    isCurrentWeek,
    boundsLabel: bounds.label,
    clippedByRange,
    totalEffectiveSets: round1(totalEffectiveSets),
    directSets: round1(directSets),
    supportSets: round1(supportSets),
    uniqueExerciseCount: uniqueExercises.size,
    range,
    sessions,
  };
}
