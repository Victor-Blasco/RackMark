import './style.css';
import { h, render as renderPreact } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { analyze } from './lib/analysis';
import { trackAppOpen, trackEvent } from './lib/analytics';
import { getAll, loadAiJob, loadSettings, loadSyncJob, sanitizeSettings, saveSettings } from './lib/db';
import {
  isNativeAndroid,
  markNativeRestTimerFromAction,
  nativeWearSync,
  subscribeNativeRestTimerActions,
  syncNativeRestTimer,
  syncNativeWearSnapshot,
} from './lib/nativeBridge';
import { ingestWearWorkouts } from './lib/wearIngest';
import { DEFAULT_SETTINGS, mergeExerciseTrait, norm } from './lib/seed';
import { hasUnsyncedChanges, loadSyncMeta, markSettingsDirty } from './lib/syncMeta';
import { AppShell } from './components/layout/AppShell';
import { createAnalyticsActions } from './store/analyticsActions';
import { AppStoreProvider, type AppStoreValue } from './store/appStore';
import { BACK_EVENT, createBackNavigationStack } from './store/backNavigation';
import { createDataSyncActions } from './store/dataSyncActions';
import { persistRecords } from './store/demoSafeStorage';
import { createLogWorkoutActions } from './store/logActions';
import { ANALYTICS_IDS, FIXED_TAB_IDS, activeTabTitle, isRoutineTab, isValidTab } from './store/navigation';
import { createPlanActions } from './store/planActions';
import { createTourActions } from './store/tourActions';
import type { ConfirmModalOpts, ToastAction } from './store/types';
import { clearLocalWeightSteps, mergeExerciseWeightStep, migrateLocalWeightSteps } from './store/weightStepStorage';
import { createWizardActions } from './store/wizardActions';
import { createLiveWorkoutActions } from './store/workoutActions';
import { createLiveInactivityMonitor, type LiveInactivityMonitor } from './store/workoutInactivity';
import { createWorkoutLaunchActions } from './store/workoutLaunchActions';
import type { CardioRow, DailyWellbeing, DayName, ExerciseTrait, LiveWorkout, LoadType, LogDraft, Measure, StrengthRow } from './types';
import { initKeyboardNav } from './ui/keyboardNav';
import { initSortableLists } from './ui/reorder';
import { playRestBeep } from './ui/restAudio';
import { humanizeError, routineNames, type State } from './ui/shared';
import { applyLanguage, readStoredLanguage, t, tPlural } from './i18n';
import { applyTheme, chartAccentColor, initThemeListener } from './ui/theme';
import { loadDraft, loadLive, saveDraft, saveLive, type AppContext } from './app/context';
import { createAiController } from './app/aiController';
import { createSyncController, hasStoredAuthSessionHint } from './app/syncController';

let swUpdatePending = false;
const updateSW = isNativeAndroid()
  ? () => Promise.resolve()
  : registerSW({
      onNeedRefresh() {
        swUpdatePending = true;
        renderChrome();
      },
    });

const initialTab = () => {
  try {
    return decodeURIComponent(location.hash.slice(1)) || 'home';
  } catch {
    return location.hash.slice(1) || 'home';
  }
};

const isDemoUrl = () => new URLSearchParams(location.search).get('demo') === '1';
const initialSettings = structuredClone(DEFAULT_SETTINGS);
const S: State = {
  tab: initialTab(),
  strength: [],
  cardio: [],
  measures: [],
  wellbeing: [],
  settings: initialSettings,
  analysis: analyze([], initialSettings),
  sel: {},
  perimeter: 'arms',
  muscleSel: 'Pecho',
  logDraft: isDemoUrl() ? undefined : loadDraft(),
  liveWorkout: isDemoUrl() ? undefined : loadLive(),
};
const scrollToTop = () => window.scrollTo?.(0, 0);
const saveDraftSafe = (d?: LogDraft) => {
  if (!S.demoMode) saveDraft(d);
};
const saveLiveSafe = (w?: LiveWorkout) => {
  if (!S.demoMode) saveLive(w);
};
let lastRoutine: DayName = 'Push';
let lastAnalytics = ANALYTICS_IDS.has(S.tab) ? S.tab : 'adherence';
let liveInactivityMonitor: LiveInactivityMonitor | undefined;
const backStack = createBackNavigationStack(S.tab);
let browserDepth = 0;
let ignorePopCount = 0;
let historyBootstrapped = false;
const root = document.getElementById('app')!;
initThemeListener(() => S.settings?.theme ?? 'system', () => render());
void applyLanguage(readStoredLanguage()).then(() => render());

