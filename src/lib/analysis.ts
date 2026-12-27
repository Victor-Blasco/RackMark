import { t, tPlural } from '../i18n';
import type { DayName, ExerciseTrait, LoadType, Settings, StrengthRow, MuscleMap, Measure, RoutineEx, SetRec } from '../types';
import { formatRepsTarget, targetMainSetsCount } from './routineTarget';
import { BUILTIN_REF_NAMES, DEFAULT_EXERCISE_TRAITS, DEFAULT_LOAD_TYPES, DEFAULT_MUSCLES, MUSCLE_DAY, isValidIsoDate, norm, todayIso } from './seed';

export const epley = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30));
export const isWorkSet = (s: SetRec) => s.kind !== 'W';
export const isCountedSet = (s: SetRec) => s.kind !== 'W' && s.kind !== 'D';
/** Crédito de series efectivas: calentamiento = 0, dropset = 0,5, serie normal/fallo = 1. */
export const effectiveSetCredit = (s: SetRec) => (s.kind === 'W' ? 0 : s.kind === 'D' ? 0.5 : 1);
/** Suma series efectivas redondeando a 1 decimal. */
export const countEffectiveSets = (sets: SetRec[]) =>
  Math.round(sets.reduce((sum, s) => sum + effectiveSetCredit(s), 0) * 10) / 10;
