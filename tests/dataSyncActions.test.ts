import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardioRow, DailyWellbeing, Measure, StrengthRow } from '../src/types';
import { getAll, loadSettings, putMany, saveSettings, wipeAll } from '../src/lib/db';
import { clearSyncMeta, loadSyncMeta } from '../src/lib/syncMeta';
import { todayIso } from '../src/lib/seed';
import { makePplSettings, makeTestState } from './helpers/makeState';

const mockImportSamsungInWorker = vi.fn();
const mockIsNativeAndroid = vi.fn(() => false);
const mockNativeGetStatus = vi.fn();
const mockNativeRequestPermissions = vi.fn();
const mockNativeSync = vi.fn();
const mockTrackEvent = vi.fn();

vi.mock('../src/lib/samsung', () => ({
  importSamsungInWorker: (...args: unknown[]) => mockImportSamsungInWorker(...args),
}));

vi.mock('../src/lib/nativeBridge', () => ({
  isNativeAndroid: () => mockIsNativeAndroid(),
  nativeHealthSync: {
    getStatus: (...args: unknown[]) => mockNativeGetStatus(...args),
    requestPermissions: (...args: unknown[]) => mockNativeRequestPermissions(...args),
    sync: (...args: unknown[]) => mockNativeSync(...args),
  },
}));

vi.mock('../src/lib/analytics', () => ({
  trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
}));

import {
  AUTO_HEALTH_SYNC_STORAGE_KEY,
  createDataSyncActions,
  mergeExternalHealthPayload,
  selectSourcesForAutoSync,
  toLocalIsoDate,
} from '../src/store/dataSyncActions';

function stubLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
}

function asFileList(files: File[]): FileList {
  return files as unknown as FileList;
}

function makeCsvFile(content: string, name = 'medidas.csv'): File {
  return new File([content], name, { type: 'text/csv' });
}

function makeOversizedFile(name: string): File {
  const file = new File(['x'], name, { type: 'text/plain' });
  Object.defineProperty(file, 'size', { value: 50 * 1024 * 1024 + 1 });
  return file;
}

function makeDeferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeActionsHarness(state = makeTestState()) {
  const toasts: string[] = [];
  const downloads: { name: string; data: string; type: string }[] = [];
  const reload = vi.fn(async () => {
    state.strength = await getAll<StrengthRow>('strength');
    state.cardio = await getAll<CardioRow>('cardio');
    state.measures = await getAll<Measure>('measures');
    state.wellbeing = await getAll<DailyWellbeing>('wellbeing');
    state.settings = await loadSettings();
  });
  const render = vi.fn();
  const queueSync = vi.fn();
  const persist = vi.fn(async () => {
    await saveSettings(state.settings);
  });

  const actions = createDataSyncActions({
    getState: () => state,
    persist,
    reload,
    render,
    queueSync,
    toast: (msg) => { toasts.push(msg); },
    downloadFile: (name, data, type) => { downloads.push({ name, data, type }); },
    wipeAllData: async () => {},
    openAuthModal: () => {},
    cloudLogin: async () => {},
    cloudEmailLogin: async () => true,
    cloudEmailSignUp: async () => true,
    cloudResetPassword: async () => true,
    cloudResendVerification: async () => {},
    cloudCheckEmailVerified: async () => {},
    cloudSync: async () => {},
    cloudLogout: async () => {},
    cloudDeleteAccount: async () => {},
  });

  return { state, actions, toasts, downloads, reload, render, queueSync, persist };
}

