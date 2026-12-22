import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCompChartConfig, buildPerimChartConfig } from '../src/store/bodyChartConfigs';
import { buildBodyHomeChartConfig } from '../src/store/homeChartConfigs';
import { normalizeChartConfig } from '../src/ui/charts';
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
});
