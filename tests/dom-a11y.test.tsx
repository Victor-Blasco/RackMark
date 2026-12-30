// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChartCanvas } from '../src/components/common/ChartCanvas';
import { Collapsible } from '../src/components/common/Collapsible';
import { RangePicker } from '../src/components/common/RangePicker';
import { StepperInput } from '../src/components/common/StepperInput';
import { SwipeRevealRow } from '../src/components/common/SwipeRevealRow';
import { ToastBanner } from '../src/components/common/ToastBanner';
import { UserAvatar } from '../src/components/common/UserAvatar';
import { ViewSkeleton } from '../src/components/common/ViewSkeleton';
import { MobileChromeLayout } from '../src/components/layout/MobileChromeLayout';
import { MobileBottomNav } from '../src/components/layout/MobileNav';
import { MobileTrainPill } from '../src/components/layout/RestTimerPill';
import { SyncStatusBadge } from '../src/components/layout/SyncStatusBadge';
import { AddRoutineExerciseModal } from '../src/components/modals/AddRoutineExerciseModal';
import { ConfirmModal } from '../src/components/modals/ConfirmModal';
import { ModalHost } from '../src/components/modals/ModalHost';
import { WizardModal } from '../src/components/modals/WizardModal';
import { createWizardDraft } from '../src/store/wizardSelectors';
import { DataImportSection } from '../src/components/data/DataImportSection';
import { DayDesktopOption } from '../src/components/day/DayDesktopOption';
import { DayMobileAccordion } from '../src/components/day/DayMobileAccordion';
import { RoutineExerciseModal } from '../src/components/modals/RoutineExerciseModal';
import { RoutineModal } from '../src/components/modals/RoutineModal';
import { VolumeMuscleModal } from '../src/components/modals/VolumeMuscleModal';
import { AiCoachPanel } from '../src/components/home/AiCoachPanel';
import { WorkoutSummaryModal } from '../src/components/modals/WorkoutSummaryModal';
import { AccountSyncSection } from '../src/components/settings/AccountSyncSection';
import { EmailAuthForm } from '../src/components/settings/EmailAuthForm';
import { ExerciseHistoryDrawer } from '../src/components/workout/ExerciseHistoryDrawer';
import { ExercisePickerSheet } from '../src/components/workout/ExercisePickerSheet';
import { LiveHeader } from '../src/components/workout/LiveHeader';
import { RestTimerBar } from '../src/components/workout/RestTimerBar';
import { SetRow } from '../src/components/workout/SetRow';
import { WorkoutSetsSection } from '../src/components/workout/WorkoutSetsSection';
import { analyze, type ExStats } from '../src/lib/analysis';
import { clearCustomAvatar, saveCustomAvatar } from '../src/ui/avatarStorage';
import { sanitizeSettings } from '../src/lib/db';
import { AppStoreProvider, type AppStoreValue } from '../src/store/appStore';
import type { SyncStatus } from '../src/store/navigation';
import { buildVolumeDetail } from '../src/store/volumeDetailSelectors';
import { mergeExerciseWeightStep } from '../src/store/weightStepStorage';
import { CalcView } from '../src/views/CalcView';
import { DayRoutineView } from '../src/views/DayRoutineView';
import { HomeView } from '../src/views/HomeView';
import { SettingsView } from '../src/views/SettingsView';
import { VolumeView } from '../src/views/VolumeView';
import type { SetKind, SetRec } from '../src/types';
import { todayIso, type State } from '../src/ui/shared';
import { makeTestState } from './helpers/makeState';

function makeTestStore(state: State, overrides: Partial<AppStoreValue> = {}): AppStoreValue {
  const noop = () => {};
  const noopAsync = async () => {};
  const proxy = <T extends object>() => new Proxy({} as T, { get: () => noopAsync });
  return {
    state,
    lastRoutine: 'Push',
    lastAnalytics: 'body',
    unsynced: false,
    swUpdatePending: false,
    setTab: noop,
    cloudLogin: noop,
    enterDemoMode: noop,
    exitDemoMode: noop,
    resolveConfirm: noop,
    closeModal: noop,
    saveNoteModal: noopAsync,
    saveSessionNote: noopAsync,
    closeWorkoutSummary: noop,
    dismissToast: noop,
    dismissSwUpdate: noop,
    reloadSwUpdate: noop,
    openFixedNote: noop,
    openSessionDetail: noop,
    adoptRemoteWear: noop,
    live: proxy(),
    log: proxy(),
    plan: proxy(),
    wizard: proxy(),
    tour: proxy(),
    analytics: proxy(),
    dataSync: proxy(),
    ...overrides,
  };
}

