import { createContext, type ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { DayName } from '../types';
import type { State } from '../ui/shared';
import type { AnalyticsActions } from './analyticsActions';
import type { DataSyncActions } from './dataSyncActions';
import type { LogWorkoutActions } from './logActions';
import type { PlanActions } from './planActions';
import type { TourActions } from './tourActions';
import type { WizardActions } from './wizardActions';
import type { LiveWorkoutActions } from './workoutActions';

/** Contrato de estado y acciones compartido por los componentes Preact. */
export interface AppStoreValue {
  /** Estado global actual de la aplicación. */
  state: State;
  /** Última rutina activa para el acceso directo móvil `Rutinas`. */
  lastRoutine: DayName;
  /** Última subpestaña de análisis activa en móvil. */
  lastAnalytics: string;
  /** Indica si hay cambios locales pendientes de subir a la nube. */
  unsynced: boolean;
  /** Indica si existe una actualización del Service Worker pendiente. */
  swUpdatePending: boolean;
  /** Navega a una pestaña o rutina concreta. */
  setTab: (tab: string) => void;
  /** Inicia el flujo de autenticación en la nube con Google. */
  cloudLogin: () => void;
  /** Activa el modo demo en memoria con datos ficticios sin tocar IndexedDB ni la nube. */
  enterDemoMode: () => void;
  /** Sale del modo demo y recarga los datos reales del dispositivo/cuenta. */
  exitDemoMode: () => void;
  /** Resuelve la promesa del diálogo `#confirm-modal`. */
  resolveConfirm: (ok: boolean) => void;
  /** Cierra el modal de formulario o edición activo. */
  closeModal: () => void;
  /** Guarda o elimina la nota técnica permanente de un ejercicio. */
  saveNoteModal: (exName: string, note: string) => Promise<void>;
  /** Añade una nota de sensaciones a una sesión recién guardada. */
  saveSessionNote: (sessionId: string, note: string) => Promise<void>;
  /** Cierra el modal de resumen tras completar un entrenamiento. */
  closeWorkoutSummary: () => void;
  /** Cierra manualmente una notificación toast concreta. */
  dismissToast: (id: number) => void;
  /** Pausa el autocierre de un toast mientras tiene foco o puntero encima. */
  pauseToast?: (id: number) => void;
  /** Reanuda el autocierre de un toast pausado. */
  resumeToast?: (id: number) => void;
  /** Oculta temporalmente el banner de nueva versión PWA. */
  dismissSwUpdate: () => void;
  /** Aplica la actualización pendiente del Service Worker. */
  reloadSwUpdate: () => void;
  /** Abre el modal de nota permanente para un ejercicio concreto. */
  openFixedNote: (exName: string) => void;
  /** Abre el modal de detalle de sesión con desglose por grupo muscular. */
  openSessionDetail: (sessionId: string) => void;
  /** Adopta en el móvil la sesión activa detectada en el reloj Wear OS. */
  adoptRemoteWear: () => void;
  /** Acciones de la vista `En vivo`. */
  live: LiveWorkoutActions;
  /** Acciones de la vista `Registrar hecho`. */
  log: LogWorkoutActions;
  /** Acciones de `Plan`, `Resumen` y `Rutina`. */
  plan: PlanActions;
  /** Acciones del asistente inicial de bienvenida. */
  wizard: WizardActions;
  /** Acciones del tutorial guiado interactivo con spotlight. */
  tour: TourActions;
  /** Acciones de `Cuerpo`, `Volumen`, `Calculadoras` y perfil del atleta. */
  analytics: AnalyticsActions;
  /** Acciones de `Datos y copias`, cuenta Google y preferencias IA. */
  dataSync: DataSyncActions;
}

const noop = () => {};
const noopAsync = async () => {};
const noopProxy = <T extends object>() => new Proxy({} as T, { get: () => noopAsync });

const DEFAULT_STORE: AppStoreValue = {
  state: {} as State,
  lastRoutine: 'Push',
  lastAnalytics: 'body',
  unsynced: false,
  swUpdatePending: false,
  setTab: noop,
  cloudLogin: noop,
  enterDemoMode: noop,
  exitDemoMode: noop,
  resolveConfirm: noop,
  closeModal: noop,
  saveNoteModal: noopAsync,
  saveSessionNote: noopAsync,
  closeWorkoutSummary: noop,
  dismissToast: noop,
  dismissSwUpdate: noop,
  reloadSwUpdate: noop,
  openFixedNote: noop,
  openSessionDetail: noop,
  adoptRemoteWear: noop,
  live: noopProxy<LiveWorkoutActions>(),
  log: noopProxy<LogWorkoutActions>(),
  plan: noopProxy<PlanActions>(),
  wizard: noopProxy<WizardActions>(),
  tour: noopProxy<TourActions>(),
  analytics: noopProxy<AnalyticsActions>(),
  dataSync: noopProxy<DataSyncActions>(),
};

const AppStoreContext = createContext<AppStoreValue>(DEFAULT_STORE);

interface AppStoreProviderProps {
  /** Valor reactivo del store con estado actual y acciones conectadas. */
  value: AppStoreValue;
  /** Árbol de componentes Preact descendientes. */
  children: ComponentChildren;
}

/**
 * Proveedor raíz del store de RackMark para componentes `.tsx`.
 */
export function AppStoreProvider({ value, children }: AppStoreProviderProps) {
  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

/**
 * Hook de lectura del store global para vistas y componentes Preact.
 *
 * @returns El estado y las acciones activas del store (o defaults seguros en SSR).
 */
export function useAppStore(): AppStoreValue {
  return useContext(AppStoreContext);
}