/** Devuelve solo las series de trabajo (o todas si únicamente hay calentamiento). */
export const workSetsOrAll = (sets: SetRec[]) => {
  const work = sets.filter(isWorkSet);
  return work.length ? work : sets;
};
/** Formatea segundos como etiqueta compacta (`45s`, `1m`, `1m 30s`). */
export function formatDurationSec(sec: number): string {
  const clean = Math.max(0, Math.round(sec));
  if (clean < 60) return `${clean}s`;
  const m = Math.floor(clean / 60);
  const rem = clean % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

/** Formatea un par peso/reps o peso/segundos de una serie (`80×8`, `20×10/8`, `45s`, `45s/35s`). */
export function formatSetValue(
  w: number,
  r: number,
  isTimed = false,
  fmtNum: (n: number) => string = (n) => String(n),
  sides?: { rL?: number; rR?: number },
): string {
  const hasAsym = sides?.rL != null && sides?.rR != null && sides.rL !== sides.rR;
  if (isTimed) {
    const tLabel = hasAsym
      ? `${formatDurationSec(sides.rL!)}/${formatDurationSec(sides.rR!)}`
      : formatDurationSec(r);
    return w > 0 ? `${fmtNum(w)}×${tLabel}` : tLabel;
  }
  const rLabel = hasAsym ? `${sides.rL}/${sides.rR}` : `${r}`;
  return `${fmtNum(w)}×${rLabel}`;
}

/** Formatea las series de trabajo como texto compacto (`80×8 · 82,5×6`, `20×10/8` o `45s · 60s`). */
export const formatWorkSetsText = (
  sets: SetRec[],
  fmtNum: (n: number) => string = (n) => String(n),
  isTimed = false,
) => workSetsOrAll(sets).map((s) => formatSetValue(s.w, s.r, isTimed, fmtNum, { rL: s.rL, rR: s.rR })).join(' · ');
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

export function resolveName(ref: string, s: Settings): string {
  let n = ref.startsWith('name:')
    ? ref.slice(5)
    : (s.refNames[ref] ?? s.customNames[ref] ?? BUILTIN_REF_NAMES[ref] ?? `Samsung ${ref.replace('type:', '#')}`);
  const seen = new Set<string>();
  while (s.aliases[n] && !seen.has(n) && seen.size < 10) {
    seen.add(n);
    n = s.aliases[n];
  }
  return n;
}

export function musclesOf(name: string, s: Settings): MuscleMap | null {
  const k = norm(name);
  return s.muscles[k] ?? DEFAULT_MUSCLES[k] ?? null;
}

/** Devuelve el tipo de carga configurado para un ejercicio (`external`, `weighted` o `assisted`). */
export function loadTypeOf(name: string, s: Settings): LoadType {
  const k = norm(name);
  return s.loadTypes?.[k] ?? DEFAULT_LOAD_TYPES[k] ?? 'external';
}

/** Devuelve los rasgos configurados (`tracking: 'reps' | 'time'` y `unilateral`) para un ejercicio. */
export function exerciseTraitsOf(name: string, s: Settings): Required<ExerciseTrait> {
  const k = norm(name);
  const def = DEFAULT_EXERCISE_TRAITS[k];
  const saved = s.exerciseTraits?.[k];
  return {
    tracking: saved?.tracking ?? def?.tracking ?? 'reps',
    unilateral: saved?.unilateral ?? def?.unilateral ?? false,
  };
}

/** Comprueba si el ejercicio se mide por tiempo (segundos) en lugar de repeticiones. */
export const isTimedExercise = (name: string, s: Settings): boolean =>
  exerciseTraitsOf(name, s).tracking === 'time';

/** Comprueba si el ejercicio está marcado como unilateral (`c/lado`). */
export const isUnilateralExercise = (name: string, s: Settings): boolean =>
  exerciseTraitsOf(name, s).unilateral;

/** Obtiene el peso corporal más reciente registrado en `measures` (en kg). */
export function latestBodyWeight(measures: Measure[]): number | null {
  let latestDate = '';
  let latestW: number | null = null;
  for (const m of measures) {
    if (m.weight != null && m.weight > 0 && m.date >= latestDate) {
      latestDate = m.date;
      latestW = m.weight;
    }
  }
  return latestW;
}

/** Calcula la carga total real en kg considerando peso corporal si el ejercicio es lastrado o asistido. */
export function effectiveLoadKg(w: number, loadType: LoadType, bodyWeightKg: number | null): number {
  const clean = Math.max(0, w);
  if (bodyWeightKg == null) return clean;
  if (loadType === 'weighted') return round(bodyWeightKg + clean, 1);
  if (loadType === 'assisted') return round(Math.max(0, bodyWeightKg - clean), 1);
  return clean;
}

export interface ExSession {
  date: string; sets: SetRec[];
  top: number; repsAtTop: number; volume: number; e1rm: number;
  avgHr?: number; maxHr?: number; durMin?: number; kcal?: number;
  note?: string;
}
export type AnalysisStatusCode =
  | 'no_data'
  | 'add_load_or_reps'
  | 'pr_reps'
  | 'progressing_reps'
  | 'stalled'
  | 'consolidating'
  | 'raise_load'
  | 'progressing_kg'
  | 'load_change'
  | 'pr_e1rm'
  | 'adjust_low_reps';

export interface ExStats {
  name: string; day: DayName | null; target?: RoutineEx;
  sessions: ExSession[]; last?: ExSession; n: number;
  maxWeight: number; maxE1rm: number;
  avgHr?: number; maxHr?: number;
  statusCode?: AnalysisStatusCode;
  status: string; statusColor: 'emeraldGreen' | 'electricBlue' | 'coralRed' | 'amberGold' | 'gray';
  prescription: string;
}
export interface Session {
  id: string; date: string; day: DayName | null; exercises: string[]; sets: number; tonnageKg: number;
  avgHr?: number; maxHr?: number; durMin?: number; kcal?: number;
}

export interface Analysis {
  exercises: Map<string, ExStats>;
  sessions: Session[];
  byDay: Record<DayName, ExStats[]>;
  unmapped: { ref: string; n: number; last: string }[];
}

function dayOfExercise(name: string, s: Settings): DayName | null {
  const k = norm(name);
  const routineKeys = Object.keys(s.routines);
  for (const d of routineKeys) if (s.routines[d]?.some((e) => norm(e.name) === k)) return d;
  const m = musclesOf(name, s);
  const mapped = m ? (MUSCLE_DAY[m.p] ?? null) : null;
  return mapped && s.routines[mapped] ? mapped : null;
}

function targetOf(name: string, s: Settings): { day: DayName; t: RoutineEx } | null {
  const k = norm(name);
  for (const d of Object.keys(s.routines)) {
    const t = s.routines[d]?.find((e) => norm(e.name) === k);
    if (t) return { day: d, t };
  }
  return null;
}

export function judge(
  sessions: ExSession[],
  target?: RoutineEx,
  isTimed = false,
): Pick<ExStats, 'statusCode' | 'status' | 'statusColor' | 'prescription'> {
  const last = sessions[sessions.length - 1];
  if (!last) {
    return {
      statusCode: 'no_data',
      status: t('analysis.statusNoData'),
      statusColor: 'gray',
      prescription: t('analysis.prescNoData'),
    };
  }
  const minReps = target?.reps ?? (isTimed ? 30 : 10);
  const maxReps = target?.repsMax && target.repsMax > minReps ? target.repsMax : minReps;
  const repsLabel = formatRepsTarget(minReps, target?.repsMax, isTimed);
  const nSets = targetMainSetsCount(target);
  const atTop = last.sets.filter((x) => isCountedSet(x) && x.w === last.top);
  const hit = atTop.length >= nSets && atTop.slice(0, nSets).every((x) => x.r >= maxReps);
  const missing = Math.max(0, nSets * maxReps - atTop.slice(0, nSets).reduce((a, b) => a + b.r, 0));

  if (isTimed) {
    const prev = sessions[sessions.length - 2];
    const maxSec = Math.max(...sessions.map((x) => x.repsAtTop));
    if (hit && last.top > 0) {
      const inc = last.top >= 40 ? 5 : 2.5;
      return {
        statusCode: 'raise_load',
        status: t('analysis.statusRaiseLoad'),
        statusColor: 'emeraldGreen',
        prescription: t('analysis.prescTimeRaise', { nSets, time: formatDurationSec(maxReps), top: last.top, next: last.top + inc }),
      };
    }
    if (sessions.length > 1 && last.repsAtTop >= maxSec && last.repsAtTop > (prev?.repsAtTop ?? 0)) {
      return {
        statusCode: 'pr_reps',
        status: t('analysis.statusPrTime'),
        statusColor: 'electricBlue',
        prescription: t('analysis.prescTimePr', { time: formatDurationSec(last.repsAtTop), nSets, target: repsLabel }),
      };
    }
    if (prev && (last.top > prev.top || (last.top === prev.top && last.repsAtTop > prev.repsAtTop))) {
      const d = last.top > prev.top ? `${round(last.top - prev.top)} kg` : formatDurationSec(last.repsAtTop - prev.repsAtTop);
      return {
        statusCode: 'progressing_reps',
        status: t('analysis.statusProgressingTime', { val: d }),
        statusColor: 'emeraldGreen',
        prescription: t('analysis.prescTimeProg', { time: formatDurationSec(last.repsAtTop), nSets, target: repsLabel }),
      };
    }
    const recent = sessions.slice(-4);
    if (recent.length === 4 && recent.every((x) => x.top === last.top) && recent[3].repsAtTop <= recent[0].repsAtTop) {
      return {
        statusCode: 'stalled',
        status: t('analysis.statusStalled'),
        statusColor: 'coralRed',
        prescription: t('analysis.prescTimeStalled'),
      };
    }
    return {
      statusCode: 'consolidating',
      status: t('analysis.statusConsolidating'),
      statusColor: 'amberGold',
      prescription: t('analysis.prescTimeConsol', { nSets, target: repsLabel }),
    };
  }

  if (last.top === 0) {
    if (hit) {
      return {
        statusCode: 'add_load_or_reps',
        status: t('analysis.statusAddLoadOrReps'),
        statusColor: 'emeraldGreen',
        prescription: t('analysis.prescBwHit', { nSets, maxReps, nextReps: maxReps + 2 }),
      };
    }
    const bwCmp = sessions.filter((x) => x.top === 0);
    const bwPrev = bwCmp[bwCmp.length - 2];
    const bwMaxReps = Math.max(...bwCmp.map((x) => x.repsAtTop));
    if (bwCmp.length > 1 && last.repsAtTop >= bwMaxReps && last.repsAtTop > (bwPrev?.repsAtTop ?? 0)) {
      return {
        statusCode: 'pr_reps',
        status: t('analysis.statusPrReps'),
        statusColor: 'electricBlue',
        prescription: t('analysis.prescBwPr', { reps: last.repsAtTop, nSets, repsLabel }),
      };
    }
    if (bwPrev && last.repsAtTop > bwPrev.repsAtTop) {
      return {
        statusCode: 'progressing_reps',
        status: t('analysis.statusProgressingReps', { val: last.repsAtTop - bwPrev.repsAtTop }),
        statusColor: 'emeraldGreen',
        prescription: t('analysis.prescBwProg', { reps: last.repsAtTop, missing, nSets, maxReps }),
      };
    }
    const bwRecent = bwCmp.slice(-4);
    if (bwRecent.length === 4 && bwRecent[3].repsAtTop <= bwRecent[0].repsAtTop) {
      return {
        statusCode: 'stalled',
        status: t('analysis.statusStalled'),
        statusColor: 'coralRed',
        prescription: t('analysis.prescBwStalled'),
      };
    }
    return {
      statusCode: 'consolidating',
      status: t('analysis.statusConsolidating'),
      statusColor: 'amberGold',
      prescription: t('analysis.prescBwConsol', { nSets, repsLabel, missing }),
    };
  }

  const cmp = sessions.filter((x) => x.top >= last.top * 0.6 && x.top <= last.top * 1.6);
  const prev = cmp[cmp.length - 2];
  const inc = last.top >= 80 ? 5 : 2.5;
  const maxE = Math.max(...cmp.map((x) => x.e1rm));

  if (hit) {
    return {
      statusCode: 'raise_load',
      status: t('analysis.statusRaiseLoad'),
      statusColor: 'emeraldGreen',
      prescription: t('analysis.prescRaise', { nSets, maxReps, top: last.top, next: last.top + inc, repsLabel }),
    };
  }
  if (!prev && sessions.length > 1) {
    if (sessions.slice(0, -1).every((x) => x.top === 0)) {
      return {
        statusCode: 'progressing_kg',
        status: t('analysis.statusProgressingKg', { val: round(last.top) }),
        statusColor: 'emeraldGreen',
        prescription: t('analysis.prescFirstWeighted', { top: last.top, nSets, repsLabel }),
      };
    }
    return {
      statusCode: 'load_change',
      status: t('analysis.statusLoadChange'),
      statusColor: 'amberGold',
      prescription: t('analysis.prescLoadChange', { top: last.top }),
    };
  }
  if (prev && last.top > prev.top) {
    return {
      statusCode: 'progressing_kg',
      status: t('analysis.statusProgressingKg', { val: round(last.top - prev.top) }),
      statusColor: 'emeraldGreen',
      prescription: t('analysis.prescKgProg', { top: last.top, missing, nSets, maxReps }),
    };
  }
  if (cmp.length > 2 && last.e1rm >= maxE * 0.999 && last.e1rm > (prev?.e1rm ?? 0)) {
    return {
      statusCode: 'pr_e1rm',
      status: t('analysis.statusPrE1rm'),
      statusColor: 'electricBlue',
      prescription: t('analysis.prescPrE1rm', { e1rm: round(last.e1rm), top: last.top, nSets, repsLabel }),
    };
  }
  if (prev && last.top === prev.top && last.repsAtTop > prev.repsAtTop) {
    const diffReps = last.repsAtTop - prev.repsAtTop;
    return {
      statusCode: 'progressing_reps',
      status: tPlural('analysis.statusProgressingReps', diffReps),
      statusColor: 'emeraldGreen',
      prescription: t('analysis.prescRepProg', {
        diff: tPlural('analysis.repUnit', diffReps),
        top: last.top,
        nSets,
        maxReps,
        missing,
      }),
    };
  }
  const recent = cmp.slice(-4);
  const stalled = recent.length === 4 && recent.every((x) => x.top === last.top) && recent[3].repsAtTop <= recent[0].repsAtTop;
  const avgReps = atTop.length ? atTop.reduce((a, b) => a + b.r, 0) / atTop.length : 0;
  if (avgReps < minReps - 3 || stalled) {
    const lower = Math.max(0, last.top - inc);
    return {
      statusCode: stalled ? 'stalled' : 'adjust_low_reps',
      status: stalled ? t('analysis.statusStalled') : t('analysis.statusAdjustLowReps'),
      statusColor: 'coralRed',
      prescription: stalled
        ? t('analysis.prescStalled', { top: last.top, lower })
        : t('analysis.prescLowReps', { avg: round(avgReps), repsLabel, lower }),
    };
  }
  return {
    statusCode: 'consolidating',
    status: t('analysis.statusConsolidating'),
    statusColor: 'amberGold',
    prescription: t('analysis.prescConsol', { top: last.top, nSets, maxReps, missing, next: last.top + inc }),
  };
}

function inferStatusCode(status: string, top: number): AnalysisStatusCode {
  if (status === 'Subir carga' || status === 'Increase load') return 'raise_load';
  if (status === 'Añadir lastre o reps' || status === 'Add load or reps') return 'add_load_or_reps';
  if (status === 'Cambio de carga' || status === 'Load change') return 'load_change';
  if (status.startsWith('Récord') || status.startsWith('Est.') || status.startsWith('Personal record')) {
    return top === 0 ? 'pr_reps' : 'pr_e1rm';
  }
  if (status.startsWith('Progresando') || status.startsWith('Progressing')) {
    return status.includes('rep') ? 'progressing_reps' : 'progressing_kg';
  }
  if (status === 'Estancado' || status === 'Stalled') return 'stalled';
  if (status.startsWith('Ajustar carga') || status.startsWith('Adjust load')) return 'adjust_low_reps';
  if (status === 'Sin datos' || status === 'No data') return 'no_data';
  return 'consolidating';
}

/** Explica en lenguaje claro la regla que originó el estado actual del ejercicio. */
export function describeStatus(e: ExStats, aiStatus?: string): string {
  const nSets = targetMainSetsCount(e.target);
  const minReps = e.target?.reps ?? 10;
  const maxReps = e.target?.repsMax && e.target.repsMax > minReps ? e.target.repsMax : minReps;
  const repsLabel = formatRepsTarget(minReps, e.target?.repsMax);
  const last = e.last;
  const prefix = aiStatus && aiStatus !== e.status
    ? t('analysis.descAiPrefix', { aiStatus, status: e.status })
    : t('analysis.descLocalPrefix', { status: e.status });
  if (!last) return t('analysis.descNoSessions', { prefix });

  const top = last.top;
  const inc = top >= 80 ? 5 : 2.5;
  const code = e.statusCode ?? inferStatusCode(e.status, top);
  if (code === 'raise_load') {
    return t('analysis.descRaise', { prefix, nSets, maxReps, top, inc });
  }
  if (code === 'add_load_or_reps') {
    return t('analysis.descAddBw', { prefix, nSets, maxReps });
  }
  if (code === 'load_change') {
    return t('analysis.descLoadChange', { prefix, top });
  }
  if (code === 'pr_reps' || code === 'pr_e1rm') {
    const metric = top === 0
      ? t('analysis.descPrMetricReps', { reps: last.repsAtTop })
      : t('analysis.descPrMetricE1rm', { e1rm: round(last.e1rm) });
    return t('analysis.descPr', { prefix, metric, nSets, repsLabel });
  }
  if (code === 'progressing_reps' || code === 'progressing_kg') {
    const what = top === 0
      ? t('analysis.descProgBw')
      : code === 'progressing_reps'
        ? t('analysis.descProgReps', { top })
        : t('analysis.descProgLoad');
    return t('analysis.descProg', { prefix, what, nSets, repsLabel });
  }
  const load = top === 0 ? t('analysis.descLoadBw') : `${top} kg`;
  if (code === 'stalled') {
    return t('analysis.descStalled', { prefix, load });
  }
  if (code === 'adjust_low_reps') {
    return t('analysis.descAdjust', { prefix, top, repsLabel });
  }
  return t('analysis.descConsol', { prefix, nSets, maxReps, load });
}

interface PhysioAcc { hrs: number[]; maxHr: number; durMin: number; kcal: number }

function addPhysio(acc: PhysioAcc, row: StrengthRow) {
  if (row.avgHr) acc.hrs.push(row.avgHr);
  if (row.maxHr && row.maxHr > acc.maxHr) acc.maxHr = row.maxHr;
  if (row.durMin) acc.durMin += row.durMin;
  if (row.kcal) acc.kcal += row.kcal;
}

function summarizePhysio(acc: PhysioAcc) {
  return {
    ...(acc.hrs.length ? { avgHr: Math.round(acc.hrs.reduce((a, b) => a + b, 0) / acc.hrs.length) } : {}),
    ...(acc.maxHr > 0 ? { maxHr: acc.maxHr } : {}),
    ...(acc.durMin > 0 ? { durMin: round(acc.durMin) } : {}),
    ...(acc.kcal > 0 ? { kcal: Math.round(acc.kcal) } : {}),
  };
}

export function analyze(rows: StrengthRow[], s: Settings, measures: Measure[] = []): Analysis {
  const bw = latestBodyWeight(measures);
  const perEx = new Map<string, Map<string, { sets: SetRec[]; seenSigs: Set<string>; notes: string[]; phys: PhysioAcc }>>();
  const unm = new Map<string, { n: number; last: string }>();
  const sessMap = new Map<string, { date: string; day?: DayName; names: Set<string>; sets: number; tonnageKg: number; phys: PhysioAcc }>();
  const manualDays = new Map<string, DayName>();
  const canonicalByNorm = new Map<string, string>();
  for (const d of Object.keys(s.routines)) {
    for (const r of s.routines[d] ?? []) {
      const t = r.name.trim();
      if (t && !canonicalByNorm.has(norm(t))) canonicalByNorm.set(norm(t), t);
    }
  }

  for (const row of rows.toSorted((a, b) => a.ts - b.ts)) {
    const validSets = row.sets.filter((x) => Number.isFinite(x.w) && x.w >= 0 && Number.isFinite(x.r) && x.r > 0);
    if (!validSets.length || !isValidIsoDate(row.date)) continue;
    const rawName = resolveName(row.ref, s);
    const k = norm(rawName);
    const name = canonicalByNorm.get(k) ?? rawName;
    if (!canonicalByNorm.has(k)) canonicalByNorm.set(k, name);
    if (name.startsWith('Samsung #')) {
      const u = unm.get(row.ref) ?? { n: 0, last: '' };
      u.n++; if (row.date > u.last) u.last = row.date;
      unm.set(row.ref, u);
    }
    if (row.day) manualDays.set(name, row.day);
    const byDate = perEx.get(name) ?? new Map<string, { sets: SetRec[]; seenSigs: Set<string>; notes: string[]; phys: PhysioAcc }>();
    const entry = byDate.get(row.date) ?? { sets: [], seenSigs: new Set<string>(), notes: [], phys: { hrs: [], maxHr: 0, durMin: 0, kcal: 0 } };
    const sig = validSets.map((x) => `${x.w}x${x.r}`).join('|');
    const isDuplicateSets = entry.seenSigs.has(sig);
    if (!isDuplicateSets) {
      entry.seenSigs.add(sig);
      entry.sets.push(...validSets);
      addPhysio(entry.phys, row);
    } else if (entry.phys.hrs.length === 0 && entry.phys.durMin === 0) {
      addPhysio(entry.phys, row);
    }
    if (row.note?.trim()) entry.notes.push(row.note.trim());
    byDate.set(row.date, entry);
    perEx.set(name, byDate);
    const sm = sessMap.get(row.sessionId) ?? { date: row.date, day: row.day, names: new Set<string>(), sets: 0, tonnageKg: 0, phys: { hrs: [], maxHr: 0, durMin: 0, kcal: 0 } };
    if (row.day && !sm.day) sm.day = row.day;
    sm.names.add(name);
    if (!isDuplicateSets) {
      const workSets = validSets.filter(isWorkSet);
      sm.sets += workSets.length;
      if (!isTimedExercise(name, s)) {
        const loadType = loadTypeOf(name, s);
        for (const ws of workSets) {
          sm.tonnageKg += effectiveLoadKg(ws.w, loadType, bw) * ws.r;
        }
      }
      addPhysio(sm.phys, row);
    }
    if (row.date < sm.date) sm.date = row.date;
    sessMap.set(row.sessionId, sm);
  }

  const exercises = new Map<string, ExStats>();
  for (const [name, byDate] of perEx) {
    const timed = isTimedExercise(name, s);
    const sessions: ExSession[] = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, { sets, notes, phys }]) => {
      const workSets = sets.filter(isWorkSet);
      const active = workSets.length ? workSets : sets;
      const top = Math.max(...active.map((x) => x.w));
      const note = notes.length ? [...new Set(notes)].join(' · ') : undefined;
      return {
        date, sets, top,
        repsAtTop: Math.max(...active.filter((x) => x.w === top).map((x) => x.r)),
        volume: timed ? active.reduce((a, x) => a + x.r, 0) : round(active.reduce((a, x) => a + x.w * x.r, 0)),
        e1rm: timed ? 0 : round(Math.max(...active.map((x) => epley(x.w, x.r)))),
        ...summarizePhysio(phys),
        ...(note ? { note } : {}),
      };
    });
    const tgt = targetOf(name, s);
    const verdict = judge(sessions, tgt?.t, timed);
    const hrs = sessions.map((x) => x.avgHr).filter((h): h is number => h != null);
    const maxHrs = sessions.map((x) => x.maxHr).filter((h): h is number => h != null);
    exercises.set(name, {
      name, day: tgt?.day ?? dayOfExercise(name, s) ?? manualDays.get(name) ?? null, target: tgt?.t, sessions,
      last: sessions[sessions.length - 1], n: sessions.length,
      maxWeight: Math.max(...sessions.map((x) => x.top)), maxE1rm: Math.max(...sessions.map((x) => x.e1rm)),
      ...(hrs.length ? { avgHr: Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) } : {}),
      ...(maxHrs.length ? { maxHr: Math.max(...maxHrs) } : {}),
      ...verdict,
    });
  }

  const sessions: Session[] = [...sessMap.entries()].map(([id, v]) => {
    let day: DayName | null = v.day ?? null;
    if (!day) {
      const votes: Record<string, number> = {};
      v.names.forEach((n) => { const d = dayOfExercise(n, s); if (d) votes[d] = (votes[d] ?? 0) + 1; });
      const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
      day = (best?.[0] as DayName) ?? null;
    }
    return { id, date: v.date, day, exercises: [...v.names], sets: v.sets, tonnageKg: Math.round(v.tonnageKg), ...summarizePhysio(v.phys) };
  }).sort((a, b) => a.date.localeCompare(b.date));

  const byDay: Record<DayName, ExStats[]> = {};
  for (const d of Object.keys(s.routines)) {
    byDay[d] = [];
    const added = new Set<string>();
    for (const r of s.routines[d]) {
      if (added.has(norm(r.name))) continue;
      const base = [...exercises.values()].find((e) => norm(e.name) === norm(r.name));
      if (!base) continue;
      added.add(norm(base.name));
      byDay[d].push({ ...base, day: d, target: r, ...judge(base.sessions, r, isTimedExercise(base.name, s)) });
    }
    for (const [name, day] of manualDays) {
      if (day !== d || added.has(norm(name))) continue;
      const base = exercises.get(name);
      if (!base) continue;
      added.add(norm(name));
      byDay[d].push({ ...base, day: d });
    }
  }
  return { exercises, sessions, byDay, unmapped: [...unm.entries()].map(([ref, v]) => ({ ref, ...v })) };
}

