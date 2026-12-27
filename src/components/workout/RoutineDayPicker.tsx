import { t, tDayName, tPlural } from '../../i18n';
import type { DayPickerRoutineItem } from '../../store/workoutSelectors';
import { fmtDate } from '../../ui/shared';
import { Icon } from '../common/Icon';

interface RoutineDayPickerProps {
  /** Lista preparada de rutinas disponibles con su sugerencia diaria. */
  items: DayPickerRoutineItem[];
  /** Inicia la sesión en vivo con la rutina o en modo `'Libre'`. */
  onStartWorkout: (day: string) => void;
  /** Redirige a la vista de registro histórico (`Registrar hecho`). */
  onGoToLog: () => void;
  /** Abre el creador de rutinas cuando el usuario aún no tiene ninguna. */
  onCreateRoutine?: () => void;
  /** Abre el asistente inicial con plantillas recomendadas cuando no hay rutinas. */
  onOpenWizard?: () => void;
}

/**
 * Pantalla inicial de `En vivo` para elegir la rutina del día o comenzar un entreno libre.
 */
export function RoutineDayPicker({ items, onStartWorkout, onGoToLog, onCreateRoutine, onOpenWizard }: RoutineDayPickerProps) {
  return (
    <div class="mx-auto max-w-xl space-y-5 py-1">
      <div class="space-y-1">
        <h1 class="text-xl font-extrabold text-white">{t('workout.pickerTitle')}</h1>
        <p class="text-sm text-gray-400">{t('workout.pickerSubtitle')}</p>
      </div>

      <div data-tour="train-picker-list" class="divide-y divide-white/10 border-y border-white/10">
        {items.length === 0 && onOpenWizard && (
          <button
            type="button"
            class="flex min-h-[68px] w-full items-center justify-between gap-3 bg-electricBlue/[0.06] py-3.5 px-2.5 text-left transition-colors hover:bg-electricBlue/10 active:bg-electricBlue/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onOpenWizard}
          >
            <div class="space-y-0.5">
              <p class="text-sm font-extrabold text-white">{t('workout.setupPlan1Min')}</p>
              <p class="text-xs text-gray-400">{t('workout.setupPlanSub')}</p>
            </div>
            <Icon name="play" className="h-4 w-4 shrink-0 text-blue-300" />
          </button>
        )}

        {items.map((item) => (
          <button
            key={item.day}
            type="button"
            class={`flex min-h-[68px] w-full items-center justify-between gap-3 py-3.5 px-2.5 text-left transition-colors active:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${item.isSuggested ? 'bg-electricBlue/[0.06]' : 'hover:bg-white/[0.03]'}`}
            onClick={() => onStartWorkout(item.day)}
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                <span class="text-base font-extrabold text-white">{tDayName(item.day)}</span>
                {item.sub && <span class="text-xs text-gray-400">· {item.sub}</span>}
                {item.weekdaysLabel && <span class="text-xs text-gray-400">· {item.weekdaysLabel}</span>}
                {item.isSuggested && (
                  <span class="rounded-full bg-electricBlue px-2 py-0.5 text-[10px] font-bold" style={{ color: 'rgb(var(--c-accent-fg))' }}>
                    {t('workout.upToday')}
                  </span>
                )}
              </div>
              <p class="text-xs text-gray-400 tabular-nums">
                {tPlural('workout.exercises', item.exerciseCount)} · {tPlural('common.sets', item.totalSets)}{item.lastDate ? ` · ${t('workout.lastDate', { date: fmtDate(item.lastDate) })}` : ''}
              </p>
            </div>
            <Icon name="play" className={`h-4 w-4 shrink-0 ${item.isSuggested ? 'text-blue-300' : 'text-gray-400'}`} />
          </button>
        ))}

        <button
          type="button"
          class="flex min-h-[64px] w-full items-center justify-between gap-3 py-3.5 px-2.5 text-left transition-colors hover:bg-white/[0.03] active:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => onStartWorkout('Libre')}
        >
          <div class="space-y-0.5">
            <p class="text-sm font-bold text-white">{t('nav.freeWorkoutTitle')}</p>
            <p class="text-xs text-gray-400">{t('workout.freeSub')}</p>
          </div>
          <Icon name="plus" className="h-5 w-5 shrink-0 text-blue-300" />
        </button>

        {items.length === 0 && onCreateRoutine && (
          <button
            type="button"
            class="flex min-h-[60px] w-full items-center justify-between gap-3 py-3 px-2.5 text-left transition-colors hover:bg-white/[0.03] active:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
            onClick={onCreateRoutine}
          >
            <div class="space-y-0.5">
              <p class="text-sm font-bold text-blue-300">{t('workout.createFirstRoutine')}</p>
              <p class="text-xs text-gray-400">{t('workout.createFirstRoutineSub')}</p>
            </div>
            <Icon name="edit" className="h-4 w-4 shrink-0 text-blue-300" />
          </button>
        )}
      </div>

      <div class="pt-1 text-center">
        <button
          type="button"
          class="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-gray-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={onGoToLog}
        >
          <Icon name="edit" className="h-3.5 w-3.5" /> {t('workout.alreadyFinishedCta')}
        </button>
      </div>
    </div>
  );
}
