import type { ExerciseTrait, LoadType, MuscleMap, Settings } from '../types';

export const DRAFT_STORAGE_KEY = 'gymapp_log_draft';
export const LIVE_WORKOUT_STORAGE_KEY = 'gymapp_live_workout';
export const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
export const LEGACY_ROUTINE_COLORS: ReadonlySet<string> = new Set(['#F43F5E', '#EC4899']);
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const HEX_COLOR_SHORT_RE = /^#[0-9a-fA-F]{3}$/;

/** Normaliza un color hex (`#rgb`, `rgb`, `#rrggbb`, `rrggbb`) a `#RRGGBB` en mayúsculas. */
export function normalizeHexColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (HEX_COLOR_RE.test(withHash)) return withHash.toUpperCase();
  if (HEX_COLOR_SHORT_RE.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return undefined;
}

export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Normaliza una lista de días semanales (`0 = lunes .. 6 = domingo`), únicos y ordenados. */
export function normalizeWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(
    raw
      .filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6),
  )].sort((a, b) => a - b).slice(0, 7);
}

/** Aplica un cambio parcial sobre `settings.exerciseTraits[norm(exName)]` sin mutar el mapa previo. */
export function mergeExerciseTrait(
  traits: Record<string, ExerciseTrait> | undefined,
  exName: string,
  patch: Partial<ExerciseTrait>,
): Record<string, ExerciseTrait> | undefined {
  const key = norm(exName);
  if (!key) return traits;
  const prev = traits ?? {};
  const nextEntry: ExerciseTrait = { ...(prev[key] ?? {}), ...patch };
  return { ...prev, [key]: nextEntry };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Comprueba que `s` sea una fecha real de calendario en formato `YYYY-MM-DD`. */
export function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !ISO_DATE_RE.test(s)) return false;
  const ts = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) === s;
}

