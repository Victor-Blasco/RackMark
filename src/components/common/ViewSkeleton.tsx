import { t } from '../../i18n';

interface ViewSkeletonProps {
  /** Pestaña destino para elegir la silueta más fiel (analítica o lista). */
  tab: string;
}

const NON_ANALYTICS_TABS = new Set([
  'home',
  'workout',
  'log',
  'plan',
  'phases',
  'calc',
  'data',
  'settings',
]);

const BAR_HEIGHTS = ['h-[38%]', 'h-[62%]', 'h-[50%]', 'h-[82%]', 'h-[68%]', 'h-[92%]'];

/**
 * Placeholder estructural sobrio mientras se descarga el chunk lazy de una vista.
 * Reserva altura aproximada para evitar saltos bruscos de layout (CLS).
 */
export function ViewSkeleton({ tab }: ViewSkeletonProps) {
  const isAnalytics =
    tab === 'body' ||
    tab === 'volume' ||
    tab === 'adherence' ||
    !NON_ANALYTICS_TABS.has(tab);

  return (
    <>
      <p class="sr-only" role="status">{t('ui.loadingView')}</p>
      <div aria-busy="true" aria-hidden="true" class="space-y-6">
        <div class="space-y-2">
          <div class="skeleton-fill h-6 w-40 rounded-lg" />
          <div class="skeleton-fill h-3.5 w-64 max-w-full rounded" />
        </div>

        {isAnalytics ? (
          <>
            <div class="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} class="space-y-2 py-2">
                  <div class="skeleton-fill h-3 w-16 rounded" />
                  <div class="skeleton-fill h-6 w-20 rounded-md" />
                </div>
              ))}
            </div>
            <div class="chart-box flex items-end gap-3 border-y border-white/10 px-4 pb-6 pt-4">
              {BAR_HEIGHTS.map((h, i) => (
                <div key={i} class={`skeleton-fill flex-1 rounded-t-md ${h}`} />
              ))}
            </div>
            <div class="divide-y divide-white/10 border-b border-white/10">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} class="flex items-center justify-between gap-4 py-3">
                  <div class="skeleton-fill h-4 w-32 rounded" />
                  <div class="skeleton-fill h-4 w-16 rounded" />
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div class="flex flex-wrap gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} class="skeleton-fill h-9 w-24 rounded-xl" />
              ))}
            </div>
            <div class="divide-y divide-white/10 border-y border-white/10">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} class="flex items-center justify-between gap-4 py-3.5">
                  <div class="space-y-1.5 min-w-0 flex-1">
                    <div class="skeleton-fill h-4 w-44 max-w-full rounded" />
                    <div class="skeleton-fill h-3 w-28 rounded" />
                  </div>
                  <div class="skeleton-fill h-8 w-16 shrink-0 rounded-lg" />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
