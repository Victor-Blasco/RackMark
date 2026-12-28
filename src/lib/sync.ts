import { collection, doc, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore/lite';
import type { DataKind, DataRecord, Settings } from '../types';
import { deleteKey, getAll, loadSettings, putMany, sanitizeDataRecord, sanitizeSettings, saveSettings, wipeAll } from './db';
import { fs } from './firestore';
import { DEFAULT_SETTINGS, DRAFT_STORAGE_KEY, LIVE_WORKOUT_STORAGE_KEY, UNSAFE_KEYS } from './seed';
import {
  bucketIdFor,
  clearSyncMeta,
  emptyMeta,
  hasUnsyncedChanges,
  loadSyncMeta,
  markBucketDeletes,
  markBucketUpserts,
  markSettingsDirty,
  markWipePending,
  recordKey,
  saveSyncMeta,
  type SyncMeta,
} from './syncMeta';

export type { DataKind, DataRecord, SyncMeta };
export {
  bucketIdFor,
  clearSyncMeta,
  hasUnsyncedChanges,
  loadSyncMeta,
  markBucketDeletes,
  markBucketUpserts,
  markSettingsDirty,
  markWipePending,
  recordKey,
  saveSyncMeta,
};

export interface RemoteBucket {
  kind: DataKind;
  items: Record<string, DataRecord>;
  deleted?: Record<string, number>;
  updatedAt: number;
}

export interface RemoteSettingsDoc {
  data: Settings;
  updatedAt: number;
  wipedAt?: number;
}

const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_BATCH_OPS = 450;
const KINDS: DataKind[] = ['strength', 'cardio', 'measures', 'wellbeing'];

function clearLocalDrafts(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(DRAFT_STORAGE_KEY);
  localStorage.removeItem(LIVE_WORKOUT_STORAGE_KEY);
}

export function stripUndefined<T>(val: T): T {
  if (typeof val === 'number') return (Number.isFinite(val) ? val : undefined) as T;
  if (Array.isArray(val)) return val.map(stripUndefined).filter((x) => x !== undefined) as T;
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      if (UNSAFE_KEYS.has(k) || v === undefined) continue;
      const clean = stripUndefined(v);
      if (clean !== undefined) out[k] = clean;
    }
    return out as T;
  }
  return val;
}

export function groupRecordsByBucket(
  kind: DataKind,
  rows: DataRecord[],
): Record<string, Record<string, DataRecord>> {
  const buckets: Record<string, Record<string, DataRecord>> = {};
  for (const row of rows) {
    const bId = bucketIdFor(kind, row.date);
    (buckets[bId] ??= {})[recordKey(kind, row)] = stripUndefined(row);
  }
  return buckets;
}

function pruneOldTombstones(tombstones: Record<string, number>, now: number): Record<string, number> {
  const cutoff = now - TOMBSTONE_TTL_MS;
  const out: Record<string, number> = {};
  for (const [k, ts] of Object.entries(tombstones)) {
    if (ts >= cutoff) out[k] = ts;
  }
  return out;
}

export interface MergeBucketInput {
  kind: DataKind;
  localItems: Record<string, DataRecord>;
  remoteBucket?: RemoteBucket;
  localDirtyKeys: Record<string, number>;
  localDeleted: Record<string, number>;
  lastSyncedAt?: number;
  now?: number;
}

export interface MergeBucketResult {
  merged: Record<string, DataRecord>;
  deleted: Record<string, number>;
  toPutLocally: DataRecord[];
  toDeleteLocally: string[];
  pushRemote: boolean;
}

