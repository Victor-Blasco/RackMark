import { describe, expect, it } from 'vitest';
import { buildPayload } from '../src/lib/ai';
import { analyze, describeStatus, effectiveLoadKg, judge, latestBodyWeight, loadTypeOf, weeklyVolume } from '../src/lib/analysis';
import { buildSessionKeepCleanup, findDuplicateSessionGroups } from '../src/lib/dedupSessions';
import { parseBackup, sanitizeSettings } from '../src/lib/db';
import { DEFAULT_SETTINGS } from '../src/lib/seed';
import type { LiveWorkout, LogDraft } from '../src/types';
import { makePplSettings } from './helpers/makeState';
import { exerciseContext, manualSessionId } from '../src/store/exerciseCatalog';
import { buildHomeViewModel } from '../src/store/homeSelectors';
import { createLogWorkoutActions } from '../src/store/logActions';
import { createLogHistoryActions } from '../src/store/logHistoryActions';
import { createLogInputActions } from '../src/store/logInputActions';
import { initLogDraft } from '../src/store/logSelectors';
import { createLogSetActions } from '../src/store/logSetActions';
import { getPlanCatalogData } from '../src/store/planSelectors';
import { buildWorkoutSummary } from '../src/store/sessionPersistence';
import { volumeRangeForProfile } from '../src/store/volumeSelectors';
import { createWorkoutPickerActions } from '../src/store/workoutPickerActions';
import { createWorkoutRestActions } from '../src/store/workoutRestActions';
import {
  buildDayPickerItems,
  buildExerciseCompletionSummary,
  buildLiveWorkoutViewModel,
  initLiveWorkout,
  suggestedNextRoutine,
} from '../src/store/workoutSelectors';
import { applyToggleLiveSet } from '../src/store/workoutSetToggle';
import { createWorkoutSetActions } from '../src/store/workoutSetActions';
import { calcDropWeight, matchPrevSetsByRole } from '../src/store/draftSetHelpers';
import { computeSetPrBadges, detectSetPr, buildExercisePrBaseline } from '../src/store/sessionProgress';
import { moveItem } from '../src/lib/array';
import {
  findAiExercise,
  isAiFreshForEx,
  routineNames,
  todayIso,
  type State,
} from '../src/ui/shared';

describe('reorder helper', () => {
  it('mueve elementos entre posiciones válidas y rechaza índices fuera de rango o idénticos', () => {
    const list = ['Press', 'Remo', 'Sentadilla', 'Curl'];
    expect(moveItem(list, 0, 2)).toBe(true);
    expect(list).toEqual(['Remo', 'Sentadilla', 'Press', 'Curl']);

    expect(moveItem(list, 3, 1)).toBe(true);
    expect(list).toEqual(['Remo', 'Curl', 'Sentadilla', 'Press']);

    expect(moveItem(list, 1, 1)).toBe(false);
    expect(moveItem(list, -1, 2)).toBe(false);
    expect(moveItem(list, 0, 4)).toBe(false);
    expect(list).toEqual(['Remo', 'Curl', 'Sentadilla', 'Press']);
  });
});

describe('live logger draft, judge & ai freshness (P0)', () => {
  it('inicia series nuevas con done=false y separa sessionId por rutina en el mismo día', () => {
    const settings = sanitizeSettings({
      routines: {
        Push: [{ name: 'Press de banca', sets: 3, reps: 8 }, { name: 'Elevaciones laterales', sets: 3, reps: 12 }],
        Leg: [{ name: 'Sentadilla Hack', sets: 3, reps: 10 }],
      },
    });
    const savedPush = {
      id: 'manual-2026-11-15-push-press de banca',
      sessionId: manualSessionId('2026-11-15', 'Push'),
      ts: Date.UTC(2026, 10, 15, 10, 0),
      date: '2026-11-15',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }],
    };
    const fakeState = {
      settings,
      strength: [savedPush],
      analysis: analyze([savedPush], settings),
    } as unknown as State;

    expect(manualSessionId('2026-11-15', 'Push')).toBe('manual-2026-11-15-push');
    expect(manualSessionId('2026-11-15', 'Leg')).toBe('manual-2026-11-15-leg');

    const pushDraft = initLogDraft(fakeState, 'Push', '2026-11-15');
    expect(pushDraft.dirty).toBe(false);
    expect(pushDraft.exercises[0]?.done).toBe(true);
    expect(pushDraft.exercises[0]?.sets.every((s) => s.done)).toBe(true);
    expect(pushDraft.exercises[1]?.done).toBe(false);
    expect(pushDraft.exercises[1]?.sets.every((s) => s.done === false)).toBe(true);

    const legDraft = initLogDraft(fakeState, 'Leg', '2026-11-15');
    expect(legDraft.sessionId).toBe('manual-2026-11-15-leg');
    expect(legDraft.exercises[0]?.done).toBe(false);
    expect(legDraft.exercises[0]?.sets.every((s) => s.done === false)).toBe(true);
  });

  it('interpola last.top en judge() y detecta informes IA obsoletos', () => {
    const verdict = judge([
      { date: '2026-11-01', sets: [{ w: 80, r: 8 }], top: 80, repsAtTop: 8, volume: 640, e1rm: 101.3 },
      { date: '2026-11-15', sets: [{ w: 30, r: 10 }], top: 30, repsAtTop: 10, volume: 300, e1rm: 40 },
    ]);
    expect(verdict.status).toBe('Cambio de carga');
    expect(verdict.prescription).toContain('(30 kg)');

    const settings = sanitizeSettings({
      ai: { date: '2026-11-10', byExercise: {} },
    });
    const fakeState = { settings } as unknown as State;
    expect(isAiFreshForEx(fakeState, { last: { date: '2026-11-10' } } as never)).toBe(true);
    expect(isAiFreshForEx(fakeState, { last: { date: '2026-11-15' } } as never)).toBe(false);
  });
});

