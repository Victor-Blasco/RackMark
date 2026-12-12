/** Tipos de ejercicio de Samsung Health (`exercise_type`) con nombre en español. */
const CARDIO_TYPE_NAMES: Record<number, string> = {
  1001: 'Caminar',
  1002: 'Correr',
  4004: 'Fútbol',
  11007: 'Ciclismo',
  13001: 'Senderismo',
  14001: 'Natación',
  15005: 'Cinta de correr',
  15006: 'Elíptica',
};

/** Nombre legible del tipo de cardio de Samsung Health; `Cardio` si el código no está catalogado. */
export function cardioTypeLabel(type: number): string {
  return CARDIO_TYPE_NAMES[type] ?? 'Cardio';
}
