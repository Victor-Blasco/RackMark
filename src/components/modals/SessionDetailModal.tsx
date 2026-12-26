import { getIntlLocale, t, tDayName, tMuscle, tPlural } from '../../i18n';
import type { SessionDetailViewModel } from '../../store/sessionDetailSelectors';
import type { DayName } from '../../types';
import { fmtDate, r1 } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';

interface SessionDetailModalProps {
  /** Modelo agregado de la sesión con desglose muscular y lista de ejercicios. */
  detail: SessionDetailViewModel | null;
  /** Abre la sesión en `Registrar hecho` para editar series, pesos o notas. */
  onEditSession: (sessionId: string, date: string, day: DayName | 'Libre') => void;
  /** Cierra el modal. */
  onClose: () => void;
}

const fmtKg = (kg: number): string => `${Math.round(kg).toLocaleString(getIntlLocale())} kg`;
const deltaCls = (tone?: 'up' | 'flat' | 'down' | 'new'): string => {
  if (tone === 'up') return 'text-emerald-400';
  if (tone === 'down') return 'text-amber-400';
  if (tone === 'new') return 'text-blue-300';
  return 'text-gray-400';
};

/**
 * Modal de inspección rápida de una sesión: series totales, tonelaje total,
 * reparto por grupo muscular y resumen de ejercicios.
 */
