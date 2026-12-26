import { AIError, getAI, getGenerativeModel, GoogleAIBackend, Schema, ThinkingLevel, type AI } from 'firebase/ai';
import { getLocale, t, type Locale } from '../i18n';
import type { AiResult, AiTone, CardioRow, DailyWellbeing, Measure, Settings } from '../types';
import { currentPhase, effectiveMuscleCredits, musclesOf, type Analysis, type ExStats } from './analysis';
import { app, ensureAppCheck } from './firebase';
import { daysAgoIso, todayIso } from './seed';
import { formatRoutineTargetBadge } from './routineTarget';
import { fromNocturnalMinutes, HHMM_RE, toNocturnalMinutes } from './wellbeing';

let aiInstance: AI | undefined;
function getAiBackend(): AI {
  ensureAppCheck();
  return (aiInstance ??= getAI(app, { backend: new GoogleAIBackend() }));
}

const MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];
export const AI_MODEL_TIMEOUT_MS = 90_000;

function logAiEvent(event: string, details: Record<string, unknown>): void {
  if (import.meta.env.DEV) console.warn(`[ai] ${event}`, details);
}

function withTimeout<T>(
  factory: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  modelName: string,
): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(t('ai.errTimeout', { model: modelName })));
    }, timeoutMs);
    factory(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const avgOf = (vals: (number | undefined)[], dec = 1) => {
  const nums = vals.filter((v): v is number => v != null && Number.isFinite(v));
  if (!nums.length) return undefined;
  const k = 10 ** dec;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * k) / k;
};

const roundDec = (val: number, dec = 1) => {
  const k = 10 ** dec;
  return Math.round(val * k) / k;
};

const toDayNum = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 864e5);

function summarizeWellbeingWindow(rows: DailyWellbeing[]) {
  const sleepH = avgOf(rows.map((w) => (w.sleepMin != null ? w.sleepMin / 60 : undefined)), 2);
  const sleepScore = avgOf(rows.map((w) => w.sleepScore), 0);
  const sleepEff = avgOf(rows.map((w) => w.sleepEff), 0);
  const steps = avgOf(rows.map((w) => w.steps), 0);
  const activeMin = avgOf(rows.map((w) => w.activeMin), 0);
  const rhr = avgOf(rows.map((w) => w.rhr), 0);
  const energy = avgOf(rows.map((w) => w.energyScore), 0);
  const bedMins = rows.map((w) => w.bedTime).filter((t): t is string => Boolean(t && HHMM_RE.test(t))).map(toNocturnalMinutes);
  const wakeMins = rows.map((w) => w.wakeTime).filter((t): t is string => Boolean(t && HHMM_RE.test(t))).map(toNocturnalMinutes);
  const avgBed = avgOf(bedMins, 0);
  const avgWake = avgOf(wakeMins, 0);

  return {
    dias: rows.length,
    ...(sleepH != null ? { sueno_horas_media: sleepH } : {}),
    ...(avgBed != null ? { hora_acostarse_media: fromNocturnalMinutes(avgBed) } : {}),
    ...(avgWake != null ? { hora_despertarse_media: fromNocturnalMinutes(avgWake) } : {}),
    ...(sleepScore != null ? { sueno_puntuacion_media: sleepScore } : {}),
    ...(sleepEff != null ? { sueno_eficiencia_media: sleepEff } : {}),
    ...(steps != null ? { pasos_media: steps } : {}),
    ...(activeMin != null ? { min_activos_media: activeMin } : {}),
    ...(rhr != null ? { fc_reposo_media: rhr } : {}),
    ...(energy != null ? { vitalidad_media: energy } : {}),
  };
}

