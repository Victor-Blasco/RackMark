import type { ChartConfiguration, Plugin } from 'chart.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { isWorkSet, musclesOf, type ExStats } from '../../lib/analysis';
import type { Settings } from '../../types';
import { r1, short } from '../../ui/shared';
import { chartAccentColor } from '../../ui/theme';
import { ChartCanvas } from '../common/ChartCanvas';
import { Icon } from '../common/Icon';

type DrawerTab = 'resumen' | 'historial' | 'notas';
type MetricKey = 'max' | '1rm' | 'vol';
type RangeKey = '1m' | '3m' | 'all';

const RANGE_OPTIONS: { key: RangeKey; label: string; days: number | null }[] = [
  { key: '1m', label: '1M', days: 31 },
  { key: '3m', label: '3M', days: 92 },
  { key: 'all', label: 'Todo', days: null },
];

interface ExerciseHistoryDrawerProps {
  /** Si el panel rápido de ficha del ejercicio está abierto. */
  open: boolean;
  /** Nombre del ejercicio activo. */
  exName: string;
  /** Estadísticas e historial analizado del ejercicio. */
  hist?: ExStats;
  /** Ajustes del usuario para resolver grupos musculares primario y secundarios. */
  settings?: Settings;
  /** Nota técnica fija guardada para este ejercicio. */
  fixedNote?: string;
  /** Etiqueta de acción opcional al pie (ej. desde el selector de ejercicios). */
  actionLabel?: string;
  /** Acción al pulsar el botón del pie. */
  onAction?: () => void;
  /** Abre el editor de nota fija del ejercicio. */
  onEditFixedNote?: () => void;
  /** Cierra el bottom sheet / drawer lateral. */
  onClose: () => void;
}

const bestRm = (hist: ExStats | undefined, minReps: number): number | null => {
  if (!hist) return null;
  let best: number | null = null;
  for (const sess of hist.sessions) {
    for (const s of sess.sets) {
      if (isWorkSet(s) && s.r >= minReps && (best == null || s.w > best)) best = s.w;
    }
  }
  return best;
};

/** Plugin inline de Chart.js que escribe el valor sobre cada punto de la serie principal. */
const valueLabelsPlugin: Plugin<'line'> = {
  id: 'valueLabels',
  afterDatasetsDraw(chart) {
    const meta = chart.getDatasetMeta(0);
    const data = chart.data.datasets[0]?.data as number[] | undefined;
    if (!data) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = (chart.options as { color?: string }).color ?? '#94A3A8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    meta.data.forEach((pt, i) => {
      const label = r1(Number(data[i]));
      ctx.fillText(label, pt.x, pt.y - 7);
    });
    ctx.restore();
  },
};

const METRIC_OPTIONS: { key: MetricKey; label: string; dsLabel: string }[] = [
  { key: 'max', label: 'Mayor peso', dsLabel: 'Peso máx (kg)' },
  { key: '1rm', label: '1RM est.', dsLabel: '1RM estimado (kg)' },
  { key: 'vol', label: 'Volumen', dsLabel: 'Volumen (kg)' },
];

/**
 * Ficha rápida de ejercicio en `En vivo`: bottom sheet en móvil y drawer lateral derecho en escritorio.
 */
