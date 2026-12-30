import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze, musclesOf } from '../src/lib/analysis';
import { getAll, putMany, wipeAll } from '../src/lib/db';
import { buildSessionKeepCleanup, findDuplicateSessionGroups } from '../src/lib/dedupSessions';
import { DEFAULT_MUSCLES } from '../src/lib/seed';
import { mergeBucket } from '../src/lib/sync';
import { bucketIdFor, clearSyncMeta, loadSyncMeta } from '../src/lib/syncMeta';
import {
  diffSleepMinutes,
  fromNocturnalMinutes,
  summarizeWellbeingStats,
  toNocturnalMinutes,
} from '../src/lib/wellbeing';
import { createCatalogMapActions } from '../src/store/catalogMapActions';
import { buildWarmupSets } from '../src/store/draftSetHelpers';
import { quickExSuggestions } from '../src/store/exerciseCatalog';
import { createLogHistoryActions } from '../src/store/logHistoryActions';
import { initLogDraft } from '../src/store/logSelectors';
import { createLogSetActions } from '../src/store/logSetActions';
import { buildWorkoutSummary } from '../src/store/sessionPersistence';
import {
  clearLocalWeightSteps,
  cycleExerciseWeightStep,
  getExerciseWeightStep,
  mergeExerciseWeightStep,
  migrateLocalWeightSteps,
} from '../src/store/weightStepStorage';
import { createLiveWorkoutActions } from '../src/store/workoutActions';
import {
  createLiveInactivityMonitor,
  LIVE_INACTIVITY_TIMEOUT_MS,
  resolveLiveAutoCloseAt,
  resolveLiveEffectiveEndAt,
  resolveLiveLastActivityAt,
} from '../src/store/workoutInactivity';
import { initLiveWorkout } from '../src/store/workoutSelectors';
import { createWorkoutSetActions } from '../src/store/workoutSetActions';
import { applyToggleLiveSet } from '../src/store/workoutSetToggle';
import type { LiveWorkout, LogDraft, StrengthRow } from '../src/types';
import type { ToastAction } from '../src/store/types';
import type { WorkoutSummary } from '../src/ui/shared';
import { makePplSettings, makeTestState } from './helpers/makeState';
import { stubLocalStorage } from './helpers/storage';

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

