// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DayRoutineOptionsMenu } from '../src/components/day/DayRoutineOptionsMenu';
import { CardioModal } from '../src/components/modals/CardioModal';
import { RoutineModal } from '../src/components/modals/RoutineModal';
import { WorkoutSetsSection } from '../src/components/workout/WorkoutSetsSection';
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

  it('RecordsView muestra PRs recientes con salto y mejores marcas en una sola vista y abre historial', () => {
    const settings = makePplSettings();
    const strength: StrengthRow[] = [
      { id: '1', sessionId: 's1', ts: 1, date: '2026-11-01', ref: 'name:Press de banca', sets: [{ w: 80, r: 8 }] },
      { id: '2', sessionId: 's2', ts: 2, date: '2026-11-15', ref: 'name:Press de banca', sets: [{ w: 85, r: 8 }] },
    ];
    const state = makeTestState({ settings, strength, analysis: analyze(strength, settings) });
    const store = makeTestStore(state);

    const { getAllByRole, getByText, queryByRole, getByRole } = render(
      <AppStoreProvider value={store}>
        <RecordsView state={state} />
      </AppStoreProvider>,
    );

    expect(queryByRole('button', { name: 'Cronología' })).toBeNull();
    expect(getByRole('heading', { name: /PRs recientes/i })).toBeTruthy();
    expect(getByRole('heading', { name: /Mejores marcas/i })).toBeTruthy();
    expect(getByText('Peso')).toBeTruthy();
    expect(getByText('+5 kg')).toBeTruthy();

    fireEvent.click(getAllByRole('button', { name: /Press de banca/i })[0]);
    expect(getByRole('dialog')).toBeTruthy();
  });

  it('DayRoutineOptionsMenu muestra Editar rutina en el orden esperado y sin Añadir rutina', async () => {
    const { getByRole, getAllByRole, queryByText } = render(
      <DayRoutineOptionsMenu
        day="Push"
        tplOpen={false}
        simOpen={false}
        onAddExercise={() => {}}
        onToggleTemplates={() => {}}
        onEditRoutine={() => {}}
        onToggleSim={() => {}}
        onOpenCatalog={() => {}}
        onDeleteRoutine={() => {}}
      />,
    );

    fireEvent.click(getByRole('button', { name: /opciones de rutina push/i }));
    await waitFor(() => {
      expect(getAllByRole('menuitem').length).toBe(6);
    });

    const labels = getAllByRole('menuitem').map((el) => el.textContent?.trim());
    expect(labels).toEqual([
      'Añadir ejercicio',
      'Editar rutina',
      'Aplicar plantilla…',
      'Ver volumen semanal',
      'Catálogo de ejercicios →',
      'Borrar Push',
    ]);
    expect(queryByText(/nueva rutina/i)).toBeNull();
    expect(queryByText(/renombrar \/ color/i)).toBeNull();
  });

  it('WorkoutSetsSection por tiempo usa delta ±5s y un único cronómetro compacto para la siguiente serie', () => {
    vi.useFakeTimers();
    const onStepReps = vi.fn();
    const onRepsChange = vi.fn();

    const { getByRole, getAllByRole } = render(
      <WorkoutSetsSection
        exName="Plancha"
        sets={[
          { w: 0, r: 30, done: false },
          { w: 0, r: 30, done: false },
        ]}
        note=""
        loadType="external"
        isTimed
        enableStopwatch
        targetRestSec={60}
        onStepWeight={() => {}}
        onWeightChange={() => {}}
        onStepReps={onStepReps}
        onRepsChange={onRepsChange}
        onToggleDone={() => {}}
        onRirChange={() => {}}
        onRestChange={() => {}}
        onSelectKind={() => {}}
        onAddDrop={() => {}}
        onRemoveSet={() => {}}
        onAddSet={() => {}}
        onUpdateNote={() => {}}
      />,
    );

    fireEvent.click(getAllByRole('button', { name: /Sumar 5 segundos/i })[0]);
    expect(onStepReps).toHaveBeenCalledWith(0, 5);

    const startButtons = getAllByRole('button', { name: /Iniciar cronómetro/i });
    expect(startButtons).toHaveLength(1);
    fireEvent.click(startButtons[0]);
    vi.advanceTimersByTime(12_000);
    const stopBtn = getByRole('button', { name: /Detener cronómetro/i });
    fireEvent.click(stopBtn);
    expect(onRepsChange).toHaveBeenCalledWith(0, '12', true);
  });

  it('WorkoutSetsSection unilateral despliega Izq / Der, propaga onSideRepsChange y muestra Ant asimétrico', () => {
    const onSideRepsChange = vi.fn();
    const { getByRole, getByText } = render(
      <WorkoutSetsSection
        exName="Zancadas"
        sets={[{ w: 20, r: 10, done: false }]}
        prevSets={[{ w: 20, r: 8, rL: 10, rR: 8 }]}
        note=""
        loadType="external"
        isUnilateral
        targetRestSec={90}
        onStepWeight={() => {}}
        onWeightChange={() => {}}
        onStepReps={() => {}}
        onRepsChange={() => {}}
        onSideRepsChange={onSideRepsChange}
        onToggleDone={() => {}}
        onRirChange={() => {}}
        onRestChange={() => {}}
        onSelectKind={() => {}}
        onAddDrop={() => {}}
        onRemoveSet={() => {}}
        onAddSet={() => {}}
        onUpdateNote={() => {}}
      />,
    );

    expect(getByText(/20×10\/8/)).toBeTruthy();
    const toggle = getByRole('button', { name: /Izq \/ Der/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const leftInp = getByRole('spinbutton', { name: /Lado izquierdo serie 1/i });
    const rightInp = getByRole('spinbutton', { name: /Lado derecho serie 1/i });
    fireEvent.input(leftInp, { target: { value: '10' } });
    fireEvent.input(rightInp, { target: { value: '8' } });
    expect(onSideRepsChange).toHaveBeenNthCalledWith(1, 0, 'rL', '10');
    expect(onSideRepsChange).toHaveBeenNthCalledWith(2, 0, 'rR', '8');
  });
});
