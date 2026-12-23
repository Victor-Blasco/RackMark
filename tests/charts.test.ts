import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCompChartConfig, buildPerimChartConfig } from '../src/store/bodyChartConfigs';
import { buildBodyHomeChartConfig, exerciseChartConfig } from '../src/store/homeChartConfigs';
import { normalizeChartConfig } from '../src/ui/charts';
import { linearTrendSeries } from '../src/ui/shared';
import { makeTestState } from './helpers/makeState';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeChartConfig', () => {
  it('configura display: auto en ejes Y y desactiva animación en hide/show de leyenda', () => {
    const normalized = normalizeChartConfig({
      type: 'line',
      data: {
        labels: ['01/12', '02/12'],
        datasets: [
          { label: 'Peso (kg)', data: [75, 74.8], yAxisID: 'y' },
          { label: '% Grasa', data: [16, 15.8], yAxisID: 'y1' },
        ],
      },
      options: {
        animation: { duration: 320, easing: 'easeOutCubic' },
        scales: {
          y: { position: 'left' },
          y1: { position: 'right' },
        },
      },
    });

    const scales = normalized.options?.scales as Record<string, { display?: unknown }>;
    expect(scales.y.display).toBe('auto');
    expect(scales.y1.display).toBe('auto');

    const transitions = (normalized.options as Record<string, unknown>).transitions as {
      hide?: { animation?: { duration?: number } };
      show?: { animation?: { duration?: number } };
    };
    expect(transitions.hide?.animation?.duration).toBe(0);
    expect(transitions.show?.animation?.duration).toBe(0);
  });

  it('prioriza prefers-reduced-motion sobre options.animation explícita', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const reduced = normalizeChartConfig({
      type: 'line',
      data: { labels: ['01/11'], datasets: [{ label: 'Peso', data: [75] }] },
      options: { animation: { duration: 150 } },
    });
    expect((reduced.options as Record<string, unknown>).animation).toBe(false);
  });
});

describe('buildBodyHomeChartConfig y buildCompChartConfig', () => {
  it('mantiene escalas separadas sin eje y1 cuando solo hay una magnitud', () => {
    const onlyWeight = buildBodyHomeChartConfig([{ date: '2026-11-10', weight: 75 }]);
    expect(onlyWeight?.data.datasets.map((d) => d.label)).toEqual(['Tendencia 7d (kg)', 'Peso diario (kg)']);
    expect((onlyWeight?.options?.scales as Record<string, unknown>)?.y1).toBeUndefined();

    const ms = [{ date: '2026-11-10', weight: 75, muscle: 35 }];
    const weightMode = buildCompChartConfig(ms, 'weight');
    expect(weightMode?.data.datasets.map((d) => d.label)).toEqual(['Tendencia 7d (kg)', 'Peso diario (kg)']);
    expect((weightMode?.options?.scales as Record<string, unknown>)?.y1).toBeUndefined();

    const muscleMode = buildCompChartConfig(ms, 'muscle');
    expect(muscleMode?.data.datasets.map((d) => d.label)).toEqual(['Masa muscular (kg)']);
    expect((muscleMode?.options?.scales as Record<string, unknown>)?.y1).toBeUndefined();
  });

  it('añade eje y1 solo cuando combina peso y % de grasa', () => {
    const withBf = buildCompChartConfig([
      { date: '2026-11-10', weight: 75, bf: 15 },
      { date: '2026-11-12', weight: 74.8, bf: 14.8 },
    ], 'weight');
    expect(withBf?.data.datasets.map((d) => d.label)).toEqual(['Tendencia 7d (kg)', 'Peso diario (kg)', '% Grasa']);
    expect((withBf?.options?.scales as Record<string, unknown>)?.y1).toBeDefined();
  });

  it('usa el acento adaptado al tema en la serie principal de perímetros', () => {
    const state = makeTestState({
      measures: [{ date: '2026-12-20', waist: 80 }],
    });

    vi.stubGlobal('document', { documentElement: { dataset: { theme: 'light' } } });
    const lightCfg = buildPerimChartConfig(state, state.measures, 'trunk');
    expect(lightCfg?.data.datasets[0]?.borderColor).toBe('#0F766E');

    vi.stubGlobal('document', { documentElement: { dataset: { theme: 'dark' } } });
    const darkCfg = buildPerimChartConfig(state, state.measures, 'trunk');
    expect(darkCfg?.data.datasets[0]?.borderColor).toBe('#2DD4BF');
  });

  it('oculta rectas de tendencia lineal por defecto y las enfoca cuando showTrend está activo', () => {
    const measures = [
      { date: '2026-11-01', weight: 80, bf: 18, muscle: 36 },
      { date: '2026-11-11', weight: 79, bf: 17.5, muscle: 36.2 },
      { date: '2026-11-21', weight: 78, bf: 17, muscle: 36.4 },
    ];
    const defaultComp = buildCompChartConfig(measures, 'weight');
    expect(defaultComp?.data.datasets.map((d) => d.label)).toEqual([
      'Tendencia 7d (kg)',
      'Peso diario (kg)',
      '% Grasa',
    ]);

    const trendComp = buildCompChartConfig(measures, 'weight', undefined, { showTrend: true });
    expect(trendComp?.data.datasets.map((d) => d.label)).toEqual([
      'Tendencia 7d (kg)',
      'Peso diario (kg)',
      '% Grasa',
      'Tendencia lineal peso (kg)',
      'Tendencia % grasa',
    ]);
    expect(trendComp?.data.datasets.find((d) => d.label === 'Tendencia lineal peso (kg)')?.order).toBe(0);
    expect(trendComp?.data.datasets.find((d) => d.label === 'Tendencia 7d (kg)')?.order).toBe(2);
    expect(trendComp?.data.datasets.find((d) => d.label === 'Peso diario (kg)')?.order).toBe(3);

    const muscleMeasures = [
      { date: '2026-11-01', muscle: 36 },
      { date: '2026-11-11', muscle: 36.5 },
      { date: '2026-11-21', muscle: 37 },
    ];
    expect(buildCompChartConfig(muscleMeasures, 'muscle')?.data.datasets.map((d) => d.label)).toEqual([
      'Masa muscular (kg)',
    ]);
    const muscleTrend = buildCompChartConfig(muscleMeasures, 'muscle', undefined, { showTrend: true });
    expect(muscleTrend?.data.datasets.map((d) => d.label)).toEqual([
      'Masa muscular (kg)',
      'Tendencia músculo (kg)',
    ]);
    expect(muscleTrend?.data.datasets.find((d) => d.label === 'Tendencia músculo (kg)')?.order).toBe(0);
    expect(muscleTrend?.data.datasets.find((d) => d.label === 'Masa muscular (kg)')?.order).toBe(2);
  });
});

