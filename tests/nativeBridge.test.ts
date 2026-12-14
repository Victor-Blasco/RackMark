import { renderToString } from 'preact-render-to-string';
import { h } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { DataImportSection } from '../src/components/data/DataImportSection';
import {
  isNativeAndroid,
  markNativeRestTimerFromAction,
  nativeGoogleSignIn,
  nativeHealthSync,
  resetNativeRestTimerCache,
  resolveRestNotificationContext,
  subscribeNativeRestTimerActions,
  syncNativeRestTimer,
} from '../src/lib/nativeBridge';
import { mergeExternalHealthPayload } from '../src/store/dataSyncActions';
import { makeTestState } from './helpers/makeState';

describe('Capacitor native bridge & Android health merge', () => {
  it('en navegador web mantiene fallback seguro no-op sin renderizar sección Android', async () => {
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

    const html = renderToString(
      h(DataImportSection, {
        onImportFiles: async () => {},
        onSyncNativeHealth: async () => {},
        onGoBody: () => {},
        onDownloadTemplate: () => {},
        onExportBackup: async () => {},
        onExportStrengthCsv: () => {},
      }),
    );
    expect(html).not.toContain('Sincronización directa (Android)');
  });

  it('mergeExternalHealthPayload conserva perímetros previos de medidas y añade cardio/bienestar', async () => {
    const state = makeTestState({
      demoMode: true,
      measures: [{ date: '2026-12-13', weight: 80, waist: 82 }],
      wellbeing: [{ date: '2026-12-13', sleepMin: 420 }],
    });

    const stats = await mergeExternalHealthPayload(state, {
      strength: [],
      cardio: [
        { id: 'hc:run-1', ts: 1700000000000, date: '2026-12-13', type: 1002, durMin: 30, distKm: 5, avgHr: 150, kcal: 350 },
      ],
      measures: [{ date: '2026-12-13', weight: 79.4, bf: 14.5 }],
      wellbeing: [{ date: '2026-12-13', steps: 10200, hrv: 62 }],
    });

    expect(stats.cardioCount).toBe(1);
    expect(stats.measuresCount).toBe(1);
    expect(stats.wellbeingCount).toBe(1);
    expect(state.measures[0]).toEqual({ date: '2026-12-13', weight: 79.4, bf: 14.5, waist: 82 });
    expect(state.wellbeing[0]).toEqual({ date: '2026-12-13', sleepMin: 420, steps: 10200, hrv: 62 });
    expect(state.cardio.some((c) => c.id === 'hc:run-1')).toBe(true);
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

  it('evita reenvíos redundantes tras markNativeRestTimerFromAction en Android nativo', async () => {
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
        registerPlugin: (name: string) =>
          name === 'RestTimer' ? restTimerMock : {},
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

      bridge.syncNativeRestTimer(live, undefined, '#0F766E');
      expect(restTimerMock.start).toHaveBeenCalledTimes(1);
      expect(restTimerMock.start).toHaveBeenLastCalledWith(
        expect.objectContaining({
          restUntilMs: initialUntil,
          exerciseName: 'Press de banca',
          accentColor: '#0F766E',
        }),
      );

      bridge.markNativeRestTimerFromAction(
        { type: 'adjust', deltaSec: 15, restUntilMs: adjustedUntil, totalSec: 105 },
        live,
        undefined,
        '#0F766E',
      );
      bridge.syncNativeRestTimer({ ...live, restUntil: adjustedUntil }, undefined, '#0F766E');
      expect(restTimerMock.start).toHaveBeenCalledTimes(1);

      bridge.markNativeRestTimerFromAction({ type: 'skip' }, live, undefined, '#0F766E');
      bridge.syncNativeRestTimer({ ...live, restUntil: undefined }, undefined, '#0F766E');
      expect(restTimerMock.cancel).not.toHaveBeenCalled();

      bridge.syncNativeRestTimer({ ...live, restUntil: initialUntil + 30_000 }, undefined, '#0F766E');
      expect(restTimerMock.start).toHaveBeenCalledTimes(2);
      bridge.syncNativeRestTimer({ ...live, restUntil: undefined }, undefined, '#0F766E');
      expect(restTimerMock.cancel).toHaveBeenCalledTimes(1);
    } finally {
      vi.doUnmock('@capacitor/core');
      vi.resetModules();
    }
  });
});
