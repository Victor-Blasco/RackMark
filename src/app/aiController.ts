import { t } from '../i18n';
import { trackEvent } from '../lib/analytics';
import { clearAiJob, loadAiJob, sanitizeSettings, saveAiJob, saveSettings } from '../lib/db';
import { markSettingsDirty } from '../lib/syncMeta';
import { humanizeError } from '../store/types';
import type { AiJob } from '../types';
import type { AppContext } from './context';

let quotaModPromise: Promise<typeof import('../lib/aiQuota')> | null = null;
const loadAiQuota = () => (quotaModPromise ??= import('../lib/aiQuota'));

const AI_COOLDOWN_MS = 15_000;
const AI_JOB_MAX_AGE_MS = 30 * 60 * 1000;

export interface AiControllerDeps {
  readonly state: AppContext['state'];
  render: () => void;
  toast: AppContext['toast'];
  queueSync: () => void;
  /** Cargador inyectable del módulo de IA (útil para tests sin `vi.resetModules()`). */
  loadAi?: () => Promise<typeof import('../lib/ai')>;
}

export interface AiController {
  runAi: () => Promise<void>;
  retryAi: () => Promise<void>;
  dismissAi: () => Promise<void>;
  resumeAiJob: () => Promise<void>;
  refreshQuota: () => Promise<void>;
  resetResumeFlag: () => void;
}

