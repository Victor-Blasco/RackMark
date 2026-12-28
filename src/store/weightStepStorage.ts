import { norm, UNSAFE_KEYS } from '../lib/seed';
import { DEFAULT_WEIGHT_STEP, WEIGHT_STEPS, type Settings } from '../types';

export { DEFAULT_WEIGHT_STEP, WEIGHT_STEPS };

const STORAGE_KEY = 'gymapp_weight_steps';

/** Comprueba si un valor numérico pertenece a los incrementos de peso permitidos. */
export function isValidWeightStep(v: unknown): v is (typeof WEIGHT_STEPS)[number] {
  return typeof v === 'number' && (WEIGHT_STEPS as readonly number[]).includes(v);
}

/** Lee el mapa local de incrementos de peso válidos desde `localStorage`. */
export function readLocalWeightSteps(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const nk = norm(k.slice(0, 80));
      if (!nk || UNSAFE_KEYS.has(nk) || !isValidWeightStep(v)) continue;
      clean[nk] = v;
    }
    return clean;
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
 * Devuelve un nuevo mapa `weightSteps` para `Settings` actualizando el salto de un ejercicio.
 * Si `prev` es `undefined`, parte de `localStorage` para migrar los incrementos ya guardados en el dispositivo.
 */
export function mergeExerciseWeightStep(
  prev: Record<string, number> | undefined,
  exName: string,
  step: number,
): Record<string, number> | undefined {
  const key = norm(exName);
  if (!key || UNSAFE_KEYS.has(key) || !isValidWeightStep(step)) return prev;
  const next = prev === undefined ? readLocalWeightSteps() : { ...prev };
  if (step === DEFAULT_WEIGHT_STEP) delete next[key];
  else next[key] = step;
  return Object.keys(next).length ? next : undefined;
}

/**
 * Devuelve el salto de peso recordado para un ejercicio (`2.5` por defecto),
 * priorizando `settings.weightSteps` con fallback a `localStorage` para migración/compatibilidad.
 */
export function getExerciseWeightStep(
  exName: string,
  settings?: Pick<Settings, 'weightSteps'>,
): number {
  const key = norm(exName);
  if (!key) return DEFAULT_WEIGHT_STEP;
  if (settings?.weightSteps) {
    const val = settings.weightSteps[key];
    return isValidWeightStep(val) ? val : DEFAULT_WEIGHT_STEP;
  }
  const val = readLocalWeightSteps()[key];
  return isValidWeightStep(val) ? val : DEFAULT_WEIGHT_STEP;
}

/**
 * Calcula el siguiente incremento de peso (`1 → 2 → 2,5 → 5 → 1`) sin efectos secundarios.
 */
export function nextExerciseWeightStep(
  exName: string,
  settings?: Pick<Settings, 'weightSteps'>,
): number {
  const current = getExerciseWeightStep(exName, settings);
  const idx = (WEIGHT_STEPS as readonly number[]).indexOf(current);
  return WEIGHT_STEPS[(idx + 1) % WEIGHT_STEPS.length];
}

/**
 * Avanza al siguiente incremento (`1 → 2 → 2,5 → 5 → 1`) y lo persiste localmente para el ejercicio.
 */
export function cycleExerciseWeightStep(
  exName: string,
  settings?: Pick<Settings, 'weightSteps'>,
): number {
  const key = norm(exName);
  const next = nextExerciseWeightStep(exName, settings);
  if (key) {
    const map = readLocalWeightSteps();
    if (next === DEFAULT_WEIGHT_STEP) delete map[key];
    else map[key] = next;
    writeMap(map);
  }
  return next;
}
