// @vitest-environment happy-dom
import axe from 'axe-core';
import { cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfirmModal } from '../src/components/modals/ConfirmModal';
import { MeasureModal } from '../src/components/modals/MeasureModal';
import { AppStoreProvider } from '../src/store/appStore';
import { buildBodyViewModel } from '../src/store/bodySelectors';
import { BodyView } from '../src/views/BodyView';
import { CalcView } from '../src/views/CalcView';
import { DataView } from '../src/views/DataView';
import { HomeView } from '../src/views/HomeView';
import { LiveWorkoutView } from '../src/views/LiveWorkoutView';
import { LogWorkoutView } from '../src/views/LogWorkoutView';
import { SettingsView } from '../src/views/SettingsView';
import { VolumeView } from '../src/views/VolumeView';
import { makeTestState } from './helpers/makeState';
import { makeTestStore } from './helpers/makeStore';

afterEach(() => {
  cleanup();
});

async function expectNoA11yViolations(container: Element): Promise<void> {
  const results = await axe.run(container, {
    rules: {
      // happy-dom no computa estilos CSS reales ni layout visual.
      'color-contrast': { enabled: false },
      region: { enabled: false },
    },
  });
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact ?? 'unknown'}): ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

describe('Accesibilidad automatizada con axe-core (happy-dom)', () => {
  it('HomeView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState();
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <HomeView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('LiveWorkoutView (selector inicial) no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState({ liveWorkout: undefined });
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <LiveWorkoutView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('LiveWorkoutView (sesión activa) no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState({
      liveWorkout: {
        date: '2026-12-20',
        day: 'Push',
        startedAt: Date.now() - 120_000,
        targetRestSec: 90,
        curIdx: 0,
        exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] }],
      },
    });
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <LiveWorkoutView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('LogWorkoutView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState({
      logDraft: {
        date: '2026-12-20',
        day: 'Push',
        exercises: [{ name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] }],
      },
    });
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <LogWorkoutView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('BodyView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState({ measures: [{ date: '2026-12-20', weight: 76.2 }] });
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <BodyView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('VolumeView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState();
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <VolumeView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('DataView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState();
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <DataView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('SettingsView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState();
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <SettingsView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('CalcView no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState();
    const { container } = render(
      <AppStoreProvider value={makeTestStore(state)}>
        <CalcView state={state} />
      </AppStoreProvider>,
    );
    await expectNoA11yViolations(container);
  });

  it('ConfirmModal sobre <dialog> nativo no tiene violaciones ARIA/semánticas', async () => {
    const { container } = render(
      <ConfirmModal
        title="Borrar datos"
        message="Esta acción no se puede deshacer."
        confirmLabel="Borrar"
        danger
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    await expectNoA11yViolations(container);
  });

  it('MeasureModal sobre <dialog> nativo no tiene violaciones ARIA/semánticas', async () => {
    const state = makeTestState();
    const { container } = render(
      <MeasureModal
        vm={buildBodyViewModel(state)}
        onChangeDate={() => {}}
        onClearDate={() => {}}
        onTogglePerim={() => {}}
        onUpdateDraft={() => {}}
        onSubmitMeasure={() => {}}
        onClose={() => {}}
      />,
    );
    await expectNoA11yViolations(container);
  });
});