/** Resume tendencias reales de composición corporal (7d vs 28d) para evitar sesgo por pesadas diarias. */
function buildBodySummary(ms: Measure[], since7: string, since28: string) {
  const sorted = ms.toSorted((a, b) => a.date.localeCompare(b.date));
  const lastOf = (key: 'weight' | 'bf' | 'muscle' | 'waist') => {
    for (let i = sorted.length - 1; i >= 0; i--) {
      const v = sorted[i][key];
      if (typeof v === 'number' && Number.isFinite(v)) return { valor: v, fecha: sorted[i].date };
    }
    return undefined;
  };

  const weights28 = sorted.filter((m) => m.date >= since28 && m.weight != null);
  const recent7 = weights28.filter((m) => m.date >= since7);
  const prev21 = weights28.filter((m) => m.date < since7);

  const avgWeight7d = avgOf(recent7.map((m) => m.weight), 2);
  const avgWeightPrev = avgOf(prev21.map((m) => m.weight), 2);

  let weeklyRateKg: number | undefined;
  let weeklyRatePct: number | undefined;
  if (avgWeight7d != null && avgWeightPrev != null) {
    const meanDayRecent = avgOf(recent7.map((m) => toDayNum(m.date)), 2);
    const meanDayPrev = avgOf(prev21.map((m) => toDayNum(m.date)), 2);
    const diffDays = meanDayRecent != null && meanDayPrev != null ? meanDayRecent - meanDayPrev : 0;
    if (diffDays >= 5) {
      weeklyRateKg = roundDec(((avgWeight7d - avgWeightPrev) / diffDays) * 7, 2);
      if (avgWeightPrev > 0) weeklyRatePct = roundDec((weeklyRateKg / avgWeightPrev) * 100, 2);
    }
  }

  const lastWeight = lastOf('weight');
  const lastBf = lastOf('bf');
  const lastMuscle = lastOf('muscle');
  const waists = sorted.filter((m) => m.waist != null);
  const lastWaist = lastOf('waist');
  const prevWaist = waists.length >= 2 ? waists[waists.length - 2] : undefined;
  const waistDelta =
    lastWaist && prevWaist?.waist != null ? roundDec(lastWaist.valor - prevWaist.waist, 1) : undefined;

  return {
    total_registros: sorted.length,
    ...(lastWeight ? { ultimo_peso_kg: lastWeight } : {}),
    ...(avgWeight7d != null ? { peso_media_7d_kg: avgWeight7d } : {}),
    ...(avgWeightPrev != null ? { peso_media_prev_28d_kg: avgWeightPrev } : {}),
    ...(weeklyRateKg != null ? { ritmo_semanal_kg: weeklyRateKg } : {}),
    ...(weeklyRatePct != null ? { ritmo_semanal_pct: weeklyRatePct } : {}),
    ...(lastWaist ? { ultima_cintura_cm: lastWaist } : {}),
    ...(waistDelta != null && prevWaist
      ? { cambio_cintura_cm: waistDelta, cintura_previa_fecha: prevWaist.date }
      : {}),
    ...(lastBf ? { ultimo_grasa_pct: lastBf } : {}),
    ...(lastMuscle ? { ultimo_musculo_kg: lastMuscle } : {}),
  };
}

/** Calcula el volumen semanal medio de series efectivas por grupo muscular (primario = 1, secundario = 0,5). */
function buildWeeklyVolume(a: Analysis, s: Settings, since28: string) {
  const recentSessions = a.sessions.filter((x) => x.date >= since28);
  if (!recentSessions.length) return undefined;

  const firstDate = a.sessions[0]?.date;
  const daysActive = firstDate ? Math.max(7, toDayNum(todayIso()) - toDayNum(firstDate) + 1) : 28;
  const weeks = Math.min(4, Math.max(1, roundDec(daysActive / 7, 2)));

  const totals: Record<string, number> = {};
  for (const e of a.exercises.values()) {
    const map = musclesOf(e.name, s);
    if (!map?.p) continue;
    const validSets = e.sessions
      .filter((x) => x.date >= since28)
      .reduce((sum, x) => sum + x.sets.filter((st) => st.r > 0).length, 0);
    if (!validSets) continue;

    for (const [muscle, factor] of effectiveMuscleCredits(map)) {
      totals[muscle] = (totals[muscle] ?? 0) + validSets * factor;
    }
  }

  const perWeek: Record<string, number> = {};
  for (const [muscle, sets] of Object.entries(totals).sort((x, y) => y[1] - x[1])) {
    perWeek[muscle] = roundDec(sets / weeks, 1);
  }
  return Object.keys(perWeek).length
    ? { semanas_ventana: roundDec(weeks, 1), series_efectivas_semana: perWeek }
    : undefined;
}

