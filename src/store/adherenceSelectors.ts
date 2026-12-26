import type { ChartConfiguration } from 'chart.js';
import { t } from '../i18n';
import { isoWeekStart } from '../lib/analysis';
import {
  fromNocturnalMinutes,
  HHMM_RE,
  summarizeWellbeingStats,
  toNocturnalMinutes,
} from '../lib/wellbeing';
import type { DayName } from '../types';
import { CHART_COLORS } from '../ui/palette';
import { inRange, resolveRange, routineNames, short, todayIso, type DateBounds, type State } from '../ui/shared';
import { chartAccentColor } from '../ui/theme';
import { buildAdherenceCalendarData } from './adherenceCalendar';
import { buildAdherenceSessions } from './adherenceSessions';
import { weeksForBounds } from './volumeSelectors';

/**
 * Construye los KPIs, calendario mensual interactivo, gráficas de bienestar y cardio para `<AdherenceView />`.
 *
 * @param state - Estado global de la aplicación.
 * @returns Modelo derivado de constancia semanal, cardio, sueño y pasos.
 */
export function buildAdherenceViewModel(state: State) {
  const isEmpty = !state.strength.length && !state.cardio.length && !state.wellbeing.length;
  const hasStrength = state.strength.length > 0;
  const bounds = resolveRange(state, 'adherence', '1M');
  const routines = routineNames(state.settings);
  const byDate = new Map<string, DayName | null>();
  state.analysis.sessions.forEach((s) => {
    if (!byDate.has(s.date) || s.day) byDate.set(s.date, s.day ?? byDate.get(s.date) ?? null);
  });

  const allDates = [
    ...state.analysis.sessions.map((s) => s.date),
    ...state.cardio.map((c) => c.date),
    ...state.wellbeing.map((w) => w.date),
  ];
  const cols = weeksForBounds(bounds, allDates, 12, 4, 104);

  const perWeek = new Map<string, number>();
  byDate.forEach((_, d) => {
    const w = isoWeekStart(d);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  });
  const curWeek = isoWeekStart(todayIso());
  const completedCols = cols.length > 1 && cols[cols.length - 1] === curWeek ? cols.slice(0, -1) : cols;
  const hasCompletedHistory = completedCols.some((w) => (perWeek.get(w) ?? 0) > 0);
  const curWeekCount = perWeek.get(curWeek) ?? 0;
  const isCurrentWeekOnly = !hasCompletedHistory && curWeekCount > 0;
  const avg = isCurrentWeekOnly
    ? curWeekCount
    : completedCols.reduce((a, w) => a + (perWeek.get(w) ?? 0), 0) / completedCols.length;
  const targetDays = Math.max(1, state.settings.profile.daysPerWeek ?? 3);
  let streak = 0;
  const curMs = Date.parse(`${curWeek}T00:00:00Z`);
  for (let i = 1; i <= 520; i++) {
    const wk = new Date(curMs - i * 7 * 864e5).toISOString().slice(0, 10);
    if ((perWeek.get(wk) ?? 0) < targetDays) break;
    streak++;
  }

  const effBounds: DateBounds = bounds;
  const counts: Record<string, number> = Object.fromEntries(routines.map((r) => [r, 0]));
  byDate.forEach((t, d) => {
    if (t && inRange(d, effBounds)) counts[t] = (counts[t] ?? 0) + 1;
  });

  const cardio = state.cardio.filter((c) => inRange(c.date, effBounds));
  const cardioDistKm = cardio.reduce((a, c) => a + c.distKm, 0);
  const cardioDurMin = cardio.reduce((a, c) => a + c.durMin, 0);
  const { recentSessions, sessionFilters } = buildAdherenceSessions(state, effBounds, routines);

  const wellScope = [...state.wellbeing]
    .filter((w) => inRange(w.date, effBounds))
    .sort((a, b) => a.date.localeCompare(b.date));
  const wellStats = summarizeWellbeingStats(wellScope);
  const hasSleepHours = wellScope.some((w) => w.sleepMin != null && w.sleepMin > 0);
  const hasEnergy = wellScope.some((w) => w.energyScore != null && w.energyScore > 0);
  const hasRhr = !hasEnergy && wellScope.some((w) => w.rhr != null && w.rhr > 0);
  const hasSecondary = hasEnergy || hasRhr;
  const hasSleep = hasSleepHours || hasSecondary;
  const hasSteps = wellScope.some((w) => w.steps != null && w.steps > 0);
  const accent = chartAccentColor();

  const sleepDatasets: ChartConfiguration<'line'>['data']['datasets'] = [];
  if (hasSleepHours) {
    sleepDatasets.push({
      label: t('adherence.dsSleepH'),
      data: wellScope.map((w) => (w.sleepMin != null ? Math.round((w.sleepMin / 60) * 10) / 10 : null)),
      borderColor: accent,
      backgroundColor: accent,
      yAxisID: 'y',
      tension: 0.25,
      spanGaps: true,
    });
    if (wellScope.length > 1) {
      sleepDatasets.push({
        label: t('adherence.dsGoal7h'),
        data: wellScope.map(() => 7),
        borderColor: 'rgba(148, 163, 168, 0.45)',
        borderDash: [4, 4],
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 0,
        yAxisID: 'y',
        fill: false,
      });
    }
  }
  if (hasSecondary) {
    const secColor = hasSleepHours ? CHART_COLORS.mineral : accent;
    sleepDatasets.push({
      label: hasEnergy ? t('adherence.dsEnergyScore') : t('adherence.dsRhr'),
      data: wellScope.map((w) => (hasEnergy ? w.energyScore ?? null : w.rhr ?? null)),
      borderColor: secColor,
      backgroundColor: secColor,
      ...(hasSleepHours ? { borderWidth: 1.75 } : { borderWidth: 2.5 }),
      yAxisID: hasSleepHours ? 'y1' : 'y',
      tension: 0.25,
      spanGaps: true,
    });
  }

  const hasSchedules = wellStats.scheduleDays > 0;
  const sleepChartOpts: ChartConfiguration<'line'>['options'] | undefined =
    hasSchedules || (hasSleepHours && hasSecondary)
      ? {
          ...(hasSchedules
            ? {
                plugins: {
                  tooltip: {
                    callbacks: {
                      afterBody: (items) => {
                        const idx = items[0]?.dataIndex;
                        const row = idx != null ? wellScope[idx] : undefined;
                        return row?.bedTime && row?.wakeTime
                          ? [t('adherence.tooltipSchedule', { bed: row.bedTime, wake: row.wakeTime })]
                          : [];
                      },
                    },
                  },
                },
              }
            : {}),
          ...(hasSleepHours && hasSecondary
            ? { scales: { y: { position: 'left' }, y1: { position: 'right', grid: { drawOnChartArea: false } } } }
            : {}),
        }
      : undefined;

  const sleepChartCfg: ChartConfiguration<'line'> | null = hasSleep
    ? {
        type: 'line',
        data: { labels: wellScope.map((w) => short(w.date)), datasets: sleepDatasets },
        ...(sleepChartOpts ? { options: sleepChartOpts } : {}),
      }
    : null;

  const sleepScheduleChartCfg: ChartConfiguration<'bar'> | null = wellStats.scheduleDays > 0
    ? {
        type: 'bar',
        data: {
          labels: wellScope.map((w) => short(w.date)),
          datasets: [
            {
              label: t('adherence.dsSleepWindow'),
              data: wellScope.map((w) =>
                w.bedTime && w.wakeTime && HHMM_RE.test(w.bedTime) && HHMM_RE.test(w.wakeTime)
                  ? ([toNocturnalMinutes(w.bedTime), toNocturnalMinutes(w.wakeTime)] as [number, number])
                  : null,
              ),
              backgroundColor: wellScope.map((w) =>
                w.bedTime && HHMM_RE.test(w.bedTime) && toNocturnalMinutes(w.bedTime) >= 24 * 60 + 30
                  ? 'rgba(245, 158, 11, 0.85)'
                  : accent,
              ),
              borderRadius: 6,
              borderSkipped: false,
            },
          ],
        },
        options: {
          scales: {
            y: {
              reverse: true,
              ticks: {
                stepSize: 120,
                callback: (val) => fromNocturnalMinutes(Number(val)),
              },
            },
          },
          plugins: {
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const row = wellScope[ctx.dataIndex];
                  if (!row?.bedTime || !row?.wakeTime) return t('adherence.tooltipNoSchedule');
                  const hrs = row.sleepMin ? ` (${Math.round((row.sleepMin / 60) * 10) / 10} h)` : '';
                  return `${row.bedTime} → ${row.wakeTime}${hrs}`;
                },
              },
            },
          },
        },
      }
    : null;

  const stepsPoints = wellScope.map((w) => ({
    date: w.date,
    label: short(w.date),
    steps: w.steps ?? 0,
  }));

  const stepsDatasets: ChartConfiguration['data']['datasets'] = [
    {
      label: t('adherence.dsDailySteps'),
      data: stepsPoints.map((p) => p.steps),
      backgroundColor: accent,
      hoverBorderColor: CHART_COLORS.mineral,
      hoverBorderWidth: 1.5,
    },
  ];
  if (wellStats.avgSteps != null && wellScope.length > 1) {
    stepsDatasets.push({
      type: 'line',
      label: t('adherence.dsAverage'),
      data: wellScope.map(() => wellStats.avgSteps!),
      borderColor: 'rgba(148, 163, 168, 0.65)',
      borderDash: [4, 4],
      borderWidth: 1.5,
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false,
    });
  }

  const stepsChartCfg: ChartConfiguration | null = hasSteps
    ? {
        type: 'bar',
        data: {
          labels: wellScope.map((w) => short(w.date)),
          datasets: stepsDatasets,
        },
      }
    : null;

  const calendar = buildAdherenceCalendarData(state, bounds, allDates);

  return {
    isEmpty,
    hasStrength,
    bounds,
    routines,
    calendar,
    avg,
    isCurrentWeekOnly,
    streak,
    targetDays,
    counts,
    cardioCount: cardio.length,
    cardioDistKm,
    cardioDurMin,
    recentSessions,
    sessionFilters,
    wellStats,
    sleepChartCfg,
    sleepScheduleChartCfg,
    stepsChartCfg,
    stepsPoints,
  };
}
