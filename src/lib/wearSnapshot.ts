import { DEFAULT_WEIGHT_STEP, type DayName, type RoutineEx, type RoutineSetSpec, type SetRec, type Settings } from '../types';
import {
  exerciseTraitsOf,
  findAnalyzedExercise,
  formatDurationSec,
  isoWeekStart,
  musclesOf,
  type Analysis,
  type ExSession,
} from './analysis';
import { getCatalogExercises, norm, ROUTINE_COLORS, todayIso } from './seed';

/** Límite seguro en bytes UTF-8 para publicar el snapshot en Wear OS Data Layer (`100 KB` máximo de plataforma). */
export const WEAR_SNAPSHOT_MAX_BYTES = 60_000;
const MAX_RECENT_SESSIONS = 5;
const MAX_HISTORY_PER_EX = 4;
const MAX_CATALOG_ENTRIES = 150;
const MAX_NOTE_CHARS = 200;

/** Entrada estructural mínima para construir el snapshot sin acoplarse a `src/store` ni `src/ui`. */
export interface WearSnapshotInput {
  settings: Settings;
  analysis: Analysis;
}

export interface WearRecentSession {
  id: string;
  day: string;
  date: string;
  durMin: number;
  tonnageKg: number;
  sets: number;
  avgHr?: number;
  maxHr?: number;
}

export interface WearWeeklySummary {
  targetDays: number;
  completedDays: number;
  weekDaysMask: boolean[];
  todayWeekday: number;
  lastSession?: WearRecentSession;
  recentSessions: WearRecentSession[];
}

export interface WearExerciseHistoryEntry {
  date: string;
  summary: string;
  sets: SetRec[];
}

export interface WearRoutineExercise {
  name: string;
  sets: number;
  reps: number;
  repsMax?: number;
  restSec: number;
  setPlan?: RoutineSetSpec[];
  weightStep: number;
  unilateral: boolean;
  tracking: 'reps' | 'time';
  fixedNote?: string;
  lastSets: SetRec[];
  history: WearExerciseHistoryEntry[];
  maxE1rm?: number;
  maxWeight?: number;
}

export interface WearRoutineItem {
  name: string;
  sub?: string;
  color?: string;
  weekdays?: number[];
  lastDate?: string;
  exercises: WearRoutineExercise[];
}

export interface WearCatalogEntry {
  name: string;
  muscle: string;
  weightStep: number;
  unilateral: boolean;
  tracking: 'reps' | 'time';
  lastSets?: SetRec[];
  recentScore?: number;
}

export interface WearSnapshotV1 {
  schemaVersion: 1;
  generatedAt: number;
  suggestedRoutine?: string;
  weeklySummary: WearWeeklySummary;
  routines: WearRoutineItem[];
  catalog: WearCatalogEntry[];
}

export interface SerializedWearSnapshot {
  json: string;
  hash: string;
  bytes: number;
}

function isoWeekday(isoDate: string): number {
  const wd = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return (wd + 6) % 7;
}

function addIsoDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function fmtNumCompact(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return String(rounded).replace('.', ',');
}

function cleanSet(s: SetRec): SetRec {
  return {
    w: Math.max(0, Number(s.w) || 0),
    r: Math.max(1, Math.round(Number(s.r) || 1)),
    ...(s.rL != null && s.rR != null && Math.round(s.rL) !== Math.round(s.rR)
      ? { rL: Math.round(s.rL), rR: Math.round(s.rR) }
      : {}),
    ...(s.restSec != null && Number.isFinite(s.restSec) && s.restSec >= 0 ? { restSec: Math.round(s.restSec) } : {}),
    ...(s.rir != null && Number.isFinite(s.rir) && s.rir >= 0 && s.rir <= 10 ? { rir: Math.round(s.rir) } : {}),
    ...(s.kind ? { kind: s.kind } : {}),
  };
}