export function ExerciseHistoryDrawer({
  open,
  exName,
  hist,
  settings,
  fixedNote,
  actionLabel,
  onAction,
  onEditFixedNote,
  onClose,
}: ExerciseHistoryDrawerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(open);
  const [tab, setTab] = useState<DrawerTab>('resumen');
  const [metric, setMetric] = useState<MetricKey>('1rm');
  const [range, setRange] = useState<RangeKey>('3m');
  const [themeRev, setThemeRev] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [entered, setEntered] = useState(false);
  const [portalFn, setPortalFn] = useState<typeof import('preact/compat').createPortal | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTsRef = useRef(0);
  const dragDeltaRef = useRef(0);
  useFocusTrap(dialogRef, open, onClose);

  useEffect(() => {
    if (typeof document === 'undefined' || !document.getElementById('app-shell-content')) return;
    let alive = true;
    void import('preact/compat').then((m) => {
      if (alive) setPortalFn(() => m.createPortal);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (open && portalFn) {
      root.dataset.drawerDepth = '1';
      root.style.setProperty('--drawer-drag-progress', '0');
    } else {
      delete root.dataset.drawerDepth;
      root.style.removeProperty('--drawer-drag-progress');
    }
    return () => {
      delete root.dataset.drawerDepth;
      root.style.removeProperty('--drawer-drag-progress');
    };
  }, [open, portalFn]);

  useEffect(() => {
    if (open) {
      setDragY(0);
      setDragging(false);
      setEntered(false);
      dragStartYRef.current = null;
      dragDeltaRef.current = 0;
    }
  }, [open]);

  const onHandlePointerDown = (e: PointerEvent) => {
    if (!open || (typeof window !== 'undefined' && window.innerWidth >= 1024)) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="tab"]')) return;
    dragStartYRef.current = e.clientY;
    dragStartTsRef.current = Date.now();
    dragDeltaRef.current = 0;
    setEntered(true);
    setDragging(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      // Fallback en entornos sin soporte completo de pointer capture
    }
  };

  const onHandlePointerMove = (e: PointerEvent) => {
    if (dragStartYRef.current == null) return;
    const dy = Math.max(0, e.clientY - dragStartYRef.current);
    dragDeltaRef.current = dy;
    setDragY(dy);
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--drawer-drag-progress', String(Math.min(1, dy / 260)));
    }
  };

  const onHandlePointerEnd = () => {
    if (dragStartYRef.current == null) return;
    const dy = dragDeltaRef.current;
    const elapsed = Math.max(1, Date.now() - dragStartTsRef.current);
    const velocity = dy / elapsed;
    dragStartYRef.current = null;
    dragDeltaRef.current = 0;
    setDragging(false);
    if (dy > 80 || (dy > 32 && velocity > 0.45)) {
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--drawer-drag-progress', '1');
      }
      onClose();
      return;
    }
    setDragY(0);
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--drawer-drag-progress', '0');
    }
  };

  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    if (!rendered) return;
    const reduced =
      typeof window === 'undefined' ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) {
      setRendered(false);
      return;
    }
    const id = window.setTimeout(() => setRendered(false), 185);
    return () => window.clearTimeout(id);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    setTab('resumen');
    setMetric('1rm');
    setRange('3m');
  }, [exName, open]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => setThemeRev((n) => n + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  const muscles = settings ? musclesOf(exName, settings) : null;
  const sessions = hist?.sessions ?? [];
  const pr5 = bestRm(hist, 5);
  const pr8 = bestRm(hist, 8);
  const bestVolume = sessions.length ? Math.max(...sessions.map((s) => Math.round(s.volume))) : null;
  const rangeDays = RANGE_OPTIONS.find((r) => r.key === range)?.days ?? null;
  const rangeSessions = useMemo(() => {
    if (rangeDays == null || !sessions.length) return sessions;
    const cutoff = new Date(Date.now() - rangeDays * 86_400_000);
    const iso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const inRange = sessions.filter((s) => s.date >= iso);
    return inRange.length ? inRange : sessions.slice(-1);
  }, [sessions, rangeDays]);
  const recent = [...rangeSessions].reverse();
  const cleanNote = fixedNote?.trim() ?? '';

  const chartConfig = useMemo<ChartConfiguration<'line'> | null>(() => {
    if (!sessions.length) return null;
    const accent = chartAccentColor();
    const meta = METRIC_OPTIONS.find((m) => m.key === metric) ?? METRIC_OPTIONS[1];
    const data = rangeSessions.map((s) =>
      metric === 'max' ? s.top : metric === '1rm' ? Math.round(s.e1rm * 10) / 10 : Math.round(s.volume),
    );
    const showValues = rangeSessions.length <= 12;
    return {
      type: 'line',
      data: {
        labels: rangeSessions.map((s) => short(s.date)),
        datasets: [
          {
            label: meta.dsLabel,
            data,
            borderColor: accent,
            backgroundColor: accent,
            borderWidth: 2,
            tension: 0.25,
            pointRadius: showValues ? 4 : 2,
          },
        ],
      },
      plugins: showValues ? [valueLabelsPlugin] : [],
      options: {
        layout: { padding: { top: showValues ? 18 : 4, right: 8 } },
        plugins: { legend: { display: false } },
        scales: {
          y: {
            ticks: {
              callback: (v) => (metric === 'vol' ? Math.round(Number(v)).toLocaleString('es-ES') : r1(Number(v))),
            },
          },
        },
      },
    };
  }, [rangeSessions, metric, themeRev]);

  if (!open && !rendered) return null;
  const isClosing = !open && rendered;
  const closingFromDrag = isClosing && dragY > 0;
  const sheetAnimCls = isClosing
    ? (closingFromDrag ? '' : 'sheet-drawer-out')
    : (entered || dragging || dragY > 0 ? '' : 'sheet-drawer-in');
  const sheetStyle = closingFromDrag
    ? {
        transform: 'translateY(100%)',
        transition: 'transform 180ms ease-in',
      }
    : (!isClosing && (dragging || dragY > 0)
        ? {
            transform: `translateY(${dragY}px)`,
            transition: dragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }
        : undefined);

  const dialogNode = (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="exerciseHistoryTitle"
      class="fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end"
    >
      <div
        class={`${isClosing ? 'backdrop-out' : 'backdrop-in'} fixed inset-0 bg-black/60 backdrop-blur-[1px]`}
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        class={`relative z-10 ${sheetAnimCls} flex w-full max-h-[85dvh] lg:max-h-none lg:h-full lg:w-[420px] flex-col rounded-t-2xl lg:rounded-none border-t lg:border-t-0 lg:border-l border-white/15 bg-modalDark shadow-2xl`}
        style={sheetStyle}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && open) setEntered(true);
        }}
      >
        <div
          class="shrink-0 select-none border-b border-white/10 lg:border-b-0"
          style={{ touchAction: 'none' }}
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerEnd}
          onPointerCancel={onHandlePointerEnd}
          onLostPointerCapture={onHandlePointerEnd}
        >
          <div
            aria-hidden="true"
            data-testid="drawer-drag-handle"
            class="flex cursor-grab active:cursor-grabbing justify-center pt-3 pb-1.5 lg:hidden"
          >
            <span class="h-1 w-10 rounded-full bg-white/25" />
          </div>
          <div class="flex items-start justify-between gap-2 lg:border-b lg:border-white/10 p-4 sm:p-5 pb-3 pt-1 lg:pt-4">
            <div class="min-w-0">
              <h2 id="exerciseHistoryTitle" class="text-base font-extrabold text-white truncate">{exName}</h2>
              <p class="text-xs text-gray-400 truncate">
                {muscles
                  ? `Primario: ${muscles.p}${muscles.s.length ? ` · Sec: ${muscles.s.join(', ')}` : ''}`
                  : `${sessions.length} ${sessions.length === 1 ? 'sesión registrada' : 'sesiones registradas'}`}
              </p>
            </div>
            <button type="button" aria-label="Cerrar ficha" class="icon-btn shrink-0" onClick={onClose}>
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div role="tablist" aria-label="Secciones de la ficha" class="grid grid-cols-3 border-b border-white/10 px-4 sm:px-5">
          {([
            ['resumen', 'Resumen'],
            ['historial', 'Historial'],
            ['notas', 'Notas'],
          ] as const).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                id={`ex-sheet-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={active ? 'true' : 'false'}
                aria-controls={`ex-sheet-panel-${key}`}
                class={`min-h-[44px] sm:min-h-[38px] border-b-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue text-blue-300' : 'border-transparent text-gray-400 hover:text-white'}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'resumen' && (
            <div id="ex-sheet-panel-resumen" role="tabpanel" aria-labelledby="ex-sheet-tab-resumen" class="space-y-4">
              {!hist || sessions.length === 0 ? (
                <p class="text-xs text-gray-400 py-4">Aún no hay sesiones previas registradas para este ejercicio.</p>
              ) : (
                <>
                  <div class="flex flex-wrap gap-1.5" role="group" aria-label="Métrica de evolución">
                    {METRIC_OPTIONS.map((m) => {
                      const active = metric === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          aria-pressed={active ? 'true' : 'false'}
                          class={`min-h-[44px] sm:min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15 text-blue-300' : 'border-white/15 text-gray-300 hover:text-white'}`}
                          onClick={() => setMetric(m.key)}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  <div class="flex gap-1.5" role="group" aria-label="Rango del gráfico">
                    {RANGE_OPTIONS.map((r) => (
                      <button
                        key={r.key}
                        type="button"
                        aria-pressed={range === r.key ? 'true' : 'false'}
                        class={`min-h-[44px] sm:min-h-[34px] min-w-[52px] rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${range === r.key ? 'border-electricBlue bg-electricBlue/15 text-blue-300' : 'border-white/15 text-gray-300 hover:text-white'}`}
                        onClick={() => setRange(r.key)}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>

                  {chartConfig && (
                    <div class="h-56 sm:h-64 w-full border-b border-white/10 pb-3">
                      <ChartCanvas
                        config={chartConfig}
                        className="h-full w-full"
                        ariaLabel={`Evolución de ${exName}`}
                      />
                    </div>
                  )}

                  <div class="space-y-1">
                    <h3 class="text-[11px] font-bold uppercase tracking-wide text-gray-400">Récords personales</h3>
                    <div class="divide-y divide-white/10 border-y border-white/10 text-xs">
                      <div class="flex items-center justify-between py-2.5">
                        <span class="text-gray-300">Mayor peso</span>
                        <span class="tabular-nums font-extrabold text-white">{r1(hist.maxWeight)} kg</span>
                      </div>
                      <div class="flex items-center justify-between py-2.5">
                        <span class="text-gray-300" title="Máximo estimado a 1 repetición (e1RM)">Mejor 1RM estimado</span>
                        <span class="tabular-nums font-extrabold text-emerald-300">{r1(hist.maxE1rm)} kg</span>
                      </div>
                      {bestVolume != null && (
                        <div class="flex items-center justify-between py-2.5">
                          <span class="text-gray-300">Mejor volumen en sesión</span>
                          <span class="tabular-nums font-extrabold text-white">{bestVolume.toLocaleString('es-ES')} kg</span>
                        </div>
                      )}
                      {pr5 != null && (
                        <div class="flex items-center justify-between py-2.5">
                          <span class="text-gray-300">Mejor 5+ reps</span>
                          <span class="tabular-nums font-bold text-white">{r1(pr5)} kg</span>
                        </div>
                      )}
                      {pr8 != null && (
                        <div class="flex items-center justify-between py-2.5">
                          <span class="text-gray-300">Mejor 8+ reps</span>
                          <span class="tabular-nums font-bold text-white">{r1(pr8)} kg</span>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'historial' && (
            <div id="ex-sheet-panel-historial" role="tabpanel" aria-labelledby="ex-sheet-tab-historial">
              {!hist || recent.length === 0 ? (
                <p class="text-xs text-gray-400 py-4">Aún no hay sesiones previas registradas para este ejercicio.</p>
              ) : (
                <div class="divide-y divide-white/10">
                  {recent.map((sess, idx) => (
                    <div key={`${sess.date}-${idx}`} class="py-2.5 space-y-1">
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-bold text-white">{short(sess.date)}</span>
                        <span class="tabular-nums font-semibold text-blue-300">1RM est. {r1(sess.e1rm)} kg</span>
                      </div>
                      <p class="text-xs text-gray-300 tabular-nums">
                        {sess.sets.map((s) => `${s.kind && s.kind !== 'S' ? `${s.kind} ` : ''}${s.w}×${s.r}`).join(' · ')}
                      </p>
                      {sess.note && <p class="text-[11px] text-emerald-300">Nota: {sess.note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'notas' && (
            <div id="ex-sheet-panel-notas" role="tabpanel" aria-labelledby="ex-sheet-tab-notas" class="space-y-3">
              {cleanNote ? (
                <div class="space-y-2">
                  <p class="text-[11px] font-bold uppercase tracking-wide text-gray-400">Nota técnica fija</p>
                  <p class="border-y border-white/10 py-3 text-sm text-gray-200 whitespace-pre-wrap">{cleanNote}</p>
                </div>
              ) : (
                <p class="text-xs text-gray-400 py-2">
                  Sin nota técnica fija para este ejercicio. Úsala para recordar ajustes de asiento, agarre o sensaciones clave.
                </p>
              )}
              {onEditFixedNote && (
                <button type="button" class="btn min-h-[44px] text-xs" onClick={onEditFixedNote}>
                  {cleanNote ? 'Editar nota fija' : '+ Añadir nota fija'}
                </button>
              )}
            </div>
          )}
        </div>

        {actionLabel && onAction && (
          <div class="border-t border-white/10 p-4 sm:px-5">
            <button type="button" class="btn-primary min-h-[44px] w-full" onClick={onAction}>
              {actionLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return portalFn && typeof document !== 'undefined'
    ? portalFn(dialogNode, document.body)
    : dialogNode;
}
