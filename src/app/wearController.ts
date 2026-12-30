import { t, tPlural } from '../i18n';
import {
  isNativeAndroid,
  nativeWearSync,
  syncNativeWearSnapshot,
} from '../lib/nativeBridge';
import { ingestWearWorkouts } from '../lib/wearIngest';
import {
  buildLiveSessionId,
  liveWorkoutToWearLiveState,
  parseWearLiveHrPulse,
  parseWearLiveState,
  resolveIncomingWatchLiveState,
  wearLiveStateToLiveWorkout,
  type WearLiveStateV1,
} from '../lib/wearLiveSync';
import type { LiveWorkout } from '../types';
import type { AppContext } from './context';

/** Dependencias para coordinar sincronización de snapshots, sesiones completadas y live sync con Wear OS. */
export interface WearControllerDeps {
  readonly state: AppContext['state'];
  reload: () => Promise<void>;
  render: () => void;
  renderChrome: () => void;
  toast: AppContext['toast'];
  queueSync: () => void;
  navigateTab: (tab: string) => void;
  saveLive: (live?: LiveWorkout) => void;
  syncRestTimer: (live?: LiveWorkout) => void;
  syncInactivity: () => void;
}

/** Controlador de la integración nativa con Wear OS (snapshots, cola de sesiones y handoff en vivo). */
export interface WearController {
  scheduleSnapshotSync: () => void;
  drainWorkouts: (opts?: { silent?: boolean }) => Promise<{ ingested: number; acked: number }>;
  openSessionById: (sessionId: string) => Promise<void>;
  syncNow: () => Promise<void>;
  schedulePushLive: (live: LiveWorkout) => void;
  pushLiveTerminal: (live: LiveWorkout, status: 'finished' | 'discarded') => void;
  clearLiveState: () => void;
  pullRemoteLive: () => Promise<void>;
  adoptRemoteLive: () => void;
  initNativeListeners: () => void;
}

/**
 * Crea el controlador que coordina Data Layer de Wear OS fuera de `src/main.ts`.
 *
 * @param deps - Puentes de estado, persistencia temporal, navegación y temporizadores nativos.
 * @returns API pública de sincronización con el reloj.
 */
