import { describe, expect, it, vi } from 'vitest';
import { maybeOpenInitialWizard } from '../src/app/context';
import { buildPayload, buildPrompt } from '../src/lib/ai';
import { analyze } from '../src/lib/analysis';
import { parseBackup, sanitizeDataRecord, sanitizeSettings } from '../src/lib/db';
import { buildDemoDataset } from '../src/lib/demoData';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import { aiStepLabel, buildAiReportViewModel } from '../src/store/homeSelectors';
import { createPlanActions } from '../src/store/planActions';
import { createLiveWorkoutActions } from '../src/store/workoutActions';
import { createWorkoutLaunchActions } from '../src/store/workoutLaunchActions';
import { initLiveWorkout } from '../src/store/workoutSelectors';
import { fmtMMSS } from '../src/ui/restAudio';
import type { State } from '../src/ui/shared';

function makeTestState(): State {
  const settings = sanitizeSettings({
    phases: [
      { name: 'Volumen', start: '2026-09-01' },
      { name: 'Definición', start: '2026-11-01' },
    ],
  });
  return {
    tab: 'home',
    strength: [],
    cardio: [],
    measures: [],
    wellbeing: [],
    settings,
    analysis: analyze([], settings),
    sel: {},
    perimeter: 'arms',
    muscleSel: 'Pecho',
  };
}