export function SessionDetailModal({ detail, onEditSession, onClose }: SessionDetailModalProps) {
  if (!detail) return null;

  const metaParts = [
    detail.durMin ? `${Math.round(detail.durMin)} min` : null,
    detail.avgHr ? `${Math.round(detail.avgHr)} ${t('common.bpm')}` : null,
    detail.kcal ? `${Math.round(detail.kcal)} kcal` : null,
  ].filter(Boolean);
  const maxMuscleSets = Math.max(1, ...detail.muscles.map((m) => m.effectiveSets));
  const showRepsKpi = detail.totalTonnageKg === 0 && detail.totalReps > 0;

  return (
    <ModalShell
      id="session-detail-modal"
      labelledBy="sessionDetailTitle"
      panelClass="max-w-lg border-white/10 p-4 sm:p-5 space-y-4"
      onClose={onClose}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2 min-w-0">
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: detail.color }} aria-hidden="true" />
            <h2 id="sessionDetailTitle" class="truncate text-lg font-extrabold text-white">{tDayName(detail.day)}</h2>
            {detail.prCount > 0 && (
              <span class="shrink-0 rounded-md bg-emeraldGreen/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300 tabular-nums">
                {detail.prCount} {detail.prCount === 1 ? 'PR' : 'PRs'}
              </span>
            )}
          </div>
          <p class="mt-0.5 text-xs text-gray-400 tabular-nums">
            {fmtDate(detail.date)}
            {metaParts.length > 0 ? ` · ${metaParts.join(' · ')}` : ''}
          </p>
        </div>
        <button type="button" aria-label={t('modal.sdCloseAria')} class="icon-btn" onClick={onClose}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div class="grid grid-cols-3 divide-x divide-white/10 border-y border-white/10 py-3 text-center">
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.sdTotalSets')}</span>
          <span class="tabular-nums text-lg font-extrabold text-white">{detail.totalSets}</span>
          {detail.prevSetsDelta && (
            <span class={`block text-[11px] tabular-nums ${deltaCls(detail.prevSetsDelta.tone)}`}>{detail.prevSetsDelta.label}</span>
          )}
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{showRepsKpi ? t('modal.sdTotalReps') : t('modal.sdTonnage')}</span>
          <span class="tabular-nums text-lg font-extrabold text-blue-300">
            {showRepsKpi ? `${detail.totalReps} reps` : fmtKg(detail.totalTonnageKg)}
          </span>
          {detail.prevTonnageDelta && (
            <span class={`block text-[11px] tabular-nums ${deltaCls(detail.prevTonnageDelta.tone)}`}>{detail.prevTonnageDelta.label}</span>
          )}
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.sdExercises')}</span>
          <span class="tabular-nums text-lg font-extrabold text-white">{detail.exerciseCount}</span>
          {detail.improvedCount > 0 && (
            <span class="block text-[11px] text-emerald-400 tabular-nums">
              {tPlural('modal.sdImproved', detail.improvedCount)}
            </span>
          )}
        </div>
      </div>

      {detail.muscles.length > 0 && (
        <section aria-label={t('modal.sdMusclesAria')} class="space-y-2">
          <div class="flex items-baseline justify-between gap-2">
            <h3 class="text-xs font-bold uppercase tracking-wide text-gray-300">{t('modal.sdMusclesTitle')}</h3>
            <span class="text-[11px] text-gray-400">
              {detail.hasRoutinePlan ? t('modal.sdLegendPlan') : t('modal.sdLegendBase')}
            </span>
          </div>
          <div class="divide-y divide-white/10">
            {detail.muscles.map((m) => {
              const hasPlanTarget = m.plannedSets != null && m.plannedSets > 0;
              const showBar = hasPlanTarget || !detail.hasRoutinePlan;
              const barPct = hasPlanTarget
                ? Math.max(4, Math.min(100, Math.round((m.effectiveSets / m.plannedSets!) * 100)))
                : Math.max(4, Math.min(100, Math.round((m.effectiveSets / maxMuscleSets) * 100)));
              const metGoal = hasPlanTarget && m.effectiveSets >= m.plannedSets!;
              return (
                <div key={m.muscle} class="py-2 space-y-1.5">
                  <div class="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                    <span class="font-semibold text-white truncate">{tMuscle(m.muscle)}</span>
                    <span class="shrink-0 tabular-nums text-xs text-gray-300">
                      <strong class="text-white">{r1(m.effectiveSets)}</strong>
                      {hasPlanTarget ? ` / ${r1(m.plannedSets!)} ` : ' '}
                      {tPlural('modal.sdEffSet', hasPlanTarget ? 2 : m.effectiveSets)}
                      {detail.hasRoutinePlan && !hasPlanTarget && <span class="text-gray-400">{t('modal.sdExtraSuffix')}</span>}
                      {m.tonnageKg > 0 && (
                        <>
                          {' · '}
                          <span class="text-blue-300 font-semibold">{fmtKg(m.tonnageKg)}</span>
                          {m.pctTonnage > 0 && <span class="text-gray-400"> ({m.pctTonnage}%)</span>}
                        </>
                      )}
                    </span>
                  </div>
                  {showBar && (
                    <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                      <div
                        class={`h-full rounded-full ${metGoal ? 'bg-emeraldGreen' : 'bg-electricBlue'}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {detail.exercises.length > 0 && (
        <section aria-label={t('modal.sdExercisesAria')} class="space-y-1.5 border-t border-white/10 pt-3">
          <div class="flex items-baseline justify-between gap-2">
            <h3 class="text-xs font-bold uppercase tracking-wide text-gray-300">{t('modal.sdExercises')}</h3>
            <span class="text-[11px] text-gray-400">{t('modal.sdVsPrev')}</span>
          </div>
          <div class="divide-y divide-white/[0.06] max-h-56 overflow-y-auto pr-3">
            {detail.exercises.map((ex, idx) => (
              <div key={`${ex.name}-${idx}`} class="py-2 text-xs space-y-0.5">
                <div class="flex items-baseline justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="truncate font-semibold text-gray-100">{ex.name}</span>
                      {ex.isPr && (
                        <span class="shrink-0 rounded bg-emeraldGreen/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">
                          PR
                        </span>
                      )}
                    </div>
                    <div class="truncate text-[11px] text-gray-400 tabular-nums">
                      {ex.setsSummary}
                      {ex.e1rm && ex.e1rm > 0 ? ` · 1RM ${r1(ex.e1rm)} kg` : ex.maxReps ? t('modal.sdMaxRepsSuffix', { n: ex.maxReps }) : ''}
                    </div>
                  </div>
                  <div class="shrink-0 text-right tabular-nums">
                    <span class="font-semibold text-gray-200">{tPlural('common.sets', ex.setsCount)}</span>
                    {ex.deltaLabel && (
                      <span class={`ml-1.5 font-bold ${deltaCls(ex.tone)}`}>{ex.deltaLabel}</span>
                    )}
                    <span class="block text-[11px] text-gray-400">
                      {ex.tonnageKg > 0 ? fmtKg(ex.tonnageKg) : `${ex.totalReps} reps`}
                    </span>
                  </div>
                </div>
                {ex.note && <p class="text-[11px] text-emerald-300 truncate">{t('modal.sdNotePrefix', { note: ex.note })}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <div class="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
        <button type="button" class="btn min-h-[44px]" onClick={onClose}>
          {t('common.close')}
        </button>
        <button
          type="button"
          class="btn-primary min-h-[44px]"
          onClick={() => {
            onClose();
            onEditSession(detail.id, detail.date, detail.routineKey);
          }}
        >
          <Icon name="edit" className="h-4 w-4" /> {t('modal.sdEditBtn')}
        </button>
      </div>
    </ModalShell>
  );
}
