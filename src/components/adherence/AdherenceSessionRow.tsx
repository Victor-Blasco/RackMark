import { getIntlLocale, t, tPlural } from '../../i18n';
import type { AdherenceSessionItem } from '../../store/adherenceSessions';
import type { DayName } from '../../types';
import { fmtDate, r1 } from '../../ui/shared';
import { Icon } from '../common/Icon';

interface AdherenceSessionRowProps {
  /** Sesión individual de fuerza o cardio. */
  item: AdherenceSessionItem;
  /** Abre el modal con desglose de series y tonelaje por grupo muscular. */
  onInspectSession: (sessionId: string) => void;
  /** Abre una sesión de fuerza en la vista `Registrar hecho`. */
  onOpenStrengthSession: (sessionId: string, date: string, day: DayName | 'Libre') => void;
}

const sessionMeta = (item: AdherenceSessionItem): string => {
  const bpm = t('common.bpm');
  const parts = item.kind === 'strength'
    ? [item.durMin ? `${Math.round(item.durMin)} min` : null, item.avgHr ? `${Math.round(item.avgHr)} ${bpm}` : null, item.kcal ? `${Math.round(item.kcal)} kcal` : null]
    : [item.avgHr ? `${Math.round(item.avgHr)} ${bpm}` : null, item.kcal ? `${Math.round(item.kcal)} kcal` : null];
  return parts.filter(Boolean).join(' · ');
};

/** Fila compacta de sesión de fuerza (clicable para ver desglose por músculo) o cardio en `Adherencia`. */
export function AdherenceSessionRow({ item, onInspectSession, onOpenStrengthSession }: AdherenceSessionRowProps) {
  const meta = sessionMeta(item);
  const title = item.kind === 'strength' ? item.day : item.typeLabel;
  const tonnageLabel = item.kind === 'strength'
    ? t('adherence.tonnageValue', { val: Math.round(item.tonnageKg).toLocaleString(getIntlLocale()) })
    : '';
  const exSummary = item.kind === 'strength' && item.exercises.length ? item.exercises.join(', ') : '';

  if (item.kind === 'strength') {
    return (
      <div class="flex items-center justify-between gap-2 py-2.5 text-sm">
        <button
          type="button"
          class="flex flex-1 min-w-0 min-h-[44px] items-center justify-between gap-3 px-1 -mx-1 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
          aria-label={t('adherence.rowInspectAria', { title, date: fmtDate(item.date) })}
          onClick={() => onInspectSession(item.id)}
        >
          <span class="block min-w-0 flex-1">
            <span class="flex items-center gap-2 min-w-0">
              <span class="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
              <span class="truncate font-semibold text-white">{title}</span>
              <span class="text-gray-400" aria-hidden="true">·</span>
              <span class="shrink-0 text-xs sm:text-sm text-gray-300 tabular-nums">{fmtDate(item.date)}</span>
            </span>
            {exSummary && <span class="block pl-4 truncate text-xs text-gray-400" title={exSummary}>{exSummary}</span>}
            {meta && <span class="block pl-4 text-[11px] text-gray-400 tabular-nums">{meta}</span>}
          </span>

          <span class="block shrink-0 text-right tabular-nums whitespace-nowrap">
            <span class="block text-xs sm:text-sm font-semibold text-gray-100">
              {t('adherence.rowMeta', { ex: item.exCount, sets: tPlural('common.sets', item.sets) })}
            </span>
            <span class="block text-xs font-semibold text-blue-300">{tonnageLabel}</span>
          </span>
        </button>

        <button
          type="button"
          class="icon-btn sm:h-8 sm:w-8 shrink-0 text-gray-400 hover:text-blue-300 hover:bg-electricBlue/15"
          aria-label={t('adherence.rowOpenLogAria', { day: item.day, date: fmtDate(item.date) })}
          onClick={() => onOpenStrengthSession(item.id, item.date, item.routineKey)}
        >
          <Icon name="edit" className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div class="flex items-center justify-between gap-3 py-2.5 text-sm">
      <div class="min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <span class="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
          <span class="truncate font-semibold text-white">{title}</span>
          <span class="text-gray-400" aria-hidden="true">·</span>
          <span class="shrink-0 text-xs sm:text-sm text-gray-300 tabular-nums">{fmtDate(item.date)}</span>
        </div>
        {meta && (
          <p class="pl-4 text-xs text-gray-400 tabular-nums">{meta}</p>
        )}
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <span class="text-right text-xs sm:text-sm font-semibold text-gray-100 tabular-nums whitespace-nowrap">
          {`${r1(item.durMin)} min · ${r1(item.distKm)} km`}
        </span>
        <span class="inline-block h-11 w-11 sm:h-8 sm:w-8 shrink-0" aria-hidden="true" />
      </div>
    </div>
  );
}
