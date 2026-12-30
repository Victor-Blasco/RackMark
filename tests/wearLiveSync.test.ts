import 'fake-indexeddb/auto';
import { Capacitor } from '@capacitor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWearController } from '../src/app/wearController';
import { analyze } from '../src/lib/analysis';
import { getAll, wipeAll } from '../src/lib/db';
import { nativeWearSync } from '../src/lib/nativeBridge';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import {
  buildLiveSessionId,
  countRemoteLiveSets,
  liveWorkoutToWearLiveState,
  parseWearLiveHrPulse,
  parseWearLiveState,
  REMOTE_LIVE_MAX_AGE_MS,
  resolveIncomingWatchLiveState,
  wearLiveStateToLiveWorkout,
  type WearLiveStateV1,
} from '../src/lib/wearLiveSync';
import { createLiveWorkoutActions } from '../src/store/workoutActions';
import type { LiveWorkout, StrengthRow } from '../src/types';
import type { State } from '../src/ui/shared';

function makeLocalLive(overrides: Partial<LiveWorkout> = {}): LiveWorkout {
  return {
    sessionId: 'live-2026-12-29-empuje-abc',
    syncRev: 3,
    date: '2026-12-29',
    day: 'Empuje',
    startedAt: 1_767_000_000_000,
    lastActivityAt: 1_767_000_030_000,
    curIdx: 0,
    targetRestSec: 120,
    exercises: [
      {
        name: 'Press banca',
        done: false,
        note: 'Pausa 1s',
        supersetId: 'ss-1',
        restSec: 120,
        meta: { ts: 1_767_000_005_000 },
        sets: [
          { w: 60, r: 10, done: true, kind: 'W' },
          { w: 80, r: 8, done: false, rir: 1, kind: 'S' },
        ],
      },
    ],
    ...overrides,
  };
}

function makeWatchRemote(overrides: Partial<WearLiveStateV1> = {}): WearLiveStateV1 {
  return {
    schemaVersion: 1,
    sessionId: 'live-2026-12-29-empuje-abc',
    origin: 'watch',
    status: 'active',
    rev: 4,
    updatedAtMs: 1_767_000_040_000,
    date: '2026-12-29',
    day: 'Empuje',
    startedAtMs: 1_767_000_000_000,
    curExIdx: 0,
    curSetIdx: 1,
    targetRestSec: 120,
    hr: { currentBpm: 132, avgBpm: 126, maxBpm: 150, minBpm: 94 },
    exercises: [
      {
        name: 'Press banca',
        note: 'Pausa 1s',
        supersetId: 'ss-1',
        restSec: 120,
        startedAtMs: 1_767_000_005_000,
        sets: [
          { w: 60, r: 10, done: true, kind: 'W' },
          { w: 82.5, r: 8, done: true, rir: 1, kind: 'S' },
        ],
      },
    ],
    ...overrides,
  };
}

