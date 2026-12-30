import { t, type TranslationKey } from '../i18n';
import type { Analysis } from '../lib/analysis';
import type { AiQuotaStatus } from '../lib/aiQuota';
import type { CloudUser } from '../lib/firebase';
import type { WearLiveStateV1 } from '../lib/wearLiveSync';
import type {
  AiJob,
  CardioRow,
  DailyWellbeing,
  DayName,
  LiveWorkout,
  LogDraft,
  RoutineEx,
  Measure,
  Settings,
  StrengthRow,
  SyncJob,
} from '../types';
import type { WizardDraft } from './wizardSelectors';

export type RangeKey = '1M' | '3M' | '6M' | '1A' | 'Todo' | 'Custom';
export const RANGES: { key: RangeKey; label: string; days?: number }[] = [
  { key: '1M', label: '1M', days: 30 },
  { key: '3M', label: '3M', days: 90 },
  { key: '6M', label: '6M', days: 180 },
  { key: '1A', label: '1A', days: 365 },
  { key: 'Todo', label: 'Todo' },
  { key: 'Custom', label: 'Fechas' },
];

/** Devuelve la lista de rangos de fecha con etiquetas traducidas al idioma activo. */
export function getRanges(): { key: RangeKey; label: string; days?: number }[] {
  return RANGES.map((r) => ({ ...r, label: t(`range.${r.key}` as TranslationKey) }));
}

export interface WorkoutSummary {
  sessionId?: string;
  date?: string;
  day: DayName | 'Libre';
  durationMin?: number;
  exercises: number;
  sets: number;
  tonnageKg: number;
  totalReps?: number;
  plannedExercises?: number;
  prevSetsDelta?: { label: string; tone: 'up' | 'flat' | 'down' };
  prevVolumeDelta?: { label: string; tone: 'up' | 'flat' | 'down' };
  prNames: string[];
  exerciseItems?: {
    name: string;
    setsSummary: string;
    setsCount: number;
    tonnageKg: number;
    totalReps: number;
    deltaLabel: string;
    tone: 'up' | 'flat' | 'down' | 'new';
    isPr: boolean;
  }[];
  extraExercises?: { name: string; sets: number; reps: number }[];
}

/** Subpestañas disponibles dentro de `Planificación`. */
export type PlanTab = 'routines' | 'exercises' | 'phases';

/** Estado del tutorial interactivo con spotlight. */
export interface TourState {
  stepIdx: number;
  returnTab: string;
  /** Sesión en vivo previa del usuario, guardada en memoria durante el tour para restaurarla al cerrar. */
  savedLiveWorkout?: LiveWorkout;
  /** Rutinas previas del usuario, guardadas en memoria durante el tour para restaurarlas al cerrar. */
  savedRoutines?: Record<string, RoutineEx[]>;
}

export interface DateBounds {
  key: RangeKey;
  from: string | null;
  to: string | null;
  label: string;
  days?: number;
}

/** Estado global de la aplicación en memoria. */
export interface State {
  tab: string;
  prevTab?: string;
  strength: StrengthRow[];
  cardio: CardioRow[];
  measures: Measure[];
  wellbeing: DailyWellbeing[];
  settings: Settings;
  analysis: Analysis;
  sel: Record<string, string>;
  perimeter: string;
  muscleSel: string;
  logDraft?: LogDraft;
  liveWorkout?: LiveWorkout;
  remoteWearLive?: WearLiveStateV1;
  planTab?: PlanTab;
  aiTab?: number;
  dayExtra?: Record<string, boolean>;
  ranges?: Record<string, RangeKey>;
  customRanges?: Record<string, { from?: string; to?: string }>;
  measureDate?: string;
  measurePerimOpen?: boolean;
  measureDraft?: Record<string, string>;
  bodyMetric?: 'weight' | 'muscle';
  calcDraft?: {
    w?: string;
    r?: string;
    rir?: string;
    bodyW?: string;
    bodyBf?: string;
    act?: string;
    goal?: string;
    protein?: string;
    fat?: string;
    meals?: string;
  };
  activeModal?: ActiveModal;
  tour?: TourState;
  exerciseMapSearch?: string;
  exerciseMapMuscle?: string;
  showAllExerciseMap?: boolean;
  mergeFrom?: string;
  mergeTo?: string;
  planRoutine?: string;
  authReady?: boolean;
  demoMode?: boolean;
  user?: CloudUser | null;
  syncing?: boolean;
  syncJob?: SyncJob;
  lastSync?: number;
  adherenceWeekFilter?: string | null;
  adherenceRoutineFilter?: string | null;
  adherenceScrollTs?: number;
  busy?: 'ai';
  aiJob?: AiJob;
  aiQuota?: AiQuotaStatus;
  toasts?: ToastItem[];
  toast?: string;
  toastAction?: ToastAction;
}

