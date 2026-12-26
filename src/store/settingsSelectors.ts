import { t } from '../i18n';
import type { AiTone, LanguageMode, ThemeMode } from '../types';
import type { State } from '../ui/shared';

export type SettingsSecId = 'account' | 'profile' | 'ai' | 'data';

export interface SettingsSectionMeta {
  id: SettingsSecId;
  title: string;
  summary: string;
  titleCls?: string;
}

/** Opciones de apariencia resueltas dinámicamente en el idioma activo. */
export function getThemeOptions(): ReadonlyArray<{ id: ThemeMode; label: string }> {
  return [
    { id: 'dark', label: t('settings.themeDark') },
    { id: 'light', label: t('settings.themeLight') },
    { id: 'system', label: t('settings.themeSystem') },
  ];
}

/** Opciones de idioma resueltas dinámicamente en el idioma activo. */
export function getLanguageOptions(): ReadonlyArray<{ id: LanguageMode; label: string }> {
  return [
    { id: 'es', label: t('settings.langEs') },
    { id: 'en', label: t('settings.langEn') },
    { id: 'system', label: t('settings.langSystem') },
  ];
}

export const THEME_OPTIONS: ReadonlyArray<{ id: ThemeMode; label: string }> = [
  { id: 'dark', label: 'Oscuro' },
  { id: 'light', label: 'Claro' },
  { id: 'system', label: 'Sistema' },
];

const goalLabel = (goal: string): string => {
  if (goal === 'bulk') return t('settings.goalBulk');
  if (goal === 'cut') return t('settings.goalCut');
  if (goal === 'recomp') return t('settings.goalRecomp');
  if (goal === 'strength') return t('settings.goalStrength');
  return goal;
};

/**
 * Construye los resúmenes de una línea para las secciones de `Cuenta y ajustes`.
 *
 * @param state - Estado global de la aplicación.
 * @param unsynced - Si existen cambios locales pendientes de subir.
 * @param tone - Tono activo del Coach IA.
 * @returns Lista ordenada de metadatos de sección con título y resumen.
 */
export function buildSettingsSections(
  state: State,
  unsynced: boolean,
  tone: AiTone,
): ReadonlyArray<SettingsSectionMeta> {
  const p = state.settings.profile;
  const quota = state.user?.emailVerified ? state.aiQuota : undefined;

  const accountSummary = !state.user
    ? t('settings.accountLocal')
    : !state.user.emailVerified
      ? t('settings.accountVerify', { email: state.user.email ?? t('common.account') })
      : unsynced
        ? t('settings.accountPending', { name: state.user.displayName ?? state.user.email ?? t('common.connected') })
        : t('settings.accountSynced', { name: state.user.displayName ?? state.user.email ?? t('common.connected') });

  const profileSummary = [
    p.sex === 'mujer' ? t('common.sexFemale') : p.sex === 'hombre' ? t('common.sexMale') : p.sex,
    p.age ? t('common.yearsOld', { n: p.age }) : null,
    p.height ? `${p.height} cm` : null,
    p.goal ? goalLabel(p.goal) : null,
  ].filter(Boolean).join(' · ') || t('settings.profileEmpty');

  const toneLabel = tone === 'simple' ? t('settings.aiSimple') : t('settings.aiTechnical');
  const aiSummary = `${toneLabel}${quota ? ` · ${t('settings.aiQuotaToday', { used: quota.used, limit: quota.limit })}` : ''}`;

  return [
    { id: 'account', title: t('settings.secAccount'), summary: accountSummary },
    { id: 'profile', title: t('settings.secProfile'), summary: profileSummary },
    { id: 'ai', title: t('settings.secAi'), summary: aiSummary },
    { id: 'data', title: t('settings.secData'), summary: t('settings.secDataSummary'), titleCls: 'text-sm font-bold text-white' },
  ];
}
