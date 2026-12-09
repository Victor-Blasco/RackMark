import { ANALYTICS_IDS, isRoutineTab } from '../../store/navigation';
import type { DayName } from '../../types';
import { routineNames, type PlanTab, type State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { MobileTrainPill } from './RestTimerPill';

export { MobileHeader } from './MobileHeader';

interface MobileBottomNavProps {
  /** Estado global de la aplicación. */
  state: State;
  /** Series completadas en la sesión en vivo. */
  liveCount: number;
  /** Ejercicios con series marcadas en `Registrar hecho`. */
  draftCount: number;
  /** Última rutina visitada para el acceso rápido `Rutinas`. */
  lastRoutine: DayName;
  /** Última subpestaña de análisis visitada. */
  lastAnalytics: string;
  /** Marca temporal objetivo del descanso activo para reloj local sin re-renders globales. */
  restUntil?: number;
  /** Segundos restantes cuando el descanso está en pausa. */
  restPausedRemSec?: number;
  /** Duración objetivo del descanso activo en segundos. */
  targetRestSec?: number;
  /** Callback al seleccionar una pestaña en la barra inferior. */
  onSelectTab: (tab: string) => void;
  /** Navega a una subpestaña concreta de `Planificación`. */
  onSelectPlanTab?: (tab: PlanTab) => void;
}

/**
 * Barra inferior fija de navegación en móvil orientada al alcance del pulgar.
 */
export function MobileBottomNav({
  state,
  liveCount,
  draftCount,
  lastRoutine,
  lastAnalytics,
  restUntil,
  restPausedRemSec,
  targetRestSec,
  onSelectTab,
  onSelectPlanTab,
}: MobileBottomNavProps) {
  const inPhases = state.tab === 'phases' || (state.tab === 'plan' && state.planTab === 'phases');
  const inRoutine = isRoutineTab(state, state.tab) || (state.tab === 'plan' && !inPhases);
  const inAnalytics = ANALYTICS_IDS.has(state.tab) || inPhases;
  const inTrain = state.tab === 'workout' || state.tab === 'log';
  const hasRoutines = routineNames(state.settings).length > 0;
  const unmappedCount = state.analysis.unmapped.length;

  return (
    <nav aria-label="Navegación principal móvil" class="fixed inset-x-0 bottom-0 z-30 border-t border-borderDark bg-navDark px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div class="mx-auto grid max-w-lg grid-cols-4 items-center gap-0.5">
        <button type="button" aria-current={state.tab === 'home' ? 'page' : undefined} class={`bnav-item ${state.tab === 'home' ? 'bnav-item-on' : ''}`} onClick={() => onSelectTab('home')}>
          <Icon name="home" className="h-5 w-5" />
          <span>Resumen</span>
        </button>
        <button type="button" aria-current={inRoutine ? 'page' : undefined} class={`bnav-item ${inRoutine ? 'bnav-item-on' : ''}`} onClick={() => (hasRoutines && lastRoutine ? onSelectTab(lastRoutine) : onSelectPlanTab ? onSelectPlanTab('routines') : onSelectTab('plan'))}>
          <span class="relative inline-flex">
            <Icon name="barbell" className="h-5 w-5" />
            {unmappedCount > 0 && <span class="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-amberGold ring-2 ring-navDark" />}
          </span>
          <span>Rutinas</span>
        </button>
        <button type="button" aria-current={inTrain ? 'page' : undefined} class="bnav-item" onClick={() => onSelectTab('workout')}>
          <MobileTrainPill
            inTrain={inTrain}
            showDot={liveCount > 0 || state.liveWorkout != null || draftCount > 0}
            restUntil={restUntil}
            restPausedRemSec={restPausedRemSec}
            targetRestSec={targetRestSec}
          />
          <span class={inTrain ? 'text-blue-300' : 'text-gray-200'}>Entrenar</span>
        </button>
        <button type="button" aria-current={inAnalytics ? 'page' : undefined} class={`bnav-item ${inAnalytics ? 'bnav-item-on' : ''}`} onClick={() => onSelectTab(lastAnalytics)}>
          <Icon name="chart" className="h-5 w-5" />
          <span>Análisis</span>
        </button>
      </div>
    </nav>
  );
}
