import { t, tPlural } from '../i18n';
import { musclesOf, resolveName } from '../lib/analysis';
import { deleteMany, putMany } from '../lib/db';
import { CATALOG_NORM_SET, isValidIsoDate, mergeExerciseTrait, norm } from '../lib/seed';
import { markBucketDeletes, markBucketUpserts } from '../lib/syncMeta';
import type { ExerciseTrait, LiveWorkout, LogDraft, StrengthRow } from '../types';
import { fmtDate, type State } from '../ui/shared';
import { allExerciseNames } from './exerciseCatalog';
import type { ConfirmModalOpts } from './types';

/** Dependencias para gestionar catálogo muscular, renombrado, borrado, alias y fases de entrenamiento. */
export interface CatalogMapDeps {
  getState: () => State;
  persist: () => Promise<void>;
  askConfirm: (opts: ConfirmModalOpts) => Promise<boolean>;
  toast: (msg: string) => void;
  saveDraft?: (draft?: LogDraft) => void;
  saveLive?: (live?: LiveWorkout) => void;
  putStrength?: (rows: StrengthRow[]) => Promise<void>;
  deleteStrength?: (id: string) => Promise<void>;
  deleteStrengthMany?: (ids: string[]) => Promise<void>;
}

function migrateNormMapKey<T>(
  map: Record<string, T> | undefined,
  fromNorm: string,
  toNorm?: string,
): Record<string, T> | undefined {
  if (!map) return undefined;
  const out: Record<string, T> = {};
  let moved: T | undefined;
  for (const [k, v] of Object.entries(map)) {
    if (norm(k) === fromNorm) moved ??= v;
    else out[k] = v;
  }
  if (toNorm && moved !== undefined && !(toNorm in out)) out[toNorm] = moved;
  return Object.keys(out).length ? out : undefined;
}

function omitMatchingEntries<T>(rec: Record<string, T>, matchVal: (val: T, key: string) => boolean): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (!matchVal(v, k)) out[k] = v;
  }
  return out;
}

function removeFromLiveWorkout(live: LiveWorkout | undefined, targetNorm: string): { next: LiveWorkout | undefined; changed: boolean } {
  if (!live?.exercises.some((e) => norm(e.name) === targetNorm)) return { next: live, changed: false };
  const kept: LiveWorkout['exercises'] = [];
  const idxMap = new Map<number, number>();
  live.exercises.forEach((ex, idx) => {
    if (norm(ex.name) !== targetNorm) {
      idxMap.set(idx, kept.length);
      kept.push(ex);
    }
  });
  if (!kept.length) return { next: undefined, changed: true };
  const mappedCur = idxMap.get(live.curIdx);
  const curIdx = mappedCur ?? Math.min(live.curIdx, kept.length - 1);
  const restIdx = live.restRef ? idxMap.get(live.restRef.ei) : undefined;
  const { restStartedAt: _rs, restUntil: _ru, restRef: _rr, ...restClean } = live;
  const next: LiveWorkout = restIdx != null && live.restRef
    ? { ...live, exercises: kept, curIdx, restRef: { ei: restIdx, si: live.restRef.si } }
    : { ...restClean, exercises: kept, curIdx };
  return { next, changed: true };
}

