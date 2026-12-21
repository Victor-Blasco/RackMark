import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeTabTitle, syncStatusInfo } from '../src/store/navigation';
import { humanizeError } from '../src/ui/shared';
import { applyTheme, resolveEffectiveTheme } from '../src/ui/theme';
import { makeTestState } from './helpers/makeState';

describe('activeTabTitle y syncStatusInfo', () => {
  it('resuelve el título de pestañas conocidas, rutinas y fallback desconocido', () => {
    const state = makeTestState({ tab: 'body' });
    expect(activeTabTitle(state)).toBe('Cuerpo');
    expect(activeTabTitle({ ...state, tab: 'Push' })).toBe('Rutina Push');
    expect(activeTabTitle({ ...state, tab: 'desconocida' })).toBe('RackMark');
  });

  it('distingue local, offline, correo pendiente de verificar y sincronizado', () => {
    const base = makeTestState();
    expect(syncStatusInfo(base, false, true)).toMatchObject({ kind: 'local', text: 'En este dispositivo' });
    expect(syncStatusInfo(base, false, false)).toMatchObject({ kind: 'offline', text: 'Sin conexión · local' });

    const unverifiedUser = {
      uid: 'u-email-1',
      email: 'atleta@ejemplo.com',
      displayName: null,
      photoURL: null,
      emailVerified: false,
    };
    expect(syncStatusInfo({ ...base, user: unverifiedUser }, false, true)).toMatchObject({
      kind: 'verify',
      text: 'Correo pendiente de verificar',
    });

    const verifiedUser = { ...unverifiedUser, emailVerified: true };
    expect(syncStatusInfo({ ...base, user: verifiedUser }, false, true)).toMatchObject({
      kind: 'synced',
      text: 'Sincronizado',
    });
    expect(syncStatusInfo({ ...base, user: verifiedUser }, true, true)).toMatchObject({
      kind: 'pending',
      text: 'Pendiente de sincronizar',
    });
  });
});

describe('humanizeError', () => {
  it('traduce errores de red, permisos, ZIP dañado y códigos auth/*', () => {
    expect(humanizeError(new Error('Missing or insufficient permissions.'))).toContain('Sin permisos en la nube');
    expect(humanizeError(new Error('Failed to get document because the client is offline.'))).toContain('Sin conexión estable');
    expect(humanizeError(new Error('invalid zip data'))).toContain('ZIP está dañado');
    expect(humanizeError(new Error('Firebase: Error (auth/invalid-credential).'))).toBe(
      'Correo o contraseña incorrectos.',
    );
    expect(humanizeError(new Error('Firebase: Error (auth/email-already-in-use).'))).toContain(
      'Ya existe una cuenta con ese correo',
    );
    expect(humanizeError(new Error('Firebase: Error (auth/weak-password).'))).toBe(
      'La contraseña debe tener al menos 6 caracteres.',
    );
  });

  it('devuelve el mensaje original o un fallback genérico ante valores inesperados', () => {
    expect(humanizeError(new Error('Fallo controlado de prueba'))).toBe('Fallo controlado de prueba');
    expect(humanizeError('Error textual')).toBe('Error textual');
    expect(humanizeError(null)).toBe('No se pudo completar la operación.');
  });
});

describe('resolveEffectiveTheme y applyTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resuelve modo explícito y sistema según prefers-color-scheme', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(resolveEffectiveTheme('dark')).toBe('dark');
    expect(resolveEffectiveTheme('light')).toBe('light');
    expect(resolveEffectiveTheme('system')).toBe('light');

    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(resolveEffectiveTheme('system')).toBe('dark');
  });

  it('actualiza dataset.theme, classList, colorScheme y meta[name="theme-color"]', () => {
    const fakeClasses = new Set<string>(['dark']);
    const fakeRoot = {
      dataset: {} as Record<string, string>,
      style: { colorScheme: '' },
      classList: {
        toggle: (cls: string, force?: boolean) => {
          if (force) fakeClasses.add(cls);
          else fakeClasses.delete(cls);
          return fakeClasses.has(cls);
        },
      },
    };
    const metaAttrs = new Map<string, string>();
    vi.stubGlobal('document', {
      documentElement: fakeRoot,
      querySelector: () => ({ setAttribute: (k: string, v: string) => { metaAttrs.set(k, v); } }),
    });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });

    expect(applyTheme('light')).toBe('light');
    expect(fakeRoot.dataset.theme).toBe('light');
    expect(fakeRoot.style.colorScheme).toBe('light');
    expect(fakeClasses.has('light')).toBe(true);
    expect(fakeClasses.has('dark')).toBe(false);
    expect(metaAttrs.get('content')).toBe('#F3F7F8');

    expect(applyTheme('dark')).toBe('dark');
    expect(fakeRoot.dataset.theme).toBe('dark');
    expect(fakeRoot.style.colorScheme).toBe('dark');
    expect(fakeClasses.has('dark')).toBe(true);
    expect(fakeClasses.has('light')).toBe(false);
    expect(metaAttrs.get('content')).toBe('#0A0D0E');
  });
});
