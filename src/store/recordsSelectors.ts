import { getLocale } from '../i18n';
import {
  exerciseTraitsOf,
  formatDurationSec,
  musclesOf,
  workSetsOrAll,
  type ExStats,
} from '../lib/analysis';
import { normalizeSelectionText } from '../ui/selection';
import { inRange, r1, resolveRange, type DateBounds, type State } from '../ui/shared';

export type RecordsSortKey = 'recent' | 'e1rm' | 'weight' | 'name';
export type PrKind = 'e1rm' | 'weight' | 'reps' | 'time';

export interface ExercisePrRecord {
  name: string;
  primaryMuscle: string;
  isTimed: boolean;
  isUnilateral: boolean;
  sessionsCount: number;
  bestWeight: number;
  bestWeightReps: number;
  bestWeightDate: string;
  bestE1rm: number;
  bestE1rmWeight: number;
  bestE1rmReps: number;
  bestE1rmDate: string;
  bestReps: number;
  bestRepsWeight: number;
  bestRepsDate: string;
  latestPrDate: string;
  stats: ExStats;
}

export interface PrTimelineItem {
  id: string;
  name: string;
  primaryMuscle: string;
  isTimed: boolean;
  isUnilateral: boolean;
  date: string;
  kind: PrKind;
  valueLabel: string;
  deltaLabel: string;
  detailLabel: string;
  stats: ExStats;
}

export interface RecordsViewModel {
  hasStrength: boolean;
  bounds: DateBounds;
  records: ExercisePrRecord[];
  timeline: PrTimelineItem[];
  muscles: string[];
  kpis: {
    prsInRange: number;
    trackedExercises: number;
    latestPrDate?: string;
    latestPrName?: string;
  };
}

function buildExercisePrRecord(stats: ExStats, state: State, bounds: DateBounds): ExercisePrRecord | null {
  const sessions = stats.sessions.filter((sess) => inRange(sess.date, bounds));
  if (!sessions.length) return null;
  const traits = exerciseTraitsOf(stats.name, state.settings);
  const isTimed = traits.tracking === 'time';
  const primaryMuscle = musclesOf(stats.name, state.settings)?.p ?? '';

  let bestWeight = -1;
  let bestWeightReps = 0;
  let bestWeightDate = '';
  let bestE1rm = -1;
  let bestE1rmWeight = 0;
  let bestE1rmReps = 0;
  let bestE1rmDate = '';
  let bestReps = -1;
  let bestRepsWeight = 0;
  let bestRepsDate = '';

  for (const sess of sessions) {
    const active = workSetsOrAll(sess.sets);
    for (const s of active) {
      if (s.w > bestWeight || (s.w === bestWeight && s.r > bestWeightReps)) {
        bestWeight = s.w;
        bestWeightReps = s.r;
        bestWeightDate = sess.date;
      }
      if (s.r > bestReps || (s.r === bestReps && s.w > bestRepsWeight)) {
        bestReps = s.r;
        bestRepsWeight = s.w;
        bestRepsDate = sess.date;
      }
    }
    if (!isTimed && sess.e1rm > bestE1rm) {
      bestE1rm = sess.e1rm;
      bestE1rmWeight = sess.top;
      bestE1rmReps = sess.repsAtTop;
      bestE1rmDate = sess.date;
    }
  }

  const candidateDates = isTimed
    ? [bestWeight > 0 ? bestWeightDate : '', bestRepsDate]
    : [bestE1rmDate, bestWeightDate, bestWeight === 0 ? bestRepsDate : ''];
  const latestPrDate = candidateDates.filter(Boolean).sort().pop() ?? sessions[sessions.length - 1]?.date ?? '';

  return {
    name: stats.name,
    primaryMuscle,
    isTimed,
    isUnilateral: traits.unilateral,
    sessionsCount: sessions.length,
    bestWeight: Math.max(0, bestWeight),
    bestWeightReps,
    bestWeightDate,
    bestE1rm: isTimed ? 0 : Math.max(0, bestE1rm),
    bestE1rmWeight,
    bestE1rmReps,
    bestE1rmDate,
    bestReps: Math.max(0, bestReps),
    bestRepsWeight,
    bestRepsDate,
    latestPrDate,
    stats,
  };
}

