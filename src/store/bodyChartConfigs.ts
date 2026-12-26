import type { ChartConfiguration } from 'chart.js';
import { t, tMeasureLabel, type TranslationKey } from '../i18n';
import type { Measure, NumericMeasureKey } from '../types';
import { inRange, linearTrendSeries, movingAverage7dFor, resolveRange, short, type State } from '../ui/shared';
import { CHART_COLORS } from '../ui/palette';
import { chartAccentColor, chartAccentMutedColor, chartAmberColor, chartNeutralMutedColor, chartPerimeterPalette } from '../ui/theme';

export const PERIM: Record<string, { label: string; keys: NumericMeasureKey[] }> = {
  arms: { label: 'Brazos', keys: ['armL', 'armR'] },
  thighs: { label: 'Muslos', keys: ['thighL', 'thighR'] },
  trunk: { label: 'Torso / Cintura / Hombros / Glúteo', keys: ['torso', 'waist', 'shoulders', 'glute'] },
  calves: { label: 'Gemelos y rodillas', keys: ['calfL', 'calfR', 'kneeL', 'kneeR'] },
};

const PERIM_LABEL_KEYS: Record<string, TranslationKey> = {
  arms: 'body.perimArms',
  thighs: 'body.perimThighs',
  trunk: 'body.perimTrunk',
  calves: 'body.perimCalves',
};

export const PERIM_GROUPS: { title: string; keys: NumericMeasureKey[] }[] = [
  { title: 'Torso y cadera', keys: ['torso', 'shoulders', 'glute'] },
  { title: 'Brazos', keys: ['armL', 'armR'] },
  { title: 'Piernas', keys: ['thighL', 'thighR', 'kneeL', 'kneeR', 'calfL', 'calfR'] },
];

const PERIM_GROUP_DEFS: { titleKey: TranslationKey; keys: NumericMeasureKey[] }[] = [
  { titleKey: 'body.perimGroupTrunk', keys: ['torso', 'shoulders', 'glute'] },
  { titleKey: 'body.perimGroupArms', keys: ['armL', 'armR'] },
  { titleKey: 'body.perimGroupLegs', keys: ['thighL', 'thighR', 'kneeL', 'kneeR', 'calfL', 'calfR'] },
];

export const PERIM_ALL_KEYS: NumericMeasureKey[] = PERIM_GROUPS.flatMap((g) => g.keys);

/** Devuelve la etiqueta traducida de un grupo de perímetros para la gráfica. */
export function getPerimLabel(key: string): string {
  const trKey = PERIM_LABEL_KEYS[key];
  return trKey ? t(trKey) : (PERIM[key]?.label ?? key);
}

/** Devuelve las opciones traducidas de grupos de perímetros para el selector de gráfica. */
export function getPerimOptions(): { id: string; label: string }[] {
  return Object.keys(PERIM).map((id) => ({ id, label: getPerimLabel(id) }));
}

/** Devuelve los grupos de campos de perímetros con título traducido en el idioma activo. */
export function getPerimGroups(): { title: string; keys: NumericMeasureKey[] }[] {
  return PERIM_GROUP_DEFS.map((g) => ({ title: t(g.titleKey), keys: g.keys }));
}

