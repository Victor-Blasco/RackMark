const STORAGE_PREFIX = 'rackmark.avatar.';
export const AVATAR_CHANGE_EVENT = 'rackmark-avatar-change';

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`;
}

function isSafeImageDataUrl(value: string): boolean {
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(value);
}

/**
 * Lee la foto de perfil personalizada guardada localmente para un usuario.
 */
export function readCustomAvatar(uid: string): string | null {
  if (!uid || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw || !isSafeImageDataUrl(raw)) return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * Guarda una foto de perfil personalizada (data URL) en almacenamiento local.
 */
export function saveCustomAvatar(uid: string, dataUrl: string): void {
  if (!uid || !isSafeImageDataUrl(dataUrl) || typeof localStorage === 'undefined') {
    throw new Error('Formato de imagen no compatible.');
  }
  localStorage.setItem(storageKey(uid), dataUrl);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AVATAR_CHANGE_EVENT, { detail: { uid } }));
  }
}

/**
 * Elimina la foto de perfil personalizada guardada localmente para un usuario.
 */
export function clearCustomAvatar(uid: string): void {
  if (!uid || typeof localStorage === 'undefined') return;
  localStorage.removeItem(storageKey(uid));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AVATAR_CHANGE_EVENT, { detail: { uid } }));
  }
}

/**
 * Recorta en cuadrado y comprime una imagen subida a un data URL ligero (~160px).
 */
export function compressAvatarFile(file: File, maxSizePx = 160): Promise<string> {
  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Selecciona un archivo de imagen válido.'));
  }
  if (file.size > 10 * 1024 * 1024) {
    return Promise.reject(new Error('La imagen supera el límite de 10 MB.'));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) throw new Error('No se pudo leer la dimensión de la imagen.');

        const side = Math.min(w, h);
        const sx = Math.floor((w - side) / 2);
        const sy = Math.floor((h - side) / 2);

        const canvas = document.createElement('canvas');
        canvas.width = maxSizePx;
        canvas.height = maxSizePx;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No se pudo inicializar el lienzo de imagen.');

        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSizePx, maxSizePx);
        let dataUrl = canvas.toDataURL('image/webp', 0.82);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (!isSafeImageDataUrl(dataUrl)) {
          throw new Error('No se pudo procesar la imagen seleccionada.');
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('No se pudo procesar la imagen.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo cargar la imagen seleccionada.'));
    };

    img.src = objectUrl;
  });
}
