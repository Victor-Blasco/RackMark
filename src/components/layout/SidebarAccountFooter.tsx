import { t } from '../../i18n';
import { syncStatusInfo } from '../../store/navigation';
import type { State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { UserAvatar } from '../common/UserAvatar';

interface SidebarAccountFooterProps {
  /** Estado global con usuario, estado de auth y sincronización. */
  state: State;
  /** Indica si existen cambios locales pendientes de subir. */
  unsynced: boolean;
  /** Abre la vista de cuenta y ajustes. */
  onOpenSettings: () => void;
  /** Dispara el inicio de sesión con Google. */
  onCloudLogin: () => void;
}

/**
 * Pie de la barra lateral con estado de cuenta, botón de acceso y estado de sincronización.
 */
export function SidebarAccountFooter({ state, unsynced, onOpenSettings, onCloudLogin }: SidebarAccountFooterProps) {
  const st = syncStatusInfo(state, unsynced);

  return (
    <div class="mt-auto space-y-2 border-t border-borderDark/80 p-3">
      {state.user ? (
        <button
          type="button"
          aria-current={state.tab === 'settings' ? 'page' : undefined}
          class={`flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors ${state.tab === 'settings' ? 'border-electricBlue/40 bg-electricBlue/15' : 'border-line bg-gray-900/60 hover:border-line-strong'}`}
          onClick={onOpenSettings}
        >
          <UserAvatar
            uid={state.user.uid}
            displayName={state.user.displayName}
            email={state.user.email}
            photoURL={state.user.photoURL}
            sizeClass="h-8 w-8 text-xs"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-bold text-ink">{state.user.displayName ?? t('common.user')}</p>
            <p class={`truncate text-[10px] ${st.cls}`}>{st.text}</p>
          </div>
          <Icon name="gear" className="h-4 w-4 text-gray-400" />
        </button>
      ) : (
        <>
          {!state.authReady && (
            <div aria-hidden="true" class="skeleton-fill h-[34px] w-full rounded-xl" />
          )}
          {state.authReady && (
            <button
              type="button"
              disabled={state.syncing}
              class="flex w-full items-center gap-2.5 rounded-xl border border-electricBlue/35 bg-electricBlue/10 px-3 py-2 text-xs font-semibold text-accent-text transition-colors hover:bg-electricBlue/20 active:scale-[0.98] motion-reduce:transform-none"
              onClick={onCloudLogin}
            >
              <Icon name="login" className="h-4 w-4" />
              <span class="flex-1 text-left">{t('nav.signIn')}</span>
            </button>
          )}
          <button
            type="button"
            aria-current={state.tab === 'settings' ? 'page' : undefined}
            class={`nav-item ${state.tab === 'settings' ? 'nav-item-on' : ''}`}
            onClick={onOpenSettings}
          >
            <Icon name="gear" className="h-4 w-4" />
            <span class="min-w-0 flex-1 text-left">
              <span class="block">{t('nav.settings')}</span>
              <span class={`block truncate text-[10px] font-normal ${st.cls}`}>{st.text}</span>
            </span>
          </button>
        </>
      )}
    </div>
  );
}
