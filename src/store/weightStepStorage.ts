import { norm } from '../lib/seed';

export const WEIGHT_STEPS = [1, 2, 2.5, 5] as const;
export const DEFAULT_WEIGHT_STEP = 2.5;

const STORAGE_KEY = 'gymapp_weight_steps';

function readMap(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

/**
 * Devuelve el salto de peso recordado para un ejercicio en este dispositivo (`2.5` por defecto).
 *
 * @param exName - Nombre del ejercicio (se normaliza antes de buscar).
 * @returns Incremento válido perteneciente a `WEIGHT_STEPS`.
 */
export function getExerciseWeightStep(exName: string): number {
  const key = norm(exName);
  if (!key) return DEFAULT_WEIGHT_STEP;
  const val = readMap()[key];
  return typeof val === 'number' && (WEIGHT_STEPS as readonly number[]).includes(val)
    ? val
    : DEFAULT_WEIGHT_STEP;
}

/**
 * Avanza al siguiente incremento (`1 → 2 → 2,5 → 5 → 1`) y lo persiste localmente para el ejercicio.
 *
 * @param exName - Nombre del ejercicio.
 * @returns Nuevo incremento activo en kg.
 */
export function cycleExerciseWeightStep(exName: string): number {
  const key = norm(exName);
  const current = getExerciseWeightStep(exName);
  const idx = (WEIGHT_STEPS as readonly number[]).indexOf(current);
  const next = WEIGHT_STEPS[(idx + 1) % WEIGHT_STEPS.length];
  if (key) {
    const map = readMap();
    if (next === DEFAULT_WEIGHT_STEP) delete map[key];
    else map[key] = next;
    writeMap(map);
  }
  return next;
}
