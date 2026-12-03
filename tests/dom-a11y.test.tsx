// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DayDesktopOption } from '../src/components/day/DayDesktopOption';
import { InlineTargetEditor } from '../src/components/day/InlineTargetEditor';
import { EmailAuthForm } from '../src/components/settings/EmailAuthForm';
import { ExerciseHistoryDrawer } from '../src/components/workout/ExerciseHistoryDrawer';
import { SetRow } from '../src/components/workout/SetRow';
import type { ExStats } from '../src/lib/analysis';
import type { SetKind, SetRec } from '../src/types';

afterEach(() => {
  cleanup();
});

describe('DOM & A11y interactions (happy-dom)', () => {
  it('ExerciseHistoryDrawer atrapa foco, cicla Tab/Shift+Tab, marca hermanos inert y devuelve foco al cerrar con Escape', async () => {
    const sampleHist: ExStats = {
      name: 'Press de banca',
      day: 'Push',
      n: 1,
      sessions: [
        {
          date: '2026-11-20',
          sets: [{ w: 80, r: 8 }],
          top: 80,
          repsAtTop: 8,
          volume: 640,
          e1rm: 101.3,
        },
      ],
      maxWeight: 80,
      maxE1rm: 101.3,
      last: {
        date: '2026-11-20',
        sets: [{ w: 80, r: 8 }],
        top: 80,
        repsAtTop: 8,
        volume: 640,
        e1rm: 101.3,
      },
      status: 'Mantener',
      statusColor: 'electricBlue',
      prescription: '80 kg × 8',
    };

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <main data-testid="sibling-main">
            <button type="button" onClick={() => setOpen(true)}>
              Abrir historial
            </button>
          </main>
          <ExerciseHistoryDrawer
            open={open}
            exName="Press de banca"
            hist={sampleHist}
            onClose={() => setOpen(false)}
          />
        </div>
      );
    }

    const { getByRole, getByTestId, queryByRole } = render(<Harness />);
    const trigger = getByRole('button', { name: 'Abrir historial' });
    const sibling = getByTestId('sibling-main');
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = getByRole('dialog');
    const closeBtn = getByRole('button', { name: 'Cerrar historial' });
    expect(sibling.inert).toBe(true);

    await waitFor(() => {
      expect(document.activeElement).toBe(closeBtn);
    });

    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    window.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);

    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
    });
    expect(sibling.inert).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('EmailAuthForm alterna visibilidad de contraseña, valida con aria-invalid/describedby y limpia error al escribir', () => {
    const onEmailLogin = vi.fn(async () => true);
    const { getByLabelText, getByRole, queryByRole } = render(
      <EmailAuthForm
        onEmailLogin={onEmailLogin}
        onEmailSignUp={async () => true}
        onResetPassword={async () => true}
      />,
    );

    const emailInput = getByLabelText('Correo electrónico') as HTMLInputElement;
    const passwordInput = getByLabelText('Contraseña') as HTMLInputElement;
    const toggleBtn = getByRole('button', { name: 'Mostrar contraseña' });

    expect(passwordInput.type).toBe('password');
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(getByRole('button', { name: 'Ocultar contraseña' }));
    expect(passwordInput.type).toBe('password');
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

    // Envío vacío: muestra error inline en email y enfoca el campo inválido
    fireEvent.click(getByRole('button', { name: 'Entrar con correo' }));
    const errAlert = getByRole('alert');
    expect(errAlert.id).toBe('email-auth-error');
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput.getAttribute('aria-describedby')).toBe('email-auth-error');
    expect(document.activeElement).toBe(emailInput);
    expect(onEmailLogin).not.toHaveBeenCalled();

    // Escribir limpia el error
    fireEvent.input(emailInput, { target: { value: 'invalido' } });
    expect(queryByRole('alert')).toBeNull();
    expect(emailInput.getAttribute('aria-invalid')).toBeNull();

    // Correo inválido sin @ vuelve a mostrar error y enfocar email
    fireEvent.click(getByRole('button', { name: 'Entrar con correo' }));
    expect(getByRole('alert').textContent).toContain('correo electrónico válido');
    expect(document.activeElement).toBe(emailInput);

    // Correo válido pero contraseña corta enfoca contraseña
    fireEvent.input(emailInput, { target: { value: 'atleta@rackmark.app' } });
    fireEvent.input(passwordInput, { target: { value: '123' } });
    fireEvent.click(getByRole('button', { name: 'Entrar con correo' }));
    expect(getByRole('alert').textContent).toContain('al menos 6 caracteres');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-describedby')).toBe('email-auth-error');
    expect(document.activeElement).toBe(passwordInput);

    fireEvent.input(passwordInput, { target: { value: '123456' } });
    expect(queryByRole('alert')).toBeNull();
  });

  it('SetRow + SetTypePopover cambia de S1 a W y vuelve a S, y cierra con Escape', () => {
    function SetRowHarness() {
      const [set, setSet] = useState<SetRec>({ w: 80, r: 8 });
      const kind: SetKind = set.kind ?? 'S';
      const tagLabel = kind === 'S' ? 'S1' : kind;
      return (
        <SetRow
          setIndex={0}
          tagLabel={tagLabel}
          nextDropNum={1}
          canDelete={false}
          set={set}
          targetRestSec={90}
          showDetails={false}
          onStepWeight={() => {}}
          onWeightChange={() => {}}
          onStepReps={() => {}}
          onRepsChange={() => {}}
          onToggleDone={() => {}}
          onRirChange={() => {}}
          onRestChange={() => {}}
          onSelectKind={(nextKind) => {
            setSet((prev) => {
              if (nextKind === 'S') {
                const { kind: _k, ...rest } = prev;
                return rest;
              }
              return { ...prev, kind: nextKind };
            });
          }}
          onAddDrop={() => {}}
          onRemoveDrop={() => {}}
        />
      );
    }

    const { getByRole, queryByRole } = render(<SetRowHarness />);

    fireEvent.click(getByRole('button', { name: /Serie 1 \(S1\)/ }));
    expect(getByRole('menu', { name: 'Tipo de serie' })).toBeTruthy();

    fireEvent.click(getByRole('menuitem', { name: /Calentamiento \(W\)/ }));
    expect(queryByRole('menu')).toBeNull();

    const wTrigger = getByRole('button', { name: /Serie 1 \(W\)/ });
    expect(wTrigger.textContent).toBe('W');
    fireEvent.click(wTrigger);
    expect(getByRole('menu', { name: 'Tipo de serie' })).toBeTruthy();

    fireEvent.click(getByRole('menuitem', { name: /Serie efectiva \(S\)/ }));
    expect(queryByRole('menu')).toBeNull();

    const sTrigger = getByRole('button', { name: /Serie 1 \(S1\)/ });
    expect(sTrigger.textContent).toBe('S1');
    fireEvent.click(sTrigger);
    expect(getByRole('menu', { name: 'Tipo de serie' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(queryByRole('menu')).toBeNull();
  });

  it('InlineTargetEditor ignora Enter durante composición IME y guarda con Enter normal', () => {
    const onSave = vi.fn();
    const { getByLabelText, getByRole, queryByLabelText } = render(
      <InlineTargetEditor exName="Press de banca" sets={3} reps={8} onSave={onSave} />,
    );

    fireEvent.click(getByRole('button', { name: /Editar series y reps objetivo de Press de banca/ }));
    const setsInput = getByLabelText('Series objetivo de Press de banca') as HTMLInputElement;
    const repsInput = getByLabelText('Repeticiones objetivo de Press de banca') as HTMLInputElement;

    fireEvent.input(setsInput, { target: { value: '4' } });
    fireEvent.input(repsInput, { target: { value: '10' } });

    fireEvent.keyDown(setsInput, { key: 'Enter', isComposing: true });
    expect(onSave).not.toHaveBeenCalled();
    expect(queryByLabelText('Series objetivo de Press de banca')).not.toBeNull();

    fireEvent.keyDown(setsInput, { key: 'Enter', keyCode: 229 });
    expect(onSave).not.toHaveBeenCalled();
    expect(queryByLabelText('Series objetivo de Press de banca')).not.toBeNull();

    fireEvent.keyDown(setsInput, { key: 'Enter', isComposing: false });
    expect(onSave).toHaveBeenCalledWith('4', '10', undefined);
    expect(queryByLabelText('Series objetivo de Press de banca')).toBeNull();
  });

  it('DayDesktopOption mantiene role="option" libre de botones o inputs descendientes', () => {
    const exercise: ExStats = {
      name: 'Press de banca',
      day: 'Push',
      n: 2,
      sessions: [],
      maxWeight: 80,
      maxE1rm: 101.3,
      status: 'Subir carga',
      statusColor: 'emeraldGreen',
      prescription: '82,5 kg × 8',
    };

    const { getByRole } = render(
      <DayDesktopOption
        idx={0}
        exercise={exercise}
        selected={true}
        summary="80 kg × 8"
        routineRow={{ name: 'Press de banca', sets: 3, reps: 8 }}
        routineIdx={0}
        routineTotal={2}
        organizeMode={true}
        onSelect={() => {}}
        onKeyDown={() => {}}
        onUpdateTarget={() => {}}
        onMoveRow={() => {}}
        onDeleteRow={() => {}}
      />,
    );

    const option = getByRole('option');
    expect(option.querySelectorAll('button, input')).toHaveLength(0);
    expect(getByRole('button', { name: /Editar series y reps objetivo de Press de banca/ })).toBeTruthy();
    expect(getByRole('button', { name: /Quitar Press de banca/ })).toBeTruthy();
  });
});