function formatExerciseEntry(e: ExStats, day: string, s: Settings, since56: string, includeTarget: boolean) {
  const map = musclesOf(e.name, s);
  return {
    dia: day,
    ...(includeTarget && e.target ? { objetivo: formatRoutineTargetBadge(e.target) } : {}),
    ...(map?.p ? { musculo: map.p } : {}),
    estado_reglas: e.status,
    ...(e.avgHr ? { fc_media_historica: e.avgHr } : {}),
    ...(e.maxHr ? { fc_max_historica: e.maxHr } : {}),
    ...(s.notes[e.name] ? { nota_fija: s.notes[e.name] } : {}),
    sesiones: e.sessions
      .filter((x) => x.date >= since56)
      .map((x) => ({
        fecha: x.date,
        series: x.sets
          .map((y) => `${y.w}x${y.r}${y.rir != null ? ` r${y.rir}` : ''}${y.restSec != null ? ` ${y.restSec}s` : ''}`)
          .join(', '),
        e1rm: x.e1rm,
        ...(x.avgHr ? { fc_media: x.avgHr } : {}),
        ...(x.maxHr ? { fc_max: x.maxHr } : {}),
        ...(x.durMin ? { dur_min: x.durMin } : {}),
        ...(x.kcal ? { kcal: x.kcal } : {}),
        ...(x.note ? { nota: x.note } : {}),
      })),
  };
}

/**
 * Resumen compacto: 8 semanas por ejercicio (con RIR, descanso y pulso), volumen semanal, tendencias y recuperación.
 * Solo incluye datos agregados o no repetidos para mantener el prompt pequeño.
 */
export function buildPayload(
  a: Analysis,
  ms: Measure[],
  s: Settings,
  cardio: CardioRow[] = [],
  wellbeing: DailyWellbeing[] = [],
) {
  const since56 = daysAgoIso(56);
  const since28 = daysAgoIso(28);
  const since7 = daysAgoIso(7);

  const exercises: Record<string, unknown> = {};
  for (const d of Object.keys(a.byDay)) {
    for (const e of a.byDay[d] ?? []) {
      exercises[e.name] = formatExerciseEntry(e, d, s, since56, true);
    }
  }
  for (const e of a.exercises.values()) {
    if (exercises[e.name] || e.name.startsWith('Samsung #')) continue;
    if (!e.sessions.some((x) => x.date >= since56)) continue;
    exercises[e.name] = formatExerciseEntry(e, e.day ?? 'Libre', s, since56, false);
  }

  const cardio56 = cardio.filter((c) => c.date >= since56);
  const cardioAvgHr = avgOf(cardio56.map((c) => c.avgHr || undefined), 0);
  const lastVo2 = cardio.findLast((c) => c.vo2 && c.vo2 > 0)?.vo2;
  const wellSorted = wellbeing.toSorted((x, y) => x.date.localeCompare(y.date));
  const weeklyVolume = buildWeeklyVolume(a, s, since28);

  return {
    fase: currentPhase(s)?.name ?? 'sin definir',
    perfil: s.profile,
    resumen_composicion: buildBodySummary(ms, since7, since28),
    ...(weeklyVolume ? { volumen_semanal: weeklyVolume } : {}),
    ejercicios: exercises,
    cardio_reciente: {
      resumen_8_sem: {
        sesiones: cardio56.length,
        km_totales: roundDec(cardio56.reduce((sum, c) => sum + c.distKm, 0), 1),
        min_totales: Math.round(cardio56.reduce((sum, c) => sum + c.durMin, 0)),
        ...(cardioAvgHr != null ? { fc_media: cardioAvgHr } : {}),
        ...(lastVo2 ? { vo2_max_reciente: lastVo2 } : {}),
      },
      ultimas_sesiones: cardio.slice(-12).map((c) => ({
        fecha: c.date,
        dur_min: c.durMin,
        dist_km: c.distKm,
        fc_media: c.avgHr,
        kcal: c.kcal,
        ...(c.vo2 ? { vo2: c.vo2 } : {}),
      })),
    },
    recuperacion_y_actividad: {
      ultimos_7_dias: summarizeWellbeingWindow(wellSorted.filter((w) => w.date >= since7)),
      ultimos_28_dias: summarizeWellbeingWindow(wellSorted.filter((w) => w.date >= since28)),
    },
  };
}

