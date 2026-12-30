import './style.css';
import { h, render as renderPreact } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { analyze } from './lib/analysis';
import { trackAppOpen, trackEvent } from './lib/analytics';
import { getAll, loadAiJob, loadSettings, loadSyncJob, sanitizeSettings, saveSettings } from './lib/db';
import {
  isNativeAndroid,
  markNativeRestTimerFromAction,
  subscribeNativeRestTimerActions,
  syncNativeRestTimer,
} from './lib/nativeBridge';
import { DEFAULT_SETTINGS, mergeExerciseTrait, norm } from './lib/seed';
import { hasUnsyncedChanges, loadSyncMeta, markSettingsDirty } from './lib/syncMeta';
import { AppShell } from './components/layout/AppShell';
import { createAnalyticsActions } from './store/analyticsActions';
import { AppStoreProvider, type AppStoreValue } from './store/appStore';
import { createDataSyncActions } from './store/dataSyncActions';
import { persistRecords } from './store/demoSafeStorage';
import { createLogWorkoutActions } from './store/logActions';
import { createPlanActions } from './store/planActions';
import { createTourActions } from './store/tourActions';
import type { ConfirmModalOpts, ToastAction, WorkoutSummary } from './store/types';
import { clearLocalWeightSteps, mergeExerciseWeightStep, migrateLocalWeightSteps } from './store/weightStepStorage';
import { createWizardActions } from './store/wizardActions';
import { createLiveWorkoutActions } from './store/workoutActions';
import { createLiveInactivityMonitor, type LiveInactivityMonitor } from './store/workoutInactivity';
import { createWorkoutLaunchActions } from './store/workoutLaunchActions';
import type { CardioRow, DailyWellbeing, DayName, ExerciseTrait, LiveWorkout, LoadType, LogDraft, Measure, StrengthRow } from './types';
import { initKeyboardNav } from './ui/keyboardNav';
import { initSortableLists } from './ui/reorder';
import { playRestBeep } from './ui/restAudio';
import { humanizeError, type State } from './ui/shared';
import { applyLanguage, readStoredLanguage, t } from './i18n';
import { applyTheme, chartAccentColor, initThemeListener } from './ui/theme';
import { loadDraft, loadLive, saveDraft, saveLive, type AppContext } from './app/context';
import { createAiController } from './app/aiController';
import { createNavController } from './app/navController';
import { createSyncController, hasStoredAuthSessionHint } from './app/syncController';
import { createToastController } from './app/toastController';
import { createWearController } from './app/wearController';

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
let liveInactivityMonitor: LiveInactivityMonitor | undefined;
const root = document.getElementById('app')!;
const toastCtrl = createToastController({ state: S, renderChrome });
const toast = (msg: string, action?: ToastAction) => toastCtrl.toast(msg, action);
const dismissToast = (id: number) => toastCtrl.dismissToast(id);
const pauseToast = (id: number) => toastCtrl.pauseToast(id);
const resumeToast = (id: number) => toastCtrl.resumeToast(id);
const navCtrl = createNavController({
  state: S,
  initialTab,
  render,
  onEnterSettings: () => { void syncCtrl.initAuth(); },
  onEmptyRoutinesView: () => trackEvent('routines_empty_view'),
  onCloseConfirm: () => resolveConfirm(false),
  onCloseWorkoutSummary: closeWorkoutSummary,
  onCloseModal: closeModal,
  onWizardBack: () => wizardActions.back(),
  onWizardSkip: () => wizardActions.skip(),
  onTourSkip: () => tourActions.skip(),
  onCloseLivePicker: () => liveActions.closePicker(),
  onToggleLiveMenu: () => liveActions.toggleMenu(),
});
const setTab = navCtrl.setTab;
const navigateTab = navCtrl.navigateTab;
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
  navCtrl.syncAfterReload();
  if (!S.demoMode) wearCtrl.scheduleSnapshotSync();
}

function renderChrome() {
  renderPreact(h(RootShell, null), root);
  liveInactivityMonitor?.sync();
}

function render() {
  navCtrl.syncDocumentTitle();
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
    wearCtrl.scheduleSnapshotSync();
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

function showWorkoutSummary(summary: WorkoutSummary) {
  S.activeModal = { type: 'workoutSummary', summary };
  render();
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
    if (live) wearCtrl.schedulePushLive(live);
    else wearCtrl.clearLiveState();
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

const wearCtrl = createWearController({
  state: S,
  reload,
  render,
  renderChrome,
  toast,
  queueSync: () => syncCtrl.queueSync(),
  navigateTab,
  saveLive: saveLiveSafe,
  syncRestTimer: (live) => syncNativeRestTimer(live, S.settings, chartAccentColor()),
  syncInactivity: () => liveInactivityMonitor?.sync(),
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
  onLiveMutated: (live) => wearCtrl.schedulePushLive(live),
  onLiveEnded: (live, status) => wearCtrl.pushLiveTerminal(live, status),
  showSummary: showWorkoutSummary,
  scrollToTop,
});

liveInactivityMonitor = createLiveInactivityMonitor({
  getLive: () => S.liveWorkout,
  isSuspended: () => Boolean(S.tour),
  onExpire: () => liveActions.closeIfInactive(),
});

const wizardActions = createWizardActions({
  getState: () => S,
  getLastRoutine: () => navCtrl.getLastRoutine(),
  setLastRoutine: (day) => navCtrl.setLastRoutine(day),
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
  showSummary: showWorkoutSummary,
  scrollToTop,
});

const planActions = createPlanActions({
  getState: () => S,
  getLastRoutine: () => navCtrl.getLastRoutine(),
  setLastRoutine: (day) => navCtrl.setLastRoutine(day),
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
  syncNativeWear: () => wearCtrl.syncNow(),
});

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
    lastRoutine: navCtrl.getLastRoutine(),
    lastAnalytics: navCtrl.getLastAnalytics(),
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
    pauseToast,
    resumeToast,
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
    adoptRemoteWear: () => wearCtrl.adoptRemoteLive(),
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
navCtrl.bindWindowListeners();

window.addEventListener('online', () => {
  renderChrome();
  if (!S.demoMode) void syncCtrl.runSync(false, { ignoreBackoff: true });
});
window.addEventListener('offline', () => renderChrome());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    liveInactivityMonitor?.checkNow();
    void wearCtrl.drainWorkouts();
    void wearCtrl.pullRemoteLive();
  }
});
window.addEventListener('focus', () => {
  liveInactivityMonitor?.checkNow();
  void wearCtrl.drainWorkouts();
  void wearCtrl.pullRemoteLive();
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
  void activateDemoMode().then(() => navCtrl.syncInitialHistory());
} else {
  reload()
    .then(() => {
      S.lastSync = syncCtrl.getLastSyncAt();
      navCtrl.syncInitialHistory();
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
      wearCtrl.initNativeListeners();
      scheduleAuthInit();
      scheduleAutoHealthSync();
      trackAppOpen({ demo: false, loggedIn: Boolean(loadSyncMeta().uid) });
    })
    .catch((e) => {
      renderChrome();
      toast(t('common.loadLocalError', { error: humanizeError(e) }));
    });
}
