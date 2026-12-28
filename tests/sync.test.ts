import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fakeRemoteDocs = new Map<string, unknown>();
let onRemoteReadHook: (() => void) | null = null;
let batchCommitCount = 0;
let batchOpSizes: number[] = [];
let batchCommitError: Error | null = null;

vi.mock('../src/lib/firestore', () => ({ fs: {} }));
vi.mock('firebase/firestore/lite', () => ({
  doc: (_fs: unknown, ...segs: string[]) => segs.join('/'),
  collection: (_fs: unknown, ...segs: string[]) => segs.join('/'),
  getDoc: async (ref: string) => {
    onRemoteReadHook?.();
    const data = fakeRemoteDocs.get(ref);
    return { exists: () => data !== undefined, data: () => data };
  },
  getDocs: async (colRef: string) => {
    const prefix = `${colRef}/`;
    const docs = [...fakeRemoteDocs.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => ({ id: k.slice(prefix.length), ref: k, data: () => v }));
    return { docs, forEach: (cb: (d: { id: string; ref: string; data: () => unknown }) => void) => docs.forEach(cb) };
  },
  setDoc: async (ref: string, data: unknown) => {
    fakeRemoteDocs.set(ref, structuredClone(data));
  },
  deleteDoc: async (ref: string) => {
    fakeRemoteDocs.delete(ref);
  },
  writeBatch: () => {
    const ops: (() => void)[] = [];
    return {
      set: (ref: string, data: unknown) => { ops.push(() => fakeRemoteDocs.set(ref, structuredClone(data))); },
      delete: (ref: string) => { ops.push(() => fakeRemoteDocs.delete(ref)); },
      commit: async () => {
        if (batchCommitError) throw batchCommitError;
        batchCommitCount++;
        batchOpSizes.push(ops.length);
        ops.forEach((op) => op());
      },
    };
  },
}));

import { getAll, loadSettings, putMany, saveSettings, wipeAll } from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import {
  bucketIdFor,
  clearSyncMeta,
  deleteCloudUserData,
  groupRecordsByBucket,
  hasCustomSettings,
  hasUnsyncedChanges,
  loadSyncMeta,
  markBucketDeletes,
  markBucketUpserts,
  markSettingsDirty,
  markWipePending,
  mergeBucket,
  mergeSyncSettings,
  saveSyncMeta,
  syncWithCloud,
  type RemoteBucket,
} from '../src/lib/sync';
import type { DailyWellbeing, Settings, StrengthRow } from '../src/types';
import { stubLocalStorage } from './helpers/storage';

const row = (id: string, date: string, note?: string): StrengthRow => ({
  id,
  sessionId: `s-${date}`,
  ts: Date.parse(`${date}T10:00:00Z`),
  date,
  ref: 'name:Press',
  sets: [{ w: 60, r: 8 }],
  ...(note !== undefined ? { note } : {}),
});