const TONE_SPEC: Record<
  AiTone,
  {
    intro: string;
    titles: [string, string, string, string];
    sectionHints: [string, string, string, string];
    exerciseHint: { status: string; prescription: string; biomech: string };
    closing: string;
  }
> = {
  simple: {
    intro:
      'Eres un entrenador personal cercano y riguroso que traduce la ciencia del entrenamiento a lenguaje cotidiano, sin jerga ni siglas técnicas (evita NEAT, e1RM, RIR o SNC). ' +
      'Aplica criterios sólidos al analizar los datos: prioriza la tendencia semanal de peso y la cintura por encima de cambios diarios o fluctuaciones de báscula; valora mantener la fuerza durante una pérdida de peso como señal de que se conserva el músculo; y recuerda que para progresar basta con sumar repeticiones controladas antes de subir kilos. ' +
      'No menciones descansos entre series salvo que aparezcan registrados en segundos en los datos. Ten en cuenta que saltos bruscos de peso en máquinas pueden deberse a cambiar de máquina o sistema de poleas. Omite cualquier dato que venga vacío sin mencionarlo.',
    titles: [
      'Peso y forma física',
      'Progreso en fuerza',
      'Descanso, pasos y energía',
      'Plan para las próximas semanas',
    ],
    sectionHints: [
      'Resume en lenguaje llano si la tendencia de peso y la cintura avanzan a buen ritmo para el objetivo actual junto a la actividad diaria (pasos y cardio), ignorando oscilaciones puntuales de un solo día.',
      'Explica de forma directa en qué ejercicios estás ganando fuerza (kilos o repeticiones) y en cuáles toca consolidar, teniendo en cuenta si estás comiendo menos para perder grasa o en fase de ganancia.',
      'Comenta si las horas de sueño y el descanso general acompañan el ritmo de entrenamiento, sin repetir análisis de peso ni ejercicios concretos.',
      'Propón 2-3 ajustes concretos y fáciles de aplicar la semana que viene (pausas entre series, pasos diarios, sueño o ajuste suave de esfuerzo).',
    ],
    exerciseHint: {
      status: "Etiqueta clara de 2-3 palabras (ej: 'Subiendo bien', 'Récord personal', 'Consolidar peso', 'Falta descanso')",
      prescription:
        'Consejo práctico y concreto para el próximo entreno: peso en kg, repeticiones objetivo y descanso orientativo (más largo en ejercicios exigentes).',
      biomech: '1-2 frases sencillas sobre control técnico, recorrido o ritmo de las series para estimular mejor el músculo.',
    },
    closing:
      'Escribe en español cercano, directo y sin frases vacías ni halagos genéricos. Respalda cada idea con datos reales del JSON y nunca inventes cifras. Optimizado para móvil: máximo 2-3 frases por sección y 1 frase corta (<14 palabras) por highlight.',
  },
  technical: {
    intro:
      'Eres un preparador de fuerza e hipertrofia basado en evidencia científica actual. Analiza de forma integrada todos los datos del JSON aplicando estas reglas de criterio: ' +
      '1) Composición corporal: prioriza resumen_composicion (tendencia 7d vs 28d, ritmo semanal y cintura) sobre lecturas aisladas de bioimpedancia (% graso/músculo fluctúan por agua y glucógeno); evalúa el ritmo frente a rangos óptimos (~0,5-1% peso/sem en déficit; ~0,25-0,5%/sem en ganancia limpia) y la posible compensación de NEAT. ' +
      '2) Hipertrofia y carga: juzga el rendimiento según la fase energética (en déficit, sostener cargas/e1RM indica buena retención de masa magra, no meseta negativa); aplica doble progresión (completar rango de reps con RIR 0-3 antes de subir carga), evalúa volumen_semanal efectivo y usa descansos por demanda del ejercicio (2-4 min en compuestos, 1,5-2,5 min en analíticos), usando la FC de fuerza solo como dato contextual de fatiga/densidad y nunca como medida de estímulo muscular. ' +
      '3) Fatiga y descarga: sugiere deload solo ante caída o estancamiento simultáneo en varios ejercicios durante 2+ semanas junto a deterioro de sueño/FC reposo. ' +
      '4) Rigor de datos: comenta descansos entre series solo si existen tiempos en segundos ("...s") en el JSON; interpreta saltos atípicos en máquinas como cambio de poleas/placas y omite cualquier métrica ausente sin malgastar texto disculpándote.',
    titles: [
      'Composición Corporal y Balance Energético',
      'Rendimiento, Volumen y Sobrecarga Progresiva',
      'Recuperación, Sueño y Fatiga Sistémica',
      'Estrategia para el Próximo Mesociclo',
    ],
    sectionHints: [
      'Evalúa la tendencia de peso, cintura y composición frente a la fase activa y el ritmo semanal óptimo, cruzándolo con pasos/NEAT y cardio. No repitas métricas de sueño ni pulso.',
      'Identifica progresiones reales (carga o e1RM), mesetas verdaderas (descartando el contexto de déficit) y desequilibrios en volumen_semanal entre grupos musculares citando ejercicios y cifras exactas.',
      'Analiza sueño, FC en reposo y densidad/pulso en sesión para valorar la recuperación y la fatiga acumulada. No repitas peso corporal ni prescripciones individuales.',
      'Define 2-3 ajustes medibles para las próximas 2-4 semanas: ajuste calórico o de pasos, redistribución de series/descansos en grupos rezagados y decisión fundamentada de progresar o realizar descarga.',
    ],
    exerciseHint: {
      status: "Etiqueta de máx. 3-4 palabras para móvil (ej: 'Progresando (+2,5 kg)', 'Retención en déficit', 'Meseta en reps', 'Récord e1RM')",
      prescription:
        'Orden táctica exacta para la próxima sesión: carga en kg, series×reps aplicando doble progresión, RIR orientativo y descanso óptimo según tipo de ejercicio.',
      biomech:
        '1-2 frases técnicas sobre estímulo mecánico, factor limitante probable (estabilidad, RIR o fatiga acumulada) y ajuste práctico de ejecución.',
    },
    closing:
      'Escribe en español con rigor científico y tono directo de preparador: cero relleno ni halagos vacíos. Cada afirmación debe apoyarse en cifras reales del JSON y nunca inventes datos. Optimizado para móvil: máximo 2-3 frases densas por sección y 1 frase corta (<14 palabras) por highlight.',
  },
};