export function isoWeekStart(date: string): string {
  const safeDate = isValidIsoDate(date) ? date : todayIso();
  const d = new Date(`${safeDate}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}

/** Devuelve créditos semanales únicos por músculo: principal = 1, secundarios (únicos y distintos de p) = 0,5. */
export function effectiveMuscleCredits(m: MuscleMap): [string, number][] {
  const p = m.p.trim();
  const out: [string, number][] = p ? [[p, 1]] : [];
  for (const s of new Set(m.s.map((x) => x.trim()).filter((x) => x && x !== p))) {
    out.push([s, 0.5]);
  }
  return out;
}

/** Busca estadísticas analizadas por nombre exacto o normalizado. */
export function findAnalyzedExercise(analysis: Analysis, name: string): ExStats | undefined {
  const direct = analysis.exercises.get(name);
  if (direct) return direct;
  const k = norm(name);
  return [...analysis.exercises.values()].find((e) => norm(e.name) === k);
}

/** Series efectivas por músculo y semana: principal = 1, secundario = 0,5. */
export function weeklyVolume(
  rows: StrengthRow[],
  s: Settings,
  from: string | null = null,
  to: string | null = null,
): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  const seenDaySigs = new Set<string>();
  for (const row of rows.toSorted((a, b) => a.ts - b.ts)) {
    if (!row || !isValidIsoDate(row.date) || !Array.isArray(row.sets)) continue;
    if (from && row.date < from) continue;
    if (to && row.date > to) continue;
    const validSets = row.sets.filter((x) =>
      x && Number.isFinite(x.w) && x.w >= 0 && Number.isFinite(x.r) && x.r > 0 && isWorkSet(x),
    );
    if (!validSets.length) continue;
    const name = resolveName(row.ref, s);
    const sigKey = `${norm(name)}|${row.date}|${validSets.map((x) => `${x.w}x${x.r}`).join('|')}`;
    if (seenDaySigs.has(sigKey)) continue;
    seenDaySigs.add(sigKey);
    const m = musclesOf(name, s);
    if (!m) continue;
    const wk = isoWeekStart(row.date);
    const sets = countEffectiveSets(validSets);
    for (const [muscle, factor] of effectiveMuscleCredits(m)) {
      const w = out.get(muscle) ?? new Map<string, number>();
      w.set(wk, (w.get(wk) ?? 0) + sets * factor);
      out.set(muscle, w);
    }
  }
  return out;
}

export function currentPhase(s: Settings, today = todayIso()) {
  const p = s.phases.toSorted((a, b) => a.start.localeCompare(b.start)).filter((x) => x.start <= today);
  return p[p.length - 1];
}
