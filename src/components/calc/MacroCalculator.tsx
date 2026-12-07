import { useState } from 'preact/hooks';
import type { NutritionResult } from '../../lib/nutrition';
import { r1 } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { MacroAdvancedSection } from './MacroAdvancedSection';
import { MacroBasicSelectors } from './MacroPhaseSelectors';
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

/**
 * Planificador calórico y reparto de macronutrientes con revelación progresiva en 2 capas.
 */
export function MacroCalculator({
  w, ffm, cBodyW, cBodyBf, hasBodyOverride, usingSampleMeasures,
  cAct, cGoal, cProtein, cFat, cMeals, recommendedAct, nutrition, deltaNum, deltaSign, projectionText, carbWarning, onUpdateField, onResetBody,
}: MacroCalculatorProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  return (
    <div class="min-w-0 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="font-bold text-white">Planificador de calorías y macros</h2>
          <p class={`text-xs mt-0.5 ${usingSampleMeasures && !hasBodyOverride ? 'text-amberGold' : 'text-gray-400'}`}>
            {hasBodyOverride
              ? `Simulación temporal (${r1(w)} kg).`
              : usingSampleMeasures
                ? 'Valores de ejemplo: ajusta tu peso abajo para calcularlo.'
                : `Calculado con tu último peso (${r1(w)} kg).`}
          </p>
        </div>
        {hasBodyOverride && (
          <button type="button" class="btn-sm min-h-[44px] sm:min-h-0 text-xs" onClick={onResetBody}>Usar mi última medida</button>
        )}
      </div>

      <label class="block">
        <span class="lbl">Tu peso (kg)</span>
        <input
          class="inp tabular-nums font-medium"
          inputMode="decimal"
          enterKeyHint="done"
          value={cBodyW}
          aria-label="Peso de simulación en kg"
          onInput={(e) => onUpdateField('bodyW', e.currentTarget.value)}
        />
      </label>

      <MacroBasicSelectors cAct={cAct} cGoal={cGoal} recommendedAct={recommendedAct} onUpdateField={onUpdateField} />

      <CalorieSummaryCard nutrition={nutrition} deltaNum={deltaNum} deltaSign={deltaSign} projectionText={projectionText} />

      <MacroDistributionPanel nutrition={nutrition} carbWarning={carbWarning} />

      <div>
        <button
          type="button"
          aria-expanded={advancedOpen ? 'true' : 'false'}
          aria-controls="calc-advanced-panel"
          class="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          <span class="min-w-0">
            <span class="block text-xs font-bold text-white">Ajustes avanzados</span>
            <span class="block truncate text-[11px] text-gray-400">% grasa · ritmo · macros · comidas · TMB/TDEE</span>
          </span>
          <Icon name={advancedOpen ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
        </button>

        <Collapsible open={advancedOpen} keepMounted>
          <div id="calc-advanced-panel" class="pt-3">
            <MacroAdvancedSection
              cBodyBf={cBodyBf}
              cAct={cAct}
              cGoal={cGoal}
              cProtein={cProtein}
              cFat={cFat}
              cMeals={cMeals}
              ffm={ffm}
              nutrition={nutrition}
              onUpdateField={onUpdateField}
            />
          </div>
        </Collapsible>
      </div>
    </div>
  );
}