const createAiJobId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `ai-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

/** Crea el controlador de generación, reanudación y cola de errores del Coach IA. */
export function createAiController(deps: AiControllerDeps): AiController {
  const loadAi = deps.loadAi ?? (() => import('../lib/ai'));
  let lastAiAt = 0;
  let aiResumeAttempted = false;
  let aiLocked = false;

  async function runAiJob(job: AiJob, alreadyLocked = false): Promise<void> {
    const S = deps.state;
    if (!alreadyLocked && (S.demoMode || aiLocked || S.busy)) return;
    aiLocked = true;
    S.busy = 'ai';
    const startedAt = Date.now();
    const running: AiJob = {
      ...job,
      status: 'running',
      attempts: job.attempts + 1,
      startedAt,
      updatedAt: startedAt,
      error: undefined,
    };
    try {
      try {
        await saveAiJob(running);
      } catch (e) {
        deps.toast(t('ai.errSaveJob', { error: humanizeError(e) }));
        return;
      }
      S.aiJob = running;
      deps.render();
      const expectedUid = S.user?.uid;
      if (S.user?.emailVerified) {
        try {
          const { consumeAiQuota } = await loadAiQuota();
          const res = await consumeAiQuota(S.user.uid);
          S.aiQuota = res.quota;
          if (!res.allowed) {
            try {
              await clearAiJob();
            } catch {
              /* si falla limpiar el job, se conserva */
            }
            S.aiJob = undefined;
            deps.toast(t('ai.errQuotaReached', { limit: res.quota.limit }));
            return;
          }
        } catch (e) {
          deps.toast(t('ai.errReserveQuota', { error: humanizeError(e) }));
          return;
        }
      }
      const { generateAnalysisFromPayload } = await loadAi();
      const result = await generateAnalysisFromPayload(running.payload, running.tone);
      if (S.demoMode || S.user?.uid !== expectedUid) {
        S.aiJob = undefined;
        try {
          if (!S.demoMode) await clearAiJob();
        } catch {
          /* ignora fallo al limpiar job tras cambio de sesión */
        }
        return;
      }
      const nextSettings = sanitizeSettings({ ...S.settings, ai: result });
      await saveSettings(nextSettings);
      S.settings = nextSettings;
      S.aiTab = 0;
      markSettingsDirty();
      try {
        await clearAiJob();
      } catch (e) {
        if (import.meta.env.DEV) console.warn('[ai] could not clear completed job', { error: (e as Error).name });
      }
      S.aiJob = undefined;
      deps.queueSync();
      trackEvent('ai_report_generated', { tone: running.tone });
      deps.toast(t('ai.toastGenerated'));
    } catch (e) {
      const message = humanizeError(e, t('ai.errGenerateFallback'));
      const failed: AiJob = { ...running, status: 'error', error: message, updatedAt: Date.now() };
      try {
        await saveAiJob(failed);
        S.aiJob = failed;
      } catch (persistError) {
        deps.toast(t('ai.errSaveFailedJob', { error: message, persistError: humanizeError(persistError) }));
      }
      deps.toast(t('ai.errToast', { error: message }));
    } finally {
      aiLocked = false;
      S.busy = undefined;
      deps.render();
    }
  }

  async function resumeAiJob(): Promise<void> {
    if (aiResumeAttempted || deps.state.demoMode || !deps.state.user?.emailVerified || aiLocked || deps.state.busy) return;
    aiResumeAttempted = true;
    const job = await loadAiJob();
    if (!job || deps.state.demoMode || !deps.state.user?.emailVerified || aiLocked || deps.state.busy) return;
    const age = Date.now() - job.updatedAt;
    if (job.status === 'completed') {
      await clearAiJob();
      return;
    }
    if (age > AI_JOB_MAX_AGE_MS && (job.status === 'pending' || job.status === 'running')) {
      const expired: AiJob = { ...job, status: 'error', error: t('ai.errExpired'), updatedAt: Date.now() };
      await saveAiJob(expired);
      deps.state.aiJob = expired;
      deps.render();
      return;
    }
    if (job.status === 'error' || job.attempts >= 2) {
      const failed = job.status === 'error'
        ? job
        : { ...job, status: 'error' as const, error: t('ai.errInterrupted'), updatedAt: Date.now() };
      if (failed !== job) await saveAiJob(failed);
      deps.state.aiJob = failed;
      deps.render();
      return;
    }
    if (!(await hasAvailableQuota(deps.state.user.uid))) return;
    lastAiAt = Date.now();
    await runAiJob(job);
  }

  async function hasAvailableQuota(uid: string): Promise<boolean> {
    try {
      const { fetchAiQuota } = await loadAiQuota();
      const quota = await fetchAiQuota(uid);
      deps.state.aiQuota = quota;
      deps.render();
      if (quota.remaining <= 0) {
        deps.toast(t('ai.errQuotaReached', { limit: quota.limit }));
        return false;
      }
      return true;
    } catch (e) {
      deps.toast(t('ai.errCheckQuota', { error: humanizeError(e) }));
      return false;
    }
  }

  const refreshQuota = async (): Promise<void> => {
    const user = deps.state.user;
    if (deps.state.demoMode || !user?.emailVerified) return;
    try {
      const { fetchAiQuota } = await loadAiQuota();
      deps.state.aiQuota = await fetchAiQuota(user.uid);
      deps.render();
    } catch {
      /* sin conexión o fallo temporal: se comprobará al generar */
    }
  };

  async function launchLockedJob(
    errPrefix: string,
    prepare: (now: number) => Promise<{ job: AiJob; rollback?: () => Promise<void> } | null>,
  ): Promise<void> {
    const S = deps.state;
    if (aiLocked || S.busy || !S.user?.emailVerified) return;
    aiLocked = true;
    S.busy = 'ai';
    deps.render();
    let handedOff = false;
    try {
      const now = Date.now();
      const prepared = await prepare(now);
      if (!prepared) return;
      if (!(await hasAvailableQuota(S.user.uid))) {
        await prepared.rollback?.();
        return;
      }
      lastAiAt = now;
      handedOff = true;
      await runAiJob(prepared.job, true);
    } catch (e) {
      if (!handedOff) {
        deps.toast(`${errPrefix}: ${humanizeError(e)}`);
      }
    } finally {
      if (!handedOff) {
        aiLocked = false;
        S.busy = undefined;
        deps.render();
      }
    }
  }

  const runAi = async (): Promise<void> => {
    const S = deps.state;
    if (S.demoMode) {
      deps.toast(t('ai.errDemo'));
      return;
    }
    if (!S.user) {
      deps.toast(t('ai.errSignIn'));
      return;
    }
    if (!S.user.emailVerified) {
      deps.toast(t('ai.errVerify'));
      return;
    }
    const waitSec = Math.ceil((AI_COOLDOWN_MS - (Date.now() - lastAiAt)) / 1000);
    if (waitSec > 0) {
      deps.toast(t('ai.errCooldown', { sec: waitSec }));
      return;
    }
    await launchLockedJob(t('ai.errStartPrefix'), async (now) => {
      const { buildPayload } = await loadAi();
      const job: AiJob = {
        id: createAiJobId(),
        status: 'pending',
        tone: S.settings.aiTone === 'simple' ? 'simple' : 'technical',
        payload: buildPayload(S.analysis, S.measures, S.settings, S.cardio, S.wellbeing),
        createdAt: now,
        updatedAt: now,
        attempts: 0,
      };
      await saveAiJob(job);
      S.aiJob = job;
      return {
        job,
        rollback: async () => {
          try {
            await clearAiJob();
          } catch {
            /* si falla limpiar el job pendiente, se mantiene */
          }
          S.aiJob = undefined;
        },
      };
    });
  };

  const retryAi = async (): Promise<void> => {
    const S = deps.state;
    if (S.demoMode || !S.user?.emailVerified) return;
    await launchLockedJob(t('ai.errRetryPrefix'), async (now) => {
      const job = S.aiJob ?? await loadAiJob();
      if (job?.status !== 'error') return null;
      const resetJob: AiJob = {
        ...job,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        attempts: 0,
        error: undefined,
        startedAt: undefined,
        finishedAt: undefined,
      };
      await saveAiJob(resetJob);
      S.aiJob = resetJob;
      return {
        job: resetJob,
        rollback: async () => {
          try {
            await saveAiJob(job);
            S.aiJob = job;
          } catch {
            /* se conserva el job recuperable */
          }
        },
      };
    });
  };

  const dismissAi = async (): Promise<void> => {
    const S = deps.state;
    if (aiLocked || S.busy) return;
    try {
      if (!S.demoMode) await clearAiJob();
      S.aiJob = undefined;
      deps.render();
    } catch (e) {
      deps.toast(t('ai.errDismiss', { error: humanizeError(e) }));
    }
  };

  return {
    runAi,
    retryAi,
    dismissAi,
    resumeAiJob,
    refreshQuota,
    resetResumeFlag: () => { aiResumeAttempted = false; },
  };
}
