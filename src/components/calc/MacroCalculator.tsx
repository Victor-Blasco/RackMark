import type { NutritionResult } from '../../lib/nutrition';
import { r1 } from '../../ui/shared';
import { SegmentedControl } from '../common/SegmentedControl';
import { MacroPhaseSelectors } from './MacroPhaseSelectors';
import { CalorieSummaryCard, MacroDistributionPanel } from './MacroResultsPanel';

interface MacroCalculatorProps {
  /** Peso corporal de referencia en kg. */
  w: number;
  /** Porcentaje de grasa corporal de referencia. */
  bf: number;
  /** Masa libre de grasa estimada en kg. */
  ffm: number;
  /** Valor editable del simulador de peso corporal. */
  cBodyW: string;
  /** Valor editable del simulador de % grasa. */
  cBodyBf: string;
  /** Indica si el usuario está probando un peso o % grasa temporal. */
  hasBodyOverride: boolean;
  /** Indica si se están usando peso/grasa de ejemplo por falta de medidas. */
  usingSampleMeasures: boolean;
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
  /** Factor recomendado en base a sesiones y pasos recientes. */
  recommendedAct: number;
  /** Resultado completo calculado con Katch-McArdle. */
  nutrition: NutritionResult;
  /** Ajuste numérico en kcal/día. */
  deltaNum: number;
  /** Signo `+` cuando el ajuste es positivo. */
  deltaSign: string;
  /** Proyección semanal de variación de peso formateada. */
  projectionText: string;
  /** Indica si proteína + grasa superan las calorías objetivo. */
  carbWarning: boolean;
  /** Actualiza cualquier parámetro del planificador nutricional. */
  onUpdateField: (field: 'bodyW' | 'bodyBf' | 'act' | 'goal' | 'protein' | 'fat' | 'meals', val: string) => void;
  /** Restablece peso y % grasa a la última medición guardada. */
  onResetBody: () => void;
}

const MEAL_OPTIONS = ['2', '3', '4', '5', '6'].map((id) => ({ id, label: id }));

const MACRO_SLIDERS = [
  { id: 'nuProtein', field: 'protein' as const, label: 'Proteína', min: 1.0, max: 2.2, fallback: 2.2 },
  { id: 'nuFat', field: 'fat' as const, label: 'Grasas', min: 0.6, max: 1.5, fallback: 1.0 },
];

const clampStep = (raw: string, min: number, max: number, fallback: number): number => {
  const n = parseFloat(raw);
  const base = Number.isFinite(n) ? n : fallback;
  return Math.round(Math.max(min, Math.min(max, base)) * 10) / 10;
};

/**
 * Planificador calórico y reparto de macronutrientes basado en Katch-McArdle.
 */
export function MacroCalculator({
  w, bf, ffm, cBodyW, cBodyBf, hasBodyOverride, usingSampleMeasures,
  cAct, cGoal, cProtein, cFat, cMeals, recommendedAct, nutrition, deltaNum, deltaSign, projectionText, carbWarning, onUpdateField, onResetBody,
}: MacroCalculatorProps) {
  return (
    <div class="min-w-0 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="font-bold text-white">Planificador nutricional (<span class="tabular-nums">{r1(w)} kg · {r1(bf)}%</span> grasa)</h2>
          <p class={`text-xs mt-0.5 ${usingSampleMeasures && !hasBodyOverride ? 'text-amberGold' : 'text-gray-400'}`}>
            {hasBodyOverride
              ? `Simulación temporal · masa magra estimada ${r1(ffm)} kg`
              : usingSampleMeasures
                ? 'Valores de ejemplo: edita peso o % grasa abajo para simular.'
                : `Calculado con tu última medición (masa magra ${r1(ffm)} kg).`}
          </p>
        </div>
        {hasBodyOverride && (
          <button type="button" class="btn-sm text-xs" onClick={onResetBody}>Usar mi última medida</button>
        )}
      </div>

      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="lbl">Peso simulación (kg)</span>
          <input class="inp tabular-nums font-medium" inputMode="decimal" enterKeyHint="next" value={cBodyW} aria-label="Peso de simulación en kg" onInput={(e) => onUpdateField('bodyW', e.currentTarget.value)} />
        </label>
        <label class="block">
          <span class="lbl">% Grasa simulación</span>
          <input class="inp tabular-nums font-medium" inputMode="decimal" enterKeyHint="done" value={cBodyBf} aria-label="Porcentaje de grasa de simulación" onInput={(e) => onUpdateField('bodyBf', e.currentTarget.value)} />
        </label>
      </div>

      <MacroPhaseSelectors cAct={cAct} cGoal={cGoal} recommendedAct={recommendedAct} onUpdateField={onUpdateField} />

      <input type="hidden" id="nuMeals" value={cMeals} />

      <CalorieSummaryCard nutrition={nutrition} deltaNum={deltaNum} deltaSign={deltaSign} projectionText={projectionText} />

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {MACRO_SLIDERS.map((s) => {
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
                  aria-label={`${s.label} en gramos por kg`}
                  aria-valuetext={`${r1(val)} gramos por kilogramo`}
                  class="w-full h-2 cursor-pointer accent-electricBlue rounded-lg touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onInput={(e) => onUpdateField(s.field, e.currentTarget.value)}
                />
              </div>
              <div class="flex justify-between text-[11px] text-gray-400 tabular-nums" aria-hidden="true">
                <span>{r1(s.min)} g/kg</span>
                <span>{r1(s.max)} g/kg</span>
              </div>
            </label>
          );
        })}
      </div>

      <div class="space-y-2">
        <span class="lbl">Reparto por comidas</span>
        <SegmentedControl
          role="radiogroup"
          options={MEAL_OPTIONS}
          value={cMeals}
          ariaLabel="Número de comidas"
          className="inline-flex rounded-xl border border-white/10 bg-gray-900/70 p-1"
          buttonClassName="min-h-[44px] min-w-[44px] px-3.5 sm:px-4 text-sm font-bold"
          onChange={(val) => onUpdateField('meals', val)}
        />
      </div>

      <MacroDistributionPanel nutrition={nutrition} carbWarning={carbWarning} />
    </div>
  );
}
