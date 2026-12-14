import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { CardioRow, DailyWellbeing, LiveWorkout, Measure, Settings, StrengthRow } from '../types';

export type NativeHealthSource = 'health_connect' | 'samsung_sdk';

export interface NativeHealthStatus {
  healthConnectAvailable: boolean;
  healthConnectUpdateRequired: boolean;
  samsungSdkAvailable: boolean;
  grantedSources: NativeHealthSource[];
}

export interface NativeHealthPayload {
  strength: StrengthRow[];
  cardio: CardioRow[];
  measures?: Measure[];
  wellbeing: DailyWellbeing[];
  customNames?: Record<string, string>;
}

export type RestTimerActionEvent =
  | { type: 'adjust'; deltaSec: number }
  | { type: 'skip' };

interface RestTimerNativePlugin {
  start(opts: { restUntilMs: number; exerciseName: string; routineName?: string; accentColor?: string; nextSetText?: string }): Promise<void>;
  pause(opts: { remSec: number; exerciseName: string; routineName?: string; accentColor?: string; nextSetText?: string }): Promise<void>;
  cancel(): Promise<void>;
  addListener(
    eventName: 'restTimerAction',
    listenerFunc: (event: RestTimerActionEvent) => void,
  ): Promise<PluginListenerHandle>;
}

interface HealthSyncNativePlugin {
  getStatus(): Promise<NativeHealthStatus>;
  requestPermissions(opts: { source: NativeHealthSource }): Promise<{ granted: boolean }>;
  sync(opts: { source: NativeHealthSource; days: number }): Promise<NativeHealthPayload>;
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

const RestTimer = registerPlugin<RestTimerNativePlugin>('RestTimer');
const HealthSync = registerPlugin<HealthSyncNativePlugin>('HealthSync');
const GoogleAuth = registerPlugin<GoogleAuthNativePlugin>('GoogleAuth');
const NativeAppCheck = registerPlugin<NativeAppCheckPlugin>('NativeAppCheck');

/** Indica si la app se ejecuta dentro del contenedor nativo de Android (Capacitor). */
export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

let lastRestKey = 'idle';

function formatNextSetText(live?: LiveWorkout): string {
  const ex = live?.exercises[live.curIdx];
  if (!ex) return 'Siguiente serie cuando termine';
  const nextIdx = ex.sets.findIndex((s) => !s.done);
  if (nextIdx >= 0) {
    const s = ex.sets[nextIdx];
    const total = ex.sets.length;
    const wStr = String(s.w).replace('.', ',');
    if (s.w > 0 && s.r > 0) return `Siguiente: Serie ${nextIdx + 1} de ${total} · ${wStr} kg × ${s.r}`;
    if (s.r > 0) return `Siguiente: Serie ${nextIdx + 1} de ${total} (${s.r} reps)`;
    return `Siguiente: Serie ${nextIdx + 1} de ${total}`;
  }
  const nextEx = live?.exercises.find((e, idx) => idx !== live.curIdx && e.sets.some((s) => !s.done));
  return nextEx ? `Siguiente: ${nextEx.name}` : 'Última serie completada';
}

/**
 * Sincroniza la notificación persistente y alarma exacta de descanso en Android
 * sin duplicar llamadas cuando cambian otros campos de la sesión en vivo.
 */
export function syncNativeRestTimer(live?: LiveWorkout, settings?: Settings): void {
  if (!isNativeAndroid()) return;
  const exName = live?.exercises[live.curIdx]?.name ?? 'Descanso';
  const routineName = live?.day ?? '';
  const isLight =
    typeof document !== 'undefined'
      ? document.documentElement.dataset.theme === 'light'
      : settings?.theme === 'light';
  const accentColor = isLight ? '#0F766E' : '#2DD4BF';
  const nextSetText = formatNextSetText(live);

  if (live?.restPausedRemSec != null && live.restPausedRemSec > 0) {
    const remSec = Math.round(live.restPausedRemSec);
    const key = `paused:${remSec}:${exName}:${routineName}:${accentColor}:${nextSetText}`;
    if (key === lastRestKey) return;
    lastRestKey = key;
    void RestTimer.pause({ remSec, exerciseName: exName, routineName, accentColor, nextSetText }).catch(() => {});
    return;
  }

  if (live?.restUntil != null && live.restUntil > Date.now()) {
    const key = `running:${live.restUntil}:${exName}:${routineName}:${accentColor}:${nextSetText}`;
    if (key === lastRestKey) return;
    lastRestKey = key;
    void RestTimer.start({ restUntilMs: live.restUntil, exerciseName: exName, routineName, accentColor, nextSetText }).catch(() => {});
    return;
  }

  if (lastRestKey === 'idle') return;
  lastRestKey = 'idle';
  void RestTimer.cancel().catch(() => {});
}

/** Reinicia la caché local de estado del temporizador nativo (útil en tests). */
export function resetNativeRestTimerCache(): void {
  lastRestKey = 'idle';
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

  async sync(source: NativeHealthSource, days = 30): Promise<NativeHealthPayload> {
    if (!isNativeAndroid()) {
      return { strength: [], cardio: [], measures: [], wellbeing: [] };
    }
    return HealthSync.sync({ source, days });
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