function collectExerciseTimeline(stats: ExStats, state: State): PrTimelineItem[] {
  if (stats.sessions.length < 2) return [];
  const traits = exerciseTraitsOf(stats.name, state.settings);
  const isTimed = traits.tracking === 'time';
  const primaryMuscle = musclesOf(stats.name, state.settings)?.p ?? '';

  const sessionMaxReps = (sets: ExStats['sessions'][number]['sets']) =>
    Math.max(0, ...workSetsOrAll(sets).map((s) => s.r));

  let maxW = stats.sessions[0].top;
  let maxE1rm = stats.sessions[0].e1rm;
  let maxReps = sessionMaxReps(stats.sessions[0].sets);
  const out: PrTimelineItem[] = [];

  for (let i = 1; i < stats.sessions.length; i++) {
    const sess = stats.sessions[i];
    const curMaxReps = sessionMaxReps(sess.sets);
    if (isTimed) {
      if (sess.top > maxW + 0.05) {
        const prevMaxW = maxW;
        maxW = sess.top;
        if (curMaxReps > maxReps) maxReps = curMaxReps;
        out.push({
          id: `${stats.name}-${sess.date}-w`,
          name: stats.name,
          primaryMuscle,
          isTimed,
          isUnilateral: traits.unilateral,
          date: sess.date,
          kind: 'weight',
          valueLabel: `${r1(sess.top)} kg`,
          deltaLabel: `+${r1(sess.top - prevMaxW)} kg`,
          detailLabel: formatDurationSec(sess.repsAtTop),
          stats,
        });
      } else if (curMaxReps > maxReps) {
        const prevMaxReps = maxReps;
        maxReps = curMaxReps;
        out.push({
          id: `${stats.name}-${sess.date}-t`,
          name: stats.name,
          primaryMuscle,
          isTimed,
          isUnilateral: traits.unilateral,
          date: sess.date,
          kind: 'time',
          valueLabel: formatDurationSec(curMaxReps),
          deltaLabel: `+${formatDurationSec(curMaxReps - prevMaxReps)}`,
          detailLabel: sess.top > 0 ? `${r1(sess.top)} kg` : '',
          stats,
        });
      }
      continue;
    }

    const bwOnly = sess.top === 0 && maxW === 0;
    if (bwOnly) {
      if (curMaxReps > maxReps) {
        const prevMaxReps = maxReps;
        maxReps = curMaxReps;
        out.push({
          id: `${stats.name}-${sess.date}-r`,
          name: stats.name,
          primaryMuscle,
          isTimed,
          isUnilateral: traits.unilateral,
          date: sess.date,
          kind: 'reps',
          valueLabel: `${curMaxReps} reps`,
          deltaLabel: `+${curMaxReps - prevMaxReps} reps`,
          detailLabel: '',
          stats,
        });
      }
      continue;
    }

    const prevMaxW = maxW;
    const prevMaxE1rm = maxE1rm;
    const beatW = sess.top > maxW + 0.05;
    const beatE1rm = sess.e1rm > maxE1rm + 0.05;
    if (beatW) maxW = sess.top;
    if (beatE1rm) maxE1rm = sess.e1rm;
    if (curMaxReps > maxReps) maxReps = curMaxReps;

    if (beatW) {
      out.push({
        id: `${stats.name}-${sess.date}-w`,
        name: stats.name,
        primaryMuscle,
        isTimed,
        isUnilateral: traits.unilateral,
        date: sess.date,
        kind: 'weight',
        valueLabel: `${r1(sess.top)} kg`,
        deltaLabel: `+${r1(sess.top - prevMaxW)} kg`,
        detailLabel: `${r1(sess.top)}×${sess.repsAtTop}`,
        stats,
      });
    } else if (beatE1rm) {
      out.push({
        id: `${stats.name}-${sess.date}-e`,
        name: stats.name,
        primaryMuscle,
        isTimed,
        isUnilateral: traits.unilateral,
        date: sess.date,
        kind: 'e1rm',
        valueLabel: `${r1(sess.e1rm)} kg e1RM`,
        deltaLabel: `+${r1(sess.e1rm - prevMaxE1rm)} kg`,
        detailLabel: `${r1(sess.top)}×${sess.repsAtTop}`,
        stats,
      });
    }
  }
  return out;
}

/**
 * Construye el muro global de récords personales (`Mejores marcas` y `Cronología de PRs`).
 *
 * @param state - Estado global con historial analizado y rasgos de ejercicio.
 * @param opts - Filtros opcionales de búsqueda, grupo muscular y ordenación.
 * @returns Modelo derivado listo para `<RecordsView />`.
 */
export function buildRecordsViewModel(
  state: State,
  opts?: { query?: string; muscle?: string; sort?: RecordsSortKey },
): RecordsViewModel {
  const bounds = resolveRange(state, 'records', 'Todo');
  const qNorm = normalizeSelectionText(opts?.query ?? '');
  const tokens = qNorm ? qNorm.split(/\s+/) : [];
  const muscleFilter = opts?.muscle?.trim() ?? '';
  const sort: RecordsSortKey = opts?.sort ?? 'recent';

  const allRecords: ExercisePrRecord[] = [];
  const allTimeline: PrTimelineItem[] = [];
  const muscleSet = new Set<string>();

  for (const stats of state.analysis.exercises.values()) {
    const rec = buildExercisePrRecord(stats, state, bounds);
    if (!rec) continue;
    if (rec.primaryMuscle) muscleSet.add(rec.primaryMuscle);
    allRecords.push(rec);
    for (const item of collectExerciseTimeline(stats, state)) {
      if (inRange(item.date, bounds)) allTimeline.push(item);
    }
  }

  const matchesFilter = (name: string, primaryMuscle: string) => {
    if (muscleFilter && primaryMuscle !== muscleFilter) return false;
    if (!tokens.length) return true;
    const hay = normalizeSelectionText(`${name} ${primaryMuscle}`);
    return tokens.every((tk) => hay.includes(tk));
  };

  const records = allRecords
    .filter((r) => matchesFilter(r.name, r.primaryMuscle))
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, getLocale());
      if (sort === 'e1rm') return b.bestE1rm - a.bestE1rm || b.bestWeight - a.bestWeight;
      if (sort === 'weight') return b.bestWeight - a.bestWeight || b.bestE1rm - a.bestE1rm;
      return b.latestPrDate.localeCompare(a.latestPrDate) || b.sessionsCount - a.sessionsCount;
    });

  const timeline = allTimeline
    .filter((item) => matchesFilter(item.name, item.primaryMuscle))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, getLocale()));

  const latestGlobal = [...allTimeline].sort((a, b) => b.date.localeCompare(a.date))[0];
  const muscles = [...muscleSet].sort((a, b) => a.localeCompare(b, getLocale()));

  return {
    hasStrength: state.strength.length > 0,
    bounds,
    records,
    timeline,
    muscles,
    kpis: {
      prsInRange: allTimeline.length,
      trackedExercises: allRecords.length,
      latestPrDate: latestGlobal?.date,
      latestPrName: latestGlobal?.name,
    },
  };
}
