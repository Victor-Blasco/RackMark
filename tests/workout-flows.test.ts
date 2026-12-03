import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze } from '../src/lib/analysis';
import { getAll, putMany, wipeAll } from '../src/lib/db';
import { buildSessionKeepCleanup, findDuplicateSessionGroups } from '../src/lib/dedupSessions';
import { clearSyncMeta } from '../src/lib/syncMeta';
import {
  diffSleepMinutes,
  fromNocturnalMinutes,
  summarizeWellbeingStats,
  toNocturnalMinutes,
} from '../src/lib/wellbeing';
import { createCatalogMapActions } from '../src/store/catalogMapActions';
import { createLogHistoryActions } from '../src/store/logHistoryActions';
import { initLogDraft } from '../src/store/logSelectors';
import { createLiveWorkoutActions } from '../src/store/workoutActions';
import { createWorkoutSetActions } from '../src/store/workoutSetActions';
import { applyToggleLiveSet } from '../src/store/workoutSetToggle';
import type { LiveWorkout, LogDraft, StrengthRow } from '../src/types';
import type { WorkoutSummary } from '../src/ui/shared';
import { makeTestState } from './helpers/makeState';

function stubLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
}

describe('wellbeing circular math & dedupSessions', () => {
  it('maneja fronteras circulares 17:59 vs 18:00, wraparound negativo y bedTime sin wakeTime', () => {
    expect(toNocturnalMinutes('17:59')).toBe(2519);
    expect(toNocturnalMinutes('18:00')).toBe(1080);
    expect(fromNocturnalMinutes(-90)).toBe('22:30');
    expect(fromNocturnalMinutes(-1440)).toBe('00:00');
    expect(diffSleepMinutes('23:30', '07:15')).toBe(465);
    expect(diffSleepMinutes('23:30', '')).toBeUndefined();

    const stats = summarizeWellbeingStats([
      { date: '2026-11-20', bedTime: '23:30' },
      { date: '2026-11-21', bedTime: '00:30', wakeTime: '08:00' },
    ]);
    expect(stats.avgBedTime).toBe('00:00');
    expect(stats.bedRegularityMin).toBe(30);
    expect(stats.avgWakeTime).toBe('08:00');
    expect(stats.scheduleDays).toBe(1);
  });

  it('desempata sesiones duplicadas por durMin y preserva telemetría parcial de la descartada', () => {
    const groups = findDuplicateSessionGroups([
      { id: 's-short', date: '2026-11-20', day: 'Push', exercises: ['Press'], sets: 3, tonnageKg: 1200, durMin: 38 },
      { id: 's-long', date: '2026-11-20', day: 'Push', exercises: ['Press'], sets: 3, tonnageKg: 1200, durMin: 52 },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].sessions.map((s) => s.id)).toEqual(['s-long', 's-short']);

    const strength: StrengthRow[] = [
      {
        id: 'keep-1',
        sessionId: 's-keep',
        ts: 1000,
        date: '2026-11-20',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 8 }],
      },
      {
        id: 'drop-1',
        sessionId: 's-drop',
        ts: 2000,
        date: '2026-11-20',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 8 }],
        durMin: 47,
        kcal: 315,
      },
    ];
    const cleanup = buildSessionKeepCleanup(
      strength,
      [
        { id: 's-keep', date: '2026-11-20', day: 'Push', exerciseCount: 1, sets: 1 },
        { id: 's-drop', date: '2026-11-20', day: 'Push', exerciseCount: 1, sets: 1, durMin: 47, kcal: 315 },
      ],
      's-keep',
    );
    expect(cleanup.toUpsert).toEqual([
      {
        ...strength[0],
        durMin: 47,
        kcal: 315,
      },
    ]);
    expect(cleanup.toDeleteIds).toEqual(['drop-1']);
  });
});

