import { useState } from 'preact/hooks';
import { Collapsible } from '../components/common/Collapsible';
import { Icon } from '../components/common/Icon';
import { SegmentedControl } from '../components/common/SegmentedControl';
import { PhaseAnalyticsPanel } from '../components/plan/PhaseAnalyticsPanel';
import { PlanExercisesTab } from '../components/plan/PlanExercisesTab';
import { PlanPhasesSection } from '../components/plan/PlanPhasesSection';
import { ROUTINE_TEMPLATES } from '../lib/seed';
import { useAppStore } from '../store/appStore';
import { allExerciseNames } from '../store/exerciseCatalog';
import { isRoutineTab } from '../store/navigation';
import { routineNames, type PlanTab, type State } from '../ui/shared';

interface PlanViewProps {
  /** Estado explícito opcional para renderizado SSR aislado en tests. */
  state?: State;
  /** Subvista forzada (`phases` o `exercises`) al entrar desde Análisis o Rutinas. */
  forcedTab?: PlanTab;
}

const HEADER_META: Record<PlanTab, { title: string; desc: string }> = {
  exercises: {
    title: 'Ejercicios',
    desc: 'Gestiona los músculos del catálogo, fusiona variantes y resuelve ejercicios pendientes.',
  },
  phases: {
    title: 'Fases',
    desc: 'Analiza peso, constancia, volumen y fuerza por etapa de volumen, definición o mantenimiento.',
  },
  routines: {
    title: 'Rutinas',
    desc: 'Crea una rutina desde cero o aplica una plantilla base para empezar.',
  },
};

/**
 * Vista compartida para Catálogo de ejercicios, Fases y estado inicial sin rutinas.
 */
export function PlanView({ state: propState, forcedTab }: PlanViewProps) {
  const { state: storeState, lastRoutine, plan: actions, setTab } = useAppStore();
  const [tplOpen, setTplOpen] = useState(false);
  const state = propState ?? storeState;
  const routines = routineNames(state.settings);
  const tab = forcedTab ?? state.planTab ?? (routines.length > 0 ? 'exercises' : 'routines');
  const allNames = allExerciseNames(state);
  const meta = HEADER_META[tab];

  return (
    <div class="space-y-5">
      {(tab === 'exercises' || tab === 'phases') && (
        <div class="lg:hidden">
          <SegmentedControl
            role="tablist"
            ariaLabel="Sección de planificación"
            options={[
              { id: 'exercises' as const, label: 'Ejercicios' },
              { id: 'phases' as const, label: 'Fases' },
            ]}
            value={tab}
            onChange={(nextTab) => actions.openPlanTab(nextTab)}
          />
        </div>
      )}

      {tab === 'routines' && routines.length > 0 && (
        <div class="flex items-center justify-between gap-2 pb-2 border-b border-white/10 lg:border-b-0 lg:pb-0">
          <button
            type="button"
            class="inline-flex min-h-[44px] sm:min-h-[34px] items-center rounded-lg px-2 text-xs font-semibold text-gray-300 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => setTab(isRoutineTab(state, lastRoutine) ? lastRoutine : routines[0])}
          >
            ← Volver a rutinas
          </button>
        </div>
      )}

      {tab === 'routines' && (
        <div class="sr-only lg:not-sr-only lg:block pb-4 border-b border-white/10">
          <h1 class="text-lg font-extrabold text-white">{meta.title}</h1>
          <p class="text-xs text-gray-400">{meta.desc}</p>
        </div>
      )}

      {tab === 'exercises' ? (
        <PlanExercisesTab state={state} allNames={allNames} actions={actions} />
      ) : tab === 'phases' ? (
        <PhaseAnalyticsPanel
          state={state}
          managePhases={<PlanPhasesSection phases={state.settings.phases} onAddPhase={actions.addPhase} onDeletePhase={actions.deletePhase} />}
        />
      ) : (
        <div class="space-y-4">
          <div class="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center space-y-4">
            <p class="text-sm text-gray-300">
              {routines.length === 0
                ? 'Todavía no tienes rutinas creadas. Crea una desde cero o aplica una plantilla base.'
                : 'Selecciona una rutina en la barra superior o crea una nueva.'}
            </p>
            <div class="flex flex-wrap items-center justify-center gap-2">
              <button type="button" class="btn-primary-sm min-h-[44px] sm:min-h-[36px]" onClick={actions.openRoutineModalNew}>
                + Nueva rutina
              </button>
              <button
                type="button"
                class="btn-sm min-h-[44px] sm:min-h-[36px]"
                aria-expanded={tplOpen}
                aria-controls="plan-templates-panel"
                onClick={() => setTplOpen((v) => !v)}
              >
                <span>Plantillas</span>
                <Icon name="caretDown" className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${tplOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>

          <Collapsible open={tplOpen}>
            <div id="plan-templates-panel" class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(ROUTINE_TEMPLATES).map(([key, tpl]) => (
                <button
                  key={key}
                  type="button"
                  class="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-left hover:border-electricBlue/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                  onClick={() => {
                    setTplOpen(false);
                    void actions.applyTemplate(key);
                  }}
                >
                  <div class="text-xs font-bold text-white">{tpl.label}</div>
                  <p class="mt-0.5 text-[11px] text-gray-400 leading-snug">{tpl.desc}</p>
                </button>
              ))}
            </div>
          </Collapsible>
        </div>
      )}
    </div>
  );
}
