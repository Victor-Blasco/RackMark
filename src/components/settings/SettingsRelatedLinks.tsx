import { t } from '../../i18n';

interface SettingsRelatedLinksProps {
  /** Abre la sección de `Datos y copias`. */
  onOpenData: () => void;
  /** Abre `Planificación -> Catálogo de ejercicios`. */
  onOpenExercises: () => void;
  /** Abre `Planificación -> Fases`. */
  onOpenPhases: () => void;
}

/**
 * Lista compacta de accesos relacionados con datos, planificación y privacidad.
 */
export function SettingsRelatedLinks({ onOpenData, onOpenExercises, onOpenPhases }: SettingsRelatedLinksProps) {
  return (
    <div class="divide-y divide-white/10 border-t border-white/10">
      <div class="flex items-center justify-between gap-3 py-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-white">{t('nav.dataBackups')}</p>
          <p class="text-xs text-gray-400">{t('settings.linkDataDesc')}</p>
        </div>
        <button type="button" class="btn-sm shrink-0" onClick={onOpenData}>{t('settings.linkOpen')}</button>
      </div>
      <div class="flex items-center justify-between gap-3 py-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-white">{t('nav.exercises')}</p>
          <p class="text-xs text-gray-400">{t('settings.linkExercisesDesc')}</p>
        </div>
        <button type="button" class="btn-sm shrink-0" onClick={onOpenExercises}>{t('settings.linkOpen')}</button>
      </div>
      <div class="flex items-center justify-between gap-3 py-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-white">{t('nav.phases')}</p>
          <p class="text-xs text-gray-400">{t('settings.linkPhasesDesc')}</p>
        </div>
        <button type="button" class="btn-sm shrink-0" onClick={onOpenPhases}>{t('settings.linkOpen')}</button>
      </div>
      <div class="flex items-center justify-between gap-3 py-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-white">{t('settings.privacy')}</p>
          <p class="text-xs text-gray-400">{t('settings.linkPrivacyDesc')}</p>
        </div>
        <a href="/privacidad.html" target="_blank" rel="noopener noreferrer" class="btn-sm shrink-0">{t('settings.linkRead')}</a>
      </div>
    </div>
  );
}
