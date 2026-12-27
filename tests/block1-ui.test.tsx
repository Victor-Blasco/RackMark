// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardioModal } from '../src/components/modals/CardioModal';
import { RoutineModal } from '../src/components/modals/RoutineModal';
import { SetRow } from '../src/components/workout/SetRow';
import { analyze } from '../src/lib/analysis';
import { AppStoreProvider } from '../src/store/appStore';
import type { StrengthRow } from '../src/types';
import { RecordsView } from '../src/views/RecordsView';
import { makePplSettings, makeTestState } from './helpers/makeState';
import { makeTestStore } from './helpers/makeStore';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Block 1 UI interactions (happy-dom)', () => {
  it('CardioModal envía nueva sesión y permite eliminar en modo edición', async () => {
    const onSave = vi.fn(async () => undefined);
    const onDelete = vi.fn(async () => true);
    const { getByRole, getByPlaceholderText } = render(
      <CardioModal
        existing={{ id: 'c1', ts: 1, date: '2026-12-20', type: 1002, durMin: 30, distKm: 5, avgHr: 148, kcal: 320 }}
        onSave={onSave}
        onDelete={onDelete}
        onClose={() => {}}
      />,
    );

    const durInp = getByPlaceholderText('30') as HTMLInputElement;
    fireEvent.input(durInp, { target: { value: '40' } });
    fireEvent.click(getByRole('button', { name: 'Guardar' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', durMin: 40 }));
    });

    await waitFor(() => {
      expect((getByRole('button', { name: 'Eliminar' }) as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith('c1');
    });
  });

  it('RoutineModal alterna días de la semana y los envía al guardar', () => {
    const onSave = vi.fn(() => undefined);
    const { getByRole } = render(
      <RoutineModal
        mode="edit"
        initialName="Push"
        initialSub="Empuje"
        initialColor="#A855F7"
        initialWeekdays={[0]}
        onSave={onSave}
        onClose={() => {}}
      />,
    );

    const thursday = getByRole('button', { name: /jueves/i });
    expect(thursday.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(thursday);
    expect(thursday.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(getByRole('button', { name: /guardar cambios/i }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Push', weekdays: [0, 3] }));
  });

  it('RecordsView alterna entre Mejores marcas y Cronología y abre el historial del ejercicio', () => {
    const settings = makePplSettings();
    const strength: StrengthRow[] = [
      { id: '1', sessionId: 's1', ts: 1, date: '2026-11-01', ref: 'name:Press de banca', sets: [{ w: 80, r: 8 }] },
      { id: '2', sessionId: 's2', ts: 2, date: '2026-11-15', ref: 'name:Press de banca', sets: [{ w: 85, r: 8 }] },
    ];
    const state = makeTestState({ settings, strength, analysis: analyze(strength, settings) });
    const store = makeTestStore(state);

    const { getAllByRole, getAllByText, getByText, getByRole } = render(
      <AppStoreProvider value={store}>
        <RecordsView state={state} />
      </AppStoreProvider>,
    );

    expect(getAllByText('Press de banca').length).toBeGreaterThanOrEqual(1);
    const timelineTabs = getAllByRole('button', { name: 'Cronología' });
    fireEvent.click(timelineTabs[0]);
    expect(getByText('Peso')).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Press de banca/i }));
    expect(getByRole('dialog')).toBeTruthy();
  });

  it('SetRow por tiempo usa delta ±5s y permite medir segundos con el cronómetro integrado', () => {
    vi.useFakeTimers();
    const onStepReps = vi.fn();
    const onRepsChange = vi.fn();

    const { getByRole } = render(
      <SetRow
        setIndex={0}
        tagLabel="S1"
        nextDropNum={1}
        canDelete={false}
        set={{ w: 0, r: 30, done: false }}
        targetRestSec={60}
        isTimed
        showDetails={false}
        onStepWeight={() => {}}
        onWeightChange={() => {}}
        onStepReps={onStepReps}
        onRepsChange={onRepsChange}
        onToggleDone={() => {}}
        onRirChange={() => {}}
        onRestChange={() => {}}
        onSelectKind={() => {}}
        onAddDrop={() => {}}
        onRemoveDrop={() => {}}
      />,
    );

    fireEvent.click(getByRole('button', { name: /Sumar 5 segundos/i }));
    expect(onStepReps).toHaveBeenCalledWith(5);

    const startBtn = getByRole('button', { name: /Iniciar cronómetro/i });
    fireEvent.click(startBtn);
    vi.advanceTimersByTime(12_000);
    const stopBtn = getByRole('button', { name: /Detener cronómetro/i });
    fireEvent.click(stopBtn);
    expect(onRepsChange).toHaveBeenCalledWith('12', true);
  });
});
