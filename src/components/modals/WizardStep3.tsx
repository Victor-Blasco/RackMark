import { useState } from 'preact/hooks';
import { ROUTINE_TEMPLATES } from '../../lib/seed';
import { WIZARD_TONES, recommendTemplate, type WizardDraft } from '../../store/wizardSelectors';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';

interface WizardStep3Props {
  /** Borrador actual del asistente con objetivo, disponibilidad y plantilla. */
  draft: WizardDraft;
  /** Permite ocultar la opción de mantener rutinas si aún no se completó el onboarding. */
  showKeep?: boolean;
  /** Indica si el usuario tiene rutinas previas creadas. */
  hasRoutines?: boolean;
  /** Actualiza campos individuales del borrador sin reiniciar el paso. */
  onPatch: (patch: Partial<WizardDraft>) => void;
}

/** Paso 3 del asistente: selección de plantilla recomendada y preferencias opcionales de informes IA. */
export function WizardStep3({ draft, showKeep = true, hasRoutines = true, onPatch }: WizardStep3Props) {
  const [toneOpen, setToneOpen] = useState(false);
  const recommended = recommendTemplate(draft.daysPerWeek, draft.experience);
  const selectedTpl = draft.templateKey !== 'keep' && draft.templateKey !== 'none' ? ROUTINE_TEMPLATES[draft.templateKey] : undefined;
  const toneLabel = draft.aiTone === 'technical' ? 'Técnico' : 'Sencillo';

  return (
    <div class="space-y-3">
      <div class="space-y-2">
        <span class="lbl">Distribución de rutina recomendada</span>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Plantilla de rutina">
          {Object.entries(ROUTINE_TEMPLATES).map(([k, tpl]) => {
            const active = draft.templateKey === k;
            const isRec = k === recommended;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={active ? 'true' : 'false'}
                class={`min-h-[44px] rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                onClick={() => onPatch({ templateKey: k })}
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-bold text-white">{tpl.label}</span>
                  {isRec && <span class="shrink-0 whitespace-nowrap rounded-full bg-emeraldGreen/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">Recomendada</span>}
                </div>
                <p class="mt-0.5 text-[11px] text-gray-400">{tpl.desc}</p>
              </button>
            );
          })}
        </div>
        {showKeep && hasRoutines ? (
          <button
            type="button"
            aria-pressed={draft.templateKey === 'keep' ? 'true' : 'false'}
            class={`w-full min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${draft.templateKey === 'keep' ? 'border-electricBlue bg-electricBlue/15 text-white' : 'border-white/10 bg-white/[0.02] text-gray-400 hover:border-white/25 hover:text-gray-200'}`}
            onClick={() => onPatch({ templateKey: 'keep' })}
          >
            Mantener mis rutinas actuales sin sobrescribir
          </button>
        ) : (
          <button
            type="button"
            aria-pressed={draft.templateKey === 'none' ? 'true' : 'false'}
            class={`w-full min-h-[44px] rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${draft.templateKey === 'none' ? 'border-electricBlue bg-electricBlue/15 text-white' : 'border-white/10 bg-white/[0.02] text-gray-300 hover:border-white/25 hover:text-white'}`}
            onClick={() => onPatch({ templateKey: 'none' })}
          >
            <div class="text-xs font-bold text-white">Crear mi propia rutina más tarde</div>
            <p class="mt-0.5 text-[11px] text-gray-400">Empieza sin rutinas predefinidas y créalas a tu medida cuando quieras.</p>
          </button>
        )}
      </div>

      {draft.templateKey === 'none' && (
        <p class="border-t border-white/10 pt-2.5 text-[11px] text-gray-400">
          No se cargará ninguna plantilla: podrás crear tus rutinas cuando quieras desde «+ Nueva rutina».
        </p>
      )}

      {selectedTpl && (
        <div class="border-t border-white/10 pt-2.5 space-y-1.5">
          <span class="text-[11px] font-bold uppercase tracking-wider text-gray-400">Vista previa · {selectedTpl.label}</span>
          <div class="flex flex-wrap gap-1.5 text-xs">
            {Object.entries(selectedTpl.routines).map(([day, exs]) => (
              <span key={day} class="rounded-md bg-white/[0.05] px-2 py-0.5 text-gray-200 tabular-nums">
                <b class="text-white">{day}</b> · {exs.length} ej.
              </span>
            ))}
          </div>
          {Object.keys(selectedTpl.routines).length !== draft.daysPerWeek && (
            <p class="text-[11px] text-gray-400">
              Con {draft.daysPerWeek} días/semana, la app rotará estas rutinas automáticamente.
            </p>
          )}
        </div>
      )}

      <div class="border-t border-white/10 pt-2.5">
        <button
          type="button"
          aria-expanded={toneOpen ? 'true' : 'false'}
          aria-controls="wizard-ai-tone"
          class="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => setToneOpen((v) => !v)}
        >
          <span class="min-w-0">
            <span class="block text-xs font-bold text-white">Preferencias de informes IA (por defecto: {toneLabel})</span>
            <span class="block truncate text-[11px] text-gray-400">Puedes cambiarlo cuando quieras en Ajustes</span>
          </span>
          <Icon name={toneOpen ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
        </button>

        <Collapsible open={toneOpen} keepMounted>
          <div id="wizard-ai-tone" class="pt-2.5">
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Tono del Coach IA">
              {WIZARD_TONES.map((t) => {
                const active = draft.aiTone === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active ? 'true' : 'false'}
                    class={`min-h-[44px] rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                    onClick={() => onPatch({ aiTone: t.id })}
                  >
                    <div class="text-sm font-bold text-white">{t.label}</div>
                    <p class="mt-0.5 text-[11px] text-gray-400 leading-snug">{t.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </Collapsible>
      </div>
    </div>
  );
}
