import type { SetKind, SetRec, StrengthRow } from '../types';
import { getAll, putMany } from './db';
import { isValidIsoDate } from './seed';
import { markBucketUpserts } from './syncMeta';

/** Serie individual enviada por la app Wear OS dentro de `WearWorkoutPayloadV1`. */
export interface WearWorkoutSetV1 {
  w: number;
  r: number;
  rL?: number;
  rR?: number;
  done?: boolean;
  restSec?: number;
  rir?: number;
  kind?: string;
}

/** Ejercicio individual enviado por la app Wear OS dentro de `WearWorkoutPayloadV1`. */
export interface WearWorkoutExerciseV1 {
  name: string;
  ts?: number;
  durMin?: number;
  note?: string;
  sets: WearWorkoutSetV1[];
}

/** Contrato de sesión completada enviado por Wear OS (`/rackmark/workout/v1/<sessionId>`). */
export interface WearWorkoutPayloadV1 {
  schemaVersion: 1;
  sessionId: string;
  date: string;
  day?: string;
  startedAtMs?: number;
  finishedAtMs?: number;
  durationSec?: number;
  avgHr?: number;
  maxHr?: number;
  minHr?: number;
  exercises: WearWorkoutExerciseV1[];
}

/** Entrada cruda drenada desde la bandeja nativa de Android. */
export interface PendingWearWorkout {
  sessionId: string;
  json: string;
}

/** Resultado de ingerir un lote de sesiones enviadas desde Wear OS. */
export interface WearIngestResult {
  ingestedSessionIds: string[];
  ackSessionIds: string[];
  addedRows: number;
  skippedDuplicates: number;
}

const VALID_KINDS = new Set<SetKind>(['W', 'S', 'F', 'D']);

const isPositiveFinite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * Valida y parsea un payload `WearWorkoutPayloadV1` recibido desde Wear OS.
 * Devuelve `null` si el JSON está corrupto o incumple el contrato mínimo.
 */
export function parseWearWorkoutPayload(raw: string | unknown): WearWorkoutPayloadV1 | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  if (rec.schemaVersion !== 1) return null;
  if (typeof rec.sessionId !== 'string' || !rec.sessionId.trim()) return null;
  if (typeof rec.date !== 'string' || !isValidIsoDate(rec.date)) return null;
  if (!Array.isArray(rec.exercises)) return null;
  return rec as unknown as WearWorkoutPayloadV1;
}

function cleanWearSet(raw: WearWorkoutSetV1): SetRec | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = Number(raw.w);
  const r = Math.round(Number(raw.r));
  if (!Number.isFinite(w) || w < 0 || !Number.isFinite(r) || r <= 0) return null;
  const rL = raw.rL != null ? Math.round(Number(raw.rL)) : undefined;
  const rR = raw.rR != null ? Math.round(Number(raw.rR)) : undefined;
  const hasUnilateral = rL != null && rR != null && Number.isFinite(rL) && Number.isFinite(rR) && rL >= 0 && rR >= 0;
  const restSec = raw.restSec != null && Number.isFinite(Number(raw.restSec)) && Number(raw.restSec) >= 0
    ? Math.round(Number(raw.restSec))
    : undefined;
  const rir = raw.rir != null && Number.isFinite(Number(raw.rir))
    ? Math.min(10, Math.max(0, Math.round(Number(raw.rir))))
    : undefined;
  const rawKind = typeof raw.kind === 'string' ? (raw.kind.toUpperCase() as SetKind) : undefined;
  const kind = rawKind && VALID_KINDS.has(rawKind) ? rawKind : undefined;

  return {
    w: Math.round(w * 100) / 100,
    r,
    ...(hasUnilateral ? { rL, rR } : {}),
    done: true,
    ...(restSec != null ? { restSec } : {}),
    ...(rir != null ? { rir } : {}),
    ...(kind ? { kind } : {}),
  };
}

/**
 * Transforma una sesión `WearWorkoutPayloadV1` validada en filas `StrengthRow[]` compatibles
 * con el almacenamiento local, el análisis y Firestore.
 */
