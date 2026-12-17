import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AVATAR_CHANGE_EVENT,
  clearCustomAvatar,
  compressAvatarFile,
  readCustomAvatar,
  saveCustomAvatar,
} from '../../lib/avatarStorage';
import { humanizeError, type State } from '../../ui/shared';
import { Icon } from '../common/Icon';
import { UserAvatar } from '../common/UserAvatar';

interface AccountSyncSectionProps {
  /** Estado global con sesión Firebase, estado de cola y hora de última sincronización. */
  state: State;
  /** Indica si existen cambios locales pendientes de subir a la nube. */
  unsynced?: boolean;
  /** Abre el modal de acceso/registro. */
  onOpenAuth?: (mode?: 'login' | 'signup') => void;
  /** Reenvía el correo de verificación de la cuenta activa. */
  onResendVerification?: () => void;
  /** Comprueba si el usuario ya completó la verificación de su correo. */
  onCheckVerified?: () => void;
  /** Fuerza una sincronización inmediata con Cloud Firestore. */
  onSync: () => void;
  /** Cierra la sesión activa tras comprobar cambios locales pendientes. */
  onLogout: () => void;
  /** Elimina permanentemente la cuenta y sus datos tras confirmación. */
  onDeleteAccount?: () => void;
  /** Oculta el encabezado `<h2>` interno cuando el contenedor ya muestra título. */
  hideTitle?: boolean;
}

