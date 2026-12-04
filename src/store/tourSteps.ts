import type { LiveWorkout } from '../types';
import { routineNames, todayIso, type PlanTab, type State } from '../ui/shared';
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
  /** Subpestaña opcional de Planificación que debe activarse al entrar en el paso. */
  planTab?: PlanTab;
}

/** Pasos del recorrido de 9 pantallas: 1 bloque visible = 1 idea concreta. */
export const TOUR_STEPS: ReadonlyArray<TourStep> = [
  {
    id: 'home',
    title: 'Tu panel de Resumen',
    body: 'Tu punto de partida: aquí verás tu actividad reciente y métricas clave (o los primeros pasos si acabas de empezar).',
    selector: '[data-tour="home-main"]',
    resolveTab: () => 'home',
  },
  {
    id: 'train-picker',
    title: 'Elige tu entrenamiento',
    body: 'Selecciona la rutina que te toca hoy o inicia un entreno libre para añadir ejercicios sobre la marcha.',
    selector: '[data-tour="train-picker-list"]',
    resolveTab: () => 'workout',
  },
  {
    id: 'train-log',
    title: 'Registrar un entreno ya hecho',
    body: '¿Entrenaste sin el móvil? Desde aquí puedes apuntar una sesión terminada sin iniciar temporizadores.',
    selector: '[data-tour="train-log-btn"]',
    resolveTab: () => 'workout',
  },
  {
    id: 'train-live',
    title: 'Entrenar en vivo',
    body: 'Ves un ejercicio a la vez para apuntar peso y reps rápido; el descanso arranca al completar una serie y en ⋯ tienes superseries y opciones.',
    selector: '[data-tour="live-active-ex"]',
    resolveTab: () => 'workout',
    demoLive: true,
  },
  {
    id: 'routine',
    title: 'Tus rutinas',
    body: 'Desde aquí gestionas los días de entrenamiento, cambias el rango de historial y entras a organizar los ejercicios de la rutina.',
    selector: '[data-tour="routine-header"]',
    resolveTab: (state) => routineNames(state.settings)[0] ?? 'plan',
  },
  {
    id: 'catalog',
    title: 'Catálogo de ejercicios',
    body: 'Gestiona tus ejercicios, revisa sus grupos musculares y unifica nombres cuando quieras mantener tu catálogo ordenado.',
    selector: '[data-tour="plan-catalog-head"]',
    resolveTab: () => 'plan',
    planTab: 'exercises',
  },
  {
    id: 'analytics',
    title: 'Adherencia y bienestar',
    body: 'Consulta tu constancia y pulsa cualquier día del calendario para ver tu sesión o registrar sueño y pasos.',
    selector: '[data-tour="analytics-main"]',
    resolveTab: () => 'adherence',
  },
  {
    id: 'data',
    title: 'Importar y respaldar datos',
    body: 'Importa tus datos desde Samsung Health o una copia JSON, y descarga respaldos completos cuando quieras.',
    selector: '[data-tour="data-import"]',
    resolveTab: () => 'data',
  },
  {
    id: 'settings',
    title: 'Ajustes y repetir tutorial',
    body: 'Conecta tu cuenta, cambia entre modo oscuro y claro, y vuelve a lanzar este tutorial siempre que quieras desde aquí.',
    selector: '[data-tour="settings-tour"]',
    resolveTab: () => 'settings',
  },
];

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
    day: 'Ejemplo',
    startedAt: Date.now(),
    curIdx: 0,
    targetRestSec: 90,
    exercises: [
      {
        name: 'Press de banca',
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
