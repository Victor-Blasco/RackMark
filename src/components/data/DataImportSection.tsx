import { useEffect, useRef, useState } from 'preact/hooks';
import { getIntlLocale, t } from '../../i18n';
import {
  isNativeAndroid,
  nativeHealthSync,
  type NativeHealthSource,
  type NativeHealthStatus,
} from '../../lib/nativeBridge';
import { Icon } from '../common/Icon';

interface DataImportSectionProps {
  /** Importa archivos ZIP/CSV de Samsung, CSV de medidas o copia JSON. */
  onImportFiles: (kind: 'samsung' | 'measures' | 'backup', files: FileList | null) => Promise<void>;
  /** Sincroniza directamente con Health Connect o Samsung Health SDK en Android. */
  onSyncNativeHealth?: (source: NativeHealthSource, days?: number, full?: boolean) => Promise<void>;
  /** Cambia a la pestaña de medidas corporales. */
  onGoBody: () => void;
  /** Descarga la plantilla CSV de medidas corporales. */
  onDownloadTemplate: () => void;
  /** Descarga una copia JSON con todo el historial y ajustes. */
  onExportBackup: () => Promise<void>;
  /** Descarga el historial de fuerza en formato CSV compatible con Excel. */
  onExportStrengthCsv: () => void;
}

/**
 * Secciones de importación externa (Samsung Health / CSV) y copias de seguridad JSON.
 */
