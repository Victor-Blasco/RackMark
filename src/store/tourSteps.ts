import type { LiveWorkout, RoutineEx } from '../types';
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
  /** Si es verdadero y el usuario no tiene rutinas con ejercicios, carga una rutina de ejemplo en memoria. */
  demoRoutine?: boolean;
  /** Subpestaña opcional de Planificación que debe activarse al entrar en el paso. */
  planTab?: PlanTab;
}

/** Pasos del recorrido de 10 pantallas: 1 bloque visible = 1 idea concreta. */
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
    body: 'Ves un ejercicio a la vez para apuntar peso y reps rápido; el descanso arranca al completar una serie y en ⋯ tienes historial, notas y más opciones.',
    selector: '[data-tour="live-active-ex"]',
    resolveTab: () => 'workout',
    demoLive: true,
  },
  {
    id: 'routine',
    title: 'Tus rutinas',
    body: 'Aquí ves el resumen y progreso de esta rutina y cambias el rango de fechas. Desde ⋮ Opciones puedes añadir ejercicio, aplicar plantillas, editar rutina, crear una nueva o ver el volumen semanal.',
    selector: '[data-tour="routine-header"]',
    resolveTab: (state) => routineNames(state.settings)[0] ?? 'plan',
    demoRoutine: true,
  },
  {
    id: 'routine-edit',
    title: 'Añadir y editar ejercicios',
    body: 'Pulsa el lápiz en cualquier ejercicio para personalizar series (calentamiento, efectivas, al fallo o dropsets), rango de reps y descanso. Desde ⋮ Opciones puedes añadir más ejercicios.',
    selector: '[data-tour="routine-exercises"]',
    resolveTab: (state) => routineNames(state.settings)[0] ?? 'plan',
    demoRoutine: true,
  },
  {
    id: 'catalog',
    title: 'Catálogo de ejercicios',
    body: 'Crea ejercicios nuevos, edita su grupo muscular y mantén ordenada tu biblioteca de ejercicios.',
    selector: '[data-tour="plan-catalog-head"]',
    resolveTab: () => 'plan',
    planTab: 'exercises',
  },
  {
    id: 'analytics',
    title: 'Constancia y sueño',
    body: 'Consulta tu constancia y pulsa cualquier día del calendario para ver tu sesión o registrar sueño y pasos.',
    selector: '[data-tour="analytics-main"]',
    resolveTab: () => 'adherence',
  },
  {
    id: 'data',
    title: 'Importar y respaldar datos',
    body: 'Importa tus datos desde Samsung Health o una copia de seguridad, y descarga respaldos completos cuando quieras.',
    selector: '[data-tour="data-import"]',
    resolveTab: () => 'data',
  },
  {
    id: 'settings',
    title: 'Ajustes y repetir tutorial',
    body: 'Vuelve a lanzar este tutorial siempre que quieras desde aquí. Más arriba tienes tu cuenta y el modo oscuro o claro.',
    selector: '[data-tour="settings-tour"]',
    resolveTab: () => 'settings',
  },
];

/**
 * Construye una rutina de ejemplo efímera en memoria para ilustrar los pasos de rutinas
 * cuando el usuario aún no ha creado ninguna.
 */
export function buildTourDemoRoutines(): Record<string, RoutineEx[]> {
  return {
    Push: [
      {
        name: 'Press de banca',
        sets: 3,
        reps: 8,
        repsMax: 12,
        restSec: 150,
        setPlan: [{ kind: 'W', reps: 12 }, { kind: 'S' }, { kind: 'S' }, { kind: 'F' }],
      },
      { name: 'Press inclinado con mancuernas', sets: 3, reps: 10, restSec: 120 },
      { name: 'Elevaciones laterales', sets: 3, reps: 12, repsMax: 15, restSec: 90 },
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
