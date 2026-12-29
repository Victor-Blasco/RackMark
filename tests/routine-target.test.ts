import { describe, expect, it } from 'vitest';
import { judge, type ExSession } from '../src/lib/analysis';
import { parseBackup, sanitizeSettings } from '../src/lib/db';
import {
  effectiveSetsCount,
  expandSetPlan,
  formatRepsTarget,
  formatRoutineTargetBadge,
  normalizeRoutineEx,
  plannedEffectiveSets,
  preloadSetPlanSets,
} from '../src/lib/routineTarget';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import { defaultSetsForEx } from '../src/store/exerciseCatalog';
import { plannedVolumeBreakdown } from '../src/store/planSelectors';
import { initLiveWorkout } from '../src/store/workoutSelectors';
import { makeTestState } from './helpers/makeState';

const mkSess = (date: string, sets: { w: number; r: number; kind?: 'W' | 'S' | 'F' | 'D' }[]): ExSession => {
  const work = sets.filter((s) => s.kind !== 'W');
  const top = Math.max(...(work.length ? work : sets).map((s) => s.w));
  const atTop = (work.length ? work : sets).filter((s) => s.w === top);
  return {
    date,
    sets,
    top,
    repsAtTop: Math.max(...atTop.map((s) => s.r)),
    e1rm: top * (1 + Math.max(...atTop.map((s) => s.r)) / 30),
    volume: sets.reduce((a, s) => a + s.w * s.r, 0),
  };
};

