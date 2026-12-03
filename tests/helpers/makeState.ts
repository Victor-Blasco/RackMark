import { analyze } from '../../src/lib/analysis';
import { DEFAULT_SETTINGS } from '../../src/lib/seed';
import type { State } from '../../src/store/types';

export function makeTestState(overrides: Partial<State> = {}): State {
  const settings = overrides.settings ?? structuredClone(DEFAULT_SETTINGS);
  const strength = overrides.strength ?? [];
  return {
    tab: 'home',
    strength,
    cardio: [],
    measures: [],
    wellbeing: [],
    settings,
    analysis: overrides.analysis ?? analyze(strength, settings),
    sel: {},
    perimeter: 'arms',
    muscleSel: 'Pecho',
    ...overrides,
  };
}
