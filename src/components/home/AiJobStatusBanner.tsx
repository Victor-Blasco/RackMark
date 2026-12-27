import { t } from '../../i18n';
import type { AiJob } from '../../types';
import { Icon } from '../common/Icon';

interface AiJobStatusBannerProps {
  /** Estado persistente del trabajo en curso o con error del Coach IA. */
  job?: AiJob;
  /** Indica si ya hay un informe anterior visible debajo mientras se actualiza. */
  hasExistingReport?: boolean;
  /** Reintenta la generación tras un fallo. */
  onRetry?: () => void;
  /** Descarta el aviso de error. */
  onDismiss?: () => void;
}

/** Banner de progreso o error durante la generación del informe de Coach IA. */
export function AiJobStatusBanner({ job, hasExistingReport = false, onRetry, onDismiss }: AiJobStatusBannerProps) {
  if (!job || job.status === 'completed') return null;
  if (job.status === 'error') {
    return (
      <div role="alert" class="space-y-2 rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2.5 text-sm">
        <p class="font-semibold text-danger">{t('home.aiJobErrTitle')}</p>
        <p class="text-gray-300">{job.error ?? t('home.aiJobErrFallback')}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-sm min-h-[44px] sm:min-h-[36px]" onClick={onRetry}>
            <Icon name="refresh" className="h-3.5 w-3.5" /> {t('home.aiRetry')}
          </button>
          <button type="button" class="btn-sm min-h-[44px] sm:min-h-[36px]" onClick={onDismiss}>
            {t('home.aiDismiss')}
          </button>
        </div>
      </div>
    );
  }
  const statusText = hasExistingReport
    ? t('home.aiJobUpdating')
    : job.attempts > 1
      ? t('home.aiJobRetrying')
      : t('home.aiJobRunning');
  return (
    <div role="status" aria-live="polite" class="space-y-2 rounded-xl border border-electricBlue/30 bg-electricBlue/10 px-3 py-2.5 text-sm text-accent-text">
      <p>{statusText}</p>
      {hasExistingReport && (
        <div aria-hidden="true" class="h-1.5 w-full overflow-hidden rounded-full bg-subtle-hover">
          <div class="h-full w-2/3 rounded-full bg-electricBlue/50 animate-pulse motion-reduce:animate-none" />
        </div>
      )}
    </div>
  );
}
