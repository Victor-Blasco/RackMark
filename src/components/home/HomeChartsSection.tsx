import type { ChartConfiguration } from 'chart.js';
import { t } from '../../i18n';
import { ChartCanvas } from '../common/ChartCanvas';
import { Icon } from '../common/Icon';
import { TrendToggleButton } from '../common/TrendToggleButton';

interface HomeChartsSectionProps {
  /** Nombre del ejercicio actualmente seleccionado. */
  selectedEx?: string;
  /** Etiqueta legible del rango temporal activo. */
  rangeLabel: string;
  /** Veredicto de 1 línea para la tendencia del ejercicio. */
  exVerdict?: string;
  /** Veredicto de 1 línea para la tendencia de peso corporal. */
  bodyVerdict?: string;
  /** Configuración Chart.js de progresión del ejercicio (o `null`). */
  exChartCfg: ChartConfiguration | null;
  /** Configuración Chart.js de peso y % grasa (o `null`). */
  bodyChartCfg: ChartConfiguration | null;
  /** Si el modo enfoque tendencia está activo en la gráfica de cargas. */
  showExTrend?: boolean;
  /** Si hay suficientes datos para mostrar la recta de tendencia en cargas. */
  canShowExTrend?: boolean;
  /** Alterna el modo tendencia en la gráfica de cargas. */
  onToggleExTrend?: () => void;
  /** Si el modo enfoque tendencia está activo en la gráfica corporal. */
  showBodyTrend?: boolean;
  /** Si hay suficientes datos para mostrar la recta de tendencia corporal. */
  canShowBodyTrend?: boolean;
  /** Alterna el modo tendencia en la gráfica corporal. */
  onToggleBodyTrend?: () => void;
  /** Abre el modal buscador NFD multi-músculo para elegir ejercicio. */
  onOpenPicker: () => void;
}

/**
 * Pareja de gráficas principales de `Resumen`: evolución de cargas y peso/% grasa.
 */
export function HomeChartsSection({
  selectedEx,
  rangeLabel,
  exVerdict,
  bodyVerdict,
  exChartCfg,
  bodyChartCfg,
  showExTrend = false,
  canShowExTrend = false,
  onToggleExTrend,
  showBodyTrend = false,
  canShowBodyTrend = false,
  onToggleBodyTrend,
  onOpenPicker,
}: HomeChartsSectionProps) {
  return (
    <section class="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-5 border-b border-line">
      <div class="min-w-0 flex flex-col gap-2 pb-4 border-b border-line lg:pb-0 lg:border-b-0">
        <div class="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2">
          <div class="min-w-0">
            <h2 class="text-base font-bold text-ink">{t('home.chartsLoadTitle')}</h2>
            <p class="text-xs text-gray-400">{t('home.chartsLoadSub')}</p>
          </div>
          <button
            type="button"
            class="inp inline-flex w-full sm:w-auto max-w-full sm:max-w-[260px] shrink-0 items-center justify-between gap-2 text-left"
            aria-label={t('home.selectExAria', { name: selectedEx ?? t('home.pickExEllipsis') })}
            onClick={onOpenPicker}
          >
            <span class="truncate font-semibold text-ink">{selectedEx ?? t('home.pickExPlaceholder')}</span>
            <Icon name="caretDown" className="h-3.5 w-3.5 shrink-0 text-gray-400" />
          </button>
        </div>
        <div class="space-y-2 lg:mt-auto">
          {(exVerdict || (canShowExTrend && onToggleExTrend)) && (
            <div class="flex flex-wrap items-center justify-between gap-2">
              {exVerdict ? <p class="text-xs font-semibold text-gray-200 num-col">{exVerdict}</p> : <span />}
              {canShowExTrend && onToggleExTrend && (
                <TrendToggleButton
                  active={showExTrend}
                  onToggle={onToggleExTrend}
                  ariaLabel={t('home.trendLoadAria')}
                />
              )}
            </div>
          )}
          {exChartCfg ? (
            <div class="chart-box"><ChartCanvas id="c-home-ex" config={exChartCfg} /></div>
          ) : (
            <p class="py-12 text-center text-sm text-gray-400">{t('home.noExSessionsRange', { range: rangeLabel })}</p>
          )}
        </div>
      </div>

      <div class="min-w-0 flex flex-col gap-2">
        <div>
          <h2 class="text-base font-bold text-ink">{t('home.chartsBodyTitle')}</h2>
          <p class="text-xs text-gray-400">{t('home.chartsBodySub', { range: rangeLabel })}</p>
        </div>
        <div class="space-y-2 lg:mt-auto">
          {(bodyVerdict || (canShowBodyTrend && onToggleBodyTrend)) && (
            <div class="flex flex-wrap items-center justify-between gap-2">
              {bodyVerdict ? <p class="text-xs font-semibold text-gray-200 num-col">{bodyVerdict}</p> : <span />}
              {canShowBodyTrend && onToggleBodyTrend && (
                <TrendToggleButton
                  active={showBodyTrend}
                  onToggle={onToggleBodyTrend}
                  ariaLabel={t('home.trendBodyAria')}
                />
              )}
            </div>
          )}
          {bodyChartCfg ? (
            <div class="chart-box"><ChartCanvas id="c-home-body" config={bodyChartCfg} /></div>
          ) : (
            <p class="py-12 text-center text-sm text-gray-400">{t('home.noBodyRange', { range: rangeLabel })}</p>
          )}
        </div>
      </div>
    </section>
  );
}
