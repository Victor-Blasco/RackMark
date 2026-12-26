import type { ChartConfiguration } from 'chart.js';
import { useEffect, useState } from 'preact/hooks';
import { getIntlLocale, t, tPlural } from '../../i18n';
import { describeStatus, formatWorkSetsText, type ExStats } from '../../lib/analysis';
import { formatRoutineTargetBadge } from '../../lib/routineTarget';
import type { AiEntry } from '../../types';
import { fmtDate, r1, short } from '../../ui/shared';
import { ChartCanvas } from '../common/ChartCanvas';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { StatusInline } from '../common/StatusBadge';
import { TrendToggleButton } from '../common/TrendToggleButton';

interface DayExerciseDetailProps {
  /** Estadísticas del ejercicio seleccionado. */
  exercise: ExStats;
  /** Consejo IA vigente (si existe y no hay filtro temporal activo). */
  aiAdvice?: AiEntry;
  /** Nota biomecánica permanente guardada por el usuario. */
  userNote: string;
  /** Fecha de emisión del informe IA (para etiquetar la prescripción). */
  aiDate?: string;
  /** Identificador DOM del `<canvas>` de gráfica. */
  canvasId: string;
  /** Máximo de sesiones recientes mostradas en la lista inferior. */
  historyLimit: number;
  /** Etiqueta del periodo temporal activo. */
  rangeLabel: string;
  /** Configuración Chart.js ya construida para este ejercicio. */
  chartConfig: ChartConfiguration | null;
  /** Si el modo enfoque tendencia está activo en la gráfica. */
  showTrend?: boolean;
  /** Si hay suficientes sesiones para calcular la recta de tendencia. */
  canShowTrend?: boolean;
  /** Alterna el modo tendencia. */
  onToggleTrend?: () => void;
  /** Indica si se muestra embebido dentro del acordeón móvil (`true`) o en tarjeta derecha (`false`). */
  embedded?: boolean;
  /** Inicia el entrenamiento en vivo de la rutina asociada. */
  onStartWorkout: () => void;
  /** Abre el modal de nota permanente para este ejercicio. */
  onEditNote: () => void;
}

