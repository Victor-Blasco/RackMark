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
        deps.toast(`No se pudo guardar el estado del informe: ${humanizeError(e)}`);
        return;
      }
      S.aiJob = running;
      deps.render();
      const expectedUid = S.user?.uid;
      const { generateAnalysisFromPayload } = await import('../lib/ai');
      const result = await generateAnalysisFromPayload(running.payload, running.tone);
      if (S.demoMode || S.user?.uid !== expectedUid) return;
      const nextSettings = sanitizeSettings({ ...S.settings, ai: result });
      await saveSettings(nextSettings);
      S.settings = nextSettings;
      S.aiTab = 0;
      markSettingsDirty();
      if (S.user?.emailVerified) {
        try {
          const { consumeAiQuota } = await loadAiQuota();
          const res = await consumeAiQuota(S.user.uid);
          S.aiQuota = res.quota;
        } catch (e) {
          if (import.meta.env.DEV) console.warn('[ai] could not record quota usage', { error: (e as Error).name });
        }
      }
      try {
        await clearAiJob();
      } catch (e) {
        if (import.meta.env.DEV) console.warn('[ai] could not clear completed job', { error: (e as Error).name });
      }
      S.aiJob = undefined;
      deps.queueSync();
      trackEvent('ai_report_generated', { tone: running.tone });
      deps.toast('Análisis generado.');
    } catch (e) {
      const message = humanizeError(e, 'No se pudo generar el análisis.');
      const failed: AiJob = { ...running, status: 'error', error: message, updatedAt: Date.now() };
      try {
        await saveAiJob(failed);
        S.aiJob = failed;
      } catch (persistError) {
        deps.toast(`Error de IA: ${message}. Además, no se pudo guardar el estado del error: ${humanizeError(persistError)}`);
      }
      deps.toast(`Error de IA: ${message}`);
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
      const expired: AiJob = { ...job, status: 'error', error: 'La generación caducó. Puedes reintentarlo.', updatedAt: Date.now() };
      await saveAiJob(expired);
      deps.state.aiJob = expired;
      deps.render();
      return;
    }
    if (job.status === 'error' || job.attempts >= 2) {
      const failed = job.status === 'error'
        ? job
        : { ...job, status: 'error' as const, error: 'La generación se interrumpió tras varios intentos. Pulsa reintentar.', updatedAt: Date.now() };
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
        deps.toast(`Has alcanzado el límite de ${quota.limit} informes de IA por hoy. Mañana se restablecerá tu cupo.`);
        return false;
      }
      return true;
    } catch (e) {
      deps.toast(`No se pudo comprobar tu cupo diario de IA: ${humanizeError(e)}`);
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

  const runAi = async (): Promise<void> => {
    const S = deps.state;
    if (S.demoMode) {
      deps.toast('El Coach IA requiere una cuenta verificada (sal del modo demo).');
      return;
    }
    if (!S.user) {
      deps.toast('Inicia sesión para generar análisis con IA.');
      return;
    }
    if (!S.user.emailVerified) {
      deps.toast('Verifica tu correo electrónico en Ajustes para usar el Coach IA.');
      return;
    }
    const waitSec = Math.ceil((AI_COOLDOWN_MS - (Date.now() - lastAiAt)) / 1000);
    if (waitSec > 0) {
      deps.toast(`Espera ${waitSec}s antes de generar otro análisis.`);
      return;
    }
    if (aiLocked || S.busy) return;
    aiLocked = true;
    S.busy = 'ai';
    deps.render();
    let handedOff = false;
    try {
      const { buildPayload } = await import('../lib/ai');
      const now = Date.now();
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
      if (!(await hasAvailableQuota(S.user.uid))) {
        try {
          await clearAiJob();
        } catch {
          /* si falla limpiar el job pendiente, se mantiene */
        }
        S.aiJob = undefined;
        return;
      }
      lastAiAt = now;
      handedOff = true;
      await runAiJob(job, true);
    } catch (e) {
      if (!handedOff) {
        deps.toast(`No se pudo iniciar el informe IA: ${humanizeError(e)}`);
      }
    } finally {
      if (!handedOff) {
        aiLocked = false;
        S.busy = undefined;
        deps.render();
      }
    }
  };

  const retryAi = async (): Promise<void> => {
    const S = deps.state;
    if (S.demoMode || aiLocked || S.busy || !S.user?.emailVerified) return;
    aiLocked = true;
    S.busy = 'ai';
    deps.render();
    let handedOff = false;
    try {
      const job = S.aiJob ?? await loadAiJob();
      if (job?.status !== 'error') return;
      const now = Date.now();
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
      if (!(await hasAvailableQuota(S.user.uid))) {
        try {
          await saveAiJob(job);
          S.aiJob = job;
        } catch {
          /* se conserva el job recuperable */
        }
        return;
      }
      lastAiAt = now;
      handedOff = true;
      await runAiJob(resetJob, true);
    } catch (e) {
      if (!handedOff) {
        deps.toast(`No se pudo reintentar el informe IA: ${humanizeError(e)}`);
      }
    } finally {
      if (!handedOff) {
        aiLocked = false;
        S.busy = undefined;
        deps.render();
      }
    }
  };

  const dismissAi = async (): Promise<void> => {
    const S = deps.state;
    if (aiLocked || S.busy) return;
    try {
      if (!S.demoMode) await clearAiJob();
      S.aiJob = undefined;
      deps.render();
    } catch (e) {
      deps.toast(`No se pudo descartar el estado del informe: ${humanizeError(e)}`);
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