export function mergeBucket({
  kind,
  localItems,
  remoteBucket,
  localDirtyKeys,
  localDeleted,
  lastSyncedAt = 0,
  now = Date.now(),
}: MergeBucketInput): MergeBucketResult {
  const remoteItems = remoteBucket?.items ?? {};
  const remoteDeleted = remoteBucket?.deleted ?? {};
  const remoteAt = remoteBucket?.updatedAt ?? 0;

  const allKeys = new Set([
    ...Object.keys(localItems),
    ...Object.keys(remoteItems),
    ...Object.keys(localDeleted),
    ...Object.keys(remoteDeleted),
  ]);

  const merged: Record<string, DataRecord> = {};
  const deleted = pruneOldTombstones({ ...remoteDeleted, ...localDeleted }, now);
  for (const k of Object.keys(deleted)) {
    deleted[k] = Math.max(remoteDeleted[k] ?? 0, localDeleted[k] ?? 0);
  }

  const toPutLocally: DataRecord[] = [];
  const toDeleteLocally: string[] = [];

  for (const k of allKeys) {
    if (UNSAFE_KEYS.has(k)) continue;
    const loc = localItems[k];
    const remRaw = remoteItems[k];
    const rem = remRaw !== undefined ? sanitizeDataRecord(kind, remRaw) ?? undefined : undefined;
    const touchL = localDirtyKeys[k] ?? 0;
    const delL = localDeleted[k] ?? 0;
    const delR = remoteDeleted[k] ?? 0;
    const delT = Math.max(delL, delR);

    const localEdited = touchL > 0 && (touchL > remoteAt || (lastSyncedAt > 0 && touchL > lastSyncedAt));
    const localDeletedAfterSync = delL > 0 && (delL > remoteAt || (lastSyncedAt > 0 && delL > lastSyncedAt));

    // Ignore deletion if locally touched more recently than tombstone
    const tombstoned = delT > 0 && touchL <= delT;
    if (tombstoned && (!rem || localDeletedAfterSync)) {
      if (loc) toDeleteLocally.push(k);
      continue;
    }

    if (loc && rem) {
      const mergedItem =
        kind === 'wellbeing'
          ? stripUndefined(localEdited ? { ...rem, ...loc } : { ...loc, ...rem })
          : stripUndefined(localEdited ? loc : rem);
      merged[k] = mergedItem;
      delete deleted[k];
      if (JSON.stringify(mergedItem) !== JSON.stringify(stripUndefined(loc))) {
        toPutLocally.push(mergedItem);
      }
    } else if (rem) {
      const cleanRem = stripUndefined(rem);
      merged[k] = cleanRem;
      delete deleted[k];
      toPutLocally.push(cleanRem);
    } else if (loc) {
      merged[k] = stripUndefined(loc);
      delete deleted[k];
    }
  }

  const remoteClean = stripUndefined(remoteItems);
  const remoteDelClean = remoteBucket?.deleted ?? {};
  const pushRemote =
    !remoteBucket ||
    JSON.stringify(merged) !== JSON.stringify(remoteClean) ||
    JSON.stringify(deleted) !== JSON.stringify(remoteDelClean);

  return { merged, deleted, toPutLocally, toDeleteLocally, pushRemote };
}

export interface SyncReport {
  pushedBuckets: number;
  pulledItems: number;
  deletedItems: number;
  settingsDirection: 'pushed' | 'pulled' | 'none';
  accountSwitched?: boolean;
  remoteWiped?: boolean;
  settingsConflict?: boolean;
}

export function hasCustomSettings(s: Settings): boolean {
  return Boolean(
    s.onboardingCompleted ||
      s.profile.goal ||
      s.profile.experience ||
      s.profile.daysPerWeek ||
      s.profile.sex !== DEFAULT_SETTINGS.profile.sex ||
      s.profile.age !== DEFAULT_SETTINGS.profile.age ||
      s.profile.height !== DEFAULT_SETTINGS.profile.height ||
      s.ai ||
      s.phases.length > 0 ||
      Object.keys(s.customNames).length > 0 ||
      Object.keys(s.refNames).length > 0 ||
      Object.keys(s.aliases).length > 0 ||
      Object.keys(s.notes).length > 0 ||
      Object.keys(s.muscles).length > 0 ||
      Object.keys(s.loadTypes ?? {}).length > 0 ||
      Object.keys(s.weightSteps ?? {}).length > 0 ||
      Object.keys(s.exerciseTraits ?? {}).length > 0 ||
      (s.hiddenExercises?.length ?? 0) > 0 ||
      Boolean(s.theme && s.theme !== 'system') ||
      Boolean(s.language && s.language !== 'system') ||
      JSON.stringify(s.routines) !== JSON.stringify(DEFAULT_SETTINGS.routines) ||
      JSON.stringify(s.routineMeta ?? {}) !== JSON.stringify(DEFAULT_SETTINGS.routineMeta ?? {}),
  );
}

