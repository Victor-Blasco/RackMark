import type { ChartConfiguration } from 'chart.js';
import { useState } from 'preact/hooks';
import type { WellbeingSummaryStats } from '../../lib/wellbeing';
import type { DailyWellbeing } from '../../types';
import { r1 } from '../../ui/shared';
import { ChartCanvas } from '../common/ChartCanvas';
import { Collapsible } from '../common/Collapsible';
import { SegmentedControl } from '../common/SegmentedControl';
import { WellbeingForm } from './WellbeingForm';

interface WellbeingSectionProps {
  /** Etiqueta del rango temporal activo (`1M`, `3M`, etc.). */
  rangeLabel: string;
  /** Registros de bienestar completos para precargar el formulario. */
  wellbeing: DailyWellbeing[];
  /** Métricas agregadas de sueño, horarios, pasos y HRV del rango activo. */
  wellStats: WellbeingSummaryStats;
  /** Gráfica lineal de duración de sueño + referencia 7h + HRV opcional. */
  sleepChartCfg: ChartConfiguration<'line'> | null;
  /** Gráfica flotante de horarios de acostarse y despertarse. */
  sleepScheduleChartCfg: ChartConfiguration<'bar'> | null;
  /** Gráfica de barras de pasos diarios con media del periodo. */
  stepsChartCfg: ChartConfiguration | null;
  /** Guarda o actualiza un registro diario de bienestar. */
  onSaveWellbeing: (entry: DailyWellbeing) => Promise<boolean>;
  /** Elimina un registro diario de bienestar. */
  onDeleteWellbeing: (date: string) => Promise<boolean>;
}

const SLEEP_MODES: ReadonlyArray<{ id: 'duration' | 'schedule'; label: string }> = [
  { id: 'duration', label: 'Duración' },
  { id: 'schedule', label: 'Horarios' },
];

/**
 * Sección de sueño, horarios y pasos en `Adherencia`: formulario rápido + 4 KPIs planos + gráficas.
 */
export function WellbeingSection({
  rangeLabel,
  wellbeing,
  wellStats,
  sleepChartCfg,
  sleepScheduleChartCfg,
  stepsChartCfg,
  onSaveWellbeing,
  onDeleteWellbeing,
}: WellbeingSectionProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [sleepMode, setSleepMode] = useState<'duration' | 'schedule'>('duration');
  const activeSleepCfg = sleepMode === 'schedule' && sleepScheduleChartCfg ? sleepScheduleChartCfg : sleepChartCfg;
  const hasAnyWellbeing = Boolean(sleepChartCfg || sleepScheduleChartCfg || stepsChartCfg);

  return (
    <section class="space-y-4 pb-5 border-b border-white/10">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="font-bold text-white">Sueño, horarios y pasos</h2>
          <p class="text-xs text-gray-400">Registra manualmente o importa desde Samsung Health.</p>
        </div>
        <button
          type="button"
          class="btn-sm btn-accent sm:text-sm"
          aria-expanded={formOpen ? 'true' : 'false'}
          onClick={() => setFormOpen((v) => !v)}
        >
          {formOpen ? 'Cerrar registro' : '+ Registrar sueño / pasos'}
        </button>
      </div>

      <Collapsible open={formOpen}>
        <WellbeingForm
          wellbeing={wellbeing}
          onSave={onSaveWellbeing}
          onDelete={onDeleteWellbeing}
          onCancel={() => setFormOpen(false)}
        />
      </Collapsible>

      {hasAnyWellbeing ? (
        <>
          <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 pb-4 border-b border-white/10">
            <div>
              <span class="block text-xs text-gray-400">Sueño medio ({rangeLabel})</span>
              <span class="tabular-nums text-xl font-extrabold text-white">
                {wellStats.avgSleepHours != null ? `${r1(wellStats.avgSleepHours)} h` : '—'}
              </span>
              <span class={`block text-xs tabular-nums ${wellStats.sleepDays > 0 ? 'text-emerald-300' : 'text-gray-400'}`}>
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
              <span class={`block text-xs tabular-nums ${wellStats.stepDays > 0 ? 'text-emerald-300' : 'text-gray-400'}`}>
                {wellStats.stepDays > 0 ? `${wellStats.daysAtLeast8k}/${wellStats.stepDays} días ≥ 8.000` : 'Sin datos de pasos'}
              </span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">HRV · FC reposo</span>
              <span class="tabular-nums text-xl font-extrabold text-white">
                {wellStats.avgHrv != null ? `${wellStats.avgHrv} ms` : wellStats.avgRhr != null ? `${wellStats.avgRhr} lpm` : '—'}
              </span>
              <span class="block text-xs tabular-nums text-gray-400">
                {wellStats.avgHrv != null && wellStats.avgRhr != null
                  ? `FC basal ${wellStats.avgRhr} lpm`
                  : wellStats.avgHrv != null
                    ? 'Variabilidad nocturna'
                    : wellStats.avgRhr != null
                      ? 'Frecuencia cardíaca basal'
                      : 'Opcional (reloj o manual)'}
              </span>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {activeSleepCfg && (
              <div class="min-w-0 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 class="font-bold text-white">Sueño y recuperación · HRV ({rangeLabel})</h3>
                    <p class="text-xs text-gray-400 mt-0.5">
                      {sleepMode === 'schedule' && sleepScheduleChartCfg
                        ? 'Ventana de sueño por noche (en ámbar: acostarse tras las 00:30).'
                        : 'HRV (variabilidad cardíaca): valores más altos suelen indicar mejor recuperación · línea en 7 h.'}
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
                <div class="chart-box">
                  <ChartCanvas id={sleepMode === 'schedule' && sleepScheduleChartCfg ? 'c-well-schedule' : 'c-well-sleep'} config={activeSleepCfg} />
                </div>
              </div>
            )}
            {stepsChartCfg && (
              <div class="min-w-0 space-y-2">
                <div>
                  <h3 class="font-bold text-white">Pasos diarios ({rangeLabel})</h3>
                  <p class="text-xs text-gray-400 mt-0.5">
                    {wellStats.avgSteps != null
                      ? `Línea discontinua = media del periodo (${wellStats.avgSteps.toLocaleString('es-ES')} pasos/día).`
                      : 'Actividad diaria acumulada.'}
                  </p>
                </div>
                <div class="chart-box"><ChartCanvas id="c-well-steps" config={stepsChartCfg} /></div>
              </div>
            )}
          </div>
        </>
      ) : (
        <p class="text-xs text-gray-400">
          Todavía no hay registros de sueño ni pasos en {rangeLabel}. Pulsa «+ Registrar sueño / pasos» para añadir el primero o importa tu archivo de Samsung Health.
        </p>
      )}
    </section>
  );
}
