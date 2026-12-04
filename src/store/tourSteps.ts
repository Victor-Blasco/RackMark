import { routineNames, type State } from '../ui/shared';

export const TOUR_STORAGE_KEY = 'rackmark_tour_done';

/** Descriptor declarativo de cada paso del tutorial guiado interactivo. */
export interface TourStep {
  id: string;
  title: string;
  body: string;
  selector: string;
  resolveTab: (state: State) => string;
}

/** Pasos del recorrido rápido de 6 pantallas tras configurar el perfil inicial. */
export const TOUR_STEPS: ReadonlyArray<TourStep> = [
  {
    id: 'home',
    title: 'Tu panel de Resumen',
    body: 'Aquí verás tus KPIs recientes, el análisis del Coach IA y el control de cargas. Mientras no tengas sesiones, te guía en los primeros pasos.',
    selector: '[data-tour="home-main"]',
    resolveTab: () => 'home',
  },
  {
    id: 'workout',
    title: 'Entrenar en vivo o registrar hecho',
    body: 'En Entrenar eliges tu rutina para ir un ejercicio a la vez con descanso automático, superseries y tipo de carga en ⋯, o puedes apuntar un entreno ya terminado.',
    selector: '[data-tour="train-picker"]',
    resolveTab: () => 'workout',
  },
  {
    id: 'routine',
    title: 'Rutinas, objetivos y notas fijas',
    body: 'Edita series×reps objetivo, notas biomecánicas fijas de cada ejercicio y entra en Plantillas o Catálogo y músculos cuando quieras personalizar.',
    selector: '[data-tour="routine-main"]',
    resolveTab: (state) => routineNames(state.settings)[0] ?? 'plan',
  },
  {
    id: 'analytics',
    title: 'Análisis, calendario y bienestar',
    body: 'Consulta tu constancia en el calendario (clica un día para ver o registrar sueño, pasos y detalle muscular de la sesión), el volumen semanal y tus medidas corporales.',
    selector: '[data-tour="analytics-main"]',
    resolveTab: () => 'adherence',
  },
  {
    id: 'data',
    title: 'Importar datos y copias',
    body: 'Importa tus exportaciones de Samsung Health (ZIP/CSV) o copias JSON cuando quieras, o descarga un respaldo completo de tu historial.',
    selector: '[data-tour="data-import"]',
    resolveTab: () => 'data',
  },
  {
    id: 'settings',
    title: 'Ajustes, tema y repetir tutorial',
    body: 'Conecta tu cuenta para sincronizar en la nube, alterna modo oscuro o claro y vuelve a lanzar este tutorial guiado cuando quieras desde aquí.',
    selector: '[data-tour="settings-tour"]',
    resolveTab: () => 'settings',
  },
];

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
