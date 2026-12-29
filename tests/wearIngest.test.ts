import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAll, wipeAll } from '../src/lib/db';
import {
  ingestWearWorkouts,
  parseWearWorkoutPayload,
  wearPayloadToStrengthRows,
  type WearWorkoutPayloadV1,
} from '../src/lib/wearIngest';
import type { StrengthRow } from '../src/types';

function makePayload(overrides: Partial<WearWorkoutPayloadV1> = {}): WearWorkoutPayloadV1 {
  return {
    schemaVersion: 1,
    sessionId: 'wear-2026-12-29-empuje-abc',
    date: '2026-12-29',
    day: 'Empuje',
    startedAtMs: 1_767_000_000_000,
    finishedAtMs: 1_767_002_400_000,
    durationSec: 2400,
    avgHr: 128,
    maxHr: 156,
    minHr: 92,
    exercises: [
      {
        name: 'Press banca',
        ts: 1_767_000_005_000,
        durMin: 18.5,
        note: 'Control excéntrico',
        sets: [
          { w: 60, r: 10, kind: 'W', done: true },
          { w: 80, r: 8, restSec: 120, rir: 1, kind: 'S', done: true },
        ],
      },
      {
        name: 'Curl mancuerna',
        durMin: 11.5,
        sets: [{ w: 14, r: 11, rL: 10, rR: 12, restSec: 60, kind: 'F', done: true }],
      },
    ],
    ...overrides,
  };
}

describe('wearIngest', () => {
  beforeEach(async () => {
    await wipeAll();
  });

  it('valida correctamente payloads válidos y rechaza JSON corruptos o esquemas desconocidos', () => {
    expect(parseWearWorkoutPayload(JSON.stringify(makePayload()))).not.toBeNull();
    expect(parseWearWorkoutPayload('{invalid')).toBeNull();
    expect(parseWearWorkoutPayload(JSON.stringify({ ...makePayload(), schemaVersion: 2 }))).toBeNull();
    expect(parseWearWorkoutPayload(JSON.stringify({ ...makePayload(), date: '29-12-2026' }))).toBeNull();
    expect(parseWearWorkoutPayload(JSON.stringify({ ...makePayload(), sessionId: '  ' }))).toBeNull();
  });

  it('mapea sesiones de Wear OS a StrengthRow[] conservando FC, duración, RIR, unilateral y omitiendo Libre', () => {
    const rows = wearPayloadToStrengthRows(makePayload({ sessionId: 'raw-1', day: 'Libre' }));
    expect(rows).toHaveLength(2);

    expect(rows[0]).toMatchObject({
      id: 'wear-raw-1-0',
      sessionId: 'wear-raw-1',
      date: '2026-12-29',
      ref: 'name:Press banca',
      durMin: 18.5,
      avgHr: 128,
      maxHr: 156,
      minHr: 92,
      note: 'Control excéntrico',
    });
    expect(rows[0].day).toBeUndefined();
    expect(rows[0].sets).toEqual([
      { w: 60, r: 10, done: true, kind: 'W' },
      { w: 80, r: 8, done: true, restSec: 120, rir: 1, kind: 'S' },
    ]);

    expect(rows[1]).toMatchObject({
      id: 'wear-raw-1-1',
      sessionId: 'wear-raw-1',
      ref: 'name:Curl mancuerna',
      durMin: 11.5,
    });
    expect(rows[1].sets).toEqual([
      { w: 14, r: 11, rL: 10, rR: 12, done: true, restSec: 60, kind: 'F' },
    ]);
  });

  it('ingiere de forma idempotente en IndexedDB y confirma payloads corruptos sin romper el lote', async () => {
    const valid = makePayload();
    const first = await ingestWearWorkouts([
      { sessionId: 'bad-json', json: '{corrupt' },
      { sessionId: valid.sessionId, json: JSON.stringify(valid) },
    ]);

    expect(first.ingestedSessionIds).toEqual([valid.sessionId]);
    expect(first.ackSessionIds).toEqual(['bad-json', valid.sessionId]);
    expect(first.addedRows).toBe(2);
    expect(first.skippedDuplicates).toBe(0);

    const saved = await getAll<StrengthRow>('strength');
    expect(saved).toHaveLength(2);
    expect(saved.map((r) => r.id).sort()).toEqual([
      'wear-2026-12-29-empuje-abc-0',
      'wear-2026-12-29-empuje-abc-1',
    ]);

    const second = await ingestWearWorkouts([
      { sessionId: valid.sessionId, json: JSON.stringify(valid) },
    ]);
    expect(second.ingestedSessionIds).toEqual([]);
    expect(second.ackSessionIds).toEqual([valid.sessionId]);
    expect(second.addedRows).toBe(0);
    expect(second.skippedDuplicates).toBe(1);
    expect(await getAll<StrengthRow>('strength')).toHaveLength(2);
  });

  it('conserva prefijos live- y manual- sin duplicar wear- para deduplicar handoff', () => {
    const liveRows = wearPayloadToStrengthRows(makePayload({ sessionId: 'live-2026-12-29-empuje-abc' }));
    const manualRows = wearPayloadToStrengthRows(makePayload({ sessionId: 'manual-2026-12-29-push' }));
    expect(liveRows[0].sessionId).toBe('live-2026-12-29-empuje-abc');
    expect(liveRows[0].id).toBe('live-2026-12-29-empuje-abc-0');
    expect(manualRows[0].sessionId).toBe('manual-2026-12-29-push');
  });
});
