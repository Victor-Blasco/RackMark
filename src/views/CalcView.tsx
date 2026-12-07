import { useState } from 'preact/hooks';
import { SegmentedControl, type SegmentedOption } from '../components/common/SegmentedControl';
import { MacroCalculator } from '../components/calc/MacroCalculator';
import { OneRmCalculator } from '../components/calc/OneRmCalculator';
import { useAppStore } from '../store/appStore';
import { buildCalcViewModel } from '../store/calcSelectors';
import type { State } from '../ui/shared';

type CalcTool = 'nutrition' | 'onerm';

const CALC_TOOL_OPTIONS: ReadonlyArray<SegmentedOption<CalcTool>> = [
  { id: 'nutrition', label: 'Calorías y macros' },
  { id: 'onerm', label: 'Fuerza máxima (1RM)' },
];

interface CalcViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

/**
 * Vista `Calculadoras`: planificador calórico/macros y estimación de 1RM con zonas.
 */
export function CalcView({ state: propState }: CalcViewProps) {
  const { state: storeState, analytics } = useAppStore();
  const state = propState ?? storeState;
  const vm = buildCalcViewModel(state);
  const [activeTool, setActiveTool] = useState<CalcTool>('nutrition');

  return (
    <div class="space-y-4">
      <div class="lg:hidden">
        <SegmentedControl
          role="tablist"
          ariaLabel="Elegir calculadora"
          options={CALC_TOOL_OPTIONS}
          value={activeTool}
          className="grid w-full grid-cols-2 gap-1 rounded-xl border border-white/10 bg-gray-900/70 p-1"
          buttonClassName="min-h-[44px] px-2 py-1.5 text-xs font-bold"
          onChange={setActiveTool}
        />
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div class={activeTool === 'nutrition' ? 'min-w-0' : 'hidden lg:block min-w-0'}>
          <MacroCalculator
            w={vm.w}
            bf={vm.bf}
            ffm={vm.ffm}
            cBodyW={vm.cBodyW}
            cBodyBf={vm.cBodyBf}
            hasBodyOverride={vm.hasBodyOverride}
            usingSampleMeasures={vm.usingSampleMeasures}
            cAct={vm.cAct}
            cGoal={vm.cGoal}
            cProtein={vm.cProtein}
            cFat={vm.cFat}
            cMeals={vm.cMeals}
            recommendedAct={vm.recommendedAct}
            nutrition={vm.nutrition}
            deltaNum={vm.deltaNum}
            deltaSign={vm.deltaSign}
            projectionText={vm.projectionText}
            carbWarning={vm.carbWarning}
            onUpdateField={analytics.updateCalcField}
            onResetBody={analytics.resetCalcBody}
          />
        </div>

        <div class={activeTool === 'onerm' ? 'min-w-0' : 'hidden lg:block min-w-0'}>
          <OneRmCalculator
            usingSampleStrength={vm.usingSampleStrength}
            presets={vm.presets}
            cW={vm.cW}
            cR={vm.cR}
            cRir={vm.cRir}
            oneRm={vm.oneRm}
            oneRmRir={vm.oneRmRir}
            ratio={vm.ratio}
            zones={vm.zones}
            onSelectPreset={analytics.applyCalcPreset}
            onUpdateField={analytics.updateCalcField}
          />
        </div>
      </div>
    </div>
  );
}