describe('mergeExternalHealthPayload', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persiste en IDB real, actualiza SyncMeta, fusiona bienestar y aplica deletedCardioIds', async () => {
    const existingCardio: CardioRow = {
      id: 'cardio-del',
      ts: 1_760_000_000_000,
      date: '2026-10-10',
      type: 1002,
      durMin: 30,
      distKm: 5,
      avgHr: 150,
      kcal: 320,
    };
    const keptCardio: CardioRow = {
      id: 'cardio-keep',
      ts: 1_760_100_000_000,
      date: '2026-10-11',
      type: 1001,
      durMin: 40,
      distKm: 3.2,
      avgHr: 110,
      kcal: 180,
    };
    const existingWb: DailyWellbeing = {
      date: '2026-10-12',
      sleepMin: 450,
      steps: 9000,
    };
    const existingMeasure: Measure = {
      date: '2026-10-12',
      waist: 82,
      armL: 38,
    };

    await putMany('cardio', [existingCardio, keptCardio]);
    await putMany('wellbeing', [existingWb]);
    await putMany('measures', [existingMeasure]);

    const state = makeTestState({
      demoMode: false,
      cardio: [existingCardio, keptCardio],
      wellbeing: [existingWb],
      measures: [existingMeasure],
    });

    const newStrength: StrengthRow = {
      id: 'str-ext-1',
      sessionId: 'sess-ext-1',
      ts: 1_760_200_000_000,
      date: '2026-10-12',
      ref: 'custom-1',
      sets: [{ w: 80, r: 8 }],
    };
    const newCardio: CardioRow = {
      id: 'cardio-new',
      ts: 1_760_300_000_000,
      date: '2026-10-13',
      type: 11007,
      durMin: 45,
      distKm: 18,
      avgHr: 138,
      kcal: 410,
    };

    const stats = await mergeExternalHealthPayload(state, {
      strength: [newStrength],
      cardio: [newCardio],
      measures: [{ date: '2026-10-12', weight: 76.4 }],
      wellbeing: [{ date: '2026-10-12', rhr: 54, activeMin: 65 }],
      deletedCardioIds: ['cardio-del', 'non-existent-id'],
      customNames: { 'custom-1': 'Press inclinado' },
    });

    expect(stats).toEqual({
      addedStrength: 1,
      mergedDays: 0,
      cardioCount: 1,
      deletedCardioCount: 1,
      wellbeingCount: 1,
      measuresCount: 1,
      customCount: 1,
    });

    expect((await getAll<StrengthRow>('strength')).map((r) => r.id)).toEqual(['str-ext-1']);
    expect((await getAll<CardioRow>('cardio')).map((r) => r.id).sort()).toEqual(['cardio-keep', 'cardio-new']);
    expect(await getAll<Measure>('measures')).toEqual([{ date: '2026-10-12', waist: 82, armL: 38, weight: 76.4 }]);
    expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([
      { date: '2026-10-12', sleepMin: 450, steps: 9000, rhr: 54, activeMin: 65 },
    ]);
    expect((await loadSettings()).customNames['custom-1']).toBe('Press inclinado');

    const meta = loadSyncMeta();
    expect(meta.dirtyKeys.strength_2026?.['str-ext-1']).toBeGreaterThan(0);
    expect(meta.dirtyKeys.cardio_all?.['cardio-new']).toBeGreaterThan(0);
    expect(meta.deleted.cardio_all?.['cardio-del']).toBeGreaterThan(0);
    expect(meta.deleted.cardio_all?.['non-existent-id']).toBeUndefined();
    expect(meta.dirtyKeys.measures_all?.['2026-10-12']).toBeGreaterThan(0);
    expect(meta.dirtyKeys.wellbeing_2026?.['2026-10-12']).toBeGreaterThan(0);
    expect(meta.settingsDirtyAt).toBeGreaterThan(0);
  });
});