/** Elemento individual en la cola visual de notificaciones toast. */
export interface ToastItem {
  id: number;
  message: string;
  action?: ToastAction;
}

/** Acción opcional embebida dentro de un toast (p. ej. `Deshacer`). */
export interface ToastAction {
  label: string;
  onAction: () => void;
  /** Duración personalizada antes del autocierre en ms (por defecto 6000 ms). */
  durationMs?: number;
}

/** Opciones de diálogo de confirmación modal. */
export interface ConfirmModalOpts {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

/** Unión discriminada de todos los modales posibles en la aplicación. */
export type ActiveModal =
  | null
  | ({ type: 'confirm' } & ConfirmModalOpts)
  | { type: 'auth'; mode?: 'login' | 'signup' | 'reset' }
  | { type: 'wizard'; draft: WizardDraft }
  | { type: 'exercise'; routine?: string; rowIdx?: number; fromLog?: boolean; initialName?: string }
  | { type: 'routineExercise'; day: DayName; rowIdx: number }
  | { type: 'routineExercisePicker'; routine: string; replaceRowIdx?: number }
  | { type: 'logExercisePicker'; supersetForIdx?: number }
  | { type: 'homeExercisePicker' }
  | { type: 'mergeExercisePicker'; slot: 'from' | 'to' }
  | { type: 'routine'; mode: 'create' | 'edit'; oldName?: string; name: string; sub: string; color: string; weekdays?: number[] }
  | { type: 'note'; exName: string; value: string }
  | { type: 'measure'; date?: string }
  | { type: 'wellbeing'; date?: string }
  | { type: 'cardio'; id?: string; date?: string }
  | { type: 'sessionDetail'; sessionId: string }
  | { type: 'volumeDetail'; muscle: string; weekStart: string }
  | { type: 'workoutSummary'; summary: WorkoutSummary };

const ERROR_PATTERNS: [RegExp, TranslationKey][] = [
  [/auth\/permission-denied-on-the-service/i, 'error.originDenied'],
  [/permission-denied|insufficient permissions/i, 'error.permissionDenied'],
  [/offline|network-request-failed|unavailable|failed to fetch|load failed/i, 'error.offline'],
  [/popup-closed-by-user|cancelled-popup-request/i, 'error.popupClosed'],
  [/popup-blocked/i, 'error.popupBlocked'],
  [/quota-exceeded|resource-exhausted|\b429\b/i, 'error.rateLimit'],
  [/auth\/invalid-credential|auth\/wrong-password|auth\/user-not-found/i, 'error.invalidCredential'],
  [/auth\/invalid-email/i, 'error.invalidEmail'],
  [/auth\/email-already-in-use/i, 'error.emailInUse'],
  [/auth\/weak-password/i, 'error.weakPassword'],
  [/auth\/too-many-requests/i, 'error.tooManyRequests'],
  [/unauthenticated|auth\/|user-token-expired|requires-recent-login/i, 'error.sessionExpired'],
  [/invalid zip|corrupt|unexpected eof/i, 'error.invalidZip'],
];

/**
 * Traduce errores técnicos internos (Firebase, red, ZIP/CSV) a mensajes claros y accionables en el idioma activo.
 *
 * @param err - Excepción o mensaje técnico original.
 * @param fallback - Texto seguro si el error viene vacío o en jerga de SDK.
 * @returns Mensaje comprensible para el usuario final.
 */
export function humanizeError(err: unknown, fallback?: string): string {
  const msg = (typeof err === 'string' ? err : err instanceof Error ? err.message : '').trim();
  for (const [pattern, key] of ERROR_PATTERNS) {
    if (pattern.test(msg)) return t(key);
  }
  if (!msg || /FirebaseError|firestore\/|indexedDB/i.test(msg)) return fallback ?? t('error.generic');
  return msg;
}

/**
 * Resuelve el modal activo leyendo la unión tipada `activeModal`.
 *
 * @param state - Estado global de la aplicación.
 * @returns El descriptor discriminado del modal abierto o `null`.
 */
export function resolveActiveModal(state: State): ActiveModal {
  return state.activeModal ?? null;
}
