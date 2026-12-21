import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChartConfiguration } from 'chart.js';
import { buildPayload, buildPrompt } from '../src/lib/ai';
import {
  analyze,
  effectiveMuscleCredits,
  findAnalyzedExercise,
  isoWeekStart,
  judge,
} from '../src/lib/analysis';
import { getAll, parseBackup, putMany, sanitizeSettings, wipeAll } from '../src/lib/db';
import {
  ACTIVITY_OPTIONS,
  NUTRITION_PHASES,
  calculateNutrition,
  recommendActivityFactor,
} from '../src/lib/nutrition';
import {
  DEFAULT_SETTINGS,
  daysAgoIso,
  diffIsoDays,
  parseDecimal,
} from '../src/lib/seed';
import { clearSyncMeta, loadSyncMeta } from '../src/lib/syncMeta';
import { createAnalyticsActions } from '../src/store/analyticsActions';
import { buildAdherenceViewModel } from '../src/store/adherenceSelectors';
import { buildCompChartConfig } from '../src/store/bodyChartConfigs';
import { buildBodyViewModel, parseMeasureFormData } from '../src/store/bodySelectors';
import { buildCalcViewModel } from '../src/store/calcSelectors';
import { buildDayRoutineViewModel } from '../src/store/daySelectors';
import { buildBodyHomeChartConfig, exerciseChartConfig, filterExByRange } from '../src/store/homeChartConfigs';
import { buildHomeViewModel } from '../src/store/homeSelectors';
import { createLogHistoryActions } from '../src/store/logHistoryActions';
import { initLogDraft } from '../src/store/logSelectors';
import { createProfileActions } from '../src/store/profileActions';
import { buildWorkoutSummary } from '../src/store/sessionPersistence';
import { buildVolumeViewModel, weeksForBounds } from '../src/store/volumeSelectors';
import { createWizardDraft, daysActivityFactor } from '../src/store/wizardSelectors';
import type { DailyWellbeing, Measure } from '../src/types';
import { normalizeChartConfig } from '../src/ui/charts';
import {
  inRange,
  movingAverage7d,
  movingAverage7dFor,
  r1,
  resolveRange,
  todayIso,
  weightDeltaTone,
  type State,
} from '../src/ui/shared';
import { chartAccentColor } from '../src/ui/theme';
import { makePplSettings } from './helpers/makeState';

function stubLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
}

