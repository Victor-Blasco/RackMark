import { getIntlLocale, t, tDayName, tMuscle, tPlural } from '../../i18n';
import type { VolumeDetailViewModel } from '../../store/volumeDetailSelectors';
import { fmtDate, r1, short } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';

interface VolumeMuscleModalProps {
  /** Desglose semanal del grupo muscular con sus sesiones y ejercicios. */
  detail: VolumeDetailViewModel | null;
  /** Abre el modal de detalle completo de una sesión concreta. */
  onInspectSession: (sessionId: string) => void;
  /** Navega a la pestaña `Constancia` filtrada por la semana seleccionada. */
  onOpenWeekSessions: (weekStart: string) => void;
  /** Cierra el modal. */
  onClose: () => void;
}

function weekdayShort(iso: string): string {
  const raw = new Intl.DateTimeFormat(getIntlLocale(), { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`))
    .replace(/\.$/, '');
  const wd = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
  return `${wd} ${short(iso)}`.trim();
}

function totalToneClass(detail: VolumeDetailViewModel): string {
  if (detail.totalEffectiveSets < detail.range.min) {
    return detail.isCurrentWeek || detail.range.isAccessory ? 'text-gray-300' : 'text-rose-300';
  }
  return detail.totalEffectiveSets <= detail.range.max ? 'text-emeraldGreen' : 'text-amberGold';
}

/**
 * Modal de desglose semanal para un grupo muscular: muestra qué ejercicios sumaron
 * series efectivas y en qué sesiones se realizaron durante la semana seleccionada.
 */
export function VolumeMuscleModal({
  detail,
  onInspectSession,
  onOpenWeekSessions,
  onClose,
}: VolumeMuscleModalProps) {
  if (!detail) return null;

  return (
    <ModalShell
      id="volume-detail-modal"
      labelledBy="volumeDetailTitle"
      scrollInside={false}
      panelClass="max-w-lg border-white/10 max-h-[82dvh]"
      onClose={onClose}
    >
      <div class="shrink-0 flex items-start justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
        <div class="min-w-0">
          <h2 id="volumeDetailTitle" class="truncate text-lg font-extrabold text-white">{tMuscle(detail.muscle)}</h2>
          <p class="mt-0.5 text-xs text-gray-400 tabular-nums">
            {t('modal.vmSubtitle', { start: short(detail.weekStart), end: short(detail.weekEnd) })}
            {detail.isCurrentWeek ? t('modal.vmCurrentSuffix') : ''}
            {detail.clippedByRange ? t('modal.vmFilterSuffix', { label: detail.boundsLabel }) : ''}
          </p>
        </div>
        <button type="button" aria-label={t('modal.vmCloseAria')} class="icon-btn" onClick={onClose}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div class="shrink-0 grid grid-cols-3 divide-x divide-white/10 border-y border-white/10 py-3 text-center">
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.vmEffSets')}</span>
          <span class={`tabular-nums text-lg font-extrabold ${totalToneClass(detail)}`}>
            {r1(detail.totalEffectiveSets)}
          </span>
          <span class="block text-[11px] text-gray-400 tabular-nums">
            {t('modal.vmTarget', { min: detail.range.min, max: detail.range.max })}
          </span>
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.vmSessions')}</span>
          <span class="tabular-nums text-lg font-extrabold text-white">{detail.sessions.length}</span>
          <span class="block text-[11px] text-gray-400">
            {tPlural('modal.vmWorkout', detail.sessions.length)}
          </span>
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.sdExercises')}</span>
          <span class="tabular-nums text-lg font-extrabold text-white">{detail.uniqueExerciseCount}</span>
          <span class="block text-[11px] text-gray-400 tabular-nums">
            {detail.supportSets > 0
              ? t('modal.vmDirectSupport', { direct: r1(detail.directSets), support: r1(detail.supportSets) })
              : t('modal.vmDirectWork')}
          </span>
        </div>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto px-4 py-3 sm:px-5 space-y-3">
        {detail.sessions.length === 0 ? (
          <p class="py-6 text-center text-sm text-gray-400">
            {t('modal.vmEmpty', { muscle: tMuscle(detail.muscle) })}
          </p>
        ) : (
          <>
            <div class="flex items-baseline justify-between gap-2">
              <h3 class="text-xs font-bold uppercase tracking-wide text-gray-300">{t('modal.vmListTitle')}</h3>
              {detail.supportSets > 0 && (
                <span class="text-[11px] text-gray-400">{t('modal.sdLegendBase')}</span>
              )}
            </div>
            <div class="divide-y divide-white/10">
              {detail.sessions.map((s) => (
                <section key={s.sessionId} class="py-2 first:pt-0 last:pb-0 space-y-1">
                  <button
                    type="button"
                    aria-label={t('modal.vmSessionAria', { day: tDayName(s.day), date: fmtDate(s.date) })}
                    class="flex w-full min-h-[44px] sm:min-h-[36px] items-center justify-between gap-2 px-1.5 -mx-1.5 py-1 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                    onClick={() => onInspectSession(s.sessionId)}
                  >
                    <span class="flex min-w-0 items-center gap-2">
                      <span class="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
                      <span class="truncate text-sm font-bold text-white">{tDayName(s.day)}</span>
                      <span class="text-gray-400" aria-hidden="true">·</span>
                      <span class="shrink-0 text-xs text-gray-300 tabular-nums">{weekdayShort(s.date)}</span>
                    </span>
                    <span class="flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-300 tabular-nums">
                      {r1(s.effectiveSets)} {tPlural('modal.sdEffSet', s.effectiveSets)}
                      <Icon name="caretRight" className="h-3.5 w-3.5 text-gray-400" />
                    </span>
                  </button>

                  <ul class="divide-y divide-white/[0.06] border-l border-white/10 ml-1 pl-3">
                    {s.exercises.map((ex) => (
                      <li key={`${ex.name}-${ex.factor}`} class="flex items-baseline justify-between gap-3 py-1.5 text-xs">
                        <div class="min-w-0 space-y-0.5">
                          <div class="flex items-center gap-1.5 min-w-0">
                            <span class="truncate font-semibold text-gray-100">{ex.name}</span>
                            <span
                              class={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                ex.role === 'primary'
                                  ? 'bg-electricBlue/15 text-blue-300'
                                  : 'bg-white/10 text-gray-300'
                              }`}
                            >
                              {ex.role === 'primary' ? t('modal.vmPrimary') : t('modal.vmSupport')}
                            </span>
                          </div>
                          {ex.setsSummary && (
                            <p class="truncate text-[11px] text-gray-400 tabular-nums">{ex.setsSummary}</p>
                          )}
                        </div>
                        <div class="shrink-0 text-right tabular-nums">
                          <span class="block font-semibold text-gray-100">
                            +{tPlural('common.sets', ex.effectiveSets, { n: r1(ex.effectiveSets) })}
                          </span>
                          {ex.factor === 0.5 ? (
                            <span class="block text-[11px] text-gray-400">
                              {r1(ex.rawEffectiveSets)} × {(0.5).toLocaleString(getIntlLocale())}
                            </span>
                          ) : (
                            ex.rawEffectiveSets !== ex.workSetsCount && (
                              <span class="block text-[11px] text-gray-400">{t('modal.vmWorkSets', { n: ex.workSetsCount })}</span>
                            )
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>

      <div class="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3 sm:px-5">
        <button
          type="button"
          class="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-300 hover:bg-electricBlue/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          onClick={() => {
            onClose();
            onOpenWeekSessions(detail.weekStart);
          }}
        >
          {t('modal.vmOpenAdherence')}
        </button>
        <button type="button" class="btn min-h-[44px]" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </ModalShell>
  );
}