/** Une ajustes remotos y locales conservando las opciones locales recientes en conflictos. */
export function mergeSyncSettings(local: Settings, remote: Settings): Settings {
  const hidden = [...new Set([...(remote.hiddenExercises ?? []), ...(local.hiddenExercises ?? [])])];
  const loadTypes = { ...(remote.loadTypes ?? {}), ...(local.loadTypes ?? {}) };
  const weightSteps = { ...(remote.weightSteps ?? {}), ...(local.weightSteps ?? {}) };
  const exerciseTraits = { ...(remote.exerciseTraits ?? {}), ...(local.exerciseTraits ?? {}) };
  return sanitizeSettings({
    ...remote,
    customNames: { ...remote.customNames, ...local.customNames },
    refNames: { ...remote.refNames, ...local.refNames },
    aliases: { ...remote.aliases, ...local.aliases },
    notes: { ...remote.notes, ...local.notes },
    muscles: { ...remote.muscles, ...local.muscles },
    ...(Object.keys(loadTypes).length ? { loadTypes } : {}),
    ...(Object.keys(weightSteps).length ? { weightSteps } : {}),
    ...(Object.keys(exerciseTraits).length ? { exerciseTraits } : {}),
    ...(hidden.length ? { hiddenExercises: hidden } : {}),
  });
}

function mergeConcurrentSyncMeta(baseMeta: SyncMeta, sinceTs: number): SyncMeta {
  const latest = loadSyncMeta();
  if (latest.uid && baseMeta.uid && latest.uid !== baseMeta.uid) return baseMeta;
  const out: SyncMeta = {
    ...baseMeta,
    dirtyKeys: { ...baseMeta.dirtyKeys },
    deleted: { ...baseMeta.deleted },
  };
  if ((latest.settingsDirtyAt ?? 0) > sinceTs) {
    out.settingsDirtyAt = Math.max(out.settingsDirtyAt ?? 0, latest.settingsDirtyAt!);
  }
  if ((latest.pendingWipeAt ?? 0) > sinceTs) {
    out.pendingWipeAt = Math.max(out.pendingWipeAt ?? 0, latest.pendingWipeAt!);
  }
  for (const [bId, keys] of Object.entries(latest.dirtyKeys)) {
    for (const [k, ts] of Object.entries(keys)) {
      if (ts > sinceTs) {
        (out.dirtyKeys[bId] ??= {})[k] = ts;
        if (out.deleted[bId]) delete out.deleted[bId][k];
      }
    }
  }
  for (const [bId, keys] of Object.entries(latest.deleted)) {
    for (const [k, ts] of Object.entries(keys)) {
      if (ts > sinceTs) {
        (out.deleted[bId] ??= {})[k] = ts;
        if (out.dirtyKeys[bId]) delete out.dirtyKeys[bId][k];
      }
    }
  }
  for (const bId of Object.keys(out.deleted)) {
    if (Object.keys(out.deleted[bId]).length === 0) delete out.deleted[bId];
  }
  return out;
}

