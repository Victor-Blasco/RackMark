import { renderToString } from 'preact-render-to-string';
import { h } from 'preact';
import { describe, expect, it } from 'vitest';
import { DataImportSection } from '../src/components/data/DataImportSection';
import {
  isNativeAndroid,
  nativeGoogleSignIn,
  nativeHealthSync,
  resetNativeRestTimerCache,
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
});
