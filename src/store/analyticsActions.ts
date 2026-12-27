import { t } from '../i18n';
import { buildSavedWellbeing, saveWellbeing as saveWellbeingDb } from '../lib/db';
import { isValidIsoDate } from '../lib/seed';
import { markBucketUpserts } from '../lib/syncMeta';
import { BASIC_MEASURE_KEYS, MEASURE_FIELDS, type CardioRow, type DailyWellbeing, type DayName } from '../types';
import { todayIso, type State } from '../ui/shared';
import { parseMeasureFormData } from './bodySelectors';
import { persistRecords, removeRecords } from './demoSafeStorage';
import { createProfileActions } from './profileActions';
import type { ConfirmModalOpts } from './types';

/** Dependencias para acciones de Cuerpo, Volumen, Calculadoras y Perfil. */
export interface AnalyticsActionDeps {
  getState: () => State;
  persist: () => Promise<void>;
  reload: () => Promise<void>;
  render: () => void;
  navigateTab?: (tab: string) => void;
  queueSync: () => void;
  toast: (msg: string) => void;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
}

/** Tipo de retorno completo de las acciones analíticas y biométricas. */
export type AnalyticsActions = ReturnType<typeof createAnalyticsActions>;

/**
 * Crea acciones reactivas para composición corporal, medidas, volumen, calculadoras y perfil.
 *
 * @param deps - Puentes al estado, IndexedDB, persistencia, avisos y confirmaciones.
 * @returns Conjunto tipado de acciones para las vistas de analítica y ajustes.
 */
