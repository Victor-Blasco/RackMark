import { useState } from 'preact/hooks';
import { useScrollFade } from '../../hooks/useScrollFade';
import { t } from '../../i18n';
import { buildAiReportViewModel } from '../../store/homeSelectors';
import type { AiTone } from '../../types';
import { fmtDate, type State } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { CopyButton } from '../common/CopyButton';
import { Icon } from '../common/Icon';
import { AiToneToggle } from '../common/StatusBadge';
import { AiJobStatusBanner } from './AiJobStatusBanner';
import { AiReportBody } from './AiReportBody';

export { AiJobStatusBanner };

const AI_DISCLAIMER_KEY = 'rackmark_ai_disclaimer_seen';

function hasSeenAiDisclaimer(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(AI_DISCLAIMER_KEY) === '1';
  } catch {
    return false;
  }
}

function markAiDisclaimerSeen(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AI_DISCLAIMER_KEY, '1');
  } catch {
    /* almacenamiento opcional en navegación privada */
  }
}

interface AiCoachPanelProps {
  /** Estado global con informe guardado y trabajo activo. */
  state: State;
  /** Tono técnico seleccionado para la próxima generación. */
  tone: AiTone;
  /** Cambia entre modo sencillo y técnico. */
  onToneChange?: (tone: AiTone) => void;
  /** Cambia la pestaña activa dentro del informe IA. */
  onSelectTab?: (idx: number) => void;
  /** Dispara una nueva generación o actualización del análisis. */
  onGenerate?: () => void;
  /** Reintenta la generación fallida. */
  onRetry?: () => void;
  /** Descarta el error del trabajo IA. */
  onDismiss?: () => void;
  /** Inicia sesión con Google para habilitar la generación IA. */
  onCloudLogin?: () => void;
}

