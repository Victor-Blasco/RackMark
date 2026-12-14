import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudUser } from '../src/lib/firebase';
import { clearAiJob, clearSyncJob, loadAiJob, loadSyncJob, saveSyncJob, wipeAll } from '../src/lib/db';
import { clearSyncMeta } from '../src/lib/syncMeta';
import type { AiResult, SyncJob } from '../src/types';
import { makeTestState } from './helpers/makeState';

const mockConsumeAiQuota = vi.fn();
const mockFetchAiQuota = vi.fn();
const mockBuildPayload = vi.fn();
const mockGenerateAnalysis = vi.fn();

const mockSyncWithCloud = vi.fn();
const mockDeleteCloudUserData = vi.fn();

let authListener: ((user: CloudUser | null) => void) | null = null;
const mockConsumeRedirectAuth = vi.fn();
const mockSignOutGoogle = vi.fn();

vi.mock('../src/lib/aiQuota', () => ({
  AI_DAILY_LIMIT: 3,
  consumeAiQuota: (...args: unknown[]) => mockConsumeAiQuota(...args),
  fetchAiQuota: (...args: unknown[]) => mockFetchAiQuota(...args),
}));

vi.mock('../src/lib/ai', () => ({
  buildPayload: (...args: unknown[]) => mockBuildPayload(...args),
  generateAnalysisFromPayload: (...args: unknown[]) => mockGenerateAnalysis(...args),
}));

vi.mock('../src/lib/sync', () => ({
  syncWithCloud: (...args: unknown[]) => mockSyncWithCloud(...args),
  deleteCloudUserData: (...args: unknown[]) => mockDeleteCloudUserData(...args),
}));

vi.mock('../src/lib/firebase', () => ({
  fs: {},
  consumeRedirectAuth: () => mockConsumeRedirectAuth(),
  subscribeAuth: (cb: (user: CloudUser | null) => void) => {
    authListener = cb;
    return () => { authListener = null; };
  },
  signInGoogle: vi.fn(async () => null),
  signInEmail: vi.fn(async () => ({})),
  signUpEmail: vi.fn(async () => ({})),
  resetPasswordEmail: vi.fn(async () => {}),
  resendVerificationEmail: vi.fn(async () => {}),
  reloadCurrentUser: vi.fn(async () => null),
  signOutGoogle: () => mockSignOutGoogle(),
  isRecentSignIn: vi.fn(() => true),
  isGoogleAuthUser: vi.fn(() => true),
  reauthenticateGoogle: vi.fn(async () => {}),
  deleteCurrentUser: vi.fn(async () => {}),
}));

import { createAiController } from '../src/app/aiController';
import { createSyncController } from '../src/app/syncController';

const verifiedUser: CloudUser = {
  uid: 'user-1',
  email: 'atleta@rackmark.app',
  displayName: 'Atleta',
  photoURL: null,
  emailVerified: true,
};

const sampleAiResult: AiResult = {
  date: '2026-11-25',
  tone: 'technical',
  summary: 'Progresión constante en empuje.',
  byExercise: {},
};

function stubLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  });
}

function makeDeferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('aiController', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    await clearAiJob();
    clearSyncMeta();
    vi.clearAllMocks();
    mockBuildPayload.mockReturnValue({ fase: 'Mantenimiento' });
    mockConsumeAiQuota.mockResolvedValue({
      allowed: true,
      quota: { used: 1, limit: 3, remaining: 2, dayUtc: '2026-11-25' },
    });
    mockFetchAiQuota.mockResolvedValue({ used: 0, limit: 3, remaining: 3, dayUtc: '2026-11-25' });
    mockGenerateAnalysis.mockResolvedValue(sampleAiResult);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('bloquea la segunda llamada simultánea a runAi y solo consume 1 cuota', async () => {
    const deferred = makeDeferred<AiResult>();
    mockGenerateAnalysis.mockReturnValueOnce(deferred.promise);

    const state = makeTestState({ user: verifiedUser });
    const toasts: string[] = [];
    const ctrl = createAiController({
      state,
      render: () => {},
      toast: (m) => { toasts.push(m); },
      queueSync: () => {},
    });

    const p1 = ctrl.runAi();
    const p2 = ctrl.runAi();

    await vi.waitFor(() => {
      expect(mockGenerateAnalysis).toHaveBeenCalledTimes(1);
    });
    expect(mockFetchAiQuota).toHaveBeenCalledTimes(1);
    expect(mockConsumeAiQuota).not.toHaveBeenCalled();

    deferred.resolve(sampleAiResult);
    await Promise.all([p1, p2]);

    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(1);
    expect(state.settings.ai?.summary).toBe('Progresión constante en empuje.');
    expect(state.busy).toBeUndefined();
    expect(toasts).toContain('Análisis generado.');
  });

  it('no consume cuota si falla la creación del job o la carga del módulo ai', async () => {
    mockBuildPayload.mockImplementationOnce(() => {
      throw new Error('Payload inválido');
    });

    const state = makeTestState({ user: verifiedUser });
    const toasts: string[] = [];
    const ctrl = createAiController({
      state,
      render: () => {},
      toast: (m) => { toasts.push(m); },
      queueSync: () => {},
    });

    await ctrl.runAi();

    expect(mockConsumeAiQuota).not.toHaveBeenCalled();
    expect(state.busy).toBeUndefined();
    expect(toasts.some((t) => t.includes('No se pudo iniciar el informe IA'))).toBe(true);

    // También verifica fallo directo en import('../lib/ai') con módulo aislado
    vi.resetModules();
    vi.doMock('../src/lib/ai', () => {
      throw new Error('Chunk IA no disponible');
    });
    const { createAiController: createFreshAiController } = await import('../src/app/aiController');
    const freshToasts: string[] = [];
    const freshState = makeTestState({ user: verifiedUser });
    const freshCtrl = createFreshAiController({
      state: freshState,
      render: () => {},
      toast: (m) => { freshToasts.push(m); },
      queueSync: () => {},
    });

    await freshCtrl.runAi();

    expect(mockConsumeAiQuota).not.toHaveBeenCalled();
    expect(freshState.busy).toBeUndefined();
    expect(freshToasts.some((t) => t.includes('No se pudo iniciar el informe IA'))).toBe(true);

    vi.doMock('../src/lib/ai', () => ({
      buildPayload: (...args: unknown[]) => mockBuildPayload(...args),
      generateAnalysisFromPayload: (...args: unknown[]) => mockGenerateAnalysis(...args),
    }));
    vi.resetModules();
  });

  it('aplica cooldown de 15 s, soporta retryAi y bloquea llamadas en demoMode', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T12:00:00Z'));

    const state = makeTestState({ user: verifiedUser });
    const toasts: string[] = [];
    const ctrl = createAiController({
      state,
      render: () => {},
      toast: (m) => { toasts.push(m); },
      queueSync: () => {},
    });

    await ctrl.runAi();
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5_000);
    await ctrl.runAi();
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(1);
    expect(toasts.some((t) => /Espera 10s/.test(t))).toBe(true);

    vi.advanceTimersByTime(11_000);
    mockGenerateAnalysis.mockRejectedValueOnce(new Error('Fallo temporal de red'));
    await ctrl.runAi();
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(1);
    expect(state.aiJob?.status).toBe('error');
    expect((await loadAiJob())?.status).toBe('error');

    mockGenerateAnalysis.mockResolvedValueOnce({ ...sampleAiResult, summary: 'Reintento exitoso' });
    await ctrl.retryAi();
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(2);
    expect(state.settings.ai?.summary).toBe('Reintento exitoso');
    expect(await loadAiJob()).toBeUndefined();

    // Modo demo: nunca consume cuota, llama a IA ni toca IDB
    const demoState = makeTestState({ demoMode: true, user: verifiedUser });
    const demoToasts: string[] = [];
    const demoCtrl = createAiController({
      state: demoState,
      render: () => {},
      toast: (m) => { demoToasts.push(m); },
      queueSync: () => {},
    });

    await demoCtrl.runAi();
    await demoCtrl.retryAi();
    await demoCtrl.refreshQuota();
    await demoCtrl.resumeAiJob();

    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(2);
    expect(mockFetchAiQuota).toHaveBeenCalledTimes(3);
    expect(await loadAiJob()).toBeUndefined();
    expect(demoToasts[0]).toContain('modo demo');
  });
});