function preloadSetsForRoutineEx(
  target: RoutineEx,
  lastSets: SetRec[],
  isTimed: boolean,
): SetRec[] {
  const fallbackReps = target.reps === 10 && isTimed ? 30 : target.reps;
  if (target.setPlan?.length) {
    const warmHist = lastSets.filter((s) => s.kind === 'W');
    const dropHist = lastSets.filter((s) => s.kind === 'D');
    const mainHist = lastSets.filter((s) => s.kind !== 'W' && s.kind !== 'D');
    const fallbackW = mainHist[0]?.w ?? lastSets[0]?.w ?? 0;
    let wi = 0;
    let di = 0;
    let mi = 0;
    return target.setPlan.map((spec) => {
      const match = spec.kind === 'W'
        ? warmHist[wi++]
        : spec.kind === 'D'
          ? (dropHist[di++] ?? lastSets.find((s) => s.kind === 'D'))
          : (mainHist[mi++] ?? mainHist[mainHist.length - 1]);
      const baseReps = spec.reps ?? target.reps ?? fallbackReps;
      const w = match?.w ?? (spec.kind === 'W' ? Math.round((fallbackW * 0.5) / 2.5) * 2.5 : fallbackW);
      const r = match?.r ?? baseReps;
      return cleanSet({ w, r, ...(spec.kind !== 'S' ? { kind: spec.kind } : {}) });
    });
  }
  if (lastSets.length) {
    return lastSets.map(cleanSet);
  }
  return Array.from({ length: Math.max(1, target.sets) }, () => ({ w: 0, r: fallbackReps }));
}

function formatHistorySummary(sets: SetRec[], isTimed: boolean): string {
  const work = sets.filter((s) => s.kind !== 'W');
  const active = work.length ? work : sets;
  if (!active.length) return '';
  const firstW = active[0].w;
  const sameW = active.every((s) => s.w === firstW);
  if (sameW) {
    const repsList = active.map((s) => (isTimed ? formatDurationSec(s.r) : String(s.r))).join(', ');
    if (isTimed && firstW <= 0) return repsList;
    return `${fmtNumCompact(firstW)}×${repsList}`;
  }
  return active
    .map((s) => {
      const rStr = isTimed ? formatDurationSec(s.r) : String(s.r);
      return isTimed && s.w <= 0 ? rStr : `${fmtNumCompact(s.w)}×${rStr}`;
    })
    .join(', ');
}

function buildExerciseHistory(sessions: ExSession[], isTimed: boolean, limit = MAX_HISTORY_PER_EX): WearExerciseHistoryEntry[] {
  return sessions
    .slice(-limit)
    .reverse()
    .map((sess) => ({
      date: sess.date,
      summary: formatHistorySummary(sess.sets, isTimed),
      sets: sess.sets.map(cleanSet),
    }));
}

function pickSuggestedRoutine(input: WearSnapshotInput, routineList: DayName[], today: string): string | undefined {
  if (!routineList.length) return undefined;
  const hasSchedule = routineList.some((d) => Boolean(input.settings.routineMeta?.[d]?.weekdays?.length));
  if (hasSchedule) {
    const trainedToday = input.analysis.sessions.some((s) => s.date === today);
    const todayWd = isoWeekday(today);
    const todayRoutine = routineList.find((d) => input.settings.routineMeta?.[d]?.weekdays?.includes(todayWd));
    if (todayRoutine && !trainedToday) return todayRoutine;
    for (let offset = 1; offset <= 7; offset++) {
      const wd = (todayWd + offset) % 7;
      const found = routineList.find((d) => input.settings.routineMeta?.[d]?.weekdays?.includes(wd));
      if (found) return found;
    }
  }
  const lastWithRoutine = input.analysis.sessions.findLast((s) => s.day && routineList.includes(s.day));
  if (!lastWithRoutine?.day) return routineList[0];
  const idx = routineList.indexOf(lastWithRoutine.day);
  return routineList[(idx + 1) % routineList.length];
}

function resolveWeightStep(name: string, settings: Settings): number {
  const k = norm(name);
  const saved = settings.weightSteps?.[k];
  return typeof saved === 'number' && Number.isFinite(saved) && saved > 0 ? saved : DEFAULT_WEIGHT_STEP;
}