describe('cloud sync helpers', () => {
  beforeEach(async () => {
    stubLocalStorage();
    fakeRemoteDocs.clear();
    batchCommitCount = 0;
    batchOpSizes = [];
    batchCommitError = null;
    onRemoteReadHook = null;
    clearSyncMeta();
    await wipeAll();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detecta cambios pendientes sin sincronizar en SyncMeta incluyendo deleted y pendingWipeAt', () => {
    expect(hasUnsyncedChanges({ dirtyKeys: {}, deleted: {}, remoteUpdated: {} })).toBe(false);
    expect(
      hasUnsyncedChanges({
        dirtyKeys: { strength_2026: { a: 100 } },
        deleted: {},
        remoteUpdated: {},
      }),
    ).toBe(true);
    expect(
      hasUnsyncedChanges({
        dirtyKeys: {},
        deleted: { strength_2026: { a: 200 } },
        remoteUpdated: {},
      }),
    ).toBe(true);
    expect(
      hasUnsyncedChanges({
        dirtyKeys: {},
        deleted: {},
        remoteUpdated: {},
        settingsDirtyAt: 123,
      }),
    ).toBe(true);
    expect(
      hasUnsyncedChanges({
        dirtyKeys: {},
        deleted: {},
        remoteUpdated: {},
        pendingWipeAt: 456,
      }),
    ).toBe(true);
  });

  it('conserva nombres personalizados locales al resolver un conflicto de ajustes', () => {
    const local = {
      ...structuredClone(DEFAULT_SETTINGS),
      customNames: {
        custom_a: 'Curl de bíceps Martillo',
        custom_b: 'Remo Unilateral',
      },
    };
    const remote = {
      ...structuredClone(DEFAULT_SETTINGS),
      customNames: { custom_a: 'Nombre antiguo', custom_c: 'Dominadas' },
    };

    const merged = mergeSyncSettings(local, remote);
    expect(merged.customNames).toEqual({
      custom_a: 'Curl de bíceps Martillo',
      custom_b: 'Remo Unilateral',
      custom_c: 'Dominadas',
    });
  });

  it('genera IDs de bucket anuales compatibles con reglas Firestore', () => {
    expect(bucketIdFor('strength', '2026-11-11')).toBe('strength_2026');
    expect(bucketIdFor('wellbeing', '2025-05-01')).toBe('wellbeing_2025');
    expect(bucketIdFor('strength', 'bad-date')).toBe('strength_legacy');
    expect(bucketIdFor('cardio', '2026-11-11')).toBe('cardio_2026');
    expect(bucketIdFor('measures', '2025-11-11')).toBe('measures_2025');
    expect(bucketIdFor('measures', 'bad-date')).toBe('measures_legacy');
  });

  it('migra buckets legados cardio_all y measures_all a buckets anuales y los elimina del remoto', async () => {
    fakeRemoteDocs.set('users/u1/buckets/cardio_all', {
      kind: 'cardio',
      items: {
        c25: { id: 'c25', ts: 1, date: '2025-06-10', type: 1001, durMin: 30, distKm: 5, avgHr: 140, kcal: 300 },
        c26: { id: 'c26', ts: 2, date: '2026-02-10', type: 1001, durMin: 25, distKm: 4, avgHr: 145, kcal: 250 },
      },
      deleted: {},
      updatedAt: 1000,
    });
    fakeRemoteDocs.set('users/u1/buckets/measures_all', {
      kind: 'measures',
      items: { '2025-05-01': { date: '2025-05-01', weight: 78 } },
      deleted: { '2026-01-15': 2000 },
      updatedAt: 2000,
    });

    await syncWithCloud('u1');

    expect(fakeRemoteDocs.has('users/u1/buckets/cardio_all')).toBe(false);
    expect(fakeRemoteDocs.has('users/u1/buckets/measures_all')).toBe(false);
    expect(fakeRemoteDocs.has('users/u1/buckets/cardio_2025')).toBe(true);
    expect(fakeRemoteDocs.has('users/u1/buckets/cardio_2026')).toBe(true);
    expect(fakeRemoteDocs.has('users/u1/buckets/measures_2025')).toBe(true);
    expect((await getAll<{ id: string }>('cardio')).map((c) => c.id).sort()).toEqual(['c25', 'c26']);
    expect((await getAll<{ date: string }>('measures')).map((m) => m.date)).toEqual(['2025-05-01']);
  });

  it('no limpia dirtyKeys ni deleted si batch.commit falla', async () => {
    const r = row('r1', '2026-05-01');
    await putMany('strength', [r]);
    markBucketUpserts('strength', [r], 1000);
    batchCommitError = new Error('Quota exceeded');

    await expect(syncWithCloud('u1')).rejects.toThrow('Quota exceeded');

    expect(loadSyncMeta().dirtyKeys.strength_2026?.r1).toBe(1000);
  });

  it('agrupa registros por bucket limpiando undefined', () => {
    const grouped = groupRecordsByBucket('strength', [
      { ...row('a', '2025-01-10'), note: undefined },
      row('b', '2026-02-01', 'ok'),
    ]);
    expect(Object.keys(grouped)).toEqual(['strength_2025', 'strength_2026']);
    expect('note' in grouped.strength_2025.a).toBe(false);
    expect((grouped.strength_2026.b as StrengthRow).note).toBe('ok');
  });

  it('sube datos locales preexistentes en primera sincronización sin remoto', () => {
    const res = mergeBucket({
      kind: 'strength',
      localItems: { a: row('a', '2026-01-01') },
      remoteBucket: undefined,
      localDirtyKeys: {},
      localDeleted: {},
      now: 5000,
    });
    expect(Object.keys(res.merged)).toEqual(['a']);
    expect(res.toPutLocally).toHaveLength(0);
    expect(res.pushRemote).toBe(true);
  });

  it('descarga registros remotos nuevos a dispositivo vacío', () => {
    const remoteBucket: RemoteBucket = {
      kind: 'strength',
      items: { r1: row('r1', '2026-03-01') },
      deleted: {},
      updatedAt: 2000,
    };
    const res = mergeBucket({
      kind: 'strength',
      localItems: {},
      remoteBucket,
      localDirtyKeys: {},
      localDeleted: {},
      now: 5000,
    });
    expect(Object.keys(res.merged)).toEqual(['r1']);
    expect(res.toPutLocally).toHaveLength(1);
    expect(res.pushRemote).toBe(false);
  });

  it('propaga borrados remotos y locales según marca temporal', () => {
    const remoteDel: RemoteBucket = {
      kind: 'strength',
      items: {},
      deleted: { r1: 3000 },
      updatedAt: 3000,
    };
    const resA = mergeBucket({
      kind: 'strength',
      localItems: { r1: row('r1', '2026-03-01') },
      remoteBucket: remoteDel,
      localDirtyKeys: {},
      localDeleted: {},
      now: 5000,
    });
    expect(resA.merged).toEqual({});
    expect(resA.toDeleteLocally).toEqual(['r1']);

    const remoteOld: RemoteBucket = {
      kind: 'strength',
      items: { r1: row('r1', '2026-03-01') },
      deleted: {},
      updatedAt: 2000,
    };
    const resB = mergeBucket({
      kind: 'strength',
      localItems: {},
      remoteBucket: remoteOld,
      localDirtyKeys: {},
      localDeleted: { r1: 4000 },
      now: 5000,
    });
    expect(resB.merged).toEqual({});
    expect(resB.deleted.r1).toBe(4000);
    expect(resB.pushRemote).toBe(true);
  });

  it('poda tombstones con más de 90 días (TTL) en mergeBucket', () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const now = 200 * dayMs;
    const expiredTs = now - 91 * dayMs;
    const recentTs = now - 10 * dayMs;

    const res = mergeBucket({
      kind: 'strength',
      localItems: {},
      remoteBucket: {
        kind: 'strength',
        items: {},
        deleted: { oldDel: expiredTs, recentDel: recentTs },
        updatedAt: recentTs,
      },
      localDirtyKeys: {},
      localDeleted: {},
      now,
    });

    expect(res.deleted.oldDel).toBeUndefined();
    expect(res.deleted.recentDel).toBe(recentTs);
    expect(res.pushRemote).toBe(true);
  });

  it('fusiona campos de bienestar de sueño y pasos por fecha', () => {
    const loc: DailyWellbeing = { date: '2026-03-01', steps: 9500 };
    const rem: DailyWellbeing = { date: '2026-03-01', sleepMin: 430, rhr: 56 };
    const res = mergeBucket({
      kind: 'wellbeing',
      localItems: { '2026-03-01': loc },
      remoteBucket: {
        kind: 'wellbeing',
        items: { '2026-03-01': rem },
        updatedAt: 2000,
      },
      localDirtyKeys: { '2026-03-01': 3000 },
      localDeleted: {},
      now: 5000,
    });
    expect(res.merged['2026-03-01']).toEqual({
      date: '2026-03-01',
      steps: 9500,
      sleepMin: 430,
      rhr: 56,
    });
    expect(res.pushRemote).toBe(true);
  });

  it('conserva ediciones y borrados locales offline sobre ítem A aunque otro ítem suba remoteAt', () => {
    const editedA: StrengthRow = { ...row('a', '2026-03-01', 'edit móvil'), sets: [{ w: 70, r: 8 }] };
    const remoteA = row('a', '2026-03-01');
    const remoteB = row('b', '2026-03-02', 'pc');
    const res = mergeBucket({
      kind: 'strength',
      localItems: { a: editedA, delMe: row('delMe', '2026-03-01') },
      remoteBucket: {
        kind: 'strength',
        items: { a: remoteA, b: remoteB, delMe: row('delMe', '2026-03-01') },
        deleted: {},
        updatedAt: 200,
      },
      localDirtyKeys: { a: 150 },
      localDeleted: { delMe: 160 },
      lastSyncedAt: 100,
      now: 300,
    });
    expect((res.merged.a as StrengthRow).sets[0]?.w).toBe(70);
    expect((res.merged.b as StrengthRow).note).toBe('pc');
    expect(res.merged.delMe).toBeUndefined();
    expect(res.deleted.delMe).toBe(160);
    expect(res.pushRemote).toBe(true);
  });

  it('prioriza la versión remota más reciente en la primera sincronización cuando lastSyncedAt es 0', () => {
    const localOld: StrengthRow = { ...row('a', '2026-03-01', 'offline viejo'), sets: [{ w: 65, r: 8 }] };
    const remoteNew: StrengthRow = { ...row('a', '2026-03-01', 'pc reciente'), sets: [{ w: 75, r: 8 }] };
    const res = mergeBucket({
      kind: 'strength',
      localItems: { a: localOld },
      remoteBucket: {
        kind: 'strength',
        items: { a: remoteNew },
        deleted: {},
        updatedAt: 2000,
      },
      localDirtyKeys: { a: 1500 },
      localDeleted: {},
      lastSyncedAt: 0,
      now: 2500,
    });
    expect((res.merged.a as StrengthRow).sets[0]?.w).toBe(75);
    expect((res.merged.a as StrengthRow).note).toBe('pc reciente');
    expect(res.toPutLocally).toHaveLength(1);
    expect(res.pushRemote).toBe(false);
  });

  it('descarta registros remotos malformados o con claves peligrosas en mergeBucket', () => {
    const corrupt = {
      kind: 'strength',
      items: {
        badDate: { id: 'badDate', sessionId: 's', ts: 1, date: 'invalid-date', ref: 'name:X', sets: [{ w: 10, r: 5 }] },
        badSets: { id: 'badSets', sessionId: 's', ts: 1, date: '2026-03-01', ref: 'name:X', sets: [{ w: -5, r: 0 }] },
        valid: row('valid', '2026-03-01'),
      },
      deleted: {},
      updatedAt: 2000,
    } as unknown as RemoteBucket;
    const res = mergeBucket({
      kind: 'strength',
      localItems: {},
      remoteBucket: corrupt,
      localDirtyKeys: {},
      localDeleted: {},
      now: 3000,
    });
    expect(Object.keys(res.merged)).toEqual(['valid']);
    expect(res.toPutLocally).toHaveLength(1);
  });

  it('detecta personalización en rutinas, perfil y tema en hasCustomSettings', () => {
    expect(hasCustomSettings(DEFAULT_SETTINGS)).toBe(false);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      profile: { ...DEFAULT_SETTINGS.profile, age: 31 },
    })).toBe(true);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      routines: { ...DEFAULT_SETTINGS.routines, Extra: [{ name: 'Dominadas', sets: 3, reps: 8 }] },
    })).toBe(true);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      hiddenExercises: ['press de banca'],
    })).toBe(true);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      theme: 'light',
    })).toBe(true);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
    })).toBe(true);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      language: 'en',
    })).toBe(true);
    expect(hasCustomSettings({
      ...DEFAULT_SETTINGS,
      language: 'es',
    })).toBe(true);
  });

  it('fusiona hiddenExercises sin duplicados en mergeSyncSettings', () => {
    const mergedHidden = mergeSyncSettings(
      { ...structuredClone(DEFAULT_SETTINGS), hiddenExercises: ['press de banca', 'plancha'] },
      { ...structuredClone(DEFAULT_SETTINGS), hiddenExercises: ['plancha', 'fondos en paralelas'] },
    );
    expect(mergedHidden.hiddenExercises).toEqual(['plancha', 'fondos en paralelas', 'press de banca']);
  });

  it('syncWithCloud limpia deletes huérfanos de buckets que nunca existieron en la nube', async () => {
    saveSyncMeta({ uid: 'u1', dirtyKeys: {}, deleted: {}, remoteUpdated: {} });
    markBucketUpserts('measures', [{ date: '2026-11-21', weight: 74 }], 1000);
    markBucketDeletes('measures', [{ key: '2026-11-21', date: '2026-11-21' }], 2000);
    expect(hasUnsyncedChanges()).toBe(true);

    await syncWithCloud('u1');
    expect(hasUnsyncedChanges()).toBe(false);
    expect(fakeRemoteDocs.has('users/u1/buckets/measures_2026')).toBe(false);
  });

  it('syncWithCloud conserva cambios concurrentes registrados durante el vuelo remoto', async () => {
    const nowBeforeSync = Date.now();
    await putMany('strength', [row('s1', '2026-11-21')]);
    markBucketUpserts('strength', [row('s1', '2026-11-21')], nowBeforeSync - 100);
    let triggered = false;
    onRemoteReadHook = () => {
      if (triggered) return;
      triggered = true;
      const later = Date.now() + 50;
      markBucketUpserts('strength', [row('s2', '2026-11-21', 'edición en vuelo')], later);
      markSettingsDirty(later);
    };

    await syncWithCloud('u1');
    onRemoteReadHook = null;
    const postMeta = loadSyncMeta();
    expect(postMeta.dirtyKeys.strength_2026?.s2).toBeDefined();
    expect(postMeta.settingsDirtyAt).toBeDefined();
    expect(hasUnsyncedChanges(postMeta)).toBe(true);
  });

  it('syncWithCloud ignora documentos remotos con kind o updatedAt inválidos sin lanzar error', async () => {
    fakeRemoteDocs.set('users/u1/sync/settings', { data: DEFAULT_SETTINGS, updatedAt: 'corrupto' });
    fakeRemoteDocs.set('users/u1/buckets/unknown_2026', {
      kind: 'unknown',
      items: { bad1: { id: 'bad1' } },
      updatedAt: 'corrupto',
    });

    const report = await syncWithCloud('u1');
    expect(report.pulledItems).toBe(0);
  });

  it('conserva routineMeta.freq válido al fusionar ajustes', () => {
    const local = {
      ...structuredClone(DEFAULT_SETTINGS),
      routineMeta: { Pull: { color: '#3B82F6', freq: 3 } },
    };
    const remote = {
      ...structuredClone(DEFAULT_SETTINGS),
      routineMeta: { Pull: { color: '#3B82F6', freq: 2 }, Leg: { color: '#10B981', freq: 0 } },
    };
    const merged = mergeSyncSettings(local, remote);
    expect(merged.routineMeta?.Pull?.freq).toBe(2);
    expect(merged.routineMeta?.Leg?.freq).toBe(0);
  });

  it('no sobrescribe perfil ni rutinas de la nube cuando hay pruebas locales antes del primer login', async () => {
    const cloudSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      profile: { sex: 'hombre', age: 29, height: 178, daysPerWeek: 5 as const },
      routines: {
        Push: [{ name: 'Press de banca', sets: 3, reps: 8 }],
        Pull: [{ name: 'Jalón al pecho', sets: 3, reps: 10 }],
        Leg: [{ name: 'Sentadilla hack', sets: 3, reps: 8 }],
      },
    };
    fakeRemoteDocs.set('users/u1/sync/settings', { data: cloudSettings, updatedAt: 1000 });

    await saveSettings({
      ...structuredClone(DEFAULT_SETTINGS),
      profile: { sex: 'hombre', age: 22, height: 170 },
      routines: {
        'Full Body A': [{ name: 'Sentadilla', sets: 3, reps: 8 }],
      },
    });
    markSettingsDirty(5000);

    const report = await syncWithCloud('u1');
    expect(report.settingsDirection).toBe('pulled');
    expect(report.settingsConflict).toBe(true);

    const localAfter = await loadSettings();
    expect(localAfter.profile.age).toBe(29);
    expect(localAfter.profile.daysPerWeek).toBe(5);
    expect(Object.keys(localAfter.routines)).toEqual(['Push', 'Pull', 'Leg']);

    const remoteAfter = fakeRemoteDocs.get('users/u1/sync/settings') as { data: Settings };
    expect(remoteAfter.data.profile.age).toBe(29);
    expect(Object.keys(remoteAfter.data.routines)).toEqual(['Push', 'Pull', 'Leg']);
  });

  it('sanea remoteSettings parcial sin profile ni phases sin lanzar TypeError', async () => {
    fakeRemoteDocs.set('users/u1/sync/settings', {
      data: { aiTone: 'simple' },
      updatedAt: 2000,
    });

    const report = await syncWithCloud('u1');
    expect(report.settingsDirection).toBe('pulled');
    const saved = await loadSettings();
    expect(saved.aiTone).toBe('simple');
    expect(saved.profile.age).toBe(DEFAULT_SETTINGS.profile.age);
    expect(saved.phases).toEqual([]);
  });

  it('limpia pendingWipeAt y desbloquea hasUnsyncedChanges cuando remoteSettings es más reciente', async () => {
    fakeRemoteDocs.set('users/u1/sync/settings', {
      data: { ...structuredClone(DEFAULT_SETTINGS), theme: 'light' },
      updatedAt: 5000,
    });
    fakeRemoteDocs.set('users/u1/buckets/strength_2026', {
      kind: 'strength',
      items: { r1: row('r1', '2026-03-01') },
      deleted: {},
      updatedAt: 5000,
    });
    saveSyncMeta({ uid: 'u1', dirtyKeys: {}, deleted: {}, remoteUpdated: { settings: 1000 } });
    markWipePending(1000);

    const report = await syncWithCloud('u1');
    expect(report.pulledItems).toBe(1);
    const localRows = await getAll<StrengthRow>('strength');
    expect(localRows.some((r) => r.id === 'r1')).toBe(true);
    expect(loadSyncMeta().pendingWipeAt).toBeUndefined();
    expect(hasUnsyncedChanges()).toBe(false);
  });

  it('borra IDB previa y reinicia meta al cambiar de cuenta (accountSwitched)', async () => {
    await putMany('strength', [row('old-1', '2026-03-01')]);
    await saveSettings({ ...structuredClone(DEFAULT_SETTINGS), notes: { Press: 'nota vieja u1' } });
    saveSyncMeta({
      uid: 'u1',
      dirtyKeys: { strength_2026: { 'old-1': 1000 } },
      deleted: {},
      remoteUpdated: { settings: 1000 },
      lastSyncAt: 1000,
    });

    const report = await syncWithCloud('u2');
    expect(report.accountSwitched).toBe(true);
    expect(await getAll('strength')).toEqual([]);
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(fakeRemoteDocs.has('users/u2/buckets/strength_2026')).toBe(false);
    expect((fakeRemoteDocs.get('users/u2/sync/settings') as { data: Settings }).data.notes.Press).toBeUndefined();
    expect(loadSyncMeta().uid).toBe('u2');
    expect(hasUnsyncedChanges()).toBe(false);
  });

  it('ejecuta handlePendingWipe eliminando buckets remotos cuando pendingWipeAt >= remote.updatedAt', async () => {
    fakeRemoteDocs.set('users/u1/sync/settings', {
      data: structuredClone(DEFAULT_SETTINGS),
      updatedAt: 1000,
    });
    fakeRemoteDocs.set('users/u1/buckets/strength_2026', {
      kind: 'strength',
      items: { r1: row('r1', '2026-03-01') },
      deleted: {},
      updatedAt: 1000,
    });
    saveSyncMeta({ uid: 'u1', dirtyKeys: {}, deleted: {}, remoteUpdated: { settings: 1000 } });
    markWipePending(5000);

    const report = await syncWithCloud('u1');
    expect(report.settingsDirection).toBe('pushed');
    expect(fakeRemoteDocs.has('users/u1/buckets/strength_2026')).toBe(false);
    expect((fakeRemoteDocs.get('users/u1/sync/settings') as { wipedAt?: number }).wipedAt).toBe(5000);
    expect(loadSyncMeta().pendingWipeAt).toBeUndefined();
    expect(hasUnsyncedChanges()).toBe(false);
  });

  it('ejecuta handleRemoteWipe borrando IDB local cuando el remoto trae wipedAt más reciente', async () => {
    await putMany('strength', [row('r1', '2026-03-01')]);
    saveSyncMeta({
      uid: 'u1',
      dirtyKeys: {},
      deleted: {},
      remoteUpdated: { settings: 1000 },
      lastSyncAt: 1000,
    });
    fakeRemoteDocs.set('users/u1/sync/settings', {
      data: { ...structuredClone(DEFAULT_SETTINGS), theme: 'light', language: 'en' },
      updatedAt: 4000,
      wipedAt: 4000,
    });

    const report = await syncWithCloud('u1');
    expect(report.remoteWiped).toBe(true);
    expect(report.settingsDirection).toBe('pulled');
    expect(await getAll('strength')).toEqual([]);
    expect((await loadSettings()).theme).toBe('light');
    expect((await loadSettings()).language).toBe('en');
    expect(loadSyncMeta().remoteUpdated.settings).toBe(4000);
  });

  it('particiona en múltiples batches al subir más de 450 buckets (MAX_BATCH_OPS)', async () => {
    const rows: StrengthRow[] = Array.from({ length: 455 }, (_, i) =>
      row(`r-${i}`, `${1600 + i}-01-01`),
    );
    await putMany('strength', rows);

    const report = await syncWithCloud('u1');
    expect(report.pushedBuckets).toBe(455);
    expect(batchCommitCount).toBe(2);
    expect(batchOpSizes).toEqual([450, 5]);
    expect(fakeRemoteDocs.has('users/u1/buckets/strength_1600')).toBe(true);
    expect(fakeRemoteDocs.has('users/u1/buckets/strength_2054')).toBe(true);
  });

  it('deleteCloudUserData elimina settings y más de 450 buckets en múltiples batches', async () => {
    fakeRemoteDocs.set('users/u1/sync/settings', { data: DEFAULT_SETTINGS, updatedAt: 1000 });
    for (let i = 0; i < 455; i++) {
      fakeRemoteDocs.set(`users/u1/buckets/strength_${1600 + i}`, {
        kind: 'strength',
        items: {},
        updatedAt: 1000,
      });
    }

    await deleteCloudUserData('u1');
    expect(fakeRemoteDocs.has('users/u1/sync/settings')).toBe(false);
    expect([...fakeRemoteDocs.keys()].filter((k) => k.startsWith('users/u1/buckets/'))).toHaveLength(0);
    expect(batchCommitCount).toBe(2);
    expect(batchOpSizes).toEqual([450, 6]);
  });

  it('mergeSyncSettings fusiona weightSteps remotos y locales y hasCustomSettings los detecta', () => {
    const remote: Settings = {
      ...structuredClone(DEFAULT_SETTINGS),
      weightSteps: { 'jalon al pecho': 5, 'curl martillo': 1 },
    };
    const local: Settings = {
      ...structuredClone(DEFAULT_SETTINGS),
      weightSteps: { 'curl martillo': 2 },
    };

    expect(hasCustomSettings(local)).toBe(true);
    const merged = mergeSyncSettings(local, remote);
    expect(merged.weightSteps).toEqual({
      'jalon al pecho': 5,
      'curl martillo': 2,
    });
  });
});