function downloadBrowserFile(name: string, data: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function syncDocumentTitle() {
  document.title = S.tab === 'home' ? 'RackMark' : `${activeTabTitle(S)} · RackMark`;
}

function applyTabState(nextTab: string, syncHash: boolean) {
  if (S.tab && S.tab !== nextTab && S.tab !== 'log') S.prevTab = S.tab;
  S.tab = nextTab;
  if (S.tab === 'plan' && !S.planTab && routineNames(S.settings).length === 0) {
    S.planTab = 'routines';
  }
  if (isRoutineTab(S, S.tab)) lastRoutine = S.tab;
  if (ANALYTICS_IDS.has(S.tab)) lastAnalytics = S.tab;
  syncDocumentTitle();
  if (syncHash) {
    const encoded = encodeURIComponent(S.tab);
    if (location.hash.slice(1) !== encoded && location.hash.slice(1) !== S.tab) {
      history.replaceState({ rmNav: true, depth: browserDepth, tab: S.tab }, '', `#${encoded}`);
    }
  }
}

function setTab(tab: string, opts?: { recordHistory?: boolean }) {
  const nextTab = isValidTab(S, tab) ? tab : 'home';
  const prevTab = S.tab;
  if (opts?.recordHistory === false) {
    applyTabState(nextTab, isNativeAndroid());
    return;
  }
  if (isNativeAndroid()) {
    if (nextTab !== prevTab) backStack.push(nextTab);
    applyTabState(nextTab, true);
    return;
  }
  if (nextTab === 'home') {
    backStack.push('home');
    applyTabState('home', false);
    if (browserDepth > 0) {
      const steps = browserDepth;
      browserDepth = 0;
      ignorePopCount++;
      history.go(-steps);
    } else {
      history.replaceState({ rmNav: true, depth: 0, tab: 'home' }, '', '#home');
    }
    return;
  }
  if (nextTab !== prevTab) {
    backStack.push(nextTab);
    browserDepth += 1;
    applyTabState(nextTab, false);
    history.pushState({ rmNav: true, depth: browserDepth, tab: nextTab }, '', `#${encodeURIComponent(nextTab)}`);
    return;
  }
  applyTabState(nextTab, false);
}

function syncInitialHistory() {
  if (historyBootstrapped) return;
  historyBootstrapped = true;
  syncDocumentTitle();
  const encoded = encodeURIComponent(S.tab);
  if (isNativeAndroid()) {
    browserDepth = 0;
    backStack.syncToTab(S.tab);
    history.replaceState(null, '', `#${encoded}`);
    return;
  }
  backStack.syncToTab(S.tab);
  if (S.tab === 'home') {
    browserDepth = 0;
    history.replaceState({ rmNav: true, depth: 0, tab: 'home' }, '', '#home');
  } else {
    history.replaceState({ rmNav: true, depth: 0, tab: 'home' }, '', '#home');
    browserDepth = 1;
    history.pushState({ rmNav: true, depth: 1, tab: S.tab }, '', `#${encoded}`);
  }
}

function tryCloseTopOverlay(): boolean {
  const openPopover = document.querySelector('[popover]:popover-open') as (HTMLElement & { hidePopover?: () => void }) | null;
  if (openPopover && typeof openPopover.hidePopover === 'function') {
    try {
      openPopover.hidePopover();
      return true;
    } catch {
      /* continúa con el siguiente overlay */
    }
  }
  const backEv = new CustomEvent(BACK_EVENT, { cancelable: true });
  if (!window.dispatchEvent(backEv)) return true;

  if (S.activeModal) {
    if (S.activeModal.type === 'confirm') resolveConfirm(false);
    else if (S.activeModal.type === 'workoutSummary') closeWorkoutSummary();
    else if (S.activeModal.type === 'wizard') {
      if (S.activeModal.draft.step > 1) wizardActions.back();
      else wizardActions.skip();
    } else closeModal();
    return true;
  }
  if (S.tour) {
    tourActions.skip();
    return true;
  }
  if (S.tab === 'workout' && S.liveWorkout) {
    if (S.liveWorkout.pickerMode) {
      liveActions.closePicker();
      return true;
    }
    if (S.liveWorkout.exMenuOpen) {
      liveActions.toggleMenu();
      return true;
    }
  }
  return false;
}

let wearSnapshotTimer: ReturnType<typeof setTimeout> | undefined;
let wearDrainInFlight = false;

function scheduleWearSnapshotSync() {
  if (!isNativeAndroid() || S.demoMode) return;
  if (wearSnapshotTimer) clearTimeout(wearSnapshotTimer);
  wearSnapshotTimer = setTimeout(() => {
    wearSnapshotTimer = undefined;
    if (!S.demoMode) void syncNativeWearSnapshot(S).catch(() => {});
  }, 800);
}

async function drainWearWorkouts(opts?: { silent?: boolean }): Promise<{ ingested: number; acked: number }> {
  if (!isNativeAndroid() || S.demoMode || wearDrainInFlight) {
    return { ingested: 0, acked: 0 };
  }
  wearDrainInFlight = true;
  try {
    const pending = await nativeWearSync.drainPendingWorkouts();
    if (!pending.length) return { ingested: 0, acked: 0 };

    const result = await ingestWearWorkouts(pending);
    let acked = 0;
    for (const sessionId of result.ackSessionIds) {
      const ok = await nativeWearSync.ackWorkout(sessionId).catch(() => false);
      if (ok) acked += 1;
    }
    if (result.ingestedSessionIds.length > 0) {
      await reload();
      render();
      syncCtrl.queueSync();
      if (!opts?.silent) {
        toast(tPlural('data.toastWearSynced', result.ingestedSessionIds.length));
      }
    }
    return { ingested: result.ingestedSessionIds.length, acked };
  } catch {
    return { ingested: 0, acked: 0 };
  } finally {
    wearDrainInFlight = false;
  }
}

async function openWearSessionById(sessionId: string): Promise<void> {
  if (!sessionId || S.demoMode) return;
  await drainWearWorkouts({ silent: true });
  const targetId = sessionId.startsWith('wear-') ? sessionId : `wear-${sessionId}`;
  const exists = S.strength.some((r) => r.sessionId === targetId || r.sessionId === sessionId)
    || S.analysis.sessions.some((s) => s.id === targetId || s.id === sessionId);
  if (!exists) return;
  const resolved = S.analysis.sessions.find((s) => s.id === sessionId || s.id === targetId)?.id ?? targetId;
  S.activeModal = { type: 'sessionDetail', sessionId: resolved };
  renderChrome();
}

async function syncNativeWearNow(): Promise<void> {
  if (!isNativeAndroid() || S.demoMode) return;
  await syncNativeWearSnapshot(S, { force: true }).catch(() => {});
  const { ingested } = await drainWearWorkouts({ silent: true });
  toast(ingested > 0 ? tPlural('data.toastWearSynced', ingested) : t('data.toastWearUpToDate'));
}

async function reload() {
  if (!S.demoMode) {
    S.settings = await loadSettings();
    const migratedSteps = migrateLocalWeightSteps(S.settings.weightSteps);
    if (migratedSteps) {
      S.settings = { ...S.settings, weightSteps: migratedSteps };
      await saveSettings(S.settings);
      clearLocalWeightSteps();
    } else if (S.settings.weightSteps) {
      clearLocalWeightSteps();
    }
    S.aiJob = await loadAiJob();
    S.syncJob = await loadSyncJob();
    S.strength = await getAll<StrengthRow>('strength');
    S.cardio = await getAll<CardioRow>('cardio');
    S.measures = await getAll<Measure>('measures');
    S.wellbeing = await getAll<DailyWellbeing>('wellbeing');
  }
  applyTheme(S.settings.theme ?? 'dark');
  await applyLanguage(S.settings.language ?? 'system');
  S.strength = [...S.strength].sort((a, b) => a.ts - b.ts);
  S.cardio = [...S.cardio].sort((a, b) => a.ts - b.ts);
  S.measures = [...S.measures].sort((a, b) => a.date.localeCompare(b.date));
  S.wellbeing = [...S.wellbeing].sort((a, b) => a.date.localeCompare(b.date));
  S.analysis = analyze(S.strength, S.settings, S.measures);
  const rNames = routineNames(S.settings);
  if (!isRoutineTab(S, lastRoutine)) lastRoutine = rNames[0] ?? '';
  if (isRoutineTab(S, S.tab)) lastRoutine = S.tab;
  else if (!FIXED_TAB_IDS.has(S.tab)) S.tab = 'home';
  if (!S.demoMode) scheduleWearSnapshotSync();
}

let toastSeq = 0;
const toastTimers = new Map<number, number>();

function syncLegacyToastState() {
  const active = S.toasts ?? [];
  const latest = active[active.length - 1];
  S.toast = latest?.message;
  S.toastAction = latest?.action;
}

function dismissToast(id: number) {
  const timer = toastTimers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    toastTimers.delete(id);
  }
  const active = (S.toasts ?? []).filter((t) => t.id !== id);
  S.toasts = active.length ? active : undefined;
  syncLegacyToastState();
  renderChrome();
}

