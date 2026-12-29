import type { LiveHeartRate, LiveWorkout, LogExDraft, SetKind, SetRec } from '../types';
import { isValidIsoDate, norm } from './seed';

/** Versión del esquema de sincronización en vivo móvil ↔ reloj. */
export const WEAR_LIVE_SCHEMA_VERSION = 1;

/** Edad máxima (3 h) para considerar vigente una sesión remota activa de handoff. */
export const REMOTE_LIVE_MAX_AGE_MS = 3 * 60 * 60 * 1000;

export type WearLiveOrigin = 'phone' | 'watch';
export type WearLiveStatus = 'active' | 'finished' | 'discarded';

/** Estado serializado del temporizador de descanso en vivo. */
export interface WearLiveRestV1 {
  totalSec: number;
  startedAtMs: number;
  untilMs: number;
  exIdx: number;
  setIdx: number;
  pausedRemainingSec?: number;
}

/** Ejercicio serializado dentro de `WearLiveStateV1`. */
export interface WearLiveExerciseV1 {
  name: string;
  note?: string;
  supersetId?: string;
  restSec?: number;
  startedAtMs?: number;
  sets: SetRec[];
}

/** Contrato bidireccional de sesión activa entre el móvil y Wear OS. */
export interface WearLiveStateV1 {
  schemaVersion: 1;
  sessionId: string;
  origin: WearLiveOrigin;
  status: WearLiveStatus;
  rev: number;
  updatedAtMs: number;
  date: string;
  day: string;
  startedAtMs: number;
  pausedAtMs?: number;
  totalPausedMs?: number;
  curExIdx: number;
  curSetIdx: number;
  targetRestSec: number;
  rest?: WearLiveRestV1;
  hr?: LiveHeartRate;
  exercises: WearLiveExerciseV1[];
}

/** Pulso ligero de frecuencia cardíaca enviado desde Wear OS vía `MessageClient`. */
export interface WearLiveHrPulseV1 {
  sessionId: string;
  currentBpm?: number;
  avgBpm?: number;
  maxBpm?: number;
  minBpm?: number;
}

/** Decisión pura al recibir un estado en vivo emitido por el reloj. */
export type LiveSyncDecision =
  | { kind: 'ignore'; clearRemoteBanner: boolean }
  | { kind: 'offerHandoff'; remote: WearLiveStateV1 }
  | { kind: 'applyUpdate'; nextLive: LiveWorkout }
  | { kind: 'clearLocal'; reason: 'finished' | 'discarded'; sessionId: string }
  | { kind: 'conflict'; remote: WearLiveStateV1 };

const VALID_KINDS = new Set<SetKind>(['W', 'S', 'F', 'D']);
const VALID_ORIGINS = new Set<WearLiveOrigin>(['phone', 'watch']);
const VALID_STATUSES = new Set<WearLiveStatus>(['active', 'finished', 'discarded']);

const isFinitePos = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

const isFiniteNonNeg = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

function cleanHr(raw: unknown): LiveHeartRate | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const currentBpm = isFinitePos(r.currentBpm) ? Math.round(r.currentBpm) : undefined;
  const avgBpm = isFinitePos(r.avgBpm) ? Math.round(r.avgBpm) : undefined;
  const maxBpm = isFinitePos(r.maxBpm) ? Math.round(r.maxBpm) : undefined;
  const minBpm = isFinitePos(r.minBpm) ? Math.round(r.minBpm) : undefined;
  if (currentBpm == null && avgBpm == null && maxBpm == null && minBpm == null) return undefined;
  return {
    ...(currentBpm != null ? { currentBpm } : {}),
    ...(avgBpm != null ? { avgBpm } : {}),
    ...(maxBpm != null ? { maxBpm } : {}),
    ...(minBpm != null ? { minBpm } : {}),
  };
}

function cleanSet(raw: unknown): SetRec | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const w = Number(s.w);
  const r = Math.round(Number(s.r));
  if (!Number.isFinite(w) || w < 0 || !Number.isFinite(r) || r < 0) return null;
  const rL = s.rL != null && Number.isFinite(Number(s.rL)) && Number(s.rL) >= 0
    ? Math.round(Number(s.rL))
    : undefined;
  const rR = s.rR != null && Number.isFinite(Number(s.rR)) && Number(s.rR) >= 0
    ? Math.round(Number(s.rR))
    : undefined;
  const restSec = s.restSec != null && Number.isFinite(Number(s.restSec)) && Number(s.restSec) >= 0
    ? Math.round(Number(s.restSec))
    : undefined;
  const rir = s.rir != null && Number.isFinite(Number(s.rir))
    ? Math.min(10, Math.max(0, Math.round(Number(s.rir))))
    : undefined;
  const rawKind = typeof s.kind === 'string' ? (s.kind.toUpperCase() as SetKind) : undefined;
  const kind = rawKind && VALID_KINDS.has(rawKind) ? rawKind : undefined;

  return {
    w: Math.round(w * 100) / 100,
    r,
    ...(rL != null && rR != null ? { rL, rR } : {}),
    ...(s.done === true ? { done: true } : {}),
    ...(restSec != null ? { restSec } : {}),
    ...(rir != null ? { rir } : {}),
    ...(kind ? { kind } : {}),
  };
}

