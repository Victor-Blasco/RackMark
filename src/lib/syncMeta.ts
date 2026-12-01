import type { CardioRow, DailyWellbeing, DataKind, DataRecord, Measure, StrengthRow } from '../types';

export interface SyncMeta {
  uid?: string;
  lastSyncAt?: number;
  settingsDirtyAt?: number;
  pendingWipeAt?: number;
  dirtyKeys: Record<string, Record<string, number>>;
  deleted: Record<string, Record<string, number>>;
  remoteUpdated: Record<string, number>;
}

const META_KEY = 'gymapp_sync_meta_v1';

export const emptyMeta = (uid?: string): SyncMeta => ({
  uid,
  dirtyKeys: {},
  deleted: {},
  remoteUpdated: {},
});

export function loadSyncMeta(): SyncMeta {
  if (typeof localStorage === 'undefined') return emptyMeta();
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return emptyMeta();
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    return {
      ...emptyMeta(parsed.uid),
      ...parsed,
      dirtyKeys: parsed.dirtyKeys ?? {},
      deleted: parsed.deleted ?? {},
      remoteUpdated: parsed.remoteUpdated ?? {},
    };
  } catch {
    return emptyMeta();
  }
}

export function saveSyncMeta(meta: SyncMeta): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(META_KEY, JSON.stringify(meta));
}

export function clearSyncMeta(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(META_KEY);
}

export function hasUnsyncedChanges(meta: SyncMeta = loadSyncMeta()): boolean {
  if (meta.settingsDirtyAt || meta.pendingWipeAt) return true;
  const hasKeys = (buckets: Record<string, Record<string, number>>) =>
    Object.values(buckets).some((m) => Object.keys(m).length > 0);
  return hasKeys(meta.dirtyKeys) || hasKeys(meta.deleted);
}

export function bucketIdFor(kind: DataKind, date: string): string {
  if (kind === 'cardio' || kind === 'measures') return `${kind}_all`;
  const year = /^\d{4}/.test(date) ? date.slice(0, 4) : 'legacy';
  return `${kind}_${year}`;
}

export function recordKey(kind: DataKind, item: DataRecord): string {
  return kind === 'strength' || kind === 'cardio'
    ? (item as StrengthRow | CardioRow).id
    : (item as Measure | DailyWellbeing).date;
}

export function markBucketUpserts(kind: DataKind, items: DataRecord[], at = Date.now()): void {
  if (!items.length) return;
  const meta = loadSyncMeta();
  for (const item of items) {
    const bId = bucketIdFor(kind, item.date);
    const key = recordKey(kind, item);
    (meta.dirtyKeys[bId] ??= {})[key] = at;
    if (meta.deleted[bId]) delete meta.deleted[bId][key];
  }
  saveSyncMeta(meta);
}

export function markBucketDeletes(
  kind: DataKind,
  entries: { key: string; date: string }[],
  at = Date.now(),
): void {
  if (!entries.length) return;
  const meta = loadSyncMeta();
  for (const { key, date } of entries) {
    const bId = bucketIdFor(kind, date);
    (meta.deleted[bId] ??= {})[key] = at;
    if (meta.dirtyKeys[bId]) delete meta.dirtyKeys[bId][key];
  }
  saveSyncMeta(meta);
}

export function markSettingsDirty(at = Date.now()): void {
  const meta = loadSyncMeta();
  meta.settingsDirtyAt = at;
  saveSyncMeta(meta);
}

export function markWipePending(at = Date.now()): void {
  const meta = loadSyncMeta();
  meta.pendingWipeAt = at;
  meta.dirtyKeys = {};
  meta.deleted = {};
  meta.settingsDirtyAt = at;
  saveSyncMeta(meta);
}