describe('Integración Bloque D: db.ts, ai.ts, selectores y acciones de store', () => {
  it('valida sanitizeDataRecord en las 4 colecciones y descarta entradas inválidas', () => {
    expect(
      sanitizeDataRecord('strength', {
        id: 's1',
        sessionId: 'sess-1',
        ts: 1000,
        date: '2026-11-15',
        ref: 'name:Sentadilla',
        sets: [{ w: 100, r: 5, restSec: 120 }],
        day: 'Leg',
      }),
    ).toMatchObject({ id: 's1', day: 'Leg', sets: [{ w: 100, r: 5, restSec: 120 }] });
    expect(sanitizeDataRecord('strength', { id: 'bad', date: '2026-11-15', ref: 'name:X', sets: [] })).toBeNull();

    expect(
      sanitizeDataRecord('cardio', {
        id: 'c1',
        ts: 2000,
        date: '2026-11-15',
        type: 1001,
        durMin: 30,
        distKm: 5,
        avgHr: 145,
        kcal: 300,
        vo2: 47.5,
      }),
    ).toMatchObject({ id: 'c1', distKm: 5, vo2: 47.5 });
    expect(sanitizeDataRecord('cardio', { id: 'c-bad', date: '2026-11-15', durMin: 20 })).toBeNull();

    expect(sanitizeDataRecord('measures', { date: '2026-11-15', weight: 74.2, bf: 14.5, note: 'ayunas' })).toEqual({
      date: '2026-11-15',
      weight: 74.2,
      bf: 14.5,
      note: 'ayunas',
    });
    expect(sanitizeDataRecord('measures', { date: 'no-date', weight: 70 })).toBeNull();

    expect(sanitizeDataRecord('wellbeing', { date: '2026-11-15', sleepMin: 450, steps: 10000, hrv: 68 })).toEqual({
      date: '2026-11-15',
      sleepMin: 450,
      steps: 10000,
      hrv: 68,
    });

    const backup = parseBackup(
      JSON.stringify({
        version: 1,
        strength: [{ id: 's1', date: '2026-11-15', ref: 'name:Press', sets: [{ w: 60, r: 8 }] }],
        cardio: [],
        measures: [{ date: '2026-11-15', weight: 74 }],
        wellbeing: [{ date: '2026-11-15', steps: 8500 }],
        settings: DEFAULT_SETTINGS,
      }),
    );
    expect(backup.strength).toHaveLength(1);
    expect(backup.measures).toHaveLength(1);
    expect(backup.wellbeing).toHaveLength(1);
  });

  it('construye contrato estructural de payload y prompts IA diferenciando tono simple y technical', () => {
    const state = makeTestState();
    const payload = buildPayload(
      state.analysis,
      [{ date: '2026-11-15', weight: 74, bf: 15 }],
      state.settings,
      [],
      [{ date: '2026-11-15', sleepMin: 440, steps: 9200, hrv: 64 }],
    );
    expect(payload.perfil.age).toBe(DEFAULT_SETTINGS.profile.age);
    expect(payload).toHaveProperty('cardio_reciente');
    expect(payload).toHaveProperty('recuperacion_y_actividad');

    const simplePrompt = buildPrompt(payload, 'simple');
    const techPrompt = buildPrompt(payload, 'technical');
    const serialized = JSON.stringify(payload);
    expect(simplePrompt).not.toBe(techPrompt);
    expect(simplePrompt).toContain(serialized);
    expect(techPrompt).toContain(serialized);
    expect(simplePrompt).toContain('"overview.sections"');
    expect(techPrompt).toContain('"overview.sections"');
    expect(simplePrompt).toContain('1. "Peso y forma física"');
    expect(techPrompt).toContain('1. "Composición Corporal y Balance Energético"');
  });

  it('normaliza títulos sencillos del informe a etiquetas cortas sin truncar el título original', () => {
    expect(aiStepLabel('Peso y forma física')).toBe('Cuerpo');
    expect(aiStepLabel('Progreso en fuerza')).toBe('Fuerza');
    expect(aiStepLabel('Descanso, pasos y energía')).toBe('Sueño y FC');
    expect(aiStepLabel('Plan para las próximas semanas')).toBe('Plan');
    expect(aiStepLabel('Análisis global extra largo')).toBe('Análisis global');

    const state = makeTestState();
    state.settings.aiTone = 'simple';
    state.aiTab = 1;
    state.settings.ai = {
      date: '2026-11-15',
      tone: 'simple',
      byExercise: {},
      overview: {
        overallStatus: 'Bien',
        highlights: [],
        sections: [{
          title: 'Peso y forma física',
          verdict: 'good',
          text: 'Evolución estable.',
        }],
      },
    };
    const vm = buildAiReportViewModel(state);
    expect(vm).not.toBeNull();
    expect(vm!.steps[1].label).toBe('Cuerpo');
    expect(vm!.current.kind).toBe('section');
    if (vm!.current.kind === 'section') {
      expect(vm!.current.title).toBe('Peso y forma física');
      expect(vm!.current.text).toBe('Evolución estable.');
    }
  });

  it('formatea segundos de descanso con fmtMMSS', () => {
    expect(fmtMMSS(75)).toBe('1:15');
    expect(fmtMMSS(0)).toBe('0:00');
    expect(fmtMMSS(65)).toBe('1:05');
    expect(fmtMMSS(600)).toBe('10:00');
  });

  it('deletePhase respeta la cancelación y borra/persiste al confirmar', async () => {
    const state = makeTestState();
    const persistSpy = vi.fn(async () => {});
    const askConfirmSpy = vi.fn(async () => false);
    const planActions = createPlanActions({
      getState: () => state,
      getLastRoutine: () => 'Push',
      setLastRoutine: () => {},
      persist: persistSpy,
      render: () => {},
      setTab: () => {},
      navigateTab: () => {},
      syncWorkoutRoutineNames: () => {},
      addExToDraft: () => {},
      askConfirm: askConfirmSpy,
      toast: () => {},
      startWorkoutDay: async () => {},
      openLogDay: async () => {},
      runAiAnalysis: () => {},
      retryAiAnalysis: () => {},
      dismissAiJob: () => {},
      openWizard: () => {},
    });

    await planActions.deletePhase(0);
    expect(askConfirmSpy).toHaveBeenCalledTimes(1);
    expect(state.settings.phases).toHaveLength(2);
    expect(persistSpy).not.toHaveBeenCalled();

    askConfirmSpy.mockResolvedValueOnce(true);
    await planActions.deletePhase(0);
    expect(state.settings.phases).toHaveLength(1);
    expect(state.settings.phases[0].name).toBe('Definición');
    expect(persistSpy).toHaveBeenCalledTimes(1);
  });

  it('startRest actualiza el descanso en vivo y clearActiveWorkouts limpia la sesión', () => {
    const state = makeTestState();
    state.liveWorkout = initLiveWorkout(state, 'Push');
    const launch = createWorkoutLaunchActions({
      getState: () => state,
      setTab: () => {},
      render: () => {},
      saveDraft: () => {},
      saveLive: () => {},
      askConfirm: async () => false,
    });
    const workoutActions = createLiveWorkoutActions({
      getState: () => state,
      saveLiveOnly: (live) => {
        state.liveWorkout = live;
      },
      commitLive: (live) => {
        state.liveWorkout = live;
      },
      reload: async () => {},
      setTab: () => {},
      queueSync: () => {},
      toast: () => {},
      askConfirm: async () => false,
      openNoteModal: () => {},
      showSummary: () => {},
    });

    const before = Date.now();
    workoutActions.startRest(120);
    expect(state.liveWorkout?.targetRestSec).toBe(120);
    expect(state.liveWorkout?.restUntil).toBeGreaterThanOrEqual(before + 120_000 - 100);

    launch.clearActiveWorkouts();
    expect(state.liveWorkout).toBeUndefined();
  });

  it('maybeOpenInitialWizard abre el wizard inicial una sola vez', () => {
    const state = makeTestState();
    expect(maybeOpenInitialWizard(state)).toBe(true);
    expect(state.activeModal?.type).toBe('wizard');
    expect(maybeOpenInitialWizard(state)).toBe(false);
  });

  it('buildDemoDataset genera un dataset coherente analizable con informe IA precargado', () => {
    const demo = buildDemoDataset();
    expect(Object.keys(demo.settings.routines)).toEqual(['Push', 'Pull', 'Leg']);
    expect(demo.strength.length).toBeGreaterThan(20);
    expect(demo.measures.length).toBeGreaterThanOrEqual(10);
    expect(demo.settings.ai?.summary?.length).toBeGreaterThan(20);

    const demoAn = analyze(demo.strength, demo.settings);
    expect(demoAn.sessions.length).toBe(27);
    expect(demoAn.exercises.size).toBeGreaterThanOrEqual(6);
  });
});