async function handlePendingWipe(
  meta: SyncMeta,
  settingsRef: ReturnType<typeof doc>,
  bucketDocs: { ref: ReturnType<typeof doc> }[],
  now: number,
  syncStartedAt: number,
  accountSwitched: boolean,
): Promise<SyncReport> {
  for (let i = 0; i < bucketDocs.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(fs);
    bucketDocs.slice(i, i + MAX_BATCH_OPS).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const localSettings = await loadSettings();
  const docBody: RemoteSettingsDoc = { data: stripUndefined(localSettings), updatedAt: now, wipedAt: meta.pendingWipeAt };
  await setDoc(settingsRef, docBody);
  meta.pendingWipeAt = undefined;
  meta.settingsDirtyAt = undefined;
  meta.dirtyKeys = {};
  meta.deleted = {};
  meta.remoteUpdated = { settings: now };
  meta.lastSyncAt = now;
  saveSyncMeta(mergeConcurrentSyncMeta(meta, syncStartedAt));
  return { pushedBuckets: 0, pulledItems: 0, deletedItems: 0, settingsDirection: 'pushed', accountSwitched };
}

async function handleRemoteWipe(
  uid: string,
  remoteSettings: RemoteSettingsDoc,
  now: number,
  accountSwitched: boolean,
): Promise<SyncReport> {
  await wipeAll();
  clearLocalDrafts();
  await saveSettings(remoteSettings.data);
  const nextMeta = emptyMeta(uid);
  nextMeta.remoteUpdated.settings = remoteSettings.updatedAt;
  nextMeta.lastSyncAt = now;
  saveSyncMeta(nextMeta);
  return { pushedBuckets: 0, pulledItems: 0, deletedItems: 0, settingsDirection: 'pulled', accountSwitched, remoteWiped: true };
}

async function syncSettingsDoc(
  meta: SyncMeta,
  settingsRef: ReturnType<typeof doc>,
  remoteSettings: RemoteSettingsDoc | null,
  now: number,
): Promise<{ direction: SyncReport['settingsDirection']; conflict: boolean }> {
  const localSettings = await loadSettings();
  const isFirstSync = !meta.remoteUpdated.settings;
  const remoteHasCustom = Boolean(remoteSettings && hasCustomSettings(remoteSettings.data));
  const localWinsInitial =
    isFirstSync && remoteSettings != null && hasCustomSettings(localSettings) && !remoteHasCustom;
  if (!remoteSettings || localWinsInitial || (!isFirstSync && (meta.settingsDirtyAt ?? 0) > remoteSettings.updatedAt)) {
    const updatedAt = Math.max(now, meta.settingsDirtyAt ?? now);
    await setDoc(settingsRef, { data: stripUndefined(localSettings), updatedAt } satisfies RemoteSettingsDoc);
    meta.settingsDirtyAt = undefined;
    meta.remoteUpdated.settings = updatedAt;
    return { direction: 'pushed', conflict: false };
  }
  if (isFirstSync || remoteSettings.updatedAt > (meta.remoteUpdated.settings ?? 0)) {
    const cleanRemote = remoteSettings.data;
    const hadLocalDirty = (meta.settingsDirtyAt ?? 0) > 0;
    const nextSettings = hadLocalDirty ? mergeSyncSettings(localSettings, cleanRemote) : cleanRemote;
    await saveSettings(nextSettings);
    let conflict = false;
    if (hadLocalDirty) {
      conflict = true;
      const cleanNext = stripUndefined(nextSettings);
      if (JSON.stringify(cleanNext) !== JSON.stringify(stripUndefined(cleanRemote))) {
        await setDoc(settingsRef, { data: cleanNext, updatedAt: now } satisfies RemoteSettingsDoc);
        meta.remoteUpdated.settings = now;
      } else {
        meta.remoteUpdated.settings = remoteSettings.updatedAt;
      }
    } else {
      meta.remoteUpdated.settings = remoteSettings.updatedAt;
    }
    meta.settingsDirtyAt = undefined;
    return { direction: 'pulled', conflict };
  }
  return { direction: 'none', conflict: false };
}

const LEGACY_ALL_BUCKETS: ReadonlyArray<{ id: string; kind: DataKind }> = [
  { id: 'cardio_all', kind: 'cardio' },
  { id: 'measures_all', kind: 'measures' },
];

function expandLegacyBuckets(
  remoteMap: Record<string, RemoteBucket>,
  localBucketById: Map<string, { kind: DataKind; id: string; items: Record<string, DataRecord> }>,
): { legacyIdsToDelete: string[]; migratedTargetIds: Set<string> } {
  const legacyIdsToDelete: string[] = [];
  const migratedTargetIds = new Set<string>();
  for (const { id: legacyId, kind } of LEGACY_ALL_BUCKETS) {
    const legacy = remoteMap[legacyId];
    if (!legacy) continue;
    delete remoteMap[legacyId];
    legacyIdsToDelete.push(legacyId);

    for (const [k, raw] of Object.entries(legacy.items ?? {})) {
      if (UNSAFE_KEYS.has(k) || !raw || typeof raw !== 'object') continue;
      const date = typeof (raw as { date?: unknown }).date === 'string' ? (raw as { date: string }).date : '';
      const targetId = bucketIdFor(kind, date);
      const target = (remoteMap[targetId] ??= { kind, items: {}, deleted: {}, updatedAt: 0 });
      if (!(k in target.items)) target.items[k] = raw;
      target.updatedAt = Math.max(target.updatedAt, legacy.updatedAt);
      migratedTargetIds.add(targetId);
    }

    if (legacy.deleted) {
      for (const [k, ts] of Object.entries(legacy.deleted)) {
        if (UNSAFE_KEYS.has(k) || typeof ts !== 'number') continue;
        if (kind === 'measures') {
          const targetId = bucketIdFor(kind, k);
          const target = (remoteMap[targetId] ??= { kind, items: {}, deleted: {}, updatedAt: 0 });
          (target.deleted ??= {})[k] = Math.max(target.deleted?.[k] ?? 0, ts);
          target.updatedAt = Math.max(target.updatedAt, legacy.updatedAt);
          migratedTargetIds.add(targetId);
        } else {
          for (const bId of new Set([...Object.keys(remoteMap), ...localBucketById.keys()])) {
            if (!bId.startsWith(`${kind}_`)) continue;
            const target = (remoteMap[bId] ??= { kind, items: {}, deleted: {}, updatedAt: 0 });
            if (k in target.items || (localBucketById.get(bId)?.items && k in localBucketById.get(bId)!.items)) {
              (target.deleted ??= {})[k] = Math.max(target.deleted?.[k] ?? 0, ts);
              target.updatedAt = Math.max(target.updatedAt, legacy.updatedAt);
              migratedTargetIds.add(bId);
            }
          }
        }
      }
    }
  }
  return { legacyIdsToDelete, migratedTargetIds };
}

async function syncDataBuckets(
  uid: string,
  meta: SyncMeta,
  remoteMap: Record<string, RemoteBucket>,
  now: number,
): Promise<{ pushedBuckets: number; pulledItems: number; deletedItems: number }> {
  const allLocalBuckets: { kind: DataKind; id: string; items: Record<string, DataRecord> }[] = [];
  for (const kind of KINDS) {
    const rows = await getAll<DataRecord>(kind);
    for (const [bId, items] of Object.entries(groupRecordsByBucket(kind, rows))) {
      allLocalBuckets.push({ kind, id: bId, items });
    }
  }
  const localBucketById = new Map(allLocalBuckets.map((b) => [b.id, b]));
  const { legacyIdsToDelete, migratedTargetIds } = expandLegacyBuckets(remoteMap, localBucketById);
  const allBucketIds = new Set([
    ...localBucketById.keys(),
    ...Object.keys(remoteMap),
    ...Object.keys(meta.dirtyKeys),
    ...Object.keys(meta.deleted),
  ]);
  for (const legacyId of legacyIdsToDelete) allBucketIds.delete(legacyId);

  let pushedBuckets = 0;
  let pulledItems = 0;
  let deletedItems = 0;
  const toWriteRemote: { id: string; doc: RemoteBucket }[] = [];
  const toDeleteRemote: string[] = [...legacyIdsToDelete];
  const pendingMetaRemote: Record<string, number> = {};
  const pendingMetaClearIds: string[] = [...legacyIdsToDelete];

  for (const bId of allBucketIds) {
    const localEntry = localBucketById.get(bId);
    const remoteEntry = remoteMap[bId];
    const rawKind = localEntry?.kind ?? remoteEntry?.kind ?? bId.split('_')[0];
    if (!KINDS.includes(rawKind as DataKind)) continue;
    const kind = rawKind as DataKind;

    const res = mergeBucket({
      kind,
      localItems: localEntry?.items ?? {},
      remoteBucket: remoteEntry,
      localDirtyKeys: meta.dirtyKeys[bId] ?? {},
      localDeleted: meta.deleted[bId] ?? {},
      lastSyncedAt: meta.remoteUpdated[bId] ?? meta.lastSyncAt ?? 0,
      now,
    });

    if (res.toPutLocally.length) {
      await putMany(kind, res.toPutLocally);
      pulledItems += res.toPutLocally.length;
    }
    for (const key of res.toDeleteLocally) {
      await deleteKey(kind, key);
      deletedItems++;
    }

    if (res.pushRemote || migratedTargetIds.has(bId)) {
      const hasMergedItems = Object.keys(res.merged).length > 0;
      const hasMergedDeletes = Object.keys(res.deleted).length > 0;
      if (!hasMergedItems && (!remoteEntry || !hasMergedDeletes)) {
        if (remoteEntry) {
          toDeleteRemote.push(bId);
          pushedBuckets++;
        }
      } else {
        toWriteRemote.push({
          id: bId,
          doc: { kind, items: res.merged, deleted: res.deleted, updatedAt: now },
        });
        pendingMetaRemote[bId] = now;
        pushedBuckets++;
      }
    } else if (remoteEntry) {
      pendingMetaRemote[bId] = remoteEntry.updatedAt;
    }

    pendingMetaClearIds.push(bId);
  }

  const batchOps: Array<
    | { kind: 'set'; id: string; doc: RemoteBucket }
    | { kind: 'delete'; id: string }
  > = [
    ...toWriteRemote.map((entry) => ({ kind: 'set' as const, id: entry.id, doc: entry.doc })),
    ...toDeleteRemote.map((id) => ({ kind: 'delete' as const, id })),
  ];

  for (let i = 0; i < batchOps.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(fs);
    for (const op of batchOps.slice(i, i + MAX_BATCH_OPS)) {
      const ref = doc(fs, 'users', uid, 'buckets', op.id);
      if (op.kind === 'set') batch.set(ref, op.doc);
      else batch.delete(ref);
    }
    await batch.commit();
  }

  Object.assign(meta.remoteUpdated, pendingMetaRemote);
  for (const bId of pendingMetaClearIds) {
    delete meta.dirtyKeys[bId];
    delete meta.deleted[bId];
  }
  for (const legacyId of legacyIdsToDelete) {
    delete meta.remoteUpdated[legacyId];
  }

  return { pushedBuckets, pulledItems, deletedItems };
}

export async function syncWithCloud(uid: string): Promise<SyncReport> {
  const syncStartedAt = Date.now();
  let meta = loadSyncMeta();
  let accountSwitched = false;
  if (meta.uid && meta.uid !== uid) {
    // Impide fugar datos locales de una cuenta anterior hacia la nueva cuenta.
    await wipeAll();
    clearLocalDrafts();
    meta = emptyMeta(uid);
    saveSyncMeta(meta);
    accountSwitched = true;
  }
  meta.uid = uid;
  const now = Date.now();

  const settingsRef = doc(fs, 'users', uid, 'sync', 'settings');
  const bucketsCol = collection(fs, 'users', uid, 'buckets');
  const [settingsSnap, bucketsSnap] = await Promise.all([getDoc(settingsRef), getDocs(bucketsCol)]);
  const rawRemoteSettings = settingsSnap.exists() ? (settingsSnap.data() as Partial<RemoteSettingsDoc> | undefined) : null;
  const remoteSettings: RemoteSettingsDoc | null =
    rawRemoteSettings && typeof rawRemoteSettings === 'object'
      ? {
          data: sanitizeSettings(rawRemoteSettings.data),
          updatedAt: typeof rawRemoteSettings.updatedAt === 'number' && Number.isFinite(rawRemoteSettings.updatedAt) ? rawRemoteSettings.updatedAt : 0,
          ...(typeof rawRemoteSettings.wipedAt === 'number' && Number.isFinite(rawRemoteSettings.wipedAt) ? { wipedAt: rawRemoteSettings.wipedAt } : {}),
        }
      : null;

  if (meta.pendingWipeAt) {
    if (!remoteSettings || meta.pendingWipeAt >= remoteSettings.updatedAt) {
      return handlePendingWipe(meta, settingsRef, bucketsSnap.docs, now, syncStartedAt, accountSwitched);
    }
    meta.pendingWipeAt = undefined;
    saveSyncMeta(meta);
  }
  if (
    remoteSettings?.wipedAt &&
    remoteSettings.wipedAt > (meta.lastSyncAt ?? 0) &&
    remoteSettings.wipedAt > (meta.settingsDirtyAt ?? 0)
  ) {
    return handleRemoteWipe(uid, remoteSettings, now, accountSwitched);
  }

  const { direction: settingsDirection, conflict: settingsConflict } = await syncSettingsDoc(meta, settingsRef, remoteSettings, now);

  const remoteMap: Record<string, RemoteBucket> = {};
  bucketsSnap.forEach((d) => {
    const raw = d.data() as Partial<RemoteBucket> | undefined;
    if (!raw || typeof raw !== 'object') return;
    remoteMap[d.id] = {
      kind: raw.kind as DataKind,
      items: raw.items && typeof raw.items === 'object' ? raw.items : {},
      ...(raw.deleted && typeof raw.deleted === 'object' ? { deleted: raw.deleted } : {}),
      updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
    };
  });

  const bucketStats = await syncDataBuckets(uid, meta, remoteMap, now);
  meta.lastSyncAt = now;
  saveSyncMeta(mergeConcurrentSyncMeta(meta, syncStartedAt));
  return {
    ...bucketStats,
    settingsDirection,
    accountSwitched,
    ...(settingsConflict ? { settingsConflict: true } : {}),
  };
}

/**
 * Elimina de forma atómica (en lotes `writeBatch`) los datos sincronizados del usuario en
 * Cloud Firestore (`settings` y `buckets`). El documento `usage/ai` no es borrable desde
 * cliente según `firestore.rules` para impedir el reinicio de la cuota diaria de IA.
 */
export async function deleteCloudUserData(uid: string): Promise<void> {
  const settingsRef = doc(fs, 'users', uid, 'sync', 'settings');
  const bucketsSnap = await getDocs(collection(fs, 'users', uid, 'buckets'));
  const refs = [settingsRef, ...bucketsSnap.docs.map((d) => d.ref)];
  for (let i = 0; i < refs.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(fs);
    for (const ref of refs.slice(i, i + MAX_BATCH_OPS)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}
