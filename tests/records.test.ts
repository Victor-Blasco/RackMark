import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze, formatDurationSec, formatSetValue, isTimedExercise, isUnilateralExercise } from '../src/lib/analysis';
import { getAll, parseBackup, sanitizeSettings, wipeAll } from '../src/lib/db';
import { formatRoutineTargetBadge } from '../src/lib/routineTarget';
import { hasCustomSettings, mergeSyncSettings } from '../src/lib/sync';
import { clearSyncMeta } from '../src/lib/syncMeta';
import { createAnalyticsActions } from '../src/store/analyticsActions';
import { createCatalogMapActions } from '../src/store/catalogMapActions';
import { setOptionalSideReps } from '../src/store/draftSetHelpers';
import { resolveTrainingStatus } from '../src/store/homeSelectors';
import { buildRecordsViewModel } from '../src/store/recordsSelectors';
import { buildWorkoutSummary, persistCompletedSession } from '../src/store/sessionPersistence';
import { formatSetsSummary } from '../src/store/sessionProgress';
import {
  formatRoutineWeekdays,
  suggestedNextRoutine,
} from '../src/store/workoutSelectors';
import type { CardioRow, LiveWorkout, StrengthRow } from '../src/types';
import { makePplSettings, makeTestState } from './helpers/makeState';

beforeEach(async () => {
  await wipeAll();
  clearSyncMeta();
});

describe('Block 1 data sanitization & sync', () => {
  it('sanea routineMeta.weekdays (únicos, ordenados 0..6) y exerciseTraits en sanitizeSettings', () => {
    const clean = sanitizeSettings({
      routines: { Push: [{ name: 'Plancha', sets: 3, reps: 180 }] },
      routineMeta: { Push: { color: '#A855F7', weekdays: [3, 0, 3, -1, 9, 5] } },
      exerciseTraits: {
        Plancha: { tracking: 'time', unilateral: false },
        Zancadas: { unilateral: true },
        invalido: { tracking: 'invalid' },
        __proto__: { tracking: 'time' },
      },
    });
    expect(clean.routineMeta?.Push?.weekdays).toEqual([0, 3, 5]);
    expect(clean.routines.Push[0].reps).toBe(180);
    expect(clean.exerciseTraits).toEqual({
      plancha: { tracking: 'time', unilateral: false },
      zancadas: { unilateral: true },
    });
    expect(hasCustomSettings(clean)).toBe(true);
  });

  it('mergeSyncSettings conserva exerciseTraits locales sobre remotos', () => {
    const remote = sanitizeSettings({
      exerciseTraits: { plancha: { tracking: 'time' }, remo: { unilateral: false } },
    });
    const local = sanitizeSettings({
      exerciseTraits: { remo: { unilateral: true }, curl: { unilateral: true } },
    });
    const merged = mergeSyncSettings(local, remote);
    expect(merged.exerciseTraits).toEqual({
      plancha: { tracking: 'time' },
      remo: { unilateral: true },
      curl: { unilateral: true },
    });
  });
});

