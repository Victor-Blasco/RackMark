import { t } from '../../i18n';
import type { PhaseAnalyticsModel } from '../../store/phaseSelectors';
import { r1 } from '../../ui/shared';

interface PhaseKpiRowProps {
  /** Modelo calculado de la fase seleccionada. */
  vm: PhaseAnalyticsModel;
}

/**
 * Fila de 4 KPIs neutros de la etapa (peso/cintura, constancia, volumen semanal y fuerza) más básicos.
 */
export function PhaseKpiRow({ vm }: PhaseKpiRowProps) {
  const maxBar = Math.max(1, ...vm.weeklyBars);
  const strColor = vm.avgStrengthPct == null
    ? 'text-white'
    : vm.avgStrengthPct > 1
      ? 'text-emerald-300'
      : vm.avgStrengthPct < -2
        ? 'text-rose-300'
        : 'text-white';
  const strSign = vm.avgStrengthPct != null && vm.avgStrengthPct > 0 ? '+' : vm.avgStrengthPct != null && vm.avgStrengthPct < 0 ? '−' : '';

  return (
    <div class="grid grid-cols-2 gap-4 lg:grid-cols-4 py-1">
      <div>
        <span class="block text-xs text-gray-400">{t('plan.kpiWeightWaist')}</span>
        <span class="tabular-nums text-xl font-extrabold text-white">{vm.weightDeltaLabel}</span>
        <span class="block text-xs text-blue-300 tabular-nums">{vm.weightSubLabel}</span>
      </div>
      <div>
        <span class="block text-xs text-gray-400">{t('plan.kpiConsistency', { n: vm.sessionsCount })}</span>
        <span class="tabular-nums text-xl font-extrabold text-white">{vm.daysPerWeekLabel}</span>
        <div class="mt-1.5 h-1 w-24 rounded-full bg-white/10 overflow-hidden">
          <div class="h-full rounded-full bg-electricBlue" style={{ width: `${vm.adherencePct}%` }} />
        </div>
      </div>
      <div>
        <span class="block text-xs text-gray-400">{t('plan.kpiWeeklyVolume')}</span>
        <span class="tabular-nums text-xl font-extrabold text-white">{vm.avgWeeklySetsLabel}</span>
        <div class="mt-1.5 flex items-end gap-1 h-3.5" aria-hidden="true">
          {vm.weeklyBars.map((b, i) => (
            <span key={i} class="w-2 rounded-sm bg-electricBlue/70" style={{ height: `${Math.max(4, Math.round((b / maxBar) * 14))}px` }} />
          ))}
        </div>
      </div>
      <div>
        <span class="block text-xs text-gray-400">{t('plan.kpiPhaseStrength')}</span>
        <span class={`tabular-nums text-xl font-extrabold ${strColor}`}>
          {vm.avgStrengthPct == null ? '—' : `${strSign}${r1(Math.abs(vm.avgStrengthPct))} %`}
        </span>
        <span class="block text-xs text-gray-400 tabular-nums">
          {vm.avgStrengthPct == null ? t('plan.requiresTwoSessions') : t('plan.phaseLiftSummary', { up: vm.upCount, stable: vm.stableCount })}
        </span>
      </div>
    </div>
  );
}