describe('createDataSyncActions', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    clearSyncMeta();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('importFiles("measures")', () => {
    it('descarta valores fuera de MEASURE_BOUNDS y conserva perímetros previos de la misma fecha', async () => {
      const existing: Measure = { date: '2026-11-10', armL: 37.5, waist: 81 };
      await putMany('measures', [existing]);
      const h = makeActionsHarness(makeTestState({ measures: [existing] }));

      const csv = [
        'Fecha,Peso,% Grasa,Cintura',
        '10/11/2026,75.4,95,5',
        '11/11/2026,5,150,300',
      ].join('\n');

      await h.actions.importFiles('measures', asFileList([makeCsvFile(csv)]));

      const stored = await getAll<Measure>('measures');
      expect(stored).toEqual([
        { date: '2026-11-10', armL: 37.5, waist: 81, weight: 75.4 },
      ]);
      expect(h.reload).toHaveBeenCalledTimes(1);
      expect(h.queueSync).toHaveBeenCalledTimes(1);
      expect(h.toasts.at(-1)).toBe('Importadas 1 mediciones.');
    });

    it('fusiona filas duplicadas de la misma fecha dentro del mismo CSV', async () => {
      const h = makeActionsHarness();
      const csv = [
        'Fecha,Peso,% Grasa,Cintura',
        '2026-11-15,74.2,,',
        '2026-11-15,,14.8,79.5',
      ].join('\n');

      await h.actions.importFiles('measures', asFileList([makeCsvFile(csv)]));

      const stored = await getAll<Measure>('measures');
      expect(stored).toEqual([{ date: '2026-11-15', weight: 74.2, bf: 14.8, waist: 79.5 }]);
      expect(h.toasts.at(-1)).toBe('Importadas 1 mediciones.');
    });

    it('rechaza CSV vacío o inválido sin escribir en IDB', async () => {
      const h = makeActionsHarness();

      await h.actions.importFiles('measures', asFileList([makeCsvFile('')]));
      await h.actions.importFiles('measures', asFileList([makeCsvFile('Fecha,Peso\nfecha-mala,75\n')]));

      expect(await getAll('measures')).toEqual([]);
      expect(h.reload).not.toHaveBeenCalled();
      expect(h.queueSync).not.toHaveBeenCalled();
      expect(h.toasts.filter((t) => t.includes('No se encontraron filas válidas'))).toHaveLength(2);
    });

    it('rechaza archivos mayores a 50 MB', async () => {
      const h = makeActionsHarness();

      await h.actions.importFiles('measures', asFileList([makeOversizedFile('gigante.csv')]));

      expect(await getAll('measures')).toEqual([]);
      expect(h.toasts.at(-1)).toContain('50 MB');
    });
  });

  describe('importFiles("backup")', () => {
    it('restaura en IDB real y marca SyncMeta para todas las colecciones', async () => {
      const h = makeActionsHarness();
      const backupJson = JSON.stringify({
        version: 1,
        exportedAt: '2026-11-20T10:00:00Z',
        strength: [{ id: 's1', sessionId: 'sess-1', ts: 1000, date: '2026-11-20', ref: 'name:Press', sets: [{ w: 80, r: 8 }] }],
        cardio: [{ id: 'c1', ts: 2000, date: '2026-11-20', type: 1002, durMin: 30, distKm: 5, avgHr: 150, kcal: 300 }],
        measures: [{ date: '2026-11-20', weight: 75 }],
        wellbeing: [{ date: '2026-11-20', sleepMin: 460 }],
        settings: makePplSettings({ aiTone: 'simple' }),
      });

      await h.actions.importFiles('backup', asFileList([new File([backupJson], 'backup.json', { type: 'application/json' })]));

      expect((await getAll<StrengthRow>('strength')).map((r) => r.id)).toEqual(['s1']);
      expect((await getAll<CardioRow>('cardio')).map((r) => r.id)).toEqual(['c1']);
      expect(await getAll<Measure>('measures')).toEqual([{ date: '2026-11-20', weight: 75 }]);
      expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([{ date: '2026-11-20', sleepMin: 460 }]);
      expect((await loadSettings()).aiTone).toBe('simple');

      const meta = loadSyncMeta();
      expect(meta.dirtyKeys.strength_2026?.s1).toBeGreaterThan(0);
      expect(meta.dirtyKeys.cardio_all?.c1).toBeGreaterThan(0);
      expect(meta.dirtyKeys.measures_all?.['2026-11-20']).toBeGreaterThan(0);
      expect(meta.dirtyKeys.wellbeing_2026?.['2026-11-20']).toBeGreaterThan(0);
      expect(meta.settingsDirtyAt).toBeGreaterThan(0);
      expect(h.toasts.at(-1)).toBe('Copia restaurada.');
    });

    it('en demoMode aísla la restauración en memoria sin tocar IDB ni SyncMeta', async () => {
      const state = makeTestState({ demoMode: true });
      const toasts: string[] = [];
      const reload = vi.fn(async () => {});
      const actions = createDataSyncActions({
        getState: () => state,
        persist: async () => {},
        reload,
        render: () => {},
        queueSync: () => {},
        toast: (m) => { toasts.push(m); },
        wipeAllData: async () => {},
        openAuthModal: () => {},
        cloudLogin: async () => {},
        cloudEmailLogin: async () => true,
        cloudEmailSignUp: async () => true,
        cloudResetPassword: async () => true,
        cloudResendVerification: async () => {},
        cloudCheckEmailVerified: async () => {},
        cloudSync: async () => {},
        cloudLogout: async () => {},
        cloudDeleteAccount: async () => {},
      });

      const backupJson = JSON.stringify({
        version: 1,
        strength: [{ id: 'demo-s1', sessionId: 'demo-1', ts: 1000, date: '2026-11-20', ref: 'name:Sentadilla', sets: [{ w: 100, r: 5 }] }],
        cardio: [],
        measures: [{ date: '2026-11-20', weight: 78 }],
        wellbeing: [],
        settings: makePplSettings({ aiTone: 'simple' }),
      });

      await actions.importFiles('backup', asFileList([new File([backupJson], 'backup.json', { type: 'application/json' })]));

      expect(state.strength.map((r) => r.id)).toEqual(['demo-s1']);
      expect(state.measures).toEqual([{ date: '2026-11-20', weight: 78 }]);
      expect(state.settings.aiTone).toBe('simple');
      expect(await getAll('strength')).toEqual([]);
      expect(await getAll('measures')).toEqual([]);
      expect(loadSyncMeta()).toEqual({ dirtyKeys: {}, deleted: {}, remoteUpdated: {} });
      expect(toasts.at(-1)).toBe('Copia restaurada.');
    });
  });

  describe('importFiles("samsung")', () => {
    it('delega al worker y avisa de IDs personalizados sin nombre', async () => {
      mockImportSamsungInWorker.mockResolvedValueOnce({
        strength: [
          {
            id: 'sam-1',
            sessionId: 'sam-sess-1',
            ts: 1_760_000_000_000,
            date: '2026-11-18',
            ref: 'unknown-custom-id',
            sets: [{ w: 60, r: 10 }],
          },
        ],
        cardio: [],
        wellbeing: [{ date: '2026-11-18', steps: 8200 }],
        customNames: {},
      });

      const h = makeActionsHarness();
      const zipFile = new File(['zip-bytes'], 'samsung.zip', { type: 'application/zip' });

      await h.actions.importFiles('samsung', asFileList([zipFile]));

      expect(mockImportSamsungInWorker).toHaveBeenCalledWith([zipFile]);
      expect((await getAll<StrengthRow>('strength')).map((r) => r.id)).toEqual(['sam-1']);
      expect(await getAll<DailyWellbeing>('wellbeing')).toEqual([{ date: '2026-11-18', steps: 8200 }]);
      expect(h.reload).toHaveBeenCalledTimes(1);
      expect(h.queueSync).toHaveBeenCalledTimes(1);
      expect(h.toasts.at(-1)).toContain('Faltan nombres personalizados para 1 ejercicios');
    });
  });

  describe('syncNativeHealth y bloqueo syncInFlight', () => {
    it('avisa cuando se deniega el permiso y no ejecuta sync', async () => {
      mockNativeRequestPermissions.mockResolvedValueOnce(false);
      const h = makeActionsHarness();

      await h.actions.syncNativeHealth('health_connect');

      expect(mockNativeSync).not.toHaveBeenCalled();
      expect(h.reload).not.toHaveBeenCalled();
      expect(h.toasts.at(-1)).toContain('Permiso denegado');
    });

    it('en modo incremental sin cambios no recarga ni encola sync', async () => {
      mockNativeRequestPermissions.mockResolvedValueOnce(true);
      mockNativeSync.mockResolvedValueOnce({
        strength: [],
        cardio: [],
        measures: [],
        wellbeing: [],
        syncMode: 'incremental',
      });
      const h = makeActionsHarness();

      await h.actions.syncNativeHealth('samsung_sdk');

      expect(h.reload).not.toHaveBeenCalled();
      expect(h.queueSync).not.toHaveBeenCalled();
      expect(h.toasts.at(-1)).toBe('Samsung Health al día · sin cambios nuevos.');
    });

    it('en sync completo con cambios persiste, recarga y encola sync', async () => {
      mockNativeRequestPermissions.mockResolvedValueOnce(true);
      mockNativeSync.mockResolvedValueOnce({
        strength: [],
        cardio: [{ id: 'hc-1', ts: 1000, date: '2026-11-21', type: 1002, durMin: 25, distKm: 4.5, avgHr: 152, kcal: 270 }],
        measures: [{ date: '2026-11-21', weight: 74.8 }],
        wellbeing: [{ date: '2026-11-21', sleepMin: 440 }],
        syncMode: 'full',
      });
      const h = makeActionsHarness();

      await h.actions.syncNativeHealth('health_connect', 30, true);

      expect((await getAll<CardioRow>('cardio')).map((r) => r.id)).toEqual(['hc-1']);
      expect(h.reload).toHaveBeenCalledTimes(1);
      expect(h.queueSync).toHaveBeenCalledTimes(1);
      expect(h.toasts.at(-1)).toContain('últimos 30 d');
      expect(h.toasts.at(-1)).toContain('1 cardio');
    });

    it('gestiona errores de sync nativa y libera syncInFlight', async () => {
      mockNativeRequestPermissions.mockResolvedValue(true);
      mockNativeSync
        .mockRejectedValueOnce(new Error('Servicio no disponible'))
        .mockResolvedValueOnce({ strength: [], cardio: [], wellbeing: [], syncMode: 'incremental' });
      const h = makeActionsHarness();

      await h.actions.syncNativeHealth('health_connect');
      expect(h.toasts.at(-1)).toContain('No se pudo sincronizar salud: Servicio no disponible');

      await h.actions.syncNativeHealth('health_connect');
      expect(h.toasts.at(-1)).toBe('Health Connect al día · sin cambios nuevos.');
    });

    it('bloquea llamadas solapadas con syncInFlight', async () => {
      const deferred = makeDeferred<boolean>();
      mockNativeRequestPermissions.mockReturnValueOnce(deferred.promise);
      mockNativeSync.mockResolvedValueOnce({ strength: [], cardio: [], wellbeing: [], syncMode: 'incremental' });
      const h = makeActionsHarness();

      const p1 = h.actions.syncNativeHealth('health_connect');
      const p2 = h.actions.importFiles('measures', asFileList([makeCsvFile('Fecha,Peso\n2026-11-21,75\n')]));

      await p2;
      expect(h.toasts).toContain('Ya hay una sincronización o importación en curso.');

      deferred.resolve(true);
      await p1;
      expect(await getAll('measures')).toEqual([]);
    });
  });

  describe('autoSyncNativeHealth (una vez al día al abrir la app)', () => {
    beforeEach(() => {
      mockIsNativeAndroid.mockReturnValue(true);
      mockNativeGetStatus.mockReset();
      localStorage.removeItem(AUTO_HEALTH_SYNC_STORAGE_KEY);
    });

    it('selectSourcesForAutoSync filtra por disponibilidad, permiso y fecha local de último sync/intento', () => {
      const today = '2026-12-24';
      const todayMs = new Date(2026, 11, 24, 9, 30).getTime();
      const yesterdayMs = new Date(2026, 11, 23, 21, 0).getTime();
      expect(toLocalIsoDate(todayMs)).toBe(today);

      const sources = selectSourcesForAutoSync(
        {
          healthConnectAvailable: true,
          healthConnectUpdateRequired: false,
          samsungSdkAvailable: true,
          grantedSources: ['health_connect', 'samsung_sdk'],
          lastHealthSyncAt: yesterdayMs,
          lastSamsungSyncAt: todayMs,
        },
        today,
        {},
      );
      expect(sources).toEqual(['health_connect']);

      expect(
        selectSourcesForAutoSync(
          {
            healthConnectAvailable: true,
            healthConnectUpdateRequired: false,
            samsungSdkAvailable: false,
            grantedSources: ['health_connect'],
            lastHealthSyncAt: yesterdayMs,
          },
          today,
          { health_connect: today },
        ),
      ).toEqual([]);

      expect(
        selectSourcesForAutoSync(
          {
            healthConnectAvailable: true,
            healthConnectUpdateRequired: false,
            samsungSdkAvailable: true,
            grantedSources: [],
          },
          today,
          {},
        ),
      ).toEqual([]);
    });

    it('no consulta ni sincroniza fuera de Android o en modo demo', async () => {
      mockIsNativeAndroid.mockReturnValue(false);
      const h = makeActionsHarness();
      await h.actions.autoSyncNativeHealth();
      expect(mockNativeGetStatus).not.toHaveBeenCalled();

      mockIsNativeAndroid.mockReturnValue(true);
      const demo = makeActionsHarness(makeTestState({ demoMode: true }));
      await demo.actions.autoSyncNativeHealth();
      expect(mockNativeGetStatus).not.toHaveBeenCalled();
    });

    it('sincroniza silenciosamente sin pedir permisos, avisa si hay cambios y respeta el límite diario', async () => {
      const yesterdayMs = new Date(Date.now() - 86_400_000).getTime();
      mockNativeGetStatus.mockResolvedValue({
        healthConnectAvailable: true,
        healthConnectUpdateRequired: false,
        samsungSdkAvailable: false,
        grantedSources: ['health_connect'],
        lastHealthSyncAt: yesterdayMs,
      });
      mockNativeSync.mockResolvedValueOnce({
        strength: [],
        cardio: [{ id: 'auto-c1', ts: 1000, date: todayIso(), type: 1002, durMin: 30, distKm: 5, avgHr: 148, kcal: 300 }],
        measures: [],
        wellbeing: [{ date: todayIso(), steps: 9500 }],
        syncMode: 'incremental',
      });
      const h = makeActionsHarness();

      await h.actions.autoSyncNativeHealth();

      expect(mockNativeRequestPermissions).not.toHaveBeenCalled();
      expect(mockNativeSync).toHaveBeenCalledWith('health_connect', 30, false);
      expect((await getAll<CardioRow>('cardio')).map((r) => r.id)).toEqual(['auto-c1']);
      expect(h.reload).toHaveBeenCalledTimes(1);
      expect(h.queueSync).toHaveBeenCalledTimes(1);
      expect(h.toasts.at(-1)).toBe('Salud actualizada: 1 cardio, 1 bienestar.');

      // Segunda llamada el mismo día: no vuelve a sincronizar
      await h.actions.autoSyncNativeHealth();
      expect(mockNativeSync).toHaveBeenCalledTimes(1);
    });

    it('no recarga ni muestra toast cuando el sync automático no trae cambios nuevos', async () => {
      mockNativeGetStatus.mockResolvedValueOnce({
        healthConnectAvailable: true,
        healthConnectUpdateRequired: false,
        samsungSdkAvailable: false,
        grantedSources: ['health_connect'],
      });
      mockNativeSync.mockResolvedValueOnce({
        strength: [],
        cardio: [],
        measures: [],
        wellbeing: [],
        syncMode: 'incremental',
      });
      const h = makeActionsHarness();

      await h.actions.autoSyncNativeHealth();

      expect(mockNativeSync).toHaveBeenCalledTimes(1);
      expect(h.reload).not.toHaveBeenCalled();
      expect(h.queueSync).not.toHaveBeenCalled();
      expect(h.toasts).toEqual([]);
    });

    it('ignora errores de red o servicio en segundo plano sin mostrar toast de error', async () => {
      mockNativeGetStatus.mockResolvedValueOnce({
        healthConnectAvailable: true,
        healthConnectUpdateRequired: false,
        samsungSdkAvailable: false,
        grantedSources: ['health_connect'],
      });
      mockNativeSync.mockRejectedValueOnce(new Error('Sin servicio'));
      const h = makeActionsHarness();

      await h.actions.autoSyncNativeHealth();

      expect(h.reload).not.toHaveBeenCalled();
      expect(h.toasts).toEqual([]);
    });
  });

  describe('resolveDuplicateSession y exportaciones', () => {
    it('conserva la sesión elegida, hereda telemetría donante y borra la duplicada', async () => {
      const keepRow: StrengthRow = {
        id: 'keep-1',
        sessionId: 'sess-keep',
        ts: 1000,
        date: '2026-11-19',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }],
        day: 'Push',
      };
      const dropRow: StrengthRow = {
        id: 'drop-1',
        sessionId: 'sess-drop',
        ts: 2000,
        date: '2026-11-19',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }],
        avgHr: 128,
        durMin: 48,
        kcal: 310,
        day: 'Push',
      };
      await putMany('strength', [keepRow, dropRow]);
      const h = makeActionsHarness(makeTestState({ strength: [keepRow, dropRow] }));

      await h.actions.resolveDuplicateSession(
        [
          { id: 'sess-keep', date: '2026-11-19', day: 'Push', exerciseCount: 1, sets: 2 },
          { id: 'sess-drop', date: '2026-11-19', day: 'Push', exerciseCount: 1, sets: 1, avgHr: 128, durMin: 48, kcal: 310 },
        ],
        'sess-keep',
      );

      const remaining = await getAll<StrengthRow>('strength');
      expect(remaining).toHaveLength(1);
      expect(remaining[0]).toMatchObject({ id: 'keep-1', avgHr: 128, durMin: 48, kcal: 310 });
      expect(loadSyncMeta().deleted.strength_2026?.['drop-1']).toBeGreaterThan(0);
      expect(h.toasts.at(-1)).toBe('Sesión duplicada eliminada.');
    });

    it('exportBackupFile lee de IDB en modo normal y de memoria en demoMode', async () => {
      const row: StrengthRow = {
        id: 'db-row',
        sessionId: 's1',
        ts: 1000,
        date: '2026-11-20',
        ref: 'name:Remo',
        sets: [{ w: 70, r: 10 }],
      };
      await putMany('strength', [row]);
      const h = makeActionsHarness(makeTestState({ strength: [] }));

      await h.actions.exportBackupFile();
      expect(h.downloads[0].name).toBe(`rackmark-backup-${todayIso()}.json`);
      expect(JSON.parse(h.downloads[0].data).strength.map((r: StrengthRow) => r.id)).toEqual(['db-row']);

      const demoState = makeTestState({
        demoMode: true,
        strength: [{ ...row, id: 'mem-row' }],
      });
      const demoH = makeActionsHarness(demoState);
      await demoH.actions.exportBackupFile();
      expect(JSON.parse(demoH.downloads[0].data).strength.map((r: StrengthRow) => r.id)).toEqual(['mem-row']);
    });

    it('exportStrengthCsvFile avisa si está vacío y descarga CSV cuando hay registros', () => {
      const emptyH = makeActionsHarness(makeTestState({ strength: [] }));
      emptyH.actions.exportStrengthCsvFile();
      expect(emptyH.downloads).toHaveLength(0);
      expect(emptyH.toasts.at(-1)).toBe('No hay entrenamientos para exportar.');

      const row: StrengthRow = {
        id: 'csv-1',
        sessionId: 's1',
        ts: 1000,
        date: '2026-11-20',
        ref: 'name:Press de banca',
        sets: [{ w: 85, r: 6 }],
        day: 'Push',
      };
      const filledH = makeActionsHarness(makeTestState({ strength: [row] }));
      filledH.actions.exportStrengthCsvFile();
      expect(filledH.downloads).toHaveLength(1);
      expect(filledH.downloads[0].name).toBe(`rackmark-entrenos-${todayIso()}.csv`);
      expect(filledH.downloads[0].type).toBe('text/csv;charset=utf-8');
      expect(filledH.downloads[0].data).toContain('Press de banca');
      expect(filledH.downloads[0].data).toContain('85');
    });
  });
});