export function createAnalyticsActions(deps: AnalyticsActionDeps) {
  const state = () => deps.getState();

  const resetMeasureDraft = (date?: string) => {
    const S = state();
    S.measureDate = date;
    S.measurePerimOpen = undefined;
    S.measureDraft = undefined;
  };

  return {
    ...createProfileActions(deps),

    setBodyMetric(mode: 'weight' | 'muscle') {
      state().bodyMetric = mode;
      deps.render();
    },

    setPerimeter(perim: string) {
      state().perimeter = perim;
      deps.render();
    },

    setMeasureDate(rawDate: string) {
      if (rawDate && !isValidIsoDate(rawDate)) {
        deps.toast(t('data.errInvalidDate'));
        deps.render();
        return;
      }
      resetMeasureDraft(rawDate || undefined);
      deps.render();
    },

    clearMeasureDate() {
      resetMeasureDraft(undefined);
      deps.render();
    },

    toggleMeasurePerim() {
      const S = state();
      const activeDate = S.measureDate ?? todayIso();
      const entry = S.measures.find((m) => m.date === activeDate);
      const hasPerim = Boolean(
        entry && MEASURE_FIELDS.some((f) => !BASIC_MEASURE_KEYS.includes(f.key) && entry[f.key] != null),
      );
      S.measurePerimOpen = !(S.measurePerimOpen ?? hasPerim);
      deps.render();
    },

    updateMeasureDraft(field: string, value: string) {
      const S = state();
      S.measureDraft = { ...(S.measureDraft ?? {}), [field]: value };
      deps.render();
    },

    openMeasureModal(date?: string) {
      const valid = date && isValidIsoDate(date) ? date : undefined;
      resetMeasureDraft(valid);
      state().activeModal = { type: 'measure', date: valid };
      deps.render();
    },

    openWellbeingModal(date?: string) {
      const valid = date && isValidIsoDate(date) ? date : undefined;
      state().activeModal = { type: 'wellbeing', date: valid };
      deps.render();
    },

    openCardioModal(opts?: { id?: string; date?: string }) {
      const validDate = opts?.date && isValidIsoDate(opts.date) ? opts.date : undefined;
      state().activeModal = {
        type: 'cardio',
        ...(opts?.id ? { id: opts.id } : {}),
        ...(validDate ? { date: validDate } : {}),
      };
      deps.render();
    },

    async saveCardio(payload: {
      id?: string;
      date: string;
      type: number;
      durMin: number;
      distKm: number;
      avgHr: number;
      kcal: number;
    }): Promise<string | undefined> {
      if (!isValidIsoDate(payload.date)) return t('data.errInvalidDate');
      if (!Number.isFinite(payload.durMin) || payload.durMin <= 0 || payload.durMin > 1440) {
        return t('cardio.errDuration');
      }
      if (!Number.isFinite(payload.distKm) || payload.distKm < 0 || payload.distKm > 500) {
        return t('cardio.errDistance');
      }
      if (!Number.isFinite(payload.avgHr) || payload.avgHr < 0 || payload.avgHr > 240) {
        return t('cardio.errHr');
      }
      if (!Number.isFinite(payload.kcal) || payload.kcal < 0 || payload.kcal > 20000) {
        return t('cardio.errKcal');
      }
      const S = state();
      const existing = payload.id ? S.cardio.find((c) => c.id === payload.id) : undefined;
      const fallbackTs = Date.parse(`${payload.date}T12:00:00Z`) || Date.now();
      const row: CardioRow = {
        id: existing ? existing.id : `manual-cardio-${payload.date}-${Date.now()}`,
        ts: existing && existing.date === payload.date ? existing.ts : fallbackTs,
        date: payload.date,
        type: Number.isFinite(payload.type) ? Math.round(payload.type) : 0,
        durMin: Math.round(payload.durMin * 10) / 10,
        distKm: Math.round(payload.distKm * 100) / 100,
        avgHr: Math.round(payload.avgHr),
        kcal: Math.round(payload.kcal),
        ...(existing?.vo2 !== undefined ? { vo2: existing.vo2 } : {}),
      };
      await persistRecords(S, 'cardio', [row]);
      if (S.activeModal?.type === 'cardio') S.activeModal = null;
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast(existing ? t('cardio.toastUpdated') : t('cardio.toastSaved'));
      return undefined;
    },

    async deleteCardio(id: string): Promise<boolean> {
      const S = state();
      const row = S.cardio.find((c) => c.id === id);
      if (!row) return false;
      const ok = await deps.askConfirm({
        title: t('cardio.confirmDelTitle'),
        message: t('cardio.confirmDelMsg', { date: row.date }),
        confirmLabel: t('data.confirmDelBtn'),
        danger: true,
      });
      if (!ok) return false;
      await removeRecords(S, 'cardio', [{ key: row.id, date: row.date }]);
      if (S.activeModal?.type === 'cardio') S.activeModal = null;
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast(t('cardio.toastDeleted'));
      return true;
    },

    async saveMeasure(fd: FormData): Promise<string | undefined> {
      const S = state();
      const parsed = parseMeasureFormData(fd, (date) => S.measures.find((x) => x.date === date));
      if ('error' in parsed) {
        deps.toast(parsed.error);
        return parsed.error;
      }
      await persistRecords(S, 'measures', [parsed.measure]);
      resetMeasureDraft(undefined);
      if (S.activeModal?.type === 'measure') S.activeModal = null;
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast(t('data.toastMeasureSaved'));
      return undefined;
    },

    editMeasure(date: string) {
      if (!date) return;
      const valid = isValidIsoDate(date) ? date : undefined;
      resetMeasureDraft(valid);
      state().activeModal = { type: 'measure', date: valid };
      deps.render();
    },

    async deleteMeasure(date: string) {
      if (!date) return;
      const ok = await deps.askConfirm({
        title: t('data.confirmDelMeasureTitle'),
        message: t('data.confirmDelMeasureMsg', { date }),
        confirmLabel: t('data.confirmDelBtn'),
        danger: true,
      });
      if (!ok) return;
      await removeRecords(state(), 'measures', [{ key: date, date }]);
      await deps.reload();
      deps.render();
      deps.queueSync();
    },

    selectMuscle(muscle: string) {
      state().muscleSel = muscle;
      deps.render();
    },

    openVolumeDetail(muscle: string, weekStart: string) {
      if (!muscle || !isValidIsoDate(weekStart)) return;
      state().activeModal = { type: 'volumeDetail', muscle, weekStart };
      deps.render();
    },

    openSessionsFromVolume(weekIso?: string) {
      const S = state();
      const volRange = S.ranges?.volume ?? '3M';
      S.ranges = { ...S.ranges, adherence: volRange };
      if (volRange === 'Custom' && S.customRanges?.volume) {
        S.customRanges = { ...S.customRanges, adherence: { ...S.customRanges.volume } };
      }
      S.adherenceWeekFilter = weekIso ?? null;
      S.adherenceRoutineFilter = null;
      S.adherenceScrollTs = Date.now();
      if (deps.navigateTab) deps.navigateTab('adherence');
      else deps.render();
    },

    openSessionsForRoutine(day: DayName) {
      const S = state();
      const dayRange = S.ranges?.[day] ?? '3M';
      S.ranges = { ...S.ranges, adherence: dayRange };
      if (dayRange === 'Custom' && S.customRanges?.[day]) {
        S.customRanges = { ...S.customRanges, adherence: { ...S.customRanges[day] } };
      }
      S.adherenceWeekFilter = null;
      S.adherenceRoutineFilter = day;
      S.adherenceScrollTs = Date.now();
      if (deps.navigateTab) deps.navigateTab('adherence');
      else deps.render();
    },

    consumeAdherenceScroll() {
      state().adherenceScrollTs = undefined;
    },

    clearAdherenceWeekFilter() {
      const S = state();
      S.adherenceWeekFilter = null;
      S.adherenceScrollTs = undefined;
      deps.render();
    },

    async saveWellbeing(entry: DailyWellbeing): Promise<boolean> {
      if (!isValidIsoDate(entry.date)) {
        deps.toast(t('data.errInvalidDate'));
        return false;
      }
      const hasData =
        entry.sleepMin != null ||
        entry.steps != null ||
        entry.bedTime != null ||
        entry.wakeTime != null ||
        entry.rhr != null;
      if (!hasData) {
        deps.toast(t('data.errWellbeingEmpty'));
        return false;
      }
      const S = state();
      if (S.demoMode) {
        const existing = S.wellbeing.find((w) => w.date === entry.date);
        await persistRecords(S, 'wellbeing', [buildSavedWellbeing(existing, entry)]);
      } else {
        const saved = await saveWellbeingDb(entry);
        markBucketUpserts('wellbeing', [saved]);
      }
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast(t('data.toastWellbeingSaved'));
      return true;
    },

    async deleteWellbeing(date: string): Promise<boolean> {
      if (!date) return false;
      const ok = await deps.askConfirm({
        title: t('data.confirmDelWellbeingTitle'),
        message: t('data.confirmDelWellbeingMsg', { date }),
        confirmLabel: t('data.confirmDelBtn'),
        danger: true,
      });
      if (!ok) return false;
      await removeRecords(state(), 'wellbeing', [{ key: date, date }]);
      await deps.reload();
      deps.render();
      deps.queueSync();
      deps.toast(t('data.toastWellbeingDeleted'));
      return true;
    },
  };
}