function expectContinuousHeadings(container: Element): void {
  const levels = [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((el) => Number(el.tagName[1]));
  expect(levels.length).toBeGreaterThan(0);
  for (let i = 1; i < levels.length; i += 1) {
    expect(levels[i], `Salto de h${levels[i - 1]} a h${levels[i]}`).toBeLessThanOrEqual(levels[i - 1] + 1);
  }
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('DOM & A11y interactions (happy-dom)', () => {
  it('ExerciseHistoryDrawer usa <dialog> nativo con showModal, autofocus, cancel y light dismiss seguro', async () => {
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

    const origShowModal = HTMLDialogElement.prototype.showModal;
    const origClose = HTMLDialogElement.prototype.close;
    const showModalSpy = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    const closeSpy = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    HTMLDialogElement.prototype.showModal = showModalSpy;
    HTMLDialogElement.prototype.close = closeSpy;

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

    try {
      const { getByRole, getByText, container } = render(<Harness />);
      const trigger = getByRole('button', { name: 'Abrir historial' });
      fireEvent.click(trigger);

      await waitFor(() => {
        expect(showModalSpy).toHaveBeenCalledTimes(1);
      });
      const dialog = container.querySelector('dialog') as HTMLDialogElement;
      expect(dialog).not.toBeNull();
      expect(dialog.open).toBe(true);
      expect(dialog.getAttribute('role')).toBeNull();
      expect(dialog.getAttribute('aria-modal')).toBeNull();
      expect(dialog.getAttribute('aria-labelledby')).toBe('exerciseHistoryTitle');

      const closeBtn = getByRole('button', { name: 'Cerrar ficha' });
      expect(closeBtn.hasAttribute('autofocus')).toBe(true);

      // Clic dentro del sheet NO cierra
      fireEvent.pointerDown(getByText('Récords personales'));
      fireEvent.click(getByText('Récords personales'));
      expect(dialog.open).toBe(true);

      // Evento cancel (Escape / gesto atrás nativo) se cancela y dispara cierre controlado
      const cancelEv = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(cancelEv);
      expect(cancelEv.defaultPrevented).toBe(true);
      await waitFor(() => {
        expect(closeSpy).toHaveBeenCalled();
        expect(container.querySelector('dialog')).toBeNull();
      });

      // Reabrir y probar light dismiss al pulsar el fondo fuera del sheet
      fireEvent.click(trigger);
      const reopened = await waitFor(() => {
        const d = container.querySelector('dialog') as HTMLDialogElement | null;
        expect(d?.open).toBe(true);
        return d!;
      });
      fireEvent.pointerDown(reopened);
      fireEvent.click(reopened);
      await waitFor(() => {
        expect(container.querySelector('dialog')).toBeNull();
      });
    } finally {
      HTMLDialogElement.prototype.showModal = origShowModal;
      HTMLDialogElement.prototype.close = origClose;
    }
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

  it('RoutineExerciseModal añade series de calentamiento al principio, las numera W1/W2 y guarda el setPlan ordenado', () => {
    const onSave = vi.fn();
    const { getByRole, getByText } = render(
      <RoutineExerciseModal
        day="Push"
        rowIdx={0}
        totalRows={1}
        exercise={{ name: 'Press de banca', sets: 2, reps: 8 }}
        onSave={onSave}
        onMove={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const addWarmupBtn = getByRole('button', { name: 'Calentamiento' });
    fireEvent.click(addWarmupBtn);
    expect(getByText(/2 efectivas · 1 calent\./)).toBeTruthy();
    expect(getByRole('button', { name: /Serie 1: Calentam\. \(W\)/ })).toBeTruthy();

    fireEvent.click(addWarmupBtn);
    expect(getByText(/2 efectivas · 2 calent\./)).toBeTruthy();
    expect(getByRole('button', { name: /Serie 1: Calentam\. \(W1\)/ })).toBeTruthy();
    expect(getByRole('button', { name: /Serie 2: Calentam\. \(W2\)/ })).toBeTruthy();
    expect(getByRole('button', { name: /Serie 3: Efectiva \(S1\)/ })).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Guardar/ }));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Press de banca',
      sets: 2,
      reps: 8,
      setPlan: [{ kind: 'W' }, { kind: 'W' }, { kind: 'S' }, { kind: 'S' }],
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
    expect(
      second.getAllByRole('status').some((el) => el.textContent?.includes('Puedes seguir leyendo el informe anterior')),
    ).toBe(true);
    expect(second.getByText('Progresión sólida')).toBeTruthy();
    expect(second.getByText('Resumen previo completamente legible')).toBeTruthy();
    expect(second.getByText('Subida limpia en empuje')).toBeTruthy();
  });

  it('AiCoachPanel muestra el microaviso orientativo solo antes de generar por primera vez', () => {
    localStorage.removeItem('rackmark_ai_disclaimer_seen');
    const onGenerate = vi.fn();
    const state = makeTestState({
      user: {
        uid: 'u1',
        email: 'a@b.com',
        displayName: 'Atleta',
        photoURL: null,
        emailVerified: true,
      },
    });

    const first = render(<AiCoachPanel state={state} tone="simple" onGenerate={onGenerate} />);
    expect(first.getByText(/el análisis es orientativo/i)).toBeTruthy();

    fireEvent.click(first.getByRole('button', { name: /Generar análisis IA/i }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(first.queryByText(/el análisis es orientativo/i)).toBeNull();
    cleanup();

    const second = render(<AiCoachPanel state={state} tone="simple" onGenerate={onGenerate} />);
    expect(second.queryByText(/el análisis es orientativo/i)).toBeNull();
    localStorage.removeItem('rackmark_ai_disclaimer_seen');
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

  it('WizardModal se cierra con Escape o clic fuera y permanece abierto al pulsar dentro', () => {
    const onSkip = vi.fn();
    const state = makeTestState();
    const { getByRole, getByText } = render(
      <WizardModal
        draft={createWizardDraft(state)}
        onPatch={() => {}}
        onBack={() => {}}
        onSubmitStep={() => {}}
        onSkip={onSkip}
      />,
    );

    const dialog = getByRole('dialog');
    fireEvent.click(getByText('Objetivo y disponibilidad'));
    expect(onSkip).not.toHaveBeenCalled();

    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onSkip).toHaveBeenCalledTimes(1);

    const cancelEvent = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(onSkip).toHaveBeenCalledTimes(2);
  });

  it('WizardModal paso 2 muestra vista previa real de ejercicios por día y permite cambiar de día', () => {
    const state = makeTestState();
    const draft = { ...createWizardDraft(state), step: 2 as const, templateKey: 'upperLower' };
    const { getByRole, getByText } = render(
      <WizardModal
        draft={draft}
        onPatch={() => {}}
        onBack={() => {}}
        onSubmitStep={() => {}}
        onSkip={() => {}}
      />,
    );

    expect(getByText('Vista previa de ejercicios')).not.toBeNull();
    expect(getByRole('list', { name: 'Ejercicios de Torso A' })).not.toBeNull();
    fireEvent.click(getByRole('button', { name: /^Pierna A/ }));
    expect(getByRole('list', { name: 'Ejercicios de Pierna A' })).not.toBeNull();
  });

  it('HomeView en onboarding configurado ofrece botón directo para empezar la primera rutina', () => {
    const startWorkout = vi.fn();
    const state = makeTestState({
      settings: sanitizeSettings({
        onboardingCompleted: true,
        profile: { goal: 'bulk', daysPerWeek: 3 },
        routines: {
          Push: [{ name: 'Press de banca', sets: 3, reps: 8 }],
          Pull: [{ name: 'Jalón al pecho', sets: 3, reps: 10 }],
        },
      }),
    });
    const store = makeTestStore(state, {
      plan: new Proxy({} as AppStoreValue['plan'], {
        get: (_t, prop) => (prop === 'startWorkout' ? startWorkout : () => {}),
      }),
    });
    const { getByRole } = render(
      <AppStoreProvider value={store}>
        <HomeView state={state} />
      </AppStoreProvider>,
    );

    fireEvent.click(getByRole('button', { name: 'Empezar Push ahora' }));
    expect(startWorkout).toHaveBeenCalledWith('Push');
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
    const { getAllByText, getByText, queryByText } = render(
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
    expect(getAllByText('Mayor peso').length).toBeGreaterThanOrEqual(2);
    expect(getByText('Mejor 1RM estimado')).not.toBeNull();
    expect(getByText('Mejor volumen en sesión')).not.toBeNull();
    expect(queryByText('Mejor 5+ reps')).toBeNull();
    expect(queryByText('Mejor 8+ reps')).toBeNull();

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
    expect(getByRole('button', { name: 'Marcar serie 1' }).getAttribute('aria-pressed')).toBe('false');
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
    const { getByLabelText, getByRole } = render(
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
    const dialog = getByRole('dialog');
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(getByRole('button', { name: 'Guardar y continuar' }));
    expect(onSaveSessionNote).toHaveBeenCalledWith('manual-2026-12-09-push', 'Muy buenas sensaciones');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('WorkoutSummaryModal sin durationMin muestra la fecha y guarda nota de sensaciones', () => {
    const onSaveSessionNote = vi.fn();
    const onClose = vi.fn();
    const { container, getByLabelText, getByRole } = render(
      <WorkoutSummaryModal
        summary={{
          sessionId: 'manual-2026-12-09-push',
          date: '2026-12-09',
          day: 'Push',
          exercises: 3,
          sets: 9,
          tonnageKg: 3100,
          prNames: [],
        }}
        onSaveSessionNote={onSaveSessionNote}
        onClose={onClose}
      />,
    );

    const headerText = container.querySelector('#workoutSummaryTitle')?.parentElement?.textContent ?? '';
    expect(headerText).toContain('Push');
    expect(headerText).toContain('09/12/2026');
    expect(headerText).not.toContain('min');

    fireEvent.input(getByLabelText('Nota de sensaciones (opcional)'), { target: { value: 'Registro manual sólido' } });
    fireEvent.click(getByRole('button', { name: 'Guardar y continuar' }));
    expect(onSaveSessionNote).toHaveBeenCalledWith('manual-2026-12-09-push', 'Registro manual sólido');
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

    const { getByLabelText, getByRole, queryByRole } = render(<NoteHarness />);
    const toggleBtn = getByRole('button', { name: '+ Nota de hoy' });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    // Sin cambios respecto a la nota guardada, no aparece el botón Guardar
    expect(queryByRole('button', { name: 'Guardar' })).toBeNull();

    const input = getByLabelText('Nota para Press de banca') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '  Subir 2,5 kg la próxima  ' } });
    fireEvent.click(getByRole('button', { name: 'Guardar' }));

    await waitFor(() => {
      expect(getByRole('status').textContent).toContain('Nota guardada');
    });
    const savedBtn = getByRole('button', { name: 'Nota de hoy' });
    expect(savedBtn.getAttribute('aria-expanded')).toBe('false');

    // Reabrir sin editar: tampoco debe mostrar Guardar; Enter sigue confirmando
    fireEvent.click(savedBtn);
    expect(savedBtn.getAttribute('aria-expanded')).toBe('true');
    expect(queryByRole('button', { name: 'Guardar' })).toBeNull();
    fireEvent.input(getByLabelText('Nota para Press de banca'), { target: { value: 'Otro ajuste' } });
    expect(queryByRole('button', { name: 'Guardar' })).not.toBeNull();
    fireEvent.input(getByLabelText('Nota para Press de banca'), { target: { value: 'Subir 2,5 kg la próxima' } });
    expect(queryByRole('button', { name: 'Guardar' })).toBeNull();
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
    const trigger = getByRole('button', { name: /Filtro temporal/i });
    expect(trigger.getAttribute('aria-label')).toContain('1M');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent).toContain('1M');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(getByRole('listbox', { name: 'Filtro temporal' })).not.toBeNull();

    fireEvent.click(getByRole('option', { name: '3 meses (3M)' }));
    await waitFor(() => {
      expect(queryByRole('listbox', { name: 'Filtro temporal' })).toBeNull();
      expect(trigger.textContent).toContain('3M');
      expect(trigger.getAttribute('aria-label')).toContain('3M');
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
    const storeMock = makeTestStore(state, {
      lastAnalytics: 'volume',
      analytics: {
        ...makeTestStore(state).analytics,
        openVolumeDetail,
        openSessionsFromVolume: () => {},
        selectMuscle: () => {},
      },
    });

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
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog.getAttribute('aria-modal')).toBeNull();
    expect(dialog.getAttribute('aria-labelledby')).toBe('volumeDetailTitle');

    fireEvent.click(modal.getByRole('button', { name: /Ver detalle de la sesión Push del 24\/11\/2026/ }));
    expect(onInspectSession).toHaveBeenCalledWith('sess-vol-1');

    fireEvent.click(modal.getByRole('button', { name: 'Ver semana en Constancia →' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenWeekSessions).toHaveBeenCalledWith('2026-11-23');

    const cancelEvent = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('AddRoutineExerciseModal y ExercisePickerSheet evitan autofoco de input en pointer:coarse y lo mantienen en escritorio', async () => {
    const origMatchMedia = window.matchMedia;
    const setCoarse = (coarse: boolean) => {
      window.matchMedia = vi.fn((query: string) => ({
        matches: query.includes('pointer: coarse') ? coarse : false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia;
    };

    try {
      const state = makeTestState();
      const onClose = vi.fn();

      // Móvil / táctil: no enfoca #planExSearch, el foco va al diálogo y Escape cierra
      setCoarse(true);
      const mobileModal = render(
        <AddRoutineExerciseModal
          state={state}
          routine="Push"
          onAdd={() => {}}
          onClose={onClose}
        />,
      );
      const mobDialog = mobileModal.getByRole('dialog');
      const mobSearch = mobileModal.container.querySelector('#planExSearch') as HTMLInputElement;
      await waitFor(() => {
        expect(document.activeElement).toBe(mobDialog);
      });
      expect(document.activeElement).not.toBe(mobSearch);
      const mobCancel = new Event('cancel', { cancelable: true });
      mobDialog.dispatchEvent(mobCancel);
      expect(mobCancel.defaultPrevented).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(1);
      cleanup();

      // Escritorio: sí enfoca #planExSearch
      setCoarse(false);
      const deskModal = render(
        <AddRoutineExerciseModal
          state={state}
          routine="Push"
          onAdd={() => {}}
          onClose={() => {}}
        />,
      );
      const deskSearch = deskModal.container.querySelector('#planExSearch') as HTMLInputElement;
      await waitFor(() => {
        expect(document.activeElement).toBe(deskSearch);
      });
      cleanup();

      // ExercisePickerSheet en táctil vs escritorio
      setCoarse(true);
      const mobSheet = render(
        <ExercisePickerSheet
          mode="add"
          available={['Press de banca', 'Sentadilla']}
          quickSuggestions={[]}
          query=""
          onQueryChange={() => {}}
          onPick={() => {}}
          onClose={() => {}}
        />,
      );
      const mobSheetDialog = mobSheet.getByRole('dialog');
      await waitFor(() => {
        expect(document.activeElement).toBe(mobSheetDialog);
      });
      expect(document.activeElement).not.toBe(mobSheet.container.querySelector('#livePickerSearch'));
      cleanup();

      setCoarse(false);
      const deskSheet = render(
        <ExercisePickerSheet
          mode="add"
          available={['Press de banca', 'Sentadilla']}
          quickSuggestions={[]}
          query=""
          onQueryChange={() => {}}
          onPick={() => {}}
          onClose={() => {}}
        />,
      );
      const deskSheetSearch = deskSheet.container.querySelector('#livePickerSearch') as HTMLInputElement;
      await waitFor(() => {
        expect(document.activeElement).toBe(deskSheetSearch);
      });
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it('MobileBottomNav abre menú rápido desde Entrenar sin sesión y navega directo si hay liveWorkout', () => {
    const state = makeTestState();
    const onSelectTab = vi.fn();
    const onStartWorkout = vi.fn();

    const { getByRole, queryByRole } = render(
      <MobileBottomNav
        state={state}
        liveCount={0}
        draftCount={0}
        lastRoutine="Push"
        lastAnalytics="body"
        onStartWorkout={onStartWorkout}
        onSelectTab={onSelectTab}
      />,
    );

    const trainBtn = getByRole('button', { name: 'Entrenar' });
    fireEvent.click(trainBtn);
    expect(onSelectTab).not.toHaveBeenCalled();
    expect(getByRole('menu', { name: 'Opciones para entrenar' })).not.toBeNull();
    expect(getByRole('menuitem', { name: /Entreno libre/ })).not.toBeNull();
    expect(getByRole('menuitem', { name: /Registrar hecho/ })).not.toBeNull();

    fireEvent.click(getByRole('menuitem', { name: /Entreno libre/ }));
    expect(onStartWorkout).toHaveBeenCalledWith('Libre');
    expect(queryByRole('menu')).toBeNull();
    cleanup();

    // Con sesión activa, un toque va directo a 'workout' sin abrir menú
    const liveState = makeTestState();
    liveState.liveWorkout = {
      date: '2026-12-20',
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      exercises: [],
      targetRestSec: 90,
    };
    const resLive = render(
      <MobileBottomNav
        state={liveState}
        liveCount={0}
        draftCount={0}
        lastRoutine="Push"
        lastAnalytics="body"
        onStartWorkout={onStartWorkout}
        onSelectTab={onSelectTab}
      />,
    );
    fireEvent.click(resLive.getByRole('button', { name: 'Entrenar' }));
    expect(onSelectTab).toHaveBeenCalledWith('workout');
  });

  it('ExerciseHistoryDrawer se cierra al arrastrar el tirador > 80 px y permanece abierto con arrastre corto', () => {
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true, writable: true });
    const onClose = vi.fn();
    try {
      const { getByTestId } = render(
        <ExerciseHistoryDrawer
          open
          exName="Press de banca"
          onClose={onClose}
        />,
      );

      const handle = getByTestId('drawer-drag-handle');
      // Arrastre corto (30 px): no cierra
      fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 130, pointerId: 1 });
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(onClose).not.toHaveBeenCalled();

      // Arrastre largo (120 px): sí cierra
      fireEvent.pointerDown(handle, { clientY: 100, pointerId: 2 });
      fireEvent.pointerMove(handle, { clientY: 220, pointerId: 2 });
      fireEvent.pointerUp(handle, { pointerId: 2 });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origInnerWidth, configurable: true, writable: true });
    }
  });

  it('RoutineModal sincroniza sugerencias, color picker nativo y campo hex con validación inline', async () => {
    const onSave = vi.fn();
    const { getByLabelText, getByRole, getByText, queryByRole } = render(
      <RoutineModal
        mode="edit"
        initialName="Push"
        initialSub="Empuje"
        initialColor="#A855F7"
        onSave={onSave}
        onClose={() => {}}
      />,
    );

    const picker = getByLabelText('Elegir color personalizado') as HTMLInputElement;
    const hexInput = getByLabelText('Código hexadecimal del color') as HTMLInputElement;
    const emeraldRadio = getByLabelText('Color Esmeralda') as HTMLInputElement;

    // Selección de sugerencia radio actualiza el campo hex
    fireEvent.click(emeraldRadio);
    expect(hexInput.value).toBe('#10B981');
    expect(picker.value).toBe('#10b981');

    // Selección en input[type=color] actualiza hex, etiqueta y desmarca radios
    fireEvent.input(picker, { target: { value: '#ff6b35' } });
    expect(hexInput.value).toBe('#FF6B35');
    expect(emeraldRadio.checked).toBe(false);
    expect(getByText('Color personalizado')).toBeTruthy();

    // Guardar envía el hex personalizado normalizado
    fireEvent.click(getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenLastCalledWith({ name: 'Push', sub: 'Empuje', color: '#FF6B35' });
    });

    // Escribir hex corto #f80 y perder foco expande a #FF8800 y sincroniza el picker
    fireEvent.input(hexInput, { target: { value: '#f80' } });
    fireEvent.focusOut(hexInput);
    expect(hexInput.value).toBe('#FF8800');
    expect(picker.value).toBe('#ff8800');

    // Escribir hex válido de 6 dígitos sincroniza directamente
    fireEvent.input(hexInput, { target: { value: '#22c55e' } });
    expect(picker.value).toBe('#22c55e');

    // Escribir hex inválido y enviar muestra role="alert" sin invocar onSave
    onSave.mockClear();
    fireEvent.input(hexInput, { target: { value: '#ZZZZZZ' } });
    fireEvent.click(getByRole('button', { name: 'Guardar cambios' }));
    expect(getByRole('alert').textContent).toContain('color hexadecimal válido');
    expect(onSave).not.toHaveBeenCalled();

    // Corregir el campo limpia el error
    fireEvent.input(hexInput, { target: { value: '#22C55E' } });
    expect(queryByRole('alert')).toBeNull();
  });

  it('MobileChromeLayout compacta header y barra inferior al hacer scroll sin re-renderizar children', async () => {
    const childRender = vi.fn();
    function SpyChild() {
      childRender();
      return <div>Vista activa</div>;
    }

    const origScrollY = window.scrollY;
    const origInnerHeight = window.innerHeight;
    const origScrollHeight = Object.getOwnPropertyDescriptor(document.documentElement, 'scrollHeight');
    const origRaf = window.requestAnimationFrame;
    const origCaf = window.cancelAnimationFrame;

    Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true, writable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true });
    window.requestAnimationFrame = (cb) => {
      cb(performance.now());
      return 1;
    };
    window.cancelAnimationFrame = () => {};

    try {
      const state = makeTestState({ tab: 'volume' });
      const { container } = render(
        <MobileChromeLayout
          state={state}
          liveCount={0}
          draftCount={0}
          unsynced={false}
          lastRoutine="Push"
          lastAnalytics="volume"
          hasAnyModal={false}
          onStartWorkout={() => {}}
          onSelectTab={() => {}}
          onSelectPlanTab={() => {}}
          onNewRoutine={() => {}}
          onCloudLogin={() => {}}
        >
          <SpyChild />
        </MobileChromeLayout>,
      );

      expect(childRender).toHaveBeenCalledTimes(1);
      const header = container.querySelector('header');
      const nav = container.querySelector('nav');
      expect(header?.getAttribute('data-collapsed')).toBe('false');
      expect(nav?.getAttribute('data-compact')).toBe('false');

      Object.defineProperty(window, 'scrollY', { value: 120, configurable: true, writable: true });
      fireEvent.scroll(window);

      await waitFor(() => {
        expect(header?.getAttribute('data-collapsed')).toBe('true');
        expect(nav?.getAttribute('data-compact')).toBe('true');
      });
      expect(childRender).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'scrollY', { value: origScrollY, configurable: true, writable: true });
      Object.defineProperty(window, 'innerHeight', { value: origInnerHeight, configurable: true, writable: true });
      if (origScrollHeight) Object.defineProperty(document.documentElement, 'scrollHeight', origScrollHeight);
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCaf;
    }
  });

  it('Collapsible monta y expone contenido al abrir y responde de inmediato con prefers-reduced-motion', async () => {
    const origRaf = window.requestAnimationFrame;
    const origCaf = window.cancelAnimationFrame;
    const origMatchMedia = window.matchMedia;
    const queue: Array<FrameRequestCallback> = [];
    let nextId = 1;
    const flushFrames = () => {
      while (queue.length > 0) {
        const batch = queue.splice(0, queue.length);
        batch.forEach((cb) => cb(performance.now()));
      }
    };

    window.requestAnimationFrame = (cb) => {
      queue.push(cb);
      return nextId++;
    };
    window.cancelAnimationFrame = () => {};
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));

    try {
      const { queryByText, container, rerender } = render(
        <Collapsible id="col-test" open={false}>
          <p>Contenido</p>
        </Collapsible>,
      );
      expect(queryByText('Contenido')).toBeNull();

      rerender(
        <Collapsible id="col-test" open>
          <p>Contenido</p>
        </Collapsible>,
      );
      await waitFor(() => {
        expect(container.querySelector('#col-test')).not.toBeNull();
      });
      flushFrames();
      await waitFor(() => {
        flushFrames();
        const el = container.querySelector('#col-test');
        expect(el?.getAttribute('data-open')).toBe('true');
        expect(el?.getAttribute('aria-hidden')).toBeNull();
      });
      expect(queryByText('Contenido')).not.toBeNull();

      window.matchMedia = vi.fn().mockImplementation((q: string) => ({
        matches: q.includes('prefers-reduced-motion'),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      rerender(
        <Collapsible id="col-rm" open={false}>
          <p>RM</p>
        </Collapsible>,
      );
      rerender(
        <Collapsible id="col-rm" open>
          <p>RM</p>
        </Collapsible>,
      );
      await waitFor(() => {
        const el = container.querySelector('#col-rm');
        expect(el?.getAttribute('aria-hidden')).toBeNull();
      });
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCaf;
      window.matchMedia = origMatchMedia;
    }
  });

  it('mantiene jerarquía continua de encabezados en CalcView, SettingsView y HomeView', () => {
    const settings = sanitizeSettings({
      ai: {
        date: '2026-11-15',
        tone: 'technical',
        summary: 'Resumen de progreso.',
        overview: {
          overallStatus: 'Progresando',
          highlights: ['Buena constancia'],
          sections: [{ title: 'Rendimiento de fuerza', verdict: 'good', text: 'Progresión estable.' }],
        },
        byExercise: {},
      },
    });
    const strength = [
      {
        id: 'm1-s1',
        sessionId: 'manual-2026-11-15-push',
        ts: Date.parse('2026-11-15T10:00:00Z'),
        date: '2026-11-15',
        ref: 'name:Press de banca',
        day: 'Push' as const,
        sets: [{ w: 70, r: 8 }],
      },
    ];
    const state = makeTestState({
      tab: 'home',
      strength,
      measures: [{ date: '2026-11-15', weight: 76, bf: 15 }],
      settings,
      analysis: analyze(strength, settings),
    });

    const calc = render(<CalcView state={state} />);
    expectContinuousHeadings(calc.container);
    cleanup();

    const settingsView = render(<SettingsView state={state} />);
    expectContinuousHeadings(settingsView.container);
    cleanup();

    const homeWithAi = render(<HomeView state={state} />);
    expectContinuousHeadings(homeWithAi.container);
    cleanup();

    const homeNoAi = render(<HomeView state={{ ...state, settings: sanitizeSettings({}) }} />);
    expectContinuousHeadings(homeNoAi.container);
  });

  it('vincula ai-tabpanel con aria-labelledby solo cuando hay múltiples pestañas', () => {
    const multiSettings = sanitizeSettings({
      ai: {
        date: '2026-11-15',
        tone: 'simple',
        summary: 'Bien.',
        overview: {
          overallStatus: 'En ruta',
          highlights: [],
          sections: [{ title: 'Fuerza', verdict: 'good', text: 'Sube 2,5 kg.' }],
        },
        byExercise: {},
      },
    });
    const multiState = makeTestState({ settings: multiSettings, aiTab: 1 });
    const multi = render(<AiCoachPanel state={multiState} tone="simple" />);
    fireEvent.click(multi.getByRole('button', { name: 'Ver análisis completo' }));
    const panel = multi.getByRole('tabpanel');
    expect(panel.id).toBe('ai-tabpanel');
    const labelledBy = panel.getAttribute('aria-labelledby');
    expect(labelledBy).toBe('ai-tab-1');
    expect(multi.container.querySelector(`#${labelledBy}`)).not.toBeNull();
    expect(multi.getByRole('tab', { selected: true }).getAttribute('aria-controls')).toBe('ai-tabpanel');
    cleanup();

    const singleSettings = sanitizeSettings({
      ai: { date: '2026-11-15', tone: 'simple', summary: 'Solo resumen.', byExercise: {} },
    });
    const single = render(<AiCoachPanel state={makeTestState({ settings: singleSettings })} tone="simple" />);
    fireEvent.click(single.getByRole('button', { name: 'Ver análisis completo' }));
    expect(single.queryByRole('tabpanel')).toBeNull();
  });

  it('configura listbox/option con roving tabindex en DayRoutineView', () => {
    const state = makeTestState({ tab: 'Push' });
    const { getByRole, getAllByRole } = render(<DayRoutineView day="Push" state={state} />);
    const listbox = getByRole('listbox');
    expect(listbox.getAttribute('aria-orientation')).toBe('vertical');
    const options = getAllByRole('option');
    expect(options.length).toBeGreaterThan(1);
    expect(options[0].tabIndex).toBe(0);
    expect(options[1].tabIndex).toBe(-1);
  });

  it('expone aria-describedby en ConfirmModal, aria-controls real en acordeón, role="img" en gráficas y radiogroup en CalcView', () => {
    const confirm = render(<ConfirmModal title="Borrar" message="Detalle seguro" onConfirm={() => {}} onCancel={() => {}} />);
    const dialog = confirm.getByRole('alertdialog');
    const descId = dialog.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(confirm.container.querySelector(`#${descId}`)?.textContent).toBe('Detalle seguro');
    cleanup();

    const chart = render(
      <ChartCanvas
        id="c-test"
        config={{ type: 'line', data: { labels: ['01/11'], datasets: [{ label: 'Peso', data: [75] }] } }}
      />,
    );
    const img = chart.getByRole('img', { name: 'Gráfica de Peso' });
    expect(img).toBeTruthy();
    cleanup();

    const today = todayIso();
    const state = makeTestState({
      strength: [{ id: 's1', sessionId: 's1', ts: 1000, date: today, ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8, done: true }] }],
    });
    const firstEx = state.analysis.byDay.Push[0];
    const acc = render(
      <DayMobileAccordion
        exercises={[firstEx]}
        mobileCur={firstEx?.name}
        rangeLabel="1M"
        userNotes={{}}
        mobileChartCfg={{ type: 'line', data: { labels: ['21/11'], datasets: [{ label: 'Peso', data: [80] }] } }}
        aiFor={() => undefined}
        onSelectEx={() => {}}
        onStartWorkout={() => {}}
        onEditNote={() => {}}
      />,
    );
    const triggers = acc.container.querySelectorAll('[aria-controls]');
    expect(triggers.length).toBeGreaterThan(0);
    const controlsId = triggers[0].getAttribute('aria-controls')!;
    expect(acc.container.querySelector(`#${controlsId}`)).not.toBeNull();
    cleanup();

    const calc = render(<CalcView state={makeTestState({ tab: 'calc' })} />);
    const radios = calc.getAllByRole('radio');
    expect(radios.some((r) => r.getAttribute('aria-checked') === 'true' && r.tabIndex === 0)).toBe(true);
    expect(radios.some((r) => r.getAttribute('aria-checked') === 'false' && r.tabIndex === -1)).toBe(true);
  });

  it('SyncStatusBadge expone role="status" y mantiene el texto visible cuando requiere verificación', () => {
    const synced: SyncStatus = { kind: 'synced', text: 'Sincronizado', cls: 'text-positive' };
    const verify: SyncStatus = { kind: 'verify', text: 'Correo pendiente de verificar', cls: 'text-warning' };

    const idle = render(<SyncStatusBadge status={synced} />);
    expect(idle.getByRole('status').textContent).toContain('Sincronizado');
    expect(idle.container.querySelector('[data-expanded]')?.getAttribute('data-expanded')).toBe('false');
    cleanup();

    const pendingVerify = render(<SyncStatusBadge status={verify} />);
    expect(pendingVerify.getByRole('status').textContent).toContain('Correo pendiente de verificar');
    expect(pendingVerify.container.querySelector('[data-expanded]')?.getAttribute('data-expanded')).toBe('true');
  });

  it('HomeView abre el selector unificado homeExercisePicker y actualiza el ejercicio elegido', async () => {
    const today = todayIso();
    const settings = sanitizeSettings({
      routines: {
        Push: [{ name: 'Press de banca', sets: 3, reps: 8 }],
        Pull: [{ name: 'Dominadas', sets: 3, reps: 8 }],
      },
    });
    const strength = [
      { id: 'h1', sessionId: 'sh1', ts: 1, date: today, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 80, r: 8 }] },
      { id: 'h2', sessionId: 'sh2', ts: 2, date: today, ref: 'name:Dominadas', day: 'Pull' as const, sets: [{ w: 10, r: 8 }] },
    ];
    const base = makeTestState({ tab: 'home', settings, strength, sel: { home: 'Press de banca' } });

    function HomePickerHarness() {
      const [state, setState] = useState<State>(base);
      const store = makeTestStore(state, {
        closeModal: () => setState((prev) => ({ ...prev, activeModal: null })),
        plan: {
          ...makeTestStore(state).plan,
          openHomeExercisePicker: () => setState((prev) => ({ ...prev, activeModal: { type: 'homeExercisePicker' } })),
          selectHomeEx: (name: string) => setState((prev) => ({ ...prev, sel: { ...prev.sel, home: name } })),
        },
      });
      return (
        <AppStoreProvider value={store}>
          <HomeView state={state} />
          <ModalHost state={state} />
        </AppStoreProvider>
      );
    }

    const { getByRole, findByRole, queryByRole } = render(<HomePickerHarness />);
    fireEvent.click(getByRole('button', { name: 'Seleccionar ejercicio para gráfica: Press de banca' }));

    expect(await findByRole('dialog', { name: 'Elegir ejercicio para gráfica' })).not.toBeNull();
    fireEvent.click(getByRole('button', { name: 'Elegir' }));

    await waitFor(() => {
      expect(queryByRole('dialog')).toBeNull();
      expect(getByRole('button', { name: 'Seleccionar ejercicio para gráfica: Dominadas' })).not.toBeNull();
    });
  });

  it('SetRow muestra Quitar serie en SetTypePopover y botón Eliminar en SwipeRevealRow cuando canDelete es true', () => {
    const onRemove = vi.fn();
    const { getByRole } = render(
      <SetRow
        setIndex={1}
        tagLabel="S2"
        nextDropNum={1}
        canDelete
        set={{ w: 80, r: 8 }}
        targetRestSec={90}
        showDetails={false}
        onStepWeight={() => {}}
        onWeightChange={() => {}}
        onStepReps={() => {}}
        onRepsChange={() => {}}
        onToggleDone={() => {}}
        onRirChange={() => {}}
        onRestChange={() => {}}
        onSelectKind={() => {}}
        onAddDrop={() => {}}
        onRemoveDrop={onRemove}
      />,
    );

    expect(getByRole('button', { name: 'Eliminar serie 2' })).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Serie 2 \(S2\)/ }));
    fireEvent.click(getByRole('menuitem', { name: /Quitar serie/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('SwipeRevealRow renderiza directo cuando está deshabilitado y permite alternar y ejecutar acciones', () => {
    const onEdit = vi.fn();
    const disabled = render(
      <SwipeRevealRow
        enabled={false}
        panelLabel="Acciones de fila"
        actions={[{ id: 'edit', label: 'Editar', ariaLabel: 'Editar fila', icon: 'edit', tone: 'accent', onAction: onEdit }]}
      >
        <span>Fila estática</span>
      </SwipeRevealRow>,
    );
    expect(disabled.queryByRole('group', { name: 'Acciones de fila' })).toBeNull();
    cleanup();

    const { getByRole } = render(
      <SwipeRevealRow
        enabled
        panelLabel="Acciones de fila"
        actions={[{ id: 'edit', label: 'Editar', ariaLabel: 'Editar fila', icon: 'edit', tone: 'accent', onAction: onEdit }]}
      >
        {({ expanded, toggle }) => (
          <button type="button" aria-expanded={expanded ? 'true' : 'false'} onClick={toggle}>
            Abrir acciones
          </button>
        )}
      </SwipeRevealRow>,
    );

    const toggleBtn = getByRole('button', { name: 'Abrir acciones' });
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(getByRole('button', { name: 'Editar fila' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('ViewSkeleton anuncia carga por role="status" y marca aria-busy en variantes analítica y lista', () => {
    const analytics = render(<ViewSkeleton tab="volume" />);
    expect(analytics.getByRole('status').textContent).toBe('Cargando vista…');
    expect(analytics.container.querySelector('[aria-busy="true"]')).toBeTruthy();
    cleanup();

    const list = render(<ViewSkeleton tab="plan" />);
    expect(list.getByRole('status').textContent).toBe('Cargando vista…');
    expect(list.container.querySelector('[aria-busy="true"]')).toBeTruthy();
  });

  it('ToastBanner permite cerrar manualmente un aviso mediante onDismiss', () => {
    const onDismiss = vi.fn();
    const { getByRole } = render(
      <ToastBanner
        toasts={[{ id: 7, message: 'Datos sincronizados.' }]}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(getByRole('button', { name: 'Cerrar aviso' }));
    expect(onDismiss).toHaveBeenCalledWith(7);
  });

  it('StepperInput selecciona el texto al enfocar solo cuando el valor es 0', () => {
    const zero = render(
      <StepperInput
        label="Peso"
        value={0}
        step="0.5"
        inputMode="decimal"
        inputAria="Peso cero"
        delta={2.5}
        decAria="Restar peso"
        incAria="Sumar peso"
      />,
    );
    const zeroInput = zero.getByLabelText('Peso cero') as HTMLInputElement;
    const selectZero = vi.spyOn(zeroInput, 'select');
    fireEvent.focusIn(zeroInput);
    expect(selectZero).toHaveBeenCalledTimes(1);
    cleanup();

    const nonZero = render(
      <StepperInput
        label="Peso"
        value={80}
        step="0.5"
        inputMode="decimal"
        inputAria="Peso ochenta"
        delta={2.5}
        decAria="Restar peso"
        incAria="Sumar peso"
      />,
    );
    const nonZeroInput = nonZero.getByLabelText('Peso ochenta') as HTMLInputElement;
    const selectNonZero = vi.spyOn(nonZeroInput, 'select');
    // Foco por ratón: selecciona y evita que el primer mouseup deshaga la selección
    fireEvent.mouseDown(nonZeroInput);
    fireEvent.focusIn(nonZeroInput);
    expect(selectNonZero).toHaveBeenCalledTimes(1);
    const upAfterMouseFocus = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    nonZeroInput.dispatchEvent(upAfterMouseFocus);
    expect(upAfterMouseFocus.defaultPrevented).toBe(true);
    const secondUp = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    nonZeroInput.dispatchEvent(secondUp);
    expect(secondUp.defaultPrevented).toBe(false);

    // Foco por teclado (sin mousedown previo): selecciona pero no bloquea un mouseup posterior
    fireEvent.blur(nonZeroInput);
    selectNonZero.mockClear();
    fireEvent.focusIn(nonZeroInput);
    expect(selectNonZero).toHaveBeenCalledTimes(1);
    const upAfterKbFocus = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    nonZeroInput.dispatchEvent(upAfterKbFocus);
    expect(upAfterKbFocus.defaultPrevented).toBe(false);
  });

  it('MobileTrainPill diferencia el indicador de sesión En vivo (punto verde) del borrador Registrar hecho (lápiz)', () => {
    const live = render(<MobileTrainPill inTrain={false} indicatorMode="live" />);
    expect(live.container.querySelector('[data-indicator="live"]')).not.toBeNull();
    expect(live.container.querySelector('[data-indicator="draft"]')).toBeNull();
    cleanup();

    const draft = render(<MobileTrainPill inTrain={false} indicatorMode="draft" />);
    expect(draft.container.querySelector('[data-indicator="live"]')).toBeNull();
    const draftBadge = draft.container.querySelector('[data-indicator="draft"]');
    expect(draftBadge).not.toBeNull();
    expect(draftBadge?.querySelector('svg')).not.toBeNull();
    cleanup();

    const none = render(<MobileTrainPill inTrain={false} indicatorMode="none" />);
    expect(none.container.querySelector('[data-indicator]')).toBeNull();
  });

  it('ExerciseHistoryDrawer muestra el año completo en Historial y permite alternar a Todo con sesiones multianuales', () => {
    const todayYear = new Date().getFullYear();
    const prevYear = todayYear - 1;
    const sessions = [
      ...Array.from({ length: 6 }, (_, i) => ({
        date: `${prevYear}-0${i + 1}-15`,
        top: 60 + i * 2.5,
        repsAtTop: 8,
        e1rm: 80 + i * 3,
        volume: 1200 + i * 100,
        sets: [{ w: 60 + i * 2.5, r: 8 }],
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        date: `${todayYear}-11-0${i + 1}`,
        top: 75 + i * 2.5,
        repsAtTop: 8,
        e1rm: 100 + i * 3,
        volume: 1500 + i * 100,
        sets: [{ w: 75 + i * 2.5, r: 8 }],
      })),
    ];
    const multiYearHist: ExStats = {
      name: 'Extensión de cuádriceps',
      day: 'Leg',
      n: sessions.length,
      maxWeight: 87.5,
      maxE1rm: 115,
      last: sessions[sessions.length - 1],
      sessions,
      status: 'Progresa',
      statusColor: 'emeraldGreen',
      prescription: '90 kg × 8',
    };

    const { getByRole, getByText } = render(
      <ExerciseHistoryDrawer open exName="Extensión de cuádriceps" hist={multiYearHist} onClose={vi.fn()} />,
    );

    const todoBtn = getByRole('button', { name: 'Todo' });
    fireEvent.click(todoBtn);
    expect(todoBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(getByRole('tab', { name: 'Historial' }));
    expect(getByText(`15/01/${prevYear}`)).not.toBeNull();
    expect(getByText(`06/11/${todayYear}`)).not.toBeNull();
  });

  it('WorkoutSetsSection resalta únicamente la primera serie pendiente y muestra el badge PR por serie', () => {
    const view = render(
      <WorkoutSetsSection
        exName="Press de banca"
        sets={[
          { w: 82.5, r: 8, done: true },
          { w: 82.5, r: 8, done: false },
          { w: 82.5, r: 8, done: false },
        ]}
        prevSessions={[
          { date: '2026-11-01', top: 80, repsAtTop: 8, volume: 640, e1rm: 101.3, sets: [{ w: 80, r: 8 }] },
        ]}
        highlightActiveSet
        note=""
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
        onUpdateNote={() => {}}
      />,
    );
    const activeNodes = view.container.querySelectorAll('[data-active-set="true"]');
    expect(activeNodes.length).toBe(1);
    const activeButtons = view.container.querySelectorAll('button[aria-current="step"]');
    expect(activeButtons.length).toBe(1);
    expect(activeButtons[0].getAttribute('aria-label')).toBe('Marcar serie 2');
    const prBadge = view.container.querySelector('[data-pr-kind="weight"]');
    expect(prBadge).not.toBeNull();
  });

  it('WorkoutSetsSection envía deferAutoAdvance según si Esfuerzo y desc. está abierto', () => {
    const onToggleDone = vi.fn();
    const view = render(
      <WorkoutSetsSection
        exName="Press de banca"
        sets={[{ w: 80, r: 8, done: false }]}
        note=""
        loadType="external"
        targetRestSec={90}
        onStepWeight={() => {}}
        onWeightChange={() => {}}
        onStepReps={() => {}}
        onRepsChange={() => {}}
        onToggleDone={onToggleDone}
        onRirChange={() => {}}
        onRestChange={() => {}}
        onSelectKind={() => {}}
        onAddDrop={() => {}}
        onRemoveSet={() => {}}
        onAddSet={() => {}}
        onUpdateNote={() => {}}
      />,
    );

    const okBtn = view.getByRole('button', { name: 'Marcar serie 1' });
    fireEvent.click(okBtn);
    expect(onToggleDone).toHaveBeenLastCalledWith(0, { deferAutoAdvance: false });

    fireEvent.click(view.getByRole('button', { name: /Esfuerzo y desc\./i }));
    fireEvent.click(okBtn);
    expect(onToggleDone).toHaveBeenLastCalledWith(0, { deferAutoAdvance: true });
  });

  it('LiveHeader avanza #live-elapsed automáticamente al cumplirse el minuto', async () => {
    vi.useFakeTimers();
    try {
      const start = Date.now();
      const view = render(
        <LiveHeader
          day="Push"
          dayColor="#2DD4BF"
          curIdx={0}
          total={3}
          doneSetsCount={0}
          totalSetsCount={9}
          elapsedLabel="0 min"
          startedAt={start}
          menuOpen={false}
          onToggleMenu={() => {}}
          onSave={() => {}}
        />,
      );
      expect(view.container.querySelector('#live-elapsed')?.textContent).toBe('0 min');
      vi.advanceTimersByTime(60_100);
      await waitFor(() => {
        expect(view.container.querySelector('#live-elapsed')?.textContent).toBe('1 min');
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('RestTimerBar calcula la barra de progreso nativa con restTotalSec sin saltar al cambiar targetRestSec', () => {
    const view = render(
      <RestTimerBar
        restPausedRemSec={45}
        targetRestSec={180}
        restTotalSec={90}
      />,
    );
    const progress = view.getByRole('progressbar', { name: 'Progreso del descanso' }) as HTMLProgressElement;
    expect(progress.value).toBe(45);
    expect(progress.max).toBe(90);
  });

  it('WorkoutSetsSection cicla el incremento ±2,5 → ±5 → ±1 → ±2 → ±2,5 → ±5 sin atascarse aunque localStorage tenga un valor legado', () => {
    localStorage.setItem('gymapp_weight_steps', JSON.stringify({ 'press de banca': 2 }));
    try {
      function WeightStepHarness() {
        const [settings, setSettings] = useState(() => sanitizeSettings({}));
        return (
          <WorkoutSetsSection
            exName="Press de banca"
            sets={[{ w: 80, r: 8, done: false }]}
            note=""
            loadType="external"
            targetRestSec={90}
            settings={settings}
            onChangeWeightStep={(step) => {
              setSettings((prev) => {
                const nextSteps = mergeExerciseWeightStep(prev.weightSteps, 'Press de banca', step);
                const next = { ...prev };
                if (nextSteps) next.weightSteps = nextSteps;
                else delete next.weightSteps;
                return next;
              });
            }}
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
            onUpdateNote={() => {}}
          />
        );
      }

      const view = render(<WeightStepHarness />);
      const getStepText = () =>
        view.getByRole('button', { name: /Incremento de peso/i }).textContent ?? '';

      expect(getStepText()).toContain('±2,5');
      for (const expected of ['±5', '±1', '±2', '±2,5', '±5']) {
        fireEvent.click(view.getByRole('button', { name: /Incremento de peso/i }));
        expect(getStepText()).toContain(expected);
      }
    } finally {
      localStorage.removeItem('gymapp_weight_steps');
    }
  });
});
