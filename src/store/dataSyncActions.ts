import { applyLanguage, t, tPlural } from '../i18n';
import { analyze } from '../lib/analysis';
import { trackEvent } from '../lib/analytics';
import {
  exportBackup,
  importBackup,
  mergeWellbeing,
  parseBackup,
  putMany,
  sanitizeDataRecord,
  sanitizeSettings,
  saveSettings,
} from '../lib/db';
import type { DuplicateSessionItem } from '../lib/dedupSessions';
import { MEASURES_CSV_TEMPLATE } from '../lib/measuresTemplate';
import {
  isNativeAndroid,
  nativeHealthSync,
  type NativeHealthPayload,
  type NativeHealthSource,
  type NativeHealthStatus,
} from '../lib/nativeBridge';
import { importSamsungInWorker } from '../lib/samsungWorkerClient';
import { markBucketUpserts, markSettingsDirty } from '../lib/syncMeta';
import type { AiTone, CardioRow, DailyWellbeing, LanguageMode, Measure, ThemeMode } from '../types';
import { todayIso, type State } from '../ui/shared';
import { persistRecords, persistSettingsState, removeRecords } from './demoSafeStorage';
import { humanizeError } from './types';

const MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
export const AUTO_HEALTH_SYNC_STORAGE_KEY = 'rackmark_health_auto_sync_day';

/** Convierte un timestamp en milisegundos a fecha local `YYYY-MM-DD`. */
export function toLocalIsoDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Selecciona qué fuentes nativas de salud deben sincronizarse automáticamente hoy:
 * solo las disponibles con permiso concedido que no se hayan sincronizado ni intentado hoy.
 */
export function selectSourcesForAutoSync(
  status: NativeHealthStatus,
  today: string,
  attemptedBySource: Partial<Record<NativeHealthSource, string>>,
): NativeHealthSource[] {
  const sources: NativeHealthSource[] = [];
  if (
    status.healthConnectAvailable &&
    status.grantedSources.includes('health_connect') &&
    attemptedBySource.health_connect !== today &&
    (status.lastHealthSyncAt == null || toLocalIsoDate(status.lastHealthSyncAt) !== today)
  ) {
    sources.push('health_connect');
  }
  if (
    status.samsungSdkAvailable &&
    status.grantedSources.includes('samsung_sdk') &&
    attemptedBySource.samsung_sdk !== today &&
    (status.lastSamsungSyncAt == null || toLocalIsoDate(status.lastSamsungSyncAt) !== today)
  ) {
    sources.push('samsung_sdk');
  }
  return sources;
}

function readAutoSyncAttempts(): Partial<Record<NativeHealthSource, string>> {
  try {
    const raw = localStorage.getItem(AUTO_HEALTH_SYNC_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Record<NativeHealthSource, string>>) : {};
  } catch {
    return {};
  }
}

function writeAutoSyncAttempts(map: Partial<Record<NativeHealthSource, string>>): void {
  try {
    localStorage.setItem(AUTO_HEALTH_SYNC_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Almacenamiento no disponible o lleno
  }
}

function mergeMeasuresByDate(existing: Measure[], incoming: Measure[]): Measure[] {
  if (!incoming.length) return [];
  const byDate = new Map(existing.map((m) => [m.date, m]));
  const mergedByDate = new Map<string, Measure>();
  for (const item of incoming) {
    const clean = Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)) as Measure;
    const merged = { ...(byDate.get(item.date) ?? {}), ...clean };
    byDate.set(item.date, merged);
    mergedByDate.set(item.date, merged);
  }
  return [...mergedByDate.values()];
}

function mergeCardioRecord(base: CardioRow, incoming: CardioRow): CardioRow {
  return {
    ...base,
    type: incoming.type || base.type,
    durMin: incoming.durMin || base.durMin,
    distKm: incoming.distKm || base.distKm,
    avgHr: incoming.avgHr || base.avgHr,
    kcal: incoming.kcal || base.kcal,
    vo2: incoming.vo2 ?? base.vo2,
  };
}

