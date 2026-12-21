import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAiJob,
  clearSyncJob,
  exportBackup,
  getAll,
  importBackup,
  loadAiJob,
  loadSettings,
  loadSyncJob,
  mergeWellbeing,
  parseBackup,
  putMany,
  sanitizeDataRecord,
  sanitizeSettings,
  saveAiJob,
  saveSyncJob,
  saveWellbeing,
  wipeAll,
} from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import type { AiJob, DailyWellbeing, Measure, SyncJob } from '../src/types';

describe('IndexedDB persistence and sanitization (db.ts)', () => {
  beforeEach(async () => {
    await wipeAll();
  });

  it('saveWellbeing conserva telemetría Samsung y borra campos editables omitidos', async () => {
    await putMany<DailyWellbeing>('wellbeing', [
      {
        date: '2026-11-20',
        sleepScore: 89,
        sleepEff: 93,
        remMin: 95,
        deepMin: 70,
        physRec: 85,
        mentalRec: 82,
        stepKm: 6.8,
        activeMin: 58,
        stepKcal: 340,
        energyScore: 91,
        sleepMin: 450,
        bedTime: '23:10',
        wakeTime: '06:40',
        steps: 9400,
        hrv: 66,
        rhr: 52,
      },
    ]);

    await saveWellbeing({
      date: '2026-11-20',
      sleepMin: 420,
      bedTime: undefined,
      wakeTime: undefined,
      steps: undefined,
      hrv: undefined,
      rhr: undefined,
    });

    const rows = await getAll<DailyWellbeing>('wellbeing');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      date: '2026-11-20',
      sleepScore: 89,
      sleepEff: 93,
      remMin: 95,
      deepMin: 70,
      physRec: 85,
      mentalRec: 82,
      stepKm: 6.8,
      activeMin: 58,
      stepKcal: 340,
      energyScore: 91,
      sleepMin: 420,
    });
  });

  it('mergeWellbeing conserva datos previos cuando la importación trae campos parciales', async () => {
    await putMany<DailyWellbeing>('wellbeing', [
      {
        date: '2026-11-21',
        steps: 8700,
        bedTime: '23:30',
        hrv: 61,
      },
    ]);

    await mergeWellbeing([
      {
        date: '2026-11-21',
        sleepMin: 445,
        sleepScore: 84,
        steps: undefined,
      },
    ]);

    const rows = await getAll<DailyWellbeing>('wellbeing');
    expect(rows).toEqual([
      {
        date: '2026-11-21',
        steps: 8700,
        bedTime: '23:30',
        hrv: 61,
        sleepMin: 445,
        sleepScore: 84,
      },
    ]);
  });

  it('persiste, lee y limpia AiJob y SyncJob en kv store', async () => {
    const aiJob: AiJob = {
      id: 'ai-job-1',
      status: 'running',
      tone: 'technical',
      payload: { fase: 'Volumen' },
      createdAt: 1000,
      updatedAt: 2000,
      attempts: 1,
      startedAt: 1500,
    };
    await saveAiJob(aiJob);
    expect(await loadAiJob()).toEqual(aiJob);
    await clearAiJob();
    expect(await loadAiJob()).toBeUndefined();

    const syncJob: SyncJob = {
      id: 'cloud-sync',
      status: 'error',
      createdAt: 3000,
      updatedAt: 4000,
      attempts: 2,
      error: 'Sin conexión estable.',
      nextAttemptAt: 12000,
    };
    await saveSyncJob(syncJob);
    expect(await loadSyncJob()).toEqual(syncJob);
    await clearSyncJob();
    expect(await loadSyncJob()).toBeUndefined();
  });

  it('importBackup carga colecciones y ajustes y wipeAll limpia toda la base de datos', async () => {
    const backup = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-22T10:00:00Z',
        strength: [
          {
            id: 'str-1',
            sessionId: 'sess-1',
            ts: 1700000000000,
            date: '2026-11-22',
            ref: 'name:Press de banca',
            sets: [{ w: 80, r: 8 }],
            day: 'Push',
          },
        ],
        cardio: [
          {
            id: 'car-1',
            ts: 1700000005000,
            date: '2026-11-22',
            type: 1,
            durMin: 25,
            distKm: 4.2,
            avgHr: 144,
            kcal: 240,
          },
        ],
        measures: [{ date: '2026-11-22', weight: 76.4, bf: 14.2 }],
        wellbeing: [{ date: '2026-11-22', steps: 10200 }],
        settings: { theme: 'light', notes: { 'Press de banca': 'Pausa 1s' } },
      }),
    );

    await importBackup(backup);

    expect(await getAll('strength')).toHaveLength(1);
    expect(await getAll('cardio')).toHaveLength(1);
    expect(await getAll('measures')).toEqual([{ date: '2026-11-22', weight: 76.4, bf: 14.2 }]);
    expect(await getAll('wellbeing')).toEqual([{ date: '2026-11-22', steps: 10200 }]);
    const loadedSettings = await loadSettings();
    expect(loadedSettings.theme).toBe('light');
    expect(loadedSettings.notes['Press de banca']).toBe('Pausa 1s');

    await wipeAll();

    expect(await getAll('strength')).toEqual([]);
    expect(await getAll('cardio')).toEqual([]);
    expect(await getAll('measures')).toEqual([]);
    expect(await getAll('wellbeing')).toEqual([]);
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('sanitizeSettings conserva un mapa vacío de rutinas sin restaurar plantillas', () => {
    expect(sanitizeSettings({ routines: {} }).routines).toEqual({});
  });

  it('exportBackup realiza un round-trip completo a través de parseBackup e importBackup', async () => {
    const original = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-23T09:00:00Z',
        strength: [
          {
            id: 'str-rt',
            sessionId: 'sess-rt',
            ts: 1700000010000,
            date: '2026-11-23',
            ref: 'name:Sentadilla',
            sets: [{ w: 100, r: 5, rir: 2 }],
            day: 'Leg',
          },
        ],
        cardio: [
          {
            id: 'car-rt',
            ts: 1700000020000,
            date: '2026-11-23',
            type: 1001,
            durMin: 30,
            distKm: 5,
            avgHr: 148,
            kcal: 310,
          },
        ],
        measures: [{ date: '2026-11-23', weight: 75.8, bf: 13.9 }],
        wellbeing: [{ date: '2026-11-23', sleepMin: 460, steps: 9800 }],
        settings: { theme: 'dark', notes: { Sentadilla: 'Profunda' } },
      }),
    );

    await importBackup(original);
    const exported = await exportBackup();
    const reparsed = parseBackup(JSON.stringify(exported));

    await wipeAll();
    await importBackup(reparsed);

    expect(await getAll('strength')).toEqual(original.strength);
    expect(await getAll('cardio')).toEqual(original.cardio);
    expect(await getAll('measures')).toEqual(original.measures);
    expect(await getAll('wellbeing')).toEqual(original.wellbeing);
    const settings = await loadSettings();
    expect(settings.theme).toBe('dark');
    expect(settings.notes.Sentadilla).toBe('Profunda');
  });

  it('parseBackup rechaza archivos que superan el límite MAX_BACKUP_BYTES (50 MB)', () => {
    const oversized = 'x'.repeat(50 * 1024 * 1024 + 1);
    expect(() => parseBackup(oversized)).toThrow(/demasiado grande/i);
  });

  it('descarta valores fuera de cotas físicas al sanear medidas corporales', () => {
    const outOfBounds = sanitizeDataRecord('measures', {
      date: '2026-11-22',
      weight: 0,
      bf: 76,
      muscle: 3,
      waist: 300,
      armL: 5,
      thighR: 251,
      torso: 102,
      note: 'válida parcial',
    }) as Measure | null;

    expect(outOfBounds).toEqual({
      date: '2026-11-22',
      torso: 102,
      note: 'válida parcial',
    });

    const tooHeavy = sanitizeDataRecord('measures', {
      date: '2026-11-22',
      weight: 401,
      bf: 0.5,
    }) as Measure | null;

    expect(tooHeavy).toEqual({ date: '2026-11-22' });
  });
});
