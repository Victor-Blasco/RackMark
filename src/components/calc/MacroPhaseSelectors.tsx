import { type TranslationKey, t } from '../../i18n';
import { ACTIVITY_OPTIONS, NUTRITION_PHASES } from '../../lib/nutrition';

const ACT_BTN_BASE = 'min-h-[44px] rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';
const GOAL_BTN_BASE = 'min-h-[44px] rounded-xl border px-2 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';
const PHASE_BTN_BASE = 'min-h-[44px] rounded-xl border px-2 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

const ACTIVITY_KEYS: Record<number, { title: TranslationKey; subtitle: TranslationKey }> = {
  1.55: { title: 'calc.actTitle155', subtitle: 'calc.actSub155' },
  1.65: { title: 'calc.actTitle165', subtitle: 'calc.actSub165' },
  1.75: { title: 'calc.actTitle175', subtitle: 'calc.actSub175' },
};

const PHASE_KEYS: Record<string, TranslationKey> = {
  maintenance: 'calc.phaseMaintenance',
  recomp: 'calc.phaseRecomp',
  bulk: 'calc.phaseBulk',
  surplus: 'calc.phaseSurplus',
  'cut-soft': 'calc.phaseCutSoft',
  cut: 'calc.phaseCut',
};

function phaseDeltaColor(delta: number): string {
  if (delta > 0) return 'text-emerald-300';
  if (delta < 0) return 'text-amberGold';
  return 'text-gray-400';
}

interface MacroBasicSelectorsProps {
  /** Factor de actividad seleccionado. */
  cAct: string;
  /** Ajuste calórico seleccionado (`delta`). */
  cGoal: string;
  /** Factor recomendado en base a sesiones y pasos recientes. */
  recommendedAct: number;
  /** Actualiza actividad o fase energética. */
  onUpdateField: (field: 'act' | 'goal', val: string) => void;
}

/**
 * Selectores esenciales en primer plano: actividad semanal y objetivo en 3 opciones claras.
 */
export function MacroBasicSelectors({ cAct, cGoal, recommendedAct, onUpdateField }: MacroBasicSelectorsProps) {
  const goalNum = Number(cGoal) || 0;
  const basicGoals = [
    { id: 'lose', label: t('calc.goalLose'), defaultDelta: '-350', matches: (d: number) => d < 0 },
    { id: 'maintain', label: t('calc.goalMaintain'), defaultDelta: '0', matches: (d: number) => d === 0 },
    { id: 'gain', label: t('calc.goalGain'), defaultDelta: '225', matches: (d: number) => d > 0 },
  ] as const;

  return (
    <>
      <div class="space-y-2">
        <span class="lbl">{t('calc.weeklyActivity')}</span>
        <div role="radiogroup" aria-label={t('calc.activityFactorAria')} class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {ACTIVITY_OPTIONS.map((option) => {
            const active = Number(cAct) === option.factor;
            const cls = active ? 'border-electricBlue bg-electricBlue/15' : 'border-white/10 hover:border-white/25';
            const keys = ACTIVITY_KEYS[option.factor];
            const title = keys ? t(keys.title) : option.title;
            const subtitle = keys ? t(keys.subtitle) : option.subtitle;
            return (
              <button
                key={option.factor}
                type="button"
                role="radio"
                tabIndex={active ? 0 : -1}
                aria-checked={active ? 'true' : 'false'}
                class={`${ACT_BTN_BASE} ${cls}`}
                onClick={() => onUpdateField('act', String(option.factor))}
              >
                <span class="flex min-h-5 flex-wrap items-center justify-between gap-1">
                  <b class="text-sm text-white">{title}</b>
                  {recommendedAct === option.factor && (
                    <span class="shrink-0 whitespace-nowrap rounded-full bg-emeraldGreen/15 px-1.5 py-0.5 text-[10px] font-bold leading-4 text-emerald-300">
                      {t('calc.basedOnData')}
                    </span>
                  )}
                </span>
                <span class="mt-0.5 block text-[11px] text-gray-400">{subtitle}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div class="space-y-2">
        <span class="lbl">{t('calc.yourGoal')}</span>
        <div role="radiogroup" aria-label={t('calc.primaryGoalAria')} class="grid grid-cols-3 gap-2">
          {basicGoals.map((goal) => {
            const active = goal.matches(goalNum);
            const cls = active
              ? 'border-electricBlue bg-electricBlue/15 text-blue-200'
              : 'border-white/10 text-gray-300 hover:border-white/25 hover:text-white';
            return (
              <button
                key={goal.id}
                type="button"
                role="radio"
                tabIndex={active ? 0 : -1}
                aria-checked={active ? 'true' : 'false'}
                class={`${GOAL_BTN_BASE} ${cls}`}
                onClick={() => {
                  if (!active) onUpdateField('goal', goal.defaultDelta);
                }}
              >
                <span class="block text-xs font-bold leading-tight">{goal.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

interface MacroFinePhaseSelectorProps {
  /** Ajuste calórico seleccionado (`delta`). */
  cGoal: string;
  /** Actualiza la fase energética exacta. */
  onUpdateField: (field: 'goal', val: string) => void;
}

/**
 * Selector fino de ritmo calórico (6 fases) mostrado dentro de `Ajustes avanzados`.
 */
export function MacroFinePhaseSelector({ cGoal, onUpdateField }: MacroFinePhaseSelectorProps) {
  return (
    <div class="space-y-2">
      <span class="lbl">{t('calc.exactRateLabel')}</span>
      <div role="radiogroup" aria-label={t('calc.energyPhaseAria')} class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {NUTRITION_PHASES.map((phase) => {
          const active = Number(cGoal) === phase.delta;
          const cls = active
            ? 'border-electricBlue bg-electricBlue/15 text-blue-200'
            : 'border-white/10 text-gray-300 hover:border-white/25 hover:text-white';
          const label = PHASE_KEYS[phase.id] ? t(PHASE_KEYS[phase.id]) : phase.label;
          return (
            <button
              key={phase.id}
              type="button"
              role="radio"
              tabIndex={active ? 0 : -1}
              aria-checked={active ? 'true' : 'false'}
              class={`${PHASE_BTN_BASE} ${cls}`}
              onClick={() => onUpdateField('goal', String(phase.delta))}
            >
              <span class="block text-xs font-bold">{label}</span>
              <span class={`mt-0.5 block tabular-nums text-[11px] ${phaseDeltaColor(phase.delta)}`}>
                {phase.shortLabel} kcal
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
