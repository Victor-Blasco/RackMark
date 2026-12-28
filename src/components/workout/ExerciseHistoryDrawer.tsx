import type { ChartConfiguration, Plugin } from 'chart.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getIntlLocale, getLocale, t, tMuscle, tPlural } from '../../i18n';
import { useDrawerDrag } from '../../hooks/useDrawerDrag';
import { formatSetValue, isTimedExercise, musclesOf, type ExStats } from '../../lib/analysis';
import { BACK_EVENT } from '../../store/backNavigation';
import type { Settings } from '../../types';
import { CHART_COLORS } from '../../ui/palette';
import { fmtDate, linearTrendSeries, r1, short, shortYear } from '../../ui/shared';
import { chartAccentColor, chartAccentMutedColor } from '../../ui/theme';
import { ChartCanvas } from '../common/ChartCanvas';
import { Icon } from '../common/Icon';
import { TrendToggleButton } from '../common/TrendToggleButton';

type DrawerTab = 'resumen' | 'historial' | 'notas';
type MetricKey = 'max' | '1rm' | 'vol';
type RangeKey = '1m' | '3m' | 'all';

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

const MAX_VALUE_LABEL_POINTS = 10;

/** Plugin inline de Chart.js que escribe el valor sobre cada punto de la serie principal. */
const valueLabelsPlugin: Plugin<'line'> = {
  id: 'valueLabels',
  afterDatasetsDraw(chart) {
    if (chart.data.datasets.some((d) => d.label === t('workout.drawerTrend'))) return;
    const meta = chart.getDatasetMeta(0);
    const data = chart.data.datasets[0]?.data as number[] | undefined;
    if (!data || data.length > MAX_VALUE_LABEL_POINTS) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = (chart.options as { color?: string }).color ?? CHART_COLORS.mineral;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    meta.data.forEach((pt, i) => {
      const label = r1(Number(data[i]));
      ctx.fillText(label, pt.x, pt.y - 7);
    });
    ctx.restore();
  },
};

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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const prevTriggerRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Record<DrawerTab, HTMLButtonElement | null>>({
    resumen: null,
    historial: null,
    notas: null,
  });
  const downInsideSheetRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  onCloseRef.current = onClose;
  openRef.current = open;
  const [rendered, setRendered] = useState(open);
  const [tab, setTab] = useState<DrawerTab>('resumen');
  const [metric, setMetric] = useState<MetricKey>('1rm');
  const [range, setRange] = useState<RangeKey>('3m');
  const [showTrend, setShowTrend] = useState(false);
  const [themeRev, setThemeRev] = useState(0);
  const [entered, setEntered] = useState(() => typeof window === 'undefined');
  const { dragHandlers, wasDraggedCloseRef } = useDrawerDrag({
    open,
    sheetRef,
    onClose,
    onDragStart: () => setEntered(true),
  });

  const closeDialogEl = () => {
    const el = dialogRef.current;
    if (!el?.open) return;
    if (typeof el.close === 'function') el.close();
    else el.removeAttribute('open');
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const shell = document.getElementById('app-shell-content');
    if (!shell) return;
    if (open) {
      shell.dataset.drawerDepth = '1';
    } else {
      delete shell.dataset.drawerDepth;
      delete shell.dataset.drawerDragging;
      shell.style.transform = '';
    }
    return () => {
      delete shell.dataset.drawerDepth;
      delete shell.dataset.drawerDragging;
      shell.style.transform = '';
    };
  }, [open]);

  useEffect(() => {
    if (!rendered || typeof window === 'undefined') return;
    const el = dialogRef.current;
    if (!el) return;
    if (!el.open) {
      if (
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body &&
        !el.contains(document.activeElement)
      ) {
        prevTriggerRef.current = document.activeElement;
      }
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
      el.scrollTop = 0;
      window.requestAnimationFrame(() => {
        if (el.scrollTop !== 0) el.scrollTop = 0;
      });
    }
    const handleCancel = (e: Event) => {
      if (e.cancelable) {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    const handleClose = () => {
      if (openRef.current) onCloseRef.current();
    };
    const handleBack = (e: Event) => {
      if (!openRef.current) return;
      e.preventDefault();
      onCloseRef.current();
    };
    el.addEventListener('cancel', handleCancel);
    el.addEventListener('close', handleClose);
    window.addEventListener(BACK_EVENT, handleBack);
    return () => {
      el.removeEventListener('cancel', handleCancel);
      el.removeEventListener('close', handleClose);
      window.removeEventListener(BACK_EVENT, handleBack);
      if (el.open) {
        if (typeof el.close === 'function') el.close();
        else el.removeAttribute('open');
      }
      const prev = prevTriggerRef.current;
      prevTriggerRef.current = null;
      if (prev?.isConnected && (document.activeElement === document.body || document.activeElement === null)) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [rendered]);

  useEffect(() => {
    if (!open) return;
    const reduced =
      typeof window === 'undefined' ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) {
      setEntered(true);
      return;
    }
    setEntered(false);
    const id = window.setTimeout(() => setEntered(true), 340);
    return () => window.clearTimeout(id);
  }, [open]);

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
      closeDialogEl();
      setRendered(false);
      return;
    }
    const id = window.setTimeout(() => {
      closeDialogEl();
      setRendered(false);
    }, 245);
    return () => window.clearTimeout(id);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    setTab('resumen');
    setMetric('1rm');
    setRange('3m');
    setShowTrend(false);
  }, [exName, open]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => setThemeRev((n) => n + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  const locale = getLocale();
  const rangeOptions = useMemo<{ key: RangeKey; label: string; days: number | null }[]>(
    () => [
      { key: '1m', label: t('range.1M'), days: 31 },
      { key: '3m', label: t('range.3M'), days: 92 },
      { key: 'all', label: t('range.Todo'), days: null },
    ],
    [locale],
  );
  const metricOptions = useMemo<{ key: MetricKey; label: string; dsLabel: string }[]>(
    () => [
      { key: 'max', label: t('workout.drawerMetricMax'), dsLabel: t('workout.drawerMetricMaxDs') },
      { key: '1rm', label: t('workout.drawerMetric1rm'), dsLabel: t('workout.drawerMetric1rmDs') },
      { key: 'vol', label: t('workout.drawerMetricVol'), dsLabel: t('workout.drawerMetricVolDs') },
    ],
    [locale],
  );
  const muscles = settings ? musclesOf(exName, settings) : null;
  const isTimed = settings ? isTimedExercise(exName, settings) : false;
  const sessions = hist?.sessions ?? [];
  const bestVolume = useMemo(
    () => (sessions.length ? Math.max(...sessions.map((s) => Math.round(s.volume))) : null),
    [sessions],
  );
  const rangeDays = rangeOptions.find((r) => r.key === range)?.days ?? null;
  const rangeSessions = useMemo(() => {
    if (rangeDays == null || !sessions.length) return sessions;
    const cutoff = new Date(Date.now() - rangeDays * 86_400_000);
    const iso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const inRange = sessions.filter((s) => s.date >= iso);
    return inRange.length ? inRange : sessions.slice(-1);
  }, [sessions, rangeDays]);
  const recent = useMemo(() => [...rangeSessions].reverse(), [rangeSessions]);
  const cleanNote = fixedNote?.trim() ?? '';

  const metricData = useMemo(
    () => rangeSessions.map((s) =>
      metric === 'max' ? s.top : metric === '1rm' ? Math.round(s.e1rm * 10) / 10 : Math.round(s.volume),
    ),
    [rangeSessions, metric],
  );
  const trendSeries = useMemo(
    () => linearTrendSeries(rangeSessions.map((s, i) => ({ date: s.date, value: metricData[i] }))),
    [rangeSessions, metricData],
  );
  const canShowTrend = Boolean(trendSeries);

  const chartConfig = useMemo<ChartConfiguration<'line'> | null>(() => {
    if (!sessions.length) return null;
    const accent = chartAccentColor();
    const mutedAccent = chartAccentMutedColor();
    const meta = metricOptions.find((m) => m.key === metric) ?? metricOptions[1];
    const showValues = rangeSessions.length <= MAX_VALUE_LABEL_POINTS;
    const spansYears =
      rangeSessions.length > 1 &&
      rangeSessions[0].date.slice(0, 4) !== rangeSessions[rangeSessions.length - 1].date.slice(0, 4);
    const denseSeries = rangeSessions.length > 24;
    const trendActive = showTrend && Boolean(trendSeries);
    const datasets: ChartConfiguration<'line'>['data']['datasets'] = [
      {
        label: meta.dsLabel,
        data: metricData,
        borderColor: trendActive ? mutedAccent : accent,
        backgroundColor: trendActive ? mutedAccent : accent,
        borderWidth: trendActive ? 1.5 : 2,
        tension: 0.25,
        pointRadius: denseSeries ? 0 : trendActive ? (showValues ? 2.5 : 1.5) : (showValues ? 4 : 2.5),
        pointHoverRadius: denseSeries ? 5 : 4,
        ...(denseSeries ? { pointHitRadius: 18 } : {}),
        ...(trendActive ? { order: 2 } : {}),
      },
    ];
    if (trendActive && trendSeries) {
      datasets.push({
        label: t('workout.drawerTrend'),
        data: trendSeries,
        borderColor: accent,
        backgroundColor: accent,
        borderWidth: 2.75,
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0,
        fill: false,
        order: 0,
      });
    }
    return {
      type: 'line',
      data: {
        labels: rangeSessions.map((s) => (spansYears ? shortYear(s.date) : short(s.date))),
        datasets,
      },
      plugins: showValues ? [valueLabelsPlugin] : [],
      options: {
        animation: { duration: 320, easing: 'easeOutCubic' },
        layout: { padding: { top: showValues ? 18 : 4, right: 8 } },
        plugins: {
          legend: { display: trendActive },
          tooltip: {
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex;
                const iso = idx != null ? rangeSessions[idx]?.date : undefined;
                return iso ? fmtDate(iso) : '';
              },
            },
          },
        },
        scales: {
          x: {
            ticks: {
              maxTicksLimit: spansYears ? 5 : 6,
            },
          },
          y: {
            ticks: {
              callback: (v) => (metric === 'vol' ? Math.round(Number(v)).toLocaleString(getIntlLocale()) : r1(Number(v))),
            },
          },
        },
      },
    };
  }, [sessions.length, rangeSessions, metricData, trendSeries, showTrend, metric, themeRev, metricOptions, locale]);

  if (!open && !rendered) return null;
  const isClosing = !open && rendered;
  const sheetAnimCls = isClosing
    ? (wasDraggedCloseRef.current ? '' : 'sheet-drawer-out')
    : (entered ? '' : 'sheet-drawer-in');

  return (
    <dialog
      ref={dialogRef}
      open={typeof window === 'undefined' ? true : undefined}
      aria-labelledby="exerciseHistoryTitle"
      data-closing={isClosing ? 'true' : undefined}
      class="exercise-drawer-dialog"
      onPointerDown={(e) => {
        downInsideSheetRef.current = Boolean(sheetRef.current?.contains(e.target as Node));
      }}
      onClick={(e) => {
        const startedInside = downInsideSheetRef.current;
        downInsideSheetRef.current = false;
        if (!startedInside && !sheetRef.current?.contains(e.target as Node)) onClose();
      }}
    >
      <div
        ref={sheetRef}
        class={`relative z-10 ${sheetAnimCls} flex w-full max-h-[85dvh] lg:max-h-none lg:h-full lg:w-[420px] flex-col rounded-t-2xl lg:rounded-none border-t lg:border-t-0 lg:border-l border-line-strong bg-modalDark shadow-2xl`}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && open) setEntered(true);
        }}
      >
        <div
          class="shrink-0 select-none border-b border-line lg:border-b-0"
          style={{ touchAction: 'none' }}
          {...dragHandlers}
        >
          <div
            aria-hidden="true"
            data-testid="drawer-drag-handle"
            class="flex cursor-grab active:cursor-grabbing justify-center pt-3 pb-1.5 lg:hidden"
          >
            <span class="h-1 w-10 rounded-full bg-ink/25" />
          </div>
          <div class="flex items-start justify-between gap-2 lg:border-b lg:border-line p-4 sm:p-5 pb-3 pt-1 lg:pt-4">
            <div class="min-w-0">
              <h2 id="exerciseHistoryTitle" class="text-base font-extrabold text-ink truncate">{exName}</h2>
              <p class="text-xs text-gray-400 truncate">
                {muscles
                  ? t('workout.drawerMuscles', {
                      p: tMuscle(muscles.p),
                      sec: muscles.s.length ? t('workout.drawerSecPrefix', { s: muscles.s.map(tMuscle).join(', ') }) : '',
                    })
                  : tPlural('workout.drawerSessions', sessions.length)}
              </p>
            </div>
            {/* biome-ignore lint/a11y/noAutofocus: showModal() entrega el foco inicial al botón de cierre en <dialog> nativo */}
            <button type="button" autoFocus aria-label={t('workout.closeDrawerAria')} class="icon-btn shrink-0" onClick={onClose}>
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label={t('workout.drawerTabsAria')}
          class="grid grid-cols-3 border-b border-line px-4 sm:px-5"
          onKeyDown={(e) => {
            const keys: DrawerTab[] = ['resumen', 'historial', 'notas'];
            const idx = keys.indexOf(tab);
            let nextIdx = -1;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % keys.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + keys.length) % keys.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = keys.length - 1;
            if (nextIdx < 0) return;
            e.preventDefault();
            const nextKey = keys[nextIdx];
            setTab(nextKey);
            tabRefs.current[nextKey]?.focus();
          }}
        >
          {([
            ['resumen', t('workout.drawerTabSummary')],
            ['historial', t('workout.drawerTabHistory')],
            ['notas', t('workout.drawerTabNotes')],
          ] as const).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                ref={(node) => { tabRefs.current[key] = node; }}
                id={`ex-sheet-tab-${key}`}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active ? 'true' : 'false'}
                aria-controls={`ex-sheet-panel-${key}`}
                class={`min-h-[44px] sm:min-h-[38px] border-b-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue text-accent-text' : 'border-transparent text-gray-400 hover:text-ink'}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div
          class="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 sheet-safe-pb space-y-4"
          onPointerDown={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop <= 0 && el.scrollHeight <= el.clientHeight + 1) {
              dragHandlers.onPointerDown(e);
            }
          }}
          onPointerMove={dragHandlers.onPointerMove}
          onPointerUp={dragHandlers.onPointerUp}
          onPointerCancel={dragHandlers.onPointerCancel}
          onLostPointerCapture={dragHandlers.onLostPointerCapture}
        >
          {tab === 'resumen' && (
            <div id="ex-sheet-panel-resumen" role="tabpanel" aria-labelledby="ex-sheet-tab-resumen" class="space-y-4">
              {!hist || sessions.length === 0 ? (
                <p class="text-xs text-gray-400 py-4">{t('workout.drawerEmpty')}</p>
              ) : (
                <>
                  <div class="flex flex-wrap gap-1.5" role="group" aria-label={t('workout.drawerMetricAria')}>
                    {metricOptions.map((m) => {
                      const active = metric === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          aria-pressed={active ? 'true' : 'false'}
                          class={`min-h-[44px] sm:min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line-strong text-gray-300 hover:text-ink'}`}
                          onClick={() => setMetric(m.key)}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex gap-1.5" role="group" aria-label={t('workout.drawerRangeAria')}>
                      {rangeOptions.map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          aria-pressed={range === r.key ? 'true' : 'false'}
                          class={`min-h-[44px] sm:min-h-[34px] min-w-[52px] rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${range === r.key ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line-strong text-gray-300 hover:text-ink'}`}
                          onClick={() => setRange(r.key)}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                    {canShowTrend && (
                      <TrendToggleButton
                        active={showTrend}
                        onToggle={() => setShowTrend((v) => !v)}
                        ariaLabel={t('workout.drawerTrendAria')}
                      />
                    )}
                  </div>

                  {chartConfig && (
                    <div class="h-56 sm:h-64 w-full shrink-0 overflow-hidden border-b border-line pb-3">
                      {entered && (
                        <ChartCanvas
                          config={chartConfig}
                          className="h-full w-full"
                          ariaLabel={t('workout.drawerChartAria', { name: exName })}
                        />
                      )}
                    </div>
                  )}

                  <div class="space-y-1">
                    <h3 class="text-[11px] font-bold uppercase tracking-wide text-gray-400">{t('workout.drawerPrsTitle')}</h3>
                    <div class="divide-y divide-line border-y border-line text-xs">
                      <div class="flex items-center justify-between py-2.5">
                        <span class="text-gray-300">{t('workout.drawerBestWeight')}</span>
                        <span class="tabular-nums font-extrabold text-ink">{r1(hist.maxWeight)} kg</span>
                      </div>
                      <div class="flex items-center justify-between py-2.5">
                        <span class="text-gray-300" title={t('workout.drawerBest1rmTitle')}>{t('workout.drawerBest1rm')}</span>
                        <span class="tabular-nums font-extrabold text-positive">{r1(hist.maxE1rm)} kg</span>
                      </div>
                      {bestVolume != null && (
                        <div class="flex items-center justify-between py-2.5">
                          <span class="text-gray-300">{t('workout.drawerBestVol')}</span>
                          <span class="tabular-nums font-extrabold text-ink">{bestVolume.toLocaleString(getIntlLocale())} kg</span>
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
                <p class="text-xs text-gray-400 py-4">{t('workout.drawerEmpty')}</p>
              ) : (
                <div class="divide-y divide-line">
                  {recent.map((sess, idx) => (
                    <div key={`${sess.date}-${idx}`} class="py-2.5 space-y-1">
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-bold text-ink">{fmtDate(sess.date)}</span>
                        <span class="tabular-nums font-semibold text-accent-text">{t('workout.drawerMetric1rm')} {r1(sess.e1rm)} kg</span>
                      </div>
                      <p class="text-xs text-gray-300 tabular-nums">
                        {sess.sets.map((s) => `${s.kind && s.kind !== 'S' ? `${s.kind} ` : ''}${formatSetValue(s.w, s.r, isTimed, r1, { rL: s.rL, rR: s.rR })}`).join(' · ')}
                      </p>
                      {sess.note && <p class="text-[11px] text-positive">{t('workout.drawerNotePrefix', { note: sess.note })}</p>}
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
                  <p class="text-[11px] font-bold uppercase tracking-wide text-gray-400">{t('workout.drawerFixedNoteTitle')}</p>
                  <p class="border-y border-line py-3 text-sm text-gray-200 whitespace-pre-wrap">{cleanNote}</p>
                </div>
              ) : (
                <p class="text-xs text-gray-400 py-2">
                  {t('workout.drawerNoFixedNote')}
                </p>
              )}
              {onEditFixedNote && (
                <button type="button" class="btn min-h-[44px] text-xs" onClick={onEditFixedNote}>
                  {cleanNote ? t('workout.drawerEditFixedNote') : t('workout.drawerAddFixedNote')}
                </button>
              )}
            </div>
          )}
        </div>

        {actionLabel && onAction && (
          <div class="border-t border-line p-4 sm:px-5 sheet-safe-pb">
            <button type="button" class="btn-primary min-h-[44px] w-full" onClick={onAction}>
              {actionLabel}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