function dedupeIncomingCardio(existing: CardioRow[], incoming: CardioRow[]): CardioRow[] {
  if (!incoming.length) return [];
  const byId = new Map(existing.map((c) => [c.id, c]));
  const pool = [...existing];
  const upserts = new Map<string, CardioRow>();

  for (const item of incoming) {
    const exact = byId.get(item.id);
    if (exact) {
      const merged = mergeCardioRecord(exact, item);
      byId.set(merged.id, merged);
      upserts.set(merged.id, merged);
      continue;
    }
    const match = pool.find(
      (c) =>
        c.date === item.date &&
        Math.abs(c.ts - item.ts) <= 120_000 &&
        Math.abs(c.durMin - item.durMin) <= 1 &&
        (c.type === 0 || item.type === 0 || c.type === item.type),
    );
    if (match) {
      const merged = mergeCardioRecord(match, item);
      byId.set(merged.id, merged);
      const idx = pool.findIndex((c) => c.id === merged.id);
      if (idx >= 0) pool[idx] = merged;
      upserts.set(merged.id, merged);
    } else {
      byId.set(item.id, item);
      pool.push(item);
      upserts.set(item.id, item);
    }
  }

  return [...upserts.values()];
}

/** Fusiona e inserta registros externos (Samsung Health ZIP/SDK o Health Connect) en el estado y almacenamiento local. */
export async function mergeExternalHealthPayload(
  S: State,
  imp: NativeHealthPayload,
): Promise<{
  addedStrength: number;
  mergedDays: number;
  cardioCount: number;
  deletedCardioCount: number;
  wellbeingCount: number;
  measuresCount: number;
  customCount: number;
}> {
  const customNames = imp.customNames ?? {};
  if (Object.keys(customNames).length > 0) {
    S.settings = sanitizeSettings({
      ...S.settings,
      customNames: { ...S.settings.customNames, ...customNames },
    });
  }
  const { mergeSamsungStrengthWithManual } = await import('../lib/samsungMerge');
  const mergeRes = mergeSamsungStrengthWithManual(S.strength, imp.strength, S.settings);
  const measures = imp.measures ?? [];
  const mergedMeasures = mergeMeasuresByDate(S.measures, measures);
  const cardioToUpsert = dedupeIncomingCardio(S.cardio, imp.cardio);
  const delIds = new Set(imp.deletedCardioIds ?? []);
  const cardioDeletes = delIds.size
    ? S.cardio.filter((c) => delIds.has(c.id)).map((c) => ({ key: c.id, date: c.date }))
    : [];

  if (S.demoMode) {
    if (mergeRes.toUpsert.length) await persistRecords(S, 'strength', mergeRes.toUpsert);
    if (cardioToUpsert.length) await persistRecords(S, 'cardio', cardioToUpsert);
    if (cardioDeletes.length) await removeRecords(S, 'cardio', cardioDeletes);
    if (mergedMeasures.length) await persistRecords(S, 'measures', mergedMeasures);
    if (imp.wellbeing.length) {
      const existingWb = new Map(S.wellbeing.map((w) => [w.date, w]));
      const mergedWb = imp.wellbeing.map((item) => {
        const clean = Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined)) as DailyWellbeing;
        return { ...(existingWb.get(item.date) ?? {}), ...clean };
      });
      await persistRecords(S, 'wellbeing', mergedWb);
    }
  } else {
    if (mergeRes.toUpsert.length) {
      await putMany('strength', mergeRes.toUpsert);
      markBucketUpserts('strength', mergeRes.toUpsert);
    }
    if (cardioToUpsert.length) {
      await putMany('cardio', cardioToUpsert);
      markBucketUpserts('cardio', cardioToUpsert);
    }
    if (cardioDeletes.length) {
      await removeRecords(S, 'cardio', cardioDeletes);
    }
    if (mergedMeasures.length) {
      await putMany('measures', mergedMeasures);
      markBucketUpserts('measures', mergedMeasures);
    }
    if (imp.wellbeing.length) {
      await mergeWellbeing(imp.wellbeing);
      markBucketUpserts('wellbeing', imp.wellbeing);
    }
    if (Object.keys(customNames).length > 0) {
      await saveSettings(S.settings);
      markSettingsDirty();
    }
  }

  return {
    addedStrength: mergeRes.toUpsert.length,
    mergedDays: mergeRes.mergedDays,
    cardioCount: cardioToUpsert.length,
    deletedCardioCount: cardioDeletes.length,
    wellbeingCount: imp.wellbeing.length,
    measuresCount: mergedMeasures.length,
    customCount: Object.keys(customNames).length,
  };
}

