import { useState } from 'preact/hooks';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';

interface QuickStartGuideModalProps {
  /** Cierra la guía visual corta. */
  onClose: () => void;
}

const GUIDE_STEPS = [
  {
    icon: 'play' as const,
    title: 'Rutina o entreno libre',
    desc: 'Empieza un entreno libre al instante o crea tus rutinas en Rutinas para tener tus ejercicios y objetivos preparados.',
  },
  {
    icon: 'barbell' as const,
    title: 'Un ejercicio cada vez',
    desc: 'En el gimnasio ves solo el ejercicio activo con peso, repeticiones, referencia anterior y temporizador de descanso en 1 toque.',
  },
  {
    icon: 'chart' as const,
    title: 'Volumen real y recuperación',
    desc: 'Cada sesión actualiza tus gráficas de fuerza, series efectivas (1 / 0,5) por músculo, peso corporal y análisis IA.',
  },
] as const;

/**
 * Guía visual opcional en 3 pasos para entender RackMark en segundos sin formularios.
 */
export function QuickStartGuideModal({ onClose }: QuickStartGuideModalProps) {
  const [step, setStep] = useState(0);
  const current = GUIDE_STEPS[step];
  const isLast = step === GUIDE_STEPS.length - 1;

  return (
    <ModalShell
      id="quick-start-guide-modal"
      labelledBy="quickStartGuideTitle"
      describedBy="quickStartGuideDesc"
      panelClass="max-w-sm border-white/15 p-5 space-y-5"
      closeOnBackdrop
      onClose={onClose}
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-extrabold uppercase tracking-wider text-blue-300 tabular-nums">
          Cómo empezar · {step + 1} / {GUIDE_STEPS.length}
        </span>
        <button
          type="button"
          class="min-h-[44px] sm:min-h-[34px] rounded-lg px-2 text-xs font-semibold text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={onClose}
        >
          Omitir
        </button>
      </div>

      <div aria-live="polite" class="py-2 text-center space-y-3">
        <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-electricBlue/35 bg-electricBlue/10 text-blue-300">
          <Icon name={current.icon} className="h-8 w-8" />
        </div>
        <h2 id="quickStartGuideTitle" class="text-lg font-extrabold text-white">
          {current.title}
        </h2>
        <p id="quickStartGuideDesc" class="text-sm text-gray-300 leading-relaxed">
          {current.desc}
        </p>
        <div class="flex justify-center gap-1.5 pt-1" aria-hidden="true">
          {GUIDE_STEPS.map((_, idx) => (
            <span
              key={idx}
              class={`h-1.5 rounded-full transition-all motion-reduce:transition-none ${idx === step ? 'w-5 bg-electricBlue' : 'w-1.5 bg-gray-700'}`}
            />
          ))}
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
        <button
          type="button"
          class="btn min-h-[44px] px-3 text-xs disabled:opacity-30"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          <Icon name="caretLeft" className="h-4 w-4" /> Anterior
        </button>
        {isLast ? (
          <button type="button" class="btn-primary min-h-[44px] px-4 text-xs" onClick={onClose}>
            Empezar ahora
          </button>
        ) : (
          <button
            type="button"
            class="btn-primary min-h-[44px] px-4 text-xs"
            onClick={() => setStep((s) => Math.min(GUIDE_STEPS.length - 1, s + 1))}
          >
            Siguiente <Icon name="caretRight" className="h-4 w-4" />
          </button>
        )}
      </div>
    </ModalShell>
  );
}