/** Esquema de salida que Gemini debe respetar; `byExercise` va como lista porque el esquema no admite claves dinámicas. */
const RESPONSE_SCHEMA = Schema.object({
  properties: {
    summary: Schema.string({ description: 'Resumen ejecutivo de 2 frases integrando fuerza, composición corporal y recuperación.' }),
    overview: Schema.object({
      properties: {
        overallStatus: Schema.string({ description: 'Estado global en máx. 12 palabras.' }),
        highlights: Schema.array({ items: Schema.string(), minItems: 3, maxItems: 3 }),
        sections: Schema.array({
          minItems: 4,
          maxItems: 4,
          items: Schema.object({
            properties: {
              title: Schema.string(),
              verdict: Schema.enumString({ enum: ['good', 'warning', 'neutral'] }),
              text: Schema.string(),
            },
            propertyOrdering: ['title', 'verdict', 'text'],
          }),
        }),
      },
      propertyOrdering: ['overallStatus', 'highlights', 'sections'],
    }),
    byExercise: Schema.array({
      items: Schema.object({
        properties: {
          name: Schema.string({ description: 'Nombre exacto del ejercicio tal como aparece en los datos.' }),
          status: Schema.string(),
          prescription: Schema.string(),
          biomech: Schema.string(),
        },
        optionalProperties: ['biomech'],
        propertyOrdering: ['name', 'status', 'prescription', 'biomech'],
      }),
    }),
  },
  propertyOrdering: ['summary', 'overview', 'byExercise'],
});

const DATA_LEGEND: Record<AiTone, string> = {
  simple:
    'Formato de los datos: cada serie es "kg x repeticiones"; " rN" indica cuántas repeticiones quedaban en reserva y " Ns" los segundos de descanso. Usa estos datos para razonar, pero no menciones esas siglas ni los nombres de los campos en el texto.',
  technical:
    'Formato de los datos: cada serie es "kg x reps", con " rN" = RIR registrado y " Ns" = descanso en segundos; e1rm es la fuerza máxima estimada de la sesión.',
};