/** Dependencias para exportación, importaciones pesadas, nube y tono IA. */
export interface DataSyncActionDeps {
  getState: () => State;
  persist: () => Promise<void>;
  reload: () => Promise<void>;
  render: () => void;
  queueSync: () => void;
  toast: (msg: string) => void;
  downloadFile?: (name: string, data: string, type: string) => void;
  wipeAllData: () => Promise<void>;
  openAuthModal: (mode?: 'login' | 'signup') => void;
  cloudLogin: () => Promise<void>;
  cloudEmailLogin: (email: string, password: string) => Promise<boolean>;
  cloudEmailSignUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  cloudResetPassword: (email: string) => Promise<boolean>;
  cloudResendVerification: () => Promise<void>;
  cloudCheckEmailVerified: () => Promise<void>;
  cloudSync: () => Promise<void>;
  cloudLogout: () => Promise<void>;
  cloudDeleteAccount: () => Promise<void>;
  syncNativeWear?: () => Promise<void>;
}

/** Tipo de retorno completo de acciones de datos y cuenta en la nube. */
export type DataSyncActions = ReturnType<typeof createDataSyncActions>;

/**
 * Crea acciones reactivas para `Datos y copias` y `Cuenta y ajustes`.
 *
 * @param deps - Puentes a base de datos local, sincronización nube y avisos.
 * @returns Conjunto tipado de manejadores de exportación, importación y sesión.
 */
