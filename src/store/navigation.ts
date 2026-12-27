import { t, type TranslationKey } from '../i18n';
import { norm } from '../lib/seed';
import type { IconName } from '../ui/icons';
import { routineNames, type PlanTab, type State } from '../ui/shared';

export const ANALYTICS_TABS: { id: string; label: string; icon: IconName }[] = [
  { id: 'adherence', label: 'Constancia', icon: 'calendar' },
  { id: 'records', label: 'Récords', icon: 'trendUp' },
  { id: 'volume', label: 'Volumen', icon: 'chart' },
  { id: 'body', label: 'Cuerpo', icon: 'body' },
  { id: 'calc', label: 'Calculadoras', icon: 'calc' },
];

export const SYSTEM_TABS = [
  { id: 'settings', label: 'Cuenta y ajustes' },
  { id: 'data', label: 'Datos e importar' },
];

export const TRAIN_TABS = [
  { id: 'workout', label: 'En vivo' },
  { id: 'log', label: 'Registrar hecho' },
];

export const PLAN_TABS: { id: PlanTab; label: string; shortLabel: string; icon: IconName }[] = [
  { id: 'exercises', label: 'Ejercicios', shortLabel: 'Ejercicios', icon: 'barbell' },
  { id: 'phases', label: 'Fases', shortLabel: 'Fases', icon: 'calendar' },
];

/** Subpestañas de análisis con etiquetas resueltas en el idioma activo. */
export function getAnalyticsTabs(): { id: string; label: string; icon: IconName }[] {
  return [
    { id: 'adherence', label: t('nav.adherence'), icon: 'calendar' },
    { id: 'records', label: t('nav.records'), icon: 'trendUp' },
    { id: 'volume', label: t('nav.volume'), icon: 'chart' },
    { id: 'body', label: t('nav.body'), icon: 'body' },
    { id: 'calc', label: t('nav.calc'), icon: 'calc' },
  ];
}

/** Subpestañas de cuenta/sistema con etiquetas resueltas en el idioma activo. */
export function getSystemTabs(): { id: string; label: string }[] {
  return [
    { id: 'settings', label: t('nav.settings') },
    { id: 'data', label: t('nav.data') },
  ];
}

/** Subpestañas de entrenamiento con etiquetas resueltas en el idioma activo. */
export function getTrainTabs(): { id: string; label: string }[] {
  return [
    { id: 'workout', label: t('nav.live') },
    { id: 'log', label: t('nav.log') },
  ];
}

/** Subpestañas de planificación con etiquetas resueltas en el idioma activo. */
export function getPlanTabs(): { id: PlanTab; label: string; shortLabel: string; icon: IconName }[] {
  return [
    { id: 'exercises', label: t('nav.exercises'), shortLabel: t('nav.exercises'), icon: 'barbell' },
    { id: 'phases', label: t('nav.phases'), shortLabel: t('nav.phases'), icon: 'calendar' },
  ];
}

const TAB_TITLE_KEYS: Record<string, TranslationKey> = {
  home: 'nav.home',
  workout: 'nav.workout',
  log: 'nav.logTitle',
  plan: 'nav.plan',
  body: 'nav.body',
  records: 'nav.records',
  volume: 'nav.volume',
  adherence: 'nav.adherenceTitle',
  phases: 'nav.phases',
  calc: 'nav.calc',
  data: 'nav.dataTitle',
  settings: 'nav.settings',
};

export const TAB_TITLES: Record<string, string> = {
  home: 'Resumen',
  workout: 'Iniciar entrenamiento',
  log: 'Registrar entreno',
  plan: 'Planificación',
  body: 'Cuerpo',
  records: 'Récords',
  volume: 'Volumen',
  adherence: 'Constancia y sueño',
  phases: 'Fases',
  calc: 'Calculadoras',
  data: 'Datos e importación',
  settings: 'Cuenta y ajustes',
};

export const ANALYTICS_IDS = new Set<string>(ANALYTICS_TABS.map((tItem) => tItem.id));
export const SYSTEM_IDS = new Set<string>(SYSTEM_TABS.map((tItem) => tItem.id));
export const FIXED_TAB_IDS = new Set<string>(Object.keys(TAB_TITLES));
export const RESERVED_ROUTINE_NORMS = new Set([...FIXED_TAB_IDS, 'libre'].map((x) => norm(x)));

