// @vitest-environment happy-dom
import { cleanup, render, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { AppShell } from '../src/components/layout/AppShell';
import { AppStoreProvider } from '../src/store/appStore';
import { makeTestState } from './helpers/makeState';
import { makeTestStore } from './helpers/makeStore';

describe('AppShell integration (happy-dom)', () => {
  afterEach(() => {
    cleanup();
  });

  it('muestra el banner de modo demo cuando demoMode está activo', () => {
    const state = makeTestState({ demoMode: true });
    const { getByText, getByRole } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <AppShell />
      </AppStoreProvider>,
    );

    expect(getByText('Modo demo interactivo')).toBeTruthy();
    expect(getByRole('button', { name: 'Salir de demo' })).toBeTruthy();
  });

  it('monta ModalHost de forma diferida cuando activeModal está presente', async () => {
    const state = makeTestState({
      activeModal: {
        type: 'confirm',
        title: 'Confirmar acción',
        message: '¿Seguro?',
        confirmLabel: 'Sí',
        danger: false,
      },
    });
    const { findByRole } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <AppShell />
      </AppStoreProvider>,
    );

    const dialog = await findByRole('alertdialog');
    await waitFor(() => {
      expect(dialog.textContent).toContain('Confirmar acción');
    });
  });

  it('monta AppTourOverlay cuando state.tour está activo', async () => {
    const state = makeTestState({
      tour: { stepIdx: 0, returnTab: 'home', savedRoutines: {} },
    });
    const { findByRole } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <AppShell />
      </AppStoreProvider>,
    );

    const tourDialog = await findByRole('dialog');
    expect(tourDialog.textContent).toContain('Paso 1 de');
  });
});