describe('ai tone & chart axis offset', () => {
  it('adapta el prompt de IA según el tono simple o técnico manteniendo la estructura JSON', () => {
    const samplePayload = { fase: 'Definición' };
    const simplePrompt = buildPrompt(samplePayload, 'simple');
    const techPrompt = buildPrompt(samplePayload, 'technical');

    expect(simplePrompt).toContain('"summary"');
    expect(simplePrompt).toContain('"byExercise"');
    expect(simplePrompt).toContain('Peso y forma física');
    expect(simplePrompt).toContain('sin jerga ni siglas técnicas');
    expect(simplePrompt).not.toContain('Fatiga Sistémica');
    expect(simplePrompt).not.toContain('RIR registrado');
    expect(techPrompt).toContain('RIR registrado');

    expect(techPrompt).toContain('"summary"');
    expect(techPrompt).toContain('"byExercise"');
    expect(techPrompt).toContain('Composición Corporal y Balance Energético');
    expect(techPrompt).toContain('Fatiga Sistémica');
  });

  it('calcula volumen semanal con DEFAULT_MUSCLES, restSec y resumen_composicion en buildPayload', () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.muscles = {};
    const dPrev = todayIso(new Date(Date.now() - 14 * 864e5));
    const dCur = todayIso(new Date(Date.now() - 1 * 864e5));
    const analysis = analyze(
      [
        {
          id: 's-1',
          sessionId: 'sess-1',
          ts: Date.now(),
          date: dCur,
          ref: 'name:Press de banca',
          sets: [{ w: 80, r: 8, rir: 2, restSec: 120 }, { w: 80, r: 8, restSec: 120 }],
          day: 'Push',
        },
      ],
      settings,
    );
    const payload = buildPayload(
      analysis,
      [
        { date: dPrev, weight: 80, waist: 86 },
        { date: dCur, weight: 79, waist: 85 },
      ],
      settings,
    );

    expect(payload.volumen_semanal?.series_efectivas_semana.Pecho).toBeGreaterThan(0);
    const bench = (payload.ejercicios as Record<string, { musculo?: string; sesiones: { series: string }[] }>)['Press de banca'];
    expect(bench.musculo).toBe('Pecho');
    expect(bench.sesiones[0].series).toBe('80x8 r2 120s, 80x8 120s');
    expect(payload.resumen_composicion).toMatchObject({
      peso_media_7d_kg: 79,
      cambio_cintura_cm: -1,
      cintura_previa_fecha: dPrev,
    });
    expect(payload.resumen_composicion.ritmo_semanal_kg).toBeCloseTo(-0.54, 1);
  });

  it('conserva aiTone y ai.tone válidos en parseBackup y sanea valores desconocidos', () => {
    const valid = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-13T10:00:00Z',
        strength: [],
        cardio: [],
        measures: [],
        settings: {
          aiTone: 'simple',
          ai: { date: '2026-11-13', tone: 'simple', summary: 'Todo bien', byExercise: {} },
        },
      }),
    );
    expect(valid.settings.aiTone).toBe('simple');
    expect(valid.settings.ai?.tone).toBe('simple');

    const invalid = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-13T10:00:00Z',
        strength: [],
        cardio: [],
        measures: [],
        settings: {
          aiTone: 'ultra-nerd',
          ai: { date: '2026-11-13', tone: 'bad', summary: 'Ok', byExercise: {} },
        },
      }),
    );
    expect(invalid.settings.aiTone).toBe('simple');
    expect(invalid.settings.ai?.tone).toBeUndefined();
  });

  it('aplica offset en los ejes de líneas y margen superior sin flotar en barras', () => {
    const lineCfg = normalizeChartConfig({
      type: 'line',
      data: { labels: ['01/11'], datasets: [{ label: 'Peso', data: [70] }] },
    });
    const lineScales = lineCfg.options?.scales as Record<string, Record<string, unknown>>;
    expect(lineScales.x.offset).toBe(true);
    expect(lineScales.y.offset).toBe(true);

    const dualCfg = normalizeChartConfig({
      type: 'line',
      data: { labels: ['01/11'], datasets: [{ label: 'Peso', data: [70] }] },
      options: {
        scales: {
          y: { position: 'left' },
          y1: { position: 'right', grid: { drawOnChartArea: false } },
        },
      },
    });
    const dualScales = dualCfg.options?.scales as Record<string, Record<string, unknown>>;
    expect(dualScales.x.offset).toBe(true);
    expect(dualScales.y.offset).toBe(true);
    expect(dualScales.y.position).toBe('left');
    expect(dualScales.y1.offset).toBe(true);
    expect(dualScales.y1.position).toBe('right');

    const barCfg = normalizeChartConfig({
      type: 'bar',
      data: { labels: ['Sem 1'], datasets: [{ label: 'Pasos', data: [8000] }] },
    } satisfies ChartConfiguration);
    const barScales = barCfg.options?.scales as Record<string, Record<string, unknown>>;
    expect(barScales.y.beginAtZero).toBe(true);
    expect(barScales.y.grace).toBe('8%');
    expect(barScales.y.offset).toBeUndefined();
  });

  it('oculta la leyenda con 1 serie, usa pointStyle con varias y reduce puntos en series densas', () => {
    const dense = normalizeChartConfig({
      type: 'line',
      data: {
        labels: Array.from({ length: 30 }, (_, i) => `${i + 1}/10`),
        datasets: [{ label: 'Peso máx (kg)', data: Array.from({ length: 30 }, () => 30) }],
      },
    });
    const denseDs = dense.data.datasets[0] as unknown as { pointRadius?: number; pointHitRadius?: number };
    const densePlugins = dense.options?.plugins as Record<string, Record<string, unknown>>;
    const denseX = (dense.options!.scales as Record<string, Record<string, unknown>>).x.ticks as Record<string, unknown>;
    expect(denseDs.pointRadius).toBe(0);
    expect(denseDs.pointHitRadius).toBe(18);
    expect(densePlugins.legend.display).toBe(false);
    expect(denseX.maxRotation).toBe(0);
    expect(denseX.maxTicksLimit).toBe(6);

    const multi = normalizeChartConfig({
      type: 'line',
      data: {
        labels: ['01/11', '08/11'],
        datasets: [
          { label: 'Peso máx (kg)', data: [35, 37.5] },
          { label: 'FC media (lpm)', data: [120, 125] },
        ],
      },
    });
    const multiDs = multi.data.datasets[0] as unknown as { pointRadius?: number };
    const multiLegend = (multi.options!.plugins as Record<string, Record<string, unknown>>).legend;
    const multiLabels = multiLegend.labels as Record<string, unknown>;
    expect(multiDs.pointRadius).toBe(2.5);
    expect(multiLegend.display).toBe(true);
    expect(multiLabels.usePointStyle).toBe(true);
  });
});

