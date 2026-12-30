import { t } from '../i18n';
import { effectiveLoadKg, findAnalyzedExercise, isTimedExercise, isWorkSet, latestBodyWeight, loadTypeOf } from '../lib/analysis';
import { isValidIsoDate, norm } from '../lib/seed';
import type { DayName, LiveWorkout, LogDraft, LogExDraft, StrengthRow } from '../types';
import type { State, WorkoutSummary } from '../ui/shared';
import { persistRecords, removeRecords } from './demoSafeStorage';
import { isCompletedSet } from './draftSetHelpers';
import { compareExerciseProgress, formatSetsSummary, formatSessionDelta } from './sessionProgress';

/** Datos mínimos de una sesión (`LiveWorkout` o `LogDraft`) para calcular el resumen post-entreno. */
export interface WorkoutSummarySource {
  day: DayName | 'Libre';
  date: string;
  exercises: LogExDraft[];
  startedAt?: number;
}

/** Parámetros para persistir una sesión completada en IndexedDB y cola de sync. */
export interface PersistSessionOpts {
  sessionId: string;
  day: DayName | 'Libre';
  date: string;
  exercises: LogExDraft[];
  replaceExisting?: boolean;
  defaultDurPerEx?: number;
  tsBase?: number;
}

/**
 * Convierte el borrador en filas `StrengthRow` válidas y las guarda en IndexedDB.
 *
 * @param state - Estado global con historial previo.
 * @param opts - Datos de la sesión a persistir.
 * @param onToast - Callback para avisar al usuario si falta fecha o series.
 * @returns Número de ejercicios guardados (`0` si se canceló por validación).
 */
export async function persistCompletedSession(
  state: State,
  opts: PersistSessionOpts,
  onToast: (msg: string) => void,
): Promise<number> {
  if (!isValidIsoDate(opts.date)) {
    onToast(t('workout.invalidDate'));
    return 0;
  }
  const rows: StrengthRow[] = [];
  const usedIds = new Set<string>();
  const fallbackTs = opts.tsBase ?? (Date.parse(`${opts.date}T12:00:00Z`) || Date.now());
  for (let i = 0; i < opts.exercises.length; i++) {
    const ex = opts.exercises[i];
    const sets = ex.sets
      .filter(isCompletedSet)
      .map((s) => {
        const hasAsymSides =
          s.rL != null &&
          s.rR != null &&
          Number.isFinite(s.rL) &&
          Number.isFinite(s.rR) &&
          s.rL >= 0 &&
          s.rR >= 0 &&
          Math.round(s.rL) !== Math.round(s.rR);
        return {
          w: Math.max(0, Number(s.w) || 0),
          r: Math.max(1, Math.round(Number(s.r) || 0)),
          ...(hasAsymSides ? { rL: Math.round(s.rL!), rR: Math.round(s.rR!) } : {}),
          ...(s.restSec != null && Number.isFinite(s.restSec) && s.restSec >= 0 ? { restSec: Math.round(s.restSec) } : {}),
          ...(s.rir != null && Number.isFinite(s.rir) && s.rir >= 0 && s.rir <= 10 ? { rir: Math.round(s.rir) } : {}),
          ...(s.kind === 'W' || s.kind === 'F' || s.kind === 'D' ? { kind: s.kind } : {}),
        };
      });
    if (!sets.length) continue;
    const durMin = ex.meta?.durMin ?? opts.defaultDurPerEx;
    const slug = norm(ex.name) || encodeURIComponent(ex.name.trim()).replace(/%/g, '').slice(0, 24) || 'ex';
    let rowId = ex.meta?.id ?? `${opts.sessionId}-${slug}`;
    if (usedIds.has(rowId)) {
      let n = 2;
      while (usedIds.has(`${rowId}-${n}`)) n++;
      rowId = `${rowId}-${n}`;
    }
    usedIds.add(rowId);
    rows.push({
      id: rowId,
      sessionId: opts.sessionId,
      ts: ex.meta?.ts ?? fallbackTs + i * 1000,
      date: opts.date,
      ref: `name:${ex.name.trim()}`,
      sets,
      ...(durMin != null ? { durMin } : {}),
      ...(ex.meta?.avgHr != null ? { avgHr: ex.meta.avgHr } : {}),
      ...(ex.meta?.maxHr != null ? { maxHr: ex.meta.maxHr } : {}),
      ...(ex.meta?.minHr != null ? { minHr: ex.meta.minHr } : {}),
      ...(ex.meta?.kcal != null ? { kcal: ex.meta.kcal } : {}),
      ...(ex.note.trim() ? { note: ex.note.trim() } : {}),
      ...(opts.day !== 'Libre' ? { day: opts.day } : {}),
    });
  }
  if (!rows.length) {
    onToast(t('workout.needOneSet'));
    return 0;
  }
  if (opts.replaceExisting) {
    const legacySid = `manual-${opts.date}`;
    const oldRows = state.strength.filter(
      (r) =>
        r.sessionId === opts.sessionId ||
        (r.id.startsWith('manual-') && r.sessionId === legacySid && (r.day ?? 'Libre') === opts.day),
    );
    if (oldRows.length) {
      await removeRecords(state, 'strength', oldRows.map((r) => ({ key: r.id, date: r.date })));
    }
  }
  await persistRecords(state, 'strength', rows);
  return rows.length;
}

