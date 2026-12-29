import type { AppStoreValue } from '../../src/store/appStore';
import type { State } from '../../src/store/types';

export function makeTestStore(state: State, overrides: Partial<AppStoreValue> = {}): AppStoreValue {
  const noop = () => {};
  const noopAsync = async () => {};
  const proxy = <T extends object>() => new Proxy({} as T, { get: () => noopAsync });
  return {
    state,
    lastRoutine: 'Push',
    lastAnalytics: 'body',
    unsynced: false,
    swUpdatePending: false,
    setTab: noop,
    cloudLogin: noop,
    enterDemoMode: noop,
    exitDemoMode: noop,
    resolveConfirm: noop,
    closeModal: noop,
    saveNoteModal: noopAsync,
    saveSessionNote: noopAsync,
    closeWorkoutSummary: noop,
    dismissToast: noop,
    dismissSwUpdate: noop,
    reloadSwUpdate: noop,
    openFixedNote: noop,
    openSessionDetail: noop,
    adoptRemoteWear: noop,
    live: proxy(),
    log: proxy(),
    plan: proxy(),
    wizard: proxy(),
    tour: proxy(),
    analytics: proxy(),
    dataSync: proxy(),
    ...overrides,
  };
}