/** Panel maestro-detalle de un ejercicio concreto dentro de una rutina. */
export function DayExerciseDetail(props: DayExerciseDetailProps) {
  const { exercise: e, aiAdvice, userNote, aiDate, canvasId, historyLimit, rangeLabel, chartConfig, showTrend = false, canShowTrend = false, onToggleTrend, embedded = false, onStartWorkout, onEditNote } = props;
  const [infoOpen, setInfoOpen] = useState(false);
  const [chartReady, setChartReady] = useState(() => {
    if (!embedded || typeof window === 'undefined') return true;
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  });
  useEffect(() => { setInfoOpen(false); }, [e.name]);
  useEffect(() => {
    if (!embedded || chartReady || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => setChartReady(true), 210);
    return () => window.clearTimeout(timer);
  }, [embedded, chartReady]);
  const aiBiomech = aiAdvice?.biomech?.trim() ?? '';
  const recent = [...e.sessions].reverse().slice(0, historyLimit);
  const hasAnyTelemetry = recent.some((x) => x.avgHr != null || x.durMin != null);
  const prescLabel = aiAdvice?.prescription && aiDate ? t('day.prescNextAi', { date: short(aiDate) }) : t('day.prescNext');
  const maxVol = e.n ? Math.round(Math.max(...e.sessions.map((s) => s.volume))) : 0;
  const kpis = [
    { lbl: t('day.kpiMaxWeight'), val: e.n ? `${r1(e.maxWeight)} kg` : '—', cls: 'text-white' },
    { lbl: t('day.kpiMaxVolDay'), val: e.n ? `${maxVol.toLocaleString(getIntlLocale())} kg` : '—', cls: 'text-white' },
    { lbl: t('day.kpiAvgHr'), val: e.avgHr ? `${e.avgHr} ${t('common.bpm')}` : '—', cls: 'text-cyan-300' },
  ];

  return (
    <div class={embedded ? 'border-t border-white/10 bg-embedDark p-4 space-y-4' : 'rounded-2xl border border-white/10 bg-cardDark p-4 sm:p-5 space-y-5'}>
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          {!embedded && <h2 class="text-lg font-extrabold text-white">{e.name}</h2>}
          <div class={`flex flex-wrap items-center gap-x-2 gap-y-1 ${embedded ? '' : 'mt-1'}`}>
            <StatusInline stats={e} aiStatus={aiAdvice?.status} />
            <button
              type="button"
              aria-expanded={infoOpen ? 'true' : 'false'}
              aria-controls={`status-info-${canvasId}`}
              aria-label={t('day.statusInfoAria')}
              title={t('day.statusInfoAria')}
              class={`inline-flex h-11 w-11 sm:h-7 sm:w-7 -my-2 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${infoOpen ? 'bg-white/10 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
              onClick={() => setInfoOpen((v) => !v)}
            >
              <Icon name="info" className="h-4 w-4" />
            </button>
            <span class="text-xs text-gray-400 tabular-nums">{t('workout.targetLabel', { target: e.target ? formatRoutineTargetBadge(e.target) : '—' })} · {tPlural('day.sessions', e.n)}</span>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="btn-sm btn-accent" onClick={onStartWorkout}>{t('day.trainToday')}</button>
          <button type="button" class="btn-sm" onClick={onEditNote}><Icon name="note" className="h-3.5 w-3.5" /> {t('day.myNotes')}</button>
        </div>
      </div>

      <Collapsible open={infoOpen} keepMounted>
        <p id={`status-info-${canvasId}`} class="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-gray-300 leading-relaxed">
          {describeStatus(e, aiAdvice?.status)}
        </p>
      </Collapsible>

      <div class="border-l-2 border-emeraldGreen pl-3.5 py-0.5">
        <p class="text-xs font-semibold uppercase tracking-wider text-emerald-400">{prescLabel}</p>
        <p class="mt-1 text-sm sm:text-[15px] text-gray-100 leading-relaxed">{aiAdvice?.prescription ?? e.prescription}</p>
      </div>

      <div class="grid grid-cols-3 gap-3 border-y border-white/5 py-3">
        {kpis.map((k) => (
          <div key={k.lbl}>
            <span class="block text-xs text-gray-400">{k.lbl}</span>
            <span class={`mt-0.5 block text-base sm:text-lg font-bold tabular-nums ${k.cls}`}>{k.val}</span>
          </div>
        ))}
      </div>

      <div class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs font-semibold text-gray-400">{t('day.progressionHint')}</p>
          {canShowTrend && onToggleTrend && (
            <TrendToggleButton
              active={showTrend}
              onToggle={onToggleTrend}
              ariaLabel={t('day.trendAria', { name: e.name })}
            />
          )}
        </div>
        {chartConfig
          ? <div class="chart-box">{chartReady && <ChartCanvas id={canvasId} config={chartConfig} />}</div>
          : <p class="py-8 text-center text-sm text-gray-400">{t('day.noRecordsRange', { range: rangeLabel })}</p>}
      </div>

      {e.last?.note && (
        <p class="flex items-start gap-2 text-xs sm:text-sm text-amberGold">
          <Icon name="note" className="h-4 w-4 mt-0.5" />
          <span>{t('day.lastSessionNote', { note: e.last.note })}</span>
        </p>
      )}
      {userNote && (
        <p class="text-xs sm:text-sm text-gray-200 leading-relaxed"><span class="font-semibold text-white">{t('day.myNotes')}:</span> {userNote}</p>
      )}
      {aiBiomech && aiBiomech !== userNote && (
        <p class="text-xs sm:text-sm text-gray-300 leading-relaxed"><span class="font-semibold text-gray-200">{t('day.techTip')}</span> {aiBiomech}</p>
      )}

      {recent.length > 0 && (
        <div class="space-y-2 pt-2 border-t border-white/10">
          <p class="text-xs font-semibold uppercase tracking-wider text-gray-400">{t('day.recentSessions')}</p>
          <div class="divide-y divide-white/10">
            {recent.map((x) => {
              const hasTel = x.avgHr != null || x.durMin != null;
              return (
                <div
                  key={`${x.date}-${x.sets.length}`}
                  class={`grid items-center gap-x-3 gap-y-1 py-2.5 text-sm ${hasAnyTelemetry ? 'grid-cols-[5.5rem_1fr] sm:grid-cols-[6rem_1fr_9.5rem]' : 'grid-cols-[5.5rem_1fr] sm:grid-cols-[6rem_1fr]'}`}
                >
                  <span class="font-medium text-gray-300 tabular-nums">{fmtDate(x.date)}</span>
                  <span class="font-semibold text-gray-100 tabular-nums">{formatWorkSetsText(x.sets)}</span>
                  {hasAnyTelemetry && (
                    <span class={`col-span-2 sm:col-span-1 text-[13px] text-gray-400 tabular-nums sm:text-right ${hasTel ? '' : 'hidden sm:block'}`}>
                      {x.avgHr ? <span class="text-cyan-300">{Math.round(x.avgHr)}{x.maxHr ? `/${Math.round(x.maxHr)}` : ''} {t('common.bpm')}</span> : null}
                      {x.avgHr && x.durMin ? ' · ' : ''}
                      {x.durMin ? `${Math.round(x.durMin)}m` : ''}
                      {!hasTel && <span class="text-gray-400/60" aria-hidden="true">—</span>}
                    </span>
                  )}
                  {x.note && <span class="col-span-full text-xs text-amberGold">{x.note}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
