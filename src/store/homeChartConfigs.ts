import type { ChartConfiguration } from 'chart.js';
import { getIntlLocale, t } from '../i18n';
import { formatWorkSetsText, judge, type ExSession, type ExStats } from '../lib/analysis';
import type { Measure, NumericMeasureKey } from '../types';
import {
  fmtDate,
  inRange,
  linearTrendSeries,
  r1,
  resolveRange,
  short,
  type DateBounds,
  type State,
} from '../ui/shared';
import { CHART_COLORS } from '../ui/palette';
import { chartAccentColor, chartAccentMutedColor, chartNeutralMutedColor } from '../ui/theme';
import { buildCompChartConfig } from './bodyChartConfigs';

export const STATUS_STYLE: Record<ExStats['statusColor'], { dot: string; text: string; glyph: string }> = {
  emeraldGreen: { dot: 'bg-emeraldGreen', text: 'text-emerald-300', glyph: '↑' },
  electricBlue: { dot: 'bg-electricBlue', text: 'text-blue-300', glyph: '★' },
  amberGold: { dot: 'bg-amberGold', text: 'text-amber-300', glyph: '=' },
  coralRed: { dot: 'bg-coralRed', text: 'text-rose-300', glyph: '↓' },
  gray: { dot: 'bg-gray-500', text: 'text-gray-400', glyph: '—' },
};

/** Reduce el título largo de una sección del informe IA a una etiqueta corta de pestaña. */
export function aiStepLabel(title: string): string {
  if (/composici|cuerpo|antropo|peso|forma\s+f[ií]sica|body|comp|weight/i.test(title)) return t('home.aiStepBody');
  if (/rendimiento|fuerza|sobrecarga|ppl|progreso|strength|force|load|progress/i.test(title)) return t('home.aiStepStrength');
  if (/recuperaci|sueñ|suen|neat|card|descanso|pasos|energ[ií]a|recover|sleep|hr|cardio|rest|steps|energy/i.test(title)) return t('home.aiStepSleep');
  if (/estrategia|mesociclo|próxim|proxim|plan|strategy|mesocycle|next/i.test(title)) return t('home.aiStepPlan');
  return title.split(/\s+/).slice(0, 2).join(' ');
}

/** Filtra las sesiones y recalcula máximos de un ejercicio dentro de `bounds`. */
export function filterExByRange(e: ExStats, bounds: DateBounds): ExStats {
  if (!bounds.from && !bounds.to) return e;
  const sessions = e.sessions.filter((s) => inRange(s.date, bounds));
  if (sessions.length === e.sessions.length) return e;
  const hrs = sessions.map((s) => s.avgHr).filter((h): h is number => h != null);
  const maxHrs = sessions.map((s) => s.maxHr).filter((h): h is number => h != null);
  const verdict = sessions.length
    ? judge(sessions, e.target)
    : { status: t('home.noDataStatus'), statusColor: 'gray' as const, prescription: t('home.noRecordsPeriod') };
  return {
    ...e,
    sessions,
    n: sessions.length,
    last: sessions[sessions.length - 1],
    maxWeight: sessions.length ? Math.max(...sessions.map((s) => s.top)) : 0,
    maxE1rm: sessions.length ? Math.max(...sessions.map((s) => s.e1rm)) : 0,
    avgHr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : undefined,
    maxHr: maxHrs.length ? Math.max(...maxHrs) : undefined,
    ...verdict,
  };
}

/** Obtiene el último valor y el anterior comparable para una métrica corporal. */
export function lastMetric(ms: Measure[], hasFilter: boolean, key: NumericMeasureKey) {
  const vals = ms.filter((m) => typeof m[key] === 'number');
  const cur = vals[vals.length - 1];
  const prev = hasFilter ? (vals.length > 1 ? vals[0] : undefined) : vals[vals.length - 2];
  return {
    val: cur?.[key],
    prev: prev?.[key],
    date: cur?.date,
  };
}