/** Devuelve la fecha local en formato `YYYY-MM-DD` sin sesgo UTC. */
export function todayIso(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parsea texto decimal admitiendo coma o punto español (`"72,5"` -> `72.5`). */
export function parseDecimal(raw: string): number | undefined {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return undefined;
  const n = parseFloat(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/** Devuelve la fecha local `YYYY-MM-DD` correspondiente a hace `days` días. */
export function daysAgoIso(days: number, now = Date.now()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return todayIso(d);
}

/** Calcula los días naturales inclusivos entre dos fechas ISO `YYYY-MM-DD` (`>= 1`). */
export function diffIsoDays(from: string, to: string): number {
  const diff = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;
  return Number.isFinite(diff) && diff > 0 ? diff : 1;
}

/** Tipos predefinidos de fuerza de Samsung Health (EXERCISE_TYPE 10004–10027) para importaciones ZIP. */
export const BUILTIN_REF_NAMES: Record<string, string> = {
  'type:10004': 'Flexiones',
  'type:10005': 'Dominadas',
  'type:10006': 'Abdominales (sit-ups)',
  'type:10011': 'Press de banca',
  'type:10012': 'Sentadilla',
  'type:10013': 'Zancadas',
  'type:10014': 'Prensa de piernas',
  'type:10015': 'Extensiones de piernas',
  'type:10016': 'Curl de piernas sentado',
  'type:10017': 'Extensiones lumbares',
  'type:10018': 'Jalones al pecho',
  'type:10019': 'Peso muerto',
  'type:10020': 'Press de hombros',
  'type:10021': 'Elevaciones frontales',
  'type:10022': 'Elevaciones laterales',
  'type:10023': 'Abdominales (crunches)',
  'type:10024': 'Elevaciones de piernas',
  'type:10025': 'Plancha',
  'type:10026': 'Curl de bíceps',
  'type:10027': 'Extensiones de tríceps',
};

const M = (p: string, ...s: string[]): MuscleMap => ({ p, s });

/** Catálogo predeterminado de 60 ejercicios típicos de gimnasio con mapeo muscular. */
const CATALOG_ENTRIES: [string, MuscleMap][] = [
  // Pecho (9)
  ['Press de banca', M('Pecho', 'Tríceps', 'Hombros')],
  ['Press inclinado con mancuernas', M('Pecho', 'Hombros', 'Tríceps')],
  ['Press plano con mancuernas', M('Pecho', 'Tríceps', 'Hombros')],
  ['Press inclinado en multipower', M('Pecho', 'Hombros', 'Tríceps')],
  ['Press en máquina', M('Pecho', 'Tríceps', 'Hombros')],
  ['Aperturas en máquina', M('Pecho')],
  ['Cruce de poleas', M('Pecho')],
  ['Fondos en paralelas', M('Pecho', 'Tríceps', 'Hombros')],
  ['Flexiones', M('Pecho', 'Tríceps', 'Hombros')],
  // Espalda (10)
  ['Dominadas', M('Espalda', 'Bíceps')],
  ['Jalón al pecho', M('Espalda', 'Bíceps')],
  ['Jalón unilateral', M('Espalda', 'Bíceps')],
  ['Remo con barra', M('Espalda', 'Bíceps', 'Isquios')],
  ['Remo en polea baja', M('Espalda', 'Bíceps')],
  ['Remo en máquina', M('Espalda', 'Bíceps')],
  ['Remo con mancuerna', M('Espalda', 'Bíceps')],
  ['Remo en T', M('Espalda', 'Bíceps')],
  ['Pullover en polea', M('Espalda', 'Pecho')],
  ['Extensión lumbar', M('Espalda', 'Glúteo', 'Isquios')],
  // Hombros (7)
  ['Press militar', M('Hombros', 'Tríceps')],
  ['Press de hombros con mancuernas', M('Hombros', 'Tríceps')],
  ['Press de hombros en máquina', M('Hombros', 'Tríceps')],
  ['Elevaciones laterales con mancuernas', M('Hombros')],
  ['Elevaciones laterales en polea', M('Hombros')],
  ['Pájaros en máquina', M('Hombros', 'Espalda')],
  ['Face pull', M('Hombros', 'Espalda')],
  // Bíceps (6)
  ['Curl de bíceps con barra', M('Bíceps')],
  ['Curl con mancuernas', M('Bíceps')],
  ['Curl martillo', M('Bíceps')],
  ['Curl predicador', M('Bíceps')],
  ['Curl en banco inclinado', M('Bíceps')],
  ['Curl en polea', M('Bíceps')],
  // Tríceps (5)
  ['Extensión de tríceps en polea', M('Tríceps')],
  ['Extensión de tríceps con cuerda', M('Tríceps')],
  ['Extensión de tríceps sobre la cabeza', M('Tríceps')],
  ['Press francés', M('Tríceps')],
  ['Fondos en máquina', M('Tríceps', 'Pecho')],
  // Cuádriceps (7)
  ['Sentadilla', M('Cuádriceps', 'Glúteo', 'Aductores')],
  ['Sentadilla hack', M('Cuádriceps', 'Glúteo')],
  ['Sentadilla en multipower', M('Cuádriceps', 'Glúteo')],
  ['Prensa de piernas', M('Cuádriceps', 'Glúteo')],
  ['Extensión de cuádriceps', M('Cuádriceps')],
  ['Sentadilla búlgara', M('Cuádriceps', 'Glúteo')],
  ['Zancadas', M('Cuádriceps', 'Glúteo')],
  // Isquios (5)
  ['Peso muerto convencional', M('Isquios', 'Espalda', 'Glúteo')],
  ['Peso muerto rumano', M('Isquios', 'Glúteo', 'Espalda')],
  ['Peso muerto sumo', M('Isquios', 'Glúteo', 'Cuádriceps', 'Aductores')],
  ['Curl femoral sentado', M('Isquios')],
  ['Curl femoral tumbado', M('Isquios')],
  // Glúteo (3)
  ['Hip thrust', M('Glúteo', 'Isquios')],
  ['Patada de glúteo en polea', M('Glúteo')],
  ['Abductores en máquina', M('Glúteo')],
  // Aductores (1)
  ['Aductores en máquina', M('Aductores')],
  // Gemelos (2)
  ['Elevación de gemelos de pie', M('Gemelos')],
  ['Elevación de gemelos sentado', M('Gemelos')],
  // Abdomen (5)
  ['Crunch en polea', M('Abdomen')],
  ['Crunch en máquina', M('Abdomen')],
  ['Elevación de piernas colgado', M('Abdomen')],
  ['Plancha', M('Abdomen')],
  ['Rueda abdominal', M('Abdomen')],
];

/** Respaldo invisible de músculos para nombres históricos / Samsung Health (no aparece en el catálogo). */
const LEGACY_MUSCLE_ENTRIES: [string, MuscleMap][] = [
  ['Press horizontal en máquina', M('Pecho', 'Tríceps', 'Hombros')],
  ['Press de banca inclinado con mancuernas', M('Pecho', 'Hombros', 'Tríceps')],
  ['Press De Banca Plano Con Mancuernas', M('Pecho', 'Tríceps', 'Hombros')],
  ['Press En Máquina De Discos', M('Pecho', 'Tríceps', 'Hombros')],
  ['Press Kaz', M('Pecho', 'Tríceps', 'Hombros')],
  ['Aperturas En Polea', M('Pecho')],
  ['Fondos', M('Pecho', 'Tríceps', 'Hombros')],
  ['Press de hombros', M('Hombros', 'Tríceps')],
  ['Elevaciones frontales', M('Hombros')],
  ['Elevaciones laterales', M('Hombros')],
  ['Peck-deck Inverso', M('Hombros', 'Espalda')],
  ['Extensiones de tríceps con barra', M('Tríceps')],
  ['Extensiones de tríceps unilateral', M('Tríceps')],
  ['Extensiones de tríceps', M('Tríceps')],
  ['Jalones al pecho', M('Espalda', 'Bíceps')],
  ['Dominadas Con Lastre', M('Espalda', 'Bíceps')],
  ['Extensiones lumbares', M('Espalda', 'Glúteo', 'Isquios')],
  ['Remo Bajo Unilateral', M('Espalda', 'Bíceps')],
  ['Remo Unilateral', M('Espalda', 'Bíceps')],
  ['Pull Over', M('Espalda', 'Pecho')],
  ['Curl de bíceps predicador', M('Bíceps')],
  ['Curl de bíceps Martillo', M('Bíceps')],
  ['Curl de bíceps Bayesian', M('Bíceps')],
  ['Curl de bíceps en banco inclinado', M('Bíceps')],
  ['Curl de bíceps', M('Bíceps')],
  ['Sentadilla Pendular', M('Cuádriceps', 'Glúteo')],
  ['Extensiones de piernas', M('Cuádriceps')],
  ['Curl de piernas sentado', M('Isquios')],
  ['Curl Femoral De Pie', M('Isquios')],
  ['RDL', M('Isquios', 'Glúteo', 'Espalda')],
  ['Peso muerto', M('Isquios', 'Espalda', 'Glúteo')],
  ['Aductores', M('Aductores')],
  ['Adductores', M('Aductores')],
  ['Abductores', M('Glúteo')],
  ['Sóleo Sentado', M('Gemelos')],
  ['Elevaciones de gemelos', M('Gemelos')],
  ['Abdominales En Máquina', M('Abdomen')],
  ['Abdominales (sit-ups)', M('Abdomen')],
  ['Abdominales (crunches)', M('Abdomen')],
  ['Elevaciones de piernas', M('Abdomen')],
];

/** Traducción estándar al inglés de los 60 ejercicios del catálogo predeterminado. */
export const CATALOG_EXERCISE_EN: Record<string, string> = {
  // Pecho (9)
  'Press de banca': 'Bench press',
  'Press inclinado con mancuernas': 'Incline dumbbell press',
  'Press plano con mancuernas': 'Flat dumbbell press',
  'Press inclinado en multipower': 'Incline Smith machine press',
  'Press en máquina': 'Chest press machine',
  'Aperturas en máquina': 'Pec deck fly',
  'Cruce de poleas': 'Cable crossover',
  'Fondos en paralelas': 'Parallel bar dips',
  Flexiones: 'Push-ups',
  // Espalda (10)
  Dominadas: 'Pull-ups',
  'Jalón al pecho': 'Lat pulldown',
  'Jalón unilateral': 'Single-arm lat pulldown',
  'Remo con barra': 'Barbell row',
  'Remo en polea baja': 'Seated cable row',
  'Remo en máquina': 'Machine row',
  'Remo con mancuerna': 'Dumbbell row',
  'Remo en T': 'T-bar row',
  'Pullover en polea': 'Cable pullover',
  'Extensión lumbar': 'Back extension',
  // Hombros (7)
  'Press militar': 'Overhead press',
  'Press de hombros con mancuernas': 'Dumbbell shoulder press',
  'Press de hombros en máquina': 'Machine shoulder press',
  'Elevaciones laterales con mancuernas': 'Dumbbell lateral raise',
  'Elevaciones laterales en polea': 'Cable lateral raise',
  'Pájaros en máquina': 'Rear delt fly',
  'Face pull': 'Face pull',
  // Bíceps (6)
  'Curl de bíceps con barra': 'Barbell biceps curl',
  'Curl con mancuernas': 'Dumbbell curl',
  'Curl martillo': 'Hammer curl',
  'Curl predicador': 'Preacher curl',
  'Curl en banco inclinado': 'Incline dumbbell curl',
  'Curl en polea': 'Cable curl',
  // Tríceps (5)
  'Extensión de tríceps en polea': 'Cable triceps pushdown',
  'Extensión de tríceps con cuerda': 'Rope triceps pushdown',
  'Extensión de tríceps sobre la cabeza': 'Overhead triceps extension',
  'Press francés': 'Skull crusher',
  'Fondos en máquina': 'Dip machine',
  // Cuádriceps (7)
  Sentadilla: 'Squat',
  'Sentadilla hack': 'Hack squat',
  'Sentadilla en multipower': 'Smith machine squat',
  'Prensa de piernas': 'Leg press',
  'Extensión de cuádriceps': 'Leg extension',
  'Sentadilla búlgara': 'Bulgarian split squat',
  Zancadas: 'Lunges',
  // Isquios (5)
  'Peso muerto convencional': 'Conventional deadlift',
  'Peso muerto rumano': 'Romanian deadlift',
  'Peso muerto sumo': 'Sumo deadlift',
  'Curl femoral sentado': 'Seated leg curl',
  'Curl femoral tumbado': 'Lying leg curl',
  // Glúteo (3)
  'Hip thrust': 'Hip thrust',
  'Patada de glúteo en polea': 'Cable glute kickback',
  'Abductores en máquina': 'Hip abductor machine',
  // Aductores (1)
  'Aductores en máquina': 'Hip adductor machine',
  // Gemelos (2)
  'Elevación de gemelos de pie': 'Standing calf raise',
  'Elevación de gemelos sentado': 'Seated calf raise',
  // Abdomen (5)
  'Crunch en polea': 'Cable crunch',
  'Crunch en máquina': 'Ab crunch machine',
  'Elevación de piernas colgado': 'Hanging leg raise',
  Plancha: 'Plank',
  'Rueda abdominal': 'Ab wheel rollout',
};

export const CATALOG_EXERCISES: string[] = CATALOG_ENTRIES.map(([name]) => name);

export const CATALOG_EXERCISES_EN: string[] = CATALOG_ENTRIES.map(([name]) => CATALOG_EXERCISE_EN[name] ?? name);

/** Devuelve el catálogo de 60 ejercicios en el idioma indicado. */
export function getCatalogExercises(locale: 'es' | 'en' = 'es'): string[] {
  return locale === 'en' ? CATALOG_EXERCISES_EN : CATALOG_EXERCISES;
}

export const CATALOG_NORM_SET: ReadonlySet<string> = new Set([
  ...CATALOG_EXERCISES.map((n) => norm(n)),
  ...CATALOG_EXERCISES_EN.map((n) => norm(n)),
]);

/** Músculo principal (1 serie) y secundarios (0,5 series). Clave = nombre normalizado (ES y EN). */
export const DEFAULT_MUSCLES: Record<string, MuscleMap> = {
  ...Object.fromEntries(LEGACY_MUSCLE_ENTRIES.map(([name, m]) => [norm(name), m])),
  ...Object.fromEntries(CATALOG_ENTRIES.map(([name, m]) => [norm(name), m])),
  ...Object.fromEntries(CATALOG_ENTRIES.map(([name, m]) => [norm(CATALOG_EXERCISE_EN[name] ?? name), m])),
};

export const MUSCLES = ['Pecho', 'Espalda', 'Hombros', 'Bíceps', 'Tríceps', 'Cuádriceps', 'Isquios', 'Glúteo', 'Aductores', 'Gemelos', 'Abdomen'];
export const MUSCLE_DAY: Record<string, 'Push' | 'Pull' | 'Leg' | null> = {
  Pecho: 'Push', Hombros: 'Push', Tríceps: 'Push', Espalda: 'Pull', Bíceps: 'Pull',
  Cuádriceps: 'Leg', Isquios: 'Leg', Glúteo: 'Leg', Aductores: 'Leg', Gemelos: 'Leg', Abdomen: null,
};

export const ROUTINE_COLORS = ['#A855F7', '#3B82F6', '#10B981', '#F59E0B', '#06B6D4', '#6366F1', '#14B8A6', '#84CC16'];
export const ROUTINE_COLOR_NAMES: Record<string, string> = {
  '#A855F7': 'Morado', '#3B82F6': 'Azul', '#10B981': 'Esmeralda', '#F59E0B': 'Ámbar',
  '#06B6D4': 'Cian', '#6366F1': 'Índigo', '#14B8A6': 'Turquesa', '#84CC16': 'Lima',
};

const PPL_ROUTINES: Settings['routines'] = {
  Push: [
    { name: 'Press de banca', sets: 3, reps: 8 },
    { name: 'Press inclinado con mancuernas', sets: 3, reps: 10 },
    { name: 'Aperturas en máquina', sets: 2, reps: 12 },
    { name: 'Press de hombros en máquina', sets: 2, reps: 10 },
    { name: 'Elevaciones laterales con mancuernas', sets: 3, reps: 12 },
    { name: 'Extensión de tríceps en polea', sets: 3, reps: 10 },
    { name: 'Crunch en máquina', sets: 3, reps: 12 },
  ],
  Pull: [
    { name: 'Jalón al pecho', sets: 3, reps: 10 },
    { name: 'Remo en polea baja', sets: 3, reps: 10 },
    { name: 'Remo en T', sets: 2, reps: 8 },
    { name: 'Pájaros en máquina', sets: 2, reps: 12 },
    { name: 'Curl predicador', sets: 3, reps: 10 },
    { name: 'Curl martillo', sets: 2, reps: 10 },
    { name: 'Crunch en polea', sets: 3, reps: 12 },
  ],
  Leg: [
    { name: 'Sentadilla hack', sets: 3, reps: 8 },
    { name: 'Peso muerto rumano', sets: 3, reps: 8 },
    { name: 'Extensión de cuádriceps', sets: 2, reps: 12 },
    { name: 'Curl femoral sentado', sets: 3, reps: 10 },
    { name: 'Aductores en máquina', sets: 2, reps: 12 },
    { name: 'Elevación de gemelos sentado', sets: 3, reps: 12 },
  ],
};

const PPL_META: NonNullable<Settings['routineMeta']> = {
  Push: { color: '#A855F7', sub: 'Empuje' },
  Pull: { color: '#3B82F6', sub: 'Tirón' },
  Leg: { color: '#10B981', sub: 'Pierna' },
};

export interface RoutineTemplate {
  label: string;
  desc: string;
  routines: Settings['routines'];
  meta: NonNullable<Settings['routineMeta']>;
}

export const ROUTINE_TEMPLATES: Record<string, RoutineTemplate> = {
  ppl: {
    label: 'Empuje / Tirón / Pierna (PPL)',
    desc: '3 días: Empuje, Tirón y Pierna',
    routines: structuredClone(PPL_ROUTINES),
    meta: structuredClone(PPL_META),
  },
  upperLower: {
    label: 'Torso / Pierna (4 días)',
    desc: 'Torso A, Pierna A, Torso B y Pierna B',
    routines: {
      'Torso A': [
        { name: 'Press de banca', sets: 3, reps: 8 },
        { name: 'Jalón al pecho', sets: 3, reps: 10 },
        { name: 'Press de hombros en máquina', sets: 2, reps: 10 },
        { name: 'Remo en polea baja', sets: 2, reps: 10 },
        { name: 'Curl predicador', sets: 2, reps: 12 },
        { name: 'Extensión de tríceps en polea', sets: 2, reps: 12 },
      ],
      'Pierna A': [
        { name: 'Sentadilla hack', sets: 3, reps: 8 },
        { name: 'Curl femoral sentado', sets: 3, reps: 10 },
        { name: 'Extensión de cuádriceps', sets: 2, reps: 12 },
        { name: 'Aductores en máquina', sets: 2, reps: 12 },
        { name: 'Elevación de gemelos sentado', sets: 3, reps: 12 },
      ],
      'Torso B': [
        { name: 'Press inclinado en multipower', sets: 3, reps: 10 },
        { name: 'Remo en T', sets: 3, reps: 8 },
        { name: 'Aperturas en máquina', sets: 2, reps: 12 },
        { name: 'Elevaciones laterales con mancuernas', sets: 3, reps: 12 },
        { name: 'Curl martillo', sets: 2, reps: 10 },
        { name: 'Extensión de tríceps sobre la cabeza', sets: 2, reps: 12 },
      ],
      'Pierna B': [
        { name: 'Peso muerto rumano', sets: 3, reps: 8 },
        { name: 'Prensa de piernas', sets: 3, reps: 10 },
        { name: 'Curl femoral tumbado', sets: 2, reps: 12 },
        { name: 'Hip thrust', sets: 2, reps: 10 },
        { name: 'Elevación de gemelos de pie', sets: 3, reps: 12 },
        { name: 'Crunch en máquina', sets: 3, reps: 12 },
      ],
    },
    meta: {
      'Torso A': { color: '#A855F7', sub: 'Fuerza' },
      'Pierna A': { color: '#10B981', sub: 'Cuádriceps' },
      'Torso B': { color: '#3B82F6', sub: 'Hipertrofia' },
      'Pierna B': { color: '#F59E0B', sub: 'Cadena post.' },
    },
  },
  fullBody: {
    label: 'Cuerpo completo (3 días)',
    desc: 'Cuerpo completo A, B y C',
    routines: {
      'Full Body A': [
        { name: 'Sentadilla', sets: 3, reps: 8 },
        { name: 'Press de banca', sets: 3, reps: 10 },
        { name: 'Jalón al pecho', sets: 3, reps: 10 },
        { name: 'Elevaciones laterales con mancuernas', sets: 3, reps: 12 },
        { name: 'Curl de bíceps con barra', sets: 2, reps: 12 },
      ],
      'Full Body B': [
        { name: 'Peso muerto rumano', sets: 3, reps: 8 },
        { name: 'Press inclinado con mancuernas', sets: 3, reps: 10 },
        { name: 'Remo en polea baja', sets: 3, reps: 10 },
        { name: 'Extensión de cuádriceps', sets: 2, reps: 12 },
        { name: 'Extensión de tríceps en polea', sets: 2, reps: 12 },
      ],
      'Full Body C': [
        { name: 'Prensa de piernas', sets: 3, reps: 10 },
        { name: 'Press militar', sets: 3, reps: 10 },
        { name: 'Remo en máquina', sets: 3, reps: 10 },
        { name: 'Curl femoral sentado', sets: 2, reps: 12 },
        { name: 'Crunch en polea', sets: 3, reps: 12 },
      ],
    },
    meta: {
      'Full Body A': { color: '#3B82F6', sub: 'Día 1' },
      'Full Body B': { color: '#10B981', sub: 'Día 2' },
      'Full Body C': { color: '#A855F7', sub: 'Día 3' },
    },
  },
  weider: {
    label: 'Por grupos musculares (4 días)',
    desc: 'Pecho/Tríceps, Espalda/Bíceps, Pierna, Hombro',
    routines: {
      'Pecho y Tríceps': [
        { name: 'Press de banca', sets: 3, reps: 8 },
        { name: 'Press inclinado con mancuernas', sets: 3, reps: 10 },
        { name: 'Aperturas en máquina', sets: 3, reps: 12 },
        { name: 'Extensión de tríceps en polea', sets: 3, reps: 10 },
        { name: 'Extensión de tríceps sobre la cabeza', sets: 2, reps: 12 },
      ],
      'Espalda y Bíceps': [
        { name: 'Jalón al pecho', sets: 3, reps: 10 },
        { name: 'Remo en polea baja', sets: 3, reps: 8 },
        { name: 'Remo en T', sets: 3, reps: 10 },
        { name: 'Curl predicador', sets: 3, reps: 10 },
        { name: 'Curl martillo', sets: 3, reps: 10 },
      ],
      Pierna: [
        { name: 'Sentadilla hack', sets: 3, reps: 8 },
        { name: 'Curl femoral sentado', sets: 3, reps: 10 },
        { name: 'Extensión de cuádriceps', sets: 3, reps: 12 },
        { name: 'Aductores en máquina', sets: 3, reps: 12 },
        { name: 'Elevación de gemelos sentado', sets: 3, reps: 12 },
      ],
      Hombro: [
        { name: 'Press de hombros con mancuernas', sets: 3, reps: 8 },
        { name: 'Elevaciones laterales con mancuernas', sets: 4, reps: 12 },
        { name: 'Pájaros en máquina', sets: 3, reps: 12 },
        { name: 'Crunch en máquina', sets: 3, reps: 12 },
      ],
    },
    meta: {
      'Pecho y Tríceps': { color: '#A855F7', sub: 'Empuje' },
      'Espalda y Bíceps': { color: '#3B82F6', sub: 'Tirón' },
      Pierna: { color: '#10B981', sub: 'Tren inf.' },
      Hombro: { color: '#F59E0B', sub: 'Deltoides' },
    },
  },
};

const TEMPLATE_EN_LABELS: Record<string, { label: string; desc: string }> = {
  ppl: { label: 'Push / Pull / Legs (PPL)', desc: '3 days: Push, Pull and Legs' },
  upperLower: { label: 'Upper / Lower (4 days)', desc: 'Upper A, Lower A, Upper B and Lower B' },
  fullBody: { label: 'Full Body (3 days)', desc: 'Full Body A, B and C' },
  weider: { label: 'Body-part split (4 days)', desc: 'Chest/Triceps, Back/Biceps, Legs, Shoulders' },
};

const TEMPLATE_EN_DAY_NAMES: Record<string, string> = {
  'Torso A': 'Upper A',
  'Pierna A': 'Lower A',
  'Torso B': 'Upper B',
  'Pierna B': 'Lower B',
  'Pecho y Tríceps': 'Chest & Triceps',
  'Espalda y Bíceps': 'Back & Biceps',
  Pierna: 'Legs',
  Hombro: 'Shoulders',
};

const TEMPLATE_EN_SUBS: Record<string, string> = {
  Empuje: 'Push',
  Tirón: 'Pull',
  Pierna: 'Legs',
  Fuerza: 'Strength',
  Cuádriceps: 'Quads',
  Hipertrofia: 'Hypertrophy',
  'Cadena post.': 'Post. chain',
  'Día 1': 'Day 1',
  'Día 2': 'Day 2',
  'Día 3': 'Day 3',
  'Tren inf.': 'Lower body',
  Deltoides: 'Delts',
};

/** Devuelve las plantillas de rutinas con nombres y ejercicios traducidos al idioma indicado. */
export function getRoutineTemplates(locale: 'es' | 'en' = 'es'): Record<string, RoutineTemplate> {
  if (locale !== 'en') return ROUTINE_TEMPLATES;
  const out: Record<string, RoutineTemplate> = {};
  for (const [id, tpl] of Object.entries(ROUTINE_TEMPLATES)) {
    const labels = TEMPLATE_EN_LABELS[id];
    const routines: Settings['routines'] = {};
    const meta: NonNullable<Settings['routineMeta']> = {};
    for (const [day, list] of Object.entries(tpl.routines)) {
      const enDay = TEMPLATE_EN_DAY_NAMES[day] ?? day;
      routines[enDay] = list.map((ex) => ({ ...ex, name: CATALOG_EXERCISE_EN[ex.name] ?? ex.name }));
      const m = tpl.meta[day];
      if (m) meta[enDay] = { ...m, ...(m.sub ? { sub: TEMPLATE_EN_SUBS[m.sub] ?? m.sub } : {}) };
    }
    out[id] = {
      label: labels?.label ?? tpl.label,
      desc: labels?.desc ?? tpl.desc,
      routines,
      meta,
    };
  }
  return out;
}

export const DEFAULT_LOAD_TYPES: Record<string, LoadType> = {
  dominadas: 'weighted',
  'dominadas con lastre': 'weighted',
  'fondos en paralelas': 'weighted',
  fondos: 'weighted',
  flexiones: 'weighted',
  'elevacion de piernas colgado': 'weighted',
  'elevaciones de piernas': 'weighted',
  plancha: 'weighted',
  'rueda abdominal': 'weighted',
  'abdominales sit ups': 'weighted',
  'abdominales crunches': 'weighted',
  'extension lumbar': 'weighted',
  'extensiones lumbares': 'weighted',
  'dominadas asistidas': 'assisted',
  'fondos asistidos': 'assisted',
  // Equivalentes en inglés (normalizados)
  'pull ups': 'weighted',
  'weighted pull ups': 'weighted',
  'parallel bar dips': 'weighted',
  dips: 'weighted',
  'push ups': 'weighted',
  'hanging leg raise': 'weighted',
  'leg raises': 'weighted',
  plank: 'weighted',
  'ab wheel rollout': 'weighted',
  'ab wheel': 'weighted',
  'sit ups': 'weighted',
  crunches: 'weighted',
  'back extension': 'weighted',
  'back extensions': 'weighted',
  'assisted pull ups': 'assisted',
  'assisted dips': 'assisted',
};

/** Rasgos predeterminados por ejercicio normalizado (isométricos por tiempo y unilaterales). */
export const DEFAULT_EXERCISE_TRAITS: Record<string, ExerciseTrait> = {
  plancha: { tracking: 'time' },
  plank: { tracking: 'time' },
  'plancha lateral': { tracking: 'time' },
  'side plank': { tracking: 'time' },
  'dead hang': { tracking: 'time' },
  'cuelgue pasivo': { tracking: 'time' },
  'paseo del granjero': { tracking: 'time' },
  'farmer walk': { tracking: 'time' },
  'farmers walk': { tracking: 'time' },
  'wall sit': { tracking: 'time' },
  'sentadilla isometrica': { tracking: 'time' },
  'sentadilla bulgara': { unilateral: true },
  'bulgarian split squat': { unilateral: true },
  zancadas: { unilateral: true },
  lunges: { unilateral: true },
  'patada de gluteo en polea': { unilateral: true },
  'cable glute kickback': { unilateral: true },
  'curl concentrado': { unilateral: true },
  'concentration curl': { unilateral: true },
  'remo con mancuerna': { unilateral: true },
  'dumbbell row': { unilateral: true },
};

export const DEFAULT_SETTINGS: Settings = {
  routines: {},
  routineMeta: {},
  customNames: {}, refNames: {}, aliases: {},
  muscles: {}, notes: {},
  phases: [],
  profile: {},
  aiTone: 'simple',
  theme: 'system',
  language: 'system',
};
