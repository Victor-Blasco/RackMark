import { h } from 'preact';
import renderToString from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { ModalHost } from '../src/components/modals/ModalHost';
import { SessionDetailModal } from '../src/components/modals/SessionDetailModal';
import { ExerciseCardMenu } from '../src/components/workout/ExerciseCardMenu';
import { analyze, loadTypeOf, weeklyVolume } from '../src/lib/analysis';
import { sanitizeSettings } from '../src/lib/db';
import { todayIso } from '../src/lib/seed';
import { createAnalyticsActions } from '../src/store/analyticsActions';
import { createLogWorkoutActions } from '../src/store/logActions';
import { initLogDraft } from '../src/store/logSelectors';
import { buildSessionDetail } from '../src/store/sessionDetailSelectors';
import { buildVolumeDetail } from '../src/store/volumeDetailSelectors';
import type { LogDraft, StrengthRow } from '../src/types';
import type { State } from '../src/ui/shared';
import { AdherenceView } from '../src/views/AdherenceView';
import { LogWorkoutView } from '../src/views/LogWorkoutView';
import { VolumeView } from '../src/views/VolumeView';
import { makePplSettings } from './helpers/makeState';

function makeBaseState(rows: StrengthRow[], weight = 80): State {
  const settings = makePplSettings();
  const measures = [{ date: '2026-11-20', weight }];
  return {
    tab: 'adherence',
    strength: rows,
    cardio: [],
    measures,
    wellbeing: [],
    settings,
    analysis: analyze(rows, settings, measures),
    sel: {},
    perimeter: 'arms',
    muscleSel: 'Pecho',
    ranges: { volume: '3M', adherence: '1M' },
  };
}