/** Configura la gráfica de carga (o repeticiones si es de peso corporal `0 kg`). */
export function exerciseChartConfig(
  sessions: ExSession[],
  color: string,
  opts?: { showTrend?: boolean },
): ChartConfiguration<'line'> {
  const allBw = sessions.length > 0 && sessions.every((x) => x.top === 0);
  const primaryValues = sessions.map((x) => (allBw ? x.repsAtTop : x.top));
  const trend = opts?.showTrend
    ? linearTrendSeries(sessions.map((x, i) => ({ date: x.date, value: primaryValues[i] })))
    : null;
  const mutedPrimary = chartAccentMutedColor();
  const mutedSecondary = chartNeutralMutedColor();
  const datasets: ChartConfiguration<'line'>['data']['datasets'] = [
    {
      label: allBw ? t('home.chartRepsMax') : t('home.chartWeightMax'),
      data: primaryValues,
      borderColor: trend ? mutedPrimary : color,
      backgroundColor: trend ? mutedPrimary : color,
      borderWidth: trend ? 1.5 : 2.5,
      ...(trend ? { pointRadius: 2, pointHoverRadius: 4, order: 2 } : {}),
      tension: 0.25,
      yAxisID: 'y',
    },
    {
      label: allBw ? t('home.chartRepsTotal') : t('home.chartVolumeTotal'),
      data: sessions.map((x) => (allBw ? x.sets.reduce((a, s) => a + s.r, 0) : Math.round(x.volume))),
      borderColor: trend ? mutedSecondary : CHART_COLORS.mineral,
      backgroundColor: trend ? mutedSecondary : CHART_COLORS.mineral,
      borderDash: [4, 3],
      borderWidth: trend ? 1.25 : 1.75,
      ...(trend ? { pointRadius: 0, pointHoverRadius: 2, order: 3 } : {}),
      tension: 0.25,
      yAxisID: 'y1',
    },
  ];
  if (trend) {
    datasets.push({
      label: t('home.chartTrend'),
      data: trend,
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2.75,
      pointRadius: 0,
      pointHoverRadius: 4,
      tension: 0,
      fill: false,
      order: 0,
      yAxisID: 'y',
    });
  }
  return {
    type: 'line',
    data: {
      labels: sessions.map((x) => short(x.date)),
      datasets,
    },
    options: {
      animation: { duration: 320, easing: 'easeOutCubic' },
      interaction: { mode: 'index', intersect: false },
      scales: {
        y: {
          position: 'left',
          display: 'auto',
          ticks: {
            callback: (v) => (allBw ? String(Math.round(Number(v))) : r1(Number(v))),
          },
        },
        y1: {
          position: 'right',
          display: 'auto',
          grid: { drawOnChartArea: false },
          ticks: {
            callback: (v) => Math.round(Number(v)).toLocaleString(getIntlLocale()),
          },
        },
      },
      plugins: {
        legend: { align: 'end', labels: { padding: 14 } },
        tooltip: {
          callbacks: {
            title: (items) => {
              const s = items[0] ? sessions[items[0].dataIndex] : undefined;
              return s ? fmtDate(s.date) : '';
            },
            label: (ctx) => {
              if (ctx.dataset?.label === t('home.chartTrend')) {
                const val = Number(ctx.parsed.y);
                return allBw ? t('home.tooltipTrendReps', { v: r1(val) }) : t('home.tooltipTrendKg', { v: r1(val) });
              }
              const s = sessions[ctx.dataIndex];
              if (!s) return '';
              if (allBw) {
                return ctx.datasetIndex === 0
                  ? t('home.tooltipRepsMax', { v: s.repsAtTop })
                  : t('home.tooltipRepsTotal', { v: s.sets.reduce((a, x) => a + x.r, 0) });
              }
              return ctx.datasetIndex === 0
                ? t('home.tooltipWeightMax', { v: r1(s.top) })
                : t('home.tooltipVolumeTotal', { v: Math.round(s.volume) });
            },
            afterBody: (items) => {
              const s = items[0] ? sessions[items[0].dataIndex] : undefined;
              return s ? [t('home.tooltipSets', { sets: formatWorkSetsText(s.sets, r1) })] : [];
            },
          },
        },
      },
    },
  };
}

/** Construye la configuración de composición corporal para Resumen evitando crear eje `y1` si falta dato. */
export function buildBodyHomeChartConfig(
  ms: Measure[],
  allMeasures?: Measure[],
  opts?: { showTrend?: boolean },
): ChartConfiguration<'line'> | null {
  return buildCompChartConfig(ms, 'weight', allMeasures, { includeMuscle: false, showTrend: opts?.showTrend });
}

/** Devuelve la lista priorizada de ejercicios disponibles en la vista Resumen. */
export function homeExercises(state: State): ExStats[] {
  return [...state.analysis.exercises.values()]
    .filter((e) => e.day || e.sessions.length > 0)
    .sort((a, b) => Number(Boolean(b.day)) - Number(Boolean(a.day)) || b.n - a.n);
}

/** Construye la configuración de progresión del ejercicio seleccionado en Resumen. */
export function buildHomeExChartConfig(
  state: State,
  opts?: { showTrend?: boolean },
): ChartConfiguration<'line'> | null {
  const bounds = resolveRange(state, 'home');
  const ex = homeExercises(state);
  const cur = state.sel.home && state.analysis.exercises.has(state.sel.home) ? state.sel.home : ex[0]?.name;
  const found = cur ? state.analysis.exercises.get(cur) : undefined;
  const curEx = found ? filterExByRange(found, bounds) : undefined;
  return curEx?.sessions.length ? exerciseChartConfig(curEx.sessions, chartAccentColor(), opts) : null;
}
