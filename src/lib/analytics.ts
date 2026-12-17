import { isNativeAndroid } from './nativeBridge';

export type AnalyticsPlatform = 'android_apk' | 'pwa' | 'web_mobile' | 'web_desktop';
export type RetentionBucket = 'd0' | 'd1_3' | 'd4_7' | 'd8_30' | 'd30_plus';

export interface AnalyticsProps {
  [key: string]: string | number | boolean | undefined;
}

interface UmamiClient {
  track: (eventName: string, data?: Record<string, string | number | boolean>) => void;
}

declare global {
  interface Window {
    umami?: UmamiClient;
  }
}

const STORAGE_KEY = 'rackmark_analytics_v1';
const FIRST_WORKOUT_KEY = 'rackmark_first_workout_tracked';
const MAX_QUEUE = 15;

interface StoredAnalyticsMeta {
  firstOpenDate?: string;
  lastOpenPingDate?: string;
  optOut?: boolean;
}

interface QueuedEvent {
  name: string;
  data: Record<string, string | number | boolean>;
}

const pendingQueue: QueuedEvent[] = [];
let flushScheduled = false;

function safeLocalGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* modo privado o almacenamiento bloqueado */
  }
}

function readMeta(): StoredAnalyticsMeta {
  const raw = safeLocalGet(STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as StoredAnalyticsMeta) : {};
  } catch {
    return {};
  }
}

function writeMeta(meta: StoredAnalyticsMeta): void {
  safeLocalSet(STORAGE_KEY, JSON.stringify(meta));
}

function localTodayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeRetentionBucket(firstDateIso: string, todayIso: string): RetentionBucket {
  const firstMs = Date.parse(`${firstDateIso}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(firstMs) || !Number.isFinite(todayMs) || todayMs <= firstMs) return 'd0';
  const days = Math.floor((todayMs - firstMs) / 86_400_000);
  if (days <= 0) return 'd0';
  if (days <= 3) return 'd1_3';
  if (days <= 7) return 'd4_7';
  if (days <= 30) return 'd8_30';
  return 'd30_plus';
}

export function detectPlatform(): AnalyticsPlatform {
  if (isNativeAndroid()) return 'android_apk';
  if (typeof window !== 'undefined') {
    const isStandalone =
      (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return 'pwa';
    const isMobileViewport =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      window.innerWidth < 768;
    if (isMobileViewport) return 'web_mobile';
  }
  return 'web_desktop';
}

function isLocalDevHost(): boolean {
  if (typeof location === 'undefined' || isNativeAndroid()) return false;
  return location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}

export function isAnalyticsEnabled(): boolean {
  if (typeof window === 'undefined' || isLocalDevHost()) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return !readMeta().optOut;
}

export function setAnalyticsOptOut(optOut: boolean): void {
  const meta = readMeta();
  writeMeta({ ...meta, optOut });
}

function cleanProps(props?: AnalyticsProps): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {
    platform: detectPlatform(),
  };
  if (!props) return out;
  for (const [k, v] of Object.entries(props)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function flushQueue(): void {
  flushScheduled = false;
  if (typeof window === 'undefined' || !window.umami?.track || !isAnalyticsEnabled()) return;
  while (pendingQueue.length > 0) {
    const item = pendingQueue.shift();
    if (!item) break;
    try {
      window.umami.track(item.name, item.data);
    } catch {
      /* fallo silencioso */
    }
  }
}

function scheduleFlush(): void {
  if (flushScheduled || typeof window === 'undefined') return;
  flushScheduled = true;
  const attempt = (retriesLeft: number) => {
    if (window.umami?.track) {
      flushQueue();
      return;
    }
    if (retriesLeft <= 0) {
      pendingQueue.length = 0;
      flushScheduled = false;
      return;
    }
    window.setTimeout(() => attempt(retriesLeft - 1), 1500);
  };
  window.setTimeout(() => attempt(3), 800);
}

/**
 * Envía un evento anónimo de producto a Umami (sin cookies ni datos personales/salud).
 * Falla en silencio sin conexión o si el usuario bloquea analítica.
 */
export function trackEvent(name: string, props?: AnalyticsProps): void {
  if (!isAnalyticsEnabled()) return;
  const data = cleanProps(props);
  try {
    if (typeof window !== 'undefined' && window.umami?.track) {
      window.umami.track(name, data);
      return;
    }
    if (pendingQueue.length < MAX_QUEUE) {
      pendingQueue.push({ name, data });
      scheduleFlush();
    }
  } catch {
    /* nunca interrumpir flujos de la app */
  }
}

/** Registra una apertura diaria de la app con su bucket de retención (D0, D1-3, D4-7, D8-30, D30+). */
export function trackAppOpen(opts: { demo: boolean; loggedIn: boolean }): void {
  if (opts.demo) {
    trackEvent('demo_start', { logged_in: false, demo: true });
    return;
  }
  const today = localTodayIso();
  const meta = readMeta();
  const firstOpenDate = meta.firstOpenDate ?? today;
  if (meta.lastOpenPingDate === today) return;
  writeMeta({ ...meta, firstOpenDate, lastOpenPingDate: today });
  const retention = computeRetentionBucket(firstOpenDate, today);
  trackEvent('app_open', {
    retention,
    logged_in: opts.loggedIn,
    demo: false,
  });
}

/** Marca y devuelve si es el primer entreno completado registrado en este dispositivo. */
export function consumeIsFirstWorkout(): boolean {
  const already = safeLocalGet(FIRST_WORKOUT_KEY) === '1';
  if (!already) safeLocalSet(FIRST_WORKOUT_KEY, '1');
  return !already;
}

export function setsCountBucket(count: number): '0' | '1_3' | '4_plus' {
  if (count <= 0) return '0';
  if (count <= 3) return '1_3';
  return '4_plus';
}