describe('syncController', () => {
  beforeEach(async () => {
    stubLocalStorage();
    await wipeAll();
    await clearSyncJob();
    clearSyncMeta();
    vi.clearAllMocks();
    authListener = null;
    mockConsumeRedirectAuth.mockResolvedValue({ user: null });
    mockSignOutGoogle.mockResolvedValue(undefined);
    mockSyncWithCloud.mockResolvedValue({
      pushedBuckets: 0,
      pulledItems: 0,
      deletedItems: 0,
      settingsDirection: 'none',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('wipe y cloudLogout esperan a syncJobWrite en vuelo sin dejar syncJob huérfano en IDB', async () => {
    const state = makeTestState({ user: null });
    const ctrl = createSyncController({
      state,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    ctrl.queueSync();
    await ctrl.wipe();
    expect(await loadSyncJob()).toBeUndefined();

    // Ahora con sesión activa: queueSync() + cloudLogout() esperan syncJobWrite antes de limpiar IDB
    const authState = makeTestState({
      user: { ...verifiedUser, emailVerified: false },
    });
    const authCtrl = createSyncController({
      state: authState,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    authCtrl.queueSync();
    await authCtrl.cloudLogout();
    expect(mockSignOutGoogle).toHaveBeenCalledTimes(1);
    expect(authState.user).toBeNull();
    expect(await loadSyncJob()).toBeUndefined();
  });

  it('runSync con ignoreBackoff: true ignora el backoff activo y sincroniza', async () => {
    const state = makeTestState({ user: verifiedUser });
    const ctrl = createSyncController({
      state,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    const backoffJob: SyncJob = {
      id: 'cloud-sync',
      status: 'error',
      createdAt: Date.now() - 10_000,
      updatedAt: Date.now() - 10_000,
      attempts: 2,
      error: 'Red caída',
      nextAttemptAt: Date.now() + 60_000,
    };
    await saveSyncJob(backoffJob);

    await ctrl.runSync(false);
    expect(mockSyncWithCloud).not.toHaveBeenCalled();

    await ctrl.runSync(false, { ignoreBackoff: true });
    expect(mockSyncWithCloud).toHaveBeenCalledWith('user-1');
    expect(await loadSyncJob()).toBeUndefined();
  });

  it('initAuth y resumeSyncJob reprograman el reintento cuando nextAttemptAt es futuro', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    await saveSyncJob({
      id: 'cloud-sync',
      status: 'error',
      createdAt: baseNow - 5_000,
      updatedAt: baseNow - 1_000,
      attempts: 1,
      error: 'Sin conexión estable.',
      nextAttemptAt: baseNow + 10_000,
    });

    const state = makeTestState({ user: verifiedUser });
    const toasts: string[] = [];
    const ctrl = createSyncController({
      state,
      render: () => {},
      reload: async () => {},
      toast: (m) => { toasts.push(m); },
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    await ctrl.initAuth();
    authListener?.(verifiedUser);

    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setImmediate(r));
      if (toasts.some((t) => t.includes('La sincronización anterior falló'))) break;
    }
    expect(toasts.some((t) => t.includes('La sincronización anterior falló'))).toBe(true);
    expect(mockSyncWithCloud).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(10_000);
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setImmediate(r));
      if (mockSyncWithCloud.mock.calls.length > 0) break;
    }
    expect(mockSyncWithCloud).toHaveBeenCalledWith('user-1');
  });

  it('en demoMode subscribeAuth ignora cambios de usuario y queueSync/runSync no sincronizan', async () => {
    const state = makeTestState({ demoMode: true, user: null });
    const ctrl = createSyncController({
      state,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    await ctrl.initAuth();
    authListener?.(verifiedUser);

    expect(state.user).toBeNull();
    expect(state.authReady).toBeUndefined();

    ctrl.queueSync();
    await ctrl.runSync(true);

    expect(mockSyncWithCloud).not.toHaveBeenCalled();
    expect(await loadSyncJob()).toBeUndefined();
  });
});
