import { useState } from 'preact/hooks';
import { WIZARD_GOALS } from '../../store/wizardSelectors';
import { routineColor, routineNames, type State } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { QuickStartGuideModal } from '../modals/QuickStartGuideModal';

interface OnboardingHomeProps {
  /** Estado global con configuración y medidas iniciales. */
  state: State;
  /** Abre el asistente inicial de configuración en 3 pasos. */
  onOpenWizard: () => void;
  /** Inicia la vista `En vivo` directamente con una rutina opcional. */
  onStartWorkout: (day?: string) => void;
  /** Abre la vista `Registrar hecho`. */
  onGoLog: () => void;
  /** Navega a una sección concreta (`plan`, `body`, `data`). */
  onNavigateTab: (tab: string) => void;
  /** Carga un conjunto de datos de demostración sin crear cuenta. */
  onEnterDemo?: () => void;
  /** Inicia el tutorial guiado interactivo de la app. */
  onStartTour?: () => void;
}

/**
 * Pantalla de bienvenida simplificada cuando aún no hay entrenamientos guardados.
 */
export function OnboardingHome({
  state,
  onOpenWizard,
  onStartWorkout,
  onGoLog,
  onNavigateTab,
  onEnterDemo,
  onStartTour,
}: OnboardingHomeProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const routines = routineNames(state.settings);
  const onboarded = Boolean(state.settings.onboardingCompleted);
  const goalLabel = WIZARD_GOALS.find((g) => g.id === state.settings.profile.goal)?.label;
  const days = state.settings.profile.daysPerWeek;
  const planParts = [goalLabel ? `Objetivo: ${goalLabel}` : null, days ? `${days} días/sem` : null].filter(Boolean);

  return (
    <div data-tour="home-main" class="max-w-3xl space-y-6">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="space-y-1">
          {onboarded ? (
            <span class="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emeraldGreen">
              <Icon name="check" className="h-3.5 w-3.5" /> Plan configurado
            </span>
          ) : (
            <span class="text-xs font-semibold uppercase tracking-wider text-blue-300">Primeros pasos</span>
          )}
          <h2 class="text-xl sm:text-2xl font-extrabold text-white">
            {onboarded ? 'Tu plan está listo para empezar' : 'Tu cuaderno de entrenamiento está listo'}
          </h2>
          <p class="text-sm text-gray-300">
            En cuanto guardes tu primer entreno verás aquí tu progresión, volumen y gráficas.
          </p>
        </div>
        {onEnterDemo && (
          <button type="button" class="btn-sm btn-accent shrink-0" onClick={onEnterDemo}>
            Probar con datos de demo
          </button>
        )}
      </header>

      <div class="border-y border-white/10 py-5 space-y-4">
        <div class="space-y-1">
          <p class="text-sm font-bold text-white">
            {onboarded ? '¿Listo para tu primera sesión?' : 'Empieza en menos de un minuto'}
          </p>
          {onboarded && planParts.length > 0 && (
            <p class="text-xs font-semibold text-gray-300 tabular-nums">{planParts.join(' · ')}</p>
          )}
          <p class="text-xs text-gray-400">
            {routines.length > 0 ? `Rutinas activas: ${routines.join(' · ')}` : 'Todavía no tienes rutinas definidas.'}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          {!onboarded ? (
            <>
              <button type="button" class="btn-primary min-h-[44px] px-5" onClick={onOpenWizard}>
                Configurar mi plan (1 min)
              </button>
              <button type="button" class="btn min-h-[44px]" onClick={() => onStartWorkout()}>
                + Empezar entreno en vivo
              </button>
            </>
          ) : (
            <>
              <button type="button" class="btn-primary min-h-[44px] px-5" onClick={() => onStartWorkout()}>
                + Empezar entreno en vivo
              </button>
              <button type="button" class="btn min-h-[44px]" onClick={onGoLog}>
                Registrar hecho
              </button>
            </>
          )}
        </div>

        <div class="pt-1">
          <button
            type="button"
            aria-expanded={moreOpen ? 'true' : 'false'}
            aria-controls="onboarding-more-panel"
            class="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span class="min-w-0">
              <span class="block text-xs font-bold text-white">Más formas de empezar</span>
              <span class="block truncate text-[11px] text-gray-400">
                Abrir rutina directa · Editar rutinas · Medidas · Importar
              </span>
            </span>
            <Icon name={moreOpen ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
          </button>

          <Collapsible open={moreOpen} keepMounted>
            <div id="onboarding-more-panel" class="space-y-4 pt-3">
              {routines.length > 0 && (
                <div class="space-y-1.5">
                  <span class="text-xs font-semibold text-gray-300 block">Abrir rutina directa:</span>
                  <div class="flex flex-wrap items-center gap-2">
                    {routines.map((r, idx) => {
                      const hex = routineColor(r, state.settings, idx);
                      const count = state.settings.routines[r]?.length ?? 0;
                      return (
                        <button key={r} type="button" class="btn-sm" onClick={() => onStartWorkout(r)}>
                          <span class="h-2 w-2 rounded-full" style={{ background: hex }} aria-hidden="true" />
                          <span>{r}</span>
                          <span class="text-gray-400 tabular-nums">({count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" class="btn-sm" onClick={() => onNavigateTab(routines[0] ?? 'plan')}>
                  Ver y editar rutinas
                </button>
                {onboarded ? (
                  <button type="button" class="btn-sm" onClick={onOpenWizard}>
                    Editar perfil y objetivo
                  </button>
                ) : (
                  <button type="button" class="btn-sm" onClick={onGoLog}>
                    Registrar hecho
                  </button>
                )}
                <button type="button" class="btn-sm" onClick={() => onNavigateTab('body')}>
                  <Icon name="body" className="h-4 w-4" /> Registrar medidas
                </button>
                <button type="button" class="btn-sm" onClick={() => onNavigateTab('data')}>
                  <Icon name="upload" className="h-4 w-4" /> Importar datos
                </button>
              </div>
            </div>
          </Collapsible>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button
          type="button"
          class="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg text-xs font-semibold text-gray-300 underline underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => setGuideOpen(true)}
        >
          Cómo empezar (3 pasos)
        </button>
        {onStartTour && (
          <button
            type="button"
            class="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg text-xs font-semibold text-gray-400 underline underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onStartTour}
          >
            ¿Primera vez? Ver tutorial guiado (1 min)
          </button>
        )}
      </div>

      {guideOpen && !state.activeModal && <QuickStartGuideModal onClose={() => setGuideOpen(false)} />}
    </div>
  );
}
