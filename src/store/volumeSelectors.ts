import type { ChartConfiguration } from 'chart.js';
import { t, tMuscle } from '../i18n';
import type { AthleteProfile } from '../types';
import { isoWeekStart, weeklyVolume } from '../lib/analysis';
import { diffIsoDays, MUSCLES } from '../lib/seed';
import { resolveRange, short, todayIso, type DateBounds, type State } from '../ui/shared';
import { chartAccentColor } from '../ui/theme';

/** Grupos musculares pequeños/accesorios que no requieren el mismo volumen mínimo semanal que los grandes. */
export const ACCESSORY_MUSCLES: ReadonlySet<string> = new Set(['Aductores', 'Gemelos', 'Abdomen']);

/** Rango semanal óptimo de series efectivas según experiencia y días por semana del atleta. */
export function volumeRangeForProfile(profile?: Partial<AthleteProfile>): { min: number; max: number; isLightPlan: boolean } {
  const isLightPlan = profile?.experience === 'beginner' || (profile?.daysPerWeek != null && profile.daysPerWeek <= 3);
  return isLightPlan ? { min: 6, max: 16, isLightPlan: true } : { min: 8, max: 20, isLightPlan: false };
}

/** Estado semántico de una celda de volumen semanal para desacoplar lógica de estilos. */
export type VolumeCellStatus = 'empty' | 'neutral' | 'low' | 'optimal' | 'high';

/** Evalúa el semáforo de volumen semanal de un músculo según si es semana en curso o grupo accesorio. */
export function volumeCellStatus(
  v: number,
  isCurrentWeek: boolean,
  min: number,
  max: number,
  isAccessory: boolean,
): VolumeCellStatus {
  if (v === 0) return 'empty';
  if (v < min) return isCurrentWeek || isAccessory ? 'neutral' : 'low';
  if (v <= max) return 'optimal';
  return 'high';
}

/** Resuelve el rango semanal objetivo para un músculo concreto, suavizando grupos accesorios. */
export function volumeRangeForMuscle(
  muscle: string,
  base: { min: number; max: number },
): { min: number; max: number; isAccessory: boolean } {
  if (ACCESSORY_MUSCLES.has(muscle)) {
    return { min: 3, max: Math.min(base.max, 14), isAccessory: true };
  }
  return { min: base.min, max: base.max, isAccessory: false };
}

/** Genera el listado de inicios de semana ISO comprendidos en el rango temporal activo. */
export function weeksForBounds(
  bounds: DateBounds,
  dates: string[],
  defaultWeeks: number,
  minW = 4,
  maxW = 104,
): string[] {
  const today = todayIso();
  const endIso = bounds.to ?? today;
  const wk0 = isoWeekStart(endIso);
  let count = bounds.days ? Math.ceil(bounds.days / 7) : defaultWeeks;
  if (!bounds.days && bounds.from) {
    count = Math.ceil(diffIsoDays(bounds.from, endIso) / 7);
  } else if (!bounds.from && !bounds.to && dates.length) {
    const earliest = dates.reduce((min, d) => (d < min ? d : min), dates[0]);
    count = Math.ceil(diffIsoDays(earliest, endIso) / 7);
  }
  const n = Math.max(minW, Math.min(maxW, count));
  const weeks: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(`${wk0}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i * 7);
    weeks.push(d.toISOString().slice(0, 10));
  }
  return weeks;
}

/**
 * Construye el modelo derivado de la vista `Volumen semanal`.
 *
 * @param state - Estado global de la aplicación.
 * @returns Matriz semanal por músculo, semanas visibles y gráfica de tendencia.
 */
export function buildVolumeViewModel(state: State) {
  const hasStrength = state.strength.length > 0;
  const bounds = resolveRange(state, 'volume', '3M');
  const vol = weeklyVolume(state.strength, state.settings, bounds.from, bounds.to);
  const weeks = weeksForBounds(bounds, state.strength.map((s) => s.date), 12, 4, 104);
  const curWeek = isoWeekStart(todayIso());
  const hasCompletedHistory = weeks.slice(0, -1).some((w) => MUSCLES.some((m) => (vol.get(m)?.get(w) ?? 0) > 0));
  const summaryWeek =
    hasCompletedHistory && weeks.length > 1 && weeks[weeks.length - 1] === curWeek
      ? weeks[weeks.length - 2]
      : weeks[weeks.length - 1];
  const range = volumeRangeForProfile(state.settings.profile);
  const trained = MUSCLES.filter((m) => (vol.get(m)?.get(summaryWeek) ?? 0) > 0);
  let summaryText = t('volume.summaryEmpty', { date: short(summaryWeek) });
  if (trained.length > 0) {
    const optCount = trained.filter((m) => {
      const v = vol.get(m)?.get(summaryWeek) ?? 0;
      const r = volumeRangeForMuscle(m, range);
      return v >= r.min && v <= r.max;
    }).length;
    const lowMuscles = trained.filter((m) => {
      const r = volumeRangeForMuscle(m, range);
      return !r.isAccessory && (vol.get(m)?.get(summaryWeek) ?? 0) < r.min;
    });
    const highMuscles = trained.filter((m) => {
      const r = volumeRangeForMuscle(m, range);
      return (vol.get(m)?.get(summaryWeek) ?? 0) > r.max;
    });
    const prefix =
      summaryWeek === curWeek
        ? t('volume.summaryCurrentPrefix')
        : t('volume.summaryLastPrefix', { date: short(summaryWeek) });
    summaryText = t('volume.summaryBase', {
      prefix,
      opt: optCount,
      total: trained.length,
      min: range.min,
      max: range.max,
    });
    if (lowMuscles.length) {
      summaryText += t('volume.summaryLow', {
        list: `${lowMuscles.slice(0, 4).map(tMuscle).join(', ')}${lowMuscles.length > 4 ? '…' : ''}`,
      });
    }
    if (highMuscles.length) {
      summaryText += t('volume.summaryHigh', {
        list: highMuscles.map(tMuscle).join(', '),
      });
    }
    if (!summaryText.endsWith('…')) summaryText += '.';
  }
  const sel = state.muscleSel || 'Pecho';
  const volChartCfg: ChartConfiguration<'bar'> = {
    type: 'bar',
    data: {
      labels: weeks.map(short),
      datasets: [
        {
          label: t('volume.dsEffectiveSets', { muscle: tMuscle(sel) }),
          data: weeks.map((w) => vol.get(sel)?.get(w) ?? 0),
          backgroundColor: chartAccentColor(),
        },
      ],
    },
  };

  return {
    hasStrength,
    muscles: MUSCLES,
    bounds,
    vol,
    weeks,
    curWeek,
    range,
    summaryText,
    sel,
    volChartCfg,
  };
}
