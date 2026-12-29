import { deleteMany, putMany, saveSettings } from '../lib/db';
import { markBucketDeletes, markBucketUpserts, markSettingsDirty, recordKey } from '../lib/syncMeta';
import type { CardioRow, DailyWellbeing, DataKind, DataRecord, Measure, Settings, StrengthRow } from '../types';
import type { State } from './types';

function upsertStateList<T extends DataRecord>(kind: DataKind, current: T[], items: T[]): T[] {
  const byKey = new Map(current.map((item) => [recordKey(kind, item), item]));
  for (const item of items) {
    byKey.set(recordKey(kind, item), item);
  }
  return [...byKey.values()];
}

/**
 * Persiste registros en IndexedDB y `SyncMeta`, o solo en memoria de `state` si está activo el modo demo.
 *
 * @param state - Estado global de la aplicación.
 * @param kind - Colección de datos destino.
 * @param items - Registros nuevos o actualizados.
 * @param at - Marca temporal epoch ms opcional para `SyncMeta.dirtyKeys`.
 */
export async function persistRecords(state: State, kind: DataKind, items: DataRecord[], at?: number): Promise<void> {
  if (!items.length) return;
  if (state.demoMode) {
    if (kind === 'strength') state.strength = upsertStateList(kind, state.strength, items as StrengthRow[]);
    else if (kind === 'cardio') state.cardio = upsertStateList(kind, state.cardio, items as CardioRow[]);
    else if (kind === 'measures') state.measures = upsertStateList(kind, state.measures, items as Measure[]);
    else state.wellbeing = upsertStateList(kind, state.wellbeing, items as DailyWellbeing[]);
    return;
  }
  await putMany(kind, items);
  markBucketUpserts(kind, items, at);
}

/**
 * Elimina registros de IndexedDB y registra tombstones, o solo actualiza `state` en memoria en modo demo.
 *
 * @param state - Estado global de la aplicación.
 * @param kind - Colección de datos destino.
 * @param entries - Pares `{ key, date }` de los registros a borrar.
 * @param at - Marca temporal epoch ms opcional para `SyncMeta.deleted`.
 */
export async function removeRecords(
  state: State,
  kind: DataKind,
  entries: { key: string; date: string }[],
  at?: number,
): Promise<void> {
  if (!entries.length) return;
  if (state.demoMode) {
    const delKeys = new Set(entries.map((e) => e.key));
    if (kind === 'strength') state.strength = state.strength.filter((r) => !delKeys.has(r.id));
    else if (kind === 'cardio') state.cardio = state.cardio.filter((r) => !delKeys.has(r.id));
    else if (kind === 'measures') state.measures = state.measures.filter((r) => !delKeys.has(r.date));
    else state.wellbeing = state.wellbeing.filter((r) => !delKeys.has(r.date));
    return;
  }
  await deleteMany(kind, entries.map((e) => e.key));
  markBucketDeletes(kind, entries, at);
}

/**
 * Guarda `Settings` en IndexedDB y marca `settingsDirtyAt`, omitiendo escrituras reales en modo demo.
 *
 * @param state - Estado global de la aplicación.
 * @param settings - Ajustes saneados a conservar.
 */
export async function persistSettingsState(state: State, settings: Settings): Promise<void> {
  state.settings = settings;
  if (state.demoMode) return;
  await saveSettings(settings);
  markSettingsDirty();
}
