import { type TranslationKey, getLocale, t } from '../i18n';
import { CATALOG_EXERCISE_EN } from '../lib/seed';
import type { LiveWorkout, RoutineEx } from '../types';
import { routineNames, todayIso, type State } from '../ui/shared';
import { initLiveWorkout } from './workoutSelectors';

export const TOUR_STORAGE_KEY = 'rackmark_tour_done';

/** Descriptor declarativo de cada paso del tutorial guiado interactivo. */
export interface TourStep {
  id: string;
  title: string;
  body: string;
  selector: string;
  resolveTab: (state: State) => string;
  /** Si es verdadero, carga un entrenamiento en vivo temporal en memoria para enseñar la pantalla activa. */
  demoLive?: boolean;
  /** Si es verdadero y el usuario no tiene rutinas con ejercicios, carga una rutina de ejemplo en memoria. */
  demoRoutine?: boolean;
}

const TOUR_STEP_SPECS: ReadonlyArray<
  Omit<TourStep, 'title' | 'body'> & { titleKey: TranslationKey; bodyKey: TranslationKey }
> = [
  {
    id: 'home',
    titleKey: 'tour.homeTitle',
    bodyKey: 'tour.homeBody',
    selector: '[data-tour="home-main"]',
    resolveTab: () => 'home',
  },
  {
    id: 'train-picker',
    titleKey: 'tour.pickerTitle',
    bodyKey: 'tour.pickerBody',
    selector: '[data-tour="train-picker-list"]',
    resolveTab: () => 'workout',
  },
  {
    id: 'train-live',
    titleKey: 'tour.liveTitle',
    bodyKey: 'tour.liveBody',
    selector: '[data-tour="live-active-ex"]',
    resolveTab: () => 'workout',
    demoLive: true,
  },
  {
    id: 'routine',
    titleKey: 'tour.routineTitle',
    bodyKey: 'tour.routineBody',
    selector: '[data-tour="routine-header"]',
    resolveTab: (state) => routineNames(state.settings)[0] ?? 'plan',
    demoRoutine: true,
  },
  {
    id: 'analytics',
    titleKey: 'tour.analyticsTitle',
    bodyKey: 'tour.analyticsBody',
    selector: '[data-tour="analytics-main"]',
    resolveTab: () => 'adherence',
  },
  {
    id: 'settings',
    titleKey: 'tour.settingsTitle',
    bodyKey: 'tour.settingsBody',
    selector: '[data-tour="settings-tour"]',
    resolveTab: () => 'settings',
  },
];

const resolveTourSteps = (): TourStep[] =>
  TOUR_STEP_SPECS.map(({ titleKey, bodyKey, ...rest }) => ({
    ...rest,
    title: t(titleKey),
    body: t(bodyKey),
  }));

/** Pasos del recorrido de 6 pantallas: 1 bloque visible = 1 idea concreta (divulgación progresiva). */
export const TOUR_STEPS: ReadonlyArray<TourStep> = resolveTourSteps();

/** Devuelve los pasos del tutorial traducidos dinámicamente según el idioma activo. */
export function getTourSteps(): TourStep[] {
  return resolveTourSteps();
}

const demoExerciseName = (esName: string): string =>
  getLocale() === 'en' ? (CATALOG_EXERCISE_EN[esName] ?? esName) : esName;

/**
 * Construye una rutina de ejemplo efímera en memoria para ilustrar los pasos de rutinas
 * cuando el usuario aún no ha creado ninguna.
 */
export function buildTourDemoRoutines(): Record<string, RoutineEx[]> {
  return {
    Push: [
      {
        name: demoExerciseName('Press de banca'),
        sets: 3,
        reps: 8,
        repsMax: 12,
        restSec: 150,
        setPlan: [{ kind: 'W', reps: 12 }, { kind: 'S' }, { kind: 'S' }, { kind: 'F' }],
      },
      { name: demoExerciseName('Press inclinado con mancuernas'), sets: 3, reps: 10, restSec: 120 },
      { name: demoExerciseName('Elevaciones laterales con mancuernas'), sets: 3, reps: 12, repsMax: 15, restSec: 90 },
    ],
  };
}

/**
 * Construye una sesión en vivo efímera en memoria para ilustrar el paso de entreno en vivo del tutorial.
 * No se persiste ni altera el historial real del usuario.
 */
export function buildTourDemoLiveWorkout(state: State): LiveWorkout {
  const withExercises = routineNames(state.settings).find(
    (day) => (state.settings.routines[day] ?? []).length > 0,
  );
  if (withExercises) {
    const live = initLiveWorkout(state, withExercises);
    if (live.exercises.length > 0) return live;
  }
  return {
    date: todayIso(),
    day: t('tour.demoDay'),
    startedAt: Date.now(),
    curIdx: 0,
    targetRestSec: 90,
    exercises: [
      {
        name: demoExerciseName('Press de banca'),
        done: false,
        note: '',
        sets: [
          { w: 60, r: 10, done: false },
          { w: 60, r: 10, done: false },
          { w: 60, r: 10, done: false },
        ],
      },
    ],
  };
}

/** Comprueba de forma segura si el usuario ya completó o omitió el tutorial en este dispositivo. */
export function hasSeenTour(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Marca el tutorial como visto en `localStorage` para no volver a abrirlo automáticamente. */
export function markTourSeen(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(TOUR_STORAGE_KEY, '1');
  } catch {
    /* almacenamiento opcional en navegación privada */
  }
}