const VERDICT_CRITERIA =
  '"verdict" de cada sección, según los datos de esa sección y la fase actual: ' +
  '"good" si la métrica avanza hacia el objetivo de la fase o se mantiene en rango; ' +
  '"warning" solo si hay un deterioro sostenido que los datos demuestren (varias semanas de estancamiento o caída, sueño o actividad claramente bajos, ritmo de peso fuera de rango), nunca por simple prudencia; ' +
  '"neutral" si no hay tendencia clara o faltan datos.';

const TONE_SPEC_EN: Record<
  AiTone,
  {
    intro: string;
    titles: [string, string, string, string];
    sectionHints: [string, string, string, string];
    exerciseHint: { status: string; prescription: string; biomech: string };
    closing: string;
  }
> = {
  simple: {
    intro:
      'You are a warm, evidence-based personal trainer who translates training science into everyday language without jargon or acronyms (avoid NEAT, e1RM, RIR, or CNS). ' +
      'Apply sound reasoning when analyzing the data: prioritize weekly weight and waist trends over daily scale fluctuations; recognize maintaining strength during fat loss as a sign of muscle retention; and remember that adding controlled reps before adding weight is real progress. ' +
      'Do not mention rest times between sets unless logged in seconds in the data. Keep in mind that sharp weight jumps on machines may reflect switching machines or cable stacks. Omit any missing metric without mentioning its absence.',
    titles: [
      'Weight & physique',
      'Strength progress',
      'Sleep, steps & energy',
      'Plan for the coming weeks',
    ],
    sectionHints: [
      'Summarize in plain language whether weight and waist trends are moving at a good pace for the current goal alongside daily activity (steps and cardio), ignoring single-day fluctuations.',
      'Explain clearly which exercises are gaining strength (weight or reps) and which ones need consolidation, taking into account whether the user is cutting fat or in a gaining phase.',
      'Comment on whether sleep duration and overall rest support the current training pace, without repeating body weight or individual exercise details.',
      'Suggest 2-3 concrete, easy-to-apply adjustments for next week (rest between sets, daily steps, sleep, or a mild effort tweak).',
    ],
    exerciseHint: {
      status: "Clear 2-3 word label (e.g. 'Progressing well', 'Personal record', 'Hold weight', 'Needs rest')",
      prescription:
        'Practical, concrete advice for the next workout: weight in kg, target reps, and general rest guidance (longer on demanding lifts).',
      biomech: '1-2 plain sentences on technical control, range of motion, or tempo to stimulate the target muscle better.',
    },
    closing:
      'Write in natural, direct English with zero fluff or generic praise. Back every point with real numbers from the JSON and never invent figures. Mobile-optimized: max 2-3 sentences per section and 1 short sentence (<14 words) per highlight.',
  },
  technical: {
    intro:
      'You are an evidence-based strength and hypertrophy coach. Analyze all JSON data holistically applying these criteria: ' +
      '1) Body composition: prioritize resumen_composicion (7d vs 28d trend, weekly rate, and waist) over isolated bioimpedance readings (body fat/muscle % fluctuate with water and glycogen); evaluate pace against optimal ranges (~0.5-1% BW/wk in deficit; ~0.25-0.5%/wk in lean gain) and potential NEAT compensation. ' +
      '2) Hypertrophy & load: judge performance relative to energy phase (in a deficit, maintaining loads/e1RM indicates strong lean mass retention, not a negative plateau); apply double progression (completing the rep range at RIR 0-3 before increasing load), evaluate effective volumen_semanal, and prescribe rest by exercise demand (2-4 min on compounds, 1.5-2.5 min on isolations), using lifting HR strictly as density/fatigue context and never as a measure of muscular stimulus. ' +
      '3) Fatigue & deloads: suggest a deload only when multiple lifts drop or stall simultaneously for 2+ weeks alongside worsening sleep/resting HR. ' +
      '4) Data rigor: comment on inter-set rest only when "...s" timings exist in the JSON; interpret abrupt machine weight jumps as pulley/stack differences and omit missing metrics without wasting words apologizing.',
    titles: [
      'Body Composition & Energy Balance',
      'Performance, Volume & Progressive Overload',
      'Recovery, Sleep & Systemic Fatigue',
      'Strategy for the Next Mesocycle',
    ],
    sectionHints: [
      'Evaluate weight, waist, and composition trends against the active phase and optimal weekly rate, cross-referencing steps/NEAT and cardio. Do not repeat sleep or heart rate metrics.',
      'Identify true progressions (load or e1RM), genuine plateaus (accounting for deficit context), and imbalances in volumen_semanal across muscle groups citing exact exercises and numbers.',
      'Analyze sleep, resting HR, and session HR/density to assess recovery and cumulative fatigue. Do not repeat body weight or individual lift prescriptions.',
      'Define 2-3 measurable adjustments for the next 2-4 weeks: calorie or step target tweak, set/rest redistribution for lagging groups, and an evidence-backed call to push load or deload.',
    ],
    exerciseHint: {
      status: "Concise 3-4 word mobile label (e.g. 'Progressing (+2.5 kg)', 'Deficit retention', 'Rep plateau', 'e1RM PR')",
      prescription:
        'Exact tactical order for the next session: load in kg, sets×reps using double progression, target RIR, and optimal rest for the lift type.',
      biomech:
        '1-2 technical sentences on mechanical tension, likely limiting factor (stability, RIR, or cumulative fatigue), and a practical execution cue.',
    },
    closing:
      'Write in English with scientific rigor and direct coaching tone: zero filler or empty praise. Ground every claim in real JSON figures and never fabricate data. Mobile-optimized: max 2-3 dense sentences per section and 1 short sentence (<14 words) per highlight.',
  },
};

