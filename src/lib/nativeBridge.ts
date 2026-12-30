import { Capacitor, SystemBars, SystemBarsStyle, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { CardioRow, DailyWellbeing, LiveWorkout, Measure, Settings, StrengthRow } from '../types';
import { buildWearSnapshot, serializeWearSnapshot, type WearSnapshotInput } from './wearSnapshot';

export type NativeHealthSource = 'health_connect' | 'samsung_sdk';

export interface NativeHealthStatus {
  healthConnectAvailable: boolean;
  healthConnectUpdateRequired: boolean;
  samsungSdkAvailable: boolean;
  hasChangesToken?: boolean;
  lastHealthSyncAt?: number;
  hasSamsungChangesToken?: boolean;
  lastSamsungSyncAt?: number;
  grantedSources: NativeHealthSource[];
}

export interface NativeHealthPayload {
  strength: StrengthRow[];
  cardio: CardioRow[];
  measures?: Measure[];
  wellbeing: DailyWellbeing[];
  deletedCardioIds?: string[];
  syncMode?: 'incremental' | 'full';
  customNames?: Record<string, string>;
}

export type RestTimerActionEvent =
  | { type: 'adjust'; deltaSec: number; restUntilMs?: number; totalSec?: number; completed?: boolean }
  | { type: 'skip' };

interface RestTimerNativePlugin {
  start(opts: {
    restUntilMs: number;
    exerciseName: string;
    routineName?: string;
    accentColor?: string;
    nextSetText?: string;
    totalSec?: number;
    finishedText?: string;
  }): Promise<void>;
  pause(opts: {
    remSec: number;
    exerciseName: string;
    routineName?: string;
    accentColor?: string;
    nextSetText?: string;
    totalSec?: number;
    finishedText?: string;
  }): Promise<void>;
  cancel(): Promise<void>;
  addListener(
    eventName: 'restTimerAction',
    listenerFunc: (event: RestTimerActionEvent) => void,
  ): Promise<PluginListenerHandle>;
}

interface HealthSyncNativePlugin {
  getStatus(): Promise<NativeHealthStatus>;
  requestPermissions(opts: { source: NativeHealthSource }): Promise<{ granted: boolean }>;
  sync(opts: { source: NativeHealthSource; days: number; full?: boolean }): Promise<NativeHealthPayload>;
}

export interface NativeAppCheckToken {
  token: string;
  expireTimeMillis: number;
}

interface GoogleAuthNativePlugin {
  signIn(opts: { serverClientId: string }): Promise<{ idToken: string }>;
}

interface NativeAppCheckPlugin {
  getToken(opts: { forceRefresh?: boolean }): Promise<NativeAppCheckToken>;
}

interface ThemeSurfaceNativePlugin {
  setBackground(opts: { color: string; light: boolean }): Promise<void>;
}

export interface NativeWatchStatus {
  wearApiAvailable: boolean;
  connectedNodes: number;
  connectedNodeName?: string;
  pendingWorkouts?: number;
  lastSnapshotAt?: number;
  lastWorkoutSyncAt?: number;
}

export interface PendingWearWorkoutRaw {
  sessionId: string;
  json: string;
}

interface WearSyncNativePlugin {
  pushSnapshot(opts: { json: string; hash: string; generatedAt: number }): Promise<{ sent: boolean; connectedNodes: number }>;
  getWatchStatus(): Promise<NativeWatchStatus>;
  drainPendingWorkouts(): Promise<{ workouts: PendingWearWorkoutRaw[] }>;
  ackWorkout(opts: { sessionId: string }): Promise<{ acked: boolean }>;
  pushLiveState(opts: {
    json: string;
    sessionId: string;
    rev: number;
    updatedAtMs: number;
    status: string;
  }): Promise<{ sent: boolean }>;
  clearLiveState(): Promise<{ cleared: boolean }>;
  getRemoteLiveState(): Promise<{ json: string | null }>;
  consumePendingOpenSession(): Promise<{ sessionId: string | null }>;
  addListener(
    eventName: 'wearWorkoutReceived',
    listenerFunc: (event: { sessionId: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wearOpenSession',
    listenerFunc: (event: { sessionId: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wearLiveStateChanged',
    listenerFunc: (event: { json: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wearLiveHrPulse',
    listenerFunc: (event: { json: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const RestTimer = registerPlugin<RestTimerNativePlugin>('RestTimer');
const HealthSync = registerPlugin<HealthSyncNativePlugin>('HealthSync');
const GoogleAuth = registerPlugin<GoogleAuthNativePlugin>('GoogleAuth');
const NativeAppCheck = registerPlugin<NativeAppCheckPlugin>('NativeAppCheck');
const ThemeSurface = registerPlugin<ThemeSurfaceNativePlugin>('ThemeSurface');
const WearSync = registerPlugin<WearSyncNativePlugin>('WearSync');

/** Indica si la app se ejecuta dentro del contenedor nativo de Android (Capacitor). */
export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

let lastRestKey = 'idle';
let adoptedNativeUntilMs: number | null = null;
let adoptedNativeContextKey = '';

function resolveThemeAccent(settings?: Settings, accentColor?: string): string {
  if (accentColor) return accentColor;
  return settings?.theme === 'light' ? '#0F766E' : '#2DD4BF';
}

function buildRestContextSnapshot(live?: LiveWorkout, settings?: Settings, accentColor?: string) {
  const routineName = live?.day ?? '';
  const resolvedAccent = resolveThemeAccent(settings, accentColor);
  const { exerciseName, nextSetText, finishedText } = resolveRestNotificationContext(live);
  const ctxKey = `${exerciseName}:${routineName}:${resolvedAccent}:${nextSetText}:${finishedText}`;
  return { routineName, accentColor: resolvedAccent, exerciseName, nextSetText, finishedText, ctxKey };
}

/** Resuelve ejercicio objetivo, subtítulo de siguiente serie y texto final de la notificación de descanso. */
export function resolveRestNotificationContext(live?: LiveWorkout): {
  exerciseName: string;
  nextSetText: string;
  finishedText: string;
} {
  const curEx = live?.exercises[live.curIdx];
  const nextIdx = curEx ? curEx.sets.findIndex((s) => !s.done) : -1;
  if (curEx && nextIdx >= 0) {
    const s = curEx.sets[nextIdx];
    const total = curEx.sets.length;
    const wStr = String(s.w).replace('.', ',');
    const nextSetText =
      s.w > 0 && s.r > 0
        ? `Siguiente: Serie ${nextIdx + 1} de ${total} · ${wStr} kg × ${s.r}`
        : s.r > 0
          ? `Siguiente: Serie ${nextIdx + 1} de ${total} (${s.r} reps)`
          : `Siguiente: Serie ${nextIdx + 1} de ${total}`;
    return {
      exerciseName: curEx.name,
      nextSetText,
      finishedText: `Toca empezar la serie ${nextIdx + 1} de ${total} · ${curEx.name}`,
    };
  }

  const nextEx =
    live?.exercises.find((e, idx) => idx > live.curIdx && e.sets.some((s) => !s.done)) ??
    live?.exercises.find((e, idx) => idx !== live.curIdx && e.sets.some((s) => !s.done));
  if (nextEx) {
    const firstIdx = nextEx.sets.findIndex((s) => !s.done);
    const s = nextEx.sets[firstIdx];
    const total = nextEx.sets.length;
    const wStr = String(s.w).replace('.', ',');
    const nextSetText =
      s.w > 0 && s.r > 0
        ? `Siguiente: Serie ${firstIdx + 1} de ${total} · ${wStr} kg × ${s.r}`
        : s.r > 0
          ? `Siguiente: Serie ${firstIdx + 1} de ${total} (${s.r} reps)`
          : `Siguiente: Serie ${firstIdx + 1} de ${total}`;
    return {
      exerciseName: nextEx.name,
      nextSetText,
      finishedText: `Toca empezar ${nextEx.name}`,
    };
  }

  return {
    exerciseName: curEx?.name || live?.day || 'Entreno',
    nextSetText: 'Última serie completada',
    finishedText: 'Todas las series completadas',
  };
}

/**
 * Sincroniza la notificación persistente y alarma exacta de descanso en Android
 * sin duplicar llamadas cuando cambian otros campos de la sesión en vivo.
 */
export function syncNativeRestTimer(
  live?: LiveWorkout,
  settings?: Settings,
  themeAccentColor?: string,
): void {
  if (!isNativeAndroid()) return;
  const { routineName, accentColor, exerciseName, nextSetText, finishedText, ctxKey } =
    buildRestContextSnapshot(live, settings, themeAccentColor);

  if (live?.restPausedRemSec != null && live.restPausedRemSec > 0) {
    adoptedNativeUntilMs = null;
    adoptedNativeContextKey = '';
    const remSec = Math.round(live.restPausedRemSec);
    const baseTotal = (live.restTotalSec ?? live.targetRestSec) || 1;
    const totalSec = Math.max(remSec, baseTotal);
    const key = `paused:${remSec}:${totalSec}:${ctxKey}`;
    if (key === lastRestKey) return;
    lastRestKey = key;
    void RestTimer.pause({
      remSec,
      exerciseName,
      routineName,
      accentColor,
      nextSetText,
      totalSec,
      finishedText,
    }).catch(() => {});
    return;
  }

  if (live?.restUntil != null && live.restUntil > Date.now()) {
    const now = Date.now();
    const remSecNow = Math.max(1, Math.round((live.restUntil - now) / 1000));
    const baseTotal = (live.restTotalSec ?? live.targetRestSec) || 1;
    const totalSec = Math.max(remSecNow, baseTotal);
    const key = `running:${live.restUntil}:${totalSec}:${ctxKey}`;
    if (live.restUntil === adoptedNativeUntilMs && ctxKey === adoptedNativeContextKey) {
      lastRestKey = key;
      return;
    }
    adoptedNativeUntilMs = null;
    adoptedNativeContextKey = '';
    if (key === lastRestKey) return;
    lastRestKey = key;
    void RestTimer.start({
      restUntilMs: live.restUntil,
      exerciseName,
      routineName,
      accentColor,
      nextSetText,
      totalSec,
      finishedText,
    }).catch(() => {});
    return;
  }

  adoptedNativeUntilMs = null;
  adoptedNativeContextKey = '';
  if (lastRestKey === 'idle') return;
  lastRestKey = 'idle';
  void RestTimer.cancel().catch(() => {});
}

/**
 * Registra en caché el estado recién aplicado por una acción de la notificación nativa
 * para evitar reenviar `start`/`cancel` de vuelta a Android en el siguiente `commitLive`.
 */
export function markNativeRestTimerFromAction(
  event: RestTimerActionEvent,
  live?: LiveWorkout,
  settings?: Settings,
  themeAccentColor?: string,
): void {
  if (event.type === 'skip' || (event.type === 'adjust' && event.completed)) {
    lastRestKey = 'idle';
    adoptedNativeUntilMs = null;
    adoptedNativeContextKey = '';
    return;
  }
  if (event.type === 'adjust' && event.restUntilMs != null && event.restUntilMs > 0) {
    const { ctxKey } = buildRestContextSnapshot(live, settings, themeAccentColor);
    adoptedNativeUntilMs = event.restUntilMs;
    adoptedNativeContextKey = ctxKey;
  }
}

/** Reinicia la caché local de estado del temporizador nativo (útil en tests). */
export function resetNativeRestTimerCache(): void {
  lastRestKey = 'idle';
  adoptedNativeUntilMs = null;
  adoptedNativeContextKey = '';
}

/** Suscribe un manejador a los botones rápidos (`+15s` / `Omitir`) de la notificación nativa. */
export function subscribeNativeRestTimerActions(
  handler: (event: RestTimerActionEvent) => void,
): () => void {
  if (!isNativeAndroid()) return () => {};
  let active = true;
  let handle: PluginListenerHandle | undefined;
  void RestTimer.addListener('restTimerAction', (event) => {
    if (active) handler(event);
  })
    .then((h) => {
      if (!active) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    active = false;
    void handle?.remove();
  };
}

/** Operaciones nativas de lectura de Health Connect y Samsung Health Data SDK. */
export const nativeHealthSync = {
  async getStatus(): Promise<NativeHealthStatus> {
    if (!isNativeAndroid()) {
      return {
        healthConnectAvailable: false,
        healthConnectUpdateRequired: false,
        samsungSdkAvailable: false,
        grantedSources: [],
      };
    }
    return HealthSync.getStatus();
  },

  async requestPermissions(source: NativeHealthSource): Promise<boolean> {
    if (!isNativeAndroid()) return false;
    const res = await HealthSync.requestPermissions({ source });
    return Boolean(res.granted);
  },

  async sync(source: NativeHealthSource, days = 30, full = false): Promise<NativeHealthPayload> {
    if (!isNativeAndroid()) {
      return { strength: [], cardio: [], measures: [], wellbeing: [] };
    }
    return HealthSync.sync({ source, days, full });
  },
};

/** Obtiene un `idToken` de Google mediante Android Credential Manager para `signInWithCredential`. */
export async function nativeGoogleSignIn(serverClientId: string): Promise<string | null> {
  if (!isNativeAndroid() || !serverClientId.trim()) return null;
  const res = await GoogleAuth.signIn({ serverClientId: serverClientId.trim() });
  return res.idToken || null;
}

/** Obtiene un token de Firebase App Check emitido nativamente en Android (Play Integrity / Debug). */
export async function nativeGetAppCheckToken(forceRefresh = false): Promise<NativeAppCheckToken> {
  if (!isNativeAndroid()) {
    throw new Error('App Check nativo solo está disponible en la app Android.');
  }
  return NativeAppCheck.getToken({ forceRefresh });
}

/** Ajusta el estilo de las barras del sistema y el fondo nativo del contenedor según el tema efectivo. */
export function syncNativeSystemBars(theme: 'dark' | 'light', bgColor?: string): void {
  if (!isNativeAndroid()) return;
  const isLight = theme === 'light';
  void SystemBars.setStyle({ style: isLight ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
  if (bgColor) {
    void ThemeSurface.setBackground({ color: bgColor, light: isLight }).catch(() => {});
  }
}

let lastWearSnapshotHash = '';

/** Reinicia la caché local del hash del snapshot enviado a Wear OS (útil en tests). */
export function resetNativeWearSnapshotCache(): void {
  lastWearSnapshotHash = '';
}

function subscribeWearEvent<T>(
  eventName: 'wearWorkoutReceived' | 'wearOpenSession' | 'wearLiveStateChanged' | 'wearLiveHrPulse',
  handler: (event: T) => void,
  filter?: (event: T) => boolean,
): () => void {
  if (!isNativeAndroid()) return () => {};
  let active = true;
  let handle: PluginListenerHandle | undefined;
  const add = WearSync.addListener as (
    name: typeof eventName,
    cb: (event: T) => void,
  ) => Promise<PluginListenerHandle>;
  void add(eventName, (event) => {
    if (active && (!filter || filter(event))) handler(event);
  })
    .then((h) => {
      if (!active) void h.remove();
      else handle = h;
    })
    .catch(() => {});
  return () => {
    active = false;
    void handle?.remove();
  };
}

/** Operaciones nativas de sincronización con la app compañera Wear OS. */
export const nativeWearSync = {
  async getWatchStatus(): Promise<NativeWatchStatus> {
    if (!isNativeAndroid()) {
      return { wearApiAvailable: false, connectedNodes: 0, pendingWorkouts: 0 };
    }
    return WearSync.getWatchStatus();
  },

  async drainPendingWorkouts(): Promise<PendingWearWorkoutRaw[]> {
    if (!isNativeAndroid()) return [];
    const res = await WearSync.drainPendingWorkouts();
    return Array.isArray(res?.workouts) ? res.workouts : [];
  },

  async ackWorkout(sessionId: string): Promise<boolean> {
    if (!isNativeAndroid() || !sessionId) return false;
    const res = await WearSync.ackWorkout({ sessionId });
    return Boolean(res?.acked);
  },

  async pushLiveState(opts: {
    json: string;
    sessionId: string;
    rev: number;
    updatedAtMs: number;
    status: string;
  }): Promise<boolean> {
    if (!isNativeAndroid() || !opts.json || !opts.sessionId) return false;
    const res = await WearSync.pushLiveState(opts);
    return Boolean(res?.sent);
  },

  async clearLiveState(): Promise<boolean> {
    if (!isNativeAndroid()) return false;
    const res = await WearSync.clearLiveState();
    return Boolean(res?.cleared);
  },

  async getRemoteLiveState(): Promise<string | null> {
    if (!isNativeAndroid()) return null;
    const res = await WearSync.getRemoteLiveState();
    return typeof res?.json === 'string' && res.json.trim() ? res.json : null;
  },

  async consumePendingOpenSession(): Promise<string | null> {
    if (!isNativeAndroid()) return null;
    const res = await WearSync.consumePendingOpenSession();
    return typeof res?.sessionId === 'string' && res.sessionId.trim() ? res.sessionId.trim() : null;
  },

  subscribeLiveStateChanged(handler: (event: { json: string }) => void): () => void {
    return subscribeWearEvent('wearLiveStateChanged', handler, (e) => Boolean(e?.json));
  },

  subscribeLiveHrPulse(handler: (event: { json: string }) => void): () => void {
    return subscribeWearEvent('wearLiveHrPulse', handler, (e) => Boolean(e?.json));
  },

  subscribeWorkoutReceived(handler: (event: { sessionId: string }) => void): () => void {
    return subscribeWearEvent('wearWorkoutReceived', handler);
  },

  subscribeOpenSession(handler: (event: { sessionId: string }) => void): () => void {
    return subscribeWearEvent('wearOpenSession', handler);
  },
};

/**
 * Publica una instantánea compacta `WearSnapshotV1` en Wear OS Data Layer cuando cambia su hash.
 * Es no-op fuera de Android nativo y en modo demo.
 */
export async function syncNativeWearSnapshot(
  state: WearSnapshotInput & { demoMode?: boolean },
  opts?: { force?: boolean },
): Promise<{ sent: boolean; connectedNodes: number }> {
  if (!isNativeAndroid() || state.demoMode) {
    return { sent: false, connectedNodes: 0 };
  }
  const snapshot = buildWearSnapshot(state);
  const { json, hash } = serializeWearSnapshot(snapshot);
  if (!opts?.force && hash === lastWearSnapshotHash) {
    return { sent: false, connectedNodes: 0 };
  }
  const res = await WearSync.pushSnapshot({ json, hash, generatedAt: snapshot.generatedAt });
  if (res.sent) {
    lastWearSnapshotHash = hash;
  }
  return res;
}
