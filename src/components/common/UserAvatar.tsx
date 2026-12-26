import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';
import { AVATAR_CHANGE_EVENT, readCustomAvatar } from '../../ui/avatarStorage';

export interface UserAvatarProps {
  /** Identificador del usuario para resolver su avatar local personalizado. */
  uid?: string;
  /** Nombre visible del usuario (usado en alt y como inicial de respaldo). */
  displayName?: string | null;
  /** Correo del usuario como respaldo para la inicial. */
  email?: string | null;
  /** URL de foto provista por el proveedor de autenticación (p. ej. Google). */
  photoURL?: string | null;
  /** Clases de tamaño y tipografía del círculo (por defecto h-11 w-11 text-sm). */
  sizeClass?: string;
  /** Tono visual del respaldo con inicial cuando no hay foto disponible. */
  tone?: 'accent' | 'amber';
  /** Notifica si la foto remota del proveedor falló al cargar. */
  onImgErrorChange?: (failed: boolean) => void;
}

/**
 * Avatar circular de usuario: prioriza foto local personalizada, luego photoURL de Google
 * y finalmente la inicial del nombre/correo si no hay imagen o falla la carga.
 */
export function UserAvatar({
  uid,
  displayName,
  email,
  photoURL,
  sizeClass = 'h-11 w-11 text-sm',
  tone = 'accent',
  onImgErrorChange,
}: UserAvatarProps) {
  const [customSrc, setCustomSrc] = useState<string | null>(() => (uid ? readCustomAvatar(uid) : null));
  const [googleFailed, setGoogleFailed] = useState(false);

  useEffect(() => {
    setCustomSrc(uid ? readCustomAvatar(uid) : null);
    setGoogleFailed(false);
    onImgErrorChange?.(false);
  }, [uid, photoURL]);

  useEffect(() => {
    if (!uid || typeof window === 'undefined') return;
    const handleAvatarChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid?: string }>).detail;
      if (!detail?.uid || detail.uid === uid) {
        setCustomSrc(readCustomAvatar(uid));
      }
    };
    window.addEventListener(AVATAR_CHANGE_EVENT, handleAvatarChange);
    return () => window.removeEventListener(AVATAR_CHANGE_EVENT, handleAvatarChange);
  }, [uid]);

  const activeSrc = customSrc || (!googleFailed ? photoURL : null) || null;
  const label = displayName || email || t('common.user');
  const initial = label.slice(0, 1).toUpperCase();

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={t('ui.avatarAlt', { name: label })}
        referrerPolicy="no-referrer"
        class={`shrink-0 rounded-full object-cover border border-white/10 ${sizeClass}`}
        onError={() => {
          if (customSrc) {
            setCustomSrc(null);
            return;
          }
          setGoogleFailed(true);
          onImgErrorChange?.(true);
        }}
      />
    );
  }

  if (tone === 'amber') {
    return (
      <div
        class={`flex shrink-0 items-center justify-center rounded-full bg-amberGold/20 border border-amberGold/40 font-extrabold text-amber-300 ${sizeClass}`}
        aria-hidden="true"
      >
        {initial}
      </div>
    );
  }

  return (
    <div
      class={`flex shrink-0 items-center justify-center rounded-full bg-electricBlue font-extrabold shadow-sm ${sizeClass}`}
      style={{ color: 'rgb(var(--c-accent-fg))' }}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}
