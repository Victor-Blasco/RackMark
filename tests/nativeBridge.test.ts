import { describe, expect, it, vi } from 'vitest';
import { analyze } from '../src/lib/analysis';
import {
  isNativeAndroid,
  nativeGoogleSignIn,
  nativeHealthSync,
  nativeWearSync,
  resetNativeRestTimerCache,
  resetNativeWearSnapshotCache,
  resolveRestNotificationContext,
  subscribeNativeRestTimerActions,
  syncNativeRestTimer,
  syncNativeWearSnapshot,
} from '../src/lib/nativeBridge';
import { DEFAULT_SETTINGS } from '../src/lib/seed';

describe('Capacitor native bridge', () => {
  it('en navegador web mantiene fallback seguro no-op', async () => {
    expect(isNativeAndroid()).toBe(false);
    resetNativeRestTimerCache();
    syncNativeRestTimer({
      date: '2026-12-13',
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      exercises: [],
      targetRestSec: 90,
      restUntil: Date.now() + 90_000,
    });
    const unsub = subscribeNativeRestTimerActions(() => {});
    unsub();

    const status = await nativeHealthSync.getStatus();
    expect(status).toEqual({
      healthConnectAvailable: false,
      healthConnectUpdateRequired: false,
      samsungSdkAvailable: false,
      grantedSources: [],
    });
    expect(await nativeHealthSync.requestPermissions('health_connect')).toBe(false);
    expect(await nativeHealthSync.sync('health_connect', 14)).toEqual({
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
    });
    expect(await nativeGoogleSignIn('client-id')).toBeNull();
    resetNativeWearSnapshotCache();
    expect(await nativeWearSync.getWatchStatus()).toEqual({
      wearApiAvailable: false,
      connectedNodes: 0,
      pendingWorkouts: 0,
    });
    expect(await nativeWearSync.drainPendingWorkouts()).toEqual([]);
    expect(await nativeWearSync.ackWorkout('wear-1')).toBe(false);
    expect(await nativeWearSync.consumePendingOpenSession()).toBeNull();
    const settings = structuredClone(DEFAULT_SETTINGS);
    expect(
      await syncNativeWearSnapshot({ settings, analysis: analyze([], settings) }),
    ).toEqual({
      sent: false,
      connectedNodes: 0,
    });
  });

  it('resolveRestNotificationContext apunta al siguiente ejercicio al completar todas las series del actual', () => {
    const base = {
      date: '2026-12-14',
      day: 'Push' as const,
      startedAt: 1000,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        {
          name: 'Press de banca',
          done: false,
          note: '',
          sets: [
            { w: 80, r: 8, done: true },
            { w: 80, r: 8, done: false },
          ],
        },
        {
          name: 'Aperturas en máquina',
          done: false,
          note: '',
          sets: [{ w: 50, r: 12, done: false }],
        },
      ],
    };

    expect(resolveRestNotificationContext(base)).toEqual({
      exerciseName: 'Press de banca',
      nextSetText: 'Siguiente: Serie 2 de 2 · 80 kg × 8',
      finishedText: 'Toca empezar la serie 2 de 2 · Press de banca',
    });

    const afterLastSet = {
      ...base,
      exercises: [
        {
          ...base.exercises[0],
          done: true,
          sets: [
            { w: 80, r: 8, done: true },
            { w: 80, r: 8, done: true },
          ],
        },
        base.exercises[1],
      ],
    };

    expect(resolveRestNotificationContext(afterLastSet)).toEqual({
      exerciseName: 'Aperturas en máquina',
      nextSetText: 'Siguiente: Serie 1 de 1 · 50 kg × 12',
      finishedText: 'Toca empezar Aperturas en máquina',
    });

    resetNativeRestTimerCache();
  });

  it('sincroniza transiciones running, adjust, pause, completed y skip del timer nativo sin ecos redundantes', async () => {
    const restTimerMock = {
      start: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn().mockResolvedValue(undefined),
      cancel: vi.fn().mockResolvedValue(undefined),
      addListener: vi.fn().mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) }),
    };

    vi.resetModules();
    vi.doMock('@capacitor/core', async () => {
      const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core');
      return {
        ...actual,
        Capacitor: {
          ...actual.Capacitor,
          isNativePlatform: () => true,
          getPlatform: () => 'android',
        },
        registerPlugin: (name: string) => (name === 'RestTimer' ? restTimerMock : {}),
      };
    });

    try {
      const bridge = await import('../src/lib/nativeBridge');
      bridge.resetNativeRestTimerCache();
      expect(bridge.isNativeAndroid()).toBe(true);

      const initialUntil = Date.now() + 90_000;
      const adjustedUntil = initialUntil + 15_000;
      const live = {
        date: '2026-12-14',
        day: 'Push' as const,
        startedAt: 1000,
        curIdx: 0,
        targetRestSec: 90,
        restUntil: initialUntil,
        exercises: [
          {
            name: 'Press de banca',
            done: false,
            note: '',
            sets: [
              { w: 80, r: 8, done: true },
              { w: 80, r: 8, done: false },
            ],
          },
        ],
      };

      // running prioriza restTotalSec sobre targetRestSec
      bridge.syncNativeRestTimer({ ...live, targetRestSec: 180, restTotalSec: 95 }, undefined, '#0F766E');
      expect(restTimerMock.start).toHaveBeenCalledWith(
        expect.objectContaining({
          restUntilMs: initialUntil,
          exerciseName: 'Press de banca',
          accentColor: '#0F766E',
          totalSec: 95,
        }),
      );

      // adjust originado desde notificación no reenvía start
      restTimerMock.start.mockClear();
      bridge.markNativeRestTimerFromAction(
        { type: 'adjust', deltaSec: 15, restUntilMs: adjustedUntil, totalSec: 105 },
        live,
        undefined,
        '#0F766E',
      );
      bridge.syncNativeRestTimer({ ...live, restUntil: adjustedUntil }, undefined, '#0F766E');
      expect(restTimerMock.start).not.toHaveBeenCalled();

      // transición a paused y deduplicación en estado pausado idéntico
      bridge.syncNativeRestTimer(
        { ...live, restUntil: undefined, restPausedRemSec: 45 },
        undefined,
        '#0F766E',
      );
      expect(restTimerMock.pause).toHaveBeenCalledWith(
        expect.objectContaining({
          remSec: 45,
          exerciseName: 'Press de banca',
          accentColor: '#0F766E',
        }),
      );
      restTimerMock.pause.mockClear();
      bridge.syncNativeRestTimer(
        { ...live, restUntil: undefined, restPausedRemSec: 45 },
        undefined,
        '#0F766E',
      );
      expect(restTimerMock.pause).not.toHaveBeenCalled();

      // adjust con completed: true deja el estado en idle sin reenviar cancel
      restTimerMock.cancel.mockClear();
      bridge.markNativeRestTimerFromAction(
        { type: 'adjust', deltaSec: -45, completed: true },
        live,
        undefined,
        '#0F766E',
      );
      bridge.syncNativeRestTimer({ ...live, restUntil: undefined }, undefined, '#0F766E');
      expect(restTimerMock.cancel).not.toHaveBeenCalled();

      // skip originado desde notificación tampoco reenvía cancel
      bridge.syncNativeRestTimer({ ...live, restUntil: initialUntil + 20_000 }, undefined, '#0F766E');
      restTimerMock.cancel.mockClear();
      bridge.markNativeRestTimerFromAction({ type: 'skip' }, live, undefined, '#0F766E');
      bridge.syncNativeRestTimer({ ...live, restUntil: undefined }, undefined, '#0F766E');
      expect(restTimerMock.cancel).not.toHaveBeenCalled();

      // inicio y cancelación manual desde la app sí emiten start y cancel
      restTimerMock.start.mockClear();
      bridge.syncNativeRestTimer({ ...live, restUntil: initialUntil + 30_000 }, undefined, '#0F766E');
      expect(restTimerMock.start).toHaveBeenCalledWith(
        expect.objectContaining({ restUntilMs: initialUntil + 30_000 }),
      );
      restTimerMock.cancel.mockClear();
      bridge.syncNativeRestTimer({ ...live, restUntil: undefined }, undefined, '#0F766E');
      expect(restTimerMock.cancel).toHaveBeenCalled();
    } finally {
      vi.doUnmock('@capacitor/core');
      vi.resetModules();
    }
  });
});
