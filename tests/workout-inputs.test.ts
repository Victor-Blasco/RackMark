import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAll, loadSettings, wipeAll } from '../src/lib/db';
import { clearSyncMeta, loadSyncMeta } from '../src/lib/syncMeta';
import type { CardioRow, DailyWellbeing, LiveWorkout, Measure, StrengthRow } from '../src/types';
import { makePplSettings, makeTestState } from './helpers/makeState';
import { persistRecords, persistSettingsState, removeRecords } from '../src/store/demoSafeStorage';
import { createWorkoutSetInputs } from '../src/store/workoutSetInputs';

function stubLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
}

function makeLive(overrides: Partial<LiveWorkout> = {}): LiveWorkout {
  return {
    date: '2026-11-20',
    day: 'Push',
    startedAt: 1_760_000_000_000,
    curIdx: 0,
    targetRestSec: 120,
    exercises: [
      {
        name: 'Press de banca',
        done: false,
        note: '',
        sets: [
          { w: 70, r: 8, done: false },
          { w: 2, r: 2, done: true },
        ],
      },
    ],
    ...overrides,
  };
}

describe('createWorkoutSetInputs', () => {
  it('ignora tecleo parcial "72," sin finalizar y aplica coma decimal al finalizar o escribir completo', () => {
    let live: LiveWorkout | undefined = makeLive();
    const saveOnly = vi.fn((next?: LiveWorkout) => { live = next; });
    const commit = vi.fn((next?: LiveWorkout) => { live = next; });
    const inputs = createWorkoutSetInputs(() => live, saveOnly, commit);

    inputs.updateWeight(0, 0, '72,', false);
    expect(saveOnly).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    expect(live?.exercises[0].sets[0].w).toBe(70);

    inputs.updateWeight(0, 0, '72,5', false);
    expect(saveOnly).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
    expect(live?.exercises[0].sets[0].w).toBe(72.5);

    inputs.updateWeight(0, 0, '72,', true);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(live?.exercises[0].sets[0].w).toBe(72);
  });

  it('acota stepWeight y stepReps en >= 0 y reps = 0 desmarca done', () => {
    let live: LiveWorkout | undefined = makeLive();
    const saveOnly = vi.fn((next?: LiveWorkout) => { live = next; });
    const commit = vi.fn((next?: LiveWorkout) => { live = next; });
    const inputs = createWorkoutSetInputs(() => live, saveOnly, commit);

    inputs.stepWeight(0, 1, -5);
    expect(live?.exercises[0].sets[1].w).toBe(0);

    inputs.stepReps(0, 1, -5);
    expect(live?.exercises[0].sets[1].r).toBe(0);
    expect(live?.exercises[0].sets[1].done).toBe(false);
    expect(live?.exercises[0].done).toBe(false);

    live = makeLive();
    inputs.updateReps(0, 1, '0', false);
    expect(live?.exercises[0].sets[1].r).toBe(0);
    expect(live?.exercises[0].sets[1].done).toBe(false);
    expect(commit).toHaveBeenCalled();
  });

  it('actualiza y limpia RIR (0..10) y descanso (0..1800) vía saveOnly', () => {
    let live: LiveWorkout | undefined = makeLive();
    const saveOnly = vi.fn((next?: LiveWorkout) => { live = next; });
    const commit = vi.fn((next?: LiveWorkout) => { live = next; });
    const inputs = createWorkoutSetInputs(() => live, saveOnly, commit);

    inputs.updateRir(0, 0, '15');
    expect(live?.exercises[0].sets[0].rir).toBe(10);
    inputs.updateRir(0, 0, '');
    expect(live?.exercises[0].sets[0].rir).toBeUndefined();

    inputs.updateRest(0, 0, '9999');
    expect(live?.exercises[0].sets[0].restSec).toBe(1800);
    inputs.updateRest(0, 0, '');
    expect(live?.exercises[0].sets[0].restSec).toBeUndefined();

    expect(commit).not.toHaveBeenCalled();
  });
});

describe('demoSafeStorage', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('en demoMode muta solo memoria y deja IDB y SyncMeta intactos', async () => {
    const state = makeTestState({ demoMode: true });
    const sRow: StrengthRow = { id: 's1', sessionId: 'sess-1', ts: 1000, date: '2026-11-20', ref: 'name:Press', sets: [{ w: 80, r: 8 }] };
    const cRow: CardioRow = { id: 'c1', ts: 2000, date: '2026-11-20', type: 1002, durMin: 30, distKm: 5, avgHr: 150, kcal: 300 };
    const mRow: Measure = { date: '2026-11-20', weight: 75 };
    const wRow: DailyWellbeing = { date: '2026-11-20', sleepMin: 460 };

    await persistRecords(state, 'strength', [sRow]);
    await persistRecords(state, 'cardio', [cRow]);
    await persistRecords(state, 'measures', [mRow]);
    await persistRecords(state, 'wellbeing', [wRow]);
    await persistSettingsState(state, makePplSettings({ aiTone: 'technical' }));

    expect(state.strength).toHaveLength(1);
    expect(state.cardio).toHaveLength(1);
    expect(state.measures).toHaveLength(1);
    expect(state.wellbeing).toHaveLength(1);
    expect(state.settings.aiTone).toBe('technical');

    await removeRecords(state, 'strength', [{ key: 's1', date: '2026-11-20' }]);
    await removeRecords(state, 'cardio', [{ key: 'c1', date: '2026-11-20' }]);
    await removeRecords(state, 'measures', [{ key: '2026-11-20', date: '2026-11-20' }]);
    await removeRecords(state, 'wellbeing', [{ key: '2026-11-20', date: '2026-11-20' }]);

    expect(state.strength).toEqual([]);
    expect(state.cardio).toEqual([]);
    expect(state.measures).toEqual([]);
    expect(state.wellbeing).toEqual([]);

    expect(await getAll('strength')).toEqual([]);
    expect(await getAll('cardio')).toEqual([]);
    expect(await getAll('measures')).toEqual([]);
    expect(await getAll('wellbeing')).toEqual([]);
    expect((await loadSettings()).aiTone).toBe('simple');
    expect(loadSyncMeta()).toEqual({ dirtyKeys: {}, deleted: {}, remoteUpdated: {} });
  });
});
