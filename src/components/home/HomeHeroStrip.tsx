import type { buildHomeViewModel } from '../../store/homeSelectors';
import type { RangeKey } from '../../store/types';
import { fmtDate, r1, short } from '../../ui/shared';
import { Icon } from '../common/Icon';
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
  onOpenWellbeing,
  onSelectRange,
  onChangeFrom,
  onChangeTo,
}: HomeHeroStripProps) {
  const { lastS, hasFilter, bounds, nextRoutine, sessionsThisWeek, targetDaysPerWeek, phase, lastDayHex, lastBadge, mWeight, wDelta, wDeltaCls, mBf, bfDelta, mMuscle, mWaist, fourthMetric } = vm;
  const activitySummary = `Esta semana: ${sessionsThisWeek}/${targetDaysPerWeek} días`;
  const startLabel = hasActiveWorkout ? 'Continuar entreno' : nextRoutine ? `Iniciar ${nextRoutine}` : 'Iniciar entreno';

  return (
    <section data-tour="home-main" class="pb-5 border-b border-white/10 space-y-4">
      <ViewHeader
        title="Resumen"
        subtitle={hasFilter ? `Evolución y métricas (${bounds.label}).` : 'Evolución y métricas recientes.'}
        collapsibleMobileTitle
        mobileLeft={
          <span class="text-xs font-medium text-gray-400 tabular-nums">
            {activitySummary}{phase ? ` · ${phase.name}` : ''}
          </span>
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
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold tabular-nums text-white"
            style={{ background: `${lastDayHex}1A`, borderColor: `${lastDayHex}4D` }}
          >
            <span class="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: lastDayHex }} aria-hidden="true" />
            {lastBadge}
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-400 tabular-nums">
              <span class="font-semibold uppercase tracking-wider">Último entreno</span>
              <span>· {lastS ? fmtDate(lastS.date) : `Sin sesiones${hasFilter ? ` (${bounds.label})` : ''}`}</span>
              {nextRoutine && (
                <span class="font-semibold text-emerald-300">· Hoy te toca: {nextRoutine}</span>
              )}
            </div>
            <div class="text-lg sm:text-xl font-extrabold text-white">
              {lastS ? (lastS.day ?? 'Sesión') : '—'}
            </div>
            <p class="hidden lg:block text-xs sm:text-sm font-normal text-gray-400 tabular-nums">
              {activitySummary}{phase ? ` · ${phase.name}` : ''}
            </p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="btn-primary min-h-[44px] px-4 py-2 text-xs sm:text-sm" onClick={onStartWorkout}>
            <Icon name="play" className="h-3.5 w-3.5" /> {startLabel}
          </button>
          <button type="button" class="btn min-h-[44px] px-3 py-2 text-xs sm:text-sm" onClick={onGoLog}>
            <Icon name="edit" className="h-3.5 w-3.5" /> Registrar hecho
          </button>
        </div>
      </div>

      <div class="pt-3 border-t border-white/10 space-y-4">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3 text-xs">
          <div class="min-w-0">
            <span class="text-gray-400 block">Peso</span>
            <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
              <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-white">{mWeight.val != null ? `${r1(mWeight.val)} kg` : '—'}</span>
              {wDelta ? <span class={`whitespace-nowrap tabular-nums font-semibold ${wDeltaCls}`}>{wDelta}</span> : mWeight.date ? <span class="whitespace-nowrap tabular-nums text-gray-400">{short(mWeight.date)}</span> : null}
            </div>
          </div>
          <div class="min-w-0">
            <span class="text-gray-400 block">% Grasa</span>
            <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
              <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-white">{mBf.val != null ? `${r1(mBf.val)}%` : '—'}</span>
              {bfDelta ? <span class="whitespace-nowrap tabular-nums text-gray-400">{bfDelta}</span> : mBf.date ? <span class="whitespace-nowrap tabular-nums text-gray-400">{short(mBf.date)}</span> : null}
            </div>
          </div>
          <div class="min-w-0">
            <span class="text-gray-400 block">Músculo / Cintura</span>
            <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
              <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-white">{mMuscle.val != null ? `${r1(mMuscle.val)} kg` : '—'}</span>
              <span class="whitespace-nowrap tabular-nums text-sm font-semibold text-gray-300">/ {mWaist.val != null ? `${r1(mWaist.val)} cm` : '—'}</span>
            </div>
          </div>
          {onOpenWellbeing ? (
            <button
              type="button"
              title="Registrar sueño y pasos"
              onClick={onOpenWellbeing}
              class="min-w-0 min-h-[44px] -mx-2 -my-1 px-2 py-1 rounded-lg text-left hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue transition-colors"
            >
              <span class="flex items-center justify-between gap-2 text-gray-400">
                <span class="truncate">{fourthMetric.lbl}</span>
                <span class="shrink-0 text-xs font-semibold text-blue-300">+ Sueño</span>
              </span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-white">{fourthMetric.val}</span>
                {fourthMetric.sub && <span class="whitespace-nowrap tabular-nums text-xs sm:text-sm text-gray-300">{fourthMetric.sub}</span>}
              </div>
              <span class="sr-only"> · Registrar sueño y pasos</span>
            </button>
          ) : (
            <div class="min-w-0">
              <span class="text-gray-400 block truncate">{fourthMetric.lbl}</span>
              <div class="mt-0.5 flex flex-wrap items-baseline gap-x-1">
                <span class="whitespace-nowrap tabular-nums text-base sm:text-lg font-extrabold text-white">{fourthMetric.val}</span>
                {fourthMetric.sub && <span class="whitespace-nowrap tabular-nums text-xs sm:text-sm text-gray-300">{fourthMetric.sub}</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
