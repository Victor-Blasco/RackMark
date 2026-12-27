// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileBottomNav } from '../src/components/layout/MobileNav';
import { RestTimerBar } from '../src/components/workout/RestTimerBar';
import { analyze } from '../src/lib/analysis';
import { todayIso } from '../src/lib/seed';
import { AppStoreProvider } from '../src/store/appStore';
import { BACK_EVENT } from '../src/store/backNavigation';
import type { LiveWorkoutActions } from '../src/store/workoutActions';
import type { LogWorkoutActions } from '../src/store/logActions';
import type { AnalyticsActions } from '../src/store/analyticsActions';
import type { DataSyncActions } from '../src/store/dataSyncActions';
import type { PlanActions } from '../src/store/planActions';
import type { LiveWorkout, LogDraft } from '../src/types';
import { AdherenceView } from '../src/views/AdherenceView';
import { BodyView } from '../src/views/BodyView';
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

function makeLiveWorkout(overrides: Partial<LiveWorkout> = {}): LiveWorkout {
  return {
    date: '2026-12-20',
    day: 'Push',
    startedAt: Date.now() - 5 * 60_000,
    targetRestSec: 90,
    curIdx: 0,
    exercises: [
      { name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: false }] },
      { name: 'Press inclinado con mancuernas', note: '', done: false, sets: [{ w: 28, r: 10, done: false }] },
    ],
    ...overrides,
  };
}

function makeLogDraft(overrides: Partial<LogDraft> = {}): LogDraft {
  return {
    date: '2026-12-20',
    day: 'Push',
    exercises: [
      { name: 'Press de banca', note: '', done: false, sets: [{ w: 80, r: 8, done: true }, { w: 80, r: 8, done: false }] },
    ],
    ...overrides,
  };
}