/** Panel de informe del Coach IA con pestañas por área o llamada inicial a generar. */
export function AiCoachPanel({
  state, tone, onToneChange = () => {}, onSelectTab = () => {}, onGenerate = () => {}, onRetry, onDismiss, onCloudLogin = () => {},
}: AiCoachPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(() => !hasSeenAiDisclaimer());
  const vm = buildAiReportViewModel(state);

  const handleFirstGenerate = () => {
    if (showDisclaimer) {
      markAiDisclaimerSeen();
      setShowDisclaimer(false);
    }
    onGenerate();
  };
  const tabsRef = useScrollFade([vm?.steps.length ?? 0, expanded]);
  const quota = state.user?.emailVerified ? state.aiQuota : undefined;
  const quotaExhausted = Boolean(quota && quota.remaining <= 0);
  const isGenerating =
    state.busy === 'ai' || state.aiJob?.status === 'pending' || state.aiJob?.status === 'running';

  if (!vm) {
    return (
      <section id="ai-report" aria-label={t('home.aiAria')} class="rounded-2xl border border-borderDark bg-cardDark p-4 sm:p-5 space-y-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-extrabold text-white">{t('home.aiTitle')}</h2>
            <p class="text-xs text-gray-400">
              {t('home.aiSubtitle')}{quota ? ` · ${t('home.aiQuotaToday', { used: quota.used, limit: quota.limit })}` : ''}
            </p>
          </div>
          <AiToneToggle tone={tone} onChange={onToneChange} />
        </div>
        <AiJobStatusBanner job={state.aiJob} onRetry={onRetry} onDismiss={onDismiss} />
        {isGenerating && (
          <div aria-hidden="true" class="space-y-3 pt-1">
            <div class="flex gap-1.5">
              <span class="h-8 w-24 rounded-xl bg-white/10 animate-pulse motion-reduce:animate-none" />
              <span class="h-8 w-20 rounded-xl bg-white/10 animate-pulse motion-reduce:animate-none" />
              <span class="h-8 w-24 rounded-xl bg-white/10 animate-pulse motion-reduce:animate-none" />
            </div>
            <div class="space-y-2 rounded-xl border border-white/10 p-3">
              <div class="h-3.5 w-2/3 rounded bg-white/10 animate-pulse motion-reduce:animate-none" />
              <div class="h-3 w-full rounded bg-white/10 animate-pulse motion-reduce:animate-none" />
              <div class="h-3 w-5/6 rounded bg-white/10 animate-pulse motion-reduce:animate-none" />
            </div>
          </div>
        )}
        {!state.user ? (
          <button type="button" class="btn btn-accent w-full text-xs sm:text-sm" disabled={state.syncing} onClick={onCloudLogin}>
            <Icon name="login" className="h-3.5 w-3.5" /> {t('home.aiSignInCta')}
          </button>
        ) : (
          <>
            <button type="button" class="btn btn-accent w-full text-xs sm:text-sm" disabled={isGenerating || quotaExhausted} onClick={handleFirstGenerate}>
              <Icon name="chart" className="h-3.5 w-3.5" />{' '}
              {quotaExhausted ? t('home.aiQuotaLimit', { used: quota!.used, limit: quota!.limit }) : isGenerating ? t('home.aiAnalyzing') : t('home.aiGenerateCta')}
            </button>
            {showDisclaimer && !isGenerating && (
              <p class="text-[11px] text-gray-400 text-center leading-relaxed">
                {t('home.aiDisclaimer')}
              </p>
            )}
          </>
        )}
      </section>
    );
  }

  const { ai, steps, activeIdx, current, activeTone, reportTone, toneChanged, coverage, limitedData } = vm;
  const sections = ai.overview?.sections ?? [];
  const hasWarning = sections.some((s) => s.verdict === 'warning');
  const allGood = sections.length > 0 && sections.every((s) => s.verdict === 'good');
  const statusToneCls = hasWarning ? 'text-amber-200' : allGood ? 'text-emerald-300' : 'text-white';
  const detailsOpen = expanded || isGenerating;
  const headline = ai.overview?.overallStatus || ai.summary || t('home.aiSummaryReady');
  const buildCopyText = () => {
    const lines = [`${t('home.aiTitle')} (${fmtDate(ai.date)})`, headline];
    for (const s of sections) {
      if (s.title || s.text) lines.push(`\n${s.title ? `${s.title}: ` : ''}${s.text ?? ''}`.trimEnd());
    }
    return lines.join('\n');
  };
  const tabPanelAttrs = steps.length > 1
    ? { id: 'ai-tabpanel', role: 'tabpanel', 'aria-labelledby': `ai-tab-${activeIdx}` }
    : undefined;

  const handleTabKeyDown = (e: KeyboardEvent, idx: number) => {
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % steps.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + steps.length) % steps.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = steps.length - 1;
    else return;
    e.preventDefault();
    onSelectTab(next);
    const tabs = (e.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs?.[next]?.focus();
  };

  return (
    <section id="ai-report" aria-label={t('home.aiAria')} class="rounded-2xl border border-borderDark bg-cardDark p-4 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-base sm:text-lg font-extrabold text-white">{t('home.aiTitle')}</h2>
          <p class="text-xs text-gray-400">
            {t('home.aiUpdated', { date: fmtDate(ai.date), mode: reportTone === 'simple' ? t('home.aiModeSimple') : t('home.aiModeTechnical') })}
            {toneChanged && <span class="text-amberGold">{t('home.aiModeChanged')}</span>}
          </p>
          <p class="mt-0.5 text-[11px] text-gray-400 tabular-nums">
            {coverage.join(' · ')}{quota ? ` · ${t('home.aiQuotaToday', { used: quota.used, limit: quota.limit })}` : ''}
          </p>
          {limitedData && <p class="mt-1 text-xs text-amber-200">{t('home.aiLimited')}</p>}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <AiToneToggle tone={activeTone} onChange={onToneChange} />
          <CopyButton getText={buildCopyText} ariaLabel={t('home.aiCopyAria')} />
          <button
            type="button"
            class={`btn-sm ${toneChanged && !quotaExhausted ? 'border-amberGold/60 bg-amberGold/15 text-amber-200 hover:bg-amberGold/25' : ''}`}
            disabled={isGenerating || quotaExhausted}
            onClick={onGenerate}
          >
            <Icon name="refresh" className="h-3.5 w-3.5" />{' '}
            {quotaExhausted ? t('home.aiQuotaLimit', { used: quota!.used, limit: quota!.limit }) : isGenerating ? t('home.aiAnalyzing') : t('home.aiUpdate')}
          </button>
        </div>
      </div>

      <AiJobStatusBanner job={state.aiJob} hasExistingReport onRetry={onRetry} onDismiss={onDismiss} />

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        {!detailsOpen ? (
          <p class={`min-w-0 flex-1 text-sm font-semibold ${statusToneCls}`}>{headline}</p>
        ) : (
          <span class="text-xs font-semibold text-gray-400">{t('home.aiDetailsLabel')}</span>
        )}
        <button
          type="button"
          aria-expanded={detailsOpen ? 'true' : 'false'}
          aria-controls="ai-report-details"
          class="btn-sm min-h-[44px] sm:min-h-[34px] shrink-0"
          onClick={() => setExpanded((v) => !v)}
        >
          <span>{detailsOpen ? t('home.aiHideDetails') : t('home.aiShowDetails')}</span>
          <Icon name={detailsOpen ? 'caretUp' : 'caretDown'} className="h-3.5 w-3.5" />
        </button>
      </div>

      <Collapsible open={detailsOpen} keepMounted>
        <div id="ai-report-details" class="space-y-4 pt-1">
          {steps.length > 1 && (
            <div ref={tabsRef} role="tablist" aria-label={t('home.aiTabsAria')} class="flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar scroll-fade-auto gap-1.5 pb-0.5">
              {steps.map((st, idx) => (
                <button
                  key={`${idx}-${st.label}`}
                  id={`ai-tab-${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIdx ? 'true' : 'false'}
                  aria-controls="ai-tabpanel"
                  tabIndex={idx === activeIdx ? 0 : -1}
                  class={`tab shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-xs sm:text-sm inline-flex items-center gap-2 ${idx === activeIdx ? 'tab-on' : ''}`}
                  onClick={() => onSelectTab(idx)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <span class={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />
                  <span>{st.label}</span>
                </button>
              ))}
            </div>
          )}

          <AiReportBody current={current} statusToneCls={statusToneCls} tabPanelAttrs={tabPanelAttrs} />
        </div>
      </Collapsible>
    </section>
  );
}