describe('workout & log persistence flows', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('workoutActions.save calcula durMin, resuelve colisión de sessionId y genera rowIds únicos', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.UTC(2026, 10, 25, 18, 40, 0);
    vi.setSystemTime(now);

    const existing: StrengthRow = {
      id: 'manual-2026-11-25-push-press de banca',
      sessionId: 'manual-2026-11-25-push',
      ts: Date.UTC(2026, 10, 25, 9, 0, 0),
      date: '2026-11-25',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [{ w: 75, r: 8 }],
    };
    await putMany('strength', [existing]);

    const live: LiveWorkout = {
      date: '2026-11-25',
      day: 'Push',
      startedAt: now - 40 * 60_000,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        { name: 'Press de banca', note: 'Serie pesada', done: true, sets: [{ w: 80, r: 8, done: true }] },
        { name: 'Press de banca', note: 'Backoff', done: true, sets: [{ w: 60, r: 10, done: true }] },
      ],
    };
    let state = makeTestState({ strength: [existing], liveWorkout: live });
    let summary: WorkoutSummary | undefined;
    let nextTab = 'workout';

    const actions = createLiveWorkoutActions({
      getState: () => state,
      saveLiveOnly: (next) => { state = { ...state, liveWorkout: next }; },
      commitLive: (next) => { state = { ...state, liveWorkout: next }; },
      reload: async () => {
        const rows = await getAll<StrengthRow>('strength');
        state = { ...state, strength: rows, analysis: analyze(rows, state.settings) };
      },
      setTab: (t) => { nextTab = t; },
      queueSync: () => {},
      toast: () => {},
      askConfirm: async () => true,
      openNoteModal: () => {},
      showSummary: (s) => { summary = s; },
    });

    await actions.save();

    const rows = await getAll<StrengthRow>('strength');
    const created = rows.filter((r) => r.id !== existing.id);
    expect(created).toHaveLength(2);
    expect(created[0].sessionId).toMatch(/^manual-2026-11-25-push-/);
    expect(created[0].sessionId).toBe(created[1].sessionId);
    expect(created[0].id).not.toBe(created[1].id);
    expect(created[0].durMin).toBe(20);
    expect(created[1].durMin).toBe(20);
    expect(nextTab).toBe('Push');
    expect(summary).toMatchObject({
      day: 'Push',
      durationMin: 40,
      exercises: 2,
      sets: 2,
      tonnageKg: 1240,
    });
  });

  it('initLogDraft + saveSession preserva SetRec.kind (W, F, D) y deleteHistorySession limpia logDraft activo', async () => {
    const initial: StrengthRow = {
      id: 'manual-2026-11-20-push-press de banca',
      sessionId: 'manual-2026-11-20-push',
      ts: Date.UTC(2026, 10, 20, 10, 0),
      date: '2026-11-20',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [
        { w: 40, r: 10, kind: 'W' },
        { w: 80, r: 8 },
        { w: 80, r: 6, kind: 'F' },
        { w: 60, r: 8, kind: 'D' },
      ],
    };
    await putMany('strength', [initial]);

    let state = makeTestState({ strength: [initial], tab: 'log' });
    let draft: LogDraft | undefined = initLogDraft(state, 'Push', '2026-11-20', initial.sessionId);
    expect(draft.exercises[0].sets.map((s) => s.kind)).toEqual(['W', undefined, 'F', 'D']);

    // Editamos el peso de la serie efectiva y guardamos
    draft = {
      ...draft,
      exercises: draft.exercises.map((ex, ei) =>
        ei === 0
          ? { ...ex, sets: ex.sets.map((s, si) => (si === 1 ? { ...s, w: 82.5 } : s)) }
          : ex,
      ),
    };
    state = { ...state, logDraft: draft };

    let currentTab = 'log';
    const historyActions = createLogHistoryActions(
      {
        getState: () => state,
        commitDraft: (next) => {
          draft = next;
          state = { ...state, logDraft: next };
        },
        reload: async () => {
          const rows = await getAll<StrengthRow>('strength');
          state = { ...state, strength: rows, analysis: analyze(rows, state.settings) };
        },
        setTab: (t) => { currentTab = t; },
        queueSync: () => {},
        toast: () => {},
        askConfirm: async () => true,
      },
      () => draft!,
      async () => true,
    );

    await historyActions.saveSession();

    const afterSave = await getAll<StrengthRow>('strength');
    expect(afterSave).toHaveLength(1);
    expect(afterSave[0].sets).toEqual([
      { w: 40, r: 10, kind: 'W' },
      { w: 82.5, r: 8 },
      { w: 80, r: 6, kind: 'F' },
      { w: 60, r: 8, kind: 'D' },
    ]);

    // Volvemos a abrir la sesión en logDraft y la eliminamos: debe limpiar logDraft y volver a home
    const reopened = initLogDraft(state, 'Push', '2026-11-20', initial.sessionId);
    draft = reopened;
    state = { ...state, tab: 'log', logDraft: reopened };
    currentTab = 'log';

    await historyActions.deleteHistorySession(initial.sessionId, '2026-11-20');

    expect(await getAll<StrengthRow>('strength')).toEqual([]);
    expect(state.logDraft).toBeUndefined();
    expect(currentTab).toBe('home');
  });

  it('addDropSet conserva ex.done = true cuando ya existen series completadas', () => {
    let live: LiveWorkout = {
      date: '2026-11-25',
      day: 'Push',
      startedAt: Date.now() - 300_000,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        { name: 'Press de banca', note: '', done: true, sets: [{ w: 80, r: 8, done: true }] },
      ],
    };

    const setActions = createWorkoutSetActions(
      () => live,
      (next) => { if (next) live = next; },
      (next) => { if (next) live = next; },
      () => {},
    );

    setActions.addDropSet(0, 0);

    expect(live.exercises[0].sets).toEqual([
      { w: 80, r: 8, done: true },
      { w: 65, r: 8, kind: 'D', done: false },
    ]);
    expect(live.exercises[0].done).toBe(true);
  });

  it('catalogMapActions migra loadTypes en rename/merge y deleteExercise borra múltiples filas con deleteMany', async () => {
    const rows: StrengthRow[] = [
      { id: 'd1', sessionId: 's1', ts: 1000, date: '2026-11-20', ref: 'name:Dominadas', day: 'Pull', sets: [{ w: 10, r: 8 }] },
      { id: 'd2', sessionId: 's2', ts: 2000, date: '2026-11-22', ref: 'name:Dominadas', day: 'Pull', sets: [{ w: 12.5, r: 8 }] },
      { id: 'other', sessionId: 's2', ts: 2500, date: '2026-11-22', ref: 'name:Remo con barra', day: 'Pull', sets: [{ w: 70, r: 8 }] },
    ];
    await putMany('strength', rows);

    const state = makeTestState({ strength: rows });
    state.settings.loadTypes = { dominadas: 'weighted' };
    const mapActions = createCatalogMapActions({
      getState: () => state,
      persist: async () => {},
      askConfirm: async () => true,
      toast: () => {},
    });

    const renameErr = await mapActions.renameExercise('Dominadas', 'Dominadas con lastre');
    expect(renameErr).toBeUndefined();
    expect(state.settings.loadTypes).toEqual({ 'dominadas con lastre': 'weighted' });

    await mapActions.mergeExercises('Dominadas con lastre', 'Jalón neutro');
    expect(state.settings.loadTypes).toEqual({ 'jalon neutro': 'weighted' });

    // Volvemos a probar borrado múltiple sobre 'Remo con barra' + otra fila agregada del mismo ejercicio
    const extraRow: StrengthRow = {
      id: 'other-2',
      sessionId: 's3',
      ts: 3000,
      date: '2026-11-24',
      ref: 'name:Remo con barra',
      day: 'Pull',
      sets: [{ w: 72.5, r: 8 }],
    };
    await putMany('strength', [extraRow]);
    state.strength = [...state.strength, extraRow];
    state.settings.loadTypes = { ...state.settings.loadTypes, 'remo con barra': 'external' };

    const deleted = await mapActions.deleteExercise('Remo con barra');
    expect(deleted).toBe(true);
    const remaining = await getAll<StrengthRow>('strength');
    expect(remaining.map((r) => r.id).sort()).toEqual(['d1', 'd2']);
    expect(state.settings.loadTypes?.['remo con barra']).toBeUndefined();
  });

  it('superseries saltan en orden inverso B -> A y dropset pendiente bloquea el salto hasta completarse', () => {
    const toasts: string[] = [];
    const baseLive: LiveWorkout = {
      date: '2026-11-25',
      day: 'Push',
      startedAt: Date.now() - 600_000,
      curIdx: 1,
      targetRestSec: 90,
      exercises: [
        {
          name: 'Press inclinado',
          note: '',
          done: false,
          supersetId: 'ss-1',
          sets: [
            { w: 70, r: 8, done: false },
            { w: 55, r: 10, kind: 'D', done: false },
          ],
        },
        {
          name: 'Aperturas en polea',
          note: '',
          done: false,
          supersetId: 'ss-1',
          sets: [
            { w: 20, r: 12, done: false },
            { w: 20, r: 12, done: false },
          ],
        },
      ],
    };

    // En B (curIdx=1), completar serie 0 salta hacia atrás a A (curIdx=0) porque A tiene 0 < 1 hechas
    const step1 = applyToggleLiveSet(baseLive, 1, 0, (m) => { toasts.push(m); });
    expect(step1.changed).toBe(true);
    expect(step1.advanced).toBe(true);
    expect(step1.nextLive.curIdx).toBe(0);
    expect(toasts.at(-1)).toContain('Superserie');

    // En A (curIdx=0), completar serie 0 deja pendiente la drop (si=1) -> NO salta a B aunque A=1, B=1;
    // probemos además cuando B tiene 0 series hechas para confirmar que hasPendingDrop impide saltar
    const withDropPending: LiveWorkout = {
      ...baseLive,
      curIdx: 0,
    };
    const stepDrop = applyToggleLiveSet(withDropPending, 0, 0, (m) => { toasts.push(m); });
    expect(stepDrop.advanced).toBe(false);
    expect(stepDrop.nextLive.curIdx).toBe(0);
    expect(stepDrop.nextLive.restUntil).toBeUndefined();
    expect(toasts.at(-1)).toContain('Drop');

    // Al completar la drop (si=1), ya no hay drop pendiente y sí salta a B (curIdx=1)
    const stepAfterDrop = applyToggleLiveSet(stepDrop.nextLive, 0, 1, (m) => { toasts.push(m); });
    expect(stepAfterDrop.advanced).toBe(true);
    expect(stepAfterDrop.nextLive.curIdx).toBe(1);
    expect(toasts.at(-1)).toContain('Superserie');
  });
});
