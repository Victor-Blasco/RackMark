import { parseDecimal } from '../lib/seed';
import type { LogDraft, LogExDraft, SetRec } from '../types';
import { isCompletedSet, setOptionalSetInt, setOptionalSideReps } from './draftSetHelpers';

export const mapDraftEx = (
  draft: LogDraft,
  ei: number,
  updater: (ex: LogExDraft) => LogExDraft,
): LogDraft => ({
  ...draft,
  dirty: true,
  exercises: draft.exercises.map((ex, i) => (i === ei ? updater(ex) : ex)),
});

export const mapDraftSet = (
  draft: LogDraft,
  ei: number,
  si: number,
  updater: (s: SetRec) => SetRec,
): LogDraft =>
  mapDraftEx(draft, ei, (ex) => {
    const sets = ex.sets.map((s, j) => (j === si ? updater(s) : s));
    return {
      ...ex,
      sets,
      done: sets.some(isCompletedSet),
    };
  });

/**
 * Crea las acciones de edición numérica (`kg`, `reps`, `descanso`, `RIR`) y notas de `Registrar hecho`.
 *
 * @param ensureDraft - Garantiza la existencia de un borrador inicializado.
 * @param saveDraftOnly - Guarda el borrador en `localStorage` sin forzar render.
 * @param commitDraft - Guarda el borrador y notifica a Preact.
 * @returns Manejadores de steppers e inputs numéricos/notas.
 */
export function createLogInputActions(
  ensureDraft: () => LogDraft,
  saveDraftOnly: (draft?: LogDraft) => void,
  commitDraft: (draft?: LogDraft) => void,
) {
  const setOptionalIntField = (ei: number, si: number, raw: string, key: 'restSec' | 'rir', max: number) => {
    const draft = ensureDraft();
    if (!draft.exercises[ei]?.sets[si]) return;
    saveDraftOnly(mapDraftSet(draft, ei, si, (set) => setOptionalSetInt(set, key, raw, max)));
  };

  return {
    stepWeight(ei: number, si: number, delta: number) {
      const draft = ensureDraft();
      const s = draft.exercises[ei]?.sets[si];
      if (!s || !Number.isFinite(delta)) return;
      const nextW = Math.max(0, Math.round((s.w + delta) * 10) / 10);
      commitDraft(mapDraftSet(draft, ei, si, (set) => ({ ...set, w: nextW, done: set.r > 0 })));
    },

    updateWeight(ei: number, si: number, raw: string, finalize = false) {
      const draft = ensureDraft();
      const s = draft.exercises[ei]?.sets[si];
      if (!s) return;
      const trimmed = raw.trim();
      if (!finalize && (!trimmed || /[.,]$/.test(trimmed))) return;
      const nextW = Math.max(0, parseDecimal(trimmed) ?? 0);
      const nextDone = s.r > 0;
      const nextDraft = mapDraftSet(draft, ei, si, (set) => ({ ...set, w: nextW, done: nextDone }));
      if (finalize || nextDone || Boolean(s.done) !== nextDone) commitDraft(nextDraft);
      else saveDraftOnly(nextDraft);
    },

    stepReps(ei: number, si: number, delta: number) {
      const draft = ensureDraft();
      const s = draft.exercises[ei]?.sets[si];
      if (!s || !Number.isFinite(delta)) return;
      const nextR = Math.max(0, s.r + delta);
      commitDraft(mapDraftSet(draft, ei, si, ({ rL: _l, rR: _r, ...set }) => ({ ...set, r: nextR, done: nextR > 0 })));
    },

    updateReps(ei: number, si: number, raw: string, finalize = false) {
      const draft = ensureDraft();
      const s = draft.exercises[ei]?.sets[si];
      if (!s) return;
      const trimmed = raw.trim();
      if (!trimmed && !finalize) return;
      const nextR = Math.max(0, parseInt(trimmed, 10) || 0);
      const nextDone = nextR > 0;
      const nextDraft = mapDraftSet(draft, ei, si, ({ rL: _l, rR: _r, ...set }) => ({ ...set, r: nextR, done: nextDone }));
      if (finalize || Boolean(s.done) !== nextDone || nextDone) commitDraft(nextDraft);
      else saveDraftOnly(nextDraft);
    },

    updateSideReps(ei: number, si: number, side: 'rL' | 'rR', raw: string) {
      const draft = ensureDraft();
      if (!draft.exercises[ei]?.sets[si]) return;
      commitDraft(mapDraftSet(draft, ei, si, (set) => {
        const next = setOptionalSideReps(set, side, raw);
        return next.rL != null && next.rR != null ? { ...next, done: next.r > 0 } : next;
      }));
    },

    updateRest: (ei: number, si: number, raw: string) => setOptionalIntField(ei, si, raw, 'restSec', 1800),
    updateRir: (ei: number, si: number, raw: string) => setOptionalIntField(ei, si, raw, 'rir', 10),

    updateNote(ei: number, note: string, finalize = false) {
      const draft = ensureDraft();
      if (!draft.exercises[ei]) return;
      const next = mapDraftEx(draft, ei, (ex) => ({ ...ex, note }));
      if (finalize) commitDraft(next);
      else saveDraftOnly(next);
    },
  };
}