describe('live workout & manual rest separation', () => {
  const makeState = (strengthRows: State['strength'] = []): State => {
    const settings = makePplSettings();
    return {
      tab: 'workout',
      strength: strengthRows,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strengthRows, settings),
      sel: {},
      perimeter: 'waist',
      muscleSel: '',
    };
  };

  it('sugiere la siguiente rutina en rotación en buildDayPickerItems y buildHomeViewModel', () => {
    const pushSession = {
      id: 's1',
      sessionId: 'manual-2026-11-10-Push',
      ts: Date.parse('2026-11-10T12:00:00Z'),
      date: '2026-11-10',
      ref: 'name:Press Banca',
      day: 'Push',
      sets: [{ w: 80, r: 8, restSec: 105 }],
    };
    const state = makeState([pushSession]);
    const routines = routineNames(state.settings);
    expect(suggestedNextRoutine(state, routines)).toBe('Pull');

    const items = buildDayPickerItems(state);
    expect(items.find((item) => item.day === 'Pull')?.isSuggested).toBe(true);
    expect(items.find((item) => item.day === 'Push')?.isSuggested).toBe(false);
    expect(items.find((item) => item.day === 'Push')?.lastDate).toBe('2026-11-10');

    expect(buildHomeViewModel(state).nextRoutine).toBe('Pull');
  });

  it('inicializa liveWorkout con info rápida y conserva restSec y rir en initLogDraft y parseBackup', () => {
    const state = makeState([
      {
        id: 's1',
        sessionId: 'manual-2026-11-10-Push',
        ts: Date.parse('2026-11-10T12:00:00Z'),
        date: '2026-11-10',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [
          { w: 80, r: 8, restSec: 110 },
          { w: 80, r: 8, restSec: 95, rir: 2 },
        ],
      },
    ]);

    const live = initLiveWorkout(state, 'Push');
    expect(live.exercises.length).toBeGreaterThan(1);

    const vm = buildLiveWorkoutViewModel(state, live);
    expect(vm.menuItems[0].infoLine).toContain('Obj 3×8');
    expect(vm.menuItems[0].infoLine).toContain('Últ. 80 kg × 8');

    const libreLive = initLiveWorkout(state, 'Libre');
    expect(libreLive.exercises).toEqual([]);
    expect(libreLive.pickerMode).toBe('add');

    // Round-trip de restSec en initLogDraft y parseBackup
    const logDraft = initLogDraft(state, 'Push', '2026-11-10', 'manual-2026-11-10-Push');
    expect(logDraft.exercises[0].sets[0].restSec).toBe(110);
    expect(logDraft.exercises[0].sets[1].restSec).toBe(95);

    const parsed = parseBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-11-10T12:00:00Z',
        strength: [
          {
            id: 'r1',
            sessionId: 's1',
            ts: 1700000000000,
            date: '2026-11-10',
            ref: 'name:Press Banca',
            sets: [
              { w: 80, r: 8, restSec: 95, rir: 2 },
              { w: 80, r: 8, restSec: -5 },
            ],
          },
        ],
        cardio: [],
        measures: [],
        settings: DEFAULT_SETTINGS,
      }),
    );
    expect(parsed.strength[0].sets[0].restSec).toBe(95);
    expect(parsed.strength[0].sets[0].rir).toBe(2);
    expect(parsed.strength[0].sets[1].restSec).toBeUndefined();
  });

  it('filtra el catálogo en Plan por nombre y músculo y mantiene DEFAULT_SETTINGS sin fases', () => {
    expect(DEFAULT_SETTINGS.phases).toEqual([]);

    const state = makeState();
    const byName = getPlanCatalogData(state, { query: 'hack' });
    expect(byName.countText).toMatch(/^\d+\/\d+$/);
    expect(byName.items.some((item) => item.name === 'Sentadilla hack')).toBe(true);
    expect(byName.items.some((item) => item.name === 'Press Banca')).toBe(false);

    const byMuscle = getPlanCatalogData(state, { query: 'bíceps' });
    expect(byMuscle.items.some((item) => item.primary === 'Bíceps' || item.secondary.includes('Bíceps'))).toBe(true);

    const noMatch = getPlanCatalogData(state, { query: 'xyznomatch123' });
    expect(noMatch.countText.startsWith('0/')).toBe(true);
    expect(noMatch.items).toEqual([]);
  });
});

