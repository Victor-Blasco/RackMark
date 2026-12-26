import { t } from '../../i18n';
import type { NutritionResult } from '../../lib/nutrition';
import { r1 } from '../../ui/shared';
import { SegmentedControl } from '../common/SegmentedControl';
import { MacroFinePhaseSelector } from './MacroPhaseSelectors';
import { NutritionMetabolicDetails, PerMealMacrosCard } from './MacroResultsPanel';

const MEAL_OPTIONS = ['2', '3', '4', '5', '6'].map((id) => ({ id, label: id }));

const clampStep = (raw: string, min: number, max: number, fallback: number): number => {
  const n = parseFloat(raw);
  const base = Number.isFinite(n) ? n : fallback;
  return Math.round(Math.max(min, Math.min(max, base)) * 10) / 10;
};

interface MacroAdvancedSectionProps {
  /** Porcentaje de grasa editado o de referencia. */
  cBodyBf: string;
  /** Factor de actividad seleccionado. */
  cAct: string;
  /** Ajuste calórico seleccionado (`delta`). */
  cGoal: string;
  /** Gramos de proteína por kg seleccionados. */
  cProtein: string;
  /** Gramos de grasa por kg seleccionados. */
  cFat: string;
  /** Número de comidas diario seleccionado. */
  cMeals: string;
  /** Masa libre de grasa estimada en kg. */
  ffm: number;
  /** Resultado completo calculado con Katch-McArdle. */
  nutrition: NutritionResult;
  /** Actualiza campos avanzados del planificador nutricional. */
  onUpdateField: (field: 'bodyBf' | 'goal' | 'protein' | 'fat' | 'meals', val: string) => void;
}

/**
 * Opciones avanzadas del planificador nutricional: % grasa, ritmo exacto, g/kg, comidas y TMB/TDEE.
 */
export function MacroAdvancedSection({
  cBodyBf,
  cAct,
  cGoal,
  cProtein,
  cFat,
  cMeals,
  ffm,
  nutrition,
  onUpdateField,
}: MacroAdvancedSectionProps) {
  const macroSliders = [
    { id: 'nuProtein', field: 'protein' as const, label: t('calc.protein'), hint: t('calc.proteinHint'), min: 1.0, max: 2.2, fallback: 2.2 },
    { id: 'nuFat', field: 'fat' as const, label: t('calc.fat'), hint: t('calc.fatHint'), min: 0.6, max: 1.5, fallback: 1.0 },
  ];

  return (
    <div class="space-y-4 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
      <label class="block">
        <span class="lbl">{t('calc.estBf')}</span>
        <input
          class="inp tabular-nums font-medium"
          inputMode="decimal"
          enterKeyHint="done"
          value={cBodyBf}
          aria-label={t('calc.estBfAria')}
          onInput={(e) => onUpdateField('bodyBf', e.currentTarget.value)}
        />
        <span class="mt-1 block text-[11px] text-gray-400">{t('calc.estBfHint')}</span>
      </label>

      <MacroFinePhaseSelector cGoal={cGoal} onUpdateField={onUpdateField} />

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {macroSliders.map((s) => {
          const val = clampStep(s.field === 'protein' ? cProtein : cFat, s.min, s.max, s.fallback);
          return (
            <label key={s.id} for={s.id} class="block space-y-1.5">
              <div class="flex items-baseline justify-between gap-2">
                <span class="lbl mb-0">{s.label}</span>
                <span class="tabular-nums text-sm font-extrabold text-white">{r1(val)} g/kg</span>
              </div>
              <div class="flex min-h-[44px] items-center">
                <input
                  id={s.id}
                  type="range"
                  min={s.min.toFixed(1)}
                  max={s.max.toFixed(1)}
                  step="0.1"
                  value={val.toFixed(1)}
                  aria-label={t('calc.macroAria', { label: s.label })}
                  aria-valuetext={t('calc.macroValueText', { val: r1(val) })}
                  class="w-full h-2 cursor-pointer accent-electricBlue rounded-lg touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onInput={(e) => onUpdateField(s.field, e.currentTarget.value)}
                />
              </div>
              <div class="flex justify-between text-[11px] text-gray-400 tabular-nums" aria-hidden="true">
                <span>{r1(s.min)} g/kg</span>
                <span>{s.hint}</span>
                <span>{r1(s.max)} g/kg</span>
              </div>
            </label>
          );
        })}
      </div>

      <input type="hidden" id="nuMeals" value={cMeals} />
      <div class="space-y-2">
        <span class="lbl">{t('calc.mealSplit')}</span>
        <SegmentedControl
          role="radiogroup"
          options={MEAL_OPTIONS}
          value={cMeals}
          ariaLabel={t('calc.mealCountAria')}
          className="inline-flex rounded-xl border border-white/10 bg-gray-900/70 p-1"
          buttonClassName="min-h-[44px] min-w-[44px] px-3.5 sm:px-4 text-sm font-bold"
          onChange={(val) => onUpdateField('meals', val)}
        />
      </div>

      <PerMealMacrosCard nutrition={nutrition} />

      <NutritionMetabolicDetails nutrition={nutrition} cAct={cAct} ffm={ffm} />
    </div>
  );
}
