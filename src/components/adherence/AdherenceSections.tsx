import { getIntlLocale, t, tPlural } from '../../i18n';
import {
  CARDIO_CALENDAR_COLOR,
  formatDayHeading,
  type CalendarDayActivity,
} from '../../store/adherenceCalendar';
import { r1 } from '../../ui/shared';

interface AdherenceDayDetailProps {
  /** Fecha ISO seleccionada actualmente en el calendario. */
  selectedIso: string;
  /** Actividad agrupada de fuerza y cardio para esa fecha (o `undefined`). */
  dayAct?: CalendarDayActivity;
  /** Abre el modal con el desglose muscular y ejercicios de la sesión pulsada. */
  onInspectSession?: (sessionId: string) => void;
  /** Abre el modal de sueño y pasos preseleccionando la fecha actual del calendario. */
  onOpenWellbeing?: (date: string) => void;
  /** Abre el modal de cardio para añadir o editar una sesión. */
  onOpenCardio?: (opts: { id?: string; date?: string }) => void;
}

/** Panel lateral/inferior con el desglose de sesiones de fuerza, cardio y bienestar del día seleccionado. */
export function AdherenceDayDetail({ selectedIso, dayAct, onInspectSession, onOpenWellbeing, onOpenCardio }: AdherenceDayDetailProps) {
  const hasTrainings = Boolean(dayAct && (dayAct.strength.length > 0 || dayAct.cardio.length > 0));
  const wb = dayAct?.wellbeing;
  const wbParts = wb
    ? [
        wb.sleepMin != null ? t('adherence.sleepValue', { val: r1(wb.sleepMin / 60) }) : null,
        wb.steps != null ? t('adherence.stepsValue', { val: wb.steps.toLocaleString(getIntlLocale()) }) : null,
        wb.energyScore != null
          ? t('adherence.energyValue', { val: Math.round(wb.energyScore) })
          : wb.rhr != null
            ? `${Math.round(wb.rhr)} ${t('common.bpm')}`
            : null,
      ].filter(Boolean)
    : [];

  return (
    <div class="lg:col-span-5 border-t border-white/10 pt-3 lg:border-t-0 lg:border-l lg:border-white/10 lg:pl-5 lg:pt-0 space-y-2.5">
      <h2 class="text-sm font-bold text-white capitalize">{formatDayHeading(selectedIso)}</h2>
      {hasTrainings && dayAct ? (
        <div class="divide-y divide-white/10">
          {dayAct.strength.map((s, idx) => {
            const subParts = [
              tPlural('common.sets', s.sets),
              s.tonnageKg > 0 ? t('adherence.tonnageValue', { val: Math.round(s.tonnageKg).toLocaleString(getIntlLocale()) }) : null,
              s.avgHr ? `${Math.round(s.avgHr)} ${t('common.bpm')}` : null,
            ].filter(Boolean);
            const content = (
              <>
                <span class="flex min-w-0 items-center gap-2.5">
                  <span class="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
                  <span class="block min-w-0">
                    <span class="block truncate font-semibold text-white">{s.day}</span>
                    <span class="block text-xs text-gray-400 tabular-nums">{subParts.join(' · ')}</span>
                  </span>
                </span>
                <span class="block shrink-0 text-right tabular-nums text-xs text-gray-300">
                  {s.durMin ? <span class="block font-semibold">{Math.round(s.durMin)} min</span> : null}
                  {s.kcal ? <span class="block text-gray-400">{Math.round(s.kcal)} kcal</span> : null}
                </span>
              </>
            );
            return onInspectSession ? (
              <button
                key={`${s.id}-${idx}`}
                type="button"
                aria-label={t('adherence.detailAria', { day: s.day, date: formatDayHeading(selectedIso) })}
                class="flex w-full min-h-[44px] items-center justify-between gap-3 px-1.5 -mx-1.5 py-2.5 text-left text-sm transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onInspectSession(s.id)}
              >
                {content}
              </button>
            ) : (
              <div key={`${s.id}-${idx}`} class="flex items-center justify-between gap-3 py-2.5 text-sm">
                {content}
              </div>
            );
          })}
          {dayAct.cardio.map((c, idx) => {
            const cardioContent = (
              <>
                <span class="flex min-w-0 items-center gap-2.5">
                  <span class="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: CARDIO_CALENDAR_COLOR }} aria-hidden="true" />
                  <span class="block min-w-0">
                    <span class="block font-semibold text-white">{c.typeLabel}</span>
                    <span class="block text-xs text-gray-400 tabular-nums">
                      {r1(c.distKm)} km{c.avgHr ? ` · ${Math.round(c.avgHr)} ${t('common.bpm')}` : ''}
                    </span>
                  </span>
                </span>
                <span class="block shrink-0 text-right tabular-nums text-xs text-gray-300">
                  <span class="block font-semibold">{Math.round(c.durMin)} min</span>
                  {c.kcal ? <span class="block text-gray-400">{Math.round(c.kcal)} kcal</span> : null}
                </span>
              </>
            );
            return onOpenCardio ? (
              <button
                key={`cardio-${c.id}-${idx}`}
                type="button"
                aria-label={t('cardio.editAria', { type: c.typeLabel, date: formatDayHeading(selectedIso) })}
                class="flex w-full min-h-[44px] items-center justify-between gap-3 px-1.5 -mx-1.5 py-2.5 text-left text-sm transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onOpenCardio({ id: c.id })}
              >
                {cardioContent}
              </button>
            ) : (
              <div key={`cardio-${c.id}-${idx}`} class="flex items-center justify-between gap-3 py-2.5 text-sm">
                {cardioContent}
              </div>
            );
          })}
        </div>
      ) : (
        <p class="py-3 text-xs text-gray-400">{t('adherence.noWorkoutsDay')}</p>
      )}

      {(onOpenWellbeing || onOpenCardio) && (
        wbParts.length > 0 && onOpenWellbeing ? (
          <div class="border-t border-white/10 space-y-1">
            <button
              type="button"
              class="flex w-full min-h-[44px] items-center justify-between gap-2 py-2.5 px-1.5 -mx-1.5 text-left text-xs transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              aria-label={t('adherence.editWellbeingAria', { date: formatDayHeading(selectedIso) })}
              onClick={() => onOpenWellbeing(selectedIso)}
            >
              <span class="truncate text-gray-300 tabular-nums">{wbParts.join(' · ')}</span>
              <span class="shrink-0 font-semibold text-blue-300">{t('adherence.editShort')}</span>
            </button>
            {onOpenCardio && (
              <button
                type="button"
                class="min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-lg px-1 -mx-1 text-xs font-semibold text-blue-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onOpenCardio({ date: selectedIso })}
              >
                {t('cardio.addCardioDay')}
              </button>
            )}
          </div>
        ) : (
          <div class="border-t border-white/10 pt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {onOpenCardio && (
              <button
                type="button"
                class="min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-lg px-1 -mx-1 text-xs font-semibold text-blue-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onOpenCardio({ date: selectedIso })}
              >
                {t('cardio.addCardioDay')}
              </button>
            )}
            {onOpenWellbeing && (
              <button
                type="button"
                class="min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-lg px-1 -mx-1 text-xs font-semibold text-blue-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onOpenWellbeing(selectedIso)}
              >
                {t('adherence.addWellbeingDay')}
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
