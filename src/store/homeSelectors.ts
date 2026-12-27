import { t, tDayName } from '../i18n';
import { currentPhase, isoWeekStart } from '../lib/analysis';
import { daysAgoIso, diffIsoDays } from '../lib/seed';
import type { AiTone, DayName, Measure } from '../types';
import { CHART_COLORS } from '../ui/palette';
import {
  findAiExercise,
  inRange,
  isAiFreshForEx,
  r1,
  resolveRange,
  routineColor,
  routineNames,
  routineShort,
  short,
  todayIso,
  weightDeltaColor,
  type DateBounds,
  type State,
} from '../ui/shared';
import { buildAiReportViewModel } from './aiReportSelectors';
import {
  hasAnyWeekdaySchedule,
  scheduledRoutineForDate,
  suggestedNextRoutine,
} from './workoutSelectors';
import {
  STATUS_STYLE,
  aiStepLabel,
  buildBodyHomeChartConfig,
  buildHomeExChartConfig,
  exerciseChartConfig,
  filterExByRange,
  homeExercises,
  lastMetric,
} from './homeChartConfigs';

export {
  STATUS_STYLE,
  aiStepLabel,
  buildAiReportViewModel,
  buildBodyHomeChartConfig,
  buildHomeExChartConfig,
  exerciseChartConfig,
  filterExByRange,
  homeExercises,
  lastMetric,
};

const delta = (a?: number, b?: number, u = '') => (a != null && b != null ? `${a - b >= 0 ? '+' : ''}${r1(a - b)}${u}` : '');
const mean = (vals: (number | undefined)[]) => {
  const nums = vals.filter((v): v is number => v != null && Number.isFinite(v));
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : undefined;
};

function buildExVerdict(state: State, cur: string | undefined, bounds: DateBounds): string | undefined {
  if (!cur) return undefined;
  const ex = state.analysis.exercises.get(cur);
  if (!ex) return undefined;
  const sessions = filterExByRange(ex, bounds).sessions;
  if (!sessions.length) return undefined;
  if (sessions.length === 1) return t('home.exOnlyOneSession');
  const first = sessions[0];
  const last = sessions[sessions.length - 1];
  if (first.top === 0 && last.top === 0) {
    const dR = last.repsAtTop - first.repsAtTop;
    if (dR > 0) return t('home.exRepsUp', { r: dR });
    if (dR < 0) return t('home.exRepsDown', { r: dR });
    return t('home.exRepsFlat');
  }
  const dW = Math.round((last.top - first.top) * 10) / 10;
  if (dW > 0) return t('home.exWeightUp', { w: r1(dW) });
  if (dW < 0) return t('home.exWeightDown', { w: r1(Math.abs(dW)) });
  const dR = last.repsAtTop - first.repsAtTop;
  if (dR !== 0) return t('home.exSameWeightReps', { d: dR > 0 ? `+${dR}` : dR });
  return t('home.exWeightFlat');
}

function buildBodyVerdict(ms: Measure[]): string | undefined {
  const ws = ms.filter((m): m is Measure & { weight: number } => m.weight != null);
  if (!ws.length) return undefined;
  if (ws.length === 1) return t('home.bodyOnlyOne', { w: r1(ws[0].weight) });
  const dW = Math.round((ws[ws.length - 1].weight - ws[0].weight) * 10) / 10;
  if (dW === 0) return t('home.bodyFlat');
  return t('home.bodyDelta', { sign: dW > 0 ? '+' : '−', w: r1(Math.abs(dW)) });
}

function resolveFourthMetric(state: State, ms: Measure[], rangeLabel: string, hasFilter: boolean, bounds: DateBounds) {
  const since28 = daysAgoIso(28);
  const since7 = daysAgoIso(7);
  const wScope = hasFilter ? state.wellbeing.filter((w) => inRange(w.date, bounds)) : state.wellbeing.filter((w) => w.date >= since7);
  const wBaseline = hasFilter ? wScope : state.wellbeing.filter((w) => w.date >= since28);
  const sessScope = hasFilter ? state.analysis.sessions.filter((x) => inRange(x.date, bounds)) : state.analysis.sessions.filter((x) => x.date >= since28);
  const hrForce = mean(sessScope.map((x) => x.avgHr));
  if (!(state.wellbeing.length > 0 || wBaseline.length > 0 || hrForce != null)) {
    return {
      lbl: t('home.measuresRange', { range: rangeLabel }),
      val: String(ms.length),
      sub: ms[ms.length - 1] ? ` · ${t('home.lastShort', { date: short(ms[ms.length - 1].date) })}` : '',
      cls: 'text-blue-300',
    };
  }
  const scopeLbl = hasFilter ? rangeLabel : '7d';
  const sleepMain = mean(wScope.map((w) => (w.sleepMin != null ? w.sleepMin / 60 : undefined)));
  const stepsMain = mean(wScope.map((w) => w.steps));
  if (sleepMain != null || stepsMain != null) {
    const stepsText = stepsMain != null ? ` · ${stepsMain >= 1000 ? `${r1(stepsMain / 1000)}k` : Math.round(stepsMain)}` : '';
    return { lbl: t('home.sleepSteps'), val: sleepMain != null ? `${r1(sleepMain)} h` : '—', sub: stepsText, cls: 'text-blue-300' };
  }
  const rhrMain = mean(wScope.map((w) => w.rhr));
  const val = rhrMain != null ? `${Math.round(rhrMain)} ${t('common.bpm')}` : hrForce != null ? `${Math.round(hrForce)} ${t('common.bpm')}` : '—';
  const sub = hrForce != null && rhrMain != null ? ` · ${t('home.strengthPulse', { hr: Math.round(hrForce) })}` : '';
  return { lbl: t('home.pulseRange', { range: scopeLbl }), val, sub, cls: 'text-cyan-300' };
}

