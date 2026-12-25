import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudUser } from '../src/lib/firebase';
import { clearAiJob, clearSyncJob, loadAiJob, loadSyncJob, saveSyncJob, wipeAll } from '../src/lib/db';
import { clearSyncMeta, loadSyncMeta, saveSyncMeta } from '../src/lib/syncMeta';
import type { AiResult, SyncJob } from '../src/types';
import { makeTestState } from './helpers/makeState';
import { stubLocalStorage } from './helpers/storage';

const mockConsumeAiQuota = vi.fn();
const mockFetchAiQuota = vi.fn();
const mockBuildPayload = vi.fn();
const mockGenerateAnalysis = vi.fn();

const mockSyncWithCloud = vi.fn();
const mockDeleteCloudUserData = vi.fn();

let authListener: ((user: CloudUser | null) => void) | null = null;
const mockConsumeRedirectAuth = vi.fn(async () => ({ user: null }));
const mockHasPendingAuthRedirect = vi.fn(() => false);
const mockSignOutGoogle = vi.fn();
const mockIsRecentSignIn = vi.fn(() => true);
const mockIsGoogleAuthUser = vi.fn(() => true);
const mockReauthenticateGoogle = vi.fn(async () => {});
const mockDeleteCurrentUser = vi.fn(async () => {});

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
  hasPendingAuthRedirect: () => mockHasPendingAuthRedirect(),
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
  isRecentSignIn: () => mockIsRecentSignIn(),
  isGoogleAuthUser: () => mockIsGoogleAuthUser(),
  reauthenticateGoogle: () => mockReauthenticateGoogle(),
  deleteCurrentUser: () => mockDeleteCurrentUser(),
}));

