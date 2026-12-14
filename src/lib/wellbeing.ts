import type { DailyWellbeing } from '../types';

export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Convierte `"HH:MM"` a minutos continuos en eje nocturno (`< 18:00` suma `+1440`). */
export function toNocturnalMinutes(hhmm: string): number {
  const [hh, mm] = hhmm.split(':').map(Number);
  const mins = hh * 60 + mm;
  return mins < 18 * 60 ? mins + 24 * 60 : mins;
}

/** Formatea minutos continuos a `"HH:MM"` en reloj de 24 h. */
export function fromNocturnalMinutes(mins: number): string {
  const norm = ((Math.round(mins) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, '0');
  const mm = String(norm % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Calcula los minutos de sueño entre `bedTime` y `wakeTime` (soporta cruce de medianoche). */
export function diffSleepMinutes(bedTime: string, wakeTime: string): number | undefined {
  if (!HHMM_RE.test(bedTime) || !HHMM_RE.test(wakeTime)) return undefined;
  const [bh, bm] = bedTime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  let diff = wh * 60 + wm - (bh * 60 + bm);
  if (diff <= 0) diff += 24 * 60;
  return diff > 0 && diff <= 1440 ? diff : undefined;
}

/** Resumen agregado de sueño, horarios, pasos y biometría nocturna en un periodo. */
export interface WellbeingSummaryStats {
  avgSleepHours?: number;
  nightsAtLeast7h: number;
  sleepDays: number;
  avgBedTime?: string;
  avgWakeTime?: string;
  bedRegularityMin?: number;
  scheduleDays: number;
  avgSteps?: number;
  daysAtLeast8k: number;
  stepDays: number;
  avgHrv?: number;
  avgRhr?: number;
  avgEnergyScore?: number;
}

const avgNum = (vals: number[]): number | undefined =>
  vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;

/** Calcula KPIs y medias nocturnas sobre las filas de bienestar del rango activo. */
export function summarizeWellbeingStats(rows: DailyWellbeing[]): WellbeingSummaryStats {
  const sleepMins = rows.map((w) => w.sleepMin).filter((v): v is number => v != null && v > 0);
  const avgSleepMin = avgNum(sleepMins);
  const bedMins = rows.map((w) => w.bedTime).filter((t): t is string => Boolean(t && HHMM_RE.test(t))).map(toNocturnalMinutes);
  const wakeMins = rows.map((w) => w.wakeTime).filter((t): t is string => Boolean(t && HHMM_RE.test(t))).map(toNocturnalMinutes);
  const avgBedMin = avgNum(bedMins);
  const avgWakeMin = avgNum(wakeMins);
  const bedRegularityMin = avgBedMin != null && bedMins.length > 1
    ? Math.round(bedMins.reduce((sum, m) => sum + Math.abs(m - avgBedMin), 0) / bedMins.length)
    : bedMins.length === 1
      ? 0
      : undefined;

  const stepsList = rows.map((w) => w.steps).filter((v): v is number => v != null && v > 0);
  const avgStepsRaw = avgNum(stepsList);
  const hrvList = rows.map((w) => w.hrv).filter((v): v is number => v != null && v > 0);
  const rhrList = rows.map((w) => w.rhr).filter((v): v is number => v != null && v > 0);
  const energyList = rows.map((w) => w.energyScore).filter((v): v is number => v != null && v > 0);
  const avgHrvRaw = avgNum(hrvList);
  const avgRhrRaw = avgNum(rhrList);
  const avgEnergyRaw = avgNum(energyList);

  return {
    ...(avgSleepMin != null ? { avgSleepHours: Math.round((avgSleepMin / 60) * 10) / 10 } : {}),
    nightsAtLeast7h: sleepMins.filter((m) => m >= 420).length,
    sleepDays: sleepMins.length,
    ...(avgBedMin != null ? { avgBedTime: fromNocturnalMinutes(avgBedMin) } : {}),
    ...(avgWakeMin != null ? { avgWakeTime: fromNocturnalMinutes(avgWakeMin) } : {}),
    ...(bedRegularityMin != null ? { bedRegularityMin } : {}),
    scheduleDays: rows.filter((w) => Boolean(w.bedTime && w.wakeTime && HHMM_RE.test(w.bedTime) && HHMM_RE.test(w.wakeTime))).length,
    ...(avgStepsRaw != null ? { avgSteps: Math.round(avgStepsRaw) } : {}),
    daysAtLeast8k: stepsList.filter((s) => s >= 8000).length,
    stepDays: stepsList.length,
    ...(avgHrvRaw != null ? { avgHrv: Math.round(avgHrvRaw) } : {}),
    ...(avgRhrRaw != null ? { avgRhr: Math.round(avgRhrRaw) } : {}),
    ...(avgEnergyRaw != null ? { avgEnergyScore: Math.round(avgEnergyRaw) } : {}),
  };
}
