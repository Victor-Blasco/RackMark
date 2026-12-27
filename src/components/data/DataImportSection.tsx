import { useEffect, useRef, useState } from 'preact/hooks';
import { getIntlLocale, t } from '../../i18n';
import {
  isNativeAndroid,
  nativeHealthSync,
  type NativeHealthSource,
  type NativeHealthStatus,
} from '../../lib/nativeBridge';
import { FileDropzone } from '../common/FileDropzone';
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

  const handleFiles = (kind: 'samsung' | 'measures' | 'backup', files: FileList | null) => {
    if (!files?.length) return;
    setImportingKind(kind);
    void onImportFiles(kind, files).finally(() => {
      if (mountedRef.current) setImportingKind(null);
    });
  };

  const busy = importingKind !== null;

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
            <FileDropzone
              accept=".zip,.csv"
              multiple
              busy={busy}
              active={importingKind === 'samsung'}
              buttonLabel={t('data.samsungSelectBtn')}
              busyLabel={t('data.samsungProcessing')}
              statusText={t('data.samsungWorkerStatus')}
              onFiles={(files) => handleFiles('samsung', files)}
            />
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
            <FileDropzone
              accept=".csv"
              busy={busy}
              active={importingKind === 'measures'}
              buttonLabel={t('data.measuresSelectBtn')}
              busyLabel={t('data.measuresImporting')}
              onFiles={(files) => handleFiles('measures', files)}
            >
              <button type="button" class="btn min-h-[44px]" disabled={busy} onClick={onDownloadTemplate}>
                <Icon name="download" className="h-4 w-4" /> {t('data.downloadTemplateBtn')}
              </button>
            </FileDropzone>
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
          <button type="button" class="btn min-h-[44px]" disabled={busy} onClick={() => void onExportBackup()}>
            <Icon name="download" className="h-4 w-4" /> {t('data.downloadBackupBtn')}
          </button>
          <button type="button" class="btn min-h-[44px]" disabled={busy} onClick={onExportStrengthCsv}>
            <Icon name="download" className="h-4 w-4" /> {t('data.exportCsvBtn')}
          </button>
        </div>
        <FileDropzone
          accept=".json"
          busy={busy}
          active={importingKind === 'backup'}
          buttonLabel={t('data.restoreBackupBtn')}
          busyLabel={t('data.restoringBackup')}
          onFiles={(files) => handleFiles('backup', files)}
        />
      </div>
    </>
  );
}