function scheduleToastTimer(id: number, delayMs: number) {
  const prevTimer = toastTimers.get(id);
  if (prevTimer !== undefined) clearTimeout(prevTimer);
  toastTimers.set(id, window.setTimeout(() => dismissToast(id), delayMs));
}

function toast(msg: string, action?: ToastAction) {
  const current = [...(S.toasts ?? [])];
  if (!action) {
    const existing = current.find((t) => !t.action && t.message === msg);
    if (existing) {
      scheduleToastTimer(existing.id, 5000);
      return;
    }
  }
  if (current.length >= 3) {
    const evictIdx = current.findIndex((t) => !t.action);
    const removeIdx = evictIdx >= 0 ? evictIdx : 0;
    const [removed] = current.splice(removeIdx, 1);
    const oldTimer = toastTimers.get(removed.id);
    if (oldTimer !== undefined) {
      clearTimeout(oldTimer);
      toastTimers.delete(removed.id);
    }
  }
  const id = ++toastSeq;
  current.push({
    id,
    message: msg,
    action: action
      ? {
          label: action.label,
          onAction: () => {
            dismissToast(id);
            action.onAction();
          },
        }
      : undefined,
  });
  S.toasts = current;
  syncLegacyToastState();
  renderChrome();
  scheduleToastTimer(id, action ? 6000 : 5000);
}