function buildRenamedSettings(
  settings: State['settings'],
  oldName: string,
  newName: string,
  oldNorm: string,
  newNorm: string,
  nextRefNames: Record<string, string>,
): State['settings'] {
  const nextRoutines: State['settings']['routines'] = {};
  for (const [day, list] of Object.entries(settings.routines)) {
    nextRoutines[day] = list.map((r) => (norm(r.name) === oldNorm ? { ...r, name: newName } : r));
  }
  let foundNote: string | undefined;
  const nextNotes: Record<string, string> = {};
  for (const [k, v] of Object.entries(settings.notes)) {
    if (norm(k) === oldNorm) foundNote ??= v;
    else nextNotes[k] = v;
  }
  if (foundNote !== undefined) nextNotes[newName] = foundNote;

  const curMuscle = musclesOf(oldName, settings);
  const nextMuscles = { ...settings.muscles };
  if (oldNorm !== newNorm) delete nextMuscles[oldNorm];
  if (curMuscle) nextMuscles[newNorm] = curMuscle;

  const nextCustomNames: Record<string, string> = {};
  for (const [k, v] of Object.entries(settings.customNames)) {
    if (oldNorm !== newNorm && k === `manual:${oldNorm}`) continue;
    nextCustomNames[k] = norm(v) === oldNorm ? newName : v;
  }
  const alreadyNamed =
    Object.values(nextCustomNames).some((v) => norm(v) === newNorm) ||
    Object.values(nextRefNames).some((v) => norm(v) === newNorm);
  if (!CATALOG_NORM_SET.has(newNorm) && !alreadyNamed) nextCustomNames[`manual:${newNorm}`] = newName;

  const nextAliases: Record<string, string> = {};
  for (const [k, v] of Object.entries(settings.aliases)) {
    const nk = norm(k) === oldNorm ? newName : k;
    const nv = norm(v) === oldNorm ? newName : v;
    if (norm(nk) !== norm(nv)) nextAliases[nk] = nv;
  }
  const hiddenSet = new Set((settings.hiddenExercises ?? []).map((h) => norm(h)).filter((h) => h && h !== newNorm));
  if (oldNorm !== newNorm && CATALOG_NORM_SET.has(oldNorm)) hiddenSet.add(oldNorm);

  let nextAi = settings.ai;
  if (settings.ai) {
    const nextByEx: typeof settings.ai.byExercise = {};
    for (const [k, v] of Object.entries(settings.ai.byExercise)) {
      nextByEx[k === oldName || norm(k) === oldNorm ? newName : k] = v;
    }
    nextAi = { ...settings.ai, byExercise: nextByEx };
  }
  const nextLoadTypes = migrateNormMapKey(settings.loadTypes, oldNorm, newNorm);
  const nextTraits = migrateNormMapKey(settings.exerciseTraits, oldNorm, newNorm);
  const { loadTypes: _prevLoadTypes, exerciseTraits: _prevTraits, ...settingsBase } = settings;
  const nextSettings: State['settings'] = {
    ...settingsBase,
    routines: nextRoutines, notes: nextNotes, muscles: nextMuscles,
    customNames: nextCustomNames, refNames: nextRefNames, aliases: nextAliases,
    ...(nextLoadTypes ? { loadTypes: nextLoadTypes } : {}),
    ...(nextTraits ? { exerciseTraits: nextTraits } : {}),
    ...(nextAi ? { ai: nextAi } : {}),
  };
  if (hiddenSet.size) nextSettings.hiddenExercises = [...hiddenSet];
  else delete nextSettings.hiddenExercises;
  return nextSettings;
}

function buildDeletedSettings(settings: State['settings'], targetNorm: string): State['settings'] {
  const nextRoutines: State['settings']['routines'] = {};
  for (const [day, list] of Object.entries(settings.routines)) {
    nextRoutines[day] = list.filter((r) => norm(r.name) !== targetNorm);
  }
  const hiddenSet = new Set((settings.hiddenExercises ?? []).map((h) => norm(h)).filter(Boolean));
  if (CATALOG_NORM_SET.has(targetNorm)) hiddenSet.add(targetNorm);
  const nextLoadTypes = migrateNormMapKey(settings.loadTypes, targetNorm);
  const nextTraits = migrateNormMapKey(settings.exerciseTraits, targetNorm);
  const { loadTypes: _prevLoadTypes, exerciseTraits: _prevTraits, ...settingsBase } = settings;
  const nextSettings: State['settings'] = {
    ...settingsBase,
    routines: nextRoutines,
    notes: omitMatchingEntries(settings.notes, (_v, k) => norm(k) === targetNorm),
    muscles: omitMatchingEntries(settings.muscles, (_v, k) => norm(k) === targetNorm),
    customNames: omitMatchingEntries(settings.customNames, (v) => norm(v) === targetNorm),
    refNames: omitMatchingEntries(settings.refNames, (v) => norm(v) === targetNorm),
    aliases: omitMatchingEntries(settings.aliases, (v, k) => norm(k) === targetNorm || norm(v) === targetNorm),
    ...(nextLoadTypes ? { loadTypes: nextLoadTypes } : {}),
    ...(nextTraits ? { exerciseTraits: nextTraits } : {}),
    ...(settings.ai ? { ai: { ...settings.ai, byExercise: omitMatchingEntries(settings.ai.byExercise, (_v, k) => norm(k) === targetNorm) } } : {}),
  };
  if (hiddenSet.size) nextSettings.hiddenExercises = [...hiddenSet];
  else delete nextSettings.hiddenExercises;
  return nextSettings;
}

