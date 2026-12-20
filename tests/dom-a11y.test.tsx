// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RangePicker } from '../src/components/common/RangePicker';
import { ToastBanner } from '../src/components/common/ToastBanner';
import { UserAvatar } from '../src/components/common/UserAvatar';
import { AppTourOverlay } from '../src/components/modals/AppTourOverlay';
import { WizardModal } from '../src/components/modals/WizardModal';
import { createWizardDraft } from '../src/store/wizardSelectors';
import { DataImportSection } from '../src/components/data/DataImportSection';
import { DayDesktopOption } from '../src/components/day/DayDesktopOption';
import { OnboardingHome } from '../src/components/home/OnboardingHome';
import { RoutineExerciseModal } from '../src/components/modals/RoutineExerciseModal';
import { VolumeMuscleModal } from '../src/components/modals/VolumeMuscleModal';
import { AiCoachPanel } from '../src/components/home/AiCoachPanel';
import { WorkoutSummaryModal } from '../src/components/modals/WorkoutSummaryModal';
import { AccountSyncSection } from '../src/components/settings/AccountSyncSection';
import { EmailAuthForm } from '../src/components/settings/EmailAuthForm';
import { ExerciseHistoryDrawer } from '../src/components/workout/ExerciseHistoryDrawer';
import { ExercisePickerSheet } from '../src/components/workout/ExercisePickerSheet';
import { SetRow } from '../src/components/workout/SetRow';
import { WorkoutSetsSection } from '../src/components/workout/WorkoutSetsSection';
import type { ExStats } from '../src/lib/analysis';
import { clearCustomAvatar, saveCustomAvatar } from '../src/lib/avatarStorage';
import { AppStoreProvider, type AppStoreValue } from '../src/store/appStore';
import { buildVolumeDetail } from '../src/store/volumeDetailSelectors';
import { VolumeView } from '../src/views/VolumeView';
import type { SetKind, SetRec } from '../src/types';
import { makeTestState } from './helpers/makeState';

