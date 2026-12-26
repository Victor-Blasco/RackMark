import { getLocale, t } from '../i18n';
import { findAnalyzedExercise } from '../lib/analysis';
import { trackEvent } from '../lib/analytics';
import { normalizeRoutineEx } from '../lib/routineTarget';
import { getRoutineTemplates, norm } from '../lib/seed';
import type { DayName, RoutineEx } from '../types';
import { moveItem } from '../lib/array';
import { humanizeError, routineNames, type State } from '../ui/shared';
import type { ConfirmModalOpts, ToastAction } from './types';
import { distributeWeeklyFreqs, routineFreq } from './planSelectors';
import { applyRoutineTemplateToState, confirmRemoveRoutineOpts, confirmTemplateOpts } from './routineTemplate';

/** Dependencias para editar días de rutina, ejercicios de cada día y plantillas. */
export interface RoutineEditDeps {
  getState: () => State;
  getLastRoutine: () => DayName;
  setLastRoutine: (day: DayName) => void;
  setTab?: (tab: string) => void;
  persist: () => Promise<void>;
  render: () => void;
  syncWorkoutRoutineNames: (oldName?: string, newName?: string) => void;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
  toast: (msg: string, action?: ToastAction) => void;
}

/**
 * Crea las acciones inmutables para manipular rutinas, plantillas y filas en `Plan`.
 *
 * @param deps - Puentes de estado, confirmación, sincronización y persistencia.
 * @returns Manejadores tipados para editar la estructura semanal de rutinas.
 */