function renderChrome() {
  renderPreact(h(RootShell, null), root);
  liveInactivityMonitor?.sync();
}

function render() {
  syncDocumentTitle();
  renderChrome();
  if (S.activeModal?.type === 'wizard' && S.activeModal.draft.anim) {
    S.activeModal = { type: 'wizard', draft: { ...S.activeModal.draft, anim: undefined } };
  }
}

async function persist() {
  S.settings = sanitizeSettings(S.settings);
  applyTheme(S.settings.theme ?? 'dark');
  await applyLanguage(S.settings.language ?? 'system');
  if (!S.demoMode) {
    await saveSettings(S.settings);
    markSettingsDirty();
  }
  S.analysis = analyze(S.strength, S.settings, S.measures);
  render();
  if (!S.demoMode) {
    syncCtrl.queueSync();
    scheduleWearSnapshotSync();
  }
}

let confirmResolver: ((ok: boolean) => void) | null = null;
function resolveConfirm(ok: boolean) {
  const res = confirmResolver;
  confirmResolver = null;
  if (S.activeModal?.type === 'confirm') S.activeModal = null;
  renderChrome();
  res?.(ok);
}

function askConfirm(opts: ConfirmModalOpts): Promise<boolean> {
  if (confirmResolver) confirmResolver(false);
  S.activeModal = { type: 'confirm', ...opts };
  renderChrome();
  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

function closeModal() {
  if (!S.activeModal || S.activeModal.type === 'confirm') return;
  if (S.activeModal.type === 'measure') {
    S.measureDate = undefined;
    S.measureDraft = undefined;
    S.measurePerimOpen = undefined;
  }
  S.activeModal = null;
  renderChrome();
}

function openFixedNote(exName: string) {
  const val = S.settings.notes[exName] ?? '';
  S.activeModal = { type: 'note', exName, value: val };
  renderChrome();
}

function closeWorkoutSummary() {
  if (S.activeModal?.type !== 'workoutSummary') return;
  S.activeModal = null;
  renderChrome();
}

async function saveNoteModal(exName: string, rawNote: string) {
  const val = rawNote.trim();
  const { [exName]: _removed, ...restNotes } = S.settings.notes;
  const nextNotes = val ? { ...restNotes, [exName]: val } : restNotes;
  S.settings = { ...S.settings, notes: nextNotes };
  if (S.activeModal?.type === 'note') S.activeModal = null;
  await persist();
  toast(val ? t('common.noteSaved', { name: exName }) : t('common.noteDeleted', { name: exName }));
}

async function saveSessionNote(sessionId: string, rawNote: string) {
  const val = rawNote.trim();
  if (!val || !sessionId) return;
  const rows = S.strength.filter((r) => r.sessionId === sessionId).sort((a, b) => a.ts - b.ts);
  const first = rows[0];
  if (!first) return;
  const nextNote = first.note?.trim() ? `${first.note.trim()} · ${val}` : val;
  await persistRecords(S, 'strength', [{ ...first, note: nextNote }]);
  await reload();
  syncCtrl.queueSync();
  toast(t('common.sessionNoteSaved'));
}

const workoutLaunch = createWorkoutLaunchActions({
  getState: () => S,
  setTab,
  render,
  saveDraft: saveDraftSafe,
  saveLive: (live) => {
    saveLiveSafe(live);
    syncNativeRestTimer(live, S.settings, chartAccentColor());
    liveInactivityMonitor?.sync();
  },
  askConfirm,
  scrollToTop,
});

const ctx: AppContext = {
  state: S,
  render,
  reload,
  toast,
  askConfirm,
  clearActiveWorkouts: workoutLaunch.clearActiveWorkouts,
};

const syncCtrl = createSyncController(ctx, {
  onUserReady: () => {
    void aiCtrl.refreshQuota();
    void aiCtrl.resumeAiJob().catch((e) => toast(`No se pudo recuperar el informe IA: ${humanizeError(e)}`));
  },
  onSessionReset: () => aiCtrl.resetResumeFlag(),
});

const aiCtrl = createAiController({
  state: S,
  render,
  toast,
  queueSync: () => syncCtrl.queueSync(),
});

const setExerciseLoadType = (exName: string, loadType: LoadType) => {
  const nk = norm(exName);
  if (!nk) return;
  const prev = S.settings.loadTypes ?? {};
  const next = { ...prev, [nk]: loadType };
  S.settings = { ...S.settings, loadTypes: next };
  const lbl = loadType === 'weighted' ? 'Peso corporal (+lastre)' : loadType === 'assisted' ? 'Asistido (−kg)' : 'Carga externa';
  toast(`${exName}: ${lbl}.`);
  void persist();
};

const setExerciseTrait = (exName: string, patch: Partial<ExerciseTrait>) => {
  const nextTraits = mergeExerciseTrait(S.settings.exerciseTraits, exName, patch);
  if (nextTraits === S.settings.exerciseTraits) return;
  S.settings = { ...S.settings, exerciseTraits: nextTraits };
  void persist();
};

const setExerciseWeightStep = (exName: string, step: number) => {
  const nextSteps = mergeExerciseWeightStep(S.settings.weightSteps, exName, step);
  if (nextSteps === S.settings.weightSteps) return;
  const nextSettings = { ...S.settings };
  if (nextSteps) nextSettings.weightSteps = nextSteps;
  else delete nextSettings.weightSteps;
  S.settings = nextSettings;
  void persist();
};

const saveRoutineExerciseRestSec = (day: DayName, exName: string, restSec: number) => {
  const rows = S.settings.routines[day];
  if (!rows) return;
  const clamped = Math.min(600, Math.max(15, Math.round(restSec || 90)));
  const nk = norm(exName);
  let found = false;
  const nextRows = rows.map((row) => {
    if (norm(row.name) !== nk) return row;
    found = true;
    return { ...row, restSec: clamped };
  });
  if (!found) return;
  S.settings = {
    ...S.settings,
    routines: { ...S.settings.routines, [day]: nextRows },
  };
  toast(t('workout.restSavedRoutineToast', { name: exName, time: `${Math.floor(clamped / 60)}:${String(clamped % 60).padStart(2, '0')}`, day }));
  void persist();
};

const liveActions = createLiveWorkoutActions({
  getState: () => S,
  saveLiveOnly: (live) => {
    S.liveWorkout = live;
    saveLiveSafe(live);
    liveInactivityMonitor?.sync();
  },
  commitLive: (live) => {
    S.liveWorkout = live;
    saveLiveSafe(live);
    syncNativeRestTimer(live, S.settings, chartAccentColor());
    renderChrome();
    liveInactivityMonitor?.sync();
  },
  reload,
  setTab: navigateTab,
  queueSync: () => syncCtrl.queueSync(),
  toast,
  askConfirm,
  openNoteModal: openFixedNote,
  setLoadType: setExerciseLoadType,
  setExerciseTrait,
  setWeightStep: setExerciseWeightStep,
  saveRoutineRestSec: saveRoutineExerciseRestSec,
  showSummary: (summary) => {
    S.activeModal = { type: 'workoutSummary', summary };
    render();
  },
  scrollToTop,
});

liveInactivityMonitor = createLiveInactivityMonitor({
  getLive: () => S.liveWorkout,
  isSuspended: () => Boolean(S.tour),
  onExpire: () => liveActions.closeIfInactive(),
});

const wizardActions = createWizardActions({
  getState: () => S,
  getLastRoutine: () => lastRoutine,
  setLastRoutine: (day) => {
    lastRoutine = day;
  },
  persist,
  reload,
  render,
  syncWorkoutRoutineNames: workoutLaunch.syncWorkoutRoutineNames,
  queueSync: () => syncCtrl.queueSync(),
  toast,
  openWizardModal: (draft) => {
    S.activeModal = { type: 'wizard', draft };
    renderChrome();
  },
  closeWizardModal: () => {
    if (S.activeModal?.type === 'wizard') S.activeModal = null;
    renderChrome();
  },
});

const tourActions = createTourActions({
  getState: () => S,
  setTab: navigateTab,
  render: renderChrome,
  toast,
});

const logActions = createLogWorkoutActions({
  getState: () => S,
  saveDraftOnly: (draft) => {
    S.logDraft = draft;
    saveDraftSafe(draft);
  },
  commitDraft: (draft) => {
    S.logDraft = draft;
    saveDraftSafe(draft);
    renderChrome();
  },
  reload,
  setTab: navigateTab,
  queueSync: () => syncCtrl.queueSync(),
  toast,
  askConfirm,
  openNoteModal: openFixedNote,
  setLoadType: setExerciseLoadType,
  setExerciseTrait,
  setWeightStep: setExerciseWeightStep,
  onStartLiveTab: () => navigateTab('workout'),
  onOpenExercisePicker: (supersetForIdx?: number) => {
    S.activeModal = { type: 'logExercisePicker', supersetForIdx };
    renderChrome();
  },
  scrollToTop,
});

const planActions = createPlanActions({
  getState: () => S,
  getLastRoutine: () => lastRoutine,
  setLastRoutine: (day) => {
    lastRoutine = day;
  },
  persist,
  render,
  setTab,
  navigateTab,
  syncWorkoutRoutineNames: workoutLaunch.syncWorkoutRoutineNames,
  addExToDraft: (name, fallbackSets, fallbackReps) => logActions.addExerciseByName(name, fallbackSets, fallbackReps),
  askConfirm,
  toast,
  startWorkoutDay: workoutLaunch.startWorkoutDay,
  openLogDay: workoutLaunch.openLogDay,
  runAiAnalysis: () => void aiCtrl.runAi(),
  retryAiAnalysis: () => void aiCtrl.retryAi(),
  dismissAiJob: () => void aiCtrl.dismissAi(),
  openWizard: () => wizardActions.open(),
  saveDraft: saveDraftSafe,
  saveLive: saveLiveSafe,
});

const analyticsActions = createAnalyticsActions({
  getState: () => S,
  persist,
  reload,
  render,
  navigateTab,
  queueSync: () => syncCtrl.queueSync(),
  toast,
  askConfirm,
});

const openAuthModal = (mode: 'login' | 'signup' = 'login') => {
  if (!S.demoMode) void syncCtrl.initAuth();
  S.activeModal = { type: 'auth', mode };
  renderChrome();
};

const dataSyncActions = createDataSyncActions({
  getState: () => S,
  persist,
  reload,
  render,
  queueSync: () => syncCtrl.queueSync(),
  toast,
  downloadFile: downloadBrowserFile,
  wipeAllData: syncCtrl.wipe,
  openAuthModal,
  cloudLogin: syncCtrl.cloudLogin,
  cloudEmailLogin: syncCtrl.cloudEmailLogin,
  cloudEmailSignUp: syncCtrl.cloudEmailSignUp,
  cloudResetPassword: syncCtrl.cloudResetPassword,
  cloudResendVerification: syncCtrl.cloudResendVerification,
  cloudCheckEmailVerified: syncCtrl.cloudCheckEmailVerified,
  cloudSync: syncCtrl.cloudSync,
  cloudLogout: syncCtrl.cloudLogout,
  cloudDeleteAccount: syncCtrl.cloudDeleteAccount,
  syncNativeWear: syncNativeWearNow,
});

function navigateTab(tab: string, opts?: { recordHistory?: boolean }) {
  setTab(tab, opts);
  if (S.tab === 'settings' && !S.demoMode) {
    void syncCtrl.initAuth();
  }
  if (S.tab === 'plan' && routineNames(S.settings).length === 0) {
    trackEvent('routines_empty_view');
  }
  render();
  window.scrollTo(0, 0);
}

function handleRestExpire() {
  try { navigator?.vibrate?.([220, 100, 220, 100, 320]); } catch { /* opcional */ }
  playRestBeep();
  if (S.tab !== 'workout') toast('Descanso completado · listo para la siguiente serie.');
}

async function activateDemoMode() {
  const currentLang = S.settings.language ?? readStoredLanguage();
  const currentTheme = S.settings.theme ?? 'dark';
  const resolvedLocale = await applyLanguage(currentLang);
  const { buildDemoDataset } = await import('./lib/demoData');
  const demo = buildDemoDataset(resolvedLocale, currentLang);
  S.demoMode = true;
  S.user = undefined;
  S.authReady = true;
  S.logDraft = undefined;
  S.liveWorkout = undefined;
  S.activeModal = null;
  S.tour = undefined;
  S.syncJob = undefined;
  S.aiJob = undefined;
  S.aiQuota = undefined;
  S.lastSync = undefined;
  S.settings = { ...demo.settings, theme: currentTheme, language: currentLang };
  S.strength = demo.strength;
  S.cardio = demo.cardio;
  S.measures = demo.measures;
  S.wellbeing = demo.wellbeing;
  S.analysis = analyze(S.strength, S.settings, S.measures);
  applyTheme(currentTheme);
  syncNativeRestTimer(undefined, S.settings, chartAccentColor());
  const u = new URL(location.href);
  if (u.searchParams.get('demo') !== '1') {
    u.searchParams.set('demo', '1');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
  render();
  trackAppOpen({ demo: true, loggedIn: false });
}

function exitDemoMode() {
  const u = new URL(location.href);
  u.searchParams.delete('demo');
  history.replaceState(null, '', u.pathname + u.search + u.hash);
  location.reload();
}

function RootShell() {
  const storeValue: AppStoreValue = {
    state: S,
    lastRoutine,
    lastAnalytics,
    unsynced: S.demoMode ? false : hasUnsyncedChanges(),
    swUpdatePending,
    setTab: navigateTab,
    cloudLogin: () => openAuthModal('login'),
    enterDemoMode: () => { void activateDemoMode(); },
    exitDemoMode,
    resolveConfirm,
    closeModal,
    saveNoteModal,
    saveSessionNote,
    closeWorkoutSummary,
    dismissToast,
    dismissSwUpdate: () => {
      swUpdatePending = false;
      renderChrome();
    },
    reloadSwUpdate: () => {
      swUpdatePending = false;
      renderChrome();
      void updateSW(true).catch((e) => toast(t('common.appUpdateError', { error: humanizeError(e) })));
    },
    openFixedNote,
    openSessionDetail: (sessionId: string) => {
      S.activeModal = { type: 'sessionDetail', sessionId };
      renderChrome();
    },
    live: liveActions,
    log: logActions,
    plan: planActions,
    wizard: wizardActions,
    tour: tourActions,
    analytics: analyticsActions,
    dataSync: dataSyncActions,
  };
  return h(AppStoreProvider, { value: storeValue, children: h(AppShell, { onRestExpire: handleRestExpire }) });
}

initKeyboardNav(root);

(window as Window & { __rackmarkHandleBack?: () => boolean }).__rackmarkHandleBack = () => {
  if (tryCloseTopOverlay()) return true;
  const prev = backStack.pop();
  if (prev !== null) {
    navigateTab(prev, { recordHistory: false });
    return true;
  }
  if (S.tab !== 'home') {
    navigateTab('home', { recordHistory: false });
    return true;
  }
  return false;
};

if (!isNativeAndroid()) {
  window.addEventListener('popstate', (ev) => {
    if (ignorePopCount > 0) {
      ignorePopCount--;
      return;
    }
    const st = ev.state as { rmNav?: boolean; depth?: number; tab?: string } | null;
    const raw = st?.rmNav && typeof st.tab === 'string' ? st.tab : initialTab();
    const next = isValidTab(S, raw) ? raw : 'home';
    browserDepth = st?.rmNav && typeof st.depth === 'number' ? Math.max(0, st.depth) : next === 'home' ? 0 : 1;
    backStack.syncToTab(next);
    if (next !== S.tab) navigateTab(next, { recordHistory: false });
  });
}

window.addEventListener('hashchange', () => {
  const raw = initialTab();
  const next = isValidTab(S, raw) ? raw : 'home';
  if (next !== S.tab) navigateTab(next, { recordHistory: false });
});

window.addEventListener('online', () => {
  renderChrome();
  if (!S.demoMode) void syncCtrl.runSync(false, { ignoreBackoff: true });
});
window.addEventListener('offline', () => renderChrome());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    liveInactivityMonitor?.checkNow();
    if (isNativeAndroid() && !S.demoMode) void drainWearWorkouts();
  }
});
window.addEventListener('focus', () => {
  liveInactivityMonitor?.checkNow();
  if (isNativeAndroid() && !S.demoMode) void drainWearWorkouts();
});
window.addEventListener('pageshow', () => liveInactivityMonitor?.checkNow());