/**
 * Genera un `sessionId` estable, único y seguro para rutas/archivos a partir de la fecha y rutina.
 */
export function buildLiveSessionId(date: string, day: string, startedAtMs: number): string {
  const slug = norm(day).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18) || 'libre';
  return `live-${date}-${slug}-${Math.max(1, Math.floor(startedAtMs)).toString(36)}`;
}

/**
 * Serializa un `LiveWorkout` local al contrato compartido `WearLiveStateV1`.
 */
export function liveWorkoutToWearLiveState(
  live: LiveWorkout,
  status: WearLiveStatus,
  origin: WearLiveOrigin = 'phone',
  nowMs = Date.now(),
): WearLiveStateV1 {
  const sessionId = live.sessionId?.trim() || buildLiveSessionId(live.date, live.day, live.startedAt);
  const rev = Math.max(1, Math.floor(live.syncRev ?? 1));
  const updatedAtMs = Math.max(live.lastActivityAt ?? 0, live.startedAt, nowMs);
  const safeCurIdx = live.exercises.length
    ? Math.min(Math.max(0, live.curIdx), live.exercises.length - 1)
    : 0;
  const curEx = live.exercises[safeCurIdx];
  const firstPending = curEx ? curEx.sets.findIndex((s) => !s.done) : -1;
  const curSetIdx = firstPending >= 0 ? firstPending : Math.max(0, (curEx?.sets.length ?? 1) - 1);

  const hasRest = live.restUntil != null || (live.restPausedRemSec != null && live.restPausedRemSec > 0);
  const rest: WearLiveRestV1 | undefined = status === 'active' && hasRest
    ? {
        totalSec: Math.max(15, Math.round(live.restTotalSec ?? live.targetRestSec ?? 90)),
        startedAtMs: Math.round(live.restStartedAt ?? updatedAtMs),
        untilMs: Math.round(
          live.restUntil ?? (updatedAtMs + Math.max(1, Math.round(live.restPausedRemSec ?? 0)) * 1000),
        ),
        exIdx: live.restRef?.ei ?? safeCurIdx,
        setIdx: live.restRef?.si ?? Math.max(0, curSetIdx - 1),
        ...(live.restPausedRemSec != null && live.restPausedRemSec > 0
          ? { pausedRemainingSec: Math.round(live.restPausedRemSec) }
          : {}),
      }
    : undefined;

  const hr = cleanHr(live.hr);
  const exercises: WearLiveExerciseV1[] = status === 'active'
    ? live.exercises.map((ex) => {
        const note = ex.note.trim().slice(0, 200);
        const supersetId = ex.supersetId?.trim();
        return {
          name: ex.name,
          ...(note ? { note } : {}),
          ...(supersetId ? { supersetId } : {}),
          ...(ex.restSec != null && Number.isFinite(ex.restSec) ? { restSec: Math.round(ex.restSec) } : {}),
          ...(ex.meta?.ts != null && Number.isFinite(ex.meta.ts) ? { startedAtMs: Math.round(ex.meta.ts) } : {}),
          sets: ex.sets.map((s) => cleanSet(s)).filter((s): s is SetRec => s !== null),
        };
      })
    : [];

  return {
    schemaVersion: WEAR_LIVE_SCHEMA_VERSION,
    sessionId,
    origin,
    status,
    rev,
    updatedAtMs,
    date: live.date,
    day: live.day,
    startedAtMs: Math.round(live.startedAt),
    curExIdx: safeCurIdx,
    curSetIdx,
    targetRestSec: Math.max(15, Math.round(live.targetRestSec || 90)),
    ...(rest ? { rest } : {}),
    ...(hr ? { hr } : {}),
    exercises,
  };
}

/**
 * Valida y parsea un payload `WearLiveStateV1` recibido desde Wear OS.
 */
