import { t, tDayName } from '../../i18n';
import type { buildHomeViewModel } from '../../store/homeSelectors';
import type { RangeKey } from '../../store/types';
import { fmtDate, r1, short } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { ProgressRing } from '../common/ProgressRing';
import { RangePicker } from '../common/RangePicker';
import { ViewHeader } from '../common/ViewHeader';

interface HomeHeroStripProps {
  /** Modelo derivado de `buildHomeViewModel` con KPIs y última sesión. */
  vm: ReturnType<typeof buildHomeViewModel>;
  /** Fechas personalizadas actuales para el filtro `home`. */
  customRange?: { from?: string; to?: string };
  /** Indica si existe un entrenamiento en vivo en curso para mostrar `Continuar entreno`. */
  hasActiveWorkout?: boolean;
  /** Inicia el entreno en vivo. */
  onStartWorkout: () => void;
  /** Navega a `Registrar hecho`. */
  onGoLog: () => void;
  /** Abre el detalle de la última sesión registrada. */
  onInspectLastSession?: () => void;
  /** Navega a `Cuerpo` enfocando la métrica elegida (`weight` o `muscle`). */
  onOpenBodyMetric?: (metric: 'weight' | 'muscle') => void;
  /** Abre el modal rápido para registrar sueño y pasos. */
  onOpenWellbeing?: () => void;
  /** Cambia el periodo de análisis. */
  onSelectRange: (key: RangeKey) => void;
  /** Actualiza la fecha inicial personalizada. */
  onChangeFrom: (val: string) => void;
  /** Actualiza la fecha final personalizada. */
  onChangeTo: (val: string) => void;
}

/**
 * Cabecera de `Resumen` con última sesión, accesos directos, 4 KPIs y filtro temporal.
 */
