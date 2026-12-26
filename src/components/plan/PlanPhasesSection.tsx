import { useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import type { Settings } from '../../types';
import { fmtDate, todayIso } from '../../ui/shared';
import { DateInput } from '../common/DateInput';
import { Icon } from '../common/Icon';

interface PlanPhasesSectionProps {
  /** Lista de fases registradas en los ajustes del usuario. */
  phases: Settings['phases'];
  /** Añade una nueva fase nutricional o de entrenamiento. */
  onAddPhase: (name: string, start: string) => void | Promise<void>;
  /** Elimina la fase correspondiente al índice ordenado. */
  onDeletePhase: (sortedIdx: number) => void | Promise<void>;
}

/** Sección de configuración y borrado de fases del bloque de entrenamiento. */
export function PlanPhasesSection({ phases, onAddPhase, onDeletePhase }: PlanPhasesSectionProps) {
  const phaseNameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [start, setStart] = useState(() => todayIso());
  const sorted = [...phases].sort((a, b) => a.start.localeCompare(b.start));
  const quickPhases = [
    t('plan.quickPhaseBulk'),
    t('plan.quickPhaseCut'),
    t('plan.quickPhaseMaint'),
    t('plan.quickPhaseStrength'),
  ];

  return (
    <div class="space-y-4">
      <div>
        <h2 class="text-sm font-bold text-white">{t('plan.phasesTitle')}</h2>
        <p class="text-xs text-gray-400">{t('plan.phasesDesc')}</p>
      </div>
      {sorted.length === 0 ? (
        <p class="text-xs text-gray-400">{t('plan.phasesEmpty')}</p>
      ) : (
        <div class="divide-y divide-white/10 border-y border-white/10">
          {sorted.map((p, i) => (
            <div key={`${p.name}-${p.start}`} class="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div class="min-w-0">
                <b class="text-white">{p.name}</b>{' '}
                <span class="tabular-nums text-gray-400">{t('plan.phaseFromDate', { date: fmtDate(p.start) })}</span>
              </div>
              <button type="button" class="icon-btn text-coralRed hover:bg-coralRed/10" aria-label={t('plan.deletePhaseAria', { name: p.name })} onClick={() => void onDeletePhase(i)}>
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div class="space-y-2.5">
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('plan.quickPhasesAria')}>
          <span class="text-xs text-gray-400 mr-1">{t('plan.quickPhasesLabel')}</span>
          {quickPhases.map((label) => (
            <button
              key={label}
              type="button"
              class="btn-sm min-h-[44px] sm:min-h-[32px]"
              onClick={() => {
                setName(label);
                if (!start) setStart(todayIso());
                phaseNameRef.current?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <form
          id="f-phase"
          class="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const cleanName = name.trim();
            const cleanStart = start.trim() || todayIso();
            void Promise.resolve(onAddPhase(cleanName, cleanStart))
              .then(() => {
                if (cleanName && cleanStart) {
                  setName('');
                  setStart(todayIso());
                }
              })
              .catch(() => {});
          }}
        >
          <input
            ref={phaseNameRef}
            class="inp w-full sm:w-56 text-base sm:text-sm"
            name="name"
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
            enterKeyHint="next"
            placeholder={t('plan.phaseNamePlaceholder')}
            aria-label={t('plan.phaseNameAria')}
            required
          />
          <DateInput
            name="start"
            value={start}
            ariaLabel={t('plan.phaseDateAria')}
            required
            className="w-full sm:w-44"
            inputClassName="text-base sm:text-sm"
            onChange={setStart}
          />
          <button class="btn-primary-sm" type="submit">{t('plan.addPhaseBtn')}</button>
        </form>
      </div>
    </div>
  );
}