/**
 * Resume volumen, series y nuevos récords personales de una sesión completada.
 *
 * @param state - Estado global con estadísticas previas.
 * @param source - Sesión en vivo (`LiveWorkout`) o borrador manual (`LogDraft`) recién completado.
 * @param savedExercises - Número de ejercicios persistidos.
 * @returns Resumen listo para mostrar en `<WorkoutSummaryModal />`.
 */
export function buildWorkoutSummary(
  state: State,
  source: LiveWorkout | LogDraft | WorkoutSummarySource,
  savedExercises: number,
  sessionId?: string,
  endedAt = Date.now(),
): WorkoutSummary {
  const validEx = source.exercises
    .filter((e) => e.sets.some(isCompletedSet))
    .sort((a, b) => (a.meta?.ts ?? Number.MAX_SAFE_INTEGER) - (b.meta?.ts ?? Number.MAX_SAFE_INTEGER));
  const metaDurSum = validEx.reduce((acc, ex) => acc + (ex.meta?.durMin ?? 0), 0);
  const durationMin = source.startedAt != null
    ? Math.max(1, Math.round((endedAt - source.startedAt) / 60000))
    : metaDurSum > 0
      ? Math.max(1, Math.round(metaDurSum))
      : undefined;
  const bw = latestBodyWeight(state.measures);
  let sets = 0;
  let tonnageKg = 0;
  let totalReps = 0;
  const prNames: string[] = [];
  const plannedList = source.day !== 'Libre' ? (state.settings.routines[source.day] ?? []) : null;
  const plannedNorms = plannedList ? new Set(plannedList.map((r) => norm(r.name))) : null;
  const extraExercises: NonNullable<WorkoutSummary['extraExercises']> = [];
  const exerciseItems: NonNullable<WorkoutSummary['exerciseItems']> = [];
  for (const ex of validEx) {
    const doneSets = ex.sets.filter(isCompletedSet);
    const workSets = doneSets.filter(isWorkSet);
    const countedSets = workSets.filter((s) => s.kind !== 'D');
    const effSets = countedSets.length ? countedSets : workSets;
    const loadType = loadTypeOf(ex.name, state.settings);
    const timed = isTimedExercise(ex.name, state.settings);
    const activeForStats = workSets.length ? workSets : doneSets;
    const exReps = activeForStats.reduce((sum, s) => sum + s.r, 0);
    let exTonnage = 0;
    if (!timed) {
      for (const s of workSets) exTonnage += effectiveLoadKg(s.w, loadType, bw) * s.r;
    }

    sets += workSets.length;
    tonnageKg += exTonnage;
    totalReps += timed ? 0 : exReps;
    if (plannedNorms && !plannedNorms.has(norm(ex.name))) {
      extraExercises.push({ name: ex.name, sets: workSets.length || doneSets.length, reps: effSets[0]?.r ?? doneSets[0]?.r ?? 10 });
    }
    const prev = findAnalyzedExercise(state.analysis, ex.name);
    const prevSessions = prev ? prev.sessions.filter((s) => s.date < source.date) : [];
    const prog = compareExerciseProgress(activeForStats, prevSessions, loadType, timed);
    if (prog.isPr) prNames.push(ex.name);
    exerciseItems.push({
      name: ex.name,
      setsSummary: formatSetsSummary(activeForStats, loadType, timed),
      setsCount: activeForStats.length,
      tonnageKg: Math.round(exTonnage),
      totalReps: exReps,
      deltaLabel: prog.deltaLabel,
      tone: prog.tone,
      isPr: prog.isPr,
    });
  }

  const roundedTonnage = Math.round(tonnageKg);
  const prevRoutineSess = source.day !== 'Libre'
    ? state.analysis.sessions.findLast((s) => s.day === source.day && s.id !== sessionId && s.date <= source.date)
    : undefined;
  const prevSetsDelta = formatSessionDelta(sets, prevRoutineSess?.sets, 'sets');
  let prevVolumeDelta = roundedTonnage > 0
    ? formatSessionDelta(roundedTonnage, prevRoutineSess?.tonnageKg, 'kg')
    : undefined;
  if (!prevVolumeDelta && roundedTonnage === 0 && totalReps > 0 && prevRoutineSess) {
    const prevReps = state.strength
      .filter((r) => r.sessionId === prevRoutineSess.id)
      .reduce((acc, r) => acc + r.sets.filter((s) => s.kind !== 'W' && s.r > 0).reduce((a, s) => a + s.r, 0), 0);
    if (prevReps > 0) prevVolumeDelta = formatSessionDelta(totalReps, prevReps, 'reps');
  }

  return {
    ...(sessionId ? { sessionId } : {}),
    ...(source.date ? { date: source.date } : {}),
    day: source.day,
    ...(durationMin != null ? { durationMin } : {}),
    exercises: savedExercises,
    sets,
    tonnageKg: roundedTonnage,
    totalReps,
    ...(plannedList?.length ? { plannedExercises: plannedList.length } : {}),
    ...(prevSetsDelta ? { prevSetsDelta } : {}),
    ...(prevVolumeDelta ? { prevVolumeDelta } : {}),
    prNames,
    ...(exerciseItems.length ? { exerciseItems } : {}),
    ...(extraExercises.length ? { extraExercises } : {}),
  };
}