export function wearPayloadToStrengthRows(payload: WearWorkoutPayloadV1): StrengthRow[] {
  const rawSessionId = payload.sessionId.trim();
  const hasKnownPrefix = rawSessionId.startsWith('wear-')
    || rawSessionId.startsWith('live-')
    || rawSessionId.startsWith('manual-');
  const sessionId = hasKnownPrefix ? rawSessionId : `wear-${rawSessionId}`;
  const baseTs = isPositiveFinite(payload.startedAtMs)
    ? Math.round(payload.startedAtMs)
    : Date.parse(`${payload.date}T12:00:00Z`) || Date.now();
  const dayClean = typeof payload.day === 'string' ? payload.day.trim() : '';
  const day = dayClean && dayClean !== 'Libre' ? dayClean : undefined;
  const avgHr = isPositiveFinite(payload.avgHr) ? Math.round(payload.avgHr) : undefined;
  const maxHr = isPositiveFinite(payload.maxHr) ? Math.round(payload.maxHr) : undefined;
  const minHr = isPositiveFinite(payload.minHr) ? Math.round(payload.minHr) : undefined;

  const rows: StrengthRow[] = [];
  payload.exercises.forEach((ex, idx) => {
    const name = typeof ex?.name === 'string' ? ex.name.trim() : '';
    if (!name || !Array.isArray(ex.sets)) return;
    const sets = ex.sets.map(cleanWearSet).filter((s): s is SetRec => s !== null);
    if (!sets.length) return;

    const ts = isPositiveFinite(ex.ts) ? Math.round(ex.ts) : baseTs + idx * 1000;
    const durMin = isPositiveFinite(ex.durMin) ? Math.round(ex.durMin * 10) / 10 : undefined;
    const note = typeof ex.note === 'string' && ex.note.trim() ? ex.note.trim().slice(0, 200) : undefined;

    rows.push({
      id: `${sessionId}-${rows.length}`,
      sessionId,
      ts,
      date: payload.date,
      ref: `name:${name}`,
      sets,
      ...(durMin != null ? { durMin } : {}),
      ...(avgHr != null ? { avgHr } : {}),
      ...(maxHr != null ? { maxHr } : {}),
      ...(minHr != null ? { minHr } : {}),
      ...(note ? { note } : {}),
      ...(day ? { day } : {}),
    });
  });

  return rows;
}

/**
 * Ingiere de forma idempotente sesiones pendientes de Wear OS en IndexedDB y `SyncMeta`.
 * Los payloads corruptos o duplicados se incluyen igualmente en `ackSessionIds` para evitar bucles.
 */
export async function ingestWearWorkouts(items: PendingWearWorkout[]): Promise<WearIngestResult> {
  if (!items.length) {
    return { ingestedSessionIds: [], ackSessionIds: [], addedRows: 0, skippedDuplicates: 0 };
  }

  const existing = await getAll<StrengthRow>('strength');
  const existingIds = new Set(existing.map((r) => r.id));
  const existingSessions = new Set(existing.map((r) => r.sessionId));

  const toPersist: StrengthRow[] = [];
  const ingestedSessionIds: string[] = [];
  const ackSessionIds: string[] = [];
  let skippedDuplicates = 0;

  for (const item of items) {
    const payload = parseWearWorkoutPayload(item.json);
    if (!payload) {
      ackSessionIds.push(item.sessionId);
      continue;
    }
    const rows = wearPayloadToStrengthRows(payload);
    if (!rows.length) {
      ackSessionIds.push(item.sessionId);
      continue;
    }

    const normalizedSessionId = rows[0].sessionId;
    if (existingSessions.has(normalizedSessionId) || rows.every((r) => existingIds.has(r.id))) {
      skippedDuplicates += 1;
      ackSessionIds.push(item.sessionId);
      continue;
    }

    for (const row of rows) {
      toPersist.push(row);
      existingIds.add(row.id);
    }
    existingSessions.add(normalizedSessionId);
    ingestedSessionIds.push(item.sessionId);
    ackSessionIds.push(item.sessionId);
  }

  if (toPersist.length > 0) {
    await putMany('strength', toPersist);
    markBucketUpserts('strength', toPersist);
  }

  return {
    ingestedSessionIds,
    ackSessionIds,
    addedRows: toPersist.length,
    skippedDuplicates,
  };
}