describe('Manual cardio CRUD (IndexedDB)', () => {
  it('guarda, edita y elimina sesiones manuales de cardio en IndexedDB', async () => {
    const state = makeTestState({ cardio: [] });
    const reload = vi.fn(async () => {
      state.cardio = await getAll<CardioRow>('cardio');
    });
    const render = vi.fn();
    const queueSync = vi.fn();
    const toast = vi.fn();
    const askConfirm = vi.fn(async () => true);

    const actions = createAnalyticsActions({
      getState: () => state,
      persist: async () => {},
      reload,
      render,
      queueSync,
      toast,
      askConfirm,
    });

    const errInvalid = await actions.saveCardio({
      date: '2026-12-20',
      type: 1002,
      durMin: 0,
      distKm: 5,
      avgHr: 150,
      kcal: 300,
    });
    expect(errInvalid).toBeTruthy();

    const errSave = await actions.saveCardio({
      date: '2026-12-20',
      type: 1002,
      durMin: 32,
      distKm: 5.5,
      avgHr: 152,
      kcal: 380,
    });
    expect(errSave).toBeUndefined();
    const afterCreate = await getAll<CardioRow>('cardio');
    expect(afterCreate).toHaveLength(1);
    expect(afterCreate[0].durMin).toBe(32);

    const id = afterCreate[0].id;
    const errUpdate = await actions.saveCardio({
      id,
      date: '2026-12-20',
      type: 11007,
      durMin: 45,
      distKm: 18,
      avgHr: 140,
      kcal: 420,
    });
    expect(errUpdate).toBeUndefined();
    const afterUpdate = await getAll<CardioRow>('cardio');
    expect(afterUpdate).toHaveLength(1);
    expect(afterUpdate[0].type).toBe(11007);
    expect(afterUpdate[0].durMin).toBe(45);

    const deleted = await actions.deleteCardio(id);
    expect(deleted).toBe(true);
    expect(await getAll<CardioRow>('cardio')).toHaveLength(0);
    expect(askConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('Optional routine weekdays scheduling', () => {
  it('sugiere la rutina del día o la próxima programada y resuelve día de descanso', () => {
    const settings = makePplSettings();
    settings.routineMeta = {
      Push: { color: '#A855F7', weekdays: [0, 3] }, // Lun, Jue
      Pull: { color: '#3B82F6', weekdays: [1, 4] }, // Mar, Vie
      Leg: { color: '#10B981', weekdays: [2] }, // Mié
    };
    const state = makeTestState({ settings, strength: [] });
    expect(formatRoutineWeekdays([3, 0])).toBe('L · J');

    // 2026-12-21 is Monday (0)
    expect(suggestedNextRoutine(state, ['Push', 'Pull', 'Leg'], '2026-12-21')).toBe('Push');
    // 2026-12-26 is Saturday (5) -> next is Monday (Push)
    expect(suggestedNextRoutine(state, ['Push', 'Pull', 'Leg'], '2026-12-26')).toBe('Push');

    const restStatus = resolveTrainingStatus({
      today: '2026-12-26',
      weekStart: '2026-12-21',
      sessionsThisWeek: 2,
      targetDaysPerWeek: 5,
      trainedToday: false,
      nextRoutine: 'Push',
      hasWeekdaySchedule: true,
      scheduledTodayRoutine: undefined,
    });
    expect(restStatus?.kind).toBe('rest_day');
    expect(restStatus?.tone).toBe('neutral');

    const dueStatus = resolveTrainingStatus({
      today: '2026-12-21',
      weekStart: '2026-12-21',
      sessionsThisWeek: 0,
      targetDaysPerWeek: 5,
      trainedToday: false,
      nextRoutine: 'Push',
      hasWeekdaySchedule: true,
      scheduledTodayRoutine: 'Push',
    });
    expect(dueStatus?.kind).toBe('due_today');
  });
});

describe('Timed (isometric) & unilateral exercises', () => {
  it('detecta rasgos por defecto, excluye tonelaje en segundos y formatea objetivos', () => {
    const settings = makePplSettings();
    expect(isTimedExercise('Plancha', settings)).toBe(true);
    expect(isUnilateralExercise('Zancadas', settings)).toBe(true);
    expect(formatDurationSec(75)).toBe('1m 15s');
    expect(formatRoutineTargetBadge({ sets: 3, reps: 45 }, true)).toBe('3×45s');

    const rows: StrengthRow[] = [
      { id: 't1', sessionId: 's1', ts: 1, date: '2026-12-01', ref: 'name:Plancha', sets: [{ w: 10, r: 45 }] },
      { id: 't2', sessionId: 's2', ts: 2, date: '2026-12-08', ref: 'name:Plancha', sets: [{ w: 10, r: 60 }] },
    ];
    const analysis = analyze(rows, settings);
    expect(analysis.sessions[0].tonnageKg).toBe(0);
    const plank = analysis.exercises.get('Plancha')!;
    expect(plank.maxE1rm).toBe(0);
    expect(plank.statusCode).toBe('pr_reps');

    const live: LiveWorkout = {
      date: '2026-12-15',
      day: 'Libre',
      startedAt: 1000,
      curIdx: 0,
      targetRestSec: 60,
      exercises: [{ name: 'Plancha', note: '', done: true, sets: [{ w: 10, r: 70, done: true }] }],
    };
    const summary = buildWorkoutSummary(makeTestState({ settings, strength: rows, analysis }), live, 1, 's3', 61000);
    expect(summary.tonnageKg).toBe(0);
    expect(summary.prNames).toEqual(['Plancha']);
  });

  it('migra exerciseTraits al renombrar y borrar un ejercicio', async () => {
    const settings = makePplSettings();
    settings.exerciseTraits = { 'mi plancha': { tracking: 'time', unilateral: true } };
    const state = makeTestState({ settings });
    const actions = createCatalogMapActions({
      getState: () => state,
      persist: async () => {},
      askConfirm: async () => true,
      toast: () => {},
    });
    expect(await actions.renameExercise('Mi Plancha', 'Plancha Pro')).toBeUndefined();
    expect(state.settings.exerciseTraits?.['plancha pro']).toEqual({ tracking: 'time', unilateral: true });
    expect(state.settings.exerciseTraits?.['mi plancha']).toBeUndefined();
    expect(await actions.deleteExercise('Plancha Pro')).toBe(true);
    expect(state.settings.exerciseTraits).toBeUndefined();
  });
});

describe('buildRecordsViewModel (PR wall & timeline)', () => {
  it('calcula mejores marcas, cronología descendente y filtros de músculo y búsqueda', () => {
    const settings = makePplSettings();
    const strength: StrengthRow[] = [
      { id: '1', sessionId: 's1', ts: 1, date: '2026-11-01', ref: 'name:Press de banca', sets: [{ w: 80, r: 8 }] },
      { id: '2', sessionId: 's2', ts: 2, date: '2026-11-10', ref: 'name:Press de banca', sets: [{ w: 80, r: 10 }] },
      { id: '3', sessionId: 's3', ts: 3, date: '2026-11-20', ref: 'name:Press de banca', sets: [{ w: 85, r: 6 }] },
      { id: '4', sessionId: 's1', ts: 4, date: '2026-11-02', ref: 'name:Plancha', sets: [{ w: 0, r: 40 }] },
      { id: '5', sessionId: 's2', ts: 5, date: '2026-11-15', ref: 'name:Plancha', sets: [{ w: 0, r: 60 }] },
    ];
    const state = makeTestState({ settings, strength, analysis: analyze(strength, settings) });
    const vm = buildRecordsViewModel(state, { sort: 'weight' });

    expect(vm.records[0].name).toBe('Press de banca');
    expect(vm.records[0].bestWeight).toBe(85);
    expect(vm.timeline.map((t) => `${t.date}:${t.kind}:${t.deltaLabel}`)).toEqual([
      '2026-11-20:weight:+5 kg',
      '2026-11-15:time:+20s',
      '2026-11-10:e1rm:+5,4 kg',
    ]);
    expect(vm.kpis.prsInRange).toBe(3);

    const onlyChest = buildRecordsViewModel(state, { muscle: 'Pecho' });
    expect(onlyChest.records).toHaveLength(1);
    expect(onlyChest.timeline).toHaveLength(2);

    const rangedState = makeTestState({
      settings,
      strength,
      analysis: analyze(strength, settings),
      ranges: { records: 'Custom' },
      customRanges: { records: { from: '2026-11-15', to: '2026-11-30' } },
    });
    const ranged = buildRecordsViewModel(rangedState);
    expect(ranged.records.map((r) => `${r.name}:${r.sessionsCount}`)).toEqual([
      'Press de banca:1',
      'Plancha:1',
    ]);
    expect(ranged.timeline.map((t) => `${t.date}:${t.kind}`)).toEqual([
      '2026-11-20:weight',
      '2026-11-15:time',
    ]);
  });
});

describe('Unilateral side split (rL / rR)', () => {
  it('sincroniza r con min(rL, rR), formatea asimetrías y persiste solo cuando difieren', async () => {
    const withL = setOptionalSideReps({ w: 20, r: 10 }, 'rL', '10');
    expect(withL).toEqual({ w: 20, r: 10, rL: 10 });
    const asym = setOptionalSideReps(withL, 'rR', '8');
    expect(asym).toEqual({ w: 20, r: 8, rL: 10, rR: 8 });
    const sym = setOptionalSideReps(asym, 'rR', '10');
    expect(sym).toEqual({ w: 20, r: 10, rL: 10, rR: 10 });

    expect(formatSetValue(20, 8, false, String, { rL: 10, rR: 8 })).toBe('20×10/8');
    expect(formatSetValue(20, 10, false, String, { rL: 10, rR: 10 })).toBe('20×10');
    expect(formatSetValue(0, 35, true, String, { rL: 45, rR: 35 })).toBe('45s/35s');
    expect(formatSetsSummary([{ w: 20, r: 8, rL: 10, rR: 8 }, { w: 20, r: 8, rL: 10, rR: 8 }], 'external')).toBe(
      '20×10/8 · 20×10/8',
    );

    const state = makeTestState();
    const saved = await persistCompletedSession(
      state,
      {
        sessionId: 's-uni',
        day: 'Libre',
        date: '2026-12-20',
        exercises: [
          {
            name: 'Zancadas',
            done: true,
            note: '',
            sets: [
              { w: 20, r: 8, rL: 10, rR: 8, done: true },
              { w: 20, r: 10, rL: 10, rR: 10, done: true },
            ],
          },
        ],
      },
      () => {},
    );
    expect(saved).toBe(1);
    const stored = await getAll<StrengthRow>('strength');
    expect(stored[0].sets).toEqual([
      { w: 20, r: 8, rL: 10, rR: 8 },
      { w: 20, r: 10 },
    ]);

    const parsed = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-12-20T12:00:00Z',
        strength: [
          {
            id: 'b1',
            sessionId: 's1',
            ts: 1,
            date: '2026-12-20',
            ref: 'name:Zancadas',
            sets: [
              { w: 20, r: 8, rL: 10, rR: 8 },
              { w: 20, r: 10, rL: 10, rR: 10 },
            ],
          },
        ],
        cardio: [],
        measures: [],
        settings: makePplSettings(),
      }),
    );
    expect(parsed.strength[0].sets).toEqual([
      { w: 20, r: 8, rL: 10, rR: 8 },
      { w: 20, r: 10 },
    ]);
  });
});