describe('wearLiveSync', () => {
  beforeEach(async () => {
    await wipeAll();
  });

  it('genera un sessionId estable y seguro para rutas de Data Layer', () => {
    const sid = buildLiveSessionId('2026-12-29', 'Empuje / A', 1_767_000_000_000);
    expect(sid).toMatch(/^live-2026-12-29-empuje-a-[a-z0-9]+$/);
    expect(sid).toBe(buildLiveSessionId('2026-12-29', 'Empuje / A', 1_767_000_000_000));
  });

  it('serializa e hidrata LiveWorkout preservando UI local efímera, descanso y superseries', () => {
    const local = makeLocalLive({
      restTotalSec: 120,
      restStartedAt: 1_767_000_030_000,
      restUntil: 1_767_000_150_000,
      restRef: { ei: 0, si: 0 },
      hr: { currentBpm: 128, avgBpm: 122, maxBpm: 145, minBpm: 90 },
    });
    const encoded = JSON.stringify(liveWorkoutToWearLiveState(local, 'active', 'phone', 1_767_000_031_000));
    const parsed = parseWearLiveState(encoded);
    expect(parsed).not.toBeNull();
    expect(parsed?.rest?.totalSec).toBe(120);
    expect(parsed?.hr?.avgBpm).toBe(122);
    expect(parsed?.exercises[0].supersetId).toBe('ss-1');

    const hydrated = wearLiveStateToLiveWorkout(
      parsed!,
      makeLocalLive({ pickerMode: 'add', pickerQuery: 'curl', exMenuOpen: true }),
    );
    expect(hydrated.pickerMode).toBe('add');
    expect(hydrated.pickerQuery).toBe('curl');
    expect(hydrated.exMenuOpen).toBe(true);
    expect(hydrated.restUntil).toBe(1_767_000_150_000);
  });

  it('cuenta series hechas y totales de un estado remoto de forma consistente', () => {
    expect(countRemoteLiveSets(makeWatchRemote())).toEqual({ done: 2, total: 2 });
    const partial = makeWatchRemote({
      exercises: [
        {
          name: 'Press banca',
          sets: [
            { w: 60, r: 10, done: true },
            { w: 80, r: 8, done: false },
            { w: 80, r: 8 },
          ],
        },
      ],
    });
    expect(countRemoteLiveSets(partial)).toEqual({ done: 1, total: 3 });
  });

  it('ofrece handoff cuando el móvil está libre y la sesión del reloj está vigente', () => {
    const remote = makeWatchRemote();
    const decision = resolveIncomingWatchLiveState(undefined, remote, remote.updatedAtMs + 60_000);
    expect(decision.kind).toBe('offerHandoff');
  });

  it('ignora estados remotos activos caducados tras 3 horas', () => {
    const remote = makeWatchRemote();
    const decision = resolveIncomingWatchLiveState(
      undefined,
      remote,
      remote.updatedAtMs + REMOTE_LIVE_MAX_AGE_MS + 1,
    );
    expect(decision).toEqual({ kind: 'ignore', clearRemoteBanner: true });
  });

  it('aplica la actualización remota cuando la revisión del reloj es mayor', () => {
    const local = makeLocalLive({ syncRev: 3, lastActivityAt: 1_767_000_030_000 });
    const decision = resolveIncomingWatchLiveState(local, makeWatchRemote({ rev: 4 }), 1_767_000_050_000);
    expect(decision.kind).toBe('applyUpdate');
    if (decision.kind === 'applyUpdate') {
      expect(decision.nextLive.syncRev).toBe(4);
      expect(decision.nextLive.exercises[0].sets[1].w).toBe(82.5);
      expect(decision.nextLive.hr?.currentBpm).toBe(132);
    }
  });

  it('desempata por updatedAtMs cuando la revisión remota iguala la local', () => {
    const local = makeLocalLive({ syncRev: 3, lastActivityAt: 1_767_000_030_000 });
    const decision = resolveIncomingWatchLiveState(
      local,
      makeWatchRemote({ rev: 3, updatedAtMs: 1_767_000_035_000 }),
      1_767_000_050_000,
    );
    expect(decision.kind).toBe('applyUpdate');
  });

  it('ignora ecos y revisiones anteriores de la misma sesión', () => {
    const local = makeLocalLive({ syncRev: 3, lastActivityAt: 1_767_000_030_000 });
    const decision = resolveIncomingWatchLiveState(local, makeWatchRemote({ rev: 2 }), 1_767_000_050_000);
    expect(decision).toEqual({ kind: 'ignore', clearRemoteBanner: true });
  });

  it('reporta conflicto sin sobrescribir cuando ambos dispositivos tienen distinto sessionId', () => {
    const local = makeLocalLive();
    const decision = resolveIncomingWatchLiveState(
      local,
      makeWatchRemote({ sessionId: 'wear-other-session' }),
      1_767_000_050_000,
    );
    expect(decision.kind).toBe('conflict');
  });

  it('limpia la sesión local cuando el reloj notifica fin o descarte', () => {
    const local = makeLocalLive();
    const finished = resolveIncomingWatchLiveState(
      local,
      makeWatchRemote({ status: 'finished', rev: 5 }),
      1_767_000_050_000,
    );
    expect(finished).toEqual({ kind: 'clearLocal', reason: 'finished', sessionId: local.sessionId });

    const discarded = resolveIncomingWatchLiveState(
      local,
      makeWatchRemote({ status: 'discarded', rev: 5 }),
      1_767_000_050_000,
    );
    expect(discarded).toEqual({ kind: 'clearLocal', reason: 'discarded', sessionId: local.sessionId });
  });

  it('valida pulsos ligeros de FC y descarta payloads inválidos o sin métricas', () => {
    expect(parseWearLiveHrPulse(JSON.stringify({ sessionId: 'live-1', currentBpm: 141, avgBpm: 130 }))).toEqual({
      sessionId: 'live-1',
      currentBpm: 141,
      avgBpm: 130,
    });
    expect(parseWearLiveHrPulse(JSON.stringify({ sessionId: 'live-1' }))).toBeNull();
    expect(parseWearLiveHrPulse('{bad')).toBeNull();
  });

  it('propaga la FC del reloj y conserva el sessionId compartido al guardar desde el móvil', async () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    const live = makeLocalLive({
      hr: { currentBpm: 138, avgBpm: 129, maxBpm: 157, minBpm: 93 },
    });
    const state: State = {
      tab: 'workout',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      liveWorkout: live,
    };
    const endedCalls: string[] = [];
    const actions = createLiveWorkoutActions({
      getState: () => state,
      saveLiveOnly: (next) => { state.liveWorkout = next; },
      commitLive: (next) => { state.liveWorkout = next; },
      reload: async () => { state.strength = await getAll<StrengthRow>('strength'); },
      setTab: (tab) => { state.tab = tab; },
      queueSync: () => {},
      toast: () => {},
      askConfirm: async () => true,
      openNoteModal: () => {},
      showSummary: () => {},
      onLiveEnded: (ended, status) => { endedCalls.push(`${status}:${ended.sessionId}`); },
    });

    await actions.save();
    const saved = await getAll<StrengthRow>('strength');
    expect(saved).toHaveLength(1);
    expect(saved[0].sessionId).toBe('live-2026-12-29-empuje-abc');
    expect(saved[0].avgHr).toBe(129);
    expect(saved[0].maxHr).toBe(157);
    expect(saved[0].minHr).toBe(93);
    expect(endedCalls).toEqual(['finished:live-2026-12-29-empuje-abc']);
  });

  it('solicita confirmación antes de iniciar otra rutina cuando hay sesión activa en el reloj', async () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    const state: State = {
      tab: 'workout',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      remoteWearLive: makeWatchRemote(),
    };
    let confirmTitle = '';
    const actions = createLiveWorkoutActions({
      getState: () => state,
      saveLiveOnly: (next) => { state.liveWorkout = next; },
      commitLive: (next) => { state.liveWorkout = next; },
      reload: async () => {},
      setTab: (tab) => { state.tab = tab; },
      queueSync: () => {},
      toast: () => {},
      askConfirm: async (opts) => {
        confirmTitle = opts.title;
        return false;
      },
      openNoteModal: () => {},
      showSummary: () => {},
    });

    actions.start('Libre');
    await Promise.resolve();
    expect(confirmTitle).not.toBe('');
    expect(state.liveWorkout).toBeUndefined();
  });

  it('limpia el estado remoto del teléfono al descartar o finalizar desde el reloj y al reanudar sin entreno', async () => {
    const isNativeSpy = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const platformSpy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const clearSpy = vi.spyOn(nativeWearSync, 'clearLiveState').mockResolvedValue(true);
    const getRemoteSpy = vi.spyOn(nativeWearSync, 'getRemoteLiveState');
    let liveStateListener: ((ev: { json: string }) => void) | undefined;
    const subSpy = vi.spyOn(nativeWearSync, 'subscribeLiveStateChanged').mockImplementation((cb) => {
      liveStateListener = cb;
      return () => {};
    });
    const subHrSpy = vi.spyOn(nativeWearSync, 'subscribeLiveHrPulse').mockReturnValue(() => {});
    const subWorkoutSpy = vi.spyOn(nativeWearSync, 'subscribeWorkoutReceived').mockReturnValue(() => {});
    const subOpenSpy = vi.spyOn(nativeWearSync, 'subscribeOpenSession').mockReturnValue(() => {});
    const consumeSpy = vi.spyOn(nativeWearSync, 'consumePendingOpenSession').mockResolvedValue(null);
    const drainSpy = vi.spyOn(nativeWearSync, 'drainPendingWorkouts').mockResolvedValue([]);

    try {
      const settings = structuredClone(DEFAULT_SETTINGS);
      const state: State = {
        tab: 'workout',
        strength: [],
        cardio: [],
        measures: [],
        wellbeing: [],
        settings,
        analysis: analyze([], settings),
        sel: {},
        perimeter: 'arms',
        muscleSel: 'Pecho',
        liveWorkout: makeLocalLive(),
      };
      const ctrl = createWearController({
        state,
        reload: async () => {},
        render: () => {},
        renderChrome: () => {},
        toast: () => {},
        queueSync: () => {},
        navigateTab: (tab) => { state.tab = tab; },
        saveLive: (next) => { state.liveWorkout = next; },
        syncRestTimer: () => {},
        syncInactivity: () => {},
      });

      getRemoteSpy.mockResolvedValue(null);
      ctrl.initNativeListeners();
      await Promise.resolve();

      // Al iniciar con entreno activo no debe limpiar /rackmark/live/phone/v1
      expect(clearSpy).not.toHaveBeenCalled();

      // El reloj descarta la sesión activa -> limpia local y borra /rackmark/live/phone/v1
      liveStateListener?.({
        json: JSON.stringify(makeWatchRemote({ status: 'discarded', rev: 5 })),
      });
      expect(state.liveWorkout).toBeUndefined();
      expect(clearSpy).toHaveBeenCalledTimes(1);

      // Si vuelve a consultar sin entreno activo tras haber limpiado, no spamea deleteDataItems
      state.remoteWearLive = makeWatchRemote();
      await ctrl.pullRemoteLive();
      expect(clearSpy).toHaveBeenCalledTimes(1);
      expect(state.remoteWearLive).toBeUndefined();

      // Nuevo controlador sin entreno activo -> purga una sola vez restos zombi en el Data Layer
      clearSpy.mockClear();
      const idleState: State = {
        ...state,
        liveWorkout: undefined,
        remoteWearLive: makeWatchRemote(),
      };
      const idleCtrl = createWearController({
        state: idleState,
        reload: async () => {},
        render: () => {},
        renderChrome: () => {},
        toast: () => {},
        queueSync: () => {},
        navigateTab: (tab) => { idleState.tab = tab; },
        saveLive: (next) => { idleState.liveWorkout = next; },
        syncRestTimer: () => {},
        syncInactivity: () => {},
      });
      await idleCtrl.pullRemoteLive();
      await idleCtrl.pullRemoteLive();
      expect(clearSpy).toHaveBeenCalledTimes(1);
      expect(idleState.remoteWearLive).toBeUndefined();
    } finally {
      isNativeSpy.mockRestore();
      platformSpy.mockRestore();
      clearSpy.mockRestore();
      getRemoteSpy.mockRestore();
      subSpy.mockRestore();
      subHrSpy.mockRestore();
      subWorkoutSpy.mockRestore();
      subOpenSpy.mockRestore();
      consumeSpy.mockRestore();
      drainSpy.mockRestore();
    }
  });
});