describe('live workout inactivity auto-close', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('resuelve cierre y fin efectivo con/sin descanso activo, en pausa y borradores antiguos sin lastActivityAt', () => {
    const start = Date.UTC(2026, 10, 26, 10, 0, 0);
    const act = start + 25 * 60_000;

    // Sin descanso activo: cierra a lastActivityAt + 60 min
    const noRest: LiveWorkout = {
      date: '2026-11-26',
      day: 'Push',
      startedAt: start,
      lastActivityAt: act,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [{ name: 'Press de banca', note: '', done: true, sets: [{ w: 80, r: 8, done: true }] }],
    };
    expect(resolveLiveAutoCloseAt(noRest)).toBe(act + LIVE_INACTIVITY_TIMEOUT_MS);
    expect(resolveLiveEffectiveEndAt(noRest, act + LIVE_INACTIVITY_TIMEOUT_MS + 30_000)).toBe(act);

    // Con descanso corriendo (no pausado): la hora cuenta desde restUntil
    const restUntil = act + 120_000;
    const withRunningRest: LiveWorkout = {
      ...noRest,
      restStartedAt: act,
      restUntil,
    };
    expect(resolveLiveAutoCloseAt(withRunningRest)).toBe(restUntil + LIVE_INACTIVITY_TIMEOUT_MS);
    expect(resolveLiveEffectiveEndAt(withRunningRest, restUntil + LIVE_INACTIVITY_TIMEOUT_MS + 10_000)).toBe(restUntil);

    // Con descanso en pausa: cuenta desde lastActivityAt
    const withPausedRest: LiveWorkout = {
      ...noRest,
      restStartedAt: act - 10_000,
      restUntil: act + 600_000,
      restPausedRemSec: 60,
    };
    expect(resolveLiveAutoCloseAt(withPausedRest)).toBe(act + LIVE_INACTIVITY_TIMEOUT_MS);
    expect(resolveLiveEffectiveEndAt(withPausedRest, act + LIVE_INACTIVITY_TIMEOUT_MS)).toBe(act);

    // Retrocompatibilidad sin lastActivityAt: usa el máximo ex.meta.ts o startedAt
    const legacyMetaTs = start + 18 * 60_000;
    const legacyWithMeta: LiveWorkout = {
      date: '2026-11-26',
      day: 'Push',
      startedAt: start,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        { name: 'Press de banca', note: '', done: true, meta: { ts: legacyMetaTs }, sets: [{ w: 80, r: 8, done: true }] },
      ],
    };
    expect(resolveLiveLastActivityAt(legacyWithMeta)).toBe(legacyMetaTs);
    expect(resolveLiveAutoCloseAt(legacyWithMeta)).toBe(legacyMetaTs + LIVE_INACTIVITY_TIMEOUT_MS);

    const legacyEmpty: LiveWorkout = {
      ...legacyWithMeta,
      exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] }],
    };
    expect(resolveLiveLastActivityAt(legacyEmpty)).toBe(start);
  });

  it('actualiza lastActivityAt en acciones de serie, descanso y pickExercise pero no en clearPrevBanner ni toggleMenu', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.UTC(2026, 10, 26, 10, 0, 0);
    vi.setSystemTime(t0);

    let state = makeTestState({
      liveWorkout: {
        date: '2026-11-26',
        day: 'Push',
        startedAt: t0,
        lastActivityAt: t0,
        curIdx: 0,
        targetRestSec: 90,
        lastCompletedExIdx: 0,
        exercises: [
          { name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] },
        ],
      },
    });
    const actions = createLiveWorkoutActions({
      getState: () => state,
      saveLiveOnly: (next) => { state = { ...state, liveWorkout: next }; },
      commitLive: (next) => { state = { ...state, liveWorkout: next }; },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: () => {},
      askConfirm: async () => true,
      openNoteModal: () => {},
      showSummary: () => {},
    });

    vi.setSystemTime(t0 + 60_000);
    actions.clearPrevBanner();
    expect(state.liveWorkout?.lastActivityAt).toBe(t0);

    vi.setSystemTime(t0 + 120_000);
    actions.toggleMenu();
    expect(state.liveWorkout?.lastActivityAt).toBe(t0);

    vi.setSystemTime(t0 + 180_000);
    actions.updateWeight(0, 0, '82.5', false);
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 180_000);

    vi.setSystemTime(t0 + 240_000);
    actions.updateReps(0, 0, '10', false);
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 240_000);

    vi.setSystemTime(t0 + 300_000);
    actions.toggleSet(0, 0);
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 300_000);

    vi.setSystemTime(t0 + 360_000);
    actions.startRest(90);
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 360_000);

    vi.setSystemTime(t0 + 420_000);
    actions.adjustRest(15);
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 420_000);

    vi.setSystemTime(t0 + 440_000);
    actions.togglePauseRest();
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 440_000);

    vi.setSystemTime(t0 + 540_000);
    actions.stopRest();
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 540_000);

    vi.setSystemTime(t0 + 600_000);
    actions.openPicker('add');
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 540_000);

    vi.setSystemTime(t0 + 660_000);
    await actions.pickExercise('Press inclinado');
    expect(state.liveWorkout?.lastActivityAt).toBe(t0 + 660_000);
  });

  it('closeIfInactive no cierra antes de 1 h, guarda recortando durMin/restSec sin confirmar y avisa según pestaña', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.UTC(2026, 10, 26, 10, 0, 0);
    const lastSetAt = start + 28 * 60_000;
    const restUntil = lastSetAt + 2 * 60_000; // Fin efectivo: 30 min exactos
    vi.setSystemTime(start);

    const makeHarness = (tab: string) => {
      const toasts: Array<{ msg: string; action?: ToastAction }> = [];
      const summaries: WorkoutSummary[] = [];
      let syncCount = 0;
      let confirmCount = 0;
      let state = makeTestState({
        tab,
        liveWorkout: {
          date: '2026-11-26',
          day: 'Push',
          startedAt: start,
          lastActivityAt: lastSetAt,
          curIdx: 0,
          targetRestSec: 90,
          restStartedAt: lastSetAt,
          restUntil,
          restRef: { ei: 0, si: 0 },
          exercises: [
            {
              name: 'Press de banca',
              note: '',
              done: true,
              meta: { ts: lastSetAt },
              sets: [
                { w: 80, r: 8, done: true },
                { w: 80, r: 8, done: false },
              ],
            },
          ],
        },
      });
      const actions = createLiveWorkoutActions({
        getState: () => state,
        saveLiveOnly: (next) => { state = { ...state, liveWorkout: next }; },
        commitLive: (next) => { state = { ...state, liveWorkout: next }; },
        reload: async () => {
          const rows = await getAll<StrengthRow>('strength');
          state = { ...state, strength: rows, analysis: analyze(rows, state.settings) };
        },
        setTab: (t) => { state = { ...state, tab: t }; },
        queueSync: () => { syncCount++; },
        toast: (msg, action) => { toasts.push({ msg, action }); },
        askConfirm: async () => { confirmCount++; return false; },
        openNoteModal: () => {},
        showSummary: (s) => { summaries.push(s); },
      });
      return {
        getState: () => state,
        setTour: (active: boolean) => {
          state = { ...state, tour: active ? { stepIdx: 0, returnTab: 'home' } : undefined };
        },
        actions,
        toasts,
        summaries,
        getSyncCount: () => syncCount,
        getConfirmCount: () => confirmCount,
      };
    };

    // Caso 1: en otra pestaña ('home')
    const otherTab = makeHarness('home');
    expect(await otherTab.actions.closeIfInactive(restUntil + LIVE_INACTIVITY_TIMEOUT_MS - 1)).toBe('none');
    expect(otherTab.getState().liveWorkout).toBeDefined();

    // Durante tour activo tampoco debe cerrar
    otherTab.setTour(true);
    expect(await otherTab.actions.closeIfInactive(restUntil + LIVE_INACTIVITY_TIMEOUT_MS + 120_000)).toBe('none');
    otherTab.setTour(false);

    const expiredAt = restUntil + LIVE_INACTIVITY_TIMEOUT_MS + 30 * 60_000;
    expect(await otherTab.actions.closeIfInactive(expiredAt)).toBe('saved');

    const rows = await getAll<StrengthRow>('strength');
    expect(rows).toHaveLength(1);
    expect(rows[0].durMin).toBe(30);
    expect(rows[0].sets).toEqual([{ w: 80, r: 8, restSec: 120 }]);
    expect(otherTab.getState().liveWorkout).toBeUndefined();
    expect(otherTab.getConfirmCount()).toBe(0);
    expect(otherTab.getSyncCount()).toBe(1);
    expect(otherTab.summaries).toHaveLength(0);
    expect(otherTab.toasts.at(-1)?.action?.label).toBe('Ver resumen');
    otherTab.toasts.at(-1)?.action?.onAction();
    expect(otherTab.summaries[0]?.durationMin).toBe(30);

    // Caso 2: estando en 'workout' sin modal abierto, abre resumen directamente
    await wipeAll();
    const onWorkout = makeHarness('workout');
    expect(await onWorkout.actions.closeIfInactive(expiredAt)).toBe('saved');
    expect(onWorkout.summaries).toHaveLength(1);
    expect(onWorkout.summaries[0]?.durationMin).toBe(30);
    expect(onWorkout.toasts.at(-1)?.action).toBeUndefined();
  });

  it('closeIfInactive descarta borradores sin series completadas sin escribir en IndexedDB', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.UTC(2026, 10, 26, 10, 0, 0);
    const toasts: string[] = [];
    let state = makeTestState({
      liveWorkout: {
        date: '2026-11-26',
        day: 'Push',
        startedAt: start,
        lastActivityAt: start,
        curIdx: 0,
        targetRestSec: 90,
        exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] }],
      },
    });
    const actions = createLiveWorkoutActions({
      getState: () => state,
      saveLiveOnly: (next) => { state = { ...state, liveWorkout: next }; },
      commitLive: (next) => { state = { ...state, liveWorkout: next }; },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: (msg) => { toasts.push(msg); },
      askConfirm: async () => true,
      openNoteModal: () => {},
      showSummary: () => {},
    });

    expect(await actions.closeIfInactive(start + LIVE_INACTIVITY_TIMEOUT_MS)).toBe('discarded');
    expect(state.liveWorkout).toBeUndefined();
    expect(await getAll<StrengthRow>('strength')).toEqual([]);
    expect(toasts.at(-1)).toContain('1 h de inactividad');
  });

  it('createLiveInactivityMonitor programa a 1 h, reprograma al actualizar lastActivityAt y dispara checkNow tras suspensión', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const t0 = Date.UTC(2026, 10, 26, 10, 0, 0);
    vi.setSystemTime(t0);

    let live: LiveWorkout | undefined = {
      date: '2026-11-26',
      day: 'Push',
      startedAt: t0,
      lastActivityAt: t0,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] }],
    };
    const onExpire = vi.fn(() => { live = undefined; });
    const monitor = createLiveInactivityMonitor({ getLive: () => live, onExpire });

    monitor.sync();
    vi.advanceTimersByTime(30 * 60_000);
    expect(onExpire).not.toHaveBeenCalled();

    // Simulamos saveLiveOnly sin re-render: actualiza lastActivityAt y llama sync()
    live = { ...live, lastActivityAt: Date.now() };
    monitor.sync();

    vi.advanceTimersByTime(31 * 60_000);
    expect(onExpire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(29 * 60_000 + 100);
    await Promise.resolve();
    expect(onExpire).toHaveBeenCalledTimes(1);

    // Salto de reloj en suspensión (+3 h): checkNow() dispara inmediatamente
    const t2 = Date.UTC(2026, 10, 26, 15, 0, 0);
    vi.setSystemTime(t2);
    live = {
      date: '2026-11-26',
      day: 'Push',
      startedAt: t2,
      lastActivityAt: t2,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] }],
    };
    monitor.sync();
    vi.setSystemTime(t2 + 3 * LIVE_INACTIVITY_TIMEOUT_MS);
    monitor.checkNow();
    await Promise.resolve();
    expect(onExpire).toHaveBeenCalledTimes(2);

    monitor.dispose();
  });
});

