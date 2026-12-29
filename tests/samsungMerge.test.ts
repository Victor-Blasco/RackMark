import { describe, expect, it } from 'vitest';
import { sanitizeSettings } from '../src/lib/db';
import { isManualStrengthRow, mergeSamsungStrengthWithManual } from '../src/lib/samsungMerge';
import { mergeExternalHealthPayload } from '../src/store/dataSyncActions';
import type { StrengthRow } from '../src/types';
import { makeTestState } from './helpers/makeState';

const makeSettings = (customNames: Record<string, string> = {}) =>
  sanitizeSettings({ customNames });

describe('samsungMerge', () => {
  it('detecta correctamente filas manuales frente a filas de Samsung', () => {
    expect(
      isManualStrengthRow({
        id: 'manual-2026-11-20-press-banca',
        sessionId: 'manual-1700000000',
        ts: 1,
        date: '2026-11-20',
        ref: 'name:Press banca',
        sets: [{ w: 80, r: 8 }],
      }),
    ).toBe(true);
    expect(
      isManualStrengthRow({
        id: 'uuid-samsung-1',
        sessionId: 'routine-uuid-1',
        ts: 1,
        date: '2026-11-20',
        ref: 'custom-uuid-1',
        sets: [{ w: 80, r: 8 }],
      }),
    ).toBe(false);
  });

  it('en días sin entrenamiento manual importa las filas de Samsung sin cambios', () => {
    const samsung: StrengthRow[] = [
      {
        id: 's1',
        sessionId: 'r1',
        ts: 1000,
        date: '2026-11-19',
        ref: 'custom-1',
        sets: [{ w: 60, r: 10 }],
        durMin: 8,
        avgHr: 128,
        maxHr: 145,
        minHr: 102,
        kcal: 55,
      },
    ];
    const res = mergeSamsungStrengthWithManual([], samsung, makeSettings({ 'custom-1': 'Remo' }));
    expect(res.toUpsert).toEqual(samsung);
    expect(res.mergedDays).toBe(0);
    expect(res.enrichedRows).toBe(0);
    expect(res.skippedExtraRows).toBe(0);
  });

  it('en días con entrenamiento manual agrupa bloques duplicados de Samsung, suma durMin/kcal, pondera avgHr y nunca toca las series manuales', () => {
    const manualRow: StrengthRow = {
      id: 'manual-1-press',
      sessionId: 'manual-sess-1',
      ts: 2000,
      date: '2026-11-20',
      ref: 'name:Press Banca',
      sets: [
        { w: 82.5, r: 8, rir: 2, restSec: 120 },
        { w: 82.5, r: 8, rir: 1, restSec: 120 },
        { w: 82.5, r: 7, rir: 0 },
      ],
      note: 'Buen control excéntrico',
      day: 'Empuje',
    };
    const samsungRows: StrengthRow[] = [
      {
        id: 'sam-block-1',
        sessionId: 'sam-r-1',
        ts: 2001,
        date: '2026-11-20',
        ref: 'custom-bench',
        sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }],
        durMin: 6,
        avgHr: 120,
        maxHr: 142,
        minHr: 98,
        kcal: 40,
      },
      {
        id: 'sam-block-2',
        sessionId: 'sam-r-1',
        ts: 2500,
        date: '2026-11-20',
        ref: 'custom-bench',
        sets: [{ w: 80, r: 6 }],
        durMin: 4,
        avgHr: 135,
        maxHr: 152,
        minHr: 105,
        kcal: 30,
      },
    ];

    const res = mergeSamsungStrengthWithManual(
      [manualRow],
      samsungRows,
      makeSettings({ 'custom-bench': 'Press banca' }),
    );

    expect(res.mergedDays).toBe(1);
    expect(res.enrichedRows).toBe(1);
    expect(res.skippedExtraRows).toBe(0);
    expect(res.toUpsert).toHaveLength(1);

    const out = res.toUpsert[0];
    expect(out.id).toBe(manualRow.id);
    expect(out.sessionId).toBe(manualRow.sessionId);
    expect(out.ref).toBe(manualRow.ref);
    expect(out.sets).toEqual(manualRow.sets);
    expect(out.note).toBe('Buen control excéntrico');
    expect(out.day).toBe('Empuje');
    expect(out.durMin).toBe(10);
    expect(out.kcal).toBe(70);
    expect(out.maxHr).toBe(152);
    expect(out.minHr).toBe(98);
    // Media ponderada: (120 * 6 + 135 * 4) / 10 = 126
    expect(out.avgHr).toBe(126);
  });

  it('mantiene intactos ejercicios manuales ausentes en Samsung y descarta ejercicios extra de Samsung sin contaminar', () => {
    const manualBench: StrengthRow = {
      id: 'manual-bench',
      sessionId: 'manual-s1',
      ts: 1000,
      date: '2026-11-21',
      ref: 'name:Press banca',
      sets: [{ w: 80, r: 8 }],
    };
    const manualLaterals: StrengthRow = {
      id: 'manual-lat',
      sessionId: 'manual-s1',
      ts: 2000,
      date: '2026-11-21',
      ref: 'name:Elevaciones laterales',
      sets: [{ w: 12, r: 15 }],
    };
    const samsungRows: StrengthRow[] = [
      {
        id: 'sam-bench',
        sessionId: 'sam-r1',
        ts: 1001,
        date: '2026-11-21',
        ref: 'custom-bench',
        sets: [{ w: 80, r: 8 }],
        avgHr: 124,
        kcal: 45,
      },
      {
        id: 'sam-extra',
        sessionId: 'sam-r1',
        ts: 3000,
        date: '2026-11-21',
        ref: 'custom-unknown-extra',
        sets: [{ w: 50, r: 12 }],
        avgHr: 118,
        kcal: 30,
      },
    ];

    const res = mergeSamsungStrengthWithManual(
      [manualBench, manualLaterals],
      samsungRows,
      makeSettings({ 'custom-bench': 'Press banca', 'custom-unknown-extra': 'Face pull' }),
    );

    expect(res.mergedDays).toBe(1);
    expect(res.enrichedRows).toBe(1);
    expect(res.skippedExtraRows).toBe(1);
    expect(res.toUpsert).toHaveLength(1);
    expect(res.toUpsert[0].id).toBe('manual-bench');
    expect(res.toUpsert[0].avgHr).toBe(124);
    expect(res.toUpsert[0].kcal).toBe(45);
    expect(manualLaterals.avgHr).toBeUndefined();
  });

  it('es idempotente al reimportar el mismo ZIP de Samsung sobre filas ya enriquecidas', () => {
    const manualRow: StrengthRow = {
      id: 'manual-squat',
      sessionId: 'manual-s2',
      ts: 1000,
      date: '2026-11-22',
      ref: 'name:Sentadilla',
      sets: [{ w: 100, r: 5 }],
    };
    const samsungRows: StrengthRow[] = [
      {
        id: 'sam-sq-1',
        sessionId: 'sam-r2',
        ts: 1001,
        date: '2026-11-22',
        ref: 'custom-sq',
        sets: [{ w: 100, r: 5 }],
        durMin: 9,
        avgHr: 138,
        maxHr: 162,
        minHr: 110,
        kcal: 80,
      },
    ];
    const settings = makeSettings({ 'custom-sq': 'Sentadilla' });
    const first = mergeSamsungStrengthWithManual([manualRow], samsungRows, settings);
    const second = mergeSamsungStrengthWithManual(first.toUpsert, samsungRows, settings);

    expect(second.toUpsert).toEqual(first.toUpsert);
    expect(second.toUpsert[0].durMin).toBe(9);
    expect(second.toUpsert[0].kcal).toBe(80);
  });

  it('mergeExternalHealthPayload fusiona medidas/bienestar sin perder campos previos y elimina cardio por deletedCardioIds', async () => {
    const state = makeTestState({
      demoMode: true,
      cardio: [
        { id: 'hc:keep-1', ts: 1000, date: '2026-12-12', type: 1001, durMin: 20, distKm: 1.5, avgHr: 110, kcal: 90 },
        { id: 'hc:del-1', ts: 2000, date: '2026-12-13', type: 1002, durMin: 30, distKm: 5, avgHr: 150, kcal: 320 },
      ],
      measures: [{ date: '2026-12-13', waist: 78, weight: 74.5 }],
      wellbeing: [{ date: '2026-12-13', rhr: 54, sleepMin: 400 }],
    });

    const stats = await mergeExternalHealthPayload(state, {
      strength: [],
      cardio: [
        { id: 'hc:new-1', ts: 3000, date: '2026-12-14', type: 11007, durMin: 45, distKm: 18, avgHr: 138, kcal: 410 },
      ],
      measures: [{ date: '2026-12-13', weight: 74.2, bf: 13.8 }],
      wellbeing: [{ date: '2026-12-13', sleepMin: 430, bedTime: '23:45', wakeTime: '06:55', steps: 9100 }],
      deletedCardioIds: ['hc:del-1', 'hc:non-existent'],
      syncMode: 'incremental',
    });

    expect(stats.cardioCount).toBe(1);
    expect(stats.deletedCardioCount).toBe(1);
    expect(stats.measuresCount).toBe(1);
    expect(stats.wellbeingCount).toBe(1);
    expect(state.cardio.map((c) => c.id)).toEqual(['hc:keep-1', 'hc:new-1']);
    expect(state.measures[0]).toEqual({ date: '2026-12-13', waist: 78, weight: 74.2, bf: 13.8 });
    expect(state.wellbeing[0]).toEqual({
      date: '2026-12-13',
      rhr: 54,
      sleepMin: 430,
      bedTime: '23:45',
      wakeTime: '06:55',
      steps: 9100,
    });
  });

  it('mergeExternalHealthPayload deduplica cardio entre hc: y sh: y fusiona muscle BIA y energyScore', async () => {
    const state = makeTestState({
      demoMode: true,
      cardio: [
        { id: 'hc:run-1', ts: 1700000000000, date: '2026-12-14', type: 1002, durMin: 35, distKm: 6.1, avgHr: 152, kcal: 410 },
      ],
      measures: [{ date: '2026-12-14', waist: 79, weight: 74.1 }],
      wellbeing: [{ date: '2026-12-14', sleepMin: 420 }],
    });

    await mergeExternalHealthPayload(state, {
      strength: [],
      cardio: [
        { id: 'sh:run-xyz', ts: 1700000030000, date: '2026-12-14', type: 1002, durMin: 35.2, distKm: 6.15, avgHr: 153, kcal: 415, vo2: 49.4 },
      ],
      measures: [{ date: '2026-12-14', weight: 74.1, bf: 13.4, muscle: 35.8 }],
      wellbeing: [{ date: '2026-12-14', energyScore: 86 }],
      syncMode: 'full',
    });

    expect(state.cardio).toHaveLength(1);
    expect(state.cardio[0].id).toBe('hc:run-1');
    expect(state.cardio[0].vo2).toBe(49.4);
    expect(state.measures[0]).toEqual({ date: '2026-12-14', waist: 79, weight: 74.1, bf: 13.4, muscle: 35.8 });
    expect(state.wellbeing[0]).toEqual({ date: '2026-12-14', sleepMin: 420, energyScore: 86 });

    // Re-sincronizar hc:run-1 sin vo2 conserva vo2 previo; intra-lote se fusiona y distinto tipo no se mezcla
    await mergeExternalHealthPayload(state, {
      strength: [],
      cardio: [
        { id: 'hc:run-1', ts: 1700000000000, date: '2026-12-14', type: 1002, durMin: 35, distKm: 6.1, avgHr: 152, kcal: 412 },
        { id: 'hc:walk-1', ts: 1700010000000, date: '2026-12-14', type: 1001, durMin: 20, distKm: 1.8, avgHr: 104, kcal: 90 },
        { id: 'sh:walk-1', ts: 1700010030000, date: '2026-12-14', type: 1001, durMin: 20, distKm: 1.85, avgHr: 106, kcal: 95 },
        { id: 'sh:bike-1', ts: 1700010030000, date: '2026-12-14', type: 11007, durMin: 20, distKm: 7.0, avgHr: 130, kcal: 180 },
      ],
      wellbeing: [],
    });

    expect(state.cardio.find((c) => c.id === 'hc:run-1')?.vo2).toBe(49.4);
    expect(state.cardio.filter((c) => c.type === 1001)).toHaveLength(1);
    expect(state.cardio.some((c) => c.id === 'sh:bike-1')).toBe(true);
  });

  it('conserva FC y duración de una fila wear- al fusionar con Samsung Health y completa solo campos ausentes', () => {
    const wearRow: StrengthRow = {
      id: 'wear-2026-12-29-push-0',
      sessionId: 'wear-2026-12-29-push',
      ts: 1000,
      date: '2026-12-29',
      ref: 'name:Press banca',
      sets: [{ w: 82.5, r: 8, done: true }],
      durMin: 16,
      avgHr: 129,
      maxHr: 154,
      minHr: 96,
      day: 'Empuje',
    };
    const samsungRows: StrengthRow[] = [
      {
        id: 'sam-bench-wear',
        sessionId: 'sam-r-wear',
        ts: 1001,
        date: '2026-12-29',
        ref: 'custom-bench',
        sets: [{ w: 80, r: 8 }],
        durMin: 22,
        avgHr: 118,
        maxHr: 140,
        minHr: 88,
        kcal: 115,
      },
    ];

    expect(isManualStrengthRow(wearRow)).toBe(true);
    const res = mergeSamsungStrengthWithManual([wearRow], samsungRows, makeSettings({ 'custom-bench': 'Press banca' }));
    expect(res.mergedDays).toBe(1);
    expect(res.toUpsert).toHaveLength(1);
    expect(res.toUpsert[0]).toMatchObject({
      id: wearRow.id,
      durMin: 16,
      avgHr: 129,
      maxHr: 154,
      minHr: 96,
      kcal: 115,
    });
  });
});