/** Estado contextual de entrenamiento mostrado en la cabecera de `Resumen`. */
export interface TrainingStatus {
  kind: 'active' | 'trained_and_goal_met' | 'trained_today' | 'weekly_goal_met' | 'due_today' | 'rest_day' | 'next_up';
  label: string;
  tone: 'emerald' | 'accent' | 'neutral';
}

/** Parámetros para calcular el estado de entrenamiento actual del usuario. */
export interface TrainingStatusInput {
  today: string;
  weekStart: string;
  sessionsThisWeek: number;
  targetDaysPerWeek: number;
  trainedToday: boolean;
  activeWorkoutDay?: string;
  nextRoutine?: DayName;
  hasWeekdaySchedule?: boolean;
  scheduledTodayRoutine?: DayName;
}

/**
 * Resuelve el estado contextual de entrenamiento sin afirmar siempre «Hoy te toca»
 * cuando ya se entrenó hoy, es día de descanso planificado o se completó el objetivo semanal.
 *
 * @param input - Datos temporales, objetivo semanal, horario opcional y sesión activa o siguiente.
 * @returns Estado tipado con etiqueta localizada y tono visual, o `undefined` si no hay rutinas.
 */
export function resolveTrainingStatus(input: TrainingStatusInput): TrainingStatus | undefined {
  const {
    today,
    weekStart,
    sessionsThisWeek,
    targetDaysPerWeek,
    trainedToday,
    activeWorkoutDay,
    nextRoutine,
    hasWeekdaySchedule,
    scheduledTodayRoutine,
  } = input;

  if (activeWorkoutDay) {
    return {
      kind: 'active',
      label: t('home.statusActive', { day: tDayName(activeWorkoutDay) }),
      tone: 'accent',
    };
  }
  const goalMet = sessionsThisWeek >= targetDaysPerWeek;
  if (trainedToday && goalMet) {
    return {
      kind: 'trained_and_goal_met',
      label: t('home.statusTrainedGoalMet'),
      tone: 'emerald',
    };
  }
  if (trainedToday) {
    return {
      kind: 'trained_today',
      label: nextRoutine ? t('home.statusTrainedNext', { day: tDayName(nextRoutine) }) : t('home.statusTrainedToday'),
      tone: 'emerald',
    };
  }
  if (goalMet) {
    return {
      kind: 'weekly_goal_met',
      label: nextRoutine ? t('home.statusGoalMetNext', { day: tDayName(nextRoutine) }) : t('home.statusGoalMet'),
      tone: 'emerald',
    };
  }
  if (hasWeekdaySchedule) {
    if (scheduledTodayRoutine) {
      return {
        kind: 'due_today',
        label: t('home.statusDueToday', { day: tDayName(scheduledTodayRoutine) }),
        tone: 'emerald',
      };
    }
    return {
      kind: 'rest_day',
      label: nextRoutine ? t('home.statusRestDayNext', { day: tDayName(nextRoutine) }) : t('home.statusRestDay'),
      tone: 'neutral',
    };
  }
  const daysLeftInWeek = Math.max(1, 7 - diffIsoDays(weekStart, today));
  const sessionsRemaining = Math.max(0, targetDaysPerWeek - sessionsThisWeek);
  if (sessionsRemaining >= daysLeftInWeek) {
    return {
      kind: 'due_today',
      label: nextRoutine ? t('home.statusDueToday', { day: tDayName(nextRoutine) }) : t('home.statusDueTodayNoRoutine'),
      tone: 'emerald',
    };
  }
  if (!nextRoutine) return undefined;
  return {
    kind: 'next_up',
    label: t('home.statusNextUp', { day: tDayName(nextRoutine) }),
    tone: 'accent',
  };
}