function buildWeeklySummary(input: WearSnapshotInput, routineList: DayName[], today: string): WearWeeklySummary {
  const weekStart = isoWeekStart(today);
  const trainedDates = new Set(input.analysis.sessions.map((s) => s.date));
  const weekDaysMask = Array.from({ length: 7 }, (_, i) => trainedDates.has(addIsoDays(weekStart, i)));
  const completedDays = weekDaysMask.filter(Boolean).length;
  const targetDays = input.settings.profile.daysPerWeek ?? Math.max(1, routineList.length || 3);
  const recentSessions: WearRecentSession[] = input.analysis.sessions
    .slice(-MAX_RECENT_SESSIONS)
    .reverse()
    .map((s) => ({
      id: s.id,
      day: s.day ?? 'Libre',
      date: s.date,
      durMin: Math.round(s.durMin ?? 0),
      tonnageKg: Math.round(s.tonnageKg),
      sets: s.sets,
      ...(s.avgHr != null ? { avgHr: Math.round(s.avgHr) } : {}),
      ...(s.maxHr != null ? { maxHr: Math.round(s.maxHr) } : {}),
    }));

  return {
    targetDays,
    completedDays,
    weekDaysMask,
    todayWeekday: isoWeekday(today),
    ...(recentSessions[0] ? { lastSession: recentSessions[0] } : {}),
    recentSessions,
  };
}

function buildCatalog(input: WearSnapshotInput, routineList: DayName[]): WearCatalogEntry[] {
  const byNorm = new Map<string, { name: string; score: number }>();
  const aliases = input.settings.aliases;
  const hidden = new Set((input.settings.hiddenExercises ?? []).map((h) => norm(h)));
  const add = (rawName: string, score: number) => {
    let name = rawName.trim();
    for (let seen = new Set<string>(); aliases[name] && !seen.has(name) && seen.size < 10; name = aliases[name]) {
      seen.add(name);
    }
    if (!name || name.startsWith('Samsung #')) return;
    const k = norm(name);
    if (!k) return;
    const prev = byNorm.get(k);
    if (!prev) {
      byNorm.set(k, { name, score });
    } else if (score > prev.score) {
      byNorm.set(k, { name: prev.name, score });
    }
  };

  for (const day of routineList) {
    for (const ex of input.settings.routines[day] ?? []) add(ex.name, 100);
  }
  const analyzedValues = [...input.analysis.exercises.values()];
  for (const ex of analyzedValues) {
    const recency = ex.last?.date ? Date.parse(`${ex.last.date}T00:00:00Z`) || 0 : 0;
    add(ex.name, 50 + Math.min(40, ex.n * 2) + (recency > 0 ? 1 : 0));
  }
  const lang = input.settings.language === 'en' ? 'en' : 'es';
  for (const name of getCatalogExercises(lang)) {
    if (!hidden.has(norm(name))) add(name, 10);
  }

  return [...byNorm.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, lang))
    .slice(0, MAX_CATALOG_ENTRIES)
    .map(({ name, score }) => {
      const traits = exerciseTraitsOf(name, input.settings);
      const stats = findAnalyzedExercise(input.analysis, name);
      const lastSets = stats?.last?.sets?.length ? stats.last.sets.map(cleanSet) : undefined;
      return {
        name,
        muscle: musclesOf(name, input.settings)?.p ?? 'Otros',
        weightStep: resolveWeightStep(name, input.settings),
        unilateral: traits.unilateral,
        tracking: traits.tracking,
        ...(lastSets ? { lastSets } : {}),
        recentScore: score,
      };
    });
}

function fnv1aHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Construye una instantánea compacta `WearSnapshotV1` con el resumen semanal,
 * las rutinas (con historial, traits y paso de peso) y el catálogo prioritario para Wear OS.
 *
 * @param input - Ajustes y análisis actualizados del usuario.
 * @param today - Fecha local `YYYY-MM-DD` (inyectable para tests deterministas).
 * @param generatedAt - Marca temporal epoch ms (inyectable para hashes reproducibles en tests).
 */
