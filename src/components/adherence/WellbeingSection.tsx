import type { ChartConfiguration } from 'chart.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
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

const SLEEP_MODES: ReadonlyArray<{ id: 'duration' | 'schedule'; label: string }> = [
  { id: 'duration', label: 'Duración' },
  { id: 'schedule', label: 'Horarios' },
];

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
          <h2 class="font-bold text-white">Sueño, horarios y pasos</h2>
          <p class="text-xs text-gray-400">Registra manualmente o sincroniza desde el reloj.</p>
        </div>
        <button
          type="button"
          class="btn-sm btn-accent min-h-[44px] sm:min-h-[34px] sm:text-sm"
          onClick={() => onOpenWellbeingModal()}
        >
          + Registrar sueño / pasos
        </button>
      </div>

      <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 pb-4 border-b border-white/10">
        <div>
          <span class="block text-xs text-gray-400">Sueño medio ({rangeLabel})</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {wellStats.avgSleepHours != null ? `${r1(wellStats.avgSleepHours)} h` : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {wellStats.sleepDays > 0 ? `${wellStats.nightsAtLeast7h}/${wellStats.sleepDays} noches ≥ 7 h` : 'Sin datos de sueño'}
          </span>
        </div>
        <div>
          <span class="block text-xs text-gray-400">Horario habitual</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {wellStats.avgBedTime && wellStats.avgWakeTime ? `${wellStats.avgBedTime} → ${wellStats.avgWakeTime}` : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {wellStats.bedRegularityMin != null ? `Regularidad ±${wellStats.bedRegularityMin} min` : 'Sin horarios aún'}
          </span>
        </div>
        <div>
          <span class="block text-xs text-gray-400">Pasos diarios</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {wellStats.avgSteps != null ? wellStats.avgSteps.toLocaleString('es-ES') : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {wellStats.stepDays > 0 ? `${wellStats.daysAtLeast8k}/${wellStats.stepDays} días ≥ 8.000` : 'Sin datos de pasos'}
          </span>
        </div>
        <div>
          <span class="block text-xs text-gray-400">Recuperación y pulso</span>
          <span class="tabular-nums text-xl font-extrabold text-white">
            {hasEnergy ? `${wellStats.avgEnergyScore}/100` : hasRhr ? `${wellStats.avgRhr} lpm` : '—'}
          </span>
          <span class="block text-xs tabular-nums text-gray-400">
            {hasEnergy && hasRhr
              ? `Energy Score · reposo ${wellStats.avgRhr} lpm`
              : hasEnergy
                ? 'Energy Score medio'
                : hasRhr
                  ? 'Pulsaciones en reposo'
                  : 'Opcional (reloj o manual)'}
          </span>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div class="min-w-0 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="font-bold text-white">
                {hasEnergy
                  ? `Sueño y Energy Score (${rangeLabel})`
                  : hasRhr
                    ? `Sueño y FC en reposo (${rangeLabel})`
                    : `Sueño (${rangeLabel})`}
              </h3>
              <p class="text-xs text-gray-400 mt-0.5">
                {sleepMode === 'schedule' && sleepScheduleChartCfg
                  ? 'Ventana de sueño por noche (en ámbar: acostarse tras las 00:30).'
                  : hasEnergy
                    ? `Energy Score (0–100): recuperación diaria${wellStats.sleepDays > 0 ? ' · línea en 7 h.' : '.'}`
                    : hasRhr
                      ? `FC en reposo nocturna (lpm)${wellStats.sleepDays > 0 ? ' · línea en 7 h.' : '.'}`
                      : 'Horas dormidas por noche · línea discontinua en 7 h.'}
              </p>
            </div>
            {sleepScheduleChartCfg && (
              <SegmentedControl
                options={SLEEP_MODES}
                value={sleepMode}
                ariaLabel="Modo de gráfica de sueño"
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
              <p class="text-sm font-semibold text-gray-300">Sin datos de sueño en {rangeLabel}</p>
              <p class="text-xs text-gray-400">Regístralo manualmente o impórtalo desde el reloj.</p>
            </div>
          )}
        </div>
        <div class="min-w-0 space-y-2">
          <div>
            <h3 class="font-bold text-white">Pasos diarios ({rangeLabel})</h3>
            <p aria-live="polite" class="min-h-[20px] text-xs text-gray-400 mt-0.5 tabular-nums">
              {activeStepPoint ? (
                <>
                  <span class="font-semibold text-white">{activeStepPoint.label}</span>
                  {' · '}
                  <span class="font-semibold text-white">{activeStepPoint.steps.toLocaleString('es-ES')}</span> pasos
                  {stepDelta != null && (
                    <>
                      {' '}
                      <span class={stepDelta >= 0 ? 'text-emeraldGreen font-semibold' : 'text-gray-400'}>
                        ({stepDelta >= 0 ? '+' : ''}{stepDelta.toLocaleString('es-ES')} vs media)
                      </span>
                    </>
                  )}
                </>
              ) : wellStats.avgSteps != null ? (
                `Línea discontinua = media del periodo (${wellStats.avgSteps.toLocaleString('es-ES')} pasos/día).`
              ) : (
                'Actividad diaria acumulada.'
              )}
            </p>
          </div>
          {interactiveStepsCfg ? (
            <div class="chart-box"><ChartCanvas id="c-well-steps" config={interactiveStepsCfg} /></div>
          ) : (
            <div class="rounded-xl border border-dashed border-white/10 min-h-[160px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
              <p class="text-sm font-semibold text-gray-300">Sin datos de pasos en {rangeLabel}</p>
              <p class="text-xs text-gray-400">Añade tus pasos diarios o impórtalos desde el reloj.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