const DATA_LEGEND_EN: Record<AiTone, string> = {
  simple:
    'Data format: each set is "kg x reps"; " rN" indicates reps left in reserve and " Ns" rest seconds. Use this data to reason, but do not mention those abbreviations or field names in your text.',
  technical:
    'Data format: each set is "kg x reps", with " rN" = logged RIR and " Ns" = rest in seconds; e1rm is the session estimated 1-rep max.',
};

const VERDICT_CRITERIA_EN =
  'Section "verdict", based on that section\'s data and the current phase: ' +
  '"good" if the metric is moving toward the phase goal or staying within range; ' +
  '"warning" only if the data shows a sustained decline (multiple weeks of plateau or drop, clearly low sleep or activity, or weight pace out of range), never out of mere caution; ' +
  '"neutral" if there is no clear trend or data is missing.';

/** Construye el prompt adaptado al nivel técnico y al idioma activo; la estructura JSON la impone `RESPONSE_SCHEMA`. */
export function buildPrompt(payload: unknown, tone: AiTone = 'technical', locale: Locale = getLocale()): string {
  if (locale === 'en') {
    const spec = TONE_SPEC_EN[tone];
    const sections = spec.titles.map((title, i) => `${i + 1}. "${title}": ${spec.sectionHints[i]}`).join('\n');

    return (
      `${spec.intro}\n\n` +
      'Respond with the JSON matching the schema. Content of each field:\n' +
      '- "summary": direct 2-sentence executive summary integrating strength, body composition, and recovery.\n' +
      '- "overview.overallStatus": short overall status phrase (max 12 words).\n' +
      '- "overview.highlights": 3 concrete takeaways, in this order: strength progress or retention; body trend, waist, or daily activity; sleep, recovery, or priority adjustment.\n' +
      '- "overview.sections": exactly 4 sections with these literal titles in this exact order:\n' +
      `${sections}\n` +
      `  ${VERDICT_CRITERIA_EN}\n` +
      '- "byExercise": one entry per exercise in the data, with "name" matching the exact exercise name.\n' +
      `  "status": ${spec.exerciseHint.status}.\n` +
      `  "prescription": ${spec.exerciseHint.prescription}\n` +
      `  "biomech": ${spec.exerciseHint.biomech}\n\n` +
      `${spec.closing}\n\n${DATA_LEGEND_EN[tone]}\n\nUSER DATA:\n` +
      JSON.stringify(payload)
    );
  }

  const spec = TONE_SPEC[tone];
  const sections = spec.titles.map((title, i) => `${i + 1}. "${title}": ${spec.sectionHints[i]}`).join('\n');

  return (
    `${spec.intro}\n\n` +
    'Responde con el JSON del esquema indicado. Contenido de cada campo:\n' +
    '- "summary": resumen ejecutivo directo de 2 frases integrando fuerza, composición corporal y recuperación.\n' +
    '- "overview.overallStatus": frase corta de estado global (máx. 12 palabras).\n' +
    '- "overview.highlights": 3 datos concretos, en este orden: progresión o retención de fuerza; tendencia corporal, cintura o actividad diaria; descanso, sueño o ajuste prioritario.\n' +
    '- "overview.sections": exactamente 4 secciones con estos títulos literales y en este orden:\n' +
    `${sections}\n` +
    `  ${VERDICT_CRITERIA}\n` +
    '- "byExercise": una entrada por ejercicio de los datos, con "name" igual al nombre exacto.\n' +
    `  "status": ${spec.exerciseHint.status}.\n` +
    `  "prescription": ${spec.exerciseHint.prescription}\n` +
    `  "biomech": ${spec.exerciseHint.biomech}\n\n` +
    `${spec.closing}\n\n${DATA_LEGEND[tone]}\n\nDATOS DEL USUARIO:\n` +
    JSON.stringify(payload)
  );
}