/**
 * Crea acciones inmutables de mapeo muscular, renombrado/borrado de ejercicios, unificación de alias y fases.
 *
 * @param deps - Puentes de estado, confirmación, avisos y persistencia.
 * @returns Manejadores tipados para catálogo de ejercicios y fases.
 */
export function createCatalogMapActions(deps: CatalogMapDeps) {
  const state = () => deps.getState();
  const putStrength = deps.putStrength ?? ((rows: StrengthRow[]) => putMany('strength', rows));
  const deleteStrengthMany = deps.deleteStrengthMany
    ?? (deps.deleteStrength
      ? async (ids: string[]) => { for (const id of ids) await deps.deleteStrength!(id); }
      : (ids: string[]) => deleteMany('strength', ids));

  return {
    async assignRefName(ref: string, val: string) {
      const trimmed = val.trim();
      if (!trimmed) return;
      const S = state();
      S.settings = {
        ...S.settings,
        refNames: { ...S.settings.refNames, [ref]: trimmed },
      };
      await deps.persist();
    },

    async changePrimaryMuscle(exName: string, primary: string) {
      const S = state();
      const key = norm(exName);
      const cur = musclesOf(exName, S.settings) ?? { p: '', s: [] };
      const s = cur.s.filter((m) => m !== primary);
      S.settings = { ...S.settings, muscles: { ...S.settings.muscles, [key]: { p: primary, s } } };
      await deps.persist();
    },

    async toggleSecondaryMuscle(exName: string, muscle: string) {
      const S = state();
      const key = norm(exName);
      const cur = musclesOf(exName, S.settings) ?? { p: '', s: [] };
      if (!muscle || muscle === cur.p) return;
      const s = cur.s.includes(muscle) ? cur.s.filter((m) => m !== muscle) : [...cur.s, muscle];
      S.settings = { ...S.settings, muscles: { ...S.settings.muscles, [key]: { p: cur.p, s } } };
      await deps.persist();
    },

    async setExerciseTrait(exName: string, patch: Partial<ExerciseTrait>) {
      const S = state();
      const nextTraits = mergeExerciseTrait(S.settings.exerciseTraits, exName, patch);
      if (nextTraits === S.settings.exerciseTraits) return;
      S.settings = { ...S.settings, exerciseTraits: nextTraits };
      await deps.persist();
    },

    async renameExercise(oldName: string, rawNewName: string): Promise<string | undefined> {
      const newName = rawNewName.trim().slice(0, 80);
      const oldNorm = norm(oldName);
      const newNorm = norm(newName);
      if (!newName || !newNorm) return t('plan.errInvalidName');
      if (newName === oldName) return undefined;

      const S = state();
      if (oldNorm !== newNorm) {
        const conflict = allExerciseNames(S).find((n) => norm(n) === newNorm);
        if (conflict) return t('plan.errMergeConflict', { name: conflict });
      }

      const nextRefNames: Record<string, string> = {};
      for (const [k, v] of Object.entries(S.settings.refNames)) {
        nextRefNames[k] = norm(v) === oldNorm ? newName : v;
      }

      const updatedRows: StrengthRow[] = [];
      const nextStrength = S.strength.map((row) => {
        if (norm(resolveName(row.ref, S.settings)) !== oldNorm) return row;
        if (row.ref.startsWith('name:')) {
          const nextRow = { ...row, ref: `name:${newName}` };
          updatedRows.push(nextRow);
          return nextRow;
        }
        nextRefNames[row.ref] = newName;
        return row;
      });
      if (updatedRows.length) {
        if (!S.demoMode) {
          await putStrength(updatedRows);
          markBucketUpserts('strength', updatedRows);
        }
        S.strength = nextStrength;
      }

      S.settings = buildRenamedSettings(S.settings, oldName, newName, oldNorm, newNorm, nextRefNames);

      for (const [day, ex] of Object.entries(S.sel)) {
        if (norm(ex) === oldNorm) S.sel = { ...S.sel, [day]: newName };
      }
      if (S.liveWorkout?.exercises.some((e) => norm(e.name) === oldNorm)) {
        S.liveWorkout = {
          ...S.liveWorkout,
          exercises: S.liveWorkout.exercises.map((e) => (norm(e.name) === oldNorm ? { ...e, name: newName } : e)),
        };
        deps.saveLive?.(S.liveWorkout);
      }
      if (S.logDraft?.exercises.some((e) => norm(e.name) === oldNorm)) {
        S.logDraft = {
          ...S.logDraft,
          exercises: S.logDraft.exercises.map((e) => (norm(e.name) === oldNorm ? { ...e, name: newName } : e)),
        };
        deps.saveDraft?.(S.logDraft);
      }

      await deps.persist();
      deps.toast(t('plan.toastRenamed', { oldName, newName }));
      return undefined;
    },

    async deleteExercise(exName: string): Promise<boolean> {
      const S = state();
      const targetNorm = norm(exName);
      if (!targetNorm) return false;

      const affectedRoutines = Object.keys(S.settings.routines).filter((d) =>
        (S.settings.routines[d] ?? []).some((r) => norm(r.name) === targetNorm),
      );
      const matchedRows = S.strength.filter((r) => norm(resolveName(r.ref, S.settings)) === targetNorm);
      const affectedSessions = new Set(matchedRows.map((r) => r.sessionId || r.date)).size;

      const impacts: string[] = [];
      if (affectedRoutines.length > 0) {
        impacts.push(tPlural('plan.impactRoutines', affectedRoutines.length));
      }
      if (affectedSessions > 0) {
        impacts.push(tPlural('plan.impactSessions', affectedSessions));
      }
      const impactsText = impacts.length === 2 ? t('plan.impactJoin', { a: impacts[0], b: impacts[1] }) : (impacts[0] ?? '');
      const message = impacts.length
        ? t('plan.confirmDeleteExImpact', { impacts: impactsText })
        : t('plan.confirmDeleteExSimple', { name: exName });

      const confirmed = await deps.askConfirm({
        title: t('plan.confirmDeleteExTitle', { name: exName }),
        message,
        confirmLabel: t('plan.confirmDeleteExBtn'),
        danger: true,
      });
      if (!confirmed) return false;

      const curS = state();
      const rowsToDelete = curS.strength.filter((r) => norm(resolveName(r.ref, curS.settings)) === targetNorm);
      if (rowsToDelete.length) {
        if (!curS.demoMode) {
          await deleteStrengthMany(rowsToDelete.map((r) => r.id));
          markBucketDeletes('strength', rowsToDelete.map((r) => ({ key: r.id, date: r.date })));
        }
        const delIds = new Set(rowsToDelete.map((r) => r.id));
        curS.strength = curS.strength.filter((r) => !delIds.has(r.id));
      }

      curS.settings = buildDeletedSettings(curS.settings, targetNorm);

      const cleanSel: typeof curS.sel = {};
      for (const [day, ex] of Object.entries(curS.sel)) {
        if (norm(ex) !== targetNorm) cleanSel[day] = ex;
      }
      curS.sel = cleanSel;

      const liveRes = removeFromLiveWorkout(curS.liveWorkout, targetNorm);
      if (liveRes.changed) {
        curS.liveWorkout = liveRes.next;
        deps.saveLive?.(curS.liveWorkout);
      }
      if (curS.logDraft?.exercises.some((e) => norm(e.name) === targetNorm)) {
        curS.logDraft = {
          ...curS.logDraft,
          exercises: curS.logDraft.exercises.filter((e) => norm(e.name) !== targetNorm),
        };
        deps.saveDraft?.(curS.logDraft);
      }

      await deps.persist();
      deps.toast(t('plan.toastExerciseDeleted', { name: exName }));
      return true;
    },

    async restoreDefaultExercises(): Promise<void> {
      const S = state();
      if (!S.settings.hiddenExercises?.length) return;
      const { hiddenExercises: _removed, ...rest } = S.settings;
      S.settings = rest;
      await deps.persist();
      deps.toast(t('plan.toastDefaultsRestored'));
    },

    async mergeExercises(rawFrom: string, rawTo: string) {
      const from = rawFrom.trim();
      const to = rawTo.trim();
      if (!from || !to || norm(from) === norm(to)) return;
      const S = state();
      let target = to;
      for (let seen = new Set<string>([norm(target)]); S.settings.aliases[target]; seen.add(norm(target))) {
        target = S.settings.aliases[target];
        if (norm(target) === norm(from) || seen.has(norm(target))) {
          deps.toast(t('plan.errMergeCycle'));
          return;
        }
      }
      const nextAliases: Record<string, string> = {};
      for (const [k, v] of Object.entries(S.settings.aliases)) nextAliases[k] = norm(v) === norm(from) ? target : v;
      nextAliases[from] = target;
      delete nextAliases[target];

      const nextRoutines: typeof S.settings.routines = {};
      for (const [day, list] of Object.entries(S.settings.routines)) {
        const used = new Set<string>();
        nextRoutines[day] = list
          .map((r) => (norm(r.name) === norm(from) ? { ...r, name: target } : r))
          .filter((r) => !used.has(norm(r.name)) && Boolean(used.add(norm(r.name))));
      }
      const nextNotes = { ...S.settings.notes };
      for (const [k, v] of Object.entries(S.settings.notes)) {
        if (norm(k) !== norm(from)) continue;
        if (!nextNotes[target]) nextNotes[target] = v;
        delete nextNotes[k];
      }
      const nextSel: typeof S.sel = {};
      for (const [day, ex] of Object.entries(S.sel)) {
        nextSel[day] = norm(ex) === norm(from) ? target : ex;
      }
      S.sel = nextSel;
      const rename = <T extends { exercises: { name: string }[] }>(b?: T): T | undefined =>
        b && { ...b, exercises: b.exercises.map((e) => (norm(e.name) === norm(from) ? { ...e, name: target } : e)) };
      const nextLoadTypes = migrateNormMapKey(S.settings.loadTypes, norm(from), norm(target));
      const nextTraits = migrateNormMapKey(S.settings.exerciseTraits, norm(from), norm(target));
      const { loadTypes: _prevLoadTypes, exerciseTraits: _prevTraits, ...settingsBase } = S.settings;
      S.settings = {
        ...settingsBase,
        aliases: nextAliases,
        routines: nextRoutines,
        notes: nextNotes,
        ...(nextLoadTypes ? { loadTypes: nextLoadTypes } : {}),
        ...(nextTraits ? { exerciseTraits: nextTraits } : {}),
      };
      if (S.liveWorkout) {
        S.liveWorkout = rename(S.liveWorkout);
        deps.saveLive?.(S.liveWorkout);
      }
      if (S.logDraft) {
        S.logDraft = rename(S.logDraft);
        deps.saveDraft?.(S.logDraft);
      }
      S.mergeFrom = undefined;
      S.mergeTo = undefined;
      await deps.persist();
      deps.toast(t('plan.toastMerged', { from, target }));
    },

    async unmergeExercise(alias: string) {
      const S = state();
      const { [alias]: _removed, ...aliases } = S.settings.aliases;
      S.settings = { ...S.settings, aliases };
      await deps.persist();
    },

    async addPhase(rawName: string, rawStart: string) {
      const name = rawName.trim().slice(0, 80);
      const start = rawStart.trim();
      if (!name || !isValidIsoDate(start)) {
        deps.toast(t('plan.errInvalidPhase'));
        return;
      }
      const S = state();
      if (S.settings.phases.length >= 100) {
        deps.toast(t('plan.errMaxPhases'));
        return;
      }
      S.settings = {
        ...S.settings,
        phases: [...S.settings.phases, { name, start }],
      };
      await deps.persist();
    },

    async deletePhase(sortedIdx: number) {
      const S = state();
      const sortedBefore = S.settings.phases.toSorted((a, b) => a.start.localeCompare(b.start));
      const target = sortedBefore[sortedIdx];
      if (!target) return;
      const confirmed = await deps.askConfirm({
        title: t('plan.confirmDeletePhaseTitle', { name: target.name }),
        message: t('plan.confirmDeletePhaseMsg', { name: target.name, date: fmtDate(target.start) }),
        confirmLabel: t('plan.confirmDeletePhaseBtn'),
        danger: true,
      });
      if (!confirmed) return;
      const sortedAfter = state().settings.phases.toSorted((a, b) => a.start.localeCompare(b.start));
      let delIdx = sortedAfter.indexOf(target);
      if (delIdx < 0) delIdx = sortedAfter.findIndex((p) => p.name === target.name && p.start === target.start);
      if (delIdx < 0) return;
      state().settings = {
        ...state().settings,
        phases: sortedAfter.filter((_, i) => i !== delIdx),
      };
      await deps.persist();
    },
  };
}