export function createRoutineEditActions(deps: RoutineEditDeps) {
  const state = () => deps.getState();

  const updateRoutineRows = async (day: string, updater: (rows: RoutineEx[]) => RoutineEx[]) => {
    const S = state();
    const current = S.settings.routines[day] ?? [];
    S.settings = {
      ...S.settings,
      routines: { ...S.settings.routines, [day]: updater(current) },
    };
    await deps.persist();
  };

  const reorderRoutineRows = async (day: string, from: number, to: number) => {
    const S = state();
    const list = [...(S.settings.routines[day] ?? [])];
    if (!moveItem(list, from, to)) return;
    if (S.activeModal?.type === 'routineExercise' && S.activeModal.day === day) {
      const cur = S.activeModal.rowIdx;
      if (cur === from) S.activeModal = { ...S.activeModal, rowIdx: to };
      else if (from < to && cur > from && cur <= to) S.activeModal = { ...S.activeModal, rowIdx: cur - 1 };
      else if (to < from && cur >= to && cur < from) S.activeModal = { ...S.activeModal, rowIdx: cur + 1 };
    }
    await updateRoutineRows(day, () => list);
  };

  const changeRowNum = async (day: string, idx: number, field: 'sets' | 'reps', raw: string) => {
    if (!state().settings.routines[day]?.[idx]) return;
    const max = field === 'sets' ? 20 : 100;
    const val = Math.max(1, Math.min(max, Math.round(Number(raw) || 1)));
    await updateRoutineRows(day, (list) => list.map((item, i) => {
      if (i !== idx) return item;
      if (field === 'reps') {
        const keepMax = item.repsMax != null && item.repsMax > val ? item.repsMax : undefined;
        const next: RoutineEx = { ...item, reps: val };
        if (keepMax != null) next.repsMax = keepMax;
        else delete next.repsMax;
        return normalizeRoutineEx(next);
      }
      if (!item.setPlan?.length) return { ...item, sets: val };
      const warm = item.setPlan.filter((s) => s.kind === 'W');
      const eff = item.setPlan.filter((s) => s.kind !== 'W');
      const nextEff = eff.length < val
        ? [...eff, ...Array.from({ length: val - eff.length }, () => ({ kind: 'S' as const }))]
        : eff.slice(0, val);
      return normalizeRoutineEx({ ...item, sets: val, setPlan: [...warm, ...nextEff] });
    }));
  };

  return {
    async removeRoutineDay(name: string) {
      const S = state();
      if (!name || !S.settings.routines[name]) return;
      const confirmOpts = confirmRemoveRoutineOpts(S, name);
      if (confirmOpts && !(await deps.askConfirm(confirmOpts))) return;
      const cur = state();
      if (!cur.settings.routines[name]) return;
      const { [name]: _removedRoutine, ...routines } = cur.settings.routines;
      const { [name]: _removedMeta, ...routineMeta } = cur.settings.routineMeta ?? {};
      cur.settings = { ...cur.settings, routines, routineMeta };
      const { [name]: _rs, ...restSel } = cur.sel;
      cur.sel = restSel;
      if (cur.dayExtra) {
        const { [name]: _rd, ...restExtra } = cur.dayExtra;
        cur.dayExtra = restExtra;
      }
      if (cur.ranges) {
        const { [name]: _rr, ...restRanges } = cur.ranges;
        cur.ranges = restRanges;
      }
      if (cur.customRanges) {
        const { [name]: _rc, ...restCustom } = cur.customRanges;
        cur.customRanges = restCustom;
      }
      const remaining = routineNames(cur.settings);
      if (deps.getLastRoutine() === name) deps.setLastRoutine(remaining[0] ?? '');
      if (cur.planRoutine === name) cur.planRoutine = remaining[0];
      if (cur.tab === name) {
        if (!remaining.length) cur.planTab = 'routines';
        const nextTab = remaining[0] ?? 'plan';
        if (deps.setTab) deps.setTab(nextTab);
        else cur.tab = nextTab;
      }
      deps.syncWorkoutRoutineNames();
      await deps.persist();
      deps.toast(t('day.routineDeleted', { name }));
    },

    async applyTemplate(key: string) {
      const tpl = getRoutineTemplates(getLocale())[key];
      const confirmOpts = tpl ? confirmTemplateOpts(state(), key) : null;
      if (!tpl || !confirmOpts || !(await deps.askConfirm(confirmOpts))) return;
      applyRoutineTemplateToState(state(), key, deps.getLastRoutine, deps.setLastRoutine, deps.syncWorkoutRoutineNames, undefined, deps.setTab);
      await deps.persist();
      trackEvent('routine_created', { source: 'template' });
      deps.toast(t('day.templateApplied', { label: tpl.label }));
    },

    async quickAddToRoutine(day: string, name: string, customSets?: number, customReps?: number) {
      if (!day || !name) return;
      const S = state();
      if ((S.settings.routines[day] ?? []).some((x) => norm(x.name) === norm(name))) {
        deps.toast(t('day.alreadyInDay', { name, day }));
        return;
      }
      const last = findAnalyzedExercise(S.analysis, name)?.last;
      const sets = Math.max(1, Math.min(20, Math.round(customSets ?? (last ? last.sets.length : 3))));
      const reps = Math.max(1, Math.min(100, Math.round(customReps ?? (last?.sets[0]?.r || 10))));
      await updateRoutineRows(day, (list) => [...list, { name, sets, reps }]);
      deps.toast(t('day.addedToDay', { name, sets, reps, day }));
    },

    async removeRoutineExByName(day: string, name: string) {
      if (!day || !name) return;
      const k = norm(name);
      const list = state().settings.routines[day] ?? [];
      if (!list.some((x) => norm(x.name) === k)) return;
      await updateRoutineRows(day, (rows) => rows.filter((x) => norm(x.name) !== k));
      deps.toast(t('day.removedFromDay', { name, day }));
    },

    async deleteRoutineRow(day: string, idx: number) {
      const S = state();
      const removed = S.settings.routines[day]?.[idx];
      if (!removed) return;
      if (S.activeModal?.type === 'routineExercise' && S.activeModal.day === day) {
        if (S.activeModal.rowIdx === idx) S.activeModal = null;
        else if (S.activeModal.rowIdx > idx) S.activeModal = { ...S.activeModal, rowIdx: S.activeModal.rowIdx - 1 };
      }
      await updateRoutineRows(day, (list) => list.filter((_, i) => i !== idx));
      deps.toast(t('day.deletedFromDay', { name: removed.name || t('day.emptyRow'), day }), {
        label: t('workout.undo'),
        onAction: () => {
          const cur = state().settings.routines[day];
          if (!cur) return;
          const pos = Math.min(idx, cur.length);
          void updateRoutineRows(day, (list) => [...list.slice(0, pos), removed, ...list.slice(pos)]).catch((e) =>
            deps.toast(t('day.undoError', { error: humanizeError(e) })),
          );
        },
      });
    },

    moveRoutineRow: (day: string, idx: number, dir: number) => reorderRoutineRows(day, idx, idx + dir),
    reorderRoutineRows,

    async changeRoutineExName(day: string, idx: number, val: string) {
      const S = state();
      if (val === '__new__') {
        S.activeModal = { type: 'exercise', routine: day, rowIdx: idx };
        deps.render();
        return;
      }
      const rows = S.settings.routines[day];
      if (!rows?.[idx]) return;
      if (val && rows.some((item, i) => i !== idx && norm(item.name) === norm(val))) {
        deps.toast(t('day.alreadyInDay', { name: val, day }));
        deps.render();
        return;
      }
      await updateRoutineRows(day, (list) => list.map((item, i) => (i === idx ? { ...item, name: val } : item)));
    },

    changeRoutineExSets: (day: string, idx: number, raw: string) => changeRowNum(day, idx, 'sets', raw),
    changeRoutineExReps: (day: string, idx: number, raw: string) => changeRowNum(day, idx, 'reps', raw),
    async changeRoutineExRest(day: string, idx: number, restSec?: number) {
      if (!state().settings.routines[day]?.[idx]) return;
      const clean = restSec != null && Number.isFinite(restSec) && restSec >= 15
        ? Math.min(1800, Math.round(restSec))
        : undefined;
      await updateRoutineRows(day, (list) => list.map((item, i) => {
        if (i !== idx) return item;
        const { restSec: _prev, ...base } = item;
        return clean != null ? { ...base, restSec: clean } : base;
      }));
    },

    openRoutineExerciseModal(day: DayName, rowIdx: number) {
      const S = state();
      if (!S.settings.routines[day]?.[rowIdx]) return;
      S.activeModal = { type: 'routineExercise', day, rowIdx };
      deps.render();
    },

    async saveRoutineExercise(day: DayName, idx: number, nextEx: RoutineEx) {
      const S = state();
      const existing = S.settings.routines[day]?.[idx];
      if (!existing) return;
      const normalized = normalizeRoutineEx({ ...nextEx, name: existing.name });
      if (S.activeModal?.type === 'routineExercise') S.activeModal = null;
      await updateRoutineRows(day, (list) => list.map((item, i) => (i === idx ? normalized : item)));
      deps.toast(t('day.savedEx', { name: normalized.name }));
    },

    async changeRoutineFreq(day: string, nextFreq: number) {
      const S = state();
      if (!day || !S.settings.routines[day]) return;
      const otherSum = routineNames(S.settings)
        .filter((r) => r !== day)
        .reduce((sum, r) => sum + routineFreq(S.settings, r), 0);
      const maxForDay = Math.max(0, 7 - otherSum);
      const freq = Math.max(0, Math.min(maxForDay, Math.round(nextFreq)));
      const prevMeta = S.settings.routineMeta ?? {};
      const { [day]: curEntry, ...restMeta } = prevMeta;
      const { freq: _oldFreq, ...cleanEntry } = curEntry ?? {};
      const nextEntry = freq === 1 ? cleanEntry : { ...cleanEntry, freq };
      const hasKeys = Boolean(nextEntry.color || nextEntry.sub || freq !== 1);
      const routineMeta = hasKeys ? { ...restMeta, [day]: nextEntry } : restMeta;
      S.settings = { ...S.settings, routineMeta };
      await deps.persist();
    },

    async distributeFreqsToProfileDays() {
      const S = state();
      const dpw = S.settings.profile.daysPerWeek;
      if (dpw == null) return;
      const freqs = distributeWeeklyFreqs(routineNames(S.settings), dpw);
      const nextMeta: NonNullable<typeof S.settings.routineMeta> = {};
      for (const [day, entry] of Object.entries(S.settings.routineMeta ?? {})) {
        const { freq: _oldFreq, ...clean } = entry;
        if (clean.color || clean.sub) nextMeta[day] = clean;
      }
      for (const [day, freq] of Object.entries(freqs)) {
        if (freq !== 1) nextMeta[day] = { ...(nextMeta[day] ?? {}), freq };
      }
      S.settings = { ...S.settings, routineMeta: nextMeta };
      await deps.persist();
    },

    async syncProfileDaysToPlan(days: number) {
      const S = state();
      const val = Math.max(1, Math.min(7, Math.round(days)));
      S.settings = { ...S.settings, profile: { ...S.settings.profile, daysPerWeek: val } };
      await deps.persist();
      deps.toast(t('day.profileDaysUpdated', { n: val }));
    },
  };
}
