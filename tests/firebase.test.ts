import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = {
  currentUser: null as null | {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    emailVerified: boolean;
    metadata: { lastSignInTime?: string };
    providerData: { providerId: string }[];
    reload: () => Promise<void>;
    getIdToken: (force?: boolean) => Promise<string>;
  },
  isNativeAndroid: false,
  nativeGoogleSignIn: vi.fn<() => Promise<string | null>>(async () => 'native-id-token'),
  nativeGetAppCheckToken: vi.fn(async () => ({ token: 'appcheck-token', expireTimeMillis: 0 })),
  initializeAppCheck: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signInWithCredential: vi.fn(),
  signUp: vi.fn(),
  updateProfile: vi.fn(),
  sendEmailVerification: vi.fn(),
  getRedirectResult: vi.fn(),
};

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase/app-check', () => ({
  CustomProvider: class CustomProvider {
    constructor(public cfg: unknown) {}
  },
  ReCaptchaEnterpriseProvider: class ReCaptchaEnterpriseProvider {
    constructor(public key: string) {}
  },
  initializeAppCheck: (...args: unknown[]) => mockState.initializeAppCheck(...args),
}));

vi.mock('firebase/auth', () => {
  class MockGoogleAuthProvider {
    setCustomParameters() {}
    static credential(idToken: string) {
      return { idToken };
    }
  }
  return {
    GoogleAuthProvider: MockGoogleAuthProvider,
    getAuth: () => ({
      get currentUser() {
        return mockState.currentUser;
      },
    }),
    signInWithPopup: (...args: unknown[]) => mockState.signInWithPopup(...args),
    signInWithRedirect: (...args: unknown[]) => mockState.signInWithRedirect(...args),
    signInWithCredential: (...args: unknown[]) => mockState.signInWithCredential(...args),
    signInWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'u-email' } })),
    createUserWithEmailAndPassword: (...args: unknown[]) => mockState.signUp(...args),
    updateProfile: (...args: unknown[]) => mockState.updateProfile(...args),
    sendEmailVerification: (...args: unknown[]) => mockState.sendEmailVerification(...args),
    sendPasswordResetEmail: vi.fn(async () => {}),
    getRedirectResult: (...args: unknown[]) => mockState.getRedirectResult(...args),
    reauthenticateWithCredential: vi.fn(async () => {}),
    reauthenticateWithPopup: vi.fn(async () => {}),
    deleteUser: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    onAuthStateChanged: vi.fn(() => () => {}),
  };
});

vi.mock('../src/lib/nativeBridge', () => ({
  isNativeAndroid: () => mockState.isNativeAndroid,
  nativeGoogleSignIn: () => mockState.nativeGoogleSignIn(),
  nativeGetAppCheckToken: () => mockState.nativeGetAppCheckToken(),
}));

import {
  AUTH_REDIRECT_KEY,
  consumeRedirectAuth,
  ensureAppCheck,
  hasPendingAuthRedirect,
  isGoogleAuthUser,
  isRecentSignIn,
  reloadCurrentUser,
  signInGoogle,
  signUpEmail,
} from '../src/lib/firebase';

describe('firebase auth adapter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.currentUser = null;
    mockState.isNativeAndroid = false;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('inicia sesión con Google por popup y hace fallback a redirect si el popup está bloqueado', async () => {
    mockState.signInWithPopup.mockResolvedValueOnce({ user: { uid: 'u-google' } });
    const u1 = await signInGoogle();
    expect(u1?.uid).toBe('u-google');

    mockState.signInWithPopup.mockRejectedValueOnce(Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' }));
    mockState.signInWithRedirect.mockResolvedValueOnce(undefined);
    const u2 = await signInGoogle();
    expect(u2).toBeNull();
    expect(mockState.signInWithRedirect).toHaveBeenCalledTimes(1);
  });

  it('en signUpEmail recorta displayName y tolera fallo al actualizar perfil o enviar verificación', async () => {
    const createdUser = { uid: 'u-new' };
    mockState.signUp.mockResolvedValueOnce({ user: createdUser });
    mockState.updateProfile.mockRejectedValueOnce(new Error('profile err'));
    mockState.sendEmailVerification.mockRejectedValueOnce(new Error('mail err'));

    const res = await signUpEmail(' user@test.com ', 'secret123', `  ${'A'.repeat(80)}  `);
    expect(res).toBe(createdUser);
    expect(mockState.updateProfile).toHaveBeenCalledWith(createdUser, { displayName: 'A'.repeat(60) });
    expect(mockState.sendEmailVerification).toHaveBeenCalledWith(createdUser);
  });

  it('evalúa isRecentSignIn, isGoogleAuthUser y recarga el usuario actual', async () => {
    expect(isRecentSignIn()).toBe(false);
    expect(await reloadCurrentUser()).toBeNull();

    const reload = vi.fn(async () => {});
    const getIdToken = vi.fn(async () => 'fresh-token');
    mockState.currentUser = {
      uid: 'u1',
      email: 'u1@test.com',
      displayName: 'Ana',
      photoURL: null,
      emailVerified: true,
      metadata: { lastSignInTime: new Date().toISOString() },
      providerData: [{ providerId: 'google.com' }],
      reload,
      getIdToken,
    };

    expect(isRecentSignIn()).toBe(true);
    expect(isGoogleAuthUser()).toBe(true);
    const reloaded = await reloadCurrentUser();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(getIdToken).toHaveBeenCalledWith(true);
    expect(reloaded).toEqual({
      uid: 'u1',
      email: 'u1@test.com',
      displayName: 'Ana',
      photoURL: null,
      emailVerified: true,
    });
  });

  it('ignora cancelación de popup en consumeRedirectAuth y devuelve error en otros fallos', async () => {
    mockState.getRedirectResult.mockRejectedValueOnce(
      Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' }),
    );
    expect(await consumeRedirectAuth()).toEqual({ user: null });

    mockState.getRedirectResult.mockRejectedValueOnce(new Error('Network down'));
    expect(await consumeRedirectAuth()).toEqual({ user: null, error: 'Network down' });
  });

  it('no inicializa App Check al importar y ensureAppCheck es idempotente', async () => {
    const store = new Map<string, string>();
    const fakeWin = { location: { hostname: 'rackmark.web.app', search: '' } };
    vi.stubGlobal('window', fakeWin);
    vi.stubGlobal('self', fakeWin);
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'test-site-key');
    vi.resetModules();

    const fresh = await import('../src/lib/firebase');
    expect(mockState.initializeAppCheck).not.toHaveBeenCalled();

    fresh.ensureAppCheck();
    fresh.ensureAppCheck();
    expect(mockState.initializeAppCheck).toHaveBeenCalledTimes(1);
  });

  it('detecta redirección OAuth pendiente con sessionStorage o query params y la limpia al consumir', async () => {
    const store = new Map<string, string>();
    const fakeWindow = { location: { hostname: 'rackmark.web.app', search: '' } };
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('self', fakeWindow);
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });

    expect(hasPendingAuthRedirect()).toBe(false);
    expect(AUTH_REDIRECT_KEY).toBe('rackmark_auth_redirect');

    store.set(AUTH_REDIRECT_KEY, '1');
    expect(hasPendingAuthRedirect()).toBe(true);

    mockState.getRedirectResult.mockResolvedValueOnce(null);
    await consumeRedirectAuth();
    expect(hasPendingAuthRedirect()).toBe(false);

    fakeWindow.location.search = '?code=oauth-123';
    expect(hasPendingAuthRedirect()).toBe(true);

    expect(typeof ensureAppCheck).toBe('function');
  });
});