export function buildWearSnapshot(
  input: WearSnapshotInput,
  today = todayIso(),
  generatedAt = Date.now(),
): WearSnapshotV1 {
  const routineList = Object.keys(input.settings.routines);
  const lastByDay = new Map<string, string>();
  for (const s of input.analysis.sessions) {
    if (s.day) lastByDay.set(s.day, s.date);
  }

  const routines: WearRoutineItem[] = routineList.map((day, idx) => {
    const meta = input.settings.routineMeta?.[day];
    const exList = input.settings.routines[day] ?? [];
    const exercises: WearRoutineExercise[] = exList.map((ex) => {
      const traits = exerciseTraitsOf(ex.name, input.settings);
      const isTimed = traits.tracking === 'time';
      const stats = findAnalyzedExercise(input.analysis, ex.name);
      const rawLastSets = stats?.last?.sets ?? [];
      const fixedNote = input.settings.notes[ex.name]?.trim().slice(0, MAX_NOTE_CHARS);
      return {
        name: ex.name,
        sets: ex.sets,
        reps: ex.reps,
        ...(ex.repsMax != null ? { repsMax: ex.repsMax } : {}),
        restSec: ex.restSec ?? 90,
        ...(ex.setPlan?.length ? { setPlan: ex.setPlan } : {}),
        weightStep: resolveWeightStep(ex.name, input.settings),
        unilateral: traits.unilateral,
        tracking: traits.tracking,
        ...(fixedNote ? { fixedNote } : {}),
        lastSets: preloadSetsForRoutineEx(ex, rawLastSets, isTimed),
        history: stats ? buildExerciseHistory(stats.sessions, isTimed, MAX_HISTORY_PER_EX) : [],
        ...(stats && stats.maxE1rm > 0 ? { maxE1rm: Math.round(stats.maxE1rm * 10) / 10 } : {}),
        ...(stats && stats.maxWeight > 0 ? { maxWeight: Math.round(stats.maxWeight * 10) / 10 } : {}),
      };
    });
    const lastDate = lastByDay.get(day);
    return {
      name: day,
      ...(meta?.sub ? { sub: meta.sub } : {}),
      color: meta?.color ?? ROUTINE_COLORS[idx % ROUTINE_COLORS.length],
      ...(meta?.weekdays?.length ? { weekdays: meta.weekdays } : {}),
      ...(lastDate ? { lastDate } : {}),
      exercises,
    };
  });

  const suggestedRoutine = pickSuggestedRoutine(input, routineList, today);
  return {
    schemaVersion: 1,
    generatedAt,
    ...(suggestedRoutine ? { suggestedRoutine } : {}),
    weeklySummary: buildWeeklySummary(input, routineList, today),
    routines,
    catalog: buildCatalog(input, routineList),
  };
}

/**
 * Serializa el snapshot a JSON garantizando un tamaño máximo de `WEAR_SNAPSHOT_MAX_BYTES` (`60 KB`).
 * El `hash` ignora `generatedAt` para detectar únicamente cambios reales de contenido.
 */
export function serializeWearSnapshot(snapshot: WearSnapshotV1): SerializedWearSnapshot {
  const work: WearSnapshotV1 = {
    ...snapshot,
    routines: snapshot.routines.map((r) => ({
      ...r,
      exercises: r.exercises.map((e) => ({ ...e, history: [...e.history] })),
    })),
    catalog: [...snapshot.catalog],
  };

  let json = JSON.stringify(work);
  let bytes = utf8ByteLength(json);

  // Paso 1: recortar progresivamente entradas menos prioritarias del catálogo.
  while (bytes > WEAR_SNAPSHOT_MAX_BYTES && work.catalog.length > 0) {
    const drop = Math.max(10, Math.ceil(work.catalog.length * 0.25));
    work.catalog = work.catalog.slice(0, Math.max(0, work.catalog.length - drop));
    json = JSON.stringify(work);
    bytes = utf8ByteLength(json);
  }

  // Paso 2: limitar historial por ejercicio a 3 sesiones y luego a menos si aún excede 60 KB.
  for (const maxHist of [3, 2, 1, 0]) {
    if (bytes <= WEAR_SNAPSHOT_MAX_BYTES) break;
    work.routines = work.routines.map((r) => ({
      ...r,
      exercises: r.exercises.map((e) => ({ ...e, history: e.history.slice(0, maxHist) })),
    }));
    json = JSON.stringify(work);
    bytes = utf8ByteLength(json);
  }

  // Paso 3: último recurso, omitir notas fijas si el usuario tiene rutinas muy grandes.
  if (bytes > WEAR_SNAPSHOT_MAX_BYTES) {
    work.routines = work.routines.map((r) => ({
      ...r,
      exercises: r.exercises.map(({ fixedNote: _note, ...rest }) => rest),
    }));
    json = JSON.stringify(work);
    bytes = utf8ByteLength(json);
  }

  const { generatedAt: _ts, ...contentOnly } = work;
  const hash = fnv1aHash(JSON.stringify(contentOnly));
  return { json, hash, bytes };
}