export function DataImportSection({
  onImportFiles,
  onSyncNativeHealth,
  onGoBody,
  onDownloadTemplate,
  onExportBackup,
  onExportStrengthCsv,
}: DataImportSectionProps) {
  const [importingKind, setImportingKind] = useState<'samsung' | 'measures' | 'backup' | 'health_connect' | 'samsung_sdk' | null>(null);
  const [nativeStatus, setNativeStatus] = useState<NativeHealthStatus | null>(null);
  const mountedRef = useRef(true);
  const isAndroid = isNativeAndroid();

  useEffect(() => {
    mountedRef.current = true;
    if (!isAndroid) {
      return () => {
        mountedRef.current = false;
      };
    }
    void nativeHealthSync
      .getStatus()
      .then((st) => {
        if (mountedRef.current) setNativeStatus(st);
      })
      .catch(() => {});
    return () => {
      mountedRef.current = false;
    };
  }, [isAndroid]);

  const handleNativeSync = (source: NativeHealthSource, full = false) => {
    if (!onSyncNativeHealth) return;
    setImportingKind(source);
    void onSyncNativeHealth(source, 30, full).finally(() => {
      if (!mountedRef.current) return;
      setImportingKind(null);
      void nativeHealthSync
        .getStatus()
        .then((st) => {
          if (mountedRef.current) setNativeStatus(st);
        })
        .catch(() => {});
    });
  };

  const handleFile = (kind: 'samsung' | 'measures' | 'backup', input: HTMLInputElement) => {
    const files = input.files;
    if (!files?.length) return;
    setImportingKind(kind);
    void onImportFiles(kind, files).finally(() => {
      input.value = '';
      if (mountedRef.current) setImportingKind(null);
    });
  };

  const busy = importingKind !== null;
  const importLabels = [
    t('data.catStrength'),
    t('data.catCardio'),
    t('data.catWellbeing'),
    t('data.catMeasures'),
  ];

  return (
    <>
      {isAndroid && onSyncNativeHealth && (
        <div class="space-y-3 pb-5 border-b border-white/10">
          <div>
            <h2 class="font-bold text-white">{t('data.nativeSyncTitle')}</h2>
            <p class="text-xs text-gray-400 mt-0.5">
              {t('data.nativeSyncDesc')}
            </p>
          </div>
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="btn-primary min-h-[44px]"
                disabled={busy || nativeStatus?.healthConnectAvailable === false}
                onClick={() => handleNativeSync('health_connect', false)}
              >
                <Icon name="refresh" className={`h-4 w-4 ${importingKind === 'health_connect' ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                {importingKind === 'health_connect' ? t('data.syncing') : t('data.syncHcBtn')}
              </button>
              {nativeStatus?.hasChangesToken && (
                <button
                  type="button"
                  class="btn min-h-[44px]"
                  disabled={busy || nativeStatus?.healthConnectAvailable === false}
                  onClick={() => handleNativeSync('health_connect', true)}
                >
                  {t('data.syncFull30dBtn')}
                </button>
              )}
            </div>
            {nativeStatus?.samsungSdkAvailable && (
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  class="btn min-h-[44px]"
                  disabled={busy}
                  onClick={() => handleNativeSync('samsung_sdk', false)}
                >
                  <Icon name="refresh" className={`h-4 w-4 ${importingKind === 'samsung_sdk' ? 'animate-spin motion-reduce:animate-none' : ''}`} />
                  {importingKind === 'samsung_sdk' ? t('data.syncing') : t('data.syncSamsungSdkBtn')}
                </button>
                {nativeStatus.hasSamsungChangesToken && (
                  <button
                    type="button"
                    class="btn min-h-[44px]"
                    disabled={busy}
                    onClick={() => handleNativeSync('samsung_sdk', true)}
                  >
                    {t('data.syncSamsung30dBtn')}
                  </button>
                )}
              </div>
            )}
          </div>
          {(nativeStatus?.lastHealthSyncAt || nativeStatus?.lastSamsungSyncAt) && (
            <p class="text-[11px] text-gray-400">
              {nativeStatus.lastHealthSyncAt
                ? t('data.lastSyncHc', {
                    date: new Intl.DateTimeFormat(getIntlLocale(), { dateStyle: 'short', timeStyle: 'short' }).format(
                      new Date(nativeStatus.lastHealthSyncAt),
                    ),
                  })
                : ''}
              {nativeStatus.lastHealthSyncAt && nativeStatus.lastSamsungSyncAt ? ' · ' : ''}
              {nativeStatus.lastSamsungSyncAt
                ? t('data.lastSyncSamsung', {
                    date: new Intl.DateTimeFormat(getIntlLocale(), { dateStyle: 'short', timeStyle: 'short' }).format(
                      new Date(nativeStatus.lastSamsungSyncAt),
                    ),
                  })
                : ''}
            </p>
          )}
          {nativeStatus?.grantedSources.length ? (
            <p class="text-[11px] text-gray-400">
              {t('data.autoSyncActive')}
            </p>
          ) : null}
          {nativeStatus && !nativeStatus.healthConnectAvailable && (
            <p class="text-xs text-amber-300">
              {nativeStatus.healthConnectUpdateRequired
                ? t('data.hcUpdateRequired')
                : t('data.hcUnavailable')}
            </p>
          )}
        </div>
      )}

      <div class="grid grid-cols-1 gap-6 xl:grid-cols-2 pb-5 border-b border-white/10">
        <div class="space-y-3 pb-5 border-b border-white/10 xl:pb-0 xl:border-b-0 xl:border-r xl:border-white/10 xl:pr-6">
          <div>
            <h2 class="font-bold text-white">{t('data.samsungTitle')}</h2>
            <p class="text-xs text-gray-400 mt-0.5">
              {t('data.samsungDesc')}
            </p>
            <p class="text-[11px] text-gray-400 mt-1">
              {t('data.samsungSteps')}
            </p>
          </div>
          <div class="space-y-2">
            <p class="lbl">{t('data.samsungFileLabel')}</p>
            <label class={`btn ${busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'} focus-within:outline-none focus-within:ring-2 focus-within:ring-electricBlue`}>
              <Icon name="upload" className="h-4 w-4" />
              {importingKind === 'samsung' ? t('data.samsungProcessing') : t('data.samsungSelectBtn')}
              <input
                class="sr-only"
                type="file"
                accept=".zip,.csv"
                multiple
                disabled={busy}
                onChange={(e) => handleFile('samsung', e.currentTarget)}
              />
            </label>
            {importingKind === 'samsung' && (
              <div class="space-y-2 rounded-xl border border-electricBlue/30 bg-electricBlue/10 p-3">
                <p role="status" aria-live="polite" class="text-xs font-semibold text-blue-200">
                  {t('data.samsungWorkerStatus')}
                </p>
                <div aria-hidden="true" class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {importLabels.map((lbl) => (
                    <div key={lbl} class="space-y-1">
                      <span class="block text-[11px] text-gray-400">{lbl}</span>
                      <div class="h-3.5 w-14 rounded bg-white/10 animate-pulse motion-reduce:animate-none" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div class="space-y-3">
          <div>
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-bold text-white">{t('data.measuresTitle')}</h2>
              <button type="button" class="inline-flex min-h-[44px] sm:min-h-0 items-center text-xs font-semibold text-blue-300 hover:text-white shrink-0" onClick={onGoBody}>
                {t('data.goBodyArrow')}
              </button>
            </div>
            <p class="text-xs text-gray-400 mt-0.5">
              {t('data.measuresDesc')}
            </p>
          </div>
          <div class="space-y-1.5">
            <p class="lbl">{t('data.measuresFileLabel')}</p>
            <div class="flex flex-wrap gap-2">
              <label class={`btn ${busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'} focus-within:outline-none focus-within:ring-2 focus-within:ring-electricBlue`}>
                <Icon name="upload" className="h-4 w-4" />
                {importingKind === 'measures' ? t('data.measuresImporting') : t('data.measuresSelectBtn')}
                <input
                  class="sr-only"
                  type="file"
                  accept=".csv"
                  disabled={busy}
                  onChange={(e) => handleFile('measures', e.currentTarget)}
                />
              </label>
              <button type="button" class="btn" disabled={busy} onClick={onDownloadTemplate}>
                <Icon name="download" className="h-4 w-4" /> {t('data.downloadTemplateBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="space-y-4 pb-5 border-b border-white/10">
        <div>
          <h2 class="font-bold text-white">{t('data.backupTitle')}</h2>
          <p class="text-xs text-gray-400 mt-0.5">
            {t('data.backupDesc')}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn" disabled={busy} onClick={() => void onExportBackup()}>
            <Icon name="download" className="h-4 w-4" /> {t('data.downloadBackupBtn')}
          </button>
          <button type="button" class="btn" disabled={busy} onClick={onExportStrengthCsv}>
            <Icon name="download" className="h-4 w-4" /> {t('data.exportCsvBtn')}
          </button>
          <label class={`btn ${busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'} focus-within:outline-none focus-within:ring-2 focus-within:ring-electricBlue`}>
            <Icon name="upload" className="h-4 w-4" />
            {importingKind === 'backup' ? t('data.restoringBackup') : t('data.restoreBackupBtn')}
            <input
              class="sr-only"
              type="file"
              accept=".json"
              disabled={busy}
              onChange={(e) => handleFile('backup', e.currentTarget)}
            />
          </label>
        </div>
      </div>
    </>
  );
}
