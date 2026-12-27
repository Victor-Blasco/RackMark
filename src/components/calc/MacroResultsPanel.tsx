import { getLocale, t } from '../../i18n';
import type { NutritionResult } from '../../lib/nutrition';
import { r1 } from '../../ui/shared';
import { CopyButton } from '../common/CopyButton';

function deltaBadgeClass(deltaNum: number): string {
  if (deltaNum === 0) return 'bg-white/5 text-gray-300';
  if (deltaNum > 0) return 'bg-emeraldGreen/15 text-emerald-300';
  return 'bg-amberGold/15 text-amberGold';
}

interface CalorieSummaryCardProps {
  /** Resultado completo calculado con Katch-McArdle. */
  nutrition: NutritionResult;
  /** Ajuste numérico en kcal/día. */
  deltaNum: number;
  /** Signo `+` cuando el ajuste es positivo. */
  deltaSign: string;
  /** Proyección semanal de variación de peso formateada. */
  projectionText: string;
}

/**
 * Tarjeta protagonista con las calorías diarias recomendadas para el objetivo elegido.
 */
export function CalorieSummaryCard({ nutrition, deltaNum, deltaSign, projectionText }: CalorieSummaryCardProps) {
  const buildCopyText = () =>
    [
      `${nutrition.target} kcal/día (${deltaSign}${deltaNum} kcal · ${projectionText})`,
      `${t('calc.proteinPerKg', { val: r1(nutrition.proteinPerKg) })}: ${nutrition.proteinG} g (${nutrition.proteinPct}%)`,
      `${t('calc.fatPerKg', { val: r1(nutrition.fatPerKg) })}: ${nutrition.fatG} g (${nutrition.fatPct}%)`,
      `${t('calc.carbs')}: ${nutrition.carbsG} g (${nutrition.carbsPct}%)`,
    ].join('\n');

  return (
    <div id="nuOut">
      <div class="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span class="block text-xs text-gray-400">{t('calc.targetLabel')}</span>
            <span class="tabular-nums text-3xl font-extrabold text-electricBlue">
              {nutrition.target} <span class="text-base font-bold text-gray-300">kcal</span>
            </span>
          </div>
          <div class="flex items-start gap-2">
            <div class="text-right tabular-nums">
              <span class={`inline-flex rounded-full ${deltaBadgeClass(deltaNum)} px-2 py-1 text-xs font-bold`}>
                {t('calc.deltaKcalDay', { sign: deltaSign, n: deltaNum })}
              </span>
              <span class="mt-1 block text-xs text-gray-400">{t('calc.projectionEst', { text: projectionText })}</span>
            </div>
            <CopyButton getText={buildCopyText} ariaLabel={t('calc.copyMacrosAria')} />
          </div>
        </div>
      </div>
    </div>
  );
}

interface MacroDistributionPanelProps {
  /** Resultado completo calculado con Katch-McArdle. */
  nutrition: NutritionResult;
  /** Indica si proteína + grasa superan las calorías objetivo. */
  carbWarning: boolean;
}

/**
 * Desglose diario de proteína, grasas y carbohidratos.
 */
export function MacroDistributionPanel({ nutrition, carbWarning }: MacroDistributionPanelProps) {
  return (
    <div id="nuMacros">
      <div class="space-y-3 border-t border-white/10 pt-3">
        <div role="img" class="flex h-2 overflow-hidden rounded-full bg-white/5" aria-label={t('calc.macroDistAria')}>
          <span class="h-full bg-emeraldGreen" style={{ width: `${nutrition.proteinPct}%` }} />
          <span class="h-full bg-amberGold" style={{ width: `${nutrition.fatPct}%` }} />
          <span class="h-full bg-electricBlue" style={{ width: `${nutrition.carbsPct}%` }} />
        </div>
        <div class="grid grid-cols-3 divide-x divide-white/10 text-center">
          <div class="px-2">
            <span class="block text-[11px] tabular-nums text-gray-400">{t('calc.proteinPerKg', { val: r1(nutrition.proteinPerKg) })}</span>
            <span class="tabular-nums text-lg sm:text-xl font-extrabold text-emerald-300">{nutrition.proteinG} g</span>
          </div>
          <div class="px-2">
            <span class="block text-[11px] tabular-nums text-gray-400">{t('calc.fatPerKg', { val: r1(nutrition.fatPerKg) })}</span>
            <span class="tabular-nums text-lg sm:text-xl font-extrabold text-amberGold">{nutrition.fatG} g</span>
          </div>
          <div class="px-2">
            <span class="block text-[11px] text-gray-400">{t('calc.carbs')}</span>
            <span class="tabular-nums text-lg sm:text-xl font-extrabold text-blue-300">{nutrition.carbsG} g</span>
          </div>
        </div>
        <p class="text-center text-[11px] tabular-nums text-gray-400">
          {t('calc.macroPctLine', { p: nutrition.proteinPct, f: nutrition.fatPct, c: nutrition.carbsPct })}
        </p>
        {carbWarning && (
          <p class="mt-2 text-xs text-amberGold">
            {t('calc.carbWarning')}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Desglose por comida mostrado dentro de `Ajustes avanzados`.
 */
export function PerMealMacrosCard({ nutrition }: { nutrition: NutritionResult }) {
  return (
    <div class="grid grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 py-2 text-center">
      <div class="px-2">
        <span class="block text-[11px] text-gray-400">{t('calc.perMealProtein')}</span>
        <span class="tabular-nums text-lg sm:text-xl font-extrabold text-emerald-300">{nutrition.perMeal.proteinG} g</span>
      </div>
      <div class="px-2">
        <span class="block text-[11px] text-gray-400">{t('calc.perMealFat')}</span>
        <span class="tabular-nums text-lg sm:text-xl font-extrabold text-amberGold">{nutrition.perMeal.fatG} g</span>
      </div>
      <div class="px-2">
        <span class="block text-[11px] text-gray-400">{t('calc.perMealCarbs')}</span>
        <span class="tabular-nums text-lg sm:text-xl font-extrabold text-blue-300">{nutrition.perMeal.carbsG} g</span>
      </div>
    </div>
  );
}

interface NutritionMetabolicDetailsProps {
  /** Resultado completo calculado con Katch-McArdle. */
  nutrition: NutritionResult;
  /** Factor de actividad seleccionado. */
  cAct: string;
  /** Masa libre de grasa estimada en kg. */
  ffm: number;
}

/**
 * Detalle técnico de TMB, TDEE y factor de actividad dentro de `Ajustes avanzados`.
 */
export function NutritionMetabolicDetails({ nutrition, cAct, ffm }: NutritionMetabolicDetailsProps) {
  const rawAct = (parseFloat(cAct) || 1.55).toFixed(2);
  const actLabel = getLocale() === 'en' ? rawAct : rawAct.replace('.', ',');
  return (
    <div class="space-y-2 border-t border-white/10 pt-3">
      <div class="grid grid-cols-2 divide-x divide-white/10 text-center">
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('calc.bmrLabel')}</span>
          <span class="tabular-nums text-base sm:text-lg font-extrabold text-white">{nutrition.bmr} kcal</span>
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('calc.tdeeLabel')}</span>
          <span class="tabular-nums text-base sm:text-lg font-extrabold text-white">{nutrition.tdee} kcal</span>
        </div>
      </div>
      <p class="text-center text-[11px] tabular-nums text-gray-400">
        {t('calc.activityFfmLine', { act: actLabel, ffm: r1(ffm) })}
      </p>
    </div>
  );
}