/** Construye todos los KPIs, series de gráficas y tabla de cargas para `<HomeView />`. */
export function buildHomeViewModel(state: State) {
  const isOnboarding = !state.strength.length && !state.cardio.length;
  const bounds = resolveRange(state, 'home');
  const hasFilter = Boolean(bounds.from || bounds.to);
  const ms = hasFilter ? state.measures.filter((m) => inRange(m.date, bounds)) : state.measures;
  const mWeight = lastMetric(ms, hasFilter, 'weight');
  const mBf = lastMetric(ms, hasFilter, 'bf');
  const mMuscle = lastMetric(ms, hasFilter, 'muscle');
  const mWaist = lastMetric(ms, hasFilter, 'waist');
  const sessAll = state.analysis.sessions;
  const sess = hasFilter ? sessAll.filter((x) => inRange(x.date, bounds)) : sessAll;
  const lastS = sess[sess.length - 1];
  const since28 = daysAgoIso(28);
  const activeDays = new Set((hasFilter ? sess : sess.filter((x) => x.date >= since28)).map((x) => x.date)).size;
  const rangeEnd = bounds.to ?? todayIso();
  const diffDays = bounds.days ?? (hasFilter && bounds.from ? Math.max(7, diffIsoDays(bounds.from, rangeEnd)) : 28);
  const weeks = Math.max(1, diffDays / 7);
  const phase = currentPhase(state.settings);
  const fourthMetric = resolveFourthMetric(state, ms, bounds.label, hasFilter, bounds);
  const ex = homeExercises(state);
  const cur = state.sel.home && state.analysis.exercises.has(state.sel.home) ? state.sel.home : ex[0]?.name;
  const routines = routineNames(state.settings);
  const today = todayIso();
  const nextRoutine = suggestedNextRoutine(state, routines, today);
  const weekStart = isoWeekStart(today);
  const sessionsThisWeek = new Set(sessAll.filter((s) => s.date >= weekStart).map((s) => s.date)).size;
  const targetDaysPerWeek = state.settings.profile.daysPerWeek ?? Math.max(3, routines.length || 3);
  const trainedToday = sessAll.some((s) => s.date === today);
  const hasWeekdaySchedule = hasAnyWeekdaySchedule(state.settings, routines);
  const scheduledTodayRoutine = hasWeekdaySchedule ? scheduledRoutineForDate(state.settings, routines, today) : undefined;
  const trainingStatus = resolveTrainingStatus({
    today,
    weekStart,
    sessionsThisWeek,
    targetDaysPerWeek,
    trainedToday,
    activeWorkoutDay: state.liveWorkout?.day,
    nextRoutine,
    hasWeekdaySchedule,
    scheduledTodayRoutine,
  });
  const rows = routines.flatMap((d, idx) =>
    (state.analysis.byDay[d] ?? []).map((e) => {
      const filtered = filterExByRange(e, bounds);
      const aiStatus = isAiFreshForEx(state, state.analysis.exercises.get(filtered.name) ?? filtered) ? findAiExercise(state.settings.ai, filtered.name)?.status : undefined;
      return { d: d as DayName, c: routineColor(d, state.settings, idx), e: filtered, aiStatus };
    }),
  );
  return {
    isOnboarding,
    bounds,
    hasFilter,
    ms,
    mWeight,
    mBf,
    mMuscle,
    mWaist,
    wDelta: delta(mWeight.val, mWeight.prev, ''),
    wDeltaCls: mWeight.val != null && mWeight.prev != null ? weightDeltaColor(mWeight.val - mWeight.prev, phase?.name) : 'text-emerald-400',
    bfDelta: delta(mBf.val, mBf.prev, '%'),
    lastS,
    activeDays,
    weeks,
    nextRoutine,
    sessionsThisWeek,
    targetDaysPerWeek,
    trainedToday,
    trainingStatus,
    phase,
    lastDayHex: lastS?.day ? routineColor(lastS.day, state.settings, Math.max(0, routines.indexOf(lastS.day))) : CHART_COLORS.blue,
    lastBadge: lastS ? routineShort(lastS.day ?? t('home.sessionFallback')) : '—',
    fourthMetric,
    cur,
    exVerdict: buildExVerdict(state, cur, bounds),
    bodyVerdict: buildBodyVerdict(ms),
    homeExCfg: buildHomeExChartConfig(state),
    bodyHomeCfg: buildBodyHomeChartConfig(ms, state.measures),
    rows,
    tone: (state.settings.aiTone === 'technical' ? 'technical' : 'simple') as AiTone,
  };
}
