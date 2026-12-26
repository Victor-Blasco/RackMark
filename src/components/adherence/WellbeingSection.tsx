import type { ChartConfiguration } from 'chart.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { getIntlLocale, t } from '../../i18n';
import type { WellbeingSummaryStats } from '../../lib/wellbeing';
import { r1 } from '../../ui/shared';
import { ChartCanvas } from '../common/ChartCanvas';
import { SegmentedControl } from '../common/SegmentedControl';

interface WellbeingSectionProps {
  /** Etiqueta del rango temporal activo (`1M`, `3M`, etc.). */
  rangeLabel: string;
  /** Métricas agregadas de sueño, horarios, pasos y pulsaciones en reposo del rango activo. */
  wellStats: WellbeingSummaryStats;
  /** Gráfica lineal de duración de sueño + referencia 7h. */
  sleepChartCfg: ChartConfiguration<'line'> | null;
  /** Gráfica flotante de horarios de acostarse y despertarse. */
  sleepScheduleChartCfg: ChartConfiguration<'bar'> | null;
  /** Gráfica de barras de pasos diarios con media del periodo. */
  stepsChartCfg: ChartConfiguration | null;
  /** Puntos diarios correspondientes a `stepsChartCfg` para el lector fijo interactivo. */
  stepsPoints?: ReadonlyArray<{ date: string; label: string; steps: number }>;
  /** Abre el modal de registro o edición diaria de sueño y pasos. */
  onOpenWellbeingModal: (date?: string) => void;
}

/**
 * Sección de sueño, horarios y pasos en `Adherencia`: acceso modal + 4 KPIs planos + gráficas.
 */