describe('sugerencias, confirmaciones y Deshacer en workout/log', () => {
  it('quickExSuggestions prioriza músculos principales y el sustituido en swap', () => {
    const pplBase = makePplSettings();
    const settings = makePplSettings({
      routines: {
        ...pplBase.routines,
        Push: [
          { name: 'Press de banca', sets: 3, reps: 8 },
          { name: 'Press militar', sets: 3, reps: 10 },
          { name: 'Abdominales en máquina', sets: 3, reps: 15 },
        ],
      },
      muscles: {
        ...DEFAULT_MUSCLES,
        'Press de banca': { p: 'Pecho', s: ['Hombro', 'Tríceps'] },
        'Press militar': { p: 'Hombro', s: ['Tríceps'] },
        'Abdominales en máquina': { p: 'Abdomen', s: [] },
        'Abdominales (crunches)': { p: 'Abdomen', s: [] },
        'Press inclinado con mancuernas': { p: 'Pecho', s: ['Hombro', 'Tríceps'] },
      },
    });
    const state = makeTestState({ settings });
    const pushSugg = quickExSuggestions(state, 'Push', ['Press de banca', 'Press militar', 'Abdominales en máquina'], 6);
    expect(pushSugg.quick.length).toBeGreaterThan(0);
    expect(pushSugg.quick.every((n) => musclesOf(n, settings)?.p !== 'Abdomen')).toBe(true);

    const swapSugg = quickExSuggestions(
      state,
      'Push',
      ['Press de banca', 'Press militar', 'Abdominales en máquina'],
      6,
      'Press de banca',
    );
    expect(swapSugg.quick.length).toBeGreaterThan(0);
    expect(swapSugg.quick.every((n) => musclesOf(n, settings)?.p === 'Pecho')).toBe(true);
  });

  it('workoutActions.save pide confirmación en sesión parcial y aborta si el usuario cancela', async () => {
    const state = makeTestState();
    let live: LiveWorkout = {
      ...initLiveWorkout(state, 'Push'),
      exercises: [
        { name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: true }, { w: 80, r: 8, done: false }] },
      ],
    };
    const confirmTitles: string[] = [];
    const actions = createLiveWorkoutActions({
      getState: () => ({ ...state, liveWorkout: live }),
      saveLiveOnly: (next) => { if (next) live = next; },
      commitLive: (next) => { if (next) live = next; },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: () => {},
      askConfirm: async (opts) => { confirmTitles.push(opts.title); return false; },
      openNoteModal: () => {},
      showSummary: () => {},
    });

    await actions.save();
    expect(confirmTitles).toEqual(['Terminar entrenamiento']);
    expect(live.exercises[0].sets[0].done).toBe(true);
  });

  it('soporta Deshacer en removeExercise (log) y delSet (live)', () => {
    const state = makeTestState();
    let lastAction: ToastAction | undefined;

    let draft = initLogDraft(state, 'Push', '2026-11-15');
    const initialCount = draft.exercises.length;
    const firstExName = draft.exercises[0].name;
    const logSetActions = createLogSetActions(
      () => draft,
      (next) => { if (next) draft = next; },
      (_msg, action) => { lastAction = action; },
    );
    logSetActions.removeExercise(0);
    expect(draft.exercises.length).toBe(initialCount - 1);
    expect(lastAction?.label).toBe('Deshacer');
    lastAction?.onAction();
    expect(draft.exercises.length).toBe(initialCount);
    expect(draft.exercises[0].name).toBe(firstExName);

    let live = initLiveWorkout(state, 'Push');
    const initialSets = live.exercises[0].sets.length;
    const workoutSetActions = createWorkoutSetActions(
      () => live,
      (next) => { if (next) live = next; },
      (next) => { if (next) live = next; },
      (_msg, action) => { lastAction = action; },
    );
    workoutSetActions.delSet(0, 1);
    expect(live.exercises[0].sets.length).toBe(initialSets - 1);
    lastAction?.onAction();
    expect(live.exercises[0].sets.length).toBe(initialSets);
  });

  it('pickExercise en modo swap pide confirmación cuando hay series completadas y conserva el ejercicio si cancela', async () => {
    const state = makeTestState();
    let live: LiveWorkout = {
      ...initLiveWorkout(state, 'Push'),
      pickerMode: 'swap',
      exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: true }] }],
    };
    const confirmTitles: string[] = [];
    const actions = createLiveWorkoutActions({
      getState: () => ({ ...state, liveWorkout: live }),
      saveLiveOnly: (next) => { if (next) live = next; },
      commitLive: (next) => { if (next) live = next; },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: () => {},
      askConfirm: async (opts) => { confirmTitles.push(opts.title); return false; },
      openNoteModal: () => {},
      showSummary: () => {},
    });

    await actions.pickExercise('Press inclinado con mancuernas');
    expect(confirmTitles).toEqual(['Cambiar ejercicio con series marcadas']);
    expect(live.exercises[0].name).toBe('Press de banca');
  });

  it('cicla y recuerda el incremento de peso por ejercicio en localStorage', () => {
    stubLocalStorage();
    try {
      expect(getExerciseWeightStep('Curl mancuernas')).toBe(2.5);
      expect(cycleExerciseWeightStep('Curl mancuernas')).toBe(5);
      expect(getExerciseWeightStep('curl mancuernas')).toBe(5);
      expect(getExerciseWeightStep('Press de banca')).toBe(2.5);
      expect(cycleExerciseWeightStep('Curl mancuernas')).toBe(1);
      expect(cycleExerciseWeightStep('Curl mancuernas')).toBe(2);
      expect(cycleExerciseWeightStep('Curl mancuernas')).toBe(2.5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('usa settings como única fuente de verdad y migra localStorage legado una sola vez con migrateLocalWeightSteps', () => {
    stubLocalStorage();
    try {
      cycleExerciseWeightStep('Jalón al pecho'); // 2.5 -> 5 en localStorage
      // Con settings pasado (aunque weightSteps sea undefined), no filtra localStorage legado
      expect(getExerciseWeightStep('Jalón al pecho', { weightSteps: undefined })).toBe(2.5);
      // mergeExerciseWeightStep es puro sobre prev (no mezcla localStorage)
      expect(mergeExerciseWeightStep(undefined, 'Curl martillo', 2)).toEqual({
        'curl martillo': 2,
      });

      // La migración explícita sí recoge localStorage cuando Settings.weightSteps es undefined
      const migrated = migrateLocalWeightSteps(undefined);
      expect(migrated).toEqual({ 'jalon al pecho': 5 });
      expect(migrateLocalWeightSteps({})).toBeUndefined();

      clearLocalWeightSteps();
      expect(getExerciseWeightStep('Jalón al pecho')).toBe(2.5);

      // Si Settings define un valor explícito, se lee directamente
      expect(getExerciseWeightStep('Jalón al pecho', { weightSteps: { 'jalon al pecho': 1 } })).toBe(1);
      // Volver al valor por defecto (2.5) elimina la entrada del mapa
      expect(mergeExerciseWeightStep({ 'jalon al pecho': 5, 'curl martillo': 2 }, 'Curl martillo', 2.5)).toEqual({
        'jalon al pecho': 5,
      });
      expect(mergeExerciseWeightStep({ 'curl martillo': 2 }, 'Curl martillo', 2.5)).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('genera series de calentamiento escaladas, redondeadas al paso y deduplicadas', () => {
    expect(buildWarmupSets(0, 2.5)).toEqual([]);
    expect(buildWarmupSets(80, 2.5)).toEqual([
      { w: 40, r: 8, done: false, kind: 'W' },
      { w: 55, r: 5, done: false, kind: 'W' },
      { w: 67.5, r: 2, done: false, kind: 'W' },
    ]);
    expect(buildWarmupSets(20, 2)).toEqual([
      { w: 12, r: 8, done: false, kind: 'W' },
      { w: 16, r: 4, done: false, kind: 'W' },
    ]);
    expect(buildWarmupSets(10, 5)).toEqual([
      { w: 5, r: 8, done: false, kind: 'W' },
    ]);
  });

  it('addWarmupSets inserta series W arriba, desplaza restRef.si, bloquea duplicados y permite deshacer', () => {
    const state = makeTestState();
    let live: LiveWorkout = {
      ...initLiveWorkout(state, 'Push'),
      exercises: [
        { name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] },
      ],
      restRef: { ei: 0, si: 0 },
    };
    let lastAction: ToastAction | undefined;
    const actions = createWorkoutSetActions(
      () => live,
      (next) => { if (next) live = next; },
      (next) => { if (next) live = next; },
      (_msg, action) => { lastAction = action; },
    );

    actions.addWarmupSets(0, 2.5);
    expect(live.exercises[0].sets.map((s) => `${s.kind ?? 'S'}:${s.w}x${s.r}`)).toEqual([
      'W:40x8',
      'W:55x5',
      'W:67.5x2',
      'S:80x8',
    ]);
    expect(live.restRef).toEqual({ ei: 0, si: 3 });

    // No inserta duplicados si ya existen series W
    actions.addWarmupSets(0, 2.5);
    expect(live.exercises[0].sets).toHaveLength(4);

    // Deshacer restaura las series y el índice de restRef
    lastAction?.onAction();
    expect(live.exercises[0].sets).toHaveLength(1);
    expect(live.exercises[0].sets[0].w).toBe(80);
    expect(live.restRef).toEqual({ ei: 0, si: 0 });
  });

  it('prioriza descanso del ejercicio en vivo sobre rutina y permite guardar en rutina', () => {
    const settings = makePplSettings();
    settings.routines.Push[0] = { ...settings.routines.Push[0], restSec: 120 };
    const state = makeTestState({ settings });
    let live: LiveWorkout = {
      ...initLiveWorkout(state, 'Push'),
      targetRestSec: 90,
    };
    const savedRoutineRests: Array<{ day: string; name: string; restSec: number }> = [];
    const actions = createLiveWorkoutActions({
      getState: () => ({ ...state, liveWorkout: live }),
      saveLiveOnly: (next) => { if (next) live = next; },
      commitLive: (next) => { if (next) live = next; },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: () => {},
      askConfirm: async () => true,
      openNoteModal: () => {},
      saveRoutineRestSec: (day, name, restSec) => { savedRoutineRests.push({ day, name, restSec }); },
      showSummary: () => {},
    });

    actions.setExerciseRestSec(0, 180);
    expect(live.exercises[0].restSec).toBe(180);

    // Al completar serie usa 180s en lugar de los 120s de rutina o 90s globales
    const before = Date.now();
    actions.toggleSet(0, 0);
    const diffSec = Math.round(((live.restUntil ?? before) - before) / 1000);
    expect(diffSec).toBeGreaterThanOrEqual(178);
    expect(diffSec).toBeLessThanOrEqual(182);

    actions.saveExerciseRestToRoutine(0, 150);
    expect(live.exercises[0].restSec).toBe(150);
    expect(savedRoutineRests).toEqual([{ day: 'Push', name: settings.routines.Push[0].name, restSec: 150 }]);
  });

  it('removeExercise en vivo limpia superseries, ajusta curIdx/restRef, pide confirmar si hay hechas y permite deshacer si no', async () => {
    const state = makeTestState();
    let live: LiveWorkout = {
      ...initLiveWorkout(state, 'Push'),
      curIdx: 1,
      exercises: [
        { name: 'Press de banca', note: '', done: false, supersetId: 'ss-1', sets: [{ w: 80, r: 8, done: false }] },
        { name: 'Aperturas', note: '', done: false, supersetId: 'ss-1', sets: [{ w: 14, r: 12, done: false }] },
        { name: 'Fondos', note: '', done: false, sets: [{ w: 0, r: 10, done: true }] },
      ],
      restRef: { ei: 2, si: 0 },
    };
    let lastAction: ToastAction | undefined;
    const confirmCalls: string[] = [];
    let allowConfirm = false;
    const actions = createLiveWorkoutActions({
      getState: () => ({ ...state, liveWorkout: live }),
      saveLiveOnly: (next) => { if (next) live = next; },
      commitLive: (next) => { if (next) live = next; },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: (_msg, action) => { lastAction = action; },
      askConfirm: async (opts) => { confirmCalls.push(opts.title); return allowConfirm; },
      openNoteModal: () => {},
      showSummary: () => {},
    });

    // Ejercicio con series hechas pide confirmación y no se borra si cancela
    await actions.removeExercise(2);
    expect(confirmCalls).toEqual(['¿Quitar ejercicio?']);
    expect(live.exercises).toHaveLength(3);

    // Ejercicio sin series hechas se quita sin confirmar, limpia la superserie de la pareja y reajusta restRef
    await actions.removeExercise(1);
    expect(live.exercises.map((e) => e.name)).toEqual(['Press de banca', 'Fondos']);
    expect(live.exercises[0].supersetId).toBeUndefined();
    expect(live.restRef).toEqual({ ei: 1, si: 0 });
    expect(lastAction?.label).toBe('Deshacer');

    // Deshacer restaura ejercicio y vínculo de superserie
    lastAction?.onAction();
    expect(live.exercises.map((e) => e.name)).toEqual(['Press de banca', 'Aperturas', 'Fondos']);
    expect(live.exercises[0].supersetId).toBe('ss-1');
    expect(live.exercises[1].supersetId).toBe('ss-1');
    expect(live.restRef).toEqual({ ei: 2, si: 0 });

    // Confirmando sí elimina el ejercicio con series hechas
    allowConfirm = true;
    await actions.removeExercise(2);
    expect(live.exercises.map((e) => e.name)).toEqual(['Press de banca', 'Aperturas']);
  });

  it('buildWorkoutSummary respeta el orden real de ejecución (meta.ts)', () => {
    const state = makeTestState();
    const live: LiveWorkout = {
      ...initLiveWorkout(state, 'Push'),
      exercises: [
        { name: 'Press de banca', note: '', done: true, meta: { ts: 3000 }, sets: [{ w: 80, r: 8, done: true }] },
        { name: 'Fondos', note: '', done: true, meta: { ts: 1000 }, sets: [{ w: 0, r: 10, done: true }] },
        { name: 'Aperturas', note: '', done: true, meta: { ts: 2000 }, sets: [{ w: 14, r: 12, done: true }] },
      ],
    };
    const summary = buildWorkoutSummary(state, live, 3, 'sess-order', Date.now());
    expect(summary.exerciseItems?.map((i) => i.name)).toEqual(['Fondos', 'Aperturas', 'Press de banca']);
  });

  it('buildWorkoutSummary sobre LogDraft sin startedAt omite durationMin si no hay meta.durMin y la suma si existe', () => {
    const state = makeTestState();
    const withoutDur: LogDraft = {
      date: '2026-12-01',
      day: 'Push',
      exercises: [
        { name: 'Press de banca', note: '', done: true, sets: [{ w: 80, r: 8, done: true }] },
      ],
    };
    const s1 = buildWorkoutSummary(state, withoutDur, 1, 'manual-2026-12-01-push');
    expect(s1.date).toBe('2026-12-01');
    expect(s1.durationMin).toBeUndefined();

    const withDur: LogDraft = {
      date: '2026-12-02',
      day: 'Push',
      exercises: [
        { name: 'Press de banca', note: '', done: true, meta: { durMin: 24.4 }, sets: [{ w: 80, r: 8, done: true }] },
        { name: 'Fondos', note: '', done: true, meta: { durMin: 18.2 }, sets: [{ w: 0, r: 10, done: true }] },
      ],
    };
    const s2 = buildWorkoutSummary(state, withDur, 2, 'manual-2026-12-02-push');
    expect(s2.date).toBe('2026-12-02');
    expect(s2.durationMin).toBe(43);
  });

  it('saveSession muestra showSummary en sesiones nuevas y toast en ediciones existentes', async () => {
    const settings = makePplSettings();
    let state = makeTestState({ settings, strength: [], analysis: analyze([], settings) });
    let draft: LogDraft | undefined = {
      ...initLogDraft(state, 'Push', '2026-12-05'),
      // Simula que logSetActions marcó startedAt al completar la primera serie
      startedAt: Date.now() - 5000,
      exercises: [
        {
          name: 'Press de banca',
          note: '',
          done: true,
          sets: [
            { w: 80, r: 8, done: true },
            { w: 80, r: 8, done: true },
          ],
        },
      ],
    };
    state = { ...state, logDraft: draft };

    const summaries: WorkoutSummary[] = [];
    const toasts: string[] = [];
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
        setTab: () => {},
        queueSync: () => {},
        toast: (msg) => { toasts.push(msg); },
        askConfirm: async () => true,
        showSummary: (summary) => { summaries.push(summary); },
      },
      () => draft!,
      async () => true,
    );

    // 1. Sesión nueva: abre showSummary sin durationMin ni toast genérico
    await historyActions.saveSession();
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      sessionId: 'manual-2026-12-05-push',
      date: '2026-12-05',
      day: 'Push',
      exercises: 1,
      sets: 2,
      tonnageKg: 1280,
    });
    expect(summaries[0].durationMin).toBeUndefined();
    expect(toasts).toHaveLength(0);

    // 2. Edición de sesión ya guardada: no abre showSummary, muestra toast
    const reopened = initLogDraft(state, 'Push', '2026-12-05', 'manual-2026-12-05-push');
    draft = {
      ...reopened,
      exercises: reopened.exercises.map((ex, ei) =>
        ei === 0 ? { ...ex, sets: ex.sets.map((s) => ({ ...s, w: 82.5, done: true })) } : ex,
      ),
    };
    state = { ...state, logDraft: draft };

    await historyActions.saveSession();
    expect(summaries).toHaveLength(1);
    expect(toasts).toHaveLength(1);
  });

  it('logSetActions.addWarmupSets inserta calentamiento arriba y permite deshacerlo', () => {
    let draft: LogDraft = {
      date: '2026-11-29',
      day: 'Push',
      dirty: false,
      exercises: [
        { name: 'Press de banca', done: false, note: '', sets: [{ w: 80, r: 8, done: false }] },
      ],
    };
    let lastAction: ToastAction | undefined;
    const setActions = createLogSetActions(
      () => draft,
      (next) => { if (next) draft = next; },
      (_msg, action) => { lastAction = action; },
    );

    setActions.addWarmupSets(0, 2.5);
    const warmCount = draft.exercises[0].sets.filter((s) => s.kind === 'W').length;
    expect(warmCount).toBe(3);
    expect(draft.exercises[0].sets.slice(0, 3).map((s) => s.kind)).toEqual(['W', 'W', 'W']);
    expect(draft.exercises[0].sets[3]).toEqual({ w: 80, r: 8, done: false });
    expect(lastAction?.label).toBe('Deshacer');

    lastAction!.onAction();
    expect(draft.exercises[0].sets).toEqual([{ w: 80, r: 8, done: false }]);
  });
});

