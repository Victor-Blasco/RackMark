import { getIntlLocale, t, tDayName, tPlural } from '../../i18n';
import type { Session } from '../../lib/analysis';
import type { DayName } from '../../types';
import { fmtDate, routineColor, type State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { SwipeRevealRow } from '../common/SwipeRevealRow';

interface LogRecentSessionsProps {
  /** Estado global con colores de rutina. */
  state: State;
  /** Lista ordenada de rutinas para resolver colores. */
  routines: string[];
  /** Últimas sesiones ya guardadas para cargar o borrar. */
  sessions: Session[];
  /** Abre el modal con el desglose de series y tonelaje por grupo muscular. */
  onInspectSession?: (sessionId: string) => void;
  /** Carga una sesión existente en el editor actual. */
  onEditSession: (sessionId: string, date: string, day: DayName | 'Libre') => void;
  /** Elimina una sesión guardada previa confirmación. */
  onDeleteSession: (sessionId: string, date: string) => void;
}

/**
 * Listado histórico reciente para inspeccionar, reabrir o eliminar sesiones desde `Registrar hecho`.
 */
export function LogRecentSessions({
  state,
  routines,
  sessions,
  onInspectSession,
  onEditSession,
  onDeleteSession,
}: LogRecentSessionsProps) {
  if (!sessions.length) return null;

  return (
    <div class="pt-5 border-t border-white/10 space-y-2">
      <h2 class="font-bold text-white">{t('log.recentTitle')}</h2>
      <div class="grid grid-cols-1 gap-x-6 xl:grid-cols-2 divide-y divide-white/10 xl:divide-y-0">
        {sessions.map((s) => {
          const col = s.day ? routineColor(s.day, state.settings, Math.max(0, routines.indexOf(s.day))) : 'rgb(var(--c-gray-400))';
          const exSummary = s.exercises.join(', ');
          const day = (s.day ?? 'Libre') as DayName | 'Libre';
          const dayLabel = s.day != null ? tDayName(s.day) : t('log.otherDay');
          const tonnageLabel = `${Math.round(s.tonnageKg ?? 0).toLocaleString(getIntlLocale())} kg`;
          const dateLabel = fmtDate(s.date);
          return (
            <SwipeRevealRow
              key={s.id}
              enabled
              mobileOnlyXl
              panelLabel={t('log.sessionActionsAria', { date: dateLabel })}
              actions={[
                {
                  id: 'edit',
                  label: t('log.editShort'),
                  ariaLabel: t('log.editSessionAria', { date: dateLabel }),
                  icon: 'edit',
                  tone: 'accent',
                  onAction: () => onEditSession(s.id, s.date, day),
                },
                {
                  id: 'delete',
                  label: t('log.deleteShort'),
                  ariaLabel: t('log.deleteSessionAria', { date: dateLabel }),
                  icon: 'trash',
                  tone: 'danger',
                  onAction: () => onDeleteSession(s.id, s.date),
                },
              ]}
              contentClass="flex items-center justify-between gap-3 py-2.5 xl:border-t xl:border-white/10 text-sm"
            >
              {({ expanded, toggle }) => (
                <>
                  {onInspectSession ? (
                    <button
                      type="button"
                      class="min-w-0 flex-1 min-h-[44px] rounded-lg px-1 -mx-1 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                      aria-label={t('log.inspectSessionAria', { day: dayLabel, date: dateLabel })}
                      onClick={() => onInspectSession(s.id)}
                    >
                      <span class="flex flex-wrap items-baseline gap-x-1.5">
                        <span class="tabular-nums font-semibold text-white">{dateLabel}</span>
                        <span class="inline-flex items-center gap-1.5 font-bold text-white">
                          <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: col }} aria-hidden="true" />
                          <span>{dayLabel}</span>
                        </span>
                        <span class="text-xs text-gray-400 tabular-nums">· {t('common.exercisesShort', { n: s.exercises.length })} · {tPlural('common.sets', s.sets)} · {tonnageLabel}</span>
                      </span>
                      <span class="block text-xs text-gray-400 truncate" title={exSummary}>{exSummary}</span>
                    </button>
                  ) : (
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-baseline gap-x-1.5">
                        <span class="tabular-nums font-semibold text-white">{dateLabel}</span>
                        <span class="inline-flex items-center gap-1.5 font-bold text-white">
                          <span class="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: col }} aria-hidden="true" />
                          <span>{dayLabel}</span>
                        </span>
                        <span class="text-xs text-gray-400 tabular-nums">· {t('common.exercisesShort', { n: s.exercises.length })} · {tPlural('common.sets', s.sets)} · {tonnageLabel}</span>
                      </div>
                      <div class="text-xs text-gray-400 truncate" title={exSummary}>{exSummary}</div>
                    </div>
                  )}
                  <button
                    type="button"
                    class="icon-btn shrink-0 text-gray-300 hover:bg-white/5 xl:hidden"
                    aria-label={t('log.sessionActionsAria', { date: dateLabel })}
                    aria-expanded={expanded ? 'true' : 'false'}
                    onClick={toggle}
                  >
                    <Icon name="dotsVertical" className="h-4 w-4" />
                  </button>
                  <div class="hidden shrink-0 items-center gap-1.5 xl:flex">
                    <button type="button" class="btn min-h-[44px] px-3 py-2 text-xs" onClick={() => onEditSession(s.id, s.date, day)}>
                      <Icon name="edit" className="h-3.5 w-3.5" />
                      <span>{t('log.loadEdit')}</span>
                    </button>
                    <button type="button" class="btn btn-danger min-h-[44px] min-w-[44px] px-2.5 py-2 text-xs" aria-label={t('log.deleteSessionAria', { date: dateLabel })} title={t('log.deleteSessionTitle')} onClick={() => onDeleteSession(s.id, s.date)}>
                      <Icon name="trash" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </SwipeRevealRow>
          );
        })}
      </div>
    </div>
  );
}
