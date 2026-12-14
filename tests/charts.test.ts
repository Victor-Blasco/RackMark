import { describe, expect, it } from 'vitest';
import { normalizeChartConfig } from '../src/ui/charts';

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
});
