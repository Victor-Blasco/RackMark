import { getIntlLocale, getLocale, t, tDayName } from '../i18n';
import { cardioTypeLabel } from '../lib/cardioTypes';
import { CHART_COLORS } from '../ui/palette';
import { inRange, routineColor, routineNames, todayIso, type DateBounds, type State } from '../ui/shared';

export const CARDIO_CALENDAR_COLOR = CHART_COLORS.cyan;
export const OTHER_CALENDAR_COLOR = CHART_COLORS.mutedGray;
export const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

/** Devuelve los nombres de lunes a domingo (`narrow` o `long`) según el idioma activo. */
export function getWeekdays(style: 'narrow' | 'long' = 'narrow'): string[] {
  if (style === 'narrow' && getLocale() === 'es') return [...WEEKDAYS];
  const fmt = new Intl.DateTimeFormat(getIntlLocale(), { weekday: style, timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2026, 0, 5 + i))));
}

export interface CalendarStrengthItem {
  id: string;
  day: string;
  isOther?: boolean;
  color: string;
  sets: number;
  tonnageKg: number;
  durMin?: number;
  kcal?: number;
  avgHr?: number;
}

export interface CalendarCardioItem {
  id: string;
  typeLabel: string;
  durMin: number;
  distKm: number;
  kcal?: number;
  avgHr?: number;
}

export interface CalendarWellbeingSummary {
  sleepMin?: number;
  steps?: number;
  energyScore?: number;
  rhr?: number;
}

export interface CalendarDayActivity {
  iso: string;
  inBounds: boolean;
  strength: CalendarStrengthItem[];
  cardio: CalendarCardioItem[];
  wellbeing?: CalendarWellbeingSummary;
  primaryColor?: string;
  primaryLabel?: string;
  multi: boolean;
}

export interface CalendarGridDay {
  iso: string;
  dayNum: number;
  inMonth: boolean;
  inBounds: boolean;
  isToday: boolean;
  activity?: CalendarDayActivity;
}

export interface AdherenceCalendarData {
  months: string[];
  defaultMonth: string;
  today: string;
  byDate: Record<string, CalendarDayActivity>;
  hasCardio: boolean;
}

/** Formatea `YYYY-MM` como `"Noviembre 2026"` o `"November 2026"`. */
export const formatMonthTitle = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym.trim();
  const d = new Date(Date.UTC(y, m - 1, 1));
  const raw = new Intl.DateTimeFormat(getIntlLocale(), { month: 'long', timeZone: 'UTC' }).format(d);
  const month = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
  return `${month} ${y}`.trim();
};

/** Formatea `YYYY-MM-DD` como `"sáb, 14 nov"` o `"Sat, Nov 14"`. */
export const formatDayHeading = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  const locale = getIntlLocale();
  const wd = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(d).replace(/\.$/, '');
  const mon = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(d).replace(/\.$/, '');
  return getLocale() === 'en' ? `${wd}, ${mon} ${d.getUTCDate()}` : `${wd}, ${d.getUTCDate()} ${mon}`;
};

export const monthList = (minYm: string, maxYm: string): string[] => {
  const [sy, sm] = minYm.split('-').map(Number);
  const [ey, em] = maxYm.split('-').map(Number);
  const startIdx = Math.max(0, sy * 12 + (sm - 1));
  const endIdx = Math.max(startIdx, ey * 12 + (em - 1));
  const clampedStart = Math.max(startIdx, endIdx - 119);
  const out: string[] = [];
  for (let idx = clampedStart; idx <= endIdx; idx++) {
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    out.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return out;
};

/** Agrupa entrenamientos de fuerza y cardio por fecha y calcula los meses navegables del rango. */
export function buildAdherenceCalendarData(state: State, bounds: DateBounds, allDates: string[]): AdherenceCalendarData {
  const today = todayIso();
  const routines = routineNames(state.settings);
  const validDates = allDates.filter(Boolean).sort();
  const maxYm = (bounds.to ?? today).slice(0, 7);
  const rawMinYm = bounds.from ? bounds.from.slice(0, 7) : (validDates[0]?.slice(0, 7) ?? maxYm);
  const months = monthList(rawMinYm <= maxYm ? rawMinYm : maxYm, maxYm);
  const todayYm = today.slice(0, 7);
  const defaultMonth = months.includes(todayYm) ? todayYm : (months[months.length - 1] ?? todayYm);

  const byDate: Record<string, CalendarDayActivity> = {};
  const ensure = (iso: string): CalendarDayActivity => {
    if (!byDate[iso]) byDate[iso] = { iso, inBounds: inRange(iso, bounds), strength: [], cardio: [], multi: false };
    return byDate[iso];
  };

  for (const s of state.analysis.sessions) {
    const idx = s.day ? routines.indexOf(s.day) : -1;
    const color = s.day ? routineColor(s.day, state.settings, Math.max(0, idx)) : OTHER_CALENDAR_COLOR;
    ensure(s.date).strength.push({
      id: s.id,
      day: s.day ? tDayName(s.day) : t('adherence.otherWorkout'),
      ...(s.day ? {} : { isOther: true }),
      color,
      sets: s.sets,
      tonnageKg: s.tonnageKg ?? 0,
      durMin: s.durMin,
      kcal: s.kcal,
      avgHr: s.avgHr,
    });
  }
  for (const c of state.cardio) {
    ensure(c.date).cardio.push({ id: c.id, typeLabel: cardioTypeLabel(c.type), durMin: c.durMin, distKm: c.distKm, kcal: c.kcal, avgHr: c.avgHr });
  }
  for (const w of state.wellbeing) {
    if (w.sleepMin == null && w.steps == null && w.energyScore == null && w.rhr == null) continue;
    const act = byDate[w.date] ?? { iso: w.date, inBounds: inRange(w.date, bounds), strength: [], cardio: [], multi: false };
    act.wellbeing = { sleepMin: w.sleepMin, steps: w.steps, energyScore: w.energyScore, rhr: w.rhr };
    byDate[w.date] = act;
  }
  for (const act of Object.values(byDate)) {
    const firstStr = act.strength.find((x) => !x.isOther) ?? act.strength[0];
    act.primaryColor = firstStr ? firstStr.color : act.cardio.length ? CARDIO_CALENDAR_COLOR : undefined;
    act.primaryLabel = firstStr ? firstStr.day : act.cardio.length ? act.cardio[0].typeLabel : undefined;
    act.multi = act.strength.length + act.cardio.length > 1;
  }

  return { months, defaultMonth, today, byDate, hasCardio: state.cardio.length > 0 };
}

/** Construye la cuadrícula semanal (lunes a domingo) de un mes `YYYY-MM`. */
export function buildMonthGrid(
  ym: string,
  today: string,
  bounds: DateBounds,
  byDate: Record<string, CalendarDayActivity>,
): CalendarGridDay[] {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const cursor = new Date(first);
  cursor.setUTCDate(cursor.getUTCDate() - offset);
  const nextMonth = new Date(Date.UTC(y, m, 1));
  const totalCells = Math.ceil((offset + Math.round((nextMonth.getTime() - first.getTime()) / 864e5)) / 7) * 7;

  return Array.from({ length: totalCells }, () => {
    const iso = cursor.toISOString().slice(0, 10);
    const cell: CalendarGridDay = {
      iso,
      dayNum: cursor.getUTCDate(),
      inMonth: iso.startsWith(ym),
      inBounds: inRange(iso, bounds),
      isToday: iso === today,
      activity: byDate[iso],
    };
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    return cell;
  });
}