function resolveSyncStatusText(state: State, unsynced = false): string {
  if (state.syncing) return 'Sincronizando…';
  if (state.syncJob?.status === 'error') {
    const retry = state.syncJob.nextAttemptAt
      ? ` · reintento ${new Date(state.syncJob.nextAttemptAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
      : '';
    return `Pendiente: ${humanizeError(state.syncJob.error, 'error recuperable')}${retry}`;
  }
  if (state.syncJob?.status === 'pending' || unsynced) return 'Guardado localmente · pendiente de sincronizar';
  if (state.lastSync) {
    return `Última sincronización: ${new Date(state.lastSync).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return 'Conectado';
}

/**
 * Sección de estado de cuenta (Google o correo) y sincronización en la nube.
 */
export function AccountSyncSection({
  state,
  unsynced = false,
  onOpenAuth,
  onResendVerification,
  onCheckVerified,
  onSync,
  onLogout,
  onDeleteAccount,
  hideTitle = false,
}: AccountSyncSectionProps) {
  const [hasCustomAvatar, setHasCustomAvatar] = useState<boolean>(() =>
    state.user?.uid ? Boolean(readCustomAvatar(state.user.uid)) : false,
  );
  const [googlePhotoFailed, setGooglePhotoFailed] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncStatus = resolveSyncStatusText(state, unsynced);
  const openLogin = () => onOpenAuth?.('login');

  useEffect(() => {
    const uid = state.user?.uid;
    setHasCustomAvatar(uid ? Boolean(readCustomAvatar(uid)) : false);
    setGooglePhotoFailed(false);
    setAvatarError(null);
    if (!uid || typeof window === 'undefined') return;
    const onAvatarChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid?: string }>).detail;
      if (!detail?.uid || detail.uid === uid) {
        setHasCustomAvatar(Boolean(readCustomAvatar(uid)));
      }
    };
    window.addEventListener(AVATAR_CHANGE_EVENT, onAvatarChange);
    return () => window.removeEventListener(AVATAR_CHANGE_EVENT, onAvatarChange);
  }, [state.user?.uid, state.user?.photoURL]);

  const handleAvatarSelect = async (ev: Event) => {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !state.user?.uid) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      const dataUrl = await compressAvatarFile(file);
      saveCustomAvatar(state.user.uid, dataUrl);
      setHasCustomAvatar(true);
    } catch (err) {
      setAvatarError(humanizeError(err, 'No se pudo guardar la foto de perfil.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleClearAvatar = () => {
    if (!state.user?.uid) return;
    clearCustomAvatar(state.user.uid);
    setHasCustomAvatar(false);
    setAvatarError(null);
  };

  if (!state.user) {
    return (
      <div class="flex flex-col justify-between gap-4">
        <div class="space-y-1.5">
          {!hideTitle && <h2 class="font-bold text-white">Cuenta y sincronización</h2>}
          <p class="text-xs text-gray-400 leading-relaxed">
            Inicia sesión con Google o con tu correo para sincronizar entrenamientos, medidas, sueño/FC y preferencias entre dispositivos, además de activar los informes de IA.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-primary min-h-[44px]" disabled={state.syncing} onClick={openLogin}>
            <Icon name="login" className="h-4 w-4" /> Iniciar sesión
          </button>
          <button type="button" class="btn min-h-[44px]" disabled={state.syncing} onClick={() => onOpenAuth?.('signup')}>
            Crear cuenta
          </button>
        </div>
      </div>
    );
  }

  const dangerZone = (
    <div class="rounded-2xl border border-coralRed/30 p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="font-bold text-coralRed">Zona de peligro</p>
          <p class="text-xs text-gray-300 mt-0.5">Borra tu cuenta y todos tus datos en la nube de forma permanente.</p>
        </div>
        <button type="button" class="btn btn-danger" disabled={state.syncing} onClick={onDeleteAccount}>
          <Icon name="trash" className="h-4 w-4" /> Eliminar cuenta
        </button>
      </div>
    </div>
  );

  const canEditAvatar = !state.user.photoURL || googlePhotoFailed || hasCustomAvatar;
  const avatarActions = (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        class="sr-only"
        aria-label="Seleccionar foto de perfil"
        onChange={handleAvatarSelect}
      />
      {canEditAvatar && (
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="btn-sm min-h-[44px] sm:min-h-[34px]"
            disabled={avatarBusy || state.syncing}
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon name="edit" className="h-3.5 w-3.5" />
            {avatarBusy ? 'Procesando…' : hasCustomAvatar ? 'Cambiar foto' : 'Subir foto'}
          </button>
          {hasCustomAvatar && (
            <button
              type="button"
              class="btn-sm min-h-[44px] sm:min-h-[34px] text-gray-300"
              disabled={avatarBusy || state.syncing}
              onClick={handleClearAvatar}
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
              Quitar foto
            </button>
          )}
        </div>
      )}
      {avatarError && <p class="mt-1 text-xs text-rose-300">{avatarError}</p>}
    </>
  );

  if (!state.user.emailVerified) {
    return (
      <div class="space-y-4">
        <div class="flex items-start gap-3">
          <UserAvatar
            uid={state.user.uid}
            displayName={state.user.displayName}
            email={state.user.email}
            photoURL={state.user.photoURL}
            tone="amber"
            onImgErrorChange={setGooglePhotoFailed}
          />
          <div class="min-w-0 flex-1">
            {!hideTitle && <h2 class="font-bold text-white">Cuenta y sincronización</h2>}
            <p class="text-sm text-gray-200 truncate mt-0.5">{state.user.displayName ?? 'Cuenta por correo'}</p>
            <p class="text-xs text-gray-400 truncate">{state.user.email ?? ''}</p>
            <p class="text-xs mt-1 text-amberGold">Correo pendiente de verificar</p>
            {avatarActions}
          </div>
        </div>
        <p class="rounded-xl border border-amberGold/30 bg-amberGold/10 px-3 py-2.5 text-xs text-amber-200 leading-relaxed">
          Revisa tu bandeja de entrada y abre el enlace de verificación para activar la sincronización en la nube y el Coach IA.
        </p>
        <div class="flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
          <button type="button" class="btn-primary min-h-[44px]" disabled={state.syncing} onClick={onCheckVerified}>
            Ya lo verifiqué
          </button>
          <button type="button" class="btn min-h-[44px]" disabled={state.syncing} onClick={onResendVerification}>
            Reenviar correo
          </button>
          <button type="button" class="btn min-h-[44px]" disabled={state.syncing} onClick={onLogout}>
            Cerrar sesión
          </button>
        </div>
        {dangerZone}
      </div>
    );
  }

  return (
    <div class="space-y-4">
      <div class="flex items-start gap-3">
        <UserAvatar
          uid={state.user.uid}
          displayName={state.user.displayName}
          email={state.user.email}
          photoURL={state.user.photoURL}
          tone="accent"
          onImgErrorChange={setGooglePhotoFailed}
        />
        <div class="min-w-0 flex-1">
          {!hideTitle && <h2 class="font-bold text-white">Cuenta y sincronización</h2>}
          <p class="text-sm text-gray-200 truncate mt-0.5">{state.user.displayName ?? 'Cuenta por correo'}</p>
          <p class="text-xs text-gray-400 truncate">{state.user.email ?? ''}</p>
          <p class={`text-xs mt-1 ${state.syncJob?.status === 'error' ? 'text-rose-300' : 'text-emerald-400'}`}>{syncStatus}</p>
          {avatarActions}
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
        <button type="button" class="btn min-h-[44px]" disabled={state.syncing} onClick={onSync}>
          <span key={state.syncing ? 'syncing' : 'idle'} class="state-swap-in inline-flex items-center gap-1.5">
            <Icon name="refresh" className={`h-4 w-4 ${state.syncing ? 'animate-spin motion-reduce:animate-none' : ''}`} />
            {state.syncing ? 'Sincronizando…' : 'Sincronizar ahora'}
          </span>
        </button>
        <button type="button" class="btn min-h-[44px]" disabled={state.syncing} onClick={onLogout}>Cerrar sesión</button>
      </div>
      {dangerZone}
    </div>
  );
}