describe('custom date range filter', () => {
  it('resuelve rangos predefinidos y rangos personalizados de fecha sin hora', () => {
    const todoState = { ranges: { home: 'Todo' } } as unknown as State;
    const todo = resolveRange(todoState, 'home');
    expect(todo).toEqual({ key: 'Todo', from: null, to: null, label: 'Todo', days: undefined });
    expect(inRange('2025-01-01', todo)).toBe(true);

    const presetState = {} as unknown as State;
    const def = resolveRange(presetState, 'home');
    expect(def.key).toBe('1M');
    expect(def.days).toBe(30);
    expect(def.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(def.to).toBeNull();

    const customState = {
      ranges: { home: 'Custom' },
      customRanges: { home: { from: '2026-10-01', to: '2026-10-15' } },
    } as unknown as State;
    const custom = resolveRange(customState, 'home');
    expect(custom).toEqual({
      key: 'Custom',
      from: '2026-10-01',
      to: '2026-10-15',
      label: '01/10–15/10',
      days: 15,
    });
    expect(inRange('2026-09-30', custom)).toBe(false);
    expect(inRange('2026-10-01', custom)).toBe(true);
    expect(inRange('2026-10-15', custom)).toBe(true);
    expect(inRange('2026-10-16', custom)).toBe(false);

    const swappedState = {
      ranges: { Push: 'Custom' },
      customRanges: { Push: { from: '2026-11-10', to: '2026-11-01' } },
    } as unknown as State;
    const swapped = resolveRange(swappedState, 'Push');
    expect(swapped.from).toBe('2026-11-01');
    expect(swapped.to).toBe('2026-11-10');
    expect(swapped.days).toBe(10);
    expect(inRange('2026-11-05', swapped)).toBe(true);
  });
});

describe('P1 analytics, trends & empty states', () => {
  it('calcula media móvil de 7 días naturales incluyendo huecos y ventana límite', () => {
    const out = movingAverage7d([
      { date: '2026-11-01', weight: 80 },
      { date: '2026-11-03', weight: 79 },
      { date: '2026-11-07', weight: 78 },
      { date: '2026-11-10', weight: 77 },
      { date: '2026-11-11', weight: undefined },
    ]);
    expect(out).toEqual([80, 79.5, 79, 77.5, 77.5]);
  });

  it('asigna tono semántico a deltas de peso según la fase nutricional', () => {
    expect(weightDeltaTone(-0.5, 'Definición')).toBe('positive');
    expect(weightDeltaTone(0.8, 'Definición')).toBe('caution');
    expect(weightDeltaTone(0.6, 'Volumen')).toBe('positive');
    expect(weightDeltaTone(-0.5, 'Volumen')).toBe('caution');
    expect(weightDeltaTone(0.2, 'Mantenimiento')).toBe('positive');
    expect(weightDeltaTone(1.2, 'Mantenimiento')).toBe('neutral');
  });

  it('respeta el fallback de resolveRange y permite animaciones explícitas en Chart.js', () => {
    const emptyRanges = {} as unknown as State;
    expect(resolveRange(emptyRanges, 'home').key).toBe('1M');
    expect(resolveRange(emptyRanges, 'body', 'Todo').key).toBe('Todo');
    expect(resolveRange(emptyRanges, 'volume', '3M').key).toBe('3M');

    const cfg = normalizeChartConfig({
      type: 'line',
      data: { labels: ['01/11'], datasets: [{ label: 'Peso', data: [75] }] },
    });
    expect((cfg.options as Record<string, unknown>).animation).toBe(false);

    const explicitAnim = normalizeChartConfig({
      type: 'line',
      data: { labels: ['01/11'], datasets: [{ label: 'Peso', data: [75] }] },
      options: { animation: { duration: 120 } },
    });
    expect((explicitAnim.options as Record<string, unknown>).animation).toEqual({ duration: 120 });
  });

  it('expone estados vacíos coherentes en los ViewModels y marca ejemplos en calculadoras', () => {
    const settings = sanitizeSettings({});
    const emptyState: State = {
      tab: 'home',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    expect(buildVolumeViewModel(emptyState).hasStrength).toBe(false);
    const adhVm = buildAdherenceViewModel(emptyState);
    expect(adhVm.isEmpty).toBe(true);
    expect(adhVm.sleepChartCfg).toBeNull();
    expect(adhVm.stepsChartCfg).toBeNull();
    const homeVm = buildHomeViewModel(emptyState);
    expect(homeVm.isOnboarding).toBe(true);
    expect(homeVm.homeExCfg).toBeNull();
    expect(homeVm.bodyHomeCfg).toBeNull();
    const bodyVm = buildBodyViewModel(emptyState);
    expect(bodyVm.compCount).toBe(0);
    expect(bodyVm.hasAnyPerim).toBe(false);
    const calcVm = buildCalcViewModel(emptyState);
    expect(calcVm.usingSampleMeasures).toBe(true);
    expect(calcVm.usingSampleStrength).toBe(true);
  });
});

describe('calculadora nutricional', () => {
  it('calcula TMB, TDEE, objetivos, macros y reparto por comidas', () => {
    const result = calculateNutrition(70, 15, 1.65, 225, 2.2, 1, 4);
    expect(result.bmr).toBe(1655);
    expect(result.tdee).toBe(2731);
    expect(result.target).toBe(2956);
    expect(result.proteinG).toBe(154);
    expect(result.fatG).toBe(70);
    expect(result.perMeal.proteinG).toBe(39);
    expect(result.perMeal.fatG).toBe(18);
    expect(result.proteinPct + result.fatPct + result.carbsPct).toBe(100);
  });

  it('incluye recomposición y guarda rangos seguros de actividad', () => {
    expect(NUTRITION_PHASES.find((phase) => phase.id === 'recomp')?.delta).toBe(-150);
    expect(ACTIVITY_OPTIONS.map((option) => option.factor)).toEqual([1.55, 1.65, 1.75]);
    expect(calculateNutrition(70, 15, 99, -500, 2.2, 1.2, 5).target).toBeGreaterThan(0);
    expect(calculateNutrition(70, 15, 1.65, 0, 1.0, 0.6, 2).perMeal.proteinG).toBe(35);
    expect(calculateNutrition(70, 15, 1.65, 0, 2.2, 1.5, 6).perMeal.fatG).toBe(18);
  });

  it('recomienda actividad según fuerza reciente y pasos', () => {
    expect(recommendActivityFactor(2, 7000)).toBe(1.55);
    expect(recommendActivityFactor(4, 7000)).toBe(1.65);
    expect(recommendActivityFactor(6, 7000)).toBe(1.75);
    expect(recommendActivityFactor(2, 12000)).toBe(1.65);
  });
});

describe('cuerpo, calculadoras, adherencia y analítica', () => {
  it('soporta ejercicios de peso corporal (0 kg) en judge, summary y gráficas, y evita alertas falsas al lastrar', () => {
    const bwSessions = [
      { date: '2026-11-01', sets: [{ w: 0, r: 10 }], top: 0, repsAtTop: 10, volume: 0, e1rm: 0 },
      { date: '2026-11-08', sets: [{ w: 0, r: 12 }], top: 0, repsAtTop: 12, volume: 0, e1rm: 0 },
    ];
    const bwVerdict = judge(bwSessions, { name: 'Dominadas', sets: 3, reps: 15 });
    expect(bwVerdict.status).toBe('Récord personal (reps)');
    expect(bwVerdict.prescription).not.toContain('0 kg');

    const bwHit = judge(bwSessions, { name: 'Dominadas', sets: 1, reps: 12 });
    expect(bwHit.status).toBe('Añadir lastre o reps');

    const weightedTransition = judge([
      ...bwSessions,
      { date: '2026-11-15', sets: [{ w: 10, r: 8 }], top: 10, repsAtTop: 8, volume: 80, e1rm: 12.7 },
    ], { name: 'Dominadas', sets: 3, reps: 10 });
    expect(weightedTransition.status).toBe('Progresando (+10 kg)');

    const bwChart = exerciseChartConfig(bwSessions, chartAccentColor());
    expect(bwChart.data.datasets[0].label).toBe('Reps máx');
    expect(bwChart.data.datasets[0].data).toEqual([10, 12]);
    expect(bwChart.data.datasets[1].label).toBe('Reps totales');

    const settings = sanitizeSettings({ routines: { Pull: [{ name: 'Dominadas', sets: 2, reps: 12 }] } });
    const rows = [{
      id: 'bw-1', sessionId: 's1', ts: 1000, date: '2026-11-01', ref: 'name:Dominadas', day: 'Pull',
      sets: [{ w: 0, r: 10, done: true }],
    }];
    const state: State = {
      tab: 'workout', strength: rows, cardio: [], measures: [], wellbeing: [],
      settings, analysis: analyze(rows, settings), sel: {}, perimeter: 'arms', muscleSel: 'Espalda',
    };
    const summary = buildWorkoutSummary(state, {
      date: '2026-11-08', day: 'Pull', startedAt: Date.now() - 600000, curIdx: 0, targetRestSec: 90,
      exercises: [{ name: 'Dominadas', done: true, note: '', sets: [{ w: 0, r: 13, done: true }] }],
    }, 1);
    expect(summary.prNames).toContain('Dominadas');
  });

  it('evita fallo en buildCalcViewModel cuando una fila histórica tiene sets vacíos', () => {
    const settings = makePplSettings();
    const strength = [{
      id: 'bad',
      sessionId: 's-bad',
      ts: 1,
      date: '2026-11-16',
      ref: 'name:Press horizontal en máquina',
      sets: [],
      day: 'Push' as const,
    }];
    const state: State = {
      tab: 'calc',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    const vm = buildCalcViewModel(state);
    expect(vm.presets).toEqual([]);
    expect(vm.usingSampleStrength).toBe(true);
  });

  it('corrige 1RM (RIR 0, comas, presets), nutrición (suelo 1000 kcal), daysActivityFactor y override de perfil', async () => {
    const settings = sanitizeSettings({
      routines: { Push: [{ name: 'Press banca', sets: 3, reps: 10 }], EmpujeB: [{ name: 'press banca', sets: 3, reps: 8 }] },
      profile: { sex: 'hombre', age: 28, height: 176, goal: 'bulk', daysPerWeek: 4 },
    });
    const strength = [
      { id: 'r1', sessionId: 's1', ts: 1000, date: '2026-11-15', ref: 'name:Press banca', day: 'Push', sets: [{ w: 100, r: 1, done: true }] },
      { id: 'r2', sessionId: 's2', ts: 2000, date: '2026-11-16', ref: 'name:press banca', day: 'EmpujeB', sets: [{ w: 100, r: 1, done: true }] },
    ];
    const analysis = analyze(strength, settings);
    expect([...analysis.exercises.keys()]).toEqual(['Press banca']);

    const state: State = {
      tab: 'calc', strength, cardio: [], measures: [{ date: '2026-11-15', weight: 70, bf: 15 }], wellbeing: [],
      settings, analysis, sel: {}, perimeter: 'arms', muscleSel: 'Pecho',
      calcDraft: { w: '72,5', r: '1', rir: '0', goal: '0', act: '1.55' },
    };
    const vm = buildCalcViewModel(state);
    expect(vm.presets.filter((p) => p.n.toLowerCase() === 'press banca')).toHaveLength(1);
    expect(vm.oneRm).toBeCloseTo(72.5, 5);
    expect(vm.oneRmRir).toBeCloseTo(72.5, 5);
    expect(daysActivityFactor(4)).toBe('1.65');

    const rirVm = buildCalcViewModel({
      ...state,
      calcDraft: { w: '80', r: '5', rir: '2', goal: '0', act: '1.55' },
    });
    expect(rirVm.oneRmRir).toBeGreaterThan(rirVm.oneRm);
    expect(rirVm.zones[0].weightLabel).toBe(`${r1(rirVm.oneRmRir * 0.85)} kg`);

    const lowCal = calculateNutrition(45, 25, 1.55, -2000);
    expect(lowCal.target).toBe(1000);
    expect(lowCal.weeklyProjectionKg).toBeCloseTo(-0.64, 2);

    const profileActions = createProfileActions({ getState: () => state, persist: async () => {}, render: () => {}, toast: () => {} });
    await profileActions.updateProfileGoal('cut');
    await profileActions.updateProfileDays('5');
    expect(state.calcDraft?.goal).toBeUndefined();
    expect(state.calcDraft?.act).toBeUndefined();
  });

  it('calcula media móvil 7d sin perder 6 días previos, amplía 1A/Todo y racha completa en Adherencia', () => {
    const today = todayIso();
    const daysAgo = (n: number) => todayIso(new Date(Date.now() - n * 864e5));
    const measures = [
      { date: daysAgo(35), weight: 80 },
      { date: daysAgo(33), weight: 78 },
      { date: daysAgo(29), weight: 78 },
    ];
    const visible = measures.slice(1);
    const avgs = movingAverage7dFor(visible, measures);
    expect(avgs[0]).toBe(79);
    const bodyHomeCfg = buildBodyHomeChartConfig(visible, measures)!;
    expect(bodyHomeCfg.data.datasets[0].data[0]).toBe(79);
    const compCfg = buildCompChartConfig(visible, 'weight', measures)!;
    expect(compCfg.data.datasets[0].data[0]).toBe(79);

    const wYear = weeksForBounds({ key: '1A', from: daysAgo(365), to: null, label: '1A', days: 365 }, [daysAgo(365)], 12, 4, 104);
    expect(wYear.length).toBeGreaterThan(26);

    const settings = sanitizeSettings({});
    const curWkMs = Date.parse(`${isoWeekStart(today)}T00:00:00Z`);
    const streakRows = [];
    for (let w = 1; w <= 6; w++) {
      for (let d = 0; d < 3; d++) {
        const dt = new Date(curWkMs - w * 7 * 864e5 + d * 864e5).toISOString().slice(0, 10);
        streakRows.push({
          id: `st-${w}-${d}`, sessionId: `sess-${w}-${d}`, ts: Date.parse(`${dt}T10:00:00Z`),
          date: dt, ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8, done: true }],
        });
      }
    }
    const adhVm = buildAdherenceViewModel({
      tab: 'adherence', strength: streakRows, cardio: [], wellbeing: [], measures: [],
      settings, analysis: analyze(streakRows, settings), sel: {}, perimeter: 'arms', muscleSel: 'Pecho',
      ranges: { adherence: '1M' },
    });
    expect(adhVm.streak).toBe(6);

    const homeVm = buildHomeViewModel({
      tab: 'home', strength: streakRows, cardio: [],
      wellbeing: [{ date: today, steps: 9500 }], measures: [],
      settings, analysis: analyze(streakRows, settings), sel: {}, perimeter: 'arms', muscleSel: 'Pecho',
      ranges: { home: 'Todo' },
    });
    expect(homeVm.fourthMetric.lbl).toBe('Sueño / Pasos');

    const ex = analyze(streakRows, settings).exercises.get('Press de banca')!;
    const filteredEx = filterExByRange(ex, { key: 'Custom', from: daysAgo(1), to: daysAgo(1), label: 'Custom' });
    expect(filteredEx.status).toBe('Sin datos');
  });

  it('agrupa perímetros en buildBodyViewModel, combina sesiones recientes y abre editHistorySession', async () => {
    const settings = makePplSettings();
    const today = todayIso();
    const strength = [
      { id: 's1', ts: 1, date: today, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }], sessionId: `manual-${today}-Push`, durMin: 45, avgHr: 124, kcal: 320 },
      { id: 's2', ts: 2, date: today, ref: 'name:Dominadas', day: 'Pull' as const, sets: [{ w: 10, r: 8 }], sessionId: `manual-${today}-Pull` },
    ];
    const measures: Measure[] = [
      { date: today, weight: 75.5, bf: 14.5, muscle: 35.6, waist: 80.1, torso: 103, armL: 36.5, armR: 36.8, thighL: 57.5, thighR: 57.8 },
    ];
    const cardio = [
      { id: 'c1', ts: 3, date: today, type: 1, durMin: 30, distKm: 4.5, avgHr: 142, kcal: 310, vo2: 47.2 },
    ];
    const base: State = {
      tab: 'body',
      strength,
      cardio,
      measures,
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      ranges: { volume: '6M', adherence: '3M' },
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const bodyVm = buildBodyViewModel(base);
    expect(bodyVm.hasAnyPerim).toBe(true);
    expect(bodyVm.perimGroups.length).toBeGreaterThanOrEqual(2);
    expect(bodyVm.tableCols.map((c) => c.key)).toEqual(
      expect.arrayContaining(['weight', 'bf', 'muscle', 'waist', 'torso', 'armL', 'armR', 'thighL', 'thighR']),
    );

    const volVm = buildVolumeViewModel({ ...base, tab: 'volume' });
    expect(volVm.weeks.length).toBeGreaterThan(6);

    const adhVm = buildAdherenceViewModel({ ...base, tab: 'adherence' });
    expect(adhVm.recentSessions).toHaveLength(3);
    expect(adhVm.sessionFilters.length).toBeGreaterThan(1);

    let switchedTab = 'adherence';
    let committed: State['logDraft'] | undefined;
    const histActions = createLogHistoryActions(
      {
        getState: () => ({ ...base, tab: switchedTab }),
        commitDraft: (d) => { committed = d; },
        reload: async () => {},
        setTab: (t) => { switchedTab = t; },
        queueSync: () => {},
        toast: () => {},
        askConfirm: async () => true,
      },
      () => initLogDraft(base, 'Push', today),
      async () => true,
    );
    await histActions.editHistorySession(`manual-${today}-Push`, today, 'Push');
    expect(switchedTab).toBe('log');
    expect(committed?.day).toBe('Push');
  });

  it('mantiene onboarding con medidas sin entrenos, expone consejos IA en 1M y adapta racha', () => {
    const today = todayIso();
    const settings = makePplSettings({
      aiTone: 'simple',
      profile: { sex: 'hombre', age: 30, height: 175, goal: 'bulk', daysPerWeek: 2, experience: 'beginner' },
      ai: {
        date: today,
        tone: 'simple',
        summary: 'Buen progreso',
        overview: { overallStatus: 'Bien', highlights: [], sections: [] },
        byExercise: {
          'Press de banca': {
            status: 'Listo para subir',
            prescription: 'Sube a 82,5 kg',
            biomech: 'Retracción escapular',
          },
        },
      },
    });

    const onboardingWithWeight: State = {
      tab: 'home',
      strength: [],
      cardio: [],
      measures: [{ date: today, weight: 75 }],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    expect(buildHomeViewModel(onboardingWithWeight).isOnboarding).toBe(true);
    expect(createWizardDraft(onboardingWithWeight).aiTone).toBe('simple');
    expect(createWizardDraft({ ...onboardingWithWeight, settings: sanitizeSettings({}) }).aiTone).toBe('simple');

    const strength = [
      { id: 's1', sessionId: 'sess-1', ts: Date.now() - 864e5, date: today, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 80, r: 8, done: true }] },
    ];
    const activeState: State = { ...onboardingWithWeight, strength, analysis: analyze(strength, settings) };

    const homeVm = buildHomeViewModel(activeState);
    expect(homeVm.hasFilter).toBe(true);
    expect(homeVm.nextRoutine).toBe('Pull');
    expect(homeVm.sessionsThisWeek).toBe(1);
    expect(homeVm.targetDaysPerWeek).toBe(2);
    expect(homeVm.rows.find((r) => r.e.name === 'Press de banca')?.aiStatus).toBe('Listo para subir');

    const dayVm = buildDayRoutineViewModel(activeState, 'Push');
    expect(dayVm.hasFilter).toBe(true);
    expect(dayVm.aiFor(dayVm.primary[0])?.prescription).toBe('Sube a 82,5 kg');

    const curWkMs = Date.parse(`${isoWeekStart(today)}T00:00:00Z`);
    const twoDayRows = [1, 2, 3].flatMap((w) =>
      [0, 2].map((d, i) => {
        const dt = new Date(curWkMs - w * 7 * 864e5 + d * 864e5).toISOString().slice(0, 10);
        return { id: `td-${w}-${i}`, sessionId: `tds-${w}-${i}`, ts: Date.parse(`${dt}T10:00:00Z`), date: dt, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 70, r: 8, done: true }] };
      }),
    );
    const adhVm = buildAdherenceViewModel({ ...activeState, strength: twoDayRows, analysis: analyze(twoDayRows, settings) });
    expect(adhVm.targetDays).toBe(2);
    expect(adhVm.streak).toBe(3);

    expect(buildBodyViewModel(activeState).hasAnyPerim).toBe(false);
    expect(buildVolumeViewModel(activeState).summaryText).toContain('Esta semana (en curso)');
    expect(buildVolumeViewModel({ ...activeState, strength: twoDayRows, analysis: analyze(twoDayRows, settings) }).summaryText).toContain('Última semana completa');
  });

  it('sincroniza objetivo del perfil con Fases al llamar updateProfileGoal', async () => {
    const today = todayIso();
    const settings = sanitizeSettings({ profile: { goal: 'bulk' } });
    const syncState: State = {
      tab: 'settings',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    const profileActions = createProfileActions({
      getState: () => syncState,
      persist: async () => {},
      render: () => {},
      toast: () => {},
    });
    await profileActions.updateProfileGoal('cut');
    expect(syncState.settings.phases.some((p) => p.name === 'Definición' && p.start === today)).toBe(true);
  });

  it('gestiona simulación temporal en CalcViewModel, resetCalcBody, getFieldInputMeta y includeBf en buildCompChartConfig', () => {
    const today = todayIso();
    const settings = sanitizeSettings({ routines: { Push: [{ name: 'Press de banca', sets: 3, reps: 8 }] } });
    const base: State = {
      tab: 'calc',
      strength: [{ id: 's1', sessionId: 'sess-abc', ts: Date.now(), date: today, ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8, done: true }], note: 'Hombro OK' }],
      cardio: [],
      wellbeing: [],
      measures: [{ date: today, weight: 78, bf: 16 }],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    base.analysis = analyze(base.strength, settings);

    const simState: State = { ...base, calcDraft: { bodyW: '72,5', bodyBf: '12' } };
    const calcVm = buildCalcViewModel(simState);
    expect(calcVm.w).toBe(72.5);
    expect(calcVm.bf).toBe(12);
    expect(calcVm.hasBodyOverride).toBe(true);

    const calcActions = createProfileActions({ getState: () => simState, persist: async () => {}, render: () => {}, toast: () => {} });
    calcActions.resetCalcBody();
    expect(simState.calcDraft?.bodyW).toBeUndefined();
    expect(buildCalcViewModel(simState).w).toBe(78);

    const bodyVm = buildBodyViewModel(base);
    expect(bodyVm.getFieldInputMeta('weight')).toEqual({ value: '78', placeholder: '—', lastLabel: 'Últ: 78' });
    expect(bodyVm.hasCompBf).toBe(true);
    const compDefaultCfg = buildCompChartConfig(bodyVm.msInRange, 'weight', base.measures, { includeBf: false });
    expect(compDefaultCfg?.data.datasets.map((d) => d.label)).toEqual(['Tendencia 7d (kg)', 'Peso diario (kg)']);

    const waistOnlyState: State = { ...base, measures: [{ date: today, weight: 78, waist: 80 }] };
    expect(buildBodyViewModel(waistOnlyState).hasAnyPerimChart).toBe(true);
  });

  it('lote 2 DRY y tipos: effectiveMuscleCredits, parseDecimal, diffIsoDays, cleanIso estricto y findAnalyzedExercise', () => {
    expect(effectiveMuscleCredits({ p: 'Pecho', s: ['Tríceps', 'Pecho', 'Tríceps', 'Hombros'] })).toEqual([
      ['Pecho', 1],
      ['Tríceps', 0.5],
      ['Hombros', 0.5],
    ]);

    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal('   ')).toBeUndefined();
    expect(diffIsoDays('2026-11-20', '2026-11-24')).toBe(5);
    expect(daysAgoIso(0, Date.parse('2026-11-24T12:00:00Z'))).toBe('2026-11-24');

    const settings = sanitizeSettings({});
    const today = todayIso();
    const strength = [
      { id: 'f1', sessionId: 'fs1', ts: 1000, date: today, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 80, r: 8, done: true }] },
    ];
    const analysis = analyze(strength, settings);
    expect(findAnalyzedExercise(analysis, 'Press de banca')?.n).toBe(1);
    expect(findAnalyzedExercise(analysis, '  press   de banca ')?.n).toBe(1);

    const invalidRangeState: State = {
      tab: 'home',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis,
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      ranges: { home: 'Custom' },
      customRanges: { home: { from: '2026-02-31', to: today } },
    };
    expect(resolveRange(invalidRangeState, 'home').from).toBeNull();

    const firstDayAdh = buildAdherenceViewModel({
      ...invalidRangeState,
      tab: 'adherence',
      ranges: { adherence: '1M' },
      customRanges: undefined,
    });
    expect(firstDayAdh.isCurrentWeekOnly).toBe(true);
    expect(firstDayAdh.avg).toBe(1);

    const sleepOnlyAdh = buildAdherenceViewModel({
      ...invalidRangeState,
      tab: 'adherence',
      ranges: { adherence: '1M' },
      customRanges: undefined,
      wellbeing: [{ date: today, sleepMin: 450, steps: 8500 }],
    });
    expect(sleepOnlyAdh.sleepChartCfg?.data.datasets.map((d) => d.label)).toEqual(['Sueño (h)']);
    expect(sleepOnlyAdh.sleepChartCfg?.options).toBeUndefined();
    expect(sleepOnlyAdh.stepsChartCfg?.data.datasets[0]?.backgroundColor).toBe(chartAccentColor());

    expect(daysAgoIso(5, Date.parse('2026-11-26T12:00:00Z'))).toBe('2026-11-21');
  });
});

