import { useEffect, useState } from 'preact/hooks';
import { getLocale, t } from '../../i18n';
import { getRoutineTemplates } from '../../lib/seed';
import { getWizardTones, recommendTemplate, type WizardDraft } from '../../store/wizardSelectors';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';

interface WizardStep2Props {
  /** Borrador actual del asistente con objetivo, disponibilidad, plantilla y datos opcionales. */
  draft: WizardDraft;
  /** Permite ocultar la opción de mantener rutinas si aún no se completó el onboarding. */
  showKeep?: boolean;
  /** Indica si el usuario tiene rutinas previas creadas. */
  hasRoutines?: boolean;
  /** Actualiza campos individuales del borrador sin reiniciar el paso. */
  onPatch: (patch: Partial<WizardDraft>) => void;
}

/** Paso 2 del asistente: selección de plantilla con vista previa real y bloque plegable opcional. */
export function WizardStep2({ draft, showKeep = true, hasRoutines = true, onPatch }: WizardStep2Props) {
  const [extrasOpen, setExtrasOpen] = useState(false);
  const templates = getRoutineTemplates(getLocale());
  const tones = getWizardTones();
  const recommended = recommendTemplate(draft.daysPerWeek, draft.experience);
  const selectedTpl = draft.templateKey !== 'keep' && draft.templateKey !== 'none'
    ? templates[draft.templateKey]
    : undefined;
  const tplDays = selectedTpl ? Object.keys(selectedTpl.routines) : [];
  const [previewDay, setPreviewDay] = useState(tplDays[0] ?? '');

  useEffect(() => {
    setPreviewDay(tplDays[0] ?? '');
  }, [draft.templateKey]);

  const activePreviewDay = selectedTpl && tplDays.includes(previewDay) ? previewDay : (tplDays[0] ?? '');
  const previewExercises = selectedTpl && activePreviewDay ? (selectedTpl.routines[activePreviewDay] ?? []) : [];
  const detailsOpen = extrasOpen || Boolean(draft.error);
  const toneLabel = draft.aiTone === 'technical' ? t('ui.toneTechnicalShort') : t('ui.toneSimpleShort');

  return (
    <div class="space-y-4">
      <div class="space-y-2">
        <span class="lbl">{t('modal.wizTemplateLabel')}</span>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label={t('modal.wizTemplateAria')}>
          {Object.entries(templates).map(([k, tpl]) => {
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
                  {isRec && <span class="shrink-0 whitespace-nowrap rounded-full bg-emeraldGreen/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">{t('modal.wizRecommended')}</span>}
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
            {t('modal.wizKeepRoutines')}
          </button>
        ) : (
          <button
            type="button"
            aria-pressed={draft.templateKey === 'none' ? 'true' : 'false'}
            class={`w-full min-h-[44px] rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${draft.templateKey === 'none' ? 'border-electricBlue bg-electricBlue/15 text-white' : 'border-white/10 bg-white/[0.02] text-gray-300 hover:border-white/25 hover:text-white'}`}
            onClick={() => onPatch({ templateKey: 'none' })}
          >
            <div class="text-xs font-bold text-white">{t('modal.wizEmptyTitle')}</div>
            <p class="mt-0.5 text-[11px] text-gray-400">{t('modal.wizEmptySub')}</p>
          </button>
        )}
      </div>

      {draft.templateKey === 'none' && (
        <p class="border-t border-white/10 pt-3 text-xs text-gray-400">
          {t('modal.wizEmptyNote')}
        </p>
      )}

      {selectedTpl && activePreviewDay && (
        <div class="border-t border-white/10 pt-3 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-gray-400">{t('modal.wizPreviewTitle')}</span>
            {tplDays.length !== draft.daysPerWeek && (
              <span class="text-[11px] text-gray-400">{t('modal.wizRotation', { n: draft.daysPerWeek })}</span>
            )}
          </div>
          <div class="flex flex-wrap gap-1.5" role="group" aria-label={t('modal.wizDaysAria')}>
            {tplDays.map((day) => {
              const active = day === activePreviewDay;
              const count = selectedTpl.routines[day]?.length ?? 0;
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active ? 'true' : 'false'}
                  class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/20 text-white' : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25 hover:text-white'}`}
                  onClick={() => setPreviewDay(day)}
                >
                  <span>{day}</span>
                  <span class="text-[11px] text-gray-400">· {count}</span>
                </button>
              );
            })}
          </div>
          <ul class="divide-y divide-white/[0.06] border-t border-white/[0.06]" aria-label={t('modal.wizExercisesAria', { day: activePreviewDay })}>
            {previewExercises.map((ex) => (
              <li key={ex.name} class="flex items-center justify-between gap-3 py-1.5 text-xs">
                <span class="truncate text-gray-200">{ex.name}</span>
                <span class="shrink-0 font-semibold text-gray-400 tabular-nums">{ex.sets}×{ex.reps}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div class="border-t border-white/10 pt-3">
        <button
          type="button"
          aria-expanded={detailsOpen ? 'true' : 'false'}
          aria-controls="wizard-optional-details"
          class="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => setExtrasOpen((v) => !v)}
        >
          <span class="min-w-0">
            <span class="block text-xs font-bold text-white">{t('modal.wizOptionalTitle')}</span>
            <span class="block truncate text-[11px] text-gray-400">{t('modal.wizOptionalSub', { tone: toneLabel })}</span>
          </span>
          <Icon name={detailsOpen ? 'caretUp' : 'caretDown'} className="h-4 w-4 shrink-0 text-gray-400" />
        </button>

        <Collapsible open={detailsOpen} keepMounted>
          <div id="wizard-optional-details" class="space-y-4 pt-3">
            <div>
              <span class="lbl">{t('modal.wizSexLabel')}</span>
              <div class="grid grid-cols-2 gap-2" role="group" aria-label={t('modal.wizSexAria')}>
                {(['hombre', 'mujer'] as const).map((sex) => {
                  const active = draft.sex === sex;
                  return (
                    <button
                      key={sex}
                      type="button"
                      aria-pressed={active ? 'true' : 'false'}
                      class={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/20 text-white' : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25'}`}
                      onClick={() => onPatch({ sex: active ? '' : sex })}
                    >
                      {sex === 'hombre' ? t('common.sexMale') : t('common.sexFemale')}
                    </button>
                  );
                })}
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label class="block col-span-2 sm:col-span-1">
                <span class="lbl">{t('modal.wizWeightLabel')}</span>
                <input id="wizWeight" class="inp tabular-nums font-semibold" type="number" inputMode="decimal" enterKeyHint="next" name="weight" step="0.1" min="25" max="300" value={draft.weight} placeholder={t('modal.wizWeightPh')} onInput={(e) => onPatch({ weight: e.currentTarget.value })} />
              </label>
              <label class="block">
                <span class="lbl">{t('modal.wizAgeLabel')}</span>
                <input id="wizAge" class="inp tabular-nums font-semibold" type="number" inputMode="numeric" enterKeyHint="next" name="age" min="12" max="110" value={draft.age} placeholder={t('modal.wizAgePh')} onInput={(e) => onPatch({ age: e.currentTarget.value })} />
              </label>
              <label class="block">
                <span class="lbl">{t('modal.wizHeightLabel')}</span>
                <input id="wizHeight" class="inp tabular-nums font-semibold" type="number" inputMode="numeric" enterKeyHint="next" name="height" min="100" max="250" value={draft.height} placeholder={t('modal.wizHeightPh')} onInput={(e) => onPatch({ height: e.currentTarget.value })} />
              </label>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <label class="block">
                <span class="lbl">{t('modal.wizBfLabel')}</span>
                <input id="wizBf" class="inp tabular-nums font-medium" type="number" inputMode="decimal" enterKeyHint="next" name="bf" step="0.1" min="3" max="60" value={draft.bf} placeholder={t('modal.wizBfPh')} onInput={(e) => onPatch({ bf: e.currentTarget.value })} />
              </label>
              <label class="block">
                <span class="lbl">{t('modal.wizWaistLabel')}</span>
                <input id="wizWaist" class="inp tabular-nums font-medium" type="number" inputMode="decimal" enterKeyHint="done" name="waist" step="0.1" min="40" max="200" value={draft.waist} placeholder={t('modal.wizWaistPh')} onInput={(e) => onPatch({ waist: e.currentTarget.value })} />
              </label>
            </div>

            <div class="border-t border-white/10 pt-3">
              <span class="lbl">{t('modal.wizAiToneLabel')}</span>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label={t('modal.wizAiToneLabel')}>
                {tones.map((tone) => {
                  const active = draft.aiTone === tone.id;
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      aria-pressed={active ? 'true' : 'false'}
                      class={`min-h-[44px] rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${active ? 'border-electricBlue bg-electricBlue/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
                      onClick={() => onPatch({ aiTone: tone.id })}
                    >
                      <div class="text-sm font-bold text-white">{tone.label}</div>
                      <p class="mt-0.5 text-[11px] text-gray-400 leading-snug">{tone.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Collapsible>
      </div>
    </div>
  );
}