describe('workout: descansos, FLIP, auto-marcado y orden real', () => {
  it('protege restRef al reordenar/iniciar descansos, Deshacer y borrado de sesión, e incluye Libre e IA normalizada', async () => {
    const settings = sanitizeSettings({
      routines: { Push: [{ name: 'Press de banca', sets: 2, reps: 10 }] },
      ai: { date: '2026-11-20', summary: 'Ok', byExercise: { 'press de banca': { status: 'Subiendo' } } },
    });
    expect(findAiExercise(settings.ai, 'Press de banca')?.status).toBe('Subiendo');

    const rows = [
      { id: 'f1', sessionId: 's-libre', ts: 1000, date: todayIso(), ref: 'name:Paseo del granjero', sets: [{ w: 20, r: 15, done: true }] },
      { id: 'f2', sessionId: 's-otro', ts: 2000, date: todayIso(), ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8, done: true }] },
    ];
    const analysis = analyze(rows, settings);
    const payload = buildPayload(analysis, [], settings, [], []);
    expect((payload.ejercicios as Record<string, { dia?: string }>)['Paseo del granjero'].dia).toBe('Libre');

    const state: State = {
      tab: 'workout', strength: rows, cardio: [], measures: [], wellbeing: [],
      settings, analysis, sel: {}, perimeter: 'arms', muscleSel: 'Pecho',
      liveWorkout: {
        date: todayIso(), day: 'Push', startedAt: 12345, curIdx: 0, targetRestSec: 90,
        restStartedAt: Date.now() - 45000, restUntil: Date.now() + 45000, restRef: { ei: 0, si: 0 },
        pickerMode: 'add',
        exercises: [
          { name: 'Press de banca', done: true, note: '', sets: [{ w: 80, r: 10, done: true }, { w: 80, r: 10, done: false }] },
        ],
      },
    };
    const restActions = createWorkoutRestActions(() => state.liveWorkout, (l) => { state.liveWorkout = l; });
    restActions.startRest(60);
    // startRest sella primero el descanso previo de la serie 0
    expect(state.liveWorkout?.exercises[0].sets[0].restSec).toBeGreaterThanOrEqual(40);

    // Deshacer tras cambiar de sesión ya no inserta en otra sesión
    let undoFn: (() => void) | undefined;
    const setActions = createWorkoutSetActions(
      () => state.liveWorkout,
      () => {},
      (l) => { state.liveWorkout = l; },
      (_m, act) => { undoFn = act?.onAction; },
    );
    setActions.delSet(0, 1);
    expect(state.liveWorkout?.exercises[0].sets).toHaveLength(1);
    state.liveWorkout = { ...state.liveWorkout!, startedAt: 99999 };
    undoFn?.();
    expect(state.liveWorkout?.exercises[0].sets).toHaveLength(1);

    // Picker desplaza restRef al insertar por delante y canonicaliza
    state.liveWorkout = {
      ...state.liveWorkout!,
      curIdx: 0, pickerMode: 'add', restRef: { ei: 0, si: 0 },
      exercises: [{ name: 'Press de banca', done: false, note: '', sets: [{ w: 80, r: 10, done: false }] }],
    };
    const picker = createWorkoutPickerActions(() => state, () => state.liveWorkout, (l) => { state.liveWorkout = l; }, () => {});
    picker.pickExercise('  aperturas en máquina  ');
    expect(state.liveWorkout?.exercises[1].name).toBe('Aperturas en máquina');
    expect(state.liveWorkout?.restRef).toEqual({ ei: 0, si: 0 });
    state.liveWorkout = { ...state.liveWorkout!, curIdx: 0, pickerMode: 'swap', restRef: { ei: 0, si: 0 } };
    picker.pickExercise('Fondos en paralelas');
    expect(state.liveWorkout?.restRef).toBeUndefined();

    // logSetActions.delSet Deshacer ignora si cambió de sesión
    let logDraftState = initLogDraft(state, 'Push', todayIso(), 's-otro');
    let logUndo: (() => void) | undefined;
    const logSet = createLogSetActions(() => logDraftState, (d) => { if (d) logDraftState = d; }, (_m, a) => { logUndo = a?.onAction; });
    logSet.delSet(0, 0);
    // Forzamos cambio de borrador antes de Deshacer
    logDraftState = { ...logDraftState, date: '2026-10-01', sessionId: 'otra' };
    const lenAfterSwitch = logDraftState.exercises[0]?.sets.length ?? 0;
    logUndo?.();
    expect(logDraftState.exercises[0]?.sets.length ?? 0).toBe(lenAfterSwitch);

    // deleteHistorySession no borra filas de otra sesión de la misma fecha cuando sessionId no tiene match
    let deletedCalled = false;
    const histActions = createLogHistoryActions(
      {
        getState: () => state,
        commitDraft: (d) => { state.logDraft = d; },
        reload: async () => {},
        setTab: () => {},
        queueSync: () => {},
        toast: () => {},
        askConfirm: async () => { deletedCalled = true; return true; },
      },
      () => logDraftState,
      async () => true,
    );
    await histActions.deleteHistorySession('sid-inexistente', todayIso());
    expect(deletedCalled).toBe(false);
  });

  it('judge usa salto +2,5 kg <80 kg y +5 kg >=80 kg y reconoce Progresando (+X reps)', () => {
    // < 80 kg sube +2,5 kg
    const sub80 = judge([
      { date: '2026-11-10', sets: [{ w: 60, r: 8 }, { w: 60, r: 8 }], top: 60, repsAtTop: 8, volume: 960, e1rm: 76 },
    ], { name: 'Press de banca', sets: 2, reps: 8 });
    expect(sub80.status).toBe('Subir carga');
    expect(sub80.prescription).toContain('62.5 kg');

    // >= 80 kg sube +5 kg
    const over80 = judge([
      { date: '2026-11-10', sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }], top: 80, repsAtTop: 8, volume: 1280, e1rm: 101.3 },
    ], { name: 'Press de banca', sets: 2, reps: 8 });
    expect(over80.status).toBe('Subir carga');
    expect(over80.prescription).toContain('85 kg');

    // Progresando (+1 rep) al mismo peso sin llegar al objetivo ni récord e1RM
    const repProg = judge([
      { date: '2026-11-01', sets: [{ w: 70, r: 9 }, { w: 70, r: 8 }], top: 70, repsAtTop: 9, volume: 1190, e1rm: 91 },
      { date: '2026-11-05', sets: [{ w: 70, r: 6 }, { w: 70, r: 6 }], top: 70, repsAtTop: 6, volume: 840, e1rm: 84 },
      { date: '2026-11-10', sets: [{ w: 70, r: 7 }, { w: 70, r: 7 }], top: 70, repsAtTop: 7, volume: 980, e1rm: 86.3 },
    ], { name: 'Press de banca', sets: 3, reps: 10 });
    expect(repProg.status).toBe('Progresando (+1 rep)');
    expect(repProg.statusColor).toBe('emeraldGreen');

    const settings = makePplSettings();
    const today = todayIso();
    const strength = [
      { id: 'j1', sessionId: 'sj1', ts: 1, date: todayIso(new Date(Date.now() - 864e5)), ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 70, r: 6 }, { w: 70, r: 6 }] },
      { id: 'j2', sessionId: 'sj2', ts: 2, date: today, ref: 'name:Press de banca', day: 'Push' as const, sets: [{ w: 70, r: 7 }, { w: 70, r: 7 }] },
    ];
    const state: State = {
      tab: 'home',
      strength,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    const exStats = state.analysis.exercises.get('Press de banca')!;
    expect(describeStatus(exStats)).toContain('superaste tus repeticiones máximas con 70 kg');
  });

  it('auto-marca series editadas, toggleAllSets y avisa si hay notas sin marcar al guardar', async () => {
    const settings = makePplSettings();
    let draft = initLogDraft(
      {
        tab: 'log',
        strength: [],
        cardio: [],
        measures: [],
        wellbeing: [],
        settings,
        analysis: analyze([], settings),
        sel: {},
        perimeter: 'arms',
        muscleSel: 'Pecho',
      },
      'Push',
      todayIso(),
    );
    const commits: number[] = [];
    const inputActions = createLogInputActions(
      () => draft,
      (d) => { if (d) draft = d; },
      (d) => { if (d) draft = d; commits.push(1); },
    );
    const setActions = createLogSetActions(
      () => draft,
      (d) => { if (d) draft = d; commits.push(1); },
      () => {},
    );

    expect(draft.exercises[0].sets[0].done).toBe(false);
    inputActions.stepWeight(0, 0, 2.5);
    expect(draft.exercises[0].sets[0].done).toBe(true);

    inputActions.updateReps(0, 0, '0', true);
    expect(draft.exercises[0].sets[0].done).toBe(false);
    inputActions.updateReps(0, 0, '8', false);
    expect(draft.exercises[0].sets[0].done).toBe(true);
    expect(commits.length).toBeGreaterThanOrEqual(3);

    setActions.addSet(0);
    expect(draft.exercises[0].sets[draft.exercises[0].sets.length - 1].done).toBe(true);

    setActions.applyTargetWeight(1, 50);
    expect(draft.exercises[1].sets.every((s) => s.w === 50 && s.done)).toBe(true);

    setActions.toggleAllSets();
    expect(draft.exercises.every((ex) => ex.sets.every((s) => s.done))).toBe(true);
    setActions.toggleAllSets();
    expect(draft.exercises.every((ex) => ex.sets.every((s) => !s.done))).toBe(true);

    // Ejercicio 0 marcado, ejercicio 1 con nota pero sin series marcadas -> pregunta antes de guardar
    setActions.toggleExercise(0);
    inputActions.updateNote(1, 'Molestia leve en hombro');
    const confirms: string[] = [];
    const histActions = createLogHistoryActions(
      {
        getState: () => ({
          tab: 'log',
          strength: [],
          cardio: [],
          measures: [],
          wellbeing: [],
          settings,
          analysis: analyze([], settings),
          sel: {},
          perimeter: 'arms',
          muscleSel: 'Pecho',
          logDraft: draft,
        }),
        commitDraft: (d) => { if (d) draft = d; },
        reload: async () => {},
        setTab: () => {},
        queueSync: () => {},
        toast: () => {},
        askConfirm: async (opts) => {
          confirms.push(opts.message);
          return false;
        },
      },
      () => draft,
      async () => true,
    );
    await histActions.saveSession();
    expect(confirms).toHaveLength(1);
    expect(confirms[0]).toContain(draft.exercises[1].name);
  });

  it('calcula comparativa de ejercicio completado, último ejercicio, volumen por perfil y veredictos de Inicio', () => {
    const today = todayIso();
    const prevDate = todayIso(new Date(Date.now() - 14 * 864e5));
    const settings = makePplSettings({
      profile: { experience: 'beginner', daysPerWeek: 3, goal: 'recomp', sex: 'hombre', age: 28, height: 176 },
      notes: { 'Press de banca': 'Escápulas atrás' },
    });
    const strength = [
      {
        id: 's-prev-1',
        sessionId: 'sess-prev-1',
        ts: Date.parse(`${prevDate}T10:00:00Z`),
        date: prevDate,
        ref: 'name:Press de banca',
        day: 'Push' as const,
        avgHr: 128,
        sets: [
          { w: 70, r: 8, done: true },
          { w: 70, r: 8, done: true },
        ],
      },
      {
        id: 's-cur-2',
        sessionId: 'sess-cur-2',
        ts: Date.parse(`${today}T10:00:00Z`),
        date: today,
        ref: 'name:Press de banca',
        day: 'Push' as const,
        avgHr: 132,
        sets: [
          { w: 75, r: 8, done: true },
          { w: 75, r: 8, done: true },
        ],
      },
    ];
    const measures = [
      { date: prevDate, weight: 76, bf: 18 },
      { date: today, weight: 75.2, bf: 17.4 },
    ];
    const state: State = {
      tab: 'workout',
      strength,
      cardio: [],
      measures,
      wellbeing: [],
      settings,
      analysis: analyze(strength, settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const liveIdle = initLiveWorkout(state, 'Push');

    // Comparativa frente a sesión anterior + último ejercicio también marca lastCompletedExIdx
    const cmpUp = buildExerciseCompletionSummary(state, {
      name: 'Press de banca',
      done: true,
      note: '',
      sets: [
        { w: 77.5, r: 8, done: true },
        { w: 77.5, r: 8, done: true },
      ],
    });
    expect(cmpUp.comparisonText).toContain('+2,5 kg máx');
    expect(cmpUp.tone).toBe('emerald');

    const cmpWithWarmup = buildExerciseCompletionSummary(state, {
      name: 'Press de banca',
      done: true,
      note: '',
      sets: [
        { w: 40, r: 10, done: true, kind: 'W' },
        { w: 77.5, r: 8, done: true },
        { w: 77.5, r: 8, done: true },
      ],
    });
    expect(cmpWithWarmup.setsCount).toBe(2);
    expect(cmpWithWarmup.totalReps).toBe(16);
    expect(cmpWithWarmup.totalVolume).toBe(cmpUp.totalVolume);
    expect(cmpWithWarmup.topWeight).toBe(77.5);

    const cmpFirst = buildExerciseCompletionSummary(state, {
      name: 'Fondos',
      done: true,
      note: '',
      sets: [{ w: 0, r: 10, done: true }],
    });
    expect(cmpFirst.comparisonText).toBe('Primera sesión registrada');
    expect(cmpFirst.tone).toBe('blue');

    const singleExLive = {
      ...liveIdle,
      exercises: [{ name: 'Press de banca', done: false, note: '', sets: [{ w: 77.5, r: 8, done: false }] }],
    };
    const toggledFinal = applyToggleLiveSet(singleExLive, 0, 0, () => {});
    expect(toggledFinal.nextLive.lastCompletedExIdx).toBe(0);

    // Volumen unificado (6-16 para principiante / <=3d y 8-20 en general)
    expect(volumeRangeForProfile({ experience: 'beginner', daysPerWeek: 4 })).toEqual({ min: 6, max: 16, isLightPlan: true });
    expect(volumeRangeForProfile({ experience: 'intermediate', daysPerWeek: 4 })).toEqual({ min: 8, max: 20, isLightPlan: false });

    // Veredictos derivados para Inicio
    const homeVm = buildHomeViewModel({ ...state, tab: 'home' });
    expect(homeVm.exVerdict).toContain('+5 kg en tu máximo en este periodo');
    expect(homeVm.bodyVerdict).toContain('−0,8 kg de peso en este periodo');
  });

  it('guarda y conserva el orden real de ejecución de los ejercicios en En vivo, análisis y Registrar hecho', () => {
    const today = todayIso();
    const settings = makePplSettings();
    const state: State = {
      tab: 'workout',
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

    const live = initLiveWorkout(state, 'Push');
    const ex0 = live.exercises[0].name;
    const ex1 = live.exercises[1].name;

    // Completa primero el ejercicio 1 y luego el ejercicio 0
    const step1 = applyToggleLiveSet(live, 1, 0, () => {}).nextLive;
    const step2 = applyToggleLiveSet(step1, 0, 0, () => {}).nextLive;
    expect(step2.exercises[1].meta?.ts).toBeTypeOf('number');
    expect(step2.exercises[0].meta?.ts).toBeGreaterThan(step2.exercises[1].meta!.ts!);

    // Desmarcar todas las series de ex0 borra su ts; al volver a marcarlo obtiene un ts posterior
    const uncheck = applyToggleLiveSet(step2, 0, 0, () => {}).nextLive;
    expect(uncheck.exercises[0].meta?.ts).toBeUndefined();

    // analyze() e initLogDraft() preservan el orden cronológico real (ts ascendente)
    const savedRows = [
      {
        id: `live-${today}-0`,
        sessionId: `live-${today}-push`,
        ts: step2.exercises[0].meta!.ts!,
        date: today,
        ref: `name:${ex0}`,
        day: 'Push' as const,
        sets: [{ w: 60, r: 8, done: true }],
      },
      {
        id: `live-${today}-1`,
        sessionId: `live-${today}-push`,
        ts: step2.exercises[1].meta!.ts!,
        date: today,
        ref: `name:${ex1}`,
        day: 'Push' as const,
        sets: [{ w: 20, r: 10, done: true }],
      },
    ];
    const analyzed = analyze(savedRows, settings);
    expect(analyzed.sessions[0]?.exercises).toEqual([ex1, ex0]);

    const reopened = initLogDraft({ ...state, strength: savedRows, analysis: analyzed }, 'Push', today, `live-${today}-push`);
    expect(reopened.exercises.slice(0, 2).map((e) => e.name)).toEqual([ex1, ex0]);

    // Reordenar en Registrar hecho actualiza los ts para persistir el nuevo orden
    let draft = reopened;
    const setActions = createLogSetActions(() => draft, (d) => { if (d) draft = d; }, () => {});
    setActions.moveExercise(0, 1);
    expect(draft.exercises.slice(0, 2).map((e) => e.name)).toEqual([ex0, ex1]);
    expect(draft.exercises[0].meta!.ts!).toBeLessThan(draft.exercises[1].meta!.ts!);
  });

  it('buildWorkoutSummary detecta extras de En vivo sin alterar la rutina', async () => {
    const settings = makePplSettings();
    const state: State = {
      tab: 'workout',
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
    const baseLive = initLiveWorkout(state, 'Push');
    const toasts: string[] = [];
    let currentState: State = { ...state, liveWorkout: { ...baseLive, pickerMode: 'add' } };
    const picker = createWorkoutPickerActions(
      () => currentState,
      () => currentState.liveWorkout,
      (next) => {
        currentState = { ...currentState, liveWorkout: next };
      },
      (msg) => toasts.push(msg),
    );
    await picker.pickExercise('Face pull');
    expect(toasts.at(-1)).toContain('solo a la sesión de hoy');

    const withDoneExtra = {
      ...currentState.liveWorkout!,
      exercises: currentState.liveWorkout!.exercises.map((ex) =>
        ex.name === 'Face pull'
          ? { ...ex, sets: [{ w: 20, r: 15, done: true }, { w: 20, r: 15, done: true }] }
          : ex,
      ),
    };
    const summary = buildWorkoutSummary(currentState, withDoneExtra, 1);
    expect(summary.extraExercises).toEqual([{ name: 'Face pull', sets: 2, reps: 15 }]);
    expect(currentState.settings.routines.Push.some((r) => r.name === 'Face pull')).toBe(false);
  });

  it('soporta tipos de serie (W/S/F/D), dropset sin descanso, pausa y descanso por ejercicio', () => {
    const cleanSet = sanitizeSettings({
      routines: {
        Push: [{ name: 'Press de banca', sets: 3, reps: 8, restSec: 180 }],
      },
    });
    expect(cleanSet.routines.Push[0].restSec).toBe(180);

    // 1. Dropset encadenado: completar serie con D pendiente debajo NO arranca descanso
    const baseState: State = {
      tab: 'workout',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: cleanSet,
      analysis: analyze([], cleanSet),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };
    let live = initLiveWorkout(baseState, 'Push');
    live = {
      ...live,
      exercises: [
        {
          name: 'Press de banca',
          done: false,
          note: '',
          sets: [
            { w: 40, r: 10, kind: 'W' },
            { w: 80, r: 8 },
            { w: 62.5, r: 8, kind: 'D' },
          ],
        },
      ],
    };
    const msgs: string[] = [];
    const r1 = applyToggleLiveSet(live, 0, 1, (m) => msgs.push(m), 180);
    expect(r1.nextLive.restUntil).toBeUndefined();
    expect(msgs.at(-1)).toContain('Drop');

    // Al completar la Drop sí arranca descanso usando restSec del ejercicio (180s)
    const r2 = applyToggleLiveSet(r1.nextLive, 0, 2, (m) => msgs.push(m), 180);
    expect(r2.nextLive.restUntil).toBeTypeOf('number');
    expect((r2.nextLive.restUntil! - r2.nextLive.restStartedAt!) / 1000).toBe(180);

    // 2. Pausa y -30s cuando quedan <= 30s termina el descanso
    let curLive: typeof live | undefined = r2.nextLive;
    const restAct = createWorkoutRestActions(() => curLive, (n) => { curLive = n; });
    restAct.togglePauseRest();
    expect(curLive?.restPausedRemSec).toBeGreaterThan(0);
    expect(curLive?.restUntil).toBeUndefined();
    restAct.adjustRest(-200);
    expect(curLive?.restPausedRemSec).toBeUndefined();
    expect(curLive?.restUntil).toBeUndefined();

    // Ajuste sincronizado desde notificación nativa usa exactRestUntilMs exacto
    const targetUntil = Date.now() + 75_000;
    restAct.startRest(90);
    restAct.adjustRest(15, targetUntil);
    expect(curLive?.restUntil).toBe(targetUntil);

    // Ajuste sincronizado con exactRestUntilMs también reanuda desde estado pausado
    restAct.togglePauseRest();
    expect(curLive?.restPausedRemSec).toBeGreaterThan(0);
    const resumeUntil = Date.now() + 80_000;
    restAct.adjustRest(15, resumeUntil);
    expect(curLive?.restPausedRemSec).toBeUndefined();
    expect(curLive?.restUntil).toBe(resumeUntil);

    restAct.adjustRest(-15, Date.now() - 10);
    expect(curLive?.restUntil).toBeUndefined();

    // 3. Calentamiento (W) excluido de volumen/e1RM y Drop (D) no infla series semanales
    const today = todayIso();
    const rows = [
      {
        id: 's1',
        sessionId: 'sess-1',
        ts: 1000,
        date: today,
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [
          { w: 40, r: 10, kind: 'W' as const },
          { w: 80, r: 8 },
          { w: 60, r: 10, kind: 'D' as const },
        ],
      },
    ];
    const an = analyze(rows, cleanSet);
    const bench = an.exercises.get('Press de banca')!;
    expect(bench.last?.volume).toBe(80 * 8 + 60 * 10);
    const vol = weeklyVolume(rows, cleanSet);
    const chestMap = vol.get('Pecho');
    const weekTotal = [...(chestMap?.values() ?? [])].reduce((a, b) => a + b, 0);
    expect(weekTotal).toBe(1.5);
  });

  it('soporta ejercicios con peso corporal (+BW / asistido), tipos de serie en Registrar hecho y deduplicación de alias/sesiones', () => {
    const s = makePplSettings({
      loadTypes: {
        dominadas: 'weighted',
        'curl de biceps': 'external',
        'invalido': 'otro' as never,
      },
    });
    expect(s.loadTypes).toEqual({ dominadas: 'weighted', 'curl de biceps': 'external' });
    expect(loadTypeOf('Dominadas', s)).toBe('weighted');
    expect(loadTypeOf('Fondos en paralelas', s)).toBe('weighted');
    expect(loadTypeOf('Dominadas asistidas', s)).toBe('assisted');
    expect(loadTypeOf('Press de banca', s)).toBe('external');

    const bw = latestBodyWeight([
      { date: '2026-11-10', weight: 77.5 },
      { date: '2026-11-20', weight: 78.4 },
    ]);
    expect(bw).toBe(78.4);
    expect(effectiveLoadKg(0, 'weighted', bw)).toBe(78.4);
    expect(effectiveLoadKg(10, 'weighted', bw)).toBe(88.4);
    expect(effectiveLoadKg(15, 'assisted', bw)).toBe(63.4);
    expect(effectiveLoadKg(60, 'external', bw)).toBe(60);

    const an = analyze([
      {
        id: 'h1',
        sessionId: 'sess-h1',
        ts: 1000,
        date: '2026-11-20',
        ref: 'name:Press de banca',
        note: 'Subir a 82,5 kg si salen limpias',
        sets: [
          { w: 40, r: 10, kind: 'W' },
          { w: 80, r: 8 },
          { w: 85, r: 5 },
        ],
      },
    ], s);
    const benchHist = an.exercises.get('Press de banca');
    expect(benchHist?.last?.top).toBe(85);
    expect(benchHist?.last?.volume).toBe(80 * 8 + 85 * 5);

    // Registrar hecho soporta tipos de serie (W/S/F/D) y dropsets
    let logDraft = initLogDraft({
      tab: 'log',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: s,
      analysis: an,
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    }, 'Push', '2026-11-27');
    const logActions = createLogSetActions(() => logDraft, (d) => { if (d) logDraft = d; }, () => {});
    logActions.setSetKind(0, 0, 'W');
    expect(logDraft.exercises[0].sets[0].kind).toBe('W');
    logActions.addDropSet(0, 1);
    expect(logDraft.exercises[0].sets[2].kind).toBe('D');

    // Deduplica series idénticas en la misma fecha al fusionar alias (ej. Sóleo sentado -> Elevación de gemelos sentado)
    const aliasSettings = sanitizeSettings({ aliases: { 'Sóleo sentado': 'Elevación de gemelos sentado' } });
    const dupRows = [
      { id: 'sh-1', sessionId: 'sh-s1', ts: 1000, date: '2026-11-24', ref: 'name:Sóleo sentado', avgHr: 118, durMin: 12, sets: [{ w: 25, r: 12 }, { w: 25, r: 12 }, { w: 25, r: 10 }] },
      { id: 'man-1', sessionId: 'man-s1', ts: 2000, date: '2026-11-24', ref: 'name:Elevación de gemelos sentado', sets: [{ w: 25, r: 12 }, { w: 25, r: 12 }, { w: 25, r: 10 }] },
    ];
    const dedupAn = analyze(dupRows, aliasSettings);
    expect(dedupAn.exercises.get('Elevación de gemelos sentado')?.last?.sets).toHaveLength(3);
    expect(dedupAn.exercises.get('Elevación de gemelos sentado')?.last?.avgHr).toBe(118);
    const dedupVol = weeklyVolume(dupRows, aliasSettings);
    expect([...(dedupVol.get('Gemelos')?.values() ?? [])].reduce((a, b) => a + b, 0)).toBe(3);

    // Detecta días con 2 sesiones de la misma rutina y prepara limpieza preservando telemetría
    const dupSessionRows = [
      { id: 'sh-1', sessionId: 'sh-1', ts: 1000, date: '2026-11-20', ref: 'name:Press de banca', day: 'Push', avgHr: 120, durMin: 72, kcal: 586, sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }] },
      { id: 'man-1', sessionId: 'man-1', ts: 2000, date: '2026-11-20', ref: 'name:Press de banca', day: 'Push', sets: [{ w: 80, r: 8 }, { w: 80, r: 8 }, { w: 80, r: 8 }] },
    ];
    const dupState = {
      tab: 'data',
      strength: dupSessionRows,
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: aliasSettings,
      analysis: analyze(dupSessionRows, aliasSettings),
      sel: {},
      perimeter: 'arms' as const,
      muscleSel: 'Pecho',
    };
    const groups = findDuplicateSessionGroups(dupState);
    expect(groups).toHaveLength(1);
    expect(groups[0].sessions.map((x) => x.sets)).toEqual([3, 2]);
    const planClean = buildSessionKeepCleanup(dupSessionRows, groups[0].sessions, 'man-1');
    expect(planClean.toDeleteIds).toEqual(['sh-1']);
    expect(planClean.toUpsert[0]?.avgHr).toBe(120);
    expect(planClean.toUpsert[0]?.durMin).toBe(72);
  });

  it('permite volver descartando el borrador desde Registrar hecho respetando dirty y prevTab', async () => {
    const s = sanitizeSettings({});
    const savedRow = {
      id: 'man-edit-1',
      sessionId: 'man-edit-1',
      ts: 1000,
      date: '2026-11-26',
      ref: 'name:Press de banca',
      day: 'Push',
      sets: [{ w: 80, r: 8 }],
    };
    const baseState: State = {
      tab: 'log',
      strength: [savedRow],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: s,
      analysis: analyze([savedRow], s),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
    };

    const newDraft = initLogDraft(baseState, 'Push', '2026-11-27');

    // discardDraft con borrador limpio: no pide confirmación, limpia logDraft y vuelve a home
    let curState: State = { ...baseState, logDraft: { ...newDraft, dirty: false } };
    let confirms = 0;
    const toasts: string[] = [];
    const makeActions = (confirmAnswer: boolean) =>
      createLogWorkoutActions({
        getState: () => curState,
        saveDraftOnly: (d) => { curState = { ...curState, logDraft: d }; },
        commitDraft: (d) => { curState = { ...curState, logDraft: d }; },
        reload: async () => {},
        setTab: (t) => { curState = { ...curState, tab: t }; },
        queueSync: () => {},
        toast: (m) => { toasts.push(m); },
        askConfirm: async () => { confirms += 1; return confirmAnswer; },
        openNoteModal: () => {},
        onStartLiveTab: () => {},
        onOpenExercisePicker: () => {},
      });

    await makeActions(true).discardDraft();
    expect(confirms).toBe(0);
    expect(curState.logDraft).toBeUndefined();
    expect(curState.tab).toBe('home');
    expect(toasts).toContain('Cambios sin guardar descartados.');

    // discardDraft con borrador sucio: si cancela mantiene borrador; si confirma descarta y vuelve a home
    curState = { ...baseState, tab: 'log', logDraft: { ...newDraft, dirty: true } };
    await makeActions(false).discardDraft();
    expect(confirms).toBe(1);
    expect(curState.logDraft).toBeDefined();
    expect(curState.tab).toBe('log');

    await makeActions(true).discardDraft();
    expect(confirms).toBe(2);
    expect(curState.logDraft).toBeUndefined();
    expect(curState.tab).toBe('home');

    // discardDraft vuelve a prevTab cuando se accedió desde otra pantalla (p. ej. adherence)
    curState = { ...baseState, tab: 'log', prevTab: 'adherence', logDraft: { ...newDraft, dirty: false } };
    await makeActions(true).discardDraft();
    expect(curState.logDraft).toBeUndefined();
    expect(curState.tab).toBe('adherence');
  });

  it('soporta superseries en vivo: enlazar, añadir nuevo, salto sin descanso a mitad de ronda y descanso al cerrarla', async () => {
    const s = makePplSettings();
    const live = initLiveWorkout(
      {
        tab: 'workout',
        strength: [],
        cardio: [],
        measures: [],
        wellbeing: [],
        settings: s,
        analysis: analyze([], s),
        sel: {},
        perimeter: 'arms',
        muscleSel: 'Pecho',
      },
      'Push',
    );
    let curState: State = {
      tab: 'workout',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings: s,
      analysis: analyze([], s),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      liveWorkout: live,
    };
    const toasts: string[] = [];
    const picker = createWorkoutPickerActions(
      () => curState,
      () => curState.liveWorkout,
      (next) => {
        curState = { ...curState, liveWorkout: next };
      },
      (msg) => {
        toasts.push(msg);
      },
    );

    // 1. Enlazar dos ejercicios existentes de la sesión (0 y 1)
    picker.linkSuperset(0, 1);
    expect(curState.liveWorkout?.exercises[0].supersetId).toBeTruthy();
    expect(curState.liveWorkout?.exercises[0].supersetId).toBe(curState.liveWorkout?.exercises[1].supersetId);
    expect(toasts.at(-1)).toContain('Superserie enlazada');

    // 2. ViewModel expone el compañero de superserie activo
    const linkedVm = buildLiveWorkoutViewModel(curState, curState.liveWorkout!);
    expect(linkedVm.supersetPartner?.idx).toBe(1);
    expect(linkedVm.supersetPartner?.name).toBe(curState.liveWorkout!.exercises[1].name);

    // 3. Re-enlazar 0 con 2 limpia el enlace previo de 1 (sin tríos ni huérfanos)
    if (curState.liveWorkout!.exercises.length >= 3) {
      picker.linkSuperset(0, 2);
      expect(curState.liveWorkout?.exercises[1].supersetId).toBeUndefined();
      expect(curState.liveWorkout?.exercises[0].supersetId).toBe(curState.liveWorkout?.exercises[2].supersetId);
    }

    // 4. Desvincular limpia ambos
    picker.unlinkSuperset(0);
    expect(curState.liveWorkout?.exercises[0].supersetId).toBeUndefined();
    expect(curState.liveWorkout?.exercises[2]?.supersetId).toBeUndefined();

    // 5. Añadir ejercicio rápido en superserie lo inserta en curIdx + 1 y lo enlaza manteniendo curIdx
    const prevCount = curState.liveWorkout!.exercises.length;
    picker.openPicker('superset');
    await picker.pickExercise('Face pull');
    expect(curState.liveWorkout?.exercises.length).toBe(prevCount + 1);
    expect(curState.liveWorkout?.curIdx).toBe(0);
    expect(curState.liveWorkout?.exercises[1].name).toBe('Face pull');
    expect(curState.liveWorkout?.exercises[0].supersetId).toBeTruthy();
    expect(curState.liveWorkout?.exercises[0].supersetId).toBe(curState.liveWorkout?.exercises[1].supersetId);

    // 6. Al marcar serie 1 de A (B tiene 0 hechas): salta a B sin arrancar descanso
    const stepA = applyToggleLiveSet(curState.liveWorkout!, 0, 0, (m) => toasts.push(m), 90);
    expect(stepA.nextLive.restUntil).toBeUndefined();
    expect(stepA.nextLive.curIdx).toBe(1);
    expect(stepA.advanced).toBe(true);
    expect(toasts.at(-1)).toContain('Superserie → pasa a Face pull');

    // 7. Al marcar serie 1 de B (A ya tiene 1): cierra la ronda, arranca descanso y vuelve a A
    const stepB = applyToggleLiveSet(stepA.nextLive, 1, 0, (m) => toasts.push(m), 90);
    expect(stepB.nextLive.restUntil).toBeDefined();
    expect(stepB.nextLive.curIdx).toBe(0);
    expect(stepB.advanced).toBe(true);
    expect(toasts.at(-1)).toContain('Ronda completada');
  });

  it('calcula tonelaje en vivo, sessionId en resumen y métricas de entreno 100% peso corporal', () => {
    const settings = makePplSettings();
    const state: State = {
      tab: 'workout',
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
    let live = initLiveWorkout(state, 'Push');
    live = {
      ...live,
      exercises: [
        {
          name: 'Press de banca',
          done: false,
          note: '',
          sets: [
            { w: 40, r: 10, kind: 'W', done: true },
            { w: 80, r: 8, done: true },
            { w: 80, r: 8, done: false },
          ],
        },
      ],
    };
    const vm = buildLiveWorkoutViewModel(state, live);
    expect(vm.tonnageKg).toBe(640);

    const summary = buildWorkoutSummary(state, live, 1, 'manual-2026-12-09-push');
    expect(summary.sessionId).toBe('manual-2026-12-09-push');

    // Entreno 100% peso corporal (0 kg): muestra Reps totales y delta frente a sesión previa
    const bwSettings = sanitizeSettings({ routines: { Pull: [{ name: 'Dominadas', sets: 2, reps: 10 }] } });
    const bwPrevRows = [{
      id: 'bw-prev-1', sessionId: 's-bw-prev', ts: Date.parse('2026-12-01T10:00:00Z'), date: '2026-12-01',
      ref: 'name:Dominadas', day: 'Pull', sets: [{ w: 0, r: 8 }, { w: 0, r: 8 }],
    }];
    const bwState: State = {
      ...state,
      strength: bwPrevRows,
      settings: bwSettings,
      analysis: analyze(bwPrevRows, bwSettings),
    };
    const bwSummary = buildWorkoutSummary(bwState, {
      date: '2026-12-09',
      day: 'Pull',
      startedAt: Date.now() - 600000,
      curIdx: 0,
      targetRestSec: 90,
      exercises: [{ name: 'Dominadas', done: true, note: '', sets: [{ w: 0, r: 10, done: true }, { w: 0, r: 10, done: true }] }],
    }, 1);
    expect(bwSummary.tonnageKg).toBe(0);
    expect(bwSummary.totalReps).toBe(20);
    expect(bwSummary.prevVolumeDelta?.label).toContain('+4 reps');
    expect(bwSummary.exerciseItems?.[0].isPr).toBe(true);
  });

  it('applyTargetWeight y showApplyBtn respetan series de calentamiento (W), descendentes (D) y completadas', () => {
    const settings = sanitizeSettings({
      routines: { Push: [{ name: 'Press de banca', sets: 3, reps: 8 }] },
      ai: {
        date: todayIso(),
        byExercise: { 'press de banca': { prescription: 'Sube a 85 kg en la próxima sesión' } },
      },
    });
    const baseSets = [
      { w: 40, r: 10, kind: 'W' as const, done: false },
      { w: 80, r: 8, done: true },
      { w: 80, r: 8, done: false },
      { w: 60, r: 10, kind: 'D' as const, done: false },
      { w: 80, r: 6, kind: 'F' as const, done: false },
    ];
    let live: LiveWorkout = {
      date: todayIso(),
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      targetRestSec: 90,
      exercises: [{ name: 'Press de banca', done: false, note: '', sets: structuredClone(baseSets) }],
    };
    const state: State = {
      tab: 'workout',
      strength: [],
      cardio: [],
      measures: [],
      wellbeing: [],
      settings,
      analysis: analyze([], settings),
      sel: {},
      perimeter: 'arms',
      muscleSel: 'Pecho',
      liveWorkout: live,
    };

    expect(exerciseContext(state, 'Push', live.exercises[0]).showApplyBtn).toBe(true);

    const liveActions = createWorkoutSetActions(
      () => live,
      (next) => { if (next) live = next; },
      (next) => { if (next) live = next; },
      () => {},
    );
    liveActions.applyTargetWeight(0, 85);

    expect(live.exercises[0].sets).toEqual([
      { w: 40, r: 10, kind: 'W', done: false },
      { w: 80, r: 8, done: true },
      { w: 85, r: 8, done: false },
      { w: 60, r: 10, kind: 'D', done: false },
      { w: 85, r: 6, kind: 'F', done: false },
    ]);
    expect(exerciseContext(state, 'Push', live.exercises[0]).showApplyBtn).toBe(false);

    let draft: LogDraft = {
      date: todayIso(),
      day: 'Push',
      exercises: [{ name: 'Press de banca', done: false, note: '', sets: structuredClone(baseSets) }],
    };
    const logActions = createLogSetActions(
      () => draft,
      (next) => { if (next) draft = next; },
      () => {},
    );
    logActions.applyTargetWeight(0, 85);

    expect(draft.exercises[0].sets).toEqual([
      { w: 40, r: 10, kind: 'W', done: false },
      { w: 80, r: 8, done: true },
      { w: 85, r: 8, done: true },
      { w: 60, r: 10, kind: 'D', done: false },
      { w: 85, r: 6, kind: 'F', done: true },
    ]);
  });

  it('auto-rellena peso en series de trabajo pendientes a 0 kg sin tocar calentamiento, descendentes ni pesos existentes', () => {
    let live: LiveWorkout = {
      date: todayIso(),
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        {
          name: 'Press de banca',
          done: false,
          note: '',
          sets: [
            { w: 0, r: 12, kind: 'W', done: false },
            { w: 0, r: 8, done: false },
            { w: 0, r: 8, done: false },
            { w: 50, r: 8, done: false },
            { w: 0, r: 10, kind: 'D', done: false },
            { w: 0, r: 6, kind: 'F', done: false },
          ],
        },
      ],
    };
    const actions = createWorkoutSetActions(
      () => live,
      (next) => { if (next) live = next; },
      (next) => { if (next) live = next; },
      () => {},
    );

    // Calentamiento NO propaga peso a series de trabajo
    actions.updateWeight(0, 0, '30', true);
    expect(live.exercises[0].sets.map((s) => s.w)).toEqual([30, 0, 0, 50, 0, 0]);

    // Tecleo intermedio (finalize=false) no propaga todavía
    actions.updateWeight(0, 1, '60', false);
    expect(live.exercises[0].sets[2].w).toBe(0);

    // Confirmar peso en serie de trabajo (finalize=true) propaga solo a S/F pendientes en 0 kg
    actions.updateWeight(0, 1, '60', true);
    expect(live.exercises[0].sets.map((s) => s.w)).toEqual([30, 60, 60, 50, 0, 60]);

    // Marcar serie con peso ajustado también propaga a las siguientes series de trabajo en 0 kg
    live = {
      ...live,
      exercises: [
        {
          name: 'Sentadilla',
          done: false,
          note: '',
          sets: [
            { w: 0, r: 8, done: false },
            { w: 0, r: 8, done: false },
            { w: 0, r: 10, kind: 'D' as const, done: false },
          ],
        },
      ],
    };
    actions.stepWeight(0, 0, 40);
    expect(live.exercises[0].sets.map((s) => s.w)).toEqual([40, 0, 0]);
    const toggled = applyToggleLiveSet(live, 0, 0, () => {});
    expect(toggled.nextLive.exercises[0].sets.map((s) => s.w)).toEqual([40, 40, 0]);
  });

  it('calcDropWeight y addDropSet respetan el weightStep del ejercicio (En vivo y Registrar hecho)', () => {
    expect(calcDropWeight(0, 2.5)).toBe(0);
    expect(calcDropWeight(100, 5)).toBe(80);
    expect(calcDropWeight(80, 5)).toBe(65);
    expect(calcDropWeight(10, 5)).toBe(5);
    expect(calcDropWeight(26, 2)).toBe(20);
    expect(calcDropWeight(14, 1)).toBe(11);

    let live: LiveWorkout = {
      date: todayIso(),
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        { name: 'Jalón', done: false, note: '', sets: [{ w: 10, r: 10, done: false }] },
      ],
    };
    const liveSets = createWorkoutSetActions(
      () => live,
      (n) => { if (n) live = n; },
      (n) => { if (n) live = n; },
      () => {},
    );
    liveSets.addDropSet(0, 0, 5);
    expect(live.exercises[0].sets[1]).toEqual({ w: 5, r: 10, kind: 'D', done: false });

    let draft: LogDraft = {
      date: todayIso(),
      day: 'Push',
      exercises: [
        { name: 'Jalón', done: false, note: '', sets: [{ w: 10, r: 10, done: true }] },
      ],
    };
    const logSets = createLogSetActions(() => draft, (n) => { if (n) draft = n; }, () => {});
    logSets.addDropSet(0, 0, 5);
    expect(draft.exercises[0].sets[1]).toEqual({ w: 5, r: 10, kind: 'D', done: true });
  });

  it('detectSetPr y computeSetPrBadges detectan peso, 1RM, reps BW y tiempo sin duplicados ni calentamiento', () => {
    const prevWeighted = [
      { date: '2026-11-01', top: 80, repsAtTop: 8, volume: 640, e1rm: 101.3, sets: [{ w: 80, r: 8 }] },
    ];
    const baseline = buildExercisePrBaseline(prevWeighted);
    expect(detectSetPr({ w: 90, r: 5, kind: 'W', done: true }, baseline, 'external')).toBeNull();
    expect(detectSetPr({ w: 82.5, r: 5, done: false }, baseline, 'external')).toBeNull();
    expect(detectSetPr({ w: 82.5, r: 5, done: true }, baseline, 'external')).toBe('weight');
    expect(detectSetPr({ w: 80, r: 9, done: true }, baseline, 'external')).toBe('e1rm');
    expect(detectSetPr({ w: 80, r: 8, done: true }, baseline, 'external')).toBeNull();

    // Sin historial previo no marca PR
    expect(computeSetPrBadges([{ w: 80, r: 8, done: true }], [], 'external')).toEqual([null]);

    // Series empatadas no duplican el badge, pero una serie posterior superior sí
    expect(
      computeSetPrBadges(
        [
          { w: 82.5, r: 8, done: true },
          { w: 82.5, r: 8, done: true },
          { w: 82.5, r: 9, done: true },
        ],
        prevWeighted,
        'external',
      ),
    ).toEqual(['weight', null, 'e1rm']);

    // Peso corporal (reps) y por tiempo
    const prevBw = [
      { date: '2026-11-01', top: 0, repsAtTop: 12, volume: 0, e1rm: 0, sets: [{ w: 0, r: 12 }] },
    ];
    expect(computeSetPrBadges([{ w: 0, r: 13, done: true }], prevBw, 'external')).toEqual(['reps']);
    const prevTimed = [
      { date: '2026-11-01', top: 0, repsAtTop: 45, volume: 45, e1rm: 0, sets: [{ w: 0, r: 45 }] },
    ];
    expect(computeSetPrBadges([{ w: 0, r: 60, done: true }], prevTimed, 'external', true)).toEqual(['time']);
  });

  it('applyToggleLiveSet emite PR inmediato, guarda restTotalSec y respeta deferAutoAdvance', () => {
    const toasts: string[] = [];
    const live: LiveWorkout = {
      date: todayIso(),
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      targetRestSec: 90,
      exercises: [
        { name: 'Press de banca', done: false, note: '', sets: [{ w: 82.5, r: 8, done: false }] },
        { name: 'Aperturas', done: false, note: '', sets: [{ w: 20, r: 12, done: false }] },
      ],
    };

    const res = applyToggleLiveSet(live, 0, 0, (m) => toasts.push(m), 120, {
      deferAutoAdvance: true,
      prContext: {
        prevSessions: [
          { date: '2026-11-01', top: 80, repsAtTop: 8, volume: 640, e1rm: 101.3, sets: [{ w: 80, r: 8 }] },
        ],
        loadType: 'external',
        isTimed: false,
      },
    });
    expect(res.changed).toBe(true);
    expect(res.advanced).toBe(false);
    expect(res.prKind).toBe('weight');
    expect(res.nextLive.curIdx).toBe(0);
    expect(res.nextLive.lastCompletedExIdx).toBeUndefined();
    expect(res.nextLive.restTotalSec).toBe(120);
    expect(toasts.some((m) => m.includes('PR'))).toBe(true);
  });

  it('createWorkoutRestActions mantiene y expande restTotalSec al ajustar ±15s y lo limpia al detener', () => {
    let live: LiveWorkout | undefined = {
      date: todayIso(),
      day: 'Push',
      startedAt: Date.now(),
      curIdx: 0,
      targetRestSec: 90,
      exercises: [{ name: 'Press de banca', done: true, note: '', sets: [{ w: 80, r: 8, done: true }] }],
    };
    const rest = createWorkoutRestActions(() => live, (n) => { live = n; });

    rest.startRest(90);
    expect(live?.restTotalSec).toBe(90);

    // Sumar +15s inmediatamente después de iniciar expande restTotalSec a ~105s
    rest.adjustRest(15);
    expect((live?.restTotalSec ?? 0) >= 104).toBe(true);

    // Restar -15s conserva el total máximo alcanzado
    const expandedTotal = live?.restTotalSec;
    rest.adjustRest(-15);
    expect(live?.restTotalSec).toBe(expandedTotal);

    // Detener limpia restTotalSec
    rest.stopRest();
    expect(live?.restTotalSec).toBeUndefined();
  });

  it('matchPrevSetsByRole empareja referencias Ant. por rol (W, D y S/F) sin desplazar series efectivas', () => {
    const prevMainOnly = [
      { w: 80, r: 8 },
      { w: 80, r: 8 },
      { w: 80, r: 7 },
    ];
    // Insertar drop entre S2 y S3 no desplaza la referencia de S3
    const withDrop = [
      { w: 82.5, r: 8 },
      { w: 82.5, r: 8 },
      { w: 65, r: 8, kind: 'D' as const },
      { w: 82.5, r: 7 },
    ];
    expect(matchPrevSetsByRole(withDrop, prevMainOnly)).toEqual([
      prevMainOnly[0],
      prevMainOnly[1],
      undefined,
      prevMainOnly[2],
    ]);

    // Añadir calentamiento arriba no desplaza S1..S3 cuando la sesión previa no tenía W
    const withWarmup = [
      { w: 40, r: 8, kind: 'W' as const },
      { w: 60, r: 5, kind: 'W' as const },
      { w: 82.5, r: 8 },
      { w: 82.5, r: 8 },
      { w: 82.5, r: 7 },
    ];
    expect(matchPrevSetsByRole(withWarmup, prevMainOnly)).toEqual([
      undefined,
      undefined,
      prevMainOnly[0],
      prevMainOnly[1],
      prevMainOnly[2],
    ]);

    // Con W, D y S/F en la sesión previa empareja cada rol por separado
    const prevMixed = [
      { w: 40, r: 8, kind: 'W' as const },
      { w: 80, r: 8 },
      { w: 60, r: 10, kind: 'D' as const },
      { w: 80, r: 7, kind: 'F' as const },
    ];
    const curMixed = [
      { w: 45, r: 8, kind: 'W' as const },
      { w: 82.5, r: 8 },
      { w: 82.5, r: 7 },
      { w: 65, r: 10, kind: 'D' as const },
    ];
    expect(matchPrevSetsByRole(curMixed, prevMixed)).toEqual([
      prevMixed[0],
      prevMixed[1],
      prevMixed[3],
      prevMixed[2],
    ]);
  });
});
