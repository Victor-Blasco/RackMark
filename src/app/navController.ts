import { isNativeAndroid } from '../lib/nativeBridge';
import { BACK_EVENT, createBackNavigationStack } from '../store/backNavigation';
import { ANALYTICS_IDS, FIXED_TAB_IDS, activeTabTitle, isRoutineTab, isValidTab } from '../store/navigation';
import type { DayName } from '../types';
import { routineNames } from '../ui/shared';
import type { AppContext } from './context';

/** Dependencias para coordinar pestañas, historial del navegador y botón Atrás en web/Android. */
export interface NavControllerDeps {
  readonly state: AppContext['state'];
  initialTab: () => string;
  render: () => void;
  onEnterSettings: () => void;
  onEmptyRoutinesView: () => void;
  onCloseConfirm: () => void;
  onCloseWorkoutSummary: () => void;
  onCloseModal: () => void;
  onWizardBack: () => void;
  onWizardSkip: () => void;
  onTourSkip: () => void;
  onCloseLivePicker: () => void;
  onToggleLiveMenu: () => void;
}

/** Controlador de navegación, historial (`hash`/`popstate`) y cierre jerárquico de capas. */
export interface NavController {
  getLastRoutine: () => DayName;
  setLastRoutine: (day: DayName) => void;
  getLastAnalytics: () => string;
  syncDocumentTitle: () => void;
  syncAfterReload: () => void;
  setTab: (tab: string, opts?: { recordHistory?: boolean }) => void;
  navigateTab: (tab: string, opts?: { recordHistory?: boolean }) => void;
  syncInitialHistory: () => void;
  handleBack: () => boolean;
  bindWindowListeners: () => void;
}

/**
 * Crea el controlador de navegación desacoplado de `src/main.ts`, conservando el
 * comportamiento nativo del botón Atrás en Android y del historial en navegador.
 *
 * @param deps - Estado global, callbacks de renderizado y cierre de modales/overlays.
 * @returns API pública de navegación.
 */
export function createNavController(deps: NavControllerDeps): NavController {
  const S = deps.state;
  const backStack = createBackNavigationStack(S.tab);
  let lastRoutine: DayName = 'Push';
  let lastAnalytics = ANALYTICS_IDS.has(S.tab) ? S.tab : 'adherence';
  let browserDepth = 0;
  let ignorePopCount = 0;
  let historyBootstrapped = false;

  const syncDocumentTitle = () => {
    document.title = S.tab === 'home' ? 'RackMark' : `${activeTabTitle(S)} · RackMark`;
  };

  const applyTabState = (nextTab: string, syncHash: boolean) => {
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
  };

  const setTab = (tab: string, opts?: { recordHistory?: boolean }) => {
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
  };

  const navigateTab = (tab: string, opts?: { recordHistory?: boolean }) => {
    setTab(tab, opts);
    if (S.tab === 'settings' && !S.demoMode) {
      deps.onEnterSettings();
    }
    if (S.tab === 'plan' && routineNames(S.settings).length === 0) {
      deps.onEmptyRoutinesView();
    }
    deps.render();
    window.scrollTo(0, 0);
  };

  const tryCloseTopOverlay = (): boolean => {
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
      if (S.activeModal.type === 'confirm') deps.onCloseConfirm();
      else if (S.activeModal.type === 'workoutSummary') deps.onCloseWorkoutSummary();
      else if (S.activeModal.type === 'wizard') {
        if (S.activeModal.draft.step > 1) deps.onWizardBack();
        else deps.onWizardSkip();
      } else deps.onCloseModal();
      return true;
    }
    if (S.tour) {
      deps.onTourSkip();
      return true;
    }
    if (S.tab === 'workout' && S.liveWorkout) {
      if (S.liveWorkout.pickerMode) {
        deps.onCloseLivePicker();
        return true;
      }
      if (S.liveWorkout.exMenuOpen) {
        deps.onToggleLiveMenu();
        return true;
      }
    }
    return false;
  };

  const handleBack = (): boolean => {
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

  return {
    getLastRoutine: () => lastRoutine,
    setLastRoutine: (day: DayName) => {
      lastRoutine = day;
    },
    getLastAnalytics: () => lastAnalytics,
    syncDocumentTitle,

    syncAfterReload() {
      const rNames = routineNames(S.settings);
      if (!isRoutineTab(S, lastRoutine)) lastRoutine = rNames[0] ?? '';
      if (isRoutineTab(S, S.tab)) lastRoutine = S.tab;
      else if (!FIXED_TAB_IDS.has(S.tab)) S.tab = 'home';
    },

    setTab,
    navigateTab,

    syncInitialHistory() {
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
    },

    handleBack,

    bindWindowListeners() {
      (window as Window & { __rackmarkHandleBack?: () => boolean }).__rackmarkHandleBack = handleBack;
      if (!isNativeAndroid()) {
        window.addEventListener('popstate', (ev) => {
          if (ignorePopCount > 0) {
            ignorePopCount--;
            return;
          }
          const st = ev.state as { rmNav?: boolean; depth?: number; tab?: string } | null;
          const raw = st?.rmNav && typeof st.tab === 'string' ? st.tab : deps.initialTab();
          const next = isValidTab(S, raw) ? raw : 'home';
          browserDepth = st?.rmNav && typeof st.depth === 'number' ? Math.max(0, st.depth) : next === 'home' ? 0 : 1;
          backStack.syncToTab(next);
          if (next !== S.tab) navigateTab(next, { recordHistory: false });
        });
      }
      window.addEventListener('hashchange', () => {
        const raw = deps.initialTab();
        const next = isValidTab(S, raw) ? raw : 'home';
        if (next !== S.tab) navigateTab(next, { recordHistory: false });
      });
    },
  };
}