describe('parseMeasureFormData', () => {
  const existing: Measure = {
    date: '2026-11-20',
    weight: 78,
    waist: 82,
    armL: 36,
    note: 'Ayunas',
  };

  it('preserva perímetros ocultos ausentes del FormData y borra los que viajan vacíos', () => {
    const fd = new FormData();
    fd.set('date', '2026-11-20');
    fd.set('weight', '77,5');
    fd.set('waist', '');

    const res = parseMeasureFormData(fd, (d) => (d === existing.date ? existing : undefined));
    expect('measure' in res).toBe(true);
    if ('measure' in res) {
      expect(res.measure).toEqual({ date: '2026-11-20', weight: 77.5, armL: 36, note: 'Ayunas' });
      expect(res.measure.waist).toBeUndefined();
    }
  });

  it('rechaza fecha inválida, formulario vacío y valores fuera de MEASURE_BOUNDS', () => {
    const badDate = new FormData();
    badDate.set('date', '2026-02-31');
    badDate.set('weight', '78');
    expect(parseMeasureFormData(badDate, () => undefined)).toHaveProperty('error');

    const empty = new FormData();
    empty.set('date', '2026-11-20');
    empty.set('weight', '   ');
    expect(parseMeasureFormData(empty, () => undefined)).toHaveProperty('error');

    const outOfBounds = new FormData();
    outOfBounds.set('date', '2026-11-20');
    outOfBounds.set('weight', '999');
    const res = parseMeasureFormData(outOfBounds, () => undefined);
    expect('error' in res && res.error).toContain('Valor fuera de rango');
  });
});

