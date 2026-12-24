import {
  WIZARD_DAYS_OPTIONS,
  WIZARD_EXPERIENCES,
  WIZARD_GOALS,
  recommendTemplate,
  type WizardDraft,
} from '../../store/wizardSelectors';

export { WizardStep2 } from './WizardStep2';

interface WizardStepProps {
  /** Borrador actual del asistente con perfil, objetivo y plantilla. */
  draft: WizardDraft;
  /** Actualiza campos individuales del borrador sin reiniciar el paso. */
  onPatch: (patch: Partial<WizardDraft>) => void;
}

/** Paso 1 del asistente: objetivo, nivel de experiencia y frecuencia semanal. */
export function WizardStep1({ draft, onPatch }: WizardStepProps) {
  return (
    <div class="space-y-4">
      <div>
        <span class="lbl">Objetivo principal</span>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Objetivo principal">
          {WIZARD_GOALS.map((g) => {
            const active = draft.goal === g.id;
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={active ? 'true' : 'false'}
                class={`min-h-[44px] rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                onClick={() => onPatch({ goal: g.id })}
              >
                <div class="text-sm font-bold text-white">{g.label}</div>
                <p class="mt-0.5 text-[11px] text-gray-400 leading-snug">{g.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span class="lbl">Nivel de experiencia en fuerza</span>
        <div class="grid grid-cols-3 gap-2" role="group" aria-label="Nivel de experiencia">
          {WIZARD_EXPERIENCES.map((e) => {
            const active = draft.experience === e.id;
            return (
              <button
                key={e.id}
                type="button"
                aria-pressed={active ? 'true' : 'false'}
                class={`min-h-[44px] rounded-xl border px-2.5 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/20 text-white' : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25'}`}
                onClick={() =>
                  onPatch({
                    experience: e.id,
                    ...(draft.templateKey !== 'keep' ? { templateKey: recommendTemplate(draft.daysPerWeek, e.id) } : {}),
                    ...(e.id === 'beginner' ? { aiTone: 'simple' } : {}),
                  })
                }
              >
                <span class="block text-xs sm:text-sm font-bold">{e.label}</span>
                <span class="block text-[10px] text-gray-400">{e.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span class="lbl">Días de entrenamiento por semana</span>
        <div class="grid grid-cols-5 gap-1.5 sm:gap-2" role="group" aria-label="Días por semana">
          {WIZARD_DAYS_OPTIONS.map((d) => {
            const active = draft.daysPerWeek === d;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={active ? 'true' : 'false'}
                class={`min-h-[44px] rounded-xl border px-2 py-2 text-center tabular-nums text-xs sm:text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/20 text-white' : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25'}`}
                onClick={() => onPatch({ daysPerWeek: d, ...(draft.templateKey !== 'keep' ? { templateKey: recommendTemplate(d, draft.experience) } : {}) })}
              >
                {d} días
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
