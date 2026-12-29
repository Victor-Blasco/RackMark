import { t } from '../i18n';
import { isCountedSet, isWorkSet } from '../lib/analysis';
import { DEFAULT_WEIGHT_STEP, type LogDraft, type SetKind } from '../types';
import { moveItem } from '../lib/array';
import { buildWarmupSets, calcDropWeight, clearSupersetLinks, isCompletedSet } from './draftSetHelpers';
import { mapDraftEx, mapDraftSet } from './logInputActions';
import type { ToastAction } from './types';

/**
 * Crea las acciones inmutables sobre series y orden de ejercicios para `Registrar hecho`.
 *
 * @param ensureDraft - Garantiza la existencia de un borrador inicializado.
 * @param commitDraft - Guarda el borrador y notifica a Preact.
 * @param toast - Muestra avisos de validación al usuario (con acción opcional `Deshacer`).
 * @returns Manejadores para marcar, añadir, quitar y reordenar series o ejercicios.
 */
export function createLogSetActions(
  ensureDraft: () => LogDraft,
  commitDraft: (draft?: LogDraft) => void,
  toast: (msg: string, action?: ToastAction) => void,
) {
  const reorderExercises = (from: number, to: number) => {
    const draft = ensureDraft();
    const exercises = [...draft.exercises];
    if (!moveItem(exercises, from, to)) return;
    const baseTs = exercises.reduce((min, e) => (e.meta?.ts != null ? Math.min(min, e.meta.ts) : min), Infinity);
    const startTs = Number.isFinite(baseTs) ? baseTs : (Date.parse(`${draft.date}T12:00:00Z`) || Date.now());
    const reindexed = exercises.map((e, i) => (e.meta?.ts != null ? { ...e, meta: { ...e.meta, ts: startTs + i * 1000 } } : e));
    commitDraft({ ...draft, dirty: true, exercises: reindexed });
  };

  return {
    toggleExercise(ei: number) {
      const draft = ensureDraft();
      const ex = draft.exercises[ei];
      if (!ex) return;
      const validSets = ex.sets.filter((s) => s.r > 0);
      if (!validSets.length) {
        toast(t('log.minOneRepCheck'));
        return;
      }
      const next = !validSets.every((s) => s.done);
      const nextDraft = mapDraftEx(draft, ei, (item) => ({
        ...item,
        done: next,
        sets: item.sets.map((s) => ({ ...s, done: next ? s.r > 0 : false })),
      }));
      commitDraft({
        ...nextDraft,
        startedAt: next ? nextDraft.startedAt ?? Date.now() : nextDraft.startedAt,
      });
    },

    toggleSet(ei: number, si: number) {
      const draft = ensureDraft();
      const s = draft.exercises[ei]?.sets[si];
      if (!s) return;
      if (!s.done && !(s.r > 0)) {
        toast(t('log.minOneRepSetCheck'));
        return;
      }
      const nextDone = !s.done;
      if (nextDone) {
        try { if (typeof navigator !== 'undefined') navigator.vibrate?.(15); } catch { /* vibración opcional */ }
      }
      const nextDraft = mapDraftSet(draft, ei, si, (set) => ({ ...set, done: nextDone }));
      commitDraft({
        ...nextDraft,
        startedAt: nextDone ? nextDraft.startedAt ?? Date.now() : nextDraft.startedAt,
      });
    },

    applyTargetWeight(ei: number, targetW: number) {
      if (!Number.isFinite(targetW)) return;
      const w = Math.max(0, targetW);
      commitDraft(mapDraftEx(ensureDraft(), ei, (ex) => {
        const sets = ex.sets.map((s) => (s.done || !isCountedSet(s) ? s : { ...s, w, done: s.r > 0 }));
        return { ...ex, sets, done: sets.some((s) => Boolean(s.done && s.r > 0)) };
      }));
    },

    toggleAllSets() {
      const draft = ensureDraft();
      const validSets = draft.exercises.flatMap((ex) => ex.sets.filter((s) => s.r > 0));
      if (!validSets.length) {
        toast(t('log.minOneRepCheck'));
        return;
      }
      const next = !validSets.every((s) => s.done);
      const exercises = draft.exercises.map((ex) => {
        const sets = ex.sets.map((s) => ({ ...s, done: next ? s.r > 0 : false }));
        return { ...ex, sets, done: sets.some((s) => Boolean(s.done && s.r > 0)) };
      });
      commitDraft({
        ...draft,
        dirty: true,
        exercises,
        startedAt: next ? draft.startedAt ?? Date.now() : draft.startedAt,
      });
    },

    addSet(ei: number) {
      const draft = ensureDraft();
      const ex = draft.exercises[ei];
      if (!ex) return;
      const last = ex.sets[ex.sets.length - 1];
      const r = last ? last.r : 10;
      const added = { w: last ? last.w : 0, r, done: r > 0 };
      commitDraft(mapDraftEx(draft, ei, (item) => {
        const sets = [...item.sets, added];
        return { ...item, sets, done: sets.some((s) => Boolean(s.done && s.r > 0)) };
      }));
    },

    delSet(ei: number, si: number) {
      const draft = ensureDraft();
      const ex = draft.exercises[ei];
      const removedSet = ex?.sets[si];
      if (!ex || !removedSet || ex.sets.length <= 1) return;
      const draftKey = `${draft.date}|${draft.day}|${draft.sessionId ?? ''}`;
      const exName = ex.name;
      commitDraft(mapDraftEx(draft, ei, (item) => {
        const sets = item.sets.filter((_, j) => j !== si);
        return { ...item, sets, done: sets.some((s) => Boolean(s.done && s.r > 0)) };
      }));
      toast(t('workout.setDeleted', { n: si + 1 }), {
        label: t('workout.undo'),
        onAction: () => {
          const cur = ensureDraft();
          if (`${cur.date}|${cur.day}|${cur.sessionId ?? ''}` !== draftKey) return;
          const targetEi = cur.exercises[ei]?.name === exName ? ei : cur.exercises.findIndex((x) => x.name === exName);
          if (targetEi < 0) return;
          commitDraft(mapDraftEx(cur, targetEi, (item) => {
            const idx = Math.min(si, item.sets.length);
            const sets = [...item.sets.slice(0, idx), removedSet, ...item.sets.slice(idx)];
            return { ...item, sets, done: sets.some((s) => Boolean(s.done && s.r > 0)) };
          }));
        },
      });
    },

    removeExercise(ei: number) {
      const draft = ensureDraft();
      const removed = draft.exercises[ei];
      if (!removed) return;
      const draftKey = `${draft.date}|${draft.day}|${draft.sessionId ?? ''}`;
      const remaining = clearSupersetLinks(draft.exercises, [ei]).filter((_, i) => i !== ei);
      commitDraft({ ...draft, dirty: true, exercises: remaining });
      toast(t('log.removedExToast', { name: removed.name }), {
        label: t('workout.undo'),
        onAction: () => {
          const cur = ensureDraft();
          if (`${cur.date}|${cur.day}|${cur.sessionId ?? ''}` !== draftKey) return;
          const list = cur.exercises;
          if (list.some((e) => e.name === removed.name)) return;
          const idx = Math.min(ei, list.length);
          const restored: typeof removed = removed.supersetId
            ? (() => {
                const { supersetId: _ss, ...cleanRemoved } = removed;
                return cleanRemoved;
              })()
            : removed;
          commitDraft({ ...cur, dirty: true, exercises: [...list.slice(0, idx), restored, ...list.slice(idx)] });
        },
      });
    },

    moveExercise: (ei: number, dir: number) => reorderExercises(ei, ei + dir),
    reorderExercises,

    setSetKind(ei: number, si: number, kind: SetKind) {
      const draft = ensureDraft();
      if (!draft.exercises[ei]?.sets[si]) return;
      commitDraft(mapDraftEx(draft, ei, (item) => ({
        ...item,
        sets: item.sets.map((s, j) => {
          if (j !== si) return s;
          if (kind === 'S') {
            const { kind: _k, ...rest } = s;
            return rest;
          }
          return { ...s, kind };
        }),
      })));
    },

    addDropSet(ei: number, si: number, weightStep = DEFAULT_WEIGHT_STEP) {
      const draft = ensureDraft();
      const base = draft.exercises[ei]?.sets[si];
      if (!base) return;
      const dropW = calcDropWeight(base.w, weightStep);
      const r = base.r || 8;
      const dropSet = { w: dropW, r, kind: 'D' as const, done: r > 0 };
      commitDraft(mapDraftEx(draft, ei, (item) => {
        const sets = [...item.sets.slice(0, si + 1), dropSet, ...item.sets.slice(si + 1)];
        return { ...item, sets, done: sets.some((s) => Boolean(s.done && s.r > 0)) };
      }));
    },

    addWarmupSets(ei: number, weightStep = DEFAULT_WEIGHT_STEP) {
      const draft = ensureDraft();
      const ex = draft.exercises[ei];
      if (!ex || ex.sets.some((s) => s.kind === 'W')) return;
      const workWeight = ex.sets.find((s) => isWorkSet(s) && s.w > 0)?.w ?? 0;
      const warmups = buildWarmupSets(workWeight, weightStep);
      if (!warmups.length) return;
      const draftKey = `${draft.date}|${draft.day}|${draft.sessionId ?? ''}`;
      const exName = ex.name;
      const addedCount = warmups.length;
      commitDraft(mapDraftEx(draft, ei, (item) => ({
        ...item,
        sets: [...warmups, ...item.sets],
      })));
      toast(t('workout.warmupAddedToast', { n: addedCount }), {
        label: t('workout.undo'),
        onAction: () => {
          const cur = ensureDraft();
          if (`${cur.date}|${cur.day}|${cur.sessionId ?? ''}` !== draftKey) return;
          const targetEi = cur.exercises[ei]?.name === exName ? ei : cur.exercises.findIndex((x) => x.name === exName);
          if (targetEi < 0) return;
          const targetEx = cur.exercises[targetEi];
          let leadingWarmups = 0;
          while (leadingWarmups < addedCount && targetEx.sets[leadingWarmups]?.kind === 'W') leadingWarmups++;
          if (!leadingWarmups) return;
          commitDraft(mapDraftEx(cur, targetEi, (item) => {
            const sets = item.sets.slice(leadingWarmups);
            return { ...item, sets, done: sets.some(isCompletedSet) };
          }));
        },
      });
    },
  };
}