export function parseWearLiveState(raw: string | unknown): WearLiveStateV1 | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const r = obj as Record<string, unknown>;
  if (r.schemaVersion !== WEAR_LIVE_SCHEMA_VERSION) return null;
  if (typeof r.sessionId !== 'string' || !r.sessionId.trim()) return null;
  const origin = typeof r.origin === 'string' && VALID_ORIGINS.has(r.origin as WearLiveOrigin)
    ? (r.origin as WearLiveOrigin)
    : null;
  const status = typeof r.status === 'string' && VALID_STATUSES.has(r.status as WearLiveStatus)
    ? (r.status as WearLiveStatus)
    : null;
  if (!origin || !status) return null;
  if (!isFiniteNonNeg(r.rev) || !isFinitePos(r.updatedAtMs)) return null;

  const date = typeof r.date === 'string' && isValidIsoDate(r.date) ? r.date : '';
  const day = typeof r.day === 'string' && r.day.trim() ? r.day.trim() : 'Libre';
  const startedAtMs = isFinitePos(r.startedAtMs) ? Math.round(r.startedAtMs) : Math.round(r.updatedAtMs);
  if (status === 'active' && !date) return null;

  const rawExercises = Array.isArray(r.exercises) ? r.exercises : [];
  const exercises: WearLiveExerciseV1[] = [];
  for (const item of rawExercises) {
    if (!item || typeof item !== 'object') continue;
    const ex = item as Record<string, unknown>;
    const name = typeof ex.name === 'string' ? ex.name.trim() : '';
    if (!name) continue;
    const sets = Array.isArray(ex.sets)
      ? ex.sets.map(cleanSet).filter((s): s is SetRec => s !== null)
      : [];
    const note = typeof ex.note === 'string' && ex.note.trim() ? ex.note.trim().slice(0, 200) : undefined;
    const supersetId = typeof ex.supersetId === 'string' && ex.supersetId.trim() ? ex.supersetId.trim() : undefined;
    const restSec = isFinitePos(ex.restSec) ? Math.round(ex.restSec) : undefined;
    const exStartedAtMs = isFinitePos(ex.startedAtMs) ? Math.round(ex.startedAtMs) : undefined;
    exercises.push({
      name,
      ...(note ? { note } : {}),
      ...(supersetId ? { supersetId } : {}),
      ...(restSec != null ? { restSec } : {}),
      ...(exStartedAtMs != null ? { startedAtMs: exStartedAtMs } : {}),
      sets,
    });
  }

  let rest: WearLiveRestV1 | undefined;
  if (r.rest && typeof r.rest === 'object') {
    const restObj = r.rest as Record<string, unknown>;
    if (isFinitePos(restObj.totalSec) && isFinitePos(restObj.untilMs)) {
      rest = {
        totalSec: Math.round(restObj.totalSec),
        startedAtMs: isFinitePos(restObj.startedAtMs) ? Math.round(restObj.startedAtMs) : Math.round(r.updatedAtMs),
        untilMs: Math.round(restObj.untilMs),
        exIdx: isFiniteNonNeg(restObj.exIdx) ? Math.round(restObj.exIdx) : 0,
        setIdx: isFiniteNonNeg(restObj.setIdx) ? Math.round(restObj.setIdx) : 0,
        ...(isFinitePos(restObj.pausedRemainingSec)
          ? { pausedRemainingSec: Math.round(restObj.pausedRemainingSec) }
          : {}),
      };
    }
  }

  const hr = cleanHr(r.hr);
  const pausedAtMs = isFinitePos(r.pausedAtMs) ? Math.round(r.pausedAtMs) : undefined;
  const totalPausedMs = isFiniteNonNeg(r.totalPausedMs) ? Math.round(r.totalPausedMs) : undefined;

  return {
    schemaVersion: WEAR_LIVE_SCHEMA_VERSION,
    sessionId: r.sessionId.trim(),
    origin,
    status,
    rev: Math.max(0, Math.floor(r.rev)),
    updatedAtMs: Math.round(r.updatedAtMs),
    date,
    day,
    startedAtMs,
    ...(pausedAtMs != null ? { pausedAtMs } : {}),
    ...(totalPausedMs != null ? { totalPausedMs } : {}),
    curExIdx: isFiniteNonNeg(r.curExIdx) ? Math.round(r.curExIdx) : 0,
    curSetIdx: isFiniteNonNeg(r.curSetIdx) ? Math.round(r.curSetIdx) : 0,
    targetRestSec: isFinitePos(r.targetRestSec) ? Math.round(r.targetRestSec) : 90,
    ...(rest ? { rest } : {}),
    ...(hr ? { hr } : {}),
    exercises,
  };
}

/**
 * Valida un pulso ligero de FC emitido desde Wear OS (`/rackmark/live/hr/v1`).
 */
export function parseWearLiveHrPulse(raw: string | unknown): WearLiveHrPulseV1 | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const r = obj as Record<string, unknown>;
  if (typeof r.sessionId !== 'string' || !r.sessionId.trim()) return null;
  const hr = cleanHr(r);
  if (!hr) return null;
  return { sessionId: r.sessionId.trim(), ...hr };
}