describe('linearTrendSeries y exerciseChartConfig', () => {
  it('calcula la regresión lineal usando fechas reales y devuelve null con menos de 3 puntos o fechas iguales', () => {
    expect(linearTrendSeries([
      { date: '2026-11-01', value: 80 },
      { date: '2026-11-10', value: 82 },
    ])).toBeNull();

    expect(linearTrendSeries([
      { date: '2026-11-01', value: 80 },
      { date: '2026-11-01', value: 82 },
      { date: '2026-11-01', value: 84 },
    ])).toBeNull();

    const series = linearTrendSeries([
      { date: '2026-11-01', value: 100 },
      { date: '2026-11-06', value: null },
      { date: '2026-11-11', value: 110 },
      { date: '2026-11-21', value: 120 },
    ]);
    expect(series).toEqual([100, 105, 110, 120]);
  });

  it('oculta Tendencia por defecto en exerciseChartConfig y la enfoca cuando showTrend está activo', () => {
    const base = [
      { date: '2026-11-01', sets: [{ w: 80, r: 8 }], top: 80, repsAtTop: 8, volume: 640, e1rm: 101.3 },
      { date: '2026-11-08', sets: [{ w: 82.5, r: 8 }], top: 82.5, repsAtTop: 8, volume: 660, e1rm: 104.5 },
    ];
    expect(exerciseChartConfig(base, '#2DD4BF', { showTrend: true }).data.datasets.map((d) => d.label)).toEqual([
      'Peso máx (kg)',
      'Kilos totales (kg)',
    ]);

    const threeSessions = [
      ...base,
      { date: '2026-11-15', sets: [{ w: 85, r: 8 }], top: 85, repsAtTop: 8, volume: 680, e1rm: 107.7 },
    ];
    expect(exerciseChartConfig(threeSessions, '#2DD4BF').data.datasets.map((d) => d.label)).toEqual([
      'Peso máx (kg)',
      'Kilos totales (kg)',
    ]);

    const cfg = exerciseChartConfig(threeSessions, '#2DD4BF', { showTrend: true });
    expect(cfg.data.datasets.map((d) => d.label)).toEqual([
      'Peso máx (kg)',
      'Kilos totales (kg)',
      'Tendencia',
    ]);
    expect(cfg.data.datasets[0]?.order).toBe(2);
    expect(cfg.data.datasets[1]?.order).toBe(3);
    expect(cfg.data.datasets[2]?.order).toBe(0);
    const labelFn = cfg.options?.plugins?.tooltip?.callbacks?.label;
    expect(typeof labelFn).toBe('function');
    const rendered = (labelFn as (ctx: unknown) => string).call(null, {
      dataset: { label: 'Tendencia' },
      datasetIndex: 2,
      dataIndex: 1,
      parsed: { y: 82.5 },
    });
    expect(rendered).toBe('Tendencia: 82,5 kg');
  });
});