describe('analyticsActions persistencia IDB, SyncMeta y demoMode', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeHarness(overrides: Partial<State> = {}) {
    const settings = makePplSettings();
    let state: State = {
      tab: 'body',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      ...overrides,
    };
    let queued = 0;
    const toasts: string[] = [];
    let confirmAnswer = true;
    const actions = createAnalyticsActions({
      getState: () => state,
      persist: async () => {},
      reload: async () => {
        if (state.demoMode) return;
        const [measures, wellbeing] = await Promise.all([
          getAll<Measure>('measures'),
          getAll<DailyWellbeing>('wellbeing'),
        ]);
        state = { ...state, measures, wellbeing };
      },
      render: () => {},
      queueSync: () => { queued += 1; },
      toast: (msg) => { toasts.push(msg); },
      askConfirm: async () => confirmAnswer,
    });
    return {
      actions,
      getState: () => state,
      getQueued: () => queued,
      toasts,
      setConfirm: (v: boolean) => { confirmAnswer = v; },
    };
  }

  it('saveWellbeing y deleteWellbeing persisten en IDB y actualizan SyncMeta', async () => {
    const h = makeHarness();

    expect(await h.actions.saveWellbeing({ date: '2026-11-31', steps: 9000 })).toBe(false);
    expect(await h.actions.saveWellbeing({ date: '2026-11-20' })).toBe(false);
    expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([]);

    expect(await h.actions.saveWellbeing({ date: '2026-11-20', sleepMin: 450, steps: 9200 })).toBe(true);
    expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([
      { date: '2026-11-20', sleepMin: 450, steps: 9200 },
    ]);
    expect(loadSyncMeta().dirtyKeys.wellbeing_2026?.['2026-11-20']).toBeTypeOf('number');
    expect(h.getQueued()).toBe(1);

    h.setConfirm(false);
    expect(await h.actions.deleteWellbeing('2026-11-20')).toBe(false);
    expect(await getAll<DailyWellbeing>('wellbeing')).toHaveLength(1);

    h.setConfirm(true);
    expect(await h.actions.deleteWellbeing('2026-11-20')).toBe(true);
    expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([]);
    const meta = loadSyncMeta();
    expect(meta.dirtyKeys.wellbeing_2026?.['2026-11-20']).toBeUndefined();
    expect(meta.deleted.wellbeing_2026?.['2026-11-20']).toBeTypeOf('number');
  });

  it('deleteMeasure borra en IDB y genera tombstone en SyncMeta', async () => {
    const row: Measure = { date: '2026-11-22', weight: 76.4 };
    await putMany('measures', [row]);
    const h = makeHarness({ measures: [row] });

    h.setConfirm(false);
    await h.actions.deleteMeasure('2026-11-22');
    expect(await getAll<Measure>('measures')).toHaveLength(1);

    h.setConfirm(true);
    await h.actions.deleteMeasure('2026-11-22');
    expect(await getAll<Measure>('measures')).toEqual([]);
    expect(loadSyncMeta().deleted.measures_all?.['2026-11-22']).toBeTypeOf('number');
    expect(h.getQueued()).toBe(1);
  });

  it('en demoMode aísla saveWellbeing, deleteWellbeing y deleteMeasure de IDB y SyncMeta', async () => {
    const existingMeasure: Measure = { date: '2026-11-22', weight: 76.4 };
    const h = makeHarness({ demoMode: true, measures: [existingMeasure] });

    expect(await h.actions.saveWellbeing({ date: '2026-11-22', sleepMin: 420 })).toBe(true);
    expect(h.getState().wellbeing).toEqual([{ date: '2026-11-22', sleepMin: 420 }]);
    expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([]);
    expect(loadSyncMeta().dirtyKeys).toEqual({});

    expect(await h.actions.deleteWellbeing('2026-11-22')).toBe(true);
    expect(h.getState().wellbeing).toEqual([]);
    expect(loadSyncMeta().deleted).toEqual({});

    await h.actions.deleteMeasure('2026-11-22');
    expect(h.getState().measures).toEqual([]);
    expect(await getAll<Measure>('measures')).toEqual([]);
    expect(loadSyncMeta().deleted).toEqual({});
  });
});