describe('deleteHistorySession undo & syncMeta', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deleteHistorySession ofrece Deshacer y restaura filas en IndexedDB limpiando tombstone local', async () => {
    const row: StrengthRow = {
      id: 'manual-2026-11-28-push-press',
      sessionId: 'manual-2026-11-28-push',
      ts: Date.UTC(2026, 10, 28, 10, 0, 0),
      date: '2026-11-28',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [{ w: 80, r: 8 }],
    };
    await putMany('strength', [row]);
    let state = makeTestState({ strength: [row] });
    const messages: string[] = [];
    let undoAction: ToastAction | undefined;
    let queueCalls = 0;

    const historyActions = createLogHistoryActions(
      {
        getState: () => state,
        commitDraft: () => {},
        reload: async () => {
          const rows = await getAll<StrengthRow>('strength');
          state = { ...state, strength: rows, analysis: analyze(rows, state.settings) };
        },
        setTab: () => {},
        queueSync: () => { queueCalls++; },
        toast: (msg, action) => {
          messages.push(msg);
          if (action) undoAction = action;
        },
        askConfirm: async () => true,
      },
      () => initLogDraft(state, 'Push', '2026-11-28'),
      async () => true,
    );

    await historyActions.deleteHistorySession(row.sessionId, row.date);
    const bId = bucketIdFor('strength', row.date);
    const deletedAt = loadSyncMeta().deleted[bId]?.[row.id];
    expect(deletedAt).toBeTypeOf('number');
    expect(await getAll<StrengthRow>('strength')).toEqual([]);
    expect(undoAction?.label).toBe('Deshacer');
    expect(undoAction?.durationMs).toBe(8000);

    undoAction!.onAction();
    await vi.waitFor(() => {
      expect(messages.at(-1)).toBe('Sesión restaurada.');
    });
    expect(await getAll<StrengthRow>('strength')).toEqual([row]);
    const afterMeta = loadSyncMeta();
    expect(afterMeta.deleted[bId]?.[row.id]).toBeUndefined();
    expect(afterMeta.dirtyKeys[bId]?.[row.id]).toBeGreaterThan(deletedAt!);
    expect(queueCalls).toBe(2);
  });

  it('sesión restaurada con Deshacer sobrevive a mergeBucket frente a tombstone remoto en Firestore', async () => {
    const row: StrengthRow = {
      id: 'manual-2026-11-29-push-press',
      sessionId: 'manual-2026-11-29-push',
      ts: Date.UTC(2026, 10, 29, 10, 0, 0),
      date: '2026-11-29',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [{ w: 85, r: 6 }],
    };
    await putMany('strength', [row]);
    let state = makeTestState({ strength: [row] });
    let undoAction: ToastAction | undefined;

    const historyActions = createLogHistoryActions(
      {
        getState: () => state,
        commitDraft: () => {},
        reload: async () => {
          const rows = await getAll<StrengthRow>('strength');
          state = { ...state, strength: rows, analysis: analyze(rows, state.settings) };
        },
        setTab: () => {},
        queueSync: () => {},
        toast: (_msg, action) => { if (action) undoAction = action; },
        askConfirm: async () => true,
      },
      () => initLogDraft(state, 'Push', '2026-11-29'),
      async () => true,
    );

    await historyActions.deleteHistorySession(row.sessionId, row.date);
    const bId = bucketIdFor('strength', row.date);
    const deletedAt = loadSyncMeta().deleted[bId][row.id];

    undoAction!.onAction();
    await vi.waitFor(async () => {
      expect(await getAll<StrengthRow>('strength')).toEqual([row]);
    });

    const mergeRes = mergeBucket({
      kind: 'strength',
      localItems: { [row.id]: row },
      remoteBucket: {
        kind: 'strength',
        items: {},
        deleted: { [row.id]: deletedAt },
        updatedAt: deletedAt,
      },
      localDirtyKeys: loadSyncMeta().dirtyKeys[bId] ?? {},
      localDeleted: loadSyncMeta().deleted[bId] ?? {},
      lastSyncedAt: deletedAt,
      now: deletedAt + 50,
    });
    expect(mergeRes.merged[row.id]).toEqual(row);
    expect(mergeRes.deleted[row.id]).toBeUndefined();
    expect(mergeRes.toDeleteLocally).toEqual([]);
    expect(mergeRes.pushRemote).toBe(true);
  });

  it('deleteHistorySession + Deshacer restaura filas en memoria en demoMode sin escribir en IndexedDB', async () => {
    const row: StrengthRow = {
      id: 'demo-2026-11-29-push',
      sessionId: 'demo-session',
      ts: Date.UTC(2026, 10, 29, 12, 0, 0),
      date: '2026-11-29',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [{ w: 70, r: 10 }],
    };
    const state = makeTestState({ strength: [row], demoMode: true });
    let undoAction: ToastAction | undefined;

    const historyActions = createLogHistoryActions(
      {
        getState: () => state,
        commitDraft: () => {},
        reload: async () => {},
        setTab: () => {},
        queueSync: () => {},
        toast: (_msg, action) => { if (action) undoAction = action; },
        askConfirm: async () => true,
      },
      () => initLogDraft(state, 'Push', '2026-11-29'),
      async () => true,
    );

    await historyActions.deleteHistorySession(row.sessionId, row.date);
    expect(state.strength).toEqual([]);
    expect(await getAll<StrengthRow>('strength')).toEqual([]);

    undoAction!.onAction();
    await vi.waitFor(() => {
      expect(state.strength).toEqual([row]);
    });
    expect(await getAll<StrengthRow>('strength')).toEqual([]);
  });
});
