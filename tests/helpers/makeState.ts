import { analyze } from '../../src/lib/analysis';
import { sanitizeSettings } from '../../src/lib/db';
import { ROUTINE_TEMPLATES } from '../../src/lib/seed';
import type { State } from '../../src/store/types';
import type { Settings } from '../../src/types';

export function makePplSettings(overrides: Partial<Settings> = {}): Settings {
  return sanitizeSettings({
    routines: structuredClone(ROUTINE_TEMPLATES.ppl.routines),
    routineMeta: structuredClone(ROUTINE_TEMPLATES.ppl.meta),
    ...overrides,
  });
}

export function makeTestState(overrides: Partial<State> = {}): State {
  const settings = overrides.settings ?? makePplSettings();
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