describe('Views interaction tests (happy-dom)', () => {
  it('LiveWorkoutView muestra selector de rutinas sin sesión activa y llama a live.start al elegir día', () => {
    const start = vi.fn();
    const state = makeTestState({ liveWorkout: undefined });
    const store = makeTestStore(state, {
      live: { start } as unknown as LiveWorkoutActions,
    });

    const { getByRole } = render(
      <AppStoreProvider value={store}>
        <LiveWorkoutView state={state} />
      </AppStoreProvider>,
    );

    fireEvent.click(getByRole('button', { name: /Push/i }));
    expect(start).toHaveBeenCalledWith('Push');
  });

  it('LiveWorkoutView muestra un único ejercicio activo y permite saltar desde el menú', () => {
    const selectExercise = vi.fn();
    const toggleMenu = vi.fn();
    const liveWorkout = makeLiveWorkout({ exMenuOpen: true });
    const state = makeTestState({ liveWorkout });
    const store = makeTestStore(state, {
      live: { selectExercise, toggleMenu } as unknown as LiveWorkoutActions,
    });

    const { getByRole, queryByRole } = render(
      <AppStoreProvider value={store}>
        <LiveWorkoutView state={state} />
      </AppStoreProvider>,
    );

    // Solo el ejercicio activo aparece como encabezado principal de tarjeta
    expect(getByRole('heading', { name: 'Press de banca' })).toBeTruthy();
    expect(queryByRole('heading', { name: 'Press inclinado con mancuernas' })).toBeNull();

    // Desde el menú hamburguesa se puede elegir el segundo ejercicio
    fireEvent.click(getByRole('button', { name: /Press inclinado con mancuernas/i }));
    expect(selectExercise).toHaveBeenCalledWith(1);
  });

  it('LiveWorkoutView muestra AllDoneBanner cuando todas las series están completas y permite guardar', () => {
    const save = vi.fn();
    const liveWorkout = makeLiveWorkout({
      exercises: [
        { name: 'Press de banca', note: '', done: true, sets: [{ w: 80, r: 8, done: true }] },
      ],
    });
    const state = makeTestState({ liveWorkout });
    const store = makeTestStore(state, {
      live: { save, discard: vi.fn(), toggleMenu: vi.fn(), openPicker: vi.fn() } as unknown as LiveWorkoutActions,
    });

    const { getByText, getByRole } = render(
      <AppStoreProvider value={store}>
        <LiveWorkoutView state={state} />
      </AppStoreProvider>,
    );

    expect(getByText('¡Todos los ejercicios completados!')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: /Guardar entrenamiento/i }));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('LogWorkoutView permite marcar todas las series, guardar y descartar sin temporizador invasivo', () => {
    const toggleAllSets = vi.fn();
    const saveSession = vi.fn();
    const discardDraft = vi.fn();
    const state = makeTestState({ logDraft: makeLogDraft() });
    const store = makeTestStore(state, {
      log: {
        toggleAllSets,
        saveSession,
        discardDraft,
        openLiveWorkoutTab: vi.fn(),
        changeDate: vi.fn(),
        selectDay: vi.fn(),
      } as unknown as LogWorkoutActions,
    });

    const { container, getAllByRole, getByRole } = render(
      <AppStoreProvider value={store}>
        <LogWorkoutView state={state} />
      </AppStoreProvider>,
    );

    expect(container.querySelector('#rest-timer-bar')).toBeNull();

    fireEvent.click(getAllByRole('button', { name: /Marcar todo/i })[0]);
    expect(toggleAllSets).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: /Guardar \(1\)/i }));
    expect(saveSession).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: /Volver atrás y salir sin guardar/i }));
    expect(discardDraft).toHaveBeenCalledTimes(1);
  });

  it('RestTimerBar no renderiza barra en estado idle', () => {
    const { container } = render(<RestTimerBar targetRestSec={90} />);
    expect(container.querySelector('#rest-timer-bar')).toBeNull();
  });

  it('RestTimerBar permite ajustar, pausar y omitir cuando está corriendo', () => {
    const onAdjust = vi.fn();
    const onTogglePause = vi.fn();
    const onStop = vi.fn();
    const { getByRole, getByText } = render(
      <RestTimerBar
        restUntil={Date.now() + 60_000}
        targetRestSec={90}
        onAdjust={onAdjust}
        onTogglePause={onTogglePause}
        onStop={onStop}
      />,
    );

    expect(getByText('Descanso')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Restar 15 segundos' }));
    expect(onAdjust).toHaveBeenCalledWith(-15);

    fireEvent.click(getByRole('button', { name: 'Sumar 15 segundos' }));
    expect(onAdjust).toHaveBeenCalledWith(15);

    fireEvent.click(getByRole('button', { name: 'Pausar' }));
    expect(onTogglePause).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: 'Omitir' }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('RestTimerBar muestra estado pausado y permite reanudar', () => {
    const onTogglePause = vi.fn();
    const { getByRole, getByText } = render(
      <RestTimerBar restPausedRemSec={45} targetRestSec={90} onTogglePause={onTogglePause} />,
    );

    expect(getByText('En pausa')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Reanudar' }));
    expect(onTogglePause).toHaveBeenCalledTimes(1);
  });

  it('RestTimerBar anuncia el fin del descanso con role="status" y permite repetir o cerrar', () => {
    const onStart = vi.fn();
    const onStop = vi.fn();
    const { getByRole, getByText } = render(
      <RestTimerBar
        restUntil={Date.now() - 5_000}
        targetRestSec={90}
        onStart={onStart}
        onStop={onStop}
      />,
    );

    const status = getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(getByText('¡Descanso listo!')).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Repetir 1:30/i }));
    expect(onStart).toHaveBeenCalledWith(90);

    fireEvent.click(getByRole('button', { name: 'Cerrar' }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('BodyView permite abrir el modal de medición desde estado vacío y cambiar rango temporal', () => {
    const openMeasureModal = vi.fn();
    const setRange = vi.fn();
    const state = makeTestState({ measures: [] });
    const store = makeTestStore(state, {
      analytics: { openMeasureModal } as unknown as AnalyticsActions,
      plan: { setRange, setCustomRangeDate: vi.fn() } as unknown as PlanActions,
    });

    const { getByRole } = render(
      <AppStoreProvider value={store}>
        <BodyView state={state} />
      </AppStoreProvider>,
    );

    fireEvent.click(getByRole('button', { name: '+ Registrar primera medición' }));
    expect(openMeasureModal).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: '1M' }));
    expect(setRange).toHaveBeenCalledWith('body', '1M');
  });

  it('BodyView muestra último registro y botón de hoy cuando hay mediciones', () => {
    const openMeasureModal = vi.fn();
    const state = makeTestState({
      measures: [{ date: '2026-12-20', weight: 76.4 }],
    });
    const store = makeTestStore(state, {
      analytics: { openMeasureModal } as unknown as AnalyticsActions,
    });

    const { getByRole, getByText } = render(
      <AppStoreProvider value={store}>
        <BodyView state={state} />
      </AppStoreProvider>,
    );

    expect(getByText('Último registro: 76,4 kg de peso')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: '+ Registrar peso / medidas de hoy' }));
    expect(openMeasureModal).toHaveBeenCalledTimes(1);
  });

  it('DataView muestra contadores, enlace a ejercicios sin asignar y acción de borrado total', () => {
    const openUnmapped = vi.fn();
    const wipeAllData = vi.fn();
    const settings = makeTestState().settings;
    const strength = [
      { id: 's1', sessionId: 'sess-1', ts: Date.parse('2026-12-10T10:00:00Z'), date: '2026-12-10', day: 'Push', ref: 'type:999999', sets: [{ w: 50, r: 10 }] },
    ];
    const state = makeTestState({
      strength,
      cardio: [{ id: 'c1', ts: Date.parse('2026-12-11T10:00:00Z'), date: '2026-12-11', type: 1002, durMin: 30, distKm: 5, avgHr: 145, kcal: 320 }],
      wellbeing: [{ date: '2026-12-11', sleepMin: 450, steps: 9000 }],
      measures: [{ date: '2026-12-11', weight: 76 }],
      settings,
      analysis: analyze(strength, settings),
    });
    const store = makeTestStore(state, {
      plan: { openUnmapped } as unknown as PlanActions,
      dataSync: { wipeAllData } as unknown as DataSyncActions,
    });

    const { getByRole, getByText } = render(
      <AppStoreProvider value={store}>
        <DataView state={state} />
      </AppStoreProvider>,
    );

    expect(getByText('ejercicios registrados')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: /1 ejercicios importados sin nombre/i }));
    expect(openUnmapped).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: /Borrar todos los datos/i }));
    expect(wipeAllData).toHaveBeenCalledTimes(1);
  });

  it('AdherenceView actualiza el filtro temporal al mutar state.ranges sobre la misma referencia', () => {
    const state = makeTestState({ ranges: { adherence: '1M' } });
    const store = makeTestStore(state);
    const { getByRole, getByText, rerender } = render(
      <AppStoreProvider value={store}>
        <AdherenceView state={state} />
      </AppStoreProvider>,
    );

    expect(getByRole('button', { name: '1M' }).getAttribute('aria-pressed')).toBe('true');
    expect(getByRole('button', { name: '3M' }).getAttribute('aria-pressed')).toBe('false');
    expect(getByText(/sueño y actividad diaria \(1M\)/i)).toBeTruthy();

    state.ranges = { ...state.ranges, adherence: '3M' };
    rerender(
      <AppStoreProvider value={store}>
        <AdherenceView state={state} />
      </AppStoreProvider>,
    );

    expect(getByRole('button', { name: '3M' }).getAttribute('aria-pressed')).toBe('true');
    expect(getByRole('button', { name: '1M' }).getAttribute('aria-pressed')).toBe('false');
    expect(getByText(/sueño y actividad diaria \(3M\)/i)).toBeTruthy();
  });

  it('VolumeView actualiza el filtro temporal y el músculo seleccionado sobre la misma referencia de state', () => {
    const state = makeTestState({ ranges: { volume: '3M' }, muscleSel: 'Pecho' });
    const store = makeTestStore(state);
    const { getByRole, getByText, rerender } = render(
      <AppStoreProvider value={store}>
        <VolumeView state={state} />
      </AppStoreProvider>,
    );

    expect(getByRole('button', { name: '3M' }).getAttribute('aria-pressed')).toBe('true');
    expect(getByRole('button', { name: '1M' }).getAttribute('aria-pressed')).toBe('false');
    expect(getByText(/\(3M\)\./)).toBeTruthy();

    state.ranges = { ...state.ranges, volume: '1M' };
    state.muscleSel = 'Espalda';
    rerender(
      <AppStoreProvider value={store}>
        <VolumeView state={state} />
      </AppStoreProvider>,
    );

    expect(getByRole('button', { name: '1M' }).getAttribute('aria-pressed')).toBe('true');
    expect(getByRole('button', { name: '3M' }).getAttribute('aria-pressed')).toBe('false');
    expect(getByText(/\(1M\)\./)).toBeTruthy();
    expect(getByRole('button', { name: 'Espalda' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('HomeView actualiza el filtro temporal al mutar state.ranges sobre la misma referencia', () => {
    const settings = makeTestState().settings;
    const strength = [
      {
        id: 's1',
        sessionId: 'sess-1',
        ts: Date.parse('2026-12-10T10:00:00Z'),
        date: '2026-12-10',
        day: 'Push',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }],
      },
    ];
    const state = makeTestState({
      strength,
      settings,
      analysis: analyze(strength, settings),
      ranges: { home: '1M' },
    });
    const store = makeTestStore(state);
    const { getByRole, rerender } = render(
      <AppStoreProvider value={store}>
        <HomeView state={state} />
      </AppStoreProvider>,
    );

    expect(getByRole('button', { name: '1M' }).getAttribute('aria-pressed')).toBe('true');
    expect(getByRole('button', { name: '3M' }).getAttribute('aria-pressed')).toBe('false');

    state.ranges = { ...state.ranges, home: '3M' };
    rerender(
      <AppStoreProvider value={store}>
        <HomeView state={state} />
      </AppStoreProvider>,
    );

    expect(getByRole('button', { name: '3M' }).getAttribute('aria-pressed')).toBe('true');
    expect(getByRole('button', { name: '1M' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('LiveWorkoutView cicla el incremento de peso desde la cabecera y abre el popover de descanso', () => {
    localStorage.removeItem('gymapp_weight_steps');
    const setExerciseRestSec = vi.fn();
    const startRest = vi.fn();
    const saveExerciseRestToRoutine = vi.fn();
    const addWarmupSets = vi.fn();
    const removeExercise = vi.fn();
    const liveWorkout = makeLiveWorkout();
    const state = makeTestState({ liveWorkout });
    const store = makeTestStore(state, {
      live: {
        setExerciseRestSec,
        startRest,
        saveExerciseRestToRoutine,
        addWarmupSets,
        removeExercise,
        openPicker: vi.fn(),
        toggleMenu: vi.fn(),
      } as unknown as LiveWorkoutActions,
    });

    const { getByRole, getByText } = render(
      <AppStoreProvider value={store}>
        <LiveWorkoutView state={state} />
      </AppStoreProvider>,
    );

    const stepHeaderBtn = getByRole('button', { name: /Incremento de peso ±2,5 kg/i });
    fireEvent.click(stepHeaderBtn);
    expect(getByRole('button', { name: /Incremento de peso ±5 kg/i })).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /Descanso objetivo 1:30/i }));
    expect(getByRole('dialog', { name: 'Descanso objetivo' })).toBeTruthy();
    fireEvent.click(getByRole('button', { name: '2:00' }));
    expect(setExerciseRestSec).toHaveBeenCalledWith(0, 120);
    fireEvent.click(getByRole('button', { name: /Iniciar ahora/i }));
    expect(startRest).toHaveBeenCalledWith(90);

    fireEvent.click(getByRole('button', { name: /Opciones de Press de banca/i }));
    expect(getByText('Añadir calentamiento')).toBeTruthy();
    expect(getByText('Quitar de la sesión')).toBeTruthy();
  });

  it('HomeView permite pulsar Último entreno y KPIs corporales de forma sutil', () => {
    const settings = makeTestState().settings;
    const strength = [
      {
        id: 's1',
        sessionId: 'sess-1',
        ts: Date.parse('2026-12-10T10:00:00Z'),
        date: '2026-12-10',
        day: 'Push',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }],
      },
    ];
    const measures = [{ date: '2026-12-10', weight: 78.5, bf: 15.2, muscle: 37.4, waist: 81 }];
    const state = makeTestState({
      strength,
      measures,
      settings,
      analysis: analyze(strength, settings, measures),
    });
    const openSessionDetail = vi.fn();
    const setBodyMetric = vi.fn();
    const setTab = vi.fn();
    const store = makeTestStore(state, {
      openSessionDetail,
      setTab,
      analytics: { setBodyMetric, openWellbeingModal: vi.fn() } as unknown as AnalyticsActions,
    });

    const { getByRole } = render(
      <AppStoreProvider value={store}>
        <HomeView state={state} />
      </AppStoreProvider>,
    );

    fireEvent.click(getByRole('button', { name: /Ver resumen de la última sesión/i }));
    expect(openSessionDetail).toHaveBeenCalledWith('sess-1');

    fireEvent.click(getByRole('button', { name: /Abrir evolución corporal \(Peso\)/i }));
    expect(setBodyMetric).toHaveBeenCalledWith('weight');
    expect(setTab).toHaveBeenCalledWith('body');

    fireEvent.click(getByRole('button', { name: /Abrir evolución corporal \(Músculo \/ Cintura\)/i }));
    expect(setBodyMetric).toHaveBeenCalledWith('muscle');
  });

  it('MobileBottomNav marca data-pressing durante la pulsación larga en Rutinas y Análisis', () => {
    const state = makeTestState();
    const { getByRole } = render(
      <MobileBottomNav
        state={state}
        liveCount={0}
        draftCount={0}
        lastRoutine="Push"
        lastAnalytics="body"
        onSelectTab={vi.fn()}
      />,
    );

    const routinesBtn = getByRole('button', { name: /Rutinas/i });

    fireEvent.pointerDown(routinesBtn, { button: 0, pointerType: 'touch', clientX: 10, clientY: 10 });
    expect(routinesBtn.getAttribute('data-pressing')).toBe('true');
    fireEvent.pointerUp(routinesBtn);
    expect(routinesBtn.getAttribute('data-pressing')).toBeNull();
  });

  it('HomeView refleja "Entrenado hoy" en lugar de "Hoy te toca" cuando ya existe sesión hoy', () => {
    const today = todayIso();
    const settings = makeTestState().settings;
    settings.profile = { ...settings.profile, daysPerWeek: 4 };
    const strength = [
      {
        id: 's-today',
        sessionId: 'sess-today',
        ts: Date.now(),
        date: today,
        day: 'Push',
        ref: 'name:Press de banca',
        sets: [{ w: 80, r: 8 }],
      },
    ];
    const state = makeTestState({
      strength,
      settings,
      analysis: analyze(strength, settings),
    });
    const store = makeTestStore(state);
    const { getByText, queryByText } = render(
      <AppStoreProvider value={store}>
        <HomeView state={state} />
      </AppStoreProvider>,
    );

    expect(getByText(/Entrenado hoy/i)).toBeTruthy();
    expect(queryByText(/Hoy te toca/i)).toBeNull();
  });

  it('SettingsView cierra la subpantalla móvil al recibir el evento cancelable rackmark:back', () => {
    const state = makeTestState();
    const store = makeTestStore(state);
    const { getAllByRole, queryByRole } = render(
      <AppStoreProvider value={store}>
        <SettingsView state={state} />
      </AppStoreProvider>,
    );

    const profileBtn = getAllByRole('button', { name: /Perfil del atleta/i })[0];
    fireEvent.click(profileBtn);
    expect(queryByRole('button', { name: /Cuenta y ajustes/i })).toBeTruthy();

    const ev = new CustomEvent(BACK_EVENT, { cancelable: true });
    let notCanceled = true;
    act(() => {
      notCanceled = window.dispatchEvent(ev);
    });
    expect(notCanceled).toBe(false);
    expect(queryByRole('button', { name: /Cuenta y ajustes/i })).toBeNull();
  });
});
