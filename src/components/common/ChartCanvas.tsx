import type { Chart, ChartConfiguration } from 'chart.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';

interface ChartCanvasProps {
  /** Configuración de Chart.js a normalizar y dibujar en el lienzo. */
  config: ChartConfiguration;
  /** Identificador DOM opcional del `<canvas>`. */
  id?: string;
  /** Clases Tailwind adicionales para el `<canvas>`. */
  className?: string;
  /** Etiqueta accesible opcional para lectores de pantalla. */
  ariaLabel?: string;
}

function samePrimitiveArray(a: unknown[] | undefined, b: unknown[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false;
  }
  return true;
}

/**
 * Actualiza datasets en sitio cuando etiquetas y prefijo coinciden para mantener fijas las series
 * existentes (p. ej. al activar/desactivar `Tendencia`) y solo animar el cambio de foco.
 */
function syncChartInPlace(cur: Chart, normalized: ChartConfiguration): boolean {
  const curLabels = cur.data.labels as unknown[] | undefined;
  const nextLabels = normalized.data.labels as unknown[] | undefined;
  if (!samePrimitiveArray(curLabels, nextLabels)) return false;

  const curDs = cur.data.datasets as unknown as Record<string, unknown>[];
  const nextDs = (normalized.data.datasets ?? []) as unknown as Record<string, unknown>[];
  const shared = Math.min(curDs.length, nextDs.length);
  for (let i = 0; i < shared; i++) {
    if (curDs[i]?.label !== nextDs[i]?.label) return false;
  }

  for (let i = 0; i < shared; i++) {
    const existing = curDs[i];
    const next = nextDs[i];
    const keepData = samePrimitiveArray(existing.data as unknown[] | undefined, next.data as unknown[] | undefined);
    const prevData = existing.data;
    for (const k of Object.keys(existing)) {
      if (!(k in next) && !k.startsWith('_')) delete existing[k];
    }
    Object.assign(existing, next);
    if (keepData) existing.data = prevData;
  }
  if (nextDs.length > curDs.length) {
    curDs.push(...nextDs.slice(curDs.length));
  } else if (nextDs.length < curDs.length) {
    curDs.splice(nextDs.length);
  }

  const nextLegendDisplay = (normalized.options?.plugins as { legend?: { display?: boolean } } | undefined)?.legend?.display;
  const curLegend = (cur.options?.plugins as { legend?: { display?: boolean } } | undefined)?.legend;
  if (curLegend && typeof nextLegendDisplay === 'boolean') curLegend.display = nextLegendDisplay;
  return true;
}

let chartsModuleLoaded = false;
const CHART_SKEL_BARS = ['h-[35%]', 'h-[60%]', 'h-[48%]', 'h-[80%]', 'h-[65%]', 'h-[90%]'];

/**
 * Encapsula el ciclo de vida de Chart.js con creación única, actualización suave y destrucción al desmontar.
 */
export function ChartCanvas({ config, id, className, ariaLabel }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const typeRef = useRef<string | undefined>(undefined);
  const pluginsKeyRef = useRef('');
  const lastThemeRevRef = useRef(0);
  const [themeRev, setThemeRev] = useState(0);
  const [ready, setReady] = useState(chartsModuleLoaded);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => setThemeRev((n) => n + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || el.getBoundingClientRect().width === 0) return;
    let cancelled = false;
    void import('../../ui/charts').then(({ Chart: ChartCtor, normalizeChartConfig }) => {
      chartsModuleLoaded = true;
      if (cancelled) return;
      setReady(true);
      const normalized = normalizeChartConfig(config);
      const nextPluginsKey = (normalized.plugins ?? []).map((p) => p.id ?? '').join(',');
      const pluginsChanged = pluginsKeyRef.current !== nextPluginsKey;
      const cur = chartRef.current;
      const themeChanged = lastThemeRevRef.current !== themeRev;
      lastThemeRevRef.current = themeRev;
      if (cur && !themeChanged && !pluginsChanged && cur.canvas === el && typeRef.current === normalized.type) {
        const updatedInPlace = syncChartInPlace(cur, normalized);
        if (!updatedInPlace) {
          cur.data = normalized.data;
          if (normalized.options) cur.options = normalized.options as never;
        }
        const animate = normalized.options?.animation !== false;
        cur.update(animate ? undefined : 'none');
        return;
      }
      cur?.destroy();
      typeRef.current = normalized.type;
      pluginsKeyRef.current = nextPluginsKey;
      chartRef.current = new ChartCtor(el, normalized) as unknown as Chart;
    });
    return () => {
      cancelled = true;
    };
  }, [config, themeRev]);

  useEffect(() => () => {
    chartRef.current?.destroy();
    chartRef.current = null;
  }, []);

  const dsLabels = (config.data?.datasets ?? []).map((d) => d.label).filter(Boolean).join(', ');
  const resolvedLabel = ariaLabel ?? (dsLabels ? t('ui.chartAriaNamed', { labels: dsLabels }) : t('ui.chartAriaDefault'));

  return (
    <div class="relative h-full w-full">
      <canvas ref={canvasRef} id={id} class={className} role="img" aria-label={resolvedLabel} />
      {!ready && (
        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 flex items-end justify-between gap-2 border-b border-line px-4 pb-6 pt-4"
        >
          {CHART_SKEL_BARS.map((h, i) => (
            <div key={i} class={`skeleton-fill flex-1 rounded-t-md ${h}`} />
          ))}
        </div>
      )}
    </div>
  );
}