initSortableLists(root, async (scope, from, to) => {
  try {
    if (scope === 'log') logActions.reorderExercises(from, to);
    else if (scope.startsWith('rt:')) await planActions.reorderRoutineRows(scope.slice(3), from, to);
  } catch (e) {
    toast(t('common.saveOrderError', { error: humanizeError(e) }));
  }
});

function scheduleAuthInit(): void {
  if (hasStoredAuthSessionHint()) {
    setTimeout(() => {
      void syncCtrl.initAuth();
    }, 50);
    return;
  }
  // Sin pista de sesión ni redirección OAuth: mostrar estado local sin cargar Firebase/reCAPTCHA al arrancar.
  S.authReady = true;
  renderChrome();
}

function scheduleAutoHealthSync(): void {
  if (!isNativeAndroid() || S.demoMode) return;
  const start = () => {
    if (!S.demoMode) void dataSyncActions.autoSyncNativeHealth();
  };
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(start, { timeout: 3000 });
  } else {
    setTimeout(start, 1500);
  }
}

if (isDemoUrl()) {
  void activateDemoMode().then(() => syncInitialHistory());
} else {
  reload()
    .then(() => {
      S.lastSync = syncCtrl.getLastSyncAt();
      syncInitialHistory();
      render();
      syncNativeRestTimer(S.liveWorkout, S.settings, chartAccentColor());
      liveInactivityMonitor?.checkNow();
      subscribeNativeRestTimerActions((ev) => {
        if (S.demoMode) return;
        markNativeRestTimerFromAction(ev, S.liveWorkout, S.settings, chartAccentColor());
        if (ev.type === 'skip' || (ev.type === 'adjust' && ev.completed)) {
          liveActions.stopRest();
        } else {
          liveActions.adjustRest(ev.deltaSec, ev.restUntilMs);
        }
      });
      if (isNativeAndroid()) {
        nativeWearSync.subscribeWorkoutReceived(() => {
          void drainWearWorkouts();
        });
        nativeWearSync.subscribeOpenSession(({ sessionId }) => {
          if (sessionId) void openWearSessionById(sessionId);
        });
        void nativeWearSync.consumePendingOpenSession().then((pendingSessionId) => {
          if (pendingSessionId) void openWearSessionById(pendingSessionId);
          else void drainWearWorkouts();
        });
      }
      scheduleAuthInit();
      scheduleAutoHealthSync();
      trackAppOpen({ demo: false, loggedIn: Boolean(loadSyncMeta().uid) });
    })
    .catch((e) => {
      renderChrome();
      toast(t('common.loadLocalError', { error: humanizeError(e) }));
    });
}
