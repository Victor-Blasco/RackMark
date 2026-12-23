import type { ChartConfiguration } from 'chart.js';
import { PERIM } from '../../store/bodySelectors';
import { ChartCanvas } from '../common/ChartCanvas';
import { ListboxSelect } from '../common/ListboxSelect';
import { SegmentedControl } from '../common/SegmentedControl';
import { TrendToggleButton } from '../common/TrendToggleButton';

interface BodyChartsSectionProps {
  /** Total de registros de composición corporal en el rango activo. */
  compCount: number;
  /** Indica si existen mediciones de peso dentro del rango. */
  hasCompWeight: boolean;
  /** Indica si existen mediciones de masa muscular dentro del rango. */
  hasCompMuscle: boolean;
  /** Indica si existen mediciones de porcentaje de grasa dentro del rango. */
  hasCompBf: boolean;
  /** Indica si la serie de `% Grasa` está activada en la gráfica. */
  showBf: boolean;
  /** Alterna la visibilidad de `% Grasa` en la gráfica de composición. */
  onToggleBf: () => void;
  /** Si el modo enfoque tendencia está activo en la gráfica de composición. */
  showTrend?: boolean;
  /** Si hay suficientes datos para mostrar la recta de tendencia. */
  canShowTrend?: boolean;
  /** Alterna el modo tendencia en la gráfica de composición. */
  onToggleTrend?: () => void;
  /** Métrica principal seleccionada en la gráfica de composición. */
  activeCompMode: 'weight' | 'muscle';
  /** Veredicto de 1 línea para composición corporal. */
  compVerdict?: string;
  /** Configuración de Chart.js para composición corporal o `null`. */
  compCfg: ChartConfiguration<'line'> | null;
  /** Configuración de Chart.js para el grupo de perímetros activo o `null`. */
  perimCfg: ChartConfiguration<'line'> | null;
  /** Clave del grupo de perímetros seleccionado (`arms`, `thighs`…). */
  activePerimeter: string;
  /** Etiqueta legible del grupo de perímetros activo. */
  perimeterLabel: string;
  /** Indica si existe alguna medida histórica con cinta métrica. */
  hasAnyPerim: boolean;
  /** Total histórico de medidas guardadas. */
  totalMeasures: number;
  /** Indica si hay un filtro temporal distinto de `Todo`. */
  hasFilter: boolean;
  /** Etiqueta del periodo seleccionado. */
  rangeLabel: string;
  /** Alterna entre peso y masa muscular en composición corporal. */
  onChangeCompMode: (mode: 'weight' | 'muscle') => void;
  /** Cambia el grupo de perímetros mostrado. */
  onChangePerimeter: (perim: string) => void;
}

const COMP_OPTIONS: ReadonlyArray<{ id: 'weight' | 'muscle'; label: string }> = [
  { id: 'weight', label: 'Peso' },
  { id: 'muscle', label: 'Masa muscular' },
];

const PERIM_OPTIONS = Object.entries(PERIM).map(([id, v]) => ({ id, label: v.label }));

/**
 * Gráficas de composición corporal y perímetros con cinta en `Cuerpo y medidas`.
 */
export function BodyChartsSection({
  compCount,
  hasCompWeight,
  hasCompMuscle,
  hasCompBf,
  showBf,
  onToggleBf,
  showTrend = false,
  canShowTrend = false,
  onToggleTrend,
  activeCompMode,
  compVerdict,
  compCfg,
  perimCfg,
  activePerimeter,
  perimeterLabel,
  hasAnyPerim,
  totalMeasures,
  hasFilter,
  rangeLabel,
  onChangeCompMode,
  onChangePerimeter,
}: BodyChartsSectionProps) {
  const showBfToggle = hasCompBf && (hasCompWeight || hasCompMuscle);

  return (
    <div class={`grid grid-cols-1 gap-6 ${hasAnyPerim ? 'lg:grid-cols-2' : ''} pb-5 border-b border-white/10`}>
      <div class="min-w-0 flex flex-col gap-2">
        <div class="flex flex-wrap items-center justify-between gap-2 sm:min-h-[38px]">
          <h2 class="font-bold text-white tabular-nums">Composición corporal ({compCount} registros)</h2>
          {(hasCompWeight && hasCompMuscle || showBfToggle || (canShowTrend && onToggleTrend)) && (
            <div class="flex flex-wrap items-center gap-2">
              {hasCompWeight && hasCompMuscle && (
                <SegmentedControl
                  options={COMP_OPTIONS}
                  value={activeCompMode}
                  ariaLabel="Métrica principal de composición"
                  className="inline-flex rounded-xl border border-white/10 bg-gray-900/70 p-1 text-[11px]"
                  buttonClassName="min-h-[44px] sm:min-h-[30px] px-2.5 py-1"
                  onChange={onChangeCompMode}
                />
              )}
              {showBfToggle && (
                <button
                  type="button"
                  aria-pressed={showBf ? 'true' : 'false'}
                  class={`min-h-[44px] sm:min-h-[30px] rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${
                    showBf
                      ? 'border-electricBlue/50 bg-electricBlue/15 text-blue-200'
                      : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25 hover:text-white'
                  }`}
                  onClick={onToggleBf}
                >
                  {showBf ? 'Ocultar % grasa' : '+ % Grasa'}
                </button>
              )}
              {canShowTrend && onToggleTrend && (
                <TrendToggleButton
                  active={showTrend}
                  onToggle={onToggleTrend}
                  ariaLabel="Destacar tendencia en composición corporal"
                />
              )}
            </div>
          )}
        </div>
        {compVerdict && <p class="text-xs font-semibold text-gray-200 num-col">{compVerdict}</p>}
        {compCount > 0 && compCfg ? (
          <div class="chart-box mt-auto"><ChartCanvas id="c-comp" config={compCfg} /></div>
        ) : (
          <div class="mt-auto rounded-xl border border-dashed border-white/10 min-h-[160px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
            <p class="text-sm font-semibold text-gray-300">
              {totalMeasures > 0 ? `Sin datos de composición corporal en ${rangeLabel}` : 'Sin mediciones todavía'}
            </p>
            <p class="text-xs text-gray-400">Añade tu peso o % de grasa arriba para ver la evolución.</p>
          </div>
        )}
        {!hasAnyPerim && (
          <p class="text-xs text-gray-400">
            Las gráficas de medidas con cinta (brazo, cintura, muslo…) aparecerán aquí cuando registres alguna.
          </p>
        )}
      </div>

      {hasAnyPerim && (
        <div class="min-w-0 flex flex-col gap-2">
          <div class="flex flex-col gap-2 sm:min-h-[38px] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <h2 class="font-bold text-white">Medidas con cinta (cm)</h2>
            <ListboxSelect
              options={PERIM_OPTIONS}
              value={activePerimeter}
              ariaLabel="Grupo de perímetros"
              align="end"
              className="w-full sm:w-auto"
              onChange={onChangePerimeter}
            />
          </div>
          {perimCfg ? (
            <div class="chart-box mt-auto"><ChartCanvas id="c-perim" config={perimCfg} /></div>
          ) : (
            <div class="mt-auto rounded-xl border border-dashed border-white/10 min-h-[160px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
              <p class="text-sm font-semibold text-gray-300">
                Sin datos en {perimeterLabel.toLowerCase()}{hasFilter ? ` (${rangeLabel})` : ''}
              </p>
              <p class="text-xs text-gray-400">Puedes añadir medidas con cinta desde el botón superior.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
