import { t } from '../../i18n';
import { getWizardExperiences, WIZARD_DAYS_OPTIONS } from '../../store/wizardSelectors';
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
  const sexOptions: ReadonlyArray<SegmentedOption<'hombre' | 'mujer'>> = [
    { id: 'hombre', label: t('common.sexMale') },
    { id: 'mujer', label: t('common.sexFemale') },
  ];
  const experienceOptions: ReadonlyArray<SegmentedOption<ExperienceLevel>> = getWizardExperiences().map((e) => ({
    id: e.id,
    label: e.label,
  }));
  const goalOptions: { id: '' | 'bulk' | 'cut' | 'recomp' | 'strength'; label: string }[] = [
    { id: '', label: t('settings.profileUndefined') },
    { id: 'bulk', label: t('settings.goalBulk') },
    { id: 'cut', label: t('settings.goalCut') },
    { id: 'recomp', label: t('settings.profileGoalRecompLong') },
    { id: 'strength', label: t('settings.goalStrength') },
  ];

  return (
    <div class="space-y-3">
      {!hideTitle && (
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 class="font-bold text-white">{t('settings.secProfile')}</h2>
            <p class="text-xs text-gray-400 mt-0.5">
              {t('settings.profileDesc')}
            </p>
          </div>
          <button type="button" class="btn-sm btn-accent" onClick={onOpenWizard}>
            {t('settings.profileWizardBtn')}
          </button>
        </div>
      )}

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label class="block">
          <span class="lbl">{t('settings.profileAge')}</span>
          <input
            class="inp tabular-nums font-medium"
            type="number"
            inputMode="numeric"
            enterKeyHint="done"
            min="12"
            max="110"
            placeholder={t('settings.profileAgePh')}
            value={profile.age ?? ''}
            onChange={(e) => onChangeAge(e.currentTarget.value)}
          />
        </label>
        <label class="block">
          <span class="lbl">{t('settings.profileHeight')}</span>
          <input
            class="inp tabular-nums font-medium"
            type="number"
            inputMode="numeric"
            enterKeyHint="done"
            min="100"
            max="250"
            placeholder={t('settings.profileHeightPh')}
            value={profile.height ?? ''}
            onChange={(e) => onChangeHeight(e.currentTarget.value)}
          />
        </label>
        <div>
          <span class="lbl">{t('settings.profileGoal')}</span>
          <ListboxSelect
            ariaLabel={t('settings.profileGoal')}
            className="w-full"
            value={(profile.goal ?? '') as '' | 'bulk' | 'cut' | 'recomp' | 'strength'}
            placeholder={t('settings.profileUndefined')}
            options={goalOptions}
            onChange={onChangeGoal}
          />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <span class="lbl">{t('settings.profileSex')}</span>
          <SegmentedControl
            options={sexOptions}
            value={sexValue}
            ariaLabel={t('settings.profileSex')}
            className={`${SEGMENTED_CONTAINER} grid-cols-2`}
            buttonClassName={SEGMENTED_BUTTON}
            onChange={onChangeSex}
          />
          {customSex && (
            <p class="mt-1 text-[11px] text-gray-400">{t('settings.profilePrevSex', { sex: profile.sex ?? '' })}</p>
          )}
        </div>
        <div>
          <span class="lbl">{t('settings.profileDays')}</span>
          <SegmentedControl
            options={DAY_OPTIONS}
            value={daysValue}
            ariaLabel={t('settings.profileDaysAria')}
            className={`${SEGMENTED_CONTAINER} grid-cols-5`}
            buttonClassName={`${SEGMENTED_BUTTON} tabular-nums`}
            onChange={onChangeDays}
          />
        </div>
      </div>

      <div>
        <span class="lbl">{t('settings.profileExperience')}</span>
        <SegmentedControl
          options={experienceOptions}
          value={expValue}
          ariaLabel={t('settings.profileExperienceAria')}
          className={`${SEGMENTED_CONTAINER} grid-cols-3`}
          buttonClassName={SEGMENTED_BUTTON}
          onChange={onChangeExperience}
        />
      </div>

      {hideTitle && (
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
          <p class="text-xs text-gray-400">{t('settings.profileDesc')}</p>
          <button type="button" class="btn-sm btn-accent" onClick={onOpenWizard}>
            {t('settings.profileWizardBtn')}
          </button>
        </div>
      )}
    </div>
  );
}