export function createDataSyncActions(deps: DataSyncActionDeps) {
  const state = () => deps.getState();
  let syncInFlight = false;

  return {
    async exportBackupFile() {
      const S = state();
      const backup = S.demoMode
        ? {
            version: 1 as const,
            exportedAt: new Date().toISOString(),
            strength: S.strength,
            cardio: S.cardio,
            measures: S.measures,
            wellbeing: S.wellbeing,
            settings: S.settings,
          }
        : await exportBackup();
      deps.downloadFile?.(`rackmark-backup-${todayIso()}.json`, JSON.stringify(backup), 'application/json');
    },

    async exportStrengthCsvFile() {
      const S = state();
      if (!S.strength.length) {
        deps.toast(t('data.errNoWorkoutsExport'));
        return;
      }
      const { exportStrengthCsv } = await import('../lib/exportCsv');
      const csv = exportStrengthCsv(S.strength, S.settings);
      deps.downloadFile?.(`rackmark-entrenos-${todayIso()}.csv`, csv, 'text/csv;charset=utf-8');
    },

    downloadMeasuresTemplate() {
      deps.downloadFile?.('plantilla-medidas-rackmark.csv', MEASURES_CSV_TEMPLATE, 'text/csv;charset=utf-8');
    },

    async syncNativeHealth(source: NativeHealthSource, days = 30, full = false) {
      if (syncInFlight) {
        deps.toast(t('data.errBusy'));
        return;
      }
      syncInFlight = true;
      const S = state();
      const sourceLabel = source === 'samsung_sdk' ? 'Samsung Health' : 'Health Connect';
      try {
        const granted = await nativeHealthSync.requestPermissions(source);
        if (!granted) {
          deps.toast(t('data.errPermissionDenied', { source: sourceLabel }));
          return;
        }
        deps.toast(full ? t('data.statusSync30d', { source: sourceLabel }) : t('data.statusSyncChanges', { source: sourceLabel }));
        const payload = await nativeHealthSync.sync(source, days, full);
        const stats = await mergeExternalHealthPayload(S, payload);
        const totalChanged =
          stats.addedStrength +
          stats.cardioCount +
          stats.deletedCardioCount +
          stats.wellbeingCount +
          stats.measuresCount;
        if (payload.syncMode === 'incremental' && totalChanged === 0) {
          deps.toast(t('data.toastUpToDate', { source: sourceLabel }));
          return;
        }
        await deps.reload();
        deps.render();
        deps.queueSync();
        trackEvent('health_sync', { source });
        const delText = stats.deletedCardioCount > 0 ? t('data.deletedCardioPart', { n: stats.deletedCardioCount }) : '';
        const modeLabel = payload.syncMode === 'incremental' ? t('data.modeChanges') : t('data.mode30d');
        deps.toast(
          t('data.toastSynced', {
            mode: modeLabel,
            cardio: stats.cardioCount,
            deleted: delText,
            wellbeing: stats.wellbeingCount,
            measures: stats.measuresCount,
          }),
        );
      } catch (e) {
        deps.toast(t('data.errSyncHealth', { error: humanizeError(e) }));
      } finally {
        syncInFlight = false;
      }
    },

    async autoSyncNativeHealth() {
      if (!isNativeAndroid() || state().demoMode || syncInFlight) return;
      let status: NativeHealthStatus;
      try {
        status = await nativeHealthSync.getStatus();
      } catch {
        return;
      }
      const today = todayIso();
      const attempted = readAutoSyncAttempts();
      const sources = selectSourcesForAutoSync(status, today, attempted);
      if (!sources.length) return;

      syncInFlight = true;
      const S = state();
      let addedStrength = 0;
      let cardioCount = 0;
      let deletedCardioCount = 0;
      let wellbeingCount = 0;
      let measuresCount = 0;
      const syncedSources: NativeHealthSource[] = [];
      try {
        for (const source of sources) {
          try {
            const payload = await nativeHealthSync.sync(source, 30, false);
            const stats = await mergeExternalHealthPayload(S, payload);
            attempted[source] = today;
            writeAutoSyncAttempts(attempted);
            addedStrength += stats.addedStrength;
            cardioCount += stats.cardioCount;
            deletedCardioCount += stats.deletedCardioCount;
            wellbeingCount += stats.wellbeingCount;
            measuresCount += stats.measuresCount;
            syncedSources.push(source);
          } catch {
            // Fallo silencioso en segundo plano al abrir la app
          }
        }
        const totalChanged = addedStrength + cardioCount + deletedCardioCount + wellbeingCount + measuresCount;
        if (totalChanged > 0) {
          await deps.reload();
          deps.render();
          deps.queueSync();
          trackEvent('health_sync', { source: syncedSources.join(','), auto: true });
          const parts: string[] = [];
          if (cardioCount > 0) parts.push(t('data.partCardio', { n: cardioCount }));
          if (wellbeingCount > 0) parts.push(t('data.partWellbeing', { n: wellbeingCount }));
          if (measuresCount > 0) parts.push(t('data.partMeasures', { n: measuresCount }));
          if (addedStrength > 0) parts.push(t('data.partStrength', { n: addedStrength }));
          if (deletedCardioCount > 0) parts.push(t('data.partDeleted', { n: deletedCardioCount }));
          deps.toast(t('data.toastAutoUpdated', { parts: parts.join(', ') }));
        }
      } finally {
        syncInFlight = false;
      }
    },

    async importFiles(kind: 'samsung' | 'measures' | 'backup', fileList: FileList | null) {
      if (!fileList?.length) return;
      if (syncInFlight) {
        deps.toast(t('data.errBusy'));
        return;
      }
      syncInFlight = true;
      const files = [...fileList];
      const S = state();
      try {
        if (kind === 'samsung') {
          deps.toast(t('data.statusProcessingExport'));
          const imp = await importSamsungInWorker(files);
          const before = S.strength.length;
          const stats = await mergeExternalHealthPayload(S, imp);
          await deps.reload();
          deps.render();
          deps.queueSync();
          trackEvent('health_sync', { source: 'zip' });
          const unresolvedCustomIds = imp.strength
            .map((row) => row.ref)
            .filter((ref) => !ref.startsWith('name:') && !ref.startsWith('type:') && !S.settings.customNames[ref])
            .filter((ref, index, refs) => refs.indexOf(ref) === index);
          const parts = [
            t('data.partNewStrength', { added: S.strength.length - before, total: imp.strength.length }),
            ...(stats.mergedDays > 0 ? [tPlural('data.partMergedDays', stats.mergedDays)] : []),
            t('data.partCardio', { n: stats.cardioCount }),
            t('data.partWellbeingDays', { n: stats.wellbeingCount }),
            t('data.partCustomNames', { n: stats.customCount }),
          ];
          const extra = unresolvedCustomIds.length
            ? t('data.importUnresolvedExtra', { n: unresolvedCustomIds.length })
            : '';
          deps.toast(t('data.toastImported', { parts: parts.join(', '), extra }));
        } else if (kind === 'measures') {
          if (files[0].size > MAX_SINGLE_FILE_BYTES) throw new Error(t('data.errFileTooLarge'));
          const { parseMeasuresCsv } = await import('../lib/measures');
          const m = parseMeasuresCsv(await files[0].text());
          const sanitized = m.measures
            .map((item) => sanitizeDataRecord('measures', item) as Measure | null)
            .filter((item): item is Measure => Boolean(item && Object.keys(item).length > 1));
          if (!sanitized.length && !Object.keys(m.profile).length) {
            deps.toast(t('data.errNoValidCsvRows'));
            return;
          }
          const merged = mergeMeasuresByDate(S.measures, sanitized);
          await persistRecords(S, 'measures', merged);
          await persistSettingsState(
            S,
            sanitizeSettings({
              ...S.settings,
              profile: { ...S.settings.profile, ...m.profile },
            }),
          );
          await deps.reload();
          deps.render();
          deps.queueSync();
          deps.toast(t('data.toastMeasuresImported', { n: merged.length }));
        } else if (kind === 'backup') {
          if (files[0].size > MAX_SINGLE_FILE_BYTES) throw new Error(t('data.errFileTooLarge'));
          const b = parseBackup(await files[0].text());
          if (S.demoMode) {
            S.strength = b.strength ?? [];
            S.cardio = b.cardio ?? [];
            S.measures = b.measures ?? [];
            S.wellbeing = b.wellbeing ?? [];
            S.settings = sanitizeSettings(b.settings);
          } else {
            await importBackup(b);
            markBucketUpserts('strength', b.strength);
            markBucketUpserts('cardio', b.cardio);
            markBucketUpserts('measures', b.measures);
            if (b.wellbeing?.length) markBucketUpserts('wellbeing', b.wellbeing);
            markSettingsDirty();
          }
          await deps.reload();
          deps.render();
          deps.queueSync();
          deps.toast(t('data.toastBackupRestored'));
        }
      } catch (err) {
        deps.toast(t('data.errImport', { error: humanizeError(err, t('data.errInvalidImportFormat')) }));
      } finally {
        syncInFlight = false;
      }
    },

    async resolveDuplicateSession(groupSessions: DuplicateSessionItem[], keepSessionId: string) {
      const S = state();
      const { buildSessionKeepCleanup } = await import('../lib/dedupSessions');
      const { toUpsert, toDeleteIds, toDeleteEntries } = buildSessionKeepCleanup(S.strength, groupSessions, keepSessionId);
      if (!toDeleteIds.length) return;
      if (toUpsert.length) {
        await persistRecords(S, 'strength', toUpsert);
      }
      await removeRecords(S, 'strength', toDeleteEntries);
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast(t('data.toastDupRemoved'));
    },

    wipeAllData: () => void deps.wipeAllData(),
    openAuthModal: (mode?: 'login' | 'signup') => deps.openAuthModal(mode),
    cloudLogin: () => void deps.cloudLogin(),
    cloudEmailLogin: (email: string, password: string) => deps.cloudEmailLogin(email, password),
    cloudEmailSignUp: (email: string, password: string, displayName: string) =>
      deps.cloudEmailSignUp(email, password, displayName),
    cloudResetPassword: (email: string) => deps.cloudResetPassword(email),
    cloudResendVerification: () => void deps.cloudResendVerification(),
    cloudCheckEmailVerified: () => void deps.cloudCheckEmailVerified(),
    cloudSync: () => void deps.cloudSync(),
    cloudLogout: () => void deps.cloudLogout(),
    cloudDeleteAccount: () => void deps.cloudDeleteAccount(),
    syncNativeWear: deps.syncNativeWear ? () => deps.syncNativeWear!() : undefined,

    async setAiToneWithToast(tone: AiTone) {
      const S = state();
      if (S.settings.aiTone === tone) return;
      S.settings = { ...S.settings, aiTone: tone };
      await deps.persist();
      deps.toast(t('settings.aiToneToast', { label: tone === 'simple' ? t('settings.aiSimple') : t('settings.aiTechnical') }));
    },

    async setThemeWithToast(theme: ThemeMode) {
      const S = state();
      if ((S.settings.theme ?? 'dark') === theme) return;
      S.settings = { ...S.settings, theme };
      await deps.persist();
      const label = theme === 'light'
        ? t('settings.themeLight')
        : theme === 'system'
          ? t('settings.themeSystemLong')
          : t('settings.themeDark');
      deps.toast(t('settings.themeToast', { label }));
    },

    async setLanguageWithToast(language: LanguageMode) {
      const S = state();
      if ((S.settings.language ?? 'system') === language) return;
      S.settings = { ...S.settings, language };
      await applyLanguage(language);
      S.analysis = analyze(S.strength, S.settings, S.measures);
      await deps.persist();
      const label = language === 'en'
        ? t('settings.langEn')
        : language === 'system'
          ? t('settings.langSystemLong')
          : t('settings.langEs');
      deps.toast(t('settings.languageToast', { label }));
    },
  };
}
