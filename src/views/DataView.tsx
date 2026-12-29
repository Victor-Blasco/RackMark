import { Icon } from '../components/common/Icon';
import { ViewHeader } from '../components/common/ViewHeader';
import { DataImportSection } from '../components/data/DataImportSection';
import { DuplicateSessionsPanel } from '../components/data/DuplicateSessionsPanel';
import { t } from '../i18n';
import { findDuplicateSessionGroups } from '../lib/dedupSessions';
import { useAppStore } from '../store/appStore';
import type { State } from '../ui/shared';

interface DataViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
}

/**
 * Vista `Datos e importación`: carga desde Samsung Health / CSV, copias JSON y borrado total.
 */
export function DataView({ state: propState }: DataViewProps) {
  const { state: storeState, plan, dataSync, setTab } = useAppStore();
  const state = propState ?? storeState;
  const unmappedCount = state.analysis.unmapped.length;
  const dupGroups = findDuplicateSessionGroups(state);

  return (
    <div class="space-y-5">
      <ViewHeader
        title={t('data.title')}
        subtitle={t('data.subtitle')}
        right={
          unmappedCount > 0 ? (
            <button
              type="button"
              class="btn-sm border-amberGold/50 text-warning"
              onClick={plan.openUnmapped}
            >
              {t('data.unmappedCta', { n: unmappedCount })}
            </button>
          ) : undefined
        }
      />

      <div class="pb-5 border-b border-line">
        <div class="grid grid-cols-2 gap-4 sm:grid-cols-4 pt-1">
          <div>
            <span class="block text-xs text-gray-400">{t('data.catStrength')}</span>
            <span class="tabular-nums text-xl font-extrabold text-ink">{state.strength.length}</span>
            <span class="block text-xs text-gray-400">{t('data.catStrengthSub')}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400">{t('data.catCardio')}</span>
            <span class="tabular-nums text-xl font-extrabold text-ink">{state.cardio.length}</span>
            <span class="block text-xs text-gray-400">{t('data.catCardioSub')}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400">{t('data.catWellbeing')}</span>
            <span class="tabular-nums text-xl font-extrabold text-ink">{state.wellbeing.length}</span>
            <span class="block text-xs text-gray-400">{t('data.catWellbeingSub')}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400">{t('data.catMeasures')}</span>
            <span class="tabular-nums text-xl font-extrabold text-ink">{state.measures.length}</span>
            <span class="block text-xs text-gray-400">{t('data.catMeasuresSub')}</span>
          </div>
        </div>
      </div>

      <DuplicateSessionsPanel
        groups={dupGroups}
        onKeepSession={(sessions, keepId) => void dataSync.resolveDuplicateSession(sessions, keepId)}
      />

      <DataImportSection
        onImportFiles={dataSync.importFiles}
        onSyncNativeHealth={dataSync.syncNativeHealth}
        onSyncNativeWear={dataSync.syncNativeWear}
        onGoBody={() => setTab('body')}
        onDownloadTemplate={dataSync.downloadMeasuresTemplate}
        onExportBackup={dataSync.exportBackupFile}
        onExportStrengthCsv={dataSync.exportStrengthCsvFile}
      />

      <div class="rounded-2xl border border-coralRed/30 p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-bold text-danger">{t('data.dangerTitle')}</h2>
            <p class="text-xs text-gray-300 mt-0.5">
              {state.user ? t('data.dangerDescCloud') : t('data.dangerDescLocal')}
            </p>
          </div>
          <button
            type="button"
            class="btn btn-danger"
            onClick={dataSync.wipeAllData}
          >
            <Icon name="trash" className="h-4 w-4" /> {t('data.deleteAllBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
