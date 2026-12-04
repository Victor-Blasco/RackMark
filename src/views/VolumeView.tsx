import { useEffect, useRef } from 'preact/hooks';
import { AiInsightBanner, NoDataCard } from '../components/common/AiInsightBanner';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { RangePicker } from '../components/common/RangePicker';
import { ViewHeader } from '../components/common/ViewHeader';
import { useAppStore } from '../store/appStore';
import { buildVolumeViewModel } from '../store/volumeSelectors';
import { r1, short, type State } from '../ui/shared';

interface VolumeViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

const MUSCLE_BTN_BASE =
  'inline-flex min-h-[44px] sm:min-h-0 items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

function cellColor(v: number, isCurrentWeek: boolean, min: number, max: number): string {
  if (v === 0) return 'text-gray-400';
  if (v < min) return isCurrentWeek ? 'text-gray-300' : 'text-coralRed';
  if (v <= max) return 'text-emeraldGreen';
  return 'text-amberGold';
}

/**
 * Vista `Volumen semanal`: series efectivas por músculo y tendencia histórica.
 */
export function VolumeView({ state: propState }: VolumeViewProps) {
  const { state: storeState, plan, analytics, setTab } = useAppStore();
  const state = propState ?? storeState;
  const vm = buildVolumeViewModel(state);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
  }, [vm.weeks.length, vm.bounds.key, vm.bounds.from, vm.bounds.to]);

  return (
    <div class="space-y-5">
      <ViewHeader
        title="Volumen semanal"
        subtitle={`Series efectivas por grupo muscular · ${vm.weeks.length} ${vm.weeks.length === 1 ? 'semana' : 'semanas'} (${vm.bounds.label}).`}
        right={
          <RangePicker
            active={vm.bounds.key}
            custom={state.customRanges?.volume}
            onSelectRange={(key) => plan.setRange('volume', key)}
            onChangeFrom={(val) => plan.setCustomRangeDate('volume', 'from', val)}
            onChangeTo={(val) => plan.setCustomRangeDate('volume', 'to', val)}
          />
        }
      />

      {!vm.hasStrength && <NoDataCard onGoLog={() => plan.openLog()} onImportData={() => setTab('data')} />}

      <AiInsightBanner
        state={state}
        pattern={/rendimiento|fuerza|sobrecarga|ppl|volumen/i}
        aside={
          <div class="grid grid-cols-2 gap-4">
            <div>
              <span class="block text-xs text-gray-400">Rango óptimo</span>
              <span class="tabular-nums text-xl font-extrabold text-white">
                {vm.range.min}–{vm.range.max}
              </span>
              <span class="block text-xs text-gray-400">
                {vm.range.isLightPlan ? 'series/sem (plan ligero)' : 'series/sem por músculo'}
              </span>
            </div>
            <div>
              <span class="block text-xs text-gray-400">Periodo</span>
              <span class="tabular-nums text-xl font-extrabold text-white">{vm.weeks.length}</span>
              <span class="block text-xs text-gray-400">semanas ({vm.bounds.label})</span>
            </div>
            {vm.summaryText && (
              <p class="col-span-2 text-xs text-gray-300 leading-relaxed">{vm.summaryText}</p>
            )}
          </div>
        }
      />

      <div class="pb-5 border-b border-white/10 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-bold text-white">Series efectivas por músculo y semana</h2>
          <button
            type="button"
            class="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-300 hover:bg-electricBlue/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => analytics.openSessionsFromVolume()}
          >
            Ver sesiones →
          </button>
        </div>
        <p class="mb-2 text-xs text-gray-400">
          Principal = 1 · Apoyo = 0,5. <span class="text-coralRed">&lt;{vm.range.min}↓ bajo</span> ·{' '}
          <span class="text-emeraldGreen">{vm.range.min}–{vm.range.max} óptimo</span> · <span class="text-amberGold">&gt;{vm.range.max}↑ alto</span>
          {vm.range.isLightPlan && ' (plan ligero)'}. Toca un músculo para ver su tendencia o una semana para ver sus sesiones.
          {vm.weeks.length > 5 && ` · Desliza para ver las ${vm.weeks.length} semanas.`}
        </p>
        {vm.weeks.length > 0 ? (
          <div
            ref={scrollRef}
            tabIndex={0}
            role="region"
            aria-label="Series efectivas por músculo y semana"
            class="relative overflow-x-auto scroll-fade-right pr-4 pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue rounded-lg"
          >
            <table class="w-full text-center text-xs sm:text-sm border-separate border-spacing-0">
              <caption class="sr-only">Series efectivas por músculo y semana</caption>
              <thead class="text-xs text-gray-400">
                <tr>
                  <th scope="col" class="sticky left-0 z-10 bg-bgDark py-2 pr-3 text-left whitespace-nowrap border-r border-white/10 shadow-[8px_0_12px_-6px_rgb(var(--c-bg))]">
                    Músculo
                  </th>
                  {vm.weeks.map((w) => (
                    <th key={w} scope="col" class="min-w-[3.5rem] sm:min-w-[3.75rem] px-1.5 py-1 tabular-nums font-medium whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`${short(w)}${w === vm.curWeek ? ' (en curso)' : ''} · Ver sesiones de esta semana`}
                        title={`Ver sesiones de la semana del ${short(w)}`}
                        class="w-full min-h-[44px] sm:min-h-[34px] rounded-lg px-1.5 py-1 text-center hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                        onClick={() => analytics.openSessionsFromVolume(w)}
                      >
                        <span class="underline decoration-white/20 underline-offset-2">{short(w)}</span>
                        {w === vm.curWeek && <span class="block text-[10px] font-semibold text-blue-300">En curso</span>}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vm.muscles.map((m) => {
                  const active = m === vm.sel;
                  const activeCls = active
                    ? 'border-electricBlue bg-electricBlue/15 text-blue-300'
                    : 'border-white/10 bg-white/[0.03] text-gray-200 hover:border-white/25 hover:text-white';
                  return (
                    <tr key={m}>
                      <th scope="row" class="sticky left-0 z-10 bg-bgDark py-2 pr-3 text-left font-normal whitespace-nowrap border-t border-gray-800 border-r border-r-white/10 shadow-[8px_0_12px_-6px_rgb(var(--c-bg))]">
                        <button
                          type="button"
                          aria-pressed={active ? 'true' : 'false'}
                          class={`${MUSCLE_BTN_BASE} ${activeCls}`}
                          onClick={() => analytics.selectMuscle(m)}
                        >
                          {m}
                        </button>
                      </th>
                      {vm.weeks.map((w) => {
                        const v = vm.vol.get(m)?.get(w) ?? 0;
                        const isCurrentWeek = w === vm.curWeek;
                        return (
                          <td key={w} class={`border-t border-gray-800 min-w-[3.5rem] sm:min-w-[3.75rem] px-2.5 tabular-nums font-bold whitespace-nowrap ${cellColor(v, isCurrentWeek, vm.range.min, vm.range.max)}`}>
                            {v ? (
                              <>
                                {r1(v)}
                                {!isCurrentWeek && v < vm.range.min && (
                                  <>
                                    <span class="sr-only"> (bajo)</span>
                                    <span aria-hidden="true">↓</span>
                                  </>
                                )}
                                {v > vm.range.max && (
                                  <>
                                    <span class="sr-only"> (alto)</span>
                                    <span aria-hidden="true">↑</span>
                                  </>
                                )}
                              </>
                            ) : (
                              '·'
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div class="rounded-xl border border-dashed border-white/10 min-h-[140px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
            <p class="text-sm font-semibold text-gray-300">Sin series registradas en {vm.bounds.label}</p>
            <p class="text-xs text-gray-400">Registra un entreno para ver el volumen efectivo por músculo y semana.</p>
          </div>
        )}
      </div>

      <div class="space-y-2">
        <h2 class="mb-2 font-bold text-white">Tendencia · {vm.sel}</h2>
        {vm.hasStrength && vm.weeks.length > 0 ? (
          <div class="chart-box"><ChartCanvas id="c-vol" config={vm.volChartCfg} /></div>
        ) : (
          <div class="rounded-xl border border-dashed border-white/10 min-h-[140px] flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
            <p class="text-sm font-semibold text-gray-300">Sin datos de tendencia para {vm.sel}</p>
            <p class="text-xs text-gray-400">Cuando registres sesiones verás aquí la evolución semanal.</p>
          </div>
        )}
      </div>
    </div>
  );
}