export function HomeHeroStrip({
  vm,
  customRange,
  hasActiveWorkout = false,
  onStartWorkout,
  onGoLog,
  onInspectLastSession,
  onOpenBodyMetric,
  onOpenWellbeing,
  onSelectRange,
  onChangeFrom,
  onChangeTo,
}: HomeHeroStripProps) {
  const { lastS, hasFilter, bounds, nextRoutine, trainingStatus, sessionsThisWeek, targetDaysPerWeek, phase, lastDayHex, lastBadge, mWeight, wDelta, wDeltaCls, mBf, bfDelta, mMuscle, mWaist, fourthMetric } = vm;
  const activitySummary = t('home.thisWeek', { done: sessionsThisWeek, target: targetDaysPerWeek });
  const nextDayLabel = nextRoutine ? tDayName(nextRoutine) : undefined;
  const startLabel = hasActiveWorkout ? t('home.continueWorkout') : nextDayLabel ? t('home.startNamed', { day: nextDayLabel }) : t('nav.workoutShort');
  const statusNode = trainingStatus ? (
    <span class={`font-semibold ${trainingStatus.tone === 'emerald' ? 'text-positive' : trainingStatus.tone === 'neutral' ? 'text-gray-300' : 'text-accent-text'}`}>
      · {trainingStatus.label}
    </span>
  ) : null;

  return (
    <section data-tour="home-main" class="pb-5 border-b border-line space-y-4">
      <ViewHeader
        title={t('nav.home')}
        subtitle={hasFilter ? t('home.subtitleRange', { range: bounds.label }) : t('home.subtitle')}
        collapsibleMobileTitle
        mobileLeft={
          phase ? (
            <span class="text-xs font-medium text-ink-muted">
              {phase.name}
            </span>
          ) : undefined
        }
        right={
          <RangePicker
            active={bounds.key}
            custom={customRange}
            onSelectRange={onSelectRange}
            onChangeFrom={onChangeFrom}
            onChangeTo={onChangeTo}
          />
        }
      />

      <div class="flex flex-wrap items-center justify-between gap-3">
        {lastS && onInspectLastSession ? (
          <button
            type="button"
            aria-label={t('home.inspectLastSessionAria', { day: lastS.day ? tDayName(lastS.day) : t('home.sessionFallback'), date: fmtDate(lastS.date) })}
            onClick={onInspectLastSession}
            class="flex min-w-0 min-h-[44px] -m-1.5 items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          >
            <div
              class="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold tabular-nums text-ink"
              style={{ background: `${lastDayHex}1A`, borderColor: `${lastDayHex}4D` }}
            >
              <span class="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: lastDayHex }} aria-hidden="true" />
              {lastBadge}
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-400 tabular-nums">
                <span class="font-semibold uppercase tracking-wider">{t('home.lastWorkout')}</span>
                <span>· {fmtDate(lastS.date)}</span>
                {statusNode}
              </div>
              <div class="text-lg sm:text-xl font-extrabold text-ink">
                {lastS.day ? tDayName(lastS.day) : t('home.sessionFallback')}
              </div>
              {phase && (
                <p class="hidden lg:block text-xs sm:text-sm font-normal text-ink-muted">
                  {phase.name}
                </p>
              )}
            </div>
          </button>
        ) : (
          <div class="flex min-w-0 items-center gap-3">
            <div
              class="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold tabular-nums text-ink"
              style={{ background: `${lastDayHex}1A`, borderColor: `${lastDayHex}4D` }}
            >
              <span class="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: lastDayHex }} aria-hidden="true" />
              {lastBadge}
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-400 tabular-nums">
                <span class="font-semibold uppercase tracking-wider">{t('home.lastWorkout')}</span>
                <span>· {lastS ? fmtDate(lastS.date) : hasFilter ? t('home.noSessionsRange', { range: bounds.label }) : t('home.noSessions')}</span>
                {statusNode}
              </div>
              <div class="text-lg sm:text-xl font-extrabold text-ink">
                {lastS ? (lastS.day ? tDayName(lastS.day) : t('home.sessionFallback')) : '—'}
              </div>
              {phase && (
                <p class="hidden lg:block text-xs sm:text-sm font-normal text-ink-muted">
                  {phase.name}
                </p>
              )}
            </div>
          </div>
        )}
        <div class="flex flex-wrap items-center gap-3">
          <ProgressRing
            value={sessionsThisWeek}
            max={targetDaysPerWeek}
            label={`${sessionsThisWeek}/${targetDaysPerWeek}`}
            sublabel={t('home.daysUnit')}
            title={activitySummary}
            ariaLabel={t('home.weekRingAria', { done: sessionsThisWeek, target: targetDaysPerWeek })}
            tone={sessionsThisWeek >= targetDaysPerWeek ? 'emerald' : 'accent'}
            size={52}
            thickness={4}
          />
          <button type="button" class="btn-primary min-h-[44px] px-4 py-2 text-xs sm:text-sm" onClick={onStartWorkout}>
            <Icon name="play" className="h-3.5 w-3.5" /> {startLabel}
          </button>
          <button type="button" class="btn min-h-[44px] px-3 py-2 text-xs sm:text-sm" onClick={onGoLog}>
            <Icon name="edit" className="h-3.5 w-3.5" /> {t('nav.log')}
          </button>
        </div>
      </div>

      <div class="pt-3 border-t border-line space-y-4">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3 text-xs">
          {onOpenBodyMetric ? (
            <button
              type="button"
              aria-label={t('home.openBodyMetricAria', { metric: t('measure.weight') })}
              onClick={() => onOpenBodyMetric('weight')}
              class="min-w-0 min-h-[44px] -mx-2 -my-1 px-2 py-1 rounded-lg text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue transition-colors"
            >
              <span class="text-gray-400 block">{t('measure.weight')}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{mWeight.val != null ? `${r1(mWeight.val)} kg` : '—'}</span>
                {wDelta ? <span class={`whitespace-nowrap tabular-nums font-semibold ${wDeltaCls}`}>{wDelta}</span> : mWeight.date ? <span class="whitespace-nowrap tabular-nums text-gray-400">{short(mWeight.date)}</span> : null}
              </div>
            </button>
          ) : (
            <div class="min-w-0">
              <span class="text-gray-400 block">{t('measure.weight')}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{mWeight.val != null ? `${r1(mWeight.val)} kg` : '—'}</span>
                {wDelta ? <span class={`whitespace-nowrap tabular-nums font-semibold ${wDeltaCls}`}>{wDelta}</span> : mWeight.date ? <span class="whitespace-nowrap tabular-nums text-gray-400">{short(mWeight.date)}</span> : null}
              </div>
            </div>
          )}
          {onOpenBodyMetric ? (
            <button
              type="button"
              aria-label={t('home.openBodyMetricAria', { metric: t('measure.bf') })}
              onClick={() => onOpenBodyMetric('weight')}
              class="min-w-0 min-h-[44px] -mx-2 -my-1 px-2 py-1 rounded-lg text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue transition-colors"
            >
              <span class="text-gray-400 block">{t('measure.bf')}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{mBf.val != null ? `${r1(mBf.val)}%` : '—'}</span>
                {bfDelta ? <span class="whitespace-nowrap tabular-nums text-gray-400">{bfDelta}</span> : mBf.date ? <span class="whitespace-nowrap tabular-nums text-gray-400">{short(mBf.date)}</span> : null}
              </div>
            </button>
          ) : (
            <div class="min-w-0">
              <span class="text-gray-400 block">{t('measure.bf')}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{mBf.val != null ? `${r1(mBf.val)}%` : '—'}</span>
                {bfDelta ? <span class="whitespace-nowrap tabular-nums text-gray-400">{bfDelta}</span> : mBf.date ? <span class="whitespace-nowrap tabular-nums text-gray-400">{short(mBf.date)}</span> : null}
              </div>
            </div>
          )}
          {onOpenBodyMetric ? (
            <button
              type="button"
              aria-label={t('home.openBodyMetricAria', { metric: t('home.muscleWaist') })}
              onClick={() => onOpenBodyMetric('muscle')}
              class="min-w-0 min-h-[44px] -mx-2 -my-1 px-2 py-1 rounded-lg text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue transition-colors"
            >
              <span class="text-gray-400 block">{t('home.muscleWaist')}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{mMuscle.val != null ? `${r1(mMuscle.val)} kg` : '—'}</span>
                <span class="whitespace-nowrap tabular-nums text-sm font-semibold text-gray-300">/ {mWaist.val != null ? `${r1(mWaist.val)} cm` : '—'}</span>
              </div>
            </button>
          ) : (
            <div class="min-w-0">
              <span class="text-gray-400 block">{t('home.muscleWaist')}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{mMuscle.val != null ? `${r1(mMuscle.val)} kg` : '—'}</span>
                <span class="whitespace-nowrap tabular-nums text-sm font-semibold text-gray-300">/ {mWaist.val != null ? `${r1(mWaist.val)} cm` : '—'}</span>
              </div>
            </div>
          )}
          {onOpenWellbeing ? (
            <button
              type="button"
              title={t('home.logWellbeingTitle')}
              onClick={onOpenWellbeing}
              class="min-w-0 min-h-[44px] -mx-2 -my-1 px-2 py-1 rounded-lg text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue transition-colors"
            >
              <span class="text-gray-400 block truncate">{fourthMetric.lbl}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{fourthMetric.val}</span>
                {fourthMetric.sub && <span class="whitespace-nowrap tabular-nums text-xs sm:text-sm text-gray-300">{fourthMetric.sub}</span>}
              </div>
              <span class="sr-only"> · {t('home.logWellbeingTitle')}</span>
            </button>
          ) : (
            <div class="min-w-0">
              <span class="text-gray-400 block truncate">{fourthMetric.lbl}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-ink">{fourthMetric.val}</span>
                {fourthMetric.sub && <span class="whitespace-nowrap tabular-nums text-xs sm:text-sm text-gray-300">{fourthMetric.sub}</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
