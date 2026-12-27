import { t, type TranslationKey } from '../i18n';

/** Tipos de ejercicio de Samsung Health (`exercise_type`) mapeados a claves i18n. */
const CARDIO_TYPE_KEYS: Record<number, TranslationKey> = {
  1001: 'cardio.walk',
  1002: 'cardio.run',
  4004: 'cardio.soccer',
  11007: 'cardio.cycling',
  13001: 'cardio.hiking',
  14001: 'cardio.swimming',
  15005: 'cardio.treadmill',
  15006: 'cardio.elliptical',
};

/** Tipos de ejercicio de cardio seleccionables manualmente en el modal. */
export const MANUAL_CARDIO_TYPES = [1002, 15005, 1001, 11007, 15006, 14001, 13001, 4004, 0] as const;

/** Nombre legible del tipo de cardio de Samsung Health; `Cardio` si el código no está catalogado. */
export function cardioTypeLabel(type: number): string {
  return t(CARDIO_TYPE_KEYS[type] ?? 'cardio.other');
}

/** Opciones de tipo de cardio localizadas para `<ListboxSelect />`. */
export function getCardioTypeOptions(): { id: string; label: string }[] {
  return MANUAL_CARDIO_TYPES.map((code) => ({
    id: String(code),
    label: cardioTypeLabel(code),
  }));
}