export function createWearController(deps: WearControllerDeps): WearController {
  const S = deps.state;
  let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
  let livePushTimer: ReturnType<typeof setTimeout> | undefined;
  let drainInFlight = false;
  let idlePhoneStateCleared = false;

  const isActive = () => isNativeAndroid() && !S.demoMode;

  const pushLivePayload = (payload: WearLiveStateV1) => {
    idlePhoneStateCleared = false;
    void nativeWearSync.pushLiveState({
      json: JSON.stringify(payload),
      sessionId: payload.sessionId,
      rev: payload.rev,
      updatedAtMs: payload.updatedAtMs,
      status: payload.status,
    }).catch(() => {});
  };

  const clearLiveState = () => {
    if (livePushTimer) {
      clearTimeout(livePushTimer);
      livePushTimer = undefined;
    }
    if (!isActive()) return;
    idlePhoneStateCleared = true;
    void nativeWearSync.clearLiveState().catch(() => {});
  };

  const applyLocalLiveChange = (nextLive?: LiveWorkout) => {
    S.liveWorkout = nextLive;
    deps.saveLive(nextLive);
    deps.syncRestTimer(nextLive);
    deps.renderChrome();
    deps.syncInactivity();
  };

  const drainWorkouts = async (opts?: { silent?: boolean }): Promise<{ ingested: number; acked: number }> => {
    if (!isActive() || drainInFlight) {
      return { ingested: 0, acked: 0 };
    }
    drainInFlight = true;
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
        await deps.reload();
        deps.render();
        deps.queueSync();
        if (!opts?.silent) {
          deps.toast(tPlural('data.toastWearSynced', result.ingestedSessionIds.length));
        }
      }
      return { ingested: result.ingestedSessionIds.length, acked };
    } catch {
      return { ingested: 0, acked: 0 };
    } finally {
      drainInFlight = false;
    }
  };

  const applyRemoteLiveJson = (rawJson: string) => {
    if (S.demoMode) return;
    const remote = parseWearLiveState(rawJson);
    if (remote?.origin !== 'watch') return;
    const decision = resolveIncomingWatchLiveState(S.liveWorkout, remote, Date.now());
    switch (decision.kind) {
      case 'ignore':
        if (decision.clearRemoteBanner && S.remoteWearLive?.sessionId === remote.sessionId) {
          S.remoteWearLive = undefined;
          deps.renderChrome();
        }
        break;
      case 'offerHandoff':
      case 'conflict':
        S.remoteWearLive = decision.remote;
        deps.renderChrome();
        break;
      case 'applyUpdate':
        if (S.remoteWearLive?.sessionId === decision.nextLive.sessionId) {
          S.remoteWearLive = undefined;
        }
        applyLocalLiveChange(decision.nextLive);
        break;
      case 'clearLocal':
        S.remoteWearLive = undefined;
        clearLiveState();
        applyLocalLiveChange(undefined);
        if (decision.reason === 'finished') {
          void drainWorkouts({ silent: true });
          deps.toast(t('workout.wearFinishedToast'));
        } else {
          deps.toast(t('workout.wearDiscardedToast'));
        }
        break;
    }
  };

  const applyRemoteHrJson = (rawJson: string) => {
    if (S.demoMode) return;
    const pulse = parseWearLiveHrPulse(rawJson);
    if (!pulse) return;
    const { sessionId, ...hr } = pulse;
    let changed = false;
    if (S.liveWorkout?.sessionId === sessionId) {
      S.liveWorkout = { ...S.liveWorkout, hr };
      deps.saveLive(S.liveWorkout);
      changed = true;
    }
    if (S.remoteWearLive?.sessionId === sessionId) {
      S.remoteWearLive = { ...S.remoteWearLive, hr };
      changed = true;
    }
    if (changed) deps.renderChrome();
  };

  const pullRemoteLive = async (): Promise<void> => {
    if (!isActive()) return;
    if (!S.liveWorkout && !idlePhoneStateCleared) {
      clearLiveState();
    }
    const json = await nativeWearSync.getRemoteLiveState().catch(() => null);
    if (json) {
      applyRemoteLiveJson(json);
    } else if (S.remoteWearLive) {
      S.remoteWearLive = undefined;
      deps.renderChrome();
    }
  };

  const openSessionById = async (sessionId: string): Promise<void> => {
    if (!sessionId || S.demoMode) return;
    await drainWorkouts({ silent: true });
    const targetId = sessionId.startsWith('wear-') ? sessionId : `wear-${sessionId}`;
    const exists = S.strength.some((r) => r.sessionId === targetId || r.sessionId === sessionId)
      || S.analysis.sessions.some((s) => s.id === targetId || s.id === sessionId);
    if (!exists) return;
    const resolved = S.analysis.sessions.find((s) => s.id === sessionId || s.id === targetId)?.id ?? targetId;
    S.activeModal = { type: 'sessionDetail', sessionId: resolved };
    deps.renderChrome();
  };

  return {
    scheduleSnapshotSync() {
      if (!isActive()) return;
      if (snapshotTimer) clearTimeout(snapshotTimer);
      snapshotTimer = setTimeout(() => {
        snapshotTimer = undefined;
        if (!S.demoMode) void syncNativeWearSnapshot(S).catch(() => {});
      }, 800);
    },

    drainWorkouts,
    openSessionById,

    async syncNow() {
      if (!isActive()) return;
      await syncNativeWearSnapshot(S, { force: true }).catch(() => {});
      const { ingested } = await drainWorkouts({ silent: true });
      deps.toast(ingested > 0 ? tPlural('data.toastWearSynced', ingested) : t('data.toastWearUpToDate'));
    },

    schedulePushLive(live: LiveWorkout) {
      if (!isActive()) return;
      idlePhoneStateCleared = false;
      if (livePushTimer) clearTimeout(livePushTimer);
      livePushTimer = setTimeout(() => {
        livePushTimer = undefined;
        if (!S.demoMode) {
          pushLivePayload(liveWorkoutToWearLiveState(live, 'active', 'phone', Date.now()));
        }
      }, 250);
    },

    pushLiveTerminal(live: LiveWorkout, status: 'finished' | 'discarded') {
      if (!isActive()) return;
      idlePhoneStateCleared = false;
      if (livePushTimer) {
        clearTimeout(livePushTimer);
        livePushTimer = undefined;
      }
      const normalized: LiveWorkout = {
        ...live,
        sessionId: live.sessionId?.trim() || buildLiveSessionId(live.date, live.day, live.startedAt),
        syncRev: (live.syncRev ?? 0) + 1,
      };
      pushLivePayload(liveWorkoutToWearLiveState(normalized, status, 'phone', Date.now()));
    },

    clearLiveState,
    pullRemoteLive,

    adoptRemoteLive() {
      const remote = S.remoteWearLive;
      if (remote?.status !== 'active') return;
      const adopted = wearLiveStateToLiveWorkout(remote);
      S.liveWorkout = adopted;
      S.remoteWearLive = undefined;
      deps.saveLive(adopted);
      deps.syncRestTimer(adopted);
      deps.navigateTab('workout');
      deps.syncInactivity();
    },

    initNativeListeners() {
      if (!isNativeAndroid()) return;
      nativeWearSync.subscribeWorkoutReceived(() => {
        void drainWorkouts();
      });
      nativeWearSync.subscribeLiveStateChanged(({ json }) => {
        applyRemoteLiveJson(json);
      });
      nativeWearSync.subscribeLiveHrPulse(({ json }) => {
        applyRemoteHrJson(json);
      });
      nativeWearSync.subscribeOpenSession(({ sessionId }) => {
        if (sessionId) void openSessionById(sessionId);
      });
      void pullRemoteLive();
      void nativeWearSync.consumePendingOpenSession().then((pendingSessionId) => {
        if (pendingSessionId) void openSessionById(pendingSessionId);
        else void drainWorkouts();
      });
    },
  };
}