describe('routineTarget, progresión por rangos y setPlan', () => {
  it('formatea objetivos fijos, rangos y badges con tipos de serie', () => {
    expect(formatRepsTarget(8)).toBe('8');
    expect(formatRepsTarget(8, 12)).toBe('8–12');
    expect(formatRepsTarget(10, 8)).toBe('10');

    expect(formatRoutineTargetBadge({ sets: 3, reps: 8, repsMax: 12 })).toBe('3×8–12');
    expect(
      formatRoutineTargetBadge({
        sets: 3,
        reps: 8,
        repsMax: 12,
        setPlan: [{ kind: 'W' }, { kind: 'S' }, { kind: 'S' }, { kind: 'S' }],
      }),
    ).toBe('1W + 3×8–12');
    expect(
      formatRoutineTargetBadge({
        sets: 3,
        reps: 8,
        repsMax: 10,
        setPlan: [{ kind: 'W' }, { kind: 'S' }, { kind: 'F' }, { kind: 'D' }],
      }),
    ).toBe('1W + 1S + 1F + 1D · 8–10');
  });

  it('normaliza setPlan, omite redundancias y calcula series efectivas', () => {
    const plain = normalizeRoutineEx({
      name: 'Press de banca',
      sets: 3,
      reps: 8,
      repsMax: 8,
      setPlan: [{ kind: 'S' }, { kind: 'S' }, { kind: 'S' }],
    });
    expect(plain).toEqual({ name: 'Press de banca', sets: 3, reps: 8 });

    const custom = normalizeRoutineEx({
      name: 'Remo con barra',
      sets: 99,
      reps: 8,
      repsMax: 12,
      restSec: 150,
      setPlan: [{ kind: 'W', reps: 15 }, { kind: 'S' }, { kind: 'F' }, { kind: 'D' }],
    });
    expect(custom.sets).toBe(3);
    expect(custom.repsMax).toBe(12);
    expect(effectiveSetsCount(custom)).toBe(3);
    expect(plannedEffectiveSets(custom)).toBe(2.5);
    expect(expandSetPlan({ sets: 2 })).toEqual([{ kind: 'S' }, { kind: 'S' }]);
  });

  it('judge evalúa el techo del rango (repsMax) y excluye W del volumen planificado', () => {
    const target = normalizeRoutineEx({
      name: 'Press inclinado',
      sets: 2,
      reps: 8,
      repsMax: 12,
      setPlan: [{ kind: 'W', reps: 12 }, { kind: 'S' }, { kind: 'F' }],
    });

    const atMidRange = [mkSess('2026-12-01', [{ w: 40, r: 12, kind: 'W' }, { w: 70, r: 10, kind: 'S' }, { w: 70, r: 10, kind: 'F' }])];
    expect(judge(atMidRange, target).status).toBe('Consolidando');

    const atTopRange = [mkSess('2026-12-05', [{ w: 40, r: 12, kind: 'W' }, { w: 70, r: 12, kind: 'S' }, { w: 70, r: 12, kind: 'F' }])];
    const up = judge(atTopRange, target);
    expect(up.status).toBe('Subir carga');
    expect(up.prescription).toContain('72.5 kg');
    expect(up.prescription).toContain('8–12');

    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.routines = { Push: [target] };
    settings.muscles = { [target.name.toLowerCase()]: { p: 'Pecho', s: [] } };
    const breakdown = plannedVolumeBreakdown(settings);
    expect(breakdown.totals.get('Pecho')).toBe(2);
  });

  it('defaultSetsForEx e initLiveWorkout precargan exactamente los tipos W/S/F/D de la rutina', () => {
    const target = normalizeRoutineEx({
      name: 'Press de banca',
      sets: 3,
      reps: 8,
      repsMax: 12,
      setPlan: [{ kind: 'W', reps: 12 }, { kind: 'S' }, { kind: 'F' }, { kind: 'D' }],
    });
    const state = makeTestState({
      settings: {
        ...structuredClone(DEFAULT_SETTINGS),
        routines: { Push: [target] },
      },
    });
    const prefilled = defaultSetsForEx(state, 'Press de banca', 3, 8, false, target);
    expect(prefilled.map((s) => ({ kind: s.kind ?? 'S', r: s.r }))).toEqual([
      { kind: 'W', r: 12 },
      { kind: 'S', r: 8 },
      { kind: 'F', r: 8 },
      { kind: 'D', r: 8 },
    ]);

    const live = initLiveWorkout(state, 'Push');
    expect(live.exercises[0].sets.map((s) => s.kind ?? 'S')).toEqual(['W', 'S', 'F', 'D']);
  });

  it('sanitizeSettings y parseBackup sanean repsMax y setPlan inválidos sin corromper rutinas', () => {
    const sanitized = sanitizeSettings({
      routines: {
        Push: [
          {
            name: 'Press de banca',
            sets: 3,
            reps: 8,
            repsMax: 12,
            setPlan: [
              { kind: 'W', reps: 12 },
              { kind: 'S' },
              { kind: 'INVALID', reps: 10 },
              { kind: 'F', reps: 6, repsMax: 4 },
            ],
          },
          {
            name: 'Aperturas',
            sets: 3,
            reps: 12,
            repsMax: 8,
          },
        ],
      },
    });
    expect(sanitized.routines.Push[0]).toEqual({
      name: 'Press de banca',
      sets: 2,
      reps: 8,
      repsMax: 12,
      setPlan: [{ kind: 'W', reps: 12 }, { kind: 'S' }, { kind: 'F', reps: 6 }],
    });
    expect(sanitized.routines.Push[1]).toEqual({ name: 'Aperturas', sets: 3, reps: 12 });

    const backup = parseBackup(JSON.stringify({ version: 1, settings: { routines: sanitized.routines } }));
    expect(backup.settings.routines.Push[0].setPlan).toHaveLength(3);
  });

  it('preloadSetPlanSets calcula rampa progresiva de calentamiento según weightStep y respeta historial W real', () => {
    const target3W = normalizeRoutineEx({
      name: 'Press de banca',
      sets: 2,
      reps: 8,
      setPlan: [{ kind: 'W', reps: 10 }, { kind: 'W', reps: 6 }, { kind: 'W', reps: 3 }, { kind: 'S' }, { kind: 'S' }],
    });
    const ramp3 = preloadSetPlanSets(target3W, [{ w: 100, r: 8 }, { w: 100, r: 8 }], { weightStep: 2.5 });
    expect(ramp3.map((s) => ({ kind: s.kind ?? 'S', w: s.w, r: s.r }))).toEqual([
      { kind: 'W', w: 50, r: 10 },
      { kind: 'W', w: 70, r: 6 },
      { kind: 'W', w: 85, r: 3 },
      { kind: 'S', w: 100, r: 8 },
      { kind: 'S', w: 100, r: 8 },
    ]);

    const target2W = normalizeRoutineEx({
      name: 'Elevaciones laterales',
      sets: 2,
      reps: 12,
      setPlan: [{ kind: 'W' }, { kind: 'W' }, { kind: 'S' }, { kind: 'S' }],
    });
    const ramp2 = preloadSetPlanSets(target2W, [{ w: 12, r: 12 }], { weightStep: 1 });
    expect(ramp2.slice(0, 2).map((s) => s.w)).toEqual([6, 9]);

    const withWarmHist = preloadSetPlanSets(target2W, [
      { w: 5, r: 15, kind: 'W' },
      { w: 8, r: 10, kind: 'W' },
      { w: 12, r: 12 },
    ], { weightStep: 1 });
    expect(withWarmHist.slice(0, 2).map((s) => ({ w: s.w, r: s.r }))).toEqual([
      { w: 5, r: 15 },
      { w: 8, r: 10 },
    ]);
  });
});