/** Comprueba si el identificador corresponde a una rutina definida en ajustes. */
export const isRoutineTab = (state: State, tab: string): boolean => Boolean(state.settings?.routines?.[tab]);

/** Comprueba si una pestaña existe como vista fija o rutina activa. */
export const isValidTab = (state: State, tab: string): boolean => FIXED_TAB_IDS.has(tab) || isRoutineTab(state, tab);

/** Devuelve el título visible y accesible para la pestaña actual. */
export function activeTabTitle(state: State): string {
  if (state.tab === 'workout' && state.liveWorkout) return t('nav.workoutLive');
  if (state.tab === 'plan') {
    if (state.planTab === 'phases') return t('nav.phases');
    if (state.planTab === 'routines' || (!state.planTab && routineNames(state.settings).length === 0)) {
      return t('nav.myRoutines');
    }
    if (!state.planTab || state.planTab === 'exercises') return t('nav.exercises');
  }
  const key = TAB_TITLE_KEYS[state.tab];
  if (key) return t(key);
  return isRoutineTab(state, state.tab) ? t('nav.routineTitle', { name: state.tab }) : 'RackMark';
}

/** Devuelve el título compacto de sección para la cabecera superior móvil. */
export function mobileHeaderTitle(state: State): string {
  if (ANALYTICS_IDS.has(state.tab)) return t('nav.analytics');
  if (isRoutineTab(state, state.tab) || state.tab === 'plan' || state.tab === 'phases') return t('nav.routines');
  if (SYSTEM_IDS.has(state.tab)) return t('nav.settingsShort');
  return activeTabTitle(state);
}

/** Estado semántico de sincronización que decide el icono del indicador móvil. */
export type SyncKind = 'local' | 'offline' | 'verify' | 'syncing' | 'error' | 'pending' | 'synced';

/** Resultado de `syncStatusInfo`: estado, texto descriptivo y clase de color. */
export interface SyncStatus {
  kind: SyncKind;
  text: string;
  cls: string;
}

/**
 * Calcula texto y color del indicador de sincronización con la nube.
 *
 * @param state - Estado global con usuario y trabajos de sync.
 * @param unsynced - Indica si hay cambios locales pendientes.
 * @param online - Estado de conectividad del navegador.
 * @returns `{ kind, text, cls }` listo para pintar en cabecera (icono por `kind`) y barra lateral (texto).
 */
export function syncStatusInfo(
  state: State,
  unsynced: boolean,
  online = typeof navigator === 'undefined' ? true : navigator.onLine,
): SyncStatus {
  if (!state.user) {
    return {
      kind: online ? 'local' : 'offline',
      text: online ? t('sync.local') : t('sync.localOffline'),
      cls: 'text-gray-400',
    };
  }
  if (!state.user.emailVerified) return { kind: 'verify', text: t('sync.verifyEmail'), cls: 'text-amberGold' };
  if (state.syncing) return { kind: 'syncing', text: t('sync.syncing'), cls: 'text-blue-300' };
  if (state.syncJob?.status === 'error') return { kind: 'error', text: t('sync.errorRetrying'), cls: 'text-rose-300' };
  if (state.syncJob?.status === 'pending') return { kind: 'pending', text: t('sync.pendingUpload'), cls: 'text-amberGold' };
  if (!online) {
    return unsynced
      ? { kind: 'pending', text: t('sync.offlinePending'), cls: 'text-amberGold' }
      : { kind: 'offline', text: t('sync.offlineCache'), cls: 'text-gray-400' };
  }
  if (unsynced) return { kind: 'pending', text: t('sync.pending'), cls: 'text-amberGold' };
  return { kind: 'synced', text: t('sync.synced'), cls: 'text-emerald-400' };
}

/**
 * Calcula los contadores globales de cabecera y navegación del shell raíz.
 *
 * @param state - Estado global con sesiones, medidas y borradores activos.
 * @returns Conteo de series y ejercicios activos en vivo y en borrador.
 */
export function buildShellCounters(state: State): { liveCount: number; draftCount: number } {
  const liveCount = state.liveWorkout?.exercises.reduce(
    (acc, e) => acc + e.sets.filter((s) => s.done && s.r > 0).length,
    0,
  ) ?? 0;
  const draftCount = state.logDraft?.exercises.filter((e) => e.sets.some((s) => s.done && s.r > 0)).length ?? 0;
  return { liveCount, draftCount };
}