/** Construye la configuración de Composición Corporal separando Peso y Masa muscular. */
export function buildCompChartConfig(
  msInRange: Measure[],
  mode: 'weight' | 'muscle' = 'weight',
  allMeasures?: Measure[],
  opts?: { includeMuscle?: boolean; includeBf?: boolean; showTrend?: boolean },
): ChartConfiguration<'line'> | null {
  const includeMuscle = opts?.includeMuscle ?? true;
  const includeBf = opts?.includeBf ?? true;
  const showTrend = Boolean(opts?.showTrend);
  const comp = msInRange.filter((m) => m.weight != null || m.bf != null || (includeMuscle && m.muscle != null));
  if (!comp.length) return null;
  const hasWeight = comp.some((m) => m.weight != null);
  const hasMuscle = includeMuscle && comp.some((m) => m.muscle != null);
  const hasBf = comp.some((m) => m.bf != null);
  const showMuscle = (mode === 'muscle' && hasMuscle) || (!hasWeight && hasMuscle);
  const showBf = hasBf && (includeBf || (!hasWeight && !hasMuscle));
  const muscleTrend = showTrend && showMuscle
    ? linearTrendSeries(comp.map((m) => ({ date: m.date, value: m.muscle })))
    : null;
  const weightTrend = showTrend && !showMuscle && hasWeight
    ? linearTrendSeries(comp.map((m) => ({ date: m.date, value: m.weight })))
    : null;
  const bfTrend = showTrend && showBf
    ? linearTrendSeries(comp.map((m) => ({ date: m.date, value: m.bf })))
    : null;
  const trendActive = Boolean(muscleTrend || weightTrend || bfTrend);
  const accent = chartAccentColor();
  const mutedAccent = chartAccentMutedColor();
  const mutedNeutral = chartNeutralMutedColor();
  const datasets: ChartConfiguration<'line'>['data']['datasets'] = [];
  const trendDatasets: ChartConfiguration<'line'>['data']['datasets'] = [];
  const makeTrendDataset = (label: string, data: (number | null)[], color: string, yAxisID: 'y' | 'y1') => ({
    label,
    data,
    borderColor: color,
    backgroundColor: color,
    borderWidth: 2.75,
    pointRadius: 0,
    pointHoverRadius: 4,
    yAxisID,
    tension: 0,
    fill: false,
    order: 0,
    spanGaps: true,
  });

  if (showMuscle) {
    const color = trendActive ? 'rgba(16, 185, 129, 0.22)' : CHART_COLORS.emerald;
    datasets.push({
      label: t('body.dsMuscle'),
      data: comp.map((m) => m.muscle ?? null),
      borderColor: color,
      backgroundColor: color,
      borderWidth: trendActive ? 1.5 : 2,
      ...(trendActive ? { pointRadius: 2, order: 2 } : {}),
      yAxisID: 'y',
      tension: 0.25,
      spanGaps: true,
    });
    if (muscleTrend) trendDatasets.push(makeTrendDataset(t('body.dsMuscleTrend'), muscleTrend, CHART_COLORS.emerald, 'y'));
  } else if (hasWeight) {
    datasets.push(
      {
        label: t('body.dsWeightTrend7d'),
        data: movingAverage7dFor(comp, allMeasures),
        borderColor: trendActive ? mutedAccent : accent,
        backgroundColor: trendActive ? mutedAccent : accent,
        borderWidth: trendActive ? 1.5 : 2.5,
        pointRadius: 0,
        ...(trendActive ? { order: 2 } : {}),
        yAxisID: 'y',
        tension: 0.3,
        spanGaps: true,
      },
      {
        label: t('body.dsWeightDaily'),
        data: comp.map((m) => m.weight ?? null),
        borderColor: trendActive ? mutedNeutral : 'rgba(148,163,168,0.55)',
        backgroundColor: trendActive ? mutedNeutral : 'rgba(148,163,168,0.65)',
        borderDash: [3, 3],
        borderWidth: trendActive ? 1.25 : 1.5,
        pointRadius: trendActive ? 1.5 : 2,
        ...(trendActive ? { order: 3 } : {}),
        yAxisID: 'y',
        tension: 0.2,
        spanGaps: true,
      },
    );
    if (weightTrend) trendDatasets.push(makeTrendDataset(t('body.dsWeightLinear'), weightTrend, accent, 'y'));
  }

  if (showBf) {
    const bfAxis: 'y' | 'y1' = hasWeight || hasMuscle ? 'y1' : 'y';
    const bfBase = chartAmberColor();
    const color = trendActive ? 'rgba(245, 158, 11, 0.22)' : bfBase;
    datasets.push({
      label: t('body.dsBf'),
      data: comp.map((m) => m.bf ?? null),
      borderColor: color,
      backgroundColor: color,
      borderWidth: trendActive ? 1.5 : 2,
      ...(trendActive ? { pointRadius: 2, order: 2 } : {}),
      yAxisID: bfAxis,
      tension: 0.25,
      spanGaps: true,
    });
    if (bfTrend) trendDatasets.push(makeTrendDataset(t('body.dsBfTrend'), bfTrend, bfBase, bfAxis));
  }
  datasets.push(...trendDatasets);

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
  const palette = chartPerimeterPalette();
  return {
    type: 'line',
    data: {
      labels: perimRows.map((m) => short(m.date)),
      datasets: activeKeys.map((k, i) => {
        const color = i === 0 ? accent : palette[i % palette.length];
        return {
          label: tMeasureLabel(k),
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
