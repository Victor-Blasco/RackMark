import { WIZARD_DAYS_OPTIONS, WIZARD_EXPERIENCES } from '../../store/wizardSelectors';
import type { AthleteProfile, ExperienceLevel } from '../../types';
import { ListboxSelect } from '../common/ListboxSelect';
import { SegmentedControl, type SegmentedOption } from '../common/SegmentedControl';

interface AthleteProfileSectionProps {
  /** Perfil biométrico y objetivo actual del usuario. */
  profile: AthleteProfile;
  /** Abre el asistente guiado inicial en 3 pasos. */
  onOpenWizard: () => void;
  /** Actualiza el sexo biológico de referencia. */
  onChangeSex: (sex: string) => void;
  /** Valida y guarda la edad introducida. */
  onChangeAge: (raw: string) => void;
  /** Valida y guarda la altura en cm. */
  onChangeHeight: (raw: string) => void;
  /** Actualiza el objetivo de entrenamiento seleccionado. */
  onChangeGoal: (val: string) => void;
  /** Actualiza el nivel de experiencia. */
  onChangeExperience: (val: string) => void;
  /** Actualiza la disponibilidad de días semanales. */
  onChangeDays: (raw: string) => void;
  /** Oculta el encabezado `<h2>` interno cuando el contenedor ya muestra título. */
  hideTitle?: boolean;
}

const SEX_OPTIONS: ReadonlyArray<SegmentedOption<'hombre' | 'mujer'>> = [
  { id: 'hombre', label: 'Hombre' },
  { id: 'mujer', label: 'Mujer' },
];

const EXPERIENCE_OPTIONS: ReadonlyArray<SegmentedOption<ExperienceLevel>> = WIZARD_EXPERIENCES.map((e) => ({
  id: e.id,
  label: e.label,
}));

const DAY_OPTIONS: ReadonlyArray<SegmentedOption<string>> = WIZARD_DAYS_OPTIONS.map((d) => ({
  id: String(d),
  label: String(d),
}));

const SEGMENTED_CONTAINER = 'grid rounded-xl border border-white/10 bg-gray-950/60 p-1 gap-1';
const SEGMENTED_BUTTON = 'min-h-[44px] sm:min-h-[34px] px-2 py-1.5 text-xs font-bold';

/**
 * Formulario de perfil del atleta utilizado en estimaciones energéticas e informes IA.
 */
export function AthleteProfileSection({
  profile,
  onOpenWizard,
  onChangeSex,
  onChangeAge,
  onChangeHeight,
  onChangeGoal,
  onChangeExperience,
  onChangeDays,
  hideTitle = false,
}: AthleteProfileSectionProps) {
  const customSex = Boolean(profile.sex && profile.sex !== 'hombre' && profile.sex !== 'mujer');
  const sexValue = (profile.sex === 'hombre' || profile.sex === 'mujer' ? profile.sex : '') as 'hombre' | 'mujer';
  const expValue = (profile.experience ?? '') as ExperienceLevel;
  const daysValue = profile.daysPerWeek != null ? String(profile.daysPerWeek) : '';

  return (
    <div class="space-y-3">
      {!hideTitle && (
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 class="font-bold text-white">Perfil del atleta</h2>
            <p class="text-xs text-gray-400 mt-0.5">
              Se utiliza para calcular tu gasto energético diario y contextualizar el informe de IA.
            </p>
          </div>
          <button type="button" class="btn-sm btn-accent" onClick={onOpenWizard}>
            Asistente inicial
          </button>
        </div>
      )}

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label class="block">
          <span class="lbl">Edad</span>
          <input
            class="inp tabular-nums font-medium"
            type="number"
            inputMode="numeric"
            enterKeyHint="done"
            min="12"
            max="110"
            placeholder="Ej. 25"
            value={profile.age ?? ''}
            onChange={(e) => onChangeAge(e.currentTarget.value)}
          />
        </label>
        <label class="block">
          <span class="lbl">Altura (cm)</span>
          <input
            class="inp tabular-nums font-medium"
            type="number"
            inputMode="numeric"
            enterKeyHint="done"
            min="100"
            max="250"
            placeholder="Ej. 170"
            value={profile.height ?? ''}
            onChange={(e) => onChangeHeight(e.currentTarget.value)}
          />
        </label>
        <div>
          <span class="lbl">Objetivo</span>
          <ListboxSelect
            ariaLabel="Objetivo"
            className="w-full"
            value={(profile.goal ?? '') as '' | 'bulk' | 'cut' | 'recomp' | 'strength'}
            placeholder="Sin definir"
            options={[
              { id: '', label: 'Sin definir' },
              { id: 'bulk', label: 'Ganar músculo' },
              { id: 'cut', label: 'Definición' },
              { id: 'recomp', label: 'Perder grasa y ganar músculo' },
              { id: 'strength', label: 'Fuerza máxima' },
            ]}
            onChange={onChangeGoal}
          />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <span class="lbl">Sexo</span>
          <SegmentedControl
            options={SEX_OPTIONS}
            value={sexValue}
            ariaLabel="Sexo"
            className={`${SEGMENTED_CONTAINER} grid-cols-2`}
            buttonClassName={SEGMENTED_BUTTON}
            onChange={onChangeSex}
          />
          {customSex && (
            <p class="mt-1 text-[11px] text-gray-400">Valor previo guardado: {profile.sex}</p>
          )}
        </div>
        <div>
          <span class="lbl">Días / semana</span>
          <SegmentedControl
            options={DAY_OPTIONS}
            value={daysValue}
            ariaLabel="Días por semana"
            className={`${SEGMENTED_CONTAINER} grid-cols-5`}
            buttonClassName={`${SEGMENTED_BUTTON} tabular-nums`}
            onChange={onChangeDays}
          />
        </div>
      </div>

      <div>
        <span class="lbl">Experiencia</span>
        <SegmentedControl
          options={EXPERIENCE_OPTIONS}
          value={expValue}
          ariaLabel="Nivel de experiencia"
          className={`${SEGMENTED_CONTAINER} grid-cols-3`}
          buttonClassName={SEGMENTED_BUTTON}
          onChange={onChangeExperience}
        />
      </div>

      {hideTitle && (
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
          <p class="text-xs text-gray-400">Se utiliza para calcular tu gasto energético diario y contextualizar el informe de IA.</p>
          <button type="button" class="btn-sm btn-accent" onClick={onOpenWizard}>
            Asistente inicial
          </button>
        </div>
      )}
    </div>
  );
}