import { createAiController } from '../src/app/aiController';
import { AUTH_HINT_KEY, createSyncController, hasStoredAuthSessionHint } from '../src/app/syncController';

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
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(1);
    expect(mockConsumeAiQuota.mock.invocationCallOrder[0]).toBeLessThan(
      mockGenerateAnalysis.mock.invocationCallOrder[0],
    );

    deferred.resolve(sampleAiResult);
    await Promise.all([p1, p2]);

    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(1);
    expect(state.settings.ai?.summary).toBe('Progresión constante en empuje.');
    expect(state.busy).toBeUndefined();
    expect(toasts).toContain('Análisis generado.');
  });

  it('no llama al modelo si consumeAiQuota deniega o falla al reservar cupo', async () => {
    const deniedState = makeTestState({ user: verifiedUser });
    const deniedToasts: string[] = [];
    const deniedCtrl = createAiController({
      state: deniedState,
      render: () => {},
      toast: (m) => { deniedToasts.push(m); },
      queueSync: () => {},
    });

    mockConsumeAiQuota.mockResolvedValueOnce({
      allowed: false,
      quota: { used: 3, limit: 3, remaining: 0, dayUtc: '2026-11-25' },
    });
    await deniedCtrl.runAi();
    expect(mockGenerateAnalysis).not.toHaveBeenCalled();
    expect(deniedState.aiJob).toBeUndefined();
    expect(deniedToasts.some((t) => /límite de 3/.test(t))).toBe(true);

    const errState = makeTestState({ user: verifiedUser });
    const errCtrl = createAiController({
      state: errState,
      render: () => {},
      toast: () => {},
      queueSync: () => {},
    });

    mockConsumeAiQuota.mockRejectedValueOnce(new Error('Sin conexión'));
    await errCtrl.runAi();
    expect(mockGenerateAnalysis).not.toHaveBeenCalled();
    expect(errState.busy).toBeUndefined();
  });

  it('limpia aiJob si el usuario cambia mientras el modelo está respondiendo', async () => {
    const deferred = makeDeferred<AiResult>();
    mockGenerateAnalysis.mockReturnValueOnce(deferred.promise);
    const state = makeTestState({ user: verifiedUser });
    const ctrl = createAiController({
      state,
      render: () => {},
      toast: () => {},
      queueSync: () => {},
    });

    const p = ctrl.runAi();
    await vi.waitFor(() => {
      expect(mockGenerateAnalysis).toHaveBeenCalledTimes(1);
    });
    state.user = { ...verifiedUser, uid: 'uid-otro' };
    deferred.resolve(sampleAiResult);
    await p;

    expect(state.aiJob).toBeUndefined();
    expect(await loadAiJob()).toBeUndefined();
    expect(state.settings.ai).toBeUndefined();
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

    const freshToasts: string[] = [];
    const freshState = makeTestState({ user: verifiedUser });
    const freshCtrl = createAiController({
      state: freshState,
      render: () => {},
      toast: (m) => { freshToasts.push(m); },
      queueSync: () => {},
      loadAi: () => Promise.reject(new Error('Chunk IA no disponible')),
    });

    await freshCtrl.runAi();

    expect(mockConsumeAiQuota).not.toHaveBeenCalled();
    expect(freshState.busy).toBeUndefined();
    expect(freshToasts.some((t) => t.includes('No se pudo iniciar el informe IA'))).toBe(true);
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
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(2);
    expect(state.aiJob?.status).toBe('error');
    expect((await loadAiJob())?.status).toBe('error');

    mockGenerateAnalysis.mockResolvedValueOnce({ ...sampleAiResult, summary: 'Reintento exitoso' });
    await ctrl.retryAi();
    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(3);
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

    expect(mockConsumeAiQuota).toHaveBeenCalledTimes(3);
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
    mockIsRecentSignIn.mockReturnValue(true);
    mockIsGoogleAuthUser.mockReturnValue(true);
    mockReauthenticateGoogle.mockResolvedValue(undefined);
    mockDeleteCurrentUser.mockResolvedValue(undefined);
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

  it('cloudDeleteAccount respeta cancelación, login reciente, reauth Google, bloqueo email y popup cerrado', async () => {
    // 1) Cancelación
    const cancelState = makeTestState({ user: verifiedUser });
    const cancelCtrl = createSyncController({
      state: cancelState,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => false,
      clearActiveWorkouts: () => {},
    });
    await cancelCtrl.cloudDeleteAccount();
    expect(mockDeleteCloudUserData).not.toHaveBeenCalled();
    expect(mockDeleteCurrentUser).not.toHaveBeenCalled();

    // 2) Email/password sin login reciente: bloquea y avisa
    mockIsRecentSignIn.mockReturnValueOnce(false);
    mockIsGoogleAuthUser.mockReturnValueOnce(false);
    const emailToasts: string[] = [];
    const emailCtrl = createSyncController({
      state: makeTestState({ user: verifiedUser }),
      render: () => {},
      reload: async () => {},
      toast: (m) => { emailToasts.push(m); },
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });
    await emailCtrl.cloudDeleteAccount();
    expect(mockReauthenticateGoogle).not.toHaveBeenCalled();
    expect(mockDeleteCloudUserData).not.toHaveBeenCalled();
    expect(emailToasts.at(-1)).toContain('cierra sesión y vuelve a iniciar sesión');

    // 3) Popup cerrado durante reauth Google: silencio sin borrar nada
    mockIsRecentSignIn.mockReturnValueOnce(false);
    mockIsGoogleAuthUser.mockReturnValueOnce(true);
    mockReauthenticateGoogle.mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' });
    const popupToasts: string[] = [];
    const popupCtrl = createSyncController({
      state: makeTestState({ user: verifiedUser }),
      render: () => {},
      reload: async () => {},
      toast: (m) => { popupToasts.push(m); },
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });
    await popupCtrl.cloudDeleteAccount();
    expect(mockReauthenticateGoogle).toHaveBeenCalledTimes(1);
    expect(mockDeleteCloudUserData).not.toHaveBeenCalled();
    expect(popupToasts).toEqual([]);

    // 4) Google sin login reciente: reautentica y borra cuenta y datos
    mockIsRecentSignIn.mockReturnValueOnce(false);
    mockIsGoogleAuthUser.mockReturnValueOnce(true);
    const reauthState = makeTestState({ user: verifiedUser });
    const reauthToasts: string[] = [];
    const reauthCtrl = createSyncController({
      state: reauthState,
      render: () => {},
      reload: async () => {},
      toast: (m) => { reauthToasts.push(m); },
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });
    await reauthCtrl.cloudDeleteAccount();
    expect(mockReauthenticateGoogle).toHaveBeenCalledTimes(2);
    expect(mockDeleteCloudUserData).toHaveBeenCalledWith('user-1');
    expect(mockDeleteCurrentUser).toHaveBeenCalledTimes(1);
    expect(reauthState.user).toBeNull();
    expect(reauthToasts.at(-1)).toBe('Tu cuenta y todos tus datos han sido eliminados.');

    // 5) Login reciente: borra directamente sin reautenticar
    const recentState = makeTestState({ user: verifiedUser });
    const recentCtrl = createSyncController({
      state: recentState,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });
    await recentCtrl.cloudDeleteAccount();
    expect(mockReauthenticateGoogle).toHaveBeenCalledTimes(2);
    expect(mockDeleteCloudUserData).toHaveBeenCalledTimes(2);
    expect(mockDeleteCurrentUser).toHaveBeenCalledTimes(2);
  });

  it('detecta conflicto de cambio de cuenta con cambios pendientes y actúa según confirmación', async () => {
    saveSyncMeta({
      uid: 'previous-user',
      dirtyKeys: { strength_2026: { s1: Date.now() } },
      deleted: {},
      remoteUpdated: {},
    });

    const cancelState = makeTestState({ user: verifiedUser });
    const cancelCtrl = createSyncController({
      state: cancelState,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => false,
      clearActiveWorkouts: () => {},
    });
    await cancelCtrl.runSync(false);
    expect(mockSignOutGoogle).toHaveBeenCalledTimes(1);
    expect(cancelState.user).toBeNull();
    expect(mockSyncWithCloud).not.toHaveBeenCalled();

    const confirmState = makeTestState({ user: verifiedUser });
    const confirmCtrl = createSyncController({
      state: confirmState,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });
    await confirmCtrl.runSync(false);
    expect(mockSyncWithCloud).toHaveBeenCalledWith('user-1');
    expect(loadSyncMeta().uid).toBe('previous-user');
  });

  it('encola una segunda ejecución con syncPending ante llamadas concurrentes a runSync', async () => {
    const first = makeDeferred<{
      pushedBuckets: number;
      pulledItems: number;
      deletedItems: number;
      settingsDirection: 'none';
    }>();
    mockSyncWithCloud
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({
        pushedBuckets: 0,
        pulledItems: 0,
        deletedItems: 0,
        settingsDirection: 'none',
      });

    const ctrl = createSyncController({
      state: makeTestState({ user: verifiedUser }),
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    const p1 = ctrl.runSync(false);
    const p2 = ctrl.runSync(false);

    await vi.waitFor(() => expect(mockSyncWithCloud).toHaveBeenCalledTimes(1));
    await p2;

    first.resolve({
      pushedBuckets: 0,
      pulledItems: 0,
      deletedItems: 0,
      settingsDirection: 'none',
    });
    await p1;

    await vi.waitFor(() => expect(mockSyncWithCloud).toHaveBeenCalledTimes(2));
  });

  it('aplica backoff exponencial tras fallo y descarta SyncJob expirado (>24 h)', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    mockSyncWithCloud.mockRejectedValue(new Error('Sin red'));

    const failCtrl = createSyncController({
      state: makeTestState({ user: verifiedUser }),
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    await failCtrl.runSync(false);
    const job1 = await loadSyncJob();
    expect(job1?.attempts).toBe(1);
    expect(job1?.nextAttemptAt).toBe(baseNow + 2_000);

    await failCtrl.runSync(false, { ignoreBackoff: true });
    const job2 = await loadSyncJob();
    expect(job2?.attempts).toBe(2);
    expect(job2?.nextAttemptAt).toBe(baseNow + 4_000);

    // Expiración SYNC_JOB_MAX_AGE_MS (>24 h)
    mockSyncWithCloud.mockClear();
    await saveSyncJob({
      id: 'cloud-sync',
      status: 'error',
      createdAt: baseNow - 25 * 60 * 60 * 1000,
      updatedAt: baseNow - (24 * 60 * 60 * 1000 + 1_000),
      attempts: 3,
      error: 'Error antiguo',
    });

    const staleToasts: string[] = [];
    const staleCtrl = createSyncController({
      state: makeTestState({ user: verifiedUser }),
      render: () => {},
      reload: async () => {},
      toast: (m) => { staleToasts.push(m); },
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    await staleCtrl.initAuth();
    authListener?.(verifiedUser);

    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setImmediate(r));
      if ((await loadSyncJob()) === undefined) break;
    }
    expect(await loadSyncJob()).toBeUndefined();
    expect(mockSyncWithCloud).not.toHaveBeenCalled();
    expect(staleToasts).toEqual([]);
  });

  it('initAuth omite consumeRedirectAuth sin redirección pendiente y sincroniza hasStoredAuthSessionHint', async () => {
    mockConsumeRedirectAuth.mockClear();
    mockHasPendingAuthRedirect.mockReturnValue(false);
    localStorage.removeItem(AUTH_HINT_KEY);
    clearSyncMeta();

    expect(hasStoredAuthSessionHint()).toBe(false);

    const state = makeTestState({ user: null });
    const ctrl = createSyncController({
      state,
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });

    await ctrl.initAuth();
    expect(mockConsumeRedirectAuth).not.toHaveBeenCalled();

    authListener?.(verifiedUser);
    expect(hasStoredAuthSessionHint()).toBe(true);

    authListener?.(null);
    expect(hasStoredAuthSessionHint()).toBe(false);

    mockHasPendingAuthRedirect.mockReturnValue(true);
    const redirCtrl = createSyncController({
      state: makeTestState({ user: null }),
      render: () => {},
      reload: async () => {},
      toast: () => {},
      askConfirm: async () => true,
      clearActiveWorkouts: () => {},
    });
    await redirCtrl.initAuth();
    expect(mockConsumeRedirectAuth).toHaveBeenCalledTimes(1);
    mockHasPendingAuthRedirect.mockReturnValue(false);
  });
});