afterEach(() => {
  cleanup();
  localStorage.clear();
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
    const closeBtn = getByRole('button', { name: 'Cerrar ficha' });
    expect(sibling.inert).toBe(true);

    await waitFor(() => {
      expect(document.activeElement).toBe(closeBtn);
    });

    // Shift+Tab desde el primer elemento envuelve al último dentro del diálogo
    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab desde el último elemento envuelve al primero (closeBtn)
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    window.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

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

    fireEvent.click(getByRole('menuitem', { name: /Serie normal \(S\)/ }));
    expect(queryByRole('menu')).toBeNull();

    const sTrigger = getByRole('button', { name: /Serie 1 \(S1\)/ });
    expect(sTrigger.textContent).toBe('S1');
    fireEvent.click(sTrigger);
    expect(getByRole('menu', { name: 'Tipo de serie' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(queryByRole('menu')).toBeNull();
  });

  it('RoutineExerciseModal permite configurar rango de reps, tipos W/S/F, añadir bajada ↳D debajo y guardar', () => {
    const onSave = vi.fn();
    const onMove = vi.fn();
    const onDelete = vi.fn();
    const onClose = vi.fn();
    const { getByRole, getByLabelText, getByText } = render(
      <RoutineExerciseModal
        day="Push"
        rowIdx={0}
        totalRows={2}
        exercise={{ name: 'Press de banca', sets: 2, reps: 8, restSec: 120 }}
        onSave={onSave}
        onMove={onMove}
        onDelete={onDelete}
        onClose={onClose}
      />,
    );

    fireEvent.click(getByRole('radio', { name: 'Rango' }));
    const minInp = getByLabelText('Repeticiones mínimas objetivo') as HTMLInputElement;
    const maxInp = getByLabelText('Repeticiones máximas objetivo') as HTMLInputElement;
    fireEvent.input(minInp, { target: { value: '8' } });
    fireEvent.input(maxInp, { target: { value: '12' } });

    fireEvent.click(getByRole('button', { name: /Añadir serie/ }));
    expect(getByText(/3 efectivas/)).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Serie 1: Efectiva \(S1\)/ }));
    fireEvent.click(getByRole('menuitem', { name: /Calentamiento \(W\)/ }));
    expect(getByText(/2 efectivas · 1 calent\./)).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Serie 3: Efectiva \(S2\)/ }));
    fireEvent.click(getByRole('menuitem', { name: /Al fallo \(F\)/ }));

    // Añadir dropset sobre F2 inserta una nueva subserie ↳D1 debajo sin sobrescribir F2
    fireEvent.click(getByRole('button', { name: /Serie 3: Al fallo \(F2\)/ }));
    fireEvent.click(getByRole('menuitem', { name: /\+ Serie descendente \(↳ D\)/ }));
    expect(getByText(/2 efectivas · 1 calent\. · 1 bajada/)).toBeTruthy();
    expect(getByRole('button', { name: /Serie 4: Dropset \(↳D1\)/ })).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Guardar/ }));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Press de banca',
      sets: 3,
      reps: 8,
      repsMax: 12,
      restSec: 120,
      setPlan: [{ kind: 'W' }, { kind: 'S' }, { kind: 'F' }, { kind: 'D' }],
    });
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
        onSelect={() => {}}
        onKeyDown={() => {}}
        onEditRoutineEx={() => {}}
      />,
    );

    const option = getByRole('option');
    expect(option.querySelectorAll('button, input')).toHaveLength(0);
    expect(getByRole('button', { name: /Editar Press de banca en la rutina/ })).toBeTruthy();
  });

  it('ToastBanner apila múltiples notificaciones y mantiene accesible el botón Deshacer', () => {
    const onUndo = vi.fn();
    const { getByText, getByRole } = render(
      <ToastBanner
        toasts={[
          { id: 1, message: 'Serie eliminada.', action: { label: 'Deshacer', onAction: onUndo } },
          { id: 2, message: 'Cambios sincronizados en la nube.' },
        ]}
      />,
    );

    expect(getByText('Serie eliminada.')).toBeTruthy();
    expect(getByText('Cambios sincronizados en la nube.')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Deshacer' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('AiCoachPanel muestra skeleton inicial y conserva el informe previo visible al regenerar', () => {
    const baseUser = {
      uid: 'u1',
      email: 'a@b.com',
      displayName: 'Atleta',
      photoURL: null,
      emailVerified: true,
    };
    const stateEmpty = makeTestState({
      user: baseUser,
      busy: 'ai',
      aiJob: { id: 'j1', status: 'running', tone: 'technical', payload: {} as never, createdAt: 1, updatedAt: 1, attempts: 1 },
    });
    const first = render(<AiCoachPanel state={stateEmpty} tone="technical" />);
    expect(first.getByRole('status').textContent).toContain('Generando informe…');
    expect(first.container.querySelector('.animate-pulse')).not.toBeNull();
    cleanup();

    const stateWithReport = makeTestState({
      user: baseUser,
      busy: 'ai',
      aiJob: { id: 'j2', status: 'running', tone: 'technical', payload: {} as never, createdAt: 1, updatedAt: 1, attempts: 1 },
    });
    stateWithReport.settings.ai = {
      date: '2026-11-28',
      tone: 'technical',
      summary: 'Resumen previo completamente legible',
      overview: {
        overallStatus: 'Progresión sólida',
        highlights: ['Subida limpia en empuje'],
        sections: [{ title: 'Fuerza', verdict: 'good', text: 'Detalle previo conservado' }],
      },
      byExercise: {},
    };

    const second = render(<AiCoachPanel state={stateWithReport} tone="technical" />);
    expect(second.getByRole('status').textContent).toContain('Puedes seguir leyendo el informe anterior');
    expect(second.getByText('Progresión sólida')).toBeTruthy();
    expect(second.getByText('Resumen previo completamente legible')).toBeTruthy();
    expect(second.getByText('Subida limpia en empuje')).toBeTruthy();
  });

  it('DataImportSection muestra skeleton de Samsung Health mientras procesa el ZIP y se limpia al finalizar', async () => {
    let resolveImport!: () => void;
    const onImportFiles = vi.fn(
      () => new Promise<void>((resolve) => {
        resolveImport = resolve;
      }),
    );

    const { container, getByRole, queryByRole } = render(
      <DataImportSection
        onImportFiles={onImportFiles}
        onGoBody={() => {}}
        onDownloadTemplate={() => {}}
        onExportBackup={async () => {}}
        onExportStrengthCsv={() => {}}
      />,
    );

    const fileInput = container.querySelector('input[accept=".zip,.csv"]') as HTMLInputElement;
    const fakeFile = new File(['zip'], 'samsung.zip', { type: 'application/zip' });
    Object.defineProperty(fileInput, 'files', { value: [fakeFile], configurable: true });
    fireEvent.change(fileInput);

    expect(getByRole('status').textContent).toContain('Leyendo y descomprimiendo Samsung Health');
    expect(container.textContent).toContain('Procesando ZIP…');
    expect(fileInput.disabled).toBe(true);

    resolveImport();
    await waitFor(() => {
      expect(queryByRole('status')).toBeNull();
      expect(fileInput.disabled).toBe(false);
    });
  });

  it('AppTourOverlay renderiza máscara SVG redondeada, velo suave 0.45 y anillo sin transition-all', async () => {
    const target = document.createElement('section');
    target.setAttribute('data-tour', 'home-main');
    target.getBoundingClientRect = () =>
      ({
        top: 80,
        left: 24,
        right: 360,
        bottom: 240,
        width: 336,
        height: 160,
        x: 24,
        y: 80,
        toJSON: () => ({}),
      }) as DOMRect;
    document.body.appendChild(target);

    try {
      const { container } = render(
        <AppTourOverlay stepIdx={0} onPrev={() => {}} onNext={() => {}} onSkip={() => {}} />,
      );

      await waitFor(() => {
        const mask = container.querySelector('svg mask#tour-spotlight-mask');
        expect(mask).not.toBeNull();
        const cutout = mask?.querySelector('rect[fill="black"]');
        expect(cutout?.getAttribute('rx')).toBe('16');
        expect(cutout?.getAttribute('ry')).toBe('16');
        const backdrop = container.querySelector('svg rect[mask="url(#tour-spotlight-mask)"]');
        expect(backdrop?.getAttribute('fill')).toBe('rgba(0, 0, 0, 0.45)');
        const ring = container.querySelector('.pointer-events-none');
        expect(ring?.className).not.toContain('transition-all');
        expect(container.innerHTML).not.toContain('bg-black/75');
      });
    } finally {
      target.remove();
    }
  });

  it('WizardModal se cierra al hacer clic fuera en el backdrop', () => {
    const onSkip = vi.fn();
    const state = makeTestState();
    const { container } = render(
      <WizardModal
        draft={createWizardDraft(state)}
        onPatch={() => {}}
        onBack={() => {}}
        onSubmitStep={() => {}}
        onSkip={onSkip}
      />,
    );

    const backdrop = container.querySelector('#wizard-modal > [aria-hidden="true"]') as HTMLElement;
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('ExercisePickerSheet filtra por músculo y abre ficha desde (i); ExerciseHistoryDrawer cambia entre Resumen, Historial y Notas', () => {
    const state = makeTestState();
    const onInspect = vi.fn();
    const onPick = vi.fn();
    const { getByRole, queryByRole } = render(
      <ExercisePickerSheet
        mode="add"
        available={['Press de banca', 'Sentadilla', 'Remo con barra']}
        quickSuggestions={[]}
        settings={state.settings}
        query=""
        onQueryChange={() => {}}
        onPick={onPick}
        onInspect={onInspect}
        onClose={() => {}}
      />,
    );

    fireEvent.click(getByRole('button', { name: 'Pecho' }));
    expect(queryByRole('gridcell', { name: /^Press de banca/ })).not.toBeNull();
    expect(queryByRole('gridcell', { name: /^Sentadilla/ })).toBeNull();

    fireEvent.click(getByRole('gridcell', { name: 'Ver ficha de Press de banca' }));
    expect(onInspect).toHaveBeenCalledWith('Press de banca');

    const sampleHist: ExStats = {
      name: 'Press de banca',
      day: 'Push',
      n: 1,
      sessions: [{ date: '2026-11-20', sets: [{ w: 80, r: 8 }], top: 80, repsAtTop: 8, volume: 640, e1rm: 101.3, note: 'Controlado' }],
      maxWeight: 80,
      maxE1rm: 101.3,
      status: 'Mantener',
      statusColor: 'electricBlue',
      prescription: '80 kg × 8',
    };
    const onAction = vi.fn();
    const { getByText } = render(
      <ExerciseHistoryDrawer
        open
        exName="Press de banca"
        hist={sampleHist}
        settings={state.settings}
        fixedNote="Agarre medio"
        actionLabel="Añadir Press de banca"
        onAction={onAction}
        onClose={() => {}}
      />,
    );
    // Mientras ExerciseHistoryDrawer está abierto, Escape NO cierra ExercisePickerSheet por debajo
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(getByText('Récords personales')).not.toBeNull();

    fireEvent.click(getByRole('tab', { name: 'Historial' }));
    expect(getByText('Nota: Controlado')).not.toBeNull();
    fireEvent.click(getByRole('tab', { name: 'Notas' }));
    expect(getByText('Agarre medio')).not.toBeNull();
    fireEvent.click(getByRole('button', { name: 'Añadir Press de banca' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('SetRow muestra referencia Ant. y encadena Enter de Peso a Reps y de Reps a marcar hecha', () => {
    const onToggleDone = vi.fn();
    const { getByLabelText, getByRole, getByText } = render(
      <SetRow
        setIndex={0}
        tagLabel="S1"
        nextDropNum={1}
        canDelete={false}
        set={{ w: 80, r: 8, done: false }}
        prevSet={{ w: 77.5, r: 8 }}
        targetRestSec={90}
        showDetails={false}
        onStepWeight={() => {}}
        onWeightChange={() => {}}
        onStepReps={() => {}}
        onRepsChange={() => {}}
        onToggleDone={onToggleDone}
        onRirChange={() => {}}
        onRestChange={() => {}}
        onSelectKind={() => {}}
        onAddDrop={() => {}}
        onRemoveDrop={() => {}}
      />,
    );

    expect(getByText('Ant. 77,5×8')).not.toBeNull();
    expect(getByRole('button', { name: /Serie 1/ }).closest('.opacity-85')).toBeNull();
    const wInp = getByLabelText('Peso kg serie 1') as HTMLInputElement;
    const rInp = getByLabelText('Repeticiones serie 1') as HTMLInputElement;
    wInp.focus();
    fireEvent.keyDown(wInp, { key: 'Enter' });
    expect(document.activeElement).toBe(rInp);
    fireEvent.keyDown(rInp, { key: 'Enter' });
    expect(onToggleDone).toHaveBeenCalledTimes(1);
  });

  it('WorkoutSummaryModal guarda nota de sensaciones', () => {
    const onSaveSessionNote = vi.fn();
    const onClose = vi.fn();
    const { container, getByLabelText, getByRole } = render(
      <WorkoutSummaryModal
        summary={{
          sessionId: 'manual-2026-12-09-push',
          day: 'Push',
          durationMin: 45,
          exercises: 4,
          sets: 12,
          tonnageKg: 4200,
          prNames: [],
        }}
        onSaveSessionNote={onSaveSessionNote}
        onClose={onClose}
      />,
    );

    fireEvent.input(getByLabelText('Nota de sensaciones (opcional)'), { target: { value: 'Muy buenas sensaciones' } });
    const summaryBackdrop = container.querySelector('#workout-summary-modal > [aria-hidden="true"]') as HTMLElement;
    fireEvent.click(summaryBackdrop);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(getByRole('button', { name: 'Guardar y continuar' }));
    expect(onSaveSessionNote).toHaveBeenCalledWith('manual-2026-12-09-push', 'Muy buenas sensaciones');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('UserAvatar muestra photoURL de Google, cae a inicial si falla y prioriza avatar personalizado', async () => {
    const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const { container, getByRole, queryByRole } = render(
      <UserAvatar
        uid="u-avatar"
        displayName="Victor Blasco"
        email="victor@example.com"
        photoURL="https://lh3.googleusercontent.com/a/photo"
      />,
    );

    const img = getByRole('img', { name: 'Avatar de Victor Blasco' }) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://lh3.googleusercontent.com/a/photo');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');

    fireEvent.error(img);
    await waitFor(() => {
      expect(queryByRole('img')).toBeNull();
      expect(container.textContent).toContain('V');
    });

    saveCustomAvatar('u-avatar', sampleDataUrl);
    await waitFor(() => {
      const customImg = getByRole('img', { name: 'Avatar de Victor Blasco' }) as HTMLImageElement;
      expect(customImg.getAttribute('src')).toBe(sampleDataUrl);
    });

    clearCustomAvatar('u-avatar');
    await waitFor(() => {
      expect(queryByRole('img')).toBeNull();
      expect(container.textContent).toContain('V');
    });
  });

  it('AccountSyncSection permite subir o quitar foto cuando falta o falla la de Google', async () => {
    const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const stateWithGoogle = makeTestState({
      user: {
        uid: 'u-sync-1',
        displayName: 'Victor Blasco',
        email: 'victor@example.com',
        photoURL: 'https://lh3.googleusercontent.com/a/photo',
        emailVerified: true,
      },
    });

    const { getByRole, queryByRole, rerender } = render(
      <AccountSyncSection state={stateWithGoogle} onSync={() => {}} onLogout={() => {}} />,
    );

    expect(queryByRole('button', { name: /Subir foto/ })).toBeNull();

    fireEvent.error(getByRole('img', { name: 'Avatar de Victor Blasco' }));
    await waitFor(() => {
      expect(getByRole('button', { name: /Subir foto/ })).not.toBeNull();
    });

    saveCustomAvatar('u-sync-1', sampleDataUrl);
    await waitFor(() => {
      expect(getByRole('button', { name: /Cambiar foto/ })).not.toBeNull();
      expect(getByRole('button', { name: /Quitar foto/ })).not.toBeNull();
    });

    fireEvent.click(getByRole('button', { name: /Quitar foto/ }));
    await waitFor(() => {
      expect(queryByRole('button', { name: /Quitar foto/ })).toBeNull();
    });

    const stateWithoutPhoto = makeTestState({
      user: {
        uid: 'u-sync-2',
        displayName: 'Ana',
        email: 'ana@example.com',
        photoURL: null,
        emailVerified: true,
      },
    });
    rerender(<AccountSyncSection state={stateWithoutPhoto} onSync={() => {}} onLogout={() => {}} />);
    expect(getByRole('button', { name: /Subir foto/ })).not.toBeNull();
  });

  it('WorkoutSetsSection confirma Nota de hoy con Guardar o Enter, pliega el campo y muestra feedback', async () => {
    function NoteHarness() {
      const [note, setNote] = useState('');
      // Simula saveOnly sin re-render hasta finalize=true (igual que workoutSetInputs.updateNote)
      return (
        <WorkoutSetsSection
          exName="Press de banca"
          sets={[{ w: 80, r: 8, done: false }]}
          note={note}
          loadType="external"
          targetRestSec={90}
          onStepWeight={() => {}}
          onWeightChange={() => {}}
          onStepReps={() => {}}
          onRepsChange={() => {}}
          onToggleDone={() => {}}
          onRirChange={() => {}}
          onRestChange={() => {}}
          onSelectKind={() => {}}
          onAddDrop={() => {}}
          onRemoveSet={() => {}}
          onAddSet={() => {}}
          onUpdateNote={(val, finalize) => {
            if (finalize) setNote(val);
          }}
        />
      );
    }

    const { getByLabelText, getByRole } = render(<NoteHarness />);
    const toggleBtn = getByRole('button', { name: '+ Nota de hoy' });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    const input = getByLabelText('Nota para Press de banca') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '  Subir 2,5 kg la próxima  ' } });
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(getByRole('status').textContent).toContain('Nota guardada');
    });
    const savedBtn = getByRole('button', { name: 'Nota de hoy' });
    expect(savedBtn.getAttribute('aria-expanded')).toBe('false');

    // Reabrir y confirmar también con Enter
    fireEvent.click(savedBtn);
    expect(savedBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(getByLabelText('Nota para Press de banca'), { key: 'Enter' });

    await waitFor(() => {
      expect(savedBtn.getAttribute('aria-expanded')).toBe('false');
      expect(getByRole('status').textContent).toContain('Nota guardada');
    });
  });

  it('RangePicker abre el popover móvil, selecciona un rango y cierra con Escape devolviendo el foco', async () => {
    function RangeHarness() {
      const [range, setRange] = useState<'1M' | '3M' | '6M' | '1A' | 'Todo' | 'Custom'>('1M');
      return <RangePicker active={range} onSelectRange={setRange} />;
    }

    const { getByRole, queryByRole } = render(<RangeHarness />);
    const trigger = getByRole('button', { name: 'Filtro temporal' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent).toContain('1M');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(getByRole('listbox', { name: 'Filtro temporal' })).not.toBeNull();

    fireEvent.click(getByRole('option', { name: '3 meses (3M)' }));
    await waitFor(() => {
      expect(queryByRole('listbox', { name: 'Filtro temporal' })).toBeNull();
      expect(trigger.textContent).toContain('3M');
      expect(document.activeElement).toBe(trigger);
    });

    fireEvent.click(trigger);
    expect(getByRole('listbox', { name: 'Filtro temporal' })).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(queryByRole('listbox', { name: 'Filtro temporal' })).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
  });

  it('VolumeView abre el desglose semanal al pulsar un número y VolumeMuscleModal enlaza sesiones, Constancia y Escape', async () => {
    const state = makeTestState({
      tab: 'volume',
      ranges: { volume: 'Custom' },
      customRanges: { volume: { from: '2026-11-23', to: '2026-11-29' } },
      strength: [
        {
          id: 'vm-1',
          sessionId: 'sess-vol-1',
          ts: Date.parse('2026-11-24T10:00:00Z'),
          date: '2026-11-24',
          ref: 'name:Press de banca',
          day: 'Push',
          sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }],
        },
      ],
    });
    const openVolumeDetail = vi.fn();
    const storeMock = {
      state,
      lastRoutine: 'Push',
      lastAnalytics: 'volume',
      unsynced: false,
      swUpdatePending: false,
      setTab: () => {},
      cloudLogin: () => {},
      enterDemoMode: () => {},
      exitDemoMode: () => {},
      resolveConfirm: () => {},
      closeModal: () => {},
      saveNoteModal: async () => {},
      saveSessionNote: async () => {},
      closeWorkoutSummary: () => {},
      dismissSwUpdate: () => {},
      reloadSwUpdate: () => {},
      openFixedNote: () => {},
      openSessionDetail: () => {},
      live: {},
      log: {},
      plan: {},
      wizard: {},
      tour: {},
      analytics: { openVolumeDetail, openSessionsFromVolume: () => {}, selectMuscle: () => {} },
      dataSync: {},
    } as unknown as AppStoreValue;

    const { getByRole } = render(
      <AppStoreProvider value={storeMock}>
        <VolumeView state={state} />
      </AppStoreProvider>,
    );
    fireEvent.click(getByRole('button', { name: /Pecho, semana del 23\/11: 2 series efectivas/ }));
    expect(openVolumeDetail).toHaveBeenCalledWith('Pecho', '2026-11-23');
    cleanup();

    const detail = buildVolumeDetail(state, 'Pecho', '2026-11-23');
    const onInspectSession = vi.fn();
    const onOpenWeekSessions = vi.fn();
    const onClose = vi.fn();
    const modal = render(
      <VolumeMuscleModal
        detail={detail}
        onInspectSession={onInspectSession}
        onOpenWeekSessions={onOpenWeekSessions}
        onClose={onClose}
      />,
    );

    const dialog = modal.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('volumeDetailTitle');

    fireEvent.click(modal.getByRole('button', { name: /Ver detalle de la sesión Push del 24\/11\/2026/ }));
    expect(onInspectSession).toHaveBeenCalledWith('sess-vol-1');

    fireEvent.click(modal.getByRole('button', { name: 'Ver semana en Constancia →' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenWeekSessions).toHaveBeenCalledWith('2026-11-23');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