/**
 * Convierte un `WearLiveStateV1` remoto en un `LiveWorkout` utilizable por Preact,
 * preservando el estado efímero de UI local (`pickerMode`, `pickerQuery`, `exMenuOpen`).
 */
export function wearLiveStateToLiveWorkout(remote: WearLiveStateV1, prevLocal?: LiveWorkout): LiveWorkout {
  const sameSession = prevLocal?.sessionId === remote.sessionId;
  const exercises: LogExDraft[] = remote.exercises.map((ex, idx) => {
    const prevEx = sameSession ? prevLocal?.exercises[idx] : undefined;
    const prevMeta = prevEx && norm(prevEx.name) === norm(ex.name) ? prevEx.meta : undefined;
    const ts = ex.startedAtMs ?? prevMeta?.ts;
    const meta = ts != null || prevMeta ? { ...prevMeta, ...(ts != null ? { ts } : {}) } : undefined;
    return {
      name: ex.name,
      done: ex.sets.length > 0 && ex.sets.every((s) => Boolean(s.done)),
      sets: ex.sets.map((s) => ({ ...s })),
      note: ex.note ?? '',
      ...(meta ? { meta } : {}),
      ...(ex.supersetId ? { supersetId: ex.supersetId } : {}),
      ...(ex.restSec != null ? { restSec: ex.restSec } : {}),
    };
  });

  const curIdx = exercises.length
    ? Math.min(Math.max(0, remote.curExIdx), exercises.length - 1)
    : 0;
  const hr = remote.hr ?? (sameSession ? prevLocal?.hr : undefined);

  const rest = remote.rest;
  const hasRestFields = rest != null && (rest.pausedRemainingSec != null || rest.untilMs > 0);
  const restPatch = hasRestFields && rest
    ? {
        restTotalSec: Math.max(15, rest.totalSec),
        restStartedAt: rest.startedAtMs,
        ...(rest.pausedRemainingSec != null
          ? { restPausedRemSec: Math.max(1, rest.pausedRemainingSec) }
          : { restUntil: rest.untilMs }),
        restRef: { ei: rest.exIdx, si: rest.setIdx },
      }
    : {};

  return {
    sessionId: remote.sessionId,
    syncRev: remote.rev,
    date: remote.date,
    day: remote.day,
    startedAt: remote.startedAtMs,
    lastActivityAt: remote.updatedAtMs,
    curIdx,
    exercises,
    targetRestSec: Math.max(15, remote.targetRestSec || 90),
    ...restPatch,
    ...(hr ? { hr } : {}),
    ...(sameSession && prevLocal?.pickerMode ? { pickerMode: prevLocal.pickerMode } : {}),
    ...(sameSession && prevLocal?.pickerQuery ? { pickerQuery: prevLocal.pickerQuery } : {}),
    ...(sameSession && prevLocal?.exMenuOpen ? { exMenuOpen: prevLocal.exMenuOpen } : {}),
  };
}

/** Cuenta las series completadas y totales dentro de un estado remoto de Wear OS. */
export function countRemoteLiveSets(remote: WearLiveStateV1): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const ex of remote.exercises) {
    total += ex.sets.length;
    done += ex.sets.filter((s) => s.done).length;
  }
  return { done, total };
}

/**
 * Resuelve qué acción tomar en el móvil al recibir un estado en vivo desde el reloj.
 */
export function resolveIncomingWatchLiveState(
  local: LiveWorkout | undefined,
  remote: WearLiveStateV1,
  nowMs = Date.now(),
): LiveSyncDecision {
  if (remote.status !== 'active') {
    if (local?.sessionId && local.sessionId === remote.sessionId) {
      return { kind: 'clearLocal', reason: remote.status, sessionId: remote.sessionId };
    }
    return { kind: 'ignore', clearRemoteBanner: true };
  }

  if (nowMs - remote.updatedAtMs > REMOTE_LIVE_MAX_AGE_MS) {
    return { kind: 'ignore', clearRemoteBanner: true };
  }

  if (!local) {
    return { kind: 'offerHandoff', remote };
  }

  if (local.sessionId && local.sessionId === remote.sessionId) {
    const localRev = local.syncRev ?? 0;
    const localUpdatedAt = local.lastActivityAt ?? local.startedAt;
    const isNewer = remote.rev > localRev || (remote.rev === localRev && remote.updatedAtMs > localUpdatedAt);
    if (!isNewer) {
      return { kind: 'ignore', clearRemoteBanner: true };
    }
    return { kind: 'applyUpdate', nextLive: wearLiveStateToLiveWorkout(remote, local) };
  }

  return { kind: 'conflict', remote };
}
