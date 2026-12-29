import { t } from '../../i18n';
import type { ToastAction, ToastItem } from '../../store/types';
import { Icon } from './Icon';

interface ToastBannerProps {
  /** Lista de notificaciones activas apiladas. */
  toasts?: ToastItem[];
  /** Mensaje breve mostrado al usuario (retrocompatibilidad si no se pasa `toasts`). */
  message?: string;
  /** Botón de acción opcional (p. ej. `Deshacer`). */
  action?: ToastAction;
  /** Descarta manualmente el toast indicado. */
  onDismiss?: (id: number) => void;
  /** Pausa el autocierre mientras el usuario enfoca o señala un toast con acción. */
  onPause?: (id: number) => void;
  /** Reanuda el autocierre cuando el foco o puntero salen del toast. */
  onResume?: (id: number) => void;
}

/**
 * Aviso flotante no intrusivo en la esquina inferior para confirmaciones y alertas apilables.
 */
export function ToastBanner({ toasts, message, action, onDismiss, onPause, onResume }: ToastBannerProps) {
  const items: ToastItem[] = toasts?.length
    ? toasts
    : message
      ? [{ id: 0, message, action }]
      : [];
  if (!items.length) return null;

  return (
    <div
      role="region"
      aria-label={t('ui.notificationsAria')}
      aria-live="polite"
      class="pointer-events-none fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-md flex-col-reverse gap-2 lg:bottom-6 lg:left-64"
    >
      {items.map((item) => {
        const hasAction = Boolean(item.action);
        return (
          <div
            key={item.id}
            class="toast-in pointer-events-auto flex items-center justify-between gap-2 rounded-xl border border-electricBlue/40 bg-gray-900 p-3 text-sm text-gray-100 shadow-xl"
            onFocusIn={hasAction && onPause ? () => onPause(item.id) : undefined}
            onFocusOut={hasAction && onResume ? (e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onResume(item.id);
            } : undefined}
            onPointerEnter={hasAction && onPause ? () => onPause(item.id) : undefined}
            onPointerLeave={hasAction && onResume ? () => onResume(item.id) : undefined}
          >
            <span class="min-w-0 flex-1">{item.message}</span>
            {item.action && (
              <button
                type="button"
                class="min-h-[44px] sm:min-h-[34px] shrink-0 rounded-lg border border-electricBlue/50 bg-electricBlue/20 px-3 text-xs font-bold text-accent-text hover:bg-electricBlue/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={item.action.onAction}
              >
                {item.action.label}
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                aria-label={t('ui.dismissToastAria')}
                class="flex min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-subtle-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onDismiss(item.id)}
              >
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface SwUpdateBannerProps {
  /** Indica si hay una nueva versión del Service Worker lista para activar. */
  visible: boolean;
  /** Desplaza el banner hacia arriba cuando hay toasts visibles para evitar solapamiento. */
  hasActiveToasts?: boolean;
  /** Cierra el aviso hasta la próxima recarga. */
  onDismiss: () => void;
  /** Recarga la aplicación aplicando el nuevo Service Worker. */
  onReload: () => void;
}

/**
 * Banner flotante que informa cuando hay una actualización PWA disponible.
 */
export function SwUpdateBanner({ visible, hasActiveToasts = false, onDismiss, onReload }: SwUpdateBannerProps) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      class={`toast-in fixed inset-x-3 z-40 mx-auto flex max-w-md flex-wrap items-center justify-between gap-2 rounded-xl border border-electricBlue/50 bg-floatDark p-3 text-sm text-gray-100 shadow-2xl lg:left-64 ${hasActiveToasts ? 'bottom-36 lg:bottom-24' : 'bottom-20 lg:bottom-6'}`}
    >
      <span class="font-medium text-gray-200">{t('ui.updateAvailable')}</span>
      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          class="min-h-[44px] sm:min-h-[36px] rounded-lg px-2.5 text-xs font-semibold text-gray-300 hover:bg-subtle-hover hover:text-ink"
          onClick={onDismiss}
        >
          {t('ui.later')}
        </button>
        <button
          type="button"
          class="min-h-[44px] sm:min-h-[36px] rounded-lg bg-electricBlue px-3 text-xs font-bold text-accent-fg hover:bg-accent-hover"
          onClick={onReload}
        >
          {t('ui.updateNow')}
        </button>
      </div>
    </div>
  );
}
