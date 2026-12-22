import type { ChartConfiguration } from 'chart.js';
import { MEASURE_FIELDS, type Measure, type NumericMeasureKey } from '../types';
import { inRange, movingAverage7dFor, resolveRange, short, type State } from '../ui/shared';
import { CHART_COLORS, PERIMETER_PALETTE } from '../ui/palette';
import { chartAccentColor } from '../ui/theme';

export const PERIM: Record<string, { label: string; keys: NumericMeasureKey[] }> = {
  arms: { label: 'Brazos', keys: ['armL', 'armR'] },
  thighs: { label: 'Muslos', keys: ['thighL', 'thighR'] },
  trunk: { label: 'Torso / Cintura / Hombros / Glúteo', keys: ['torso', 'waist', 'shoulders', 'glute'] },
  calves: { label: 'Gemelos y rodillas', keys: ['calfL', 'calfR', 'kneeL', 'kneeR'] },
};

export const PERIM_GROUPS: { title: string; keys: NumericMeasureKey[] }[] = [
  { title: 'Torso y cadera', keys: ['torso', 'shoulders', 'glute'] },
  { title: 'Brazos', keys: ['armL', 'armR'] },
  { title: 'Piernas', keys: ['thighL', 'thighR', 'kneeL', 'kneeR', 'calfL', 'calfR'] },
];

export const PERIM_ALL_KEYS: NumericMeasureKey[] = PERIM_GROUPS.flatMap((g) => g.keys);
const MEASURE_LABEL = new Map<NumericMeasureKey, string>(MEASURE_FIELDS.map((f) => [f.key, f.label]));
const PAL = PERIMETER_PALETTE;

/** Construye la configuración de Composición Corporal separando Peso y Masa muscular. */
export function buildCompChartConfig(
  msInRange: Measure[],
  mode: 'weight' | 'muscle' = 'weight',
  allMeasures?: Measure[],
  opts?: { includeMuscle?: boolean; includeBf?: boolean },
): ChartConfiguration<'line'> | null {
  const includeMuscle = opts?.includeMuscle ?? true;
  const includeBf = opts?.includeBf ?? true;
  const comp = msInRange.filter((m) => m.weight != null || m.bf != null || (includeMuscle && m.muscle != null));
  if (!comp.length) return null;
  const hasWeight = comp.some((m) => m.weight != null);
  const hasMuscle = includeMuscle && comp.some((m) => m.muscle != null);
  const hasBf = comp.some((m) => m.bf != null);
  const showMuscle = (mode === 'muscle' && hasMuscle) || (!hasWeight && hasMuscle);
  const showBf = hasBf && (includeBf || (!hasWeight && !hasMuscle));
  const datasets: ChartConfiguration<'line'>['data']['datasets'] = [];

  if (showMuscle) {
    datasets.push({
      label: 'Masa muscular (kg)',
      data: comp.map((m) => m.muscle ?? null),
      borderColor: CHART_COLORS.emerald,
      backgroundColor: CHART_COLORS.emerald,
      yAxisID: 'y',
      tension: 0.25,
      spanGaps: true,
    });
  } else if (hasWeight) {
    const accent = chartAccentColor();
    datasets.push(
      {
        label: 'Tendencia 7d (kg)',
        data: movingAverage7dFor(comp, allMeasures),
        borderColor: accent,
        backgroundColor: accent,
        borderWidth: 2.5,
        pointRadius: 0,
        yAxisID: 'y',
        tension: 0.3,
        spanGaps: true,
      },
      {
        label: 'Peso diario (kg)',
        data: comp.map((m) => m.weight ?? null),
        borderColor: 'rgba(148,163,168,0.55)',
        backgroundColor: 'rgba(148,163,168,0.65)',
        borderDash: [3, 3],
        borderWidth: 1.5,
        pointRadius: 2,
        yAxisID: 'y',
        tension: 0.2,
        spanGaps: true,
      },
    );
  }

  if (showBf) {
    datasets.push({
      label: '% Grasa',
      data: comp.map((m) => m.bf ?? null),
      borderColor: CHART_COLORS.amber,
      backgroundColor: CHART_COLORS.amber,
      yAxisID: hasWeight || hasMuscle ? 'y1' : 'y',
      tension: 0.25,
      spanGaps: true,
    });
  }

  const hasDualY = (hasWeight || hasMuscle) && showBf;
  return {
    type: 'line',
    data: { labels: comp.map((m) => short(m.date)), datasets },
    options: hasDualY
      ? {
          animation: { duration: 320, easing: 'easeOutCubic' },
          scales: { y: { position: 'left' }, y1: { position: 'right', grid: { drawOnChartArea: false } } },
        }
      : { animation: { duration: 320, easing: 'easeOutCubic' } },
  };
}

/** Construye la configuración del gráfico de perímetros según el grupo activo o indicado. */
export function buildPerimChartConfig(
  state: State,
  msInRange?: Measure[],
  perimeterKey?: string,
): ChartConfiguration<'line'> | null {
  const list = msInRange ?? (() => {
    const bounds = resolveRange(state, 'body', 'Todo');
    const hasFilter = Boolean(bounds.from || bounds.to);
    return hasFilter ? state.measures.filter((m) => inRange(m.date, bounds)) : state.measures;
  })();
  const pk = PERIM[perimeterKey ?? state.perimeter] ?? PERIM.arms;
  const perimRows = list.filter((m) => pk.keys.some((k) => m[k] != null));
  if (!perimRows.length) return null;
  const activeKeys = pk.keys.filter((k) => perimRows.some((m) => m[k] != null));
  const accent = chartAccentColor();
  return {
    type: 'line',
    data: {
      labels: perimRows.map((m) => short(m.date)),
      datasets: activeKeys.map((k, i) => {
        const color = i === 0 ? accent : PAL[i % PAL.length];
        return {
          label: MEASURE_LABEL.get(k) ?? k,
          data: perimRows.map((m) => m[k] ?? null),
          borderColor: color,
          backgroundColor: color,
          tension: 0.25,
          spanGaps: true,
        };
      }),
    },
    options: {
      plugins: { legend: { display: true } },
    },
  };
}
