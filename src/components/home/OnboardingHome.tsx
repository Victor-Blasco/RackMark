import { useState } from 'preact/hooks';
import { WIZARD_GOALS } from '../../store/wizardSelectors';
import { suggestedNextRoutine } from '../../store/workoutSelectors';
import { routineColor, routineNames, type State } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';

interface OnboardingHomeProps {
  /** Estado global con configuración y medidas iniciales. */
  state: State;
  /** Abre el asistente inicial de configuración en 2 pasos. */
  onOpenWizard: () => void;
  /** Inicia la vista `En vivo` directamente con una rutina o en modo `'Libre'`. */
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
  const routines = routineNames(state.settings);
  const onboarded = Boolean(state.settings.onboardingCompleted);
  const goalLabel = WIZARD_GOALS.find((g) => g.id === state.settings.profile.goal)?.label;
  const days = state.settings.profile.daysPerWeek;
  const planParts = [goalLabel ? `Objetivo: ${goalLabel}` : null, days ? `${days} días/sem` : null].filter(Boolean);
  const firstRoutine = suggestedNextRoutine(state, routines) ?? routines[0];
  const firstRoutineExs = firstRoutine ? (state.settings.routines[firstRoutine] ?? []) : [];
  const firstRoutineIdx = firstRoutine ? Math.max(0, routines.indexOf(firstRoutine)) : 0;
  const firstRoutinePreview = firstRoutineExs.slice(0, 4).map((e) => e.name).join(' · ');
  const otherRoutines = firstRoutine ? routines.filter((r) => r !== firstRoutine) : [];
  const hasRoutine = routines.length > 0;
  const steps = [
    { done: hasRoutine || onboarded, title: 'Elige o crea tu rutina', desc: hasRoutine ? `${routines.length} ${routines.length === 1 ? 'rutina lista' : 'rutinas listas'} para empezar.` : 'Usa una plantilla en 1 min o créala a tu medida.' },
    { done: false, title: 'Guarda tu primera sesión', desc: 'Desbloquea gráficas, volumen y sugerencias de carga.' },
    { done: Boolean(state.user), title: 'Sincronización en nube (opcional)', desc: state.user ? 'Tu cuenta está conectada.' : 'Tus datos se guardan en este dispositivo sin registro.' },
  ];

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
          {onboarded && firstRoutine ? (
            <div class="space-y-0.5 pt-1">
              <p class="flex items-center gap-2 text-xs font-semibold text-white tabular-nums">
                <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: routineColor(firstRoutine, state.settings, firstRoutineIdx) }} aria-hidden="true" />
                <span>Siguiente: {firstRoutine}</span>
                <span class="text-gray-400">· {firstRoutineExs.length} {firstRoutineExs.length === 1 ? 'ejercicio' : 'ejercicios'}</span>
              </p>
              {firstRoutinePreview && (
                <p class="truncate text-xs text-gray-400">{firstRoutinePreview}</p>
              )}
            </div>
          ) : (
            <p class="text-xs text-gray-400">
              {hasRoutine ? `Rutinas activas: ${routines.join(' · ')}` : 'Todavía no tienes rutinas definidas.'}
            </p>
          )}
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          {!onboarded ? (
            <>
              <button type="button" class="btn-primary min-h-[44px] px-5" onClick={onOpenWizard}>
                Configurar mi plan (1 min)
              </button>
              <button
                type="button"
                class="btn min-h-[44px]"
                onClick={() => onStartWorkout(firstRoutine ?? 'Libre')}
              >
                {firstRoutine ? `Empezar ${firstRoutine}` : '+ Empezar entreno libre'}
              </button>
            </>
          ) : firstRoutine ? (
            <>
              <button type="button" class="btn-primary min-h-[44px] px-5" onClick={() => onStartWorkout(firstRoutine)}>
                Empezar {firstRoutine} ahora
              </button>
              <button type="button" class="btn min-h-[44px]" onClick={onGoLog}>
                Registrar hecho
              </button>
            </>
          ) : (
            <>
              <button type="button" class="btn-primary min-h-[44px] px-5" onClick={() => onStartWorkout('Libre')}>
                + Empezar entreno libre
              </button>
              <button type="button" class="btn min-h-[44px]" onClick={() => onNavigateTab('plan')}>
                Crear mi primera rutina
              </button>
            </>
          )}
        </div>

        {onboarded && otherRoutines.length > 0 && (
          <div class="flex flex-wrap items-center gap-2 pt-1">
            {otherRoutines.map((r) => {
              const idx = Math.max(0, routines.indexOf(r));
              const hex = routineColor(r, state.settings, idx);
              const count = state.settings.routines[r]?.length ?? 0;
              return (
                <button key={r} type="button" class="btn-sm" onClick={() => onStartWorkout(r)}>
                  <span class="h-2 w-2 rounded-full" style={{ backgroundColor: hex }} aria-hidden="true" />
                  <span>{r}</span>
                  <span class="text-gray-400 tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>
        )}

        {!onboarded && (
          <ol class="divide-y divide-white/[0.06] border-t border-white/10 pt-2" aria-label="Primeros pasos">
            {steps.map((step, i) => (
              <li key={step.title} class="flex items-start gap-3 py-2.5">
                <span class={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${step.done ? 'bg-emeraldGreen/20 text-emeraldGreen' : 'border border-white/15 text-gray-400'}`}>
                  {step.done ? <Icon name="check" className="h-3 w-3" /> : i + 1}
                </span>
                <div class="min-w-0">
                  <p class={`text-xs font-bold ${step.done ? 'text-gray-300' : 'text-white'}`}>{step.title}</p>
                  <p class="text-[11px] text-gray-400">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        )}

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
                Editar rutinas · Medidas · Importar datos
              </span>
            </span>
            <Icon name={moreOpen ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
          </button>

          <Collapsible open={moreOpen} keepMounted>
            <div id="onboarding-more-panel" class="space-y-3 pt-3">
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

      {onStartTour && (
        <button
          type="button"
          class="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg text-xs font-semibold text-gray-300 underline underline-offset-4 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={onStartTour}
        >
          Ver tutorial guiado (1 min)
        </button>
      )}
    </div>
  );
}