export function WellbeingSection({
  rangeLabel,
  wellStats,
  sleepChartCfg,
  sleepScheduleChartCfg,
  stepsChartCfg,
  stepsPoints,
  onOpenWellbeingModal,
}: WellbeingSectionProps) {
  const [sleepMode, setSleepMode] = useState<'duration' | 'schedule'>('duration');
  const [activeStepIdx, setActiveStepIdx] = useState<number | null>(null);
  const activeSleepCfg = sleepMode === 'schedule' && sleepScheduleChartCfg ? sleepScheduleChartCfg : sleepChartCfg;
  const hasEnergy = wellStats.avgEnergyScore != null;
  const hasRhr = wellStats.avgRhr != null;
  const sleepModes: ReadonlyArray<{ id: 'duration' | 'schedule'; label: string }> = [
    { id: 'duration', label: t('adherence.modeDuration') },
    { id: 'schedule', label: t('adherence.modeSchedule') },
  ];

  useEffect(() => {
    setActiveStepIdx(null);
  }, [rangeLabel, stepsPoints?.length]);

  const interactiveStepsCfg = useMemo<ChartConfiguration | null>(() => {
    if (!stepsChartCfg) return null;
    const baseOpts = (stepsChartCfg.options ?? {}) as Record<string, unknown>;
    const basePlugins = (baseOpts.plugins ?? {}) as Record<string, unknown>;
    return {
      ...stepsChartCfg,
      options: {
        ...stepsChartCfg.options,
        interaction: { mode: 'index', intersect: false },
        events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
        plugins: {
          ...basePlugins,
          tooltip: {
            enabled: false,
            external: ({ tooltip }) => {
              if (tooltip.opacity === 0 || !tooltip.dataPoints?.length) {
                setActiveStepIdx(null);
                return;
              }
              const idx = tooltip.dataPoints[0].dataIndex;
              setActiveStepIdx((prev) => (prev === idx ? prev : idx));
            },
          },
        },
      },
    };
  }, [stepsChartCfg]);

  const activeStepPoint = activeStepIdx != null && stepsPoints?.[activeStepIdx] ? stepsPoints[activeStepIdx] : null;
  const stepDelta = activeStepPoint && wellStats.avgSteps != null
    ? Math.round(activeStepPoint.steps - wellStats.avgSteps)
    : null;

  return (
    <section class="space-y-4 pb-5 border-b border-white/10">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="font-bold text-white">{t('adherence.wellTitle')}</h2>
          <p class="text-xs text-gray-400">{t('adherence.wellSubtitle')}</p>
        </div>
        <button
          type="button"
          class="btn-sm btn-accent min-h-[44px] sm:min-h-[34px] sm:text-sm"
          onClick={() => onOpenWellbeingModal()}
        >
          {t('adherence.wellAddCta')}
        </button>
      </div>

      <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 pb-4 border-b border-white/10">
        <div>
          <span class="block text-xs text-gray-400">{t('adherence.avgSleepTitle', { range: rangeLabel })}</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {wellStats.avgSleepHours != null ? `${r1(wellStats.avgSleepHours)} h` : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {wellStats.sleepDays > 0
              ? t('adherence.nightsGoal', { ok: wellStats.nightsAtLeast7h, total: wellStats.sleepDays })
              : t('adherence.noSleepData')}
          </span>
        </div>
        <div>
          <span class="block text-xs text-gray-400">{t('adherence.usualSchedule')}</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {wellStats.avgBedTime && wellStats.avgWakeTime ? `${wellStats.avgBedTime} → ${wellStats.avgWakeTime}` : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {wellStats.bedRegularityMin != null
              ? t('adherence.regularity', { n: wellStats.bedRegularityMin })
              : t('adherence.noScheduleYet')}
          </span>
        </div>
        <div>
          <span class="block text-xs text-gray-400">{t('adherence.dailyStepsTitle')}</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {wellStats.avgSteps != null ? wellStats.avgSteps.toLocaleString(getIntlLocale()) : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {wellStats.stepDays > 0
              ? t('adherence.days8k', { ok: wellStats.daysAtLeast8k, total: wellStats.stepDays })
              : t('adherence.noStepsData')}
          </span>
        </div>
        <div>
          <span class="block text-xs text-gray-400">{t('adherence.recoveryPulse')}</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {hasEnergy ? `${wellStats.avgEnergyScore}/100` : hasRhr ? `${wellStats.avgRhr} ${t('common.bpm')}` : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {hasEnergy && wellStats.avgRhr != null
              ? t('adherence.energyAndRhr', { rhr: wellStats.avgRhr })
              : hasEnergy
                ? t('adherence.energyAvg')
                : hasRhr
                  ? t('adherence.restingHr')
                  : t('adherence.optionalWatch')}
          </span>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div class="min-w-0 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="font-bold text-white">
                {hasEnergy
                  ? t('adherence.chartSleepEnergy', { range: rangeLabel })
                  : hasRhr
                    ? t('adherence.chartSleepRhr', { range: rangeLabel })
                    : t('adherence.chartSleep', { range: rangeLabel })}
              </h3>
              <p class="text-xs text-gray-400 mt-0.5">
                {sleepMode === 'schedule' && sleepScheduleChartCfg
                  ? t('adherence.chartScheduleHint')
                  : hasEnergy
                    ? t('adherence.chartEnergyHint', {
                        suffix: wellStats.sleepDays > 0 ? t('adherence.chart7hLineSuffix') : '.',
                      })
                    : hasRhr
                      ? t('adherence.chartRhrHint', {
                          suffix: wellStats.sleepDays > 0 ? t('adherence.chart7hLineSuffix') : '.',
                        })
                      : t('adherence.chartDurationHint')}
              </p>
            </div>
            {sleepScheduleChartCfg && (
              <SegmentedControl
                options={sleepModes}
                value={sleepMode}
                ariaLabel={t('adherence.sleepModeAria')}
                variant="subtle"
                className="inline-flex rounded-xl border border-white/10 bg-gray-950/60 p-1 text-xs"
                buttonClassName="min-h-[44px] sm:min-h-[30px] px-2.5 py-1"
                onChange={setSleepMode}
              />
            )}
          </div>
          {activeSleepCfg ? (
            <div class="chart-box">
              <ChartCanvas id={sleepMode === 'schedule' && sleepScheduleChartCfg ? 'c-well-schedule' : 'c-well-sleep'} config={activeSleepCfg} />
            </div>
          ) : (
            <div class="rounded-xl border border-dashed border-white/10 min-h-[160px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
              <p class="text-sm font-semibold text-gray-300">{t('adherence.emptySleepRange', { range: rangeLabel })}</p>
              <p class="text-xs text-gray-400">{t('adherence.emptySleepSub')}</p>
            </div>
          )}
        </div>
        <div class="min-w-0 space-y-2">
          <div>
            <h3 class="font-bold text-white">{t('adherence.chartStepsTitle', { range: rangeLabel })}</h3>
            <p aria-live="polite" class="min-h-[20px] text-xs text-gray-400 mt-0.5 tabular-nums">
              {activeStepPoint ? (
                <>
                  <span class="font-semibold text-white">
                    {t('adherence.stepsActive', {
                      label: activeStepPoint.label,
                      steps: activeStepPoint.steps.toLocaleString(getIntlLocale()),
                    })}
                  </span>
                  {stepDelta != null && (
                    <>
                      {' '}
                      <span class={stepDelta >= 0 ? 'text-emeraldGreen font-semibold' : 'text-gray-400'}>
                        {t('adherence.stepsVsAvg', {
                          delta: `${stepDelta >= 0 ? '+' : ''}${stepDelta.toLocaleString(getIntlLocale())}`,
                        })}
                      </span>
                    </>
                  )}
                </>
              ) : wellStats.avgSteps != null ? (
                t('adherence.stepsAvgHint', { steps: wellStats.avgSteps.toLocaleString(getIntlLocale()) })
              ) : (
                t('adherence.stepsDailyHint')
              )}
            </p>
          </div>
          {interactiveStepsCfg ? (
            <div class="chart-box"><ChartCanvas id="c-well-steps" config={interactiveStepsCfg} /></div>
          ) : (
            <div class="rounded-xl border border-dashed border-white/10 min-h-[160px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
              <p class="text-sm font-semibold text-gray-300">{t('adherence.emptyStepsRange', { range: rangeLabel })}</p>
              <p class="text-xs text-gray-400">{t('adherence.emptyStepsSub')}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