function parseAndValidateAiResponse(raw: string, tone: AiTone): AiResult {
  const clean = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  const parsed = JSON.parse(clean) as Record<string, unknown>;
  const overview = parsed?.overview as Record<string, unknown> | undefined;
  const rawSections = Array.isArray(overview?.sections) ? overview.sections : [];

  if (typeof parsed?.summary !== 'string' || !parsed.summary.trim() || !rawSections.length) {
    throw new Error(t('ai.errInvalidJson'));
  }

  const sections = rawSections
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      title: typeof s.title === 'string' ? s.title : t('ai.defaultSectionTitle'),
      verdict: (s.verdict === 'good' || s.verdict === 'warning' ? s.verdict : 'neutral') as
        | 'good'
        | 'warning'
        | 'neutral',
      text: typeof s.text === 'string' ? s.text : '',
    }))
    .filter((s) => s.text.length > 0);

  if (!sections.length) {
    throw new Error(t('ai.errNoSections'));
  }

  const highlights = Array.isArray(overview?.highlights)
    ? overview.highlights.filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
    : [];

  const byExercise: AiResult['byExercise'] = {};
  const rawExercises = Array.isArray(parsed.byExercise) ? parsed.byExercise : [];
  for (const entry of rawExercises) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const status = typeof rec.status === 'string' ? rec.status.trim() : '';
    const prescription = typeof rec.prescription === 'string' ? rec.prescription.trim() : '';
    if (!name || !status || !prescription) continue;
    const biomech = typeof rec.biomech === 'string' ? rec.biomech.trim() : '';
    byExercise[name] = { status, prescription, ...(biomech ? { biomech } : {}) };
  }

  return {
    date: todayIso(),
    tone,
    summary: parsed.summary.trim(),
    overview: {
      overallStatus: typeof overview?.overallStatus === 'string' ? overview.overallStatus.trim() : '',
      highlights,
      sections,
    },
    byExercise,
  };
}

export async function generateAnalysisFromPayload(
  payload: Record<string, unknown>,
  tone: AiTone,
  locale: Locale = getLocale(),
): Promise<AiResult> {
  const prompt = buildPrompt(payload, tone, locale);
  const ai = getAiBackend();
  const errors: string[] = [];

  for (const modelName of MODELS) {
    const startedAt = Date.now();
    try {
      const model = getGenerativeModel(ai, {
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const res = await withTimeout(
        (signal) => model.generateContent(prompt, { signal, timeout: AI_MODEL_TIMEOUT_MS }),
        AI_MODEL_TIMEOUT_MS,
        modelName,
      );
      const result = parseAndValidateAiResponse(res.response.text(), tone);
      logAiEvent('completed', { model: modelName, durationMs: Date.now() - startedAt });
      return result;
    } catch (err) {
      logAiEvent('attempt-failed', {
        model: modelName,
        durationMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message.slice(0, 120) : 'unknown',
      });
      if (err instanceof AIError) {
        if (err.code === 'api-not-enabled') {
          throw new Error(t('ai.errNotEnabled'));
        }
        errors.push(`${modelName} (${err.code}): ${err.message.slice(0, 150)}`);
      } else {
        errors.push(`${modelName}: ${(err as Error).message}`);
      }
    }
  }

  logAiEvent('all-models-failed', { errors });
  throw new Error(t('ai.errAllFailed'));
}