describe('paridad en Registrar hecho, defaults de carga, detalle de sesión y enlaces', () => {
  it('aplica DEFAULT_LOAD_TYPES ampliado para ejercicios corporales, asistidos y externos', () => {
    const settings = sanitizeSettings({});
    expect(loadTypeOf('Dominadas', settings)).toBe('weighted');
    expect(loadTypeOf('Flexiones', settings)).toBe('weighted');
    expect(loadTypeOf('Elevación de piernas colgado', settings)).toBe('weighted');
    expect(loadTypeOf('Plancha', settings)).toBe('weighted');
    expect(loadTypeOf('Rueda abdominal', settings)).toBe('weighted');
    expect(loadTypeOf('Dominadas asistidas', settings)).toBe('assisted');
    expect(loadTypeOf('Jalón al pecho', settings)).toBe('external');
    expect(loadTypeOf('Press de banca', settings)).toBe('external');
  });

  it('calcula tonnageKg en analyze() y desglose por grupo muscular sin duplicar tonelaje en buildSessionDetail()', () => {
    const rows: StrengthRow[] = [
      {
        id: 'r-bench',
        sessionId: 'sess-push-1',
        ts: 1,
        date: '2026-11-25',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [
          { w: 40, r: 8, kind: 'W' },
          { w: 80, r: 10 },
          { w: 80, r: 10 },
        ],
      },
      {
        id: 'r-dips',
        sessionId: 'sess-push-1',
        ts: 2,
        date: '2026-11-25',
        ref: 'name:Fondos en paralelas',
        day: 'Push',
        sets: [{ w: 10, r: 10 }],
      },
    ];
    const state = makeBaseState(rows, 80);

    // Press de banca: 2*(80*10) = 1600 kg (calentamiento W excluido del tonelaje de trabajo).
    // Fondos en paralelas (weighted, BW=80): (80+10)*10 = 900 kg. Total = 2500 kg.
    const sess = state.analysis.sessions.find((s) => s.id === 'sess-push-1');
    expect(sess?.tonnageKg).toBe(2500);
    expect(sess?.sets).toBe(3);

    const detail = buildSessionDetail(state, 'sess-push-1');
    expect(detail).not.toBeNull();
    expect(detail?.totalSets).toBe(3);
    expect(detail?.totalTonnageKg).toBe(2500);
    expect(detail?.exerciseCount).toBe(2);

    const pecho = detail?.muscles.find((m) => m.muscle === 'Pecho');
    const triceps = detail?.muscles.find((m) => m.muscle === 'Tríceps');
    // Pecho es principal en ambos: 2 + 1 = 3 series efectivas, y recibe los 2500 kg (100%).
    expect(pecho?.effectiveSets).toBe(3);
    expect(pecho?.tonnageKg).toBe(2500);
    expect(pecho?.pctTonnage).toBe(100);
    // Tríceps es apoyo en ambos: 3 * 0,5 = 1,5 series efectivas, sin duplicar el tonelaje (0 kg).
    expect(triceps?.effectiveSets).toBe(1.5);
    expect(triceps?.tonnageKg).toBe(0);

    const modalHtml = renderToString(
      h(SessionDetailModal, {
        detail,
        onEditSession: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(modalHtml).toContain('Series totales');
    expect(modalHtml).toContain('2500 kg');
    expect(modalHtml).toContain('Por grupo muscular');
    expect(modalHtml).toContain('Pecho');
    expect(modalHtml).toContain('Editar sesión');
  });

  it('soporta superseries y setLoadType en logActions y recicla SetRow/RIR oculto en LogWorkoutView', () => {
    const state = makeBaseState([]);
    state.tab = 'log';
    state.logDraft = initLogDraft(state, 'Push', '2026-11-26');
    let currentDraft: LogDraft | undefined = state.logDraft;
    const toast = vi.fn();
    const setLoadType = vi.fn();

    const actions = createLogWorkoutActions({
      getState: () => ({ ...state, logDraft: currentDraft }),
      saveDraftOnly: (d) => { currentDraft = d; },
      commitDraft: (d) => { currentDraft = d; },
      reload: async () => {},
      setTab: vi.fn(),
      queueSync: vi.fn(),
      toast,
      askConfirm: async () => true,
      openNoteModal: vi.fn(),
      setLoadType,
      onStartLiveTab: vi.fn(),
      onOpenExercisePicker: vi.fn(),
    });

    actions.linkSuperset(0, 1);
    expect(currentDraft?.exercises[0]?.supersetId).toBeTruthy();
    expect(currentDraft?.exercises[0]?.supersetId).toBe(currentDraft?.exercises[1]?.supersetId);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Superserie enlazada'));

    const linkedHtml = renderToString(h(LogWorkoutView, { state: { ...state, logDraft: currentDraft } }));
    expect(linkedHtml).toContain('Superserie');
    expect(linkedHtml).toContain('Esfuerzo y desc.');
    // El botón Esfuerzo y desc. no debe tener `sm:hidden`: se mantiene oculto bajo botón también en escritorio
    expect(linkedHtml).toMatch(/class="min-h-\[44px\] sm:min-h-\[34px\][^"]*">Esfuerzo y desc\./);
    expect(linkedHtml).not.toMatch(/sm:hidden[^"]*">Esfuerzo y desc\./);
    expect(linkedHtml).toContain('Quitar ');

    actions.unlinkSuperset(0);
    expect(currentDraft?.exercises[0]?.supersetId).toBeUndefined();
    expect(currentDraft?.exercises[1]?.supersetId).toBeUndefined();

    actions.setLoadType('Press de banca', 'weighted');
    expect(setLoadType).toHaveBeenCalledWith('Press de banca', 'weighted');

    // Añadir ejercicio nuevo directamente en superserie desde Registrar hecho
    actions.addExerciseInSuperset(0, 'Remo con barra');
    expect(currentDraft?.exercises.some((e) => e.name === 'Remo con barra')).toBe(true);
    const addedIdx = currentDraft?.exercises.findIndex((e) => e.name === 'Remo con barra') ?? -1;
    expect(addedIdx).toBeGreaterThan(0);
    expect(currentDraft?.exercises[0]?.supersetId).toBeTruthy();
    expect(currentDraft?.exercises[0]?.supersetId).toBe(currentDraft?.exercises[addedIdx]?.supersetId);

    // Incluso si logDraft es undefined al entrar directo a #log, logExercisePicker en superserie usa el borrador inicial
    const pickerHtml = renderToString(
      h(ModalHost, {
        state: {
          ...state,
          logDraft: undefined,
          activeModal: { type: 'logExercisePicker', supersetForIdx: 0 },
        },
      }),
    );
    expect(pickerHtml).toContain('Añadir en superserie con Press de banca');
    expect(pickerHtml).toContain('En sesión');
    expect(pickerHtml).toContain('Enlazar');
  });

  it('conecta Volumen -> Adherencia con filtro semanal y enriquece Adherencia con resumen de sesión', () => {
    const rows: StrengthRow[] = [
      {
        id: 'r1',
        sessionId: 'sess-w1',
        ts: 1,
        date: '2026-11-24',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 10 }, { w: 80, r: 10 }],
      },
      {
        id: 'r2',
        sessionId: 'sess-w2',
        ts: 2,
        date: '2026-11-17',
        ref: 'name:Jalón al pecho',
        day: 'Pull',
        sets: [{ w: 70, r: 10 }],
      },
    ];
    const state = makeBaseState(rows);
    const navigateTab = vi.fn();
    const render = vi.fn();
    const analytics = createAnalyticsActions({
      getState: () => state,
      persist: async () => {},
      reload: async () => {},
      render,
      navigateTab,
      queueSync: vi.fn(),
      toast: vi.fn(),
      askConfirm: async () => true,
    });

    const volHtml = renderToString(h(VolumeView, { state: { ...state, tab: 'volume' } }));
    expect(volHtml).toContain('Ver sesiones →');
    expect(volHtml).toContain('Ver sesiones de la semana del');
    expect(volHtml).toContain('border-separate border-spacing-0');
    expect(volHtml).toContain('<th scope="row"');

    analytics.openSessionsFromVolume('2026-11-23');
    expect(state.ranges?.adherence).toBe('3M');
    expect(state.adherenceWeekFilter).toBe('2026-11-23');
    expect(navigateTab).toHaveBeenCalledWith('adherence');

    const adhFilteredHtml = renderToString(h(AdherenceView, { state: { ...state, tab: 'adherence' } }));
    expect(adhFilteredHtml).toContain('Semana del 23/11 · Ver todo');
    expect(adhFilteredHtml).toContain('Press de banca');
    expect(adhFilteredHtml).toContain('1600 kg');
    expect(adhFilteredHtml).not.toContain('Jalón al pecho');
    expect(adhFilteredHtml).toContain('Ver detalle de Push del');

    analytics.clearAdherenceWeekFilter();
    expect(state.adherenceWeekFilter).toBeNull();
    expect(render).toHaveBeenCalled();
  });

  it('deduplica filas en buildSessionDetail, limpia superseries al borrar ejercicio y usa popover top-layer en ExerciseCardMenu', () => {
    const dupRows: StrengthRow[] = [
      {
        id: 'dup-1',
        sessionId: 'sess-dup',
        ts: 1,
        date: '2026-11-26',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 10 }],
      },
      {
        id: 'dup-2',
        sessionId: 'sess-dup',
        ts: 2,
        date: '2026-11-26',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 10 }],
      },
      {
        id: 'warm-only',
        sessionId: 'sess-dup',
        ts: 3,
        date: '2026-11-26',
        ref: 'name:Aperturas en máquina',
        day: 'Push',
        sets: [{ w: 30, r: 12, kind: 'W' }],
      },
    ];
    const detail = buildSessionDetail(makeBaseState(dupRows), 'sess-dup');
    expect(detail?.totalTonnageKg).toBe(800);
    const pecho = detail?.muscles.find((m) => m.muscle === 'Pecho');
    expect(pecho?.tonnageKg).toBe(800);
    expect(pecho?.pctTonnage).toBe(100);
    expect(pecho?.effectiveSets).toBe(1);

    const state = makeBaseState([]);
    let draft: LogDraft | undefined = initLogDraft(state, 'Push', '2026-11-26');
    const logActions = createLogWorkoutActions({
      getState: () => ({ ...state, logDraft: draft }),
      saveDraftOnly: (d) => { draft = d; },
      commitDraft: (d) => { draft = d; },
      reload: async () => {},
      setTab: vi.fn(),
      queueSync: vi.fn(),
      toast: vi.fn(),
      askConfirm: async () => true,
      openNoteModal: vi.fn(),
      onStartLiveTab: vi.fn(),
      onOpenExercisePicker: vi.fn(),
    });
    logActions.linkSuperset(0, 1);
    expect(draft?.exercises[1]?.supersetId).toBeTruthy();
    logActions.removeExercise(0);
    expect(draft?.exercises[0]?.supersetId).toBeUndefined();

    const menuHtml = renderToString(
      h(ExerciseCardMenu, {
        exName: 'Press de banca',
        loadType: 'weighted',
        onOpenFixedNote: vi.fn(),
        onSetLoadType: vi.fn(),
      }),
    );
    expect(menuHtml).toContain('popover="auto"');
    expect(menuHtml).toContain('role="menuitemradio"');
    expect(menuHtml).toContain('aria-checked="true"');
  });

  it('abre MeasureModal y WellbeingModal vía analyticsActions, valida inline y enlaza bienestar desde el calendario', async () => {
    const today = todayIso();
    const state = makeBaseState([
      {
        id: 's1',
        sessionId: 'sess-cal',
        ts: 1,
        date: today,
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 10 }],
      },
    ]);
    state.wellbeing = [{ date: today, sleepMin: 450, steps: 9100 }];
    const render = vi.fn();
    const toast = vi.fn();
    const analytics = createAnalyticsActions({
      getState: () => state,
      persist: async () => {},
      reload: async () => {},
      render,
      queueSync: vi.fn(),
      toast,
      askConfirm: async () => true,
    });

    analytics.editMeasure('2026-11-20');
    expect(state.measureDate).toBe('2026-11-20');
    expect(state.activeModal).toEqual({ type: 'measure', date: '2026-11-20' });
    const measureModalHtml = renderToString(h(ModalHost, { state }));
    expect(measureModalHtml).toContain('id="measure-modal"');
    expect(measureModalHtml).toContain('Actualizar medición');
    expect(measureModalHtml).toContain('Cancelar');

    // Validación inline sin cerrar el modal cuando faltan métricas numéricas
    const emptyFd = new FormData();
    emptyFd.set('date', '2026-11-21');
    const err = await analytics.saveMeasure(emptyFd);
    expect(err).toContain('Introduce al menos una métrica');
    expect(state.activeModal?.type).toBe('measure');

    analytics.openWellbeingModal(today);
    expect(state.activeModal).toEqual({ type: 'wellbeing', date: today });
    const wellbeingModalHtml = renderToString(h(ModalHost, { state }));
    expect(wellbeingModalHtml).toContain('id="wellbeing-modal"');
    expect(wellbeingModalHtml).toContain('Editar sueño y pasos');
    expect(wellbeingModalHtml).toContain(`value="${today}"`);
    expect(wellbeingModalHtml).toContain('Borrar día');

    // Adherencia incluye resumen clicable de bienestar en AdherenceDayDetail y sin form inline
    const adhHtml = renderToString(h(AdherenceView, { state: { ...state, tab: 'adherence' } }));
    expect(adhHtml).toContain('Editar sueño y pasos del');
    expect(adhHtml).toContain('Sueño 7,5 h · 9100 pasos');
    expect(adhHtml).not.toContain('id="f-wellbeing"');
  });

  it('buildVolumeDetail iguala weeklyVolume y ModalHost/VolumeView exponen el desglose semanal por músculo', () => {
    const rows: StrengthRow[] = [
      {
        id: 'v-1',
        sessionId: 'sess-push',
        ts: Date.parse('2026-11-23T10:00:00Z'),
        date: '2026-11-23',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [
          { w: 40, r: 10, kind: 'W' },
          { w: 80, r: 8 },
          { w: 80, r: 8 },
          { w: 60, r: 10, kind: 'D' },
        ],
      },
      {
        id: 'v-1-dup',
        sessionId: 'sess-push',
        ts: Date.parse('2026-11-23T10:05:00Z'),
        date: '2026-11-23',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [
          { w: 80, r: 8 },
          { w: 80, r: 8 },
          { w: 60, r: 10, kind: 'D' },
        ],
      },
      {
        id: 'v-2',
        sessionId: 'sess-free',
        ts: Date.parse('2026-11-26T18:00:00Z'),
        date: '2026-11-26',
        ref: 'name:Extensión de tríceps en polea',
        sets: [{ w: 30, r: 12 }, { w: 30, r: 12 }],
      },
      {
        id: 'v-out',
        sessionId: 'sess-prev-wk',
        ts: Date.parse('2026-11-20T10:00:00Z'),
        date: '2026-11-20',
        ref: 'name:Press de banca',
        day: 'Push',
        sets: [{ w: 80, r: 8 }],
      },
    ];
    const state = makeBaseState(rows);
    state.ranges = { volume: 'Custom' };
    state.customRanges = { volume: { from: '2026-11-23', to: '2026-11-27' } };

    const matrix = weeklyVolume(rows, state.settings, '2026-11-23', '2026-11-27');
    const detail = buildVolumeDetail(state, 'Tríceps', '2026-11-23');
    expect(detail).not.toBeNull();
    const rawTotal = matrix.get('Tríceps')?.get('2026-11-23') ?? 0;
    expect(detail?.totalEffectiveSets).toBe(Math.round(rawTotal * 10) / 10);
    // Press de banca (2,5 ef. × 0,5 = 1,25 -> 1,3 redondeado) + Extensión (2 ef. × 1 = 2)
    expect(detail?.totalEffectiveSets).toBe(3.3);
    expect(detail?.directSets).toBe(2);
    expect(detail?.supportSets).toBe(1.3);
    expect(detail?.clippedByRange).toBe(true);
    expect(detail?.boundsLabel).toBe('23/11–27/11');
    expect(detail?.sessions.map((s) => s.day)).toEqual(['Push', 'Push']);
    expect(detail?.sessions[0]?.exercises[0]).toMatchObject({
      name: 'Press de banca',
      role: 'secondary',
      factor: 0.5,
      workSetsCount: 3,
      rawEffectiveSets: 2.5,
      effectiveSets: 1.3,
    });
    expect(detail?.sessions[1]?.exercises[0]).toMatchObject({
      name: 'Extensión de tríceps en polea',
      role: 'primary',
      factor: 1,
      workSetsCount: 2,
      rawEffectiveSets: 2,
      effectiveSets: 2,
    });

    const render = vi.fn();
    const analytics = createAnalyticsActions({
      getState: () => state,
      persist: async () => {},
      reload: async () => {},
      render,
      queueSync: vi.fn(),
      toast: vi.fn(),
      askConfirm: async () => true,
    });
    analytics.openVolumeDetail('', '2026-11-23');
    analytics.openVolumeDetail('Tríceps', 'invalida');
    expect(state.activeModal).toBeUndefined();
    expect(render).not.toHaveBeenCalled();

    analytics.openVolumeDetail('Tríceps', '2026-11-23');
    expect(state.activeModal).toEqual({ type: 'volumeDetail', muscle: 'Tríceps', weekStart: '2026-11-23' });
    expect(render).toHaveBeenCalledTimes(1);

    const volHtml = renderToString(h(VolumeView, { state: { ...state, tab: 'volume' } }));
    expect(volHtml).toContain('Ver ejercicios y sesiones de Tríceps (23/11)');
    expect(volHtml).toContain('min-h-[44px]');
    expect(volHtml).toContain('>·<');

    const modalHtml = renderToString(h(ModalHost, { state }));
    expect(modalHtml).toContain('id="volume-detail-modal"');
    expect(modalHtml).toContain('Semana del 23/11 al 29/11');
    expect(modalHtml).toContain('Filtro 23/11–27/11');
    expect(modalHtml).toContain('Principal');
    expect(modalHtml).toContain('Apoyo ×0,5');
    expect(modalHtml).toContain('Ver semana en Constancia →');

    // Sesión sin rutina asociada (day: null) se etiqueta como Entreno libre
    const freeState = makeBaseState([rows[2]]);
    freeState.settings = sanitizeSettings({ routines: {} });
    freeState.analysis = analyze([rows[2]], freeState.settings);
    freeState.ranges = { volume: 'Todo' };
    freeState.activeModal = { type: 'volumeDetail', muscle: 'Tríceps', weekStart: '2026-11-23' };
    const freeDetail = buildVolumeDetail(freeState, 'Tríceps', '2026-11-23');
    expect(freeDetail?.sessions[0]?.day).toBe('Entreno libre');
    expect(renderToString(h(ModalHost, { state: freeState }))).toContain('Entreno libre');

    // Fecha de sesión fuera de la semana no rompe la agrupación ni los datos
    expect(buildVolumeDetail(state, 'Pecho', 'fecha-mala')).toBeNull();
  });
});
