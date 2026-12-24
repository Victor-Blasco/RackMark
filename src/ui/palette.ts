/** Paleta tipada de tokens Polar compartida por gráficas, fases y calendario. */
export const CHART_COLORS = {
  accentDark: '#2DD4BF',
  accentLight: '#0F766E',
  mineral: '#94A3A8',
  mineralLight: '#4B5E65',
  emerald: '#10B981',
  green: '#22C55E',
  amber: '#F59E0B',
  amberLight: '#B45309',
  purple: '#A855F7',
  violet: '#A78BFA',
  violetLight: '#6D28D9',
  sky: '#38BDF8',
  skyLight: '#0369A1',
  cyan: '#06B6D4',
  blue: '#3B82F6',
  slate: '#64748B',
  mutedGray: '#6B7280',
  neutralGray: '#9CA3AF',
} as const;

export const THEME_SURFACE_COLORS = {
  dark: '#0A0D0E',
  light: '#F3F7F8',
} as const;

export const PERIMETER_PALETTE: readonly string[] = [
  CHART_COLORS.accentDark,
  CHART_COLORS.green,
  CHART_COLORS.amber,
  CHART_COLORS.violet,
  CHART_COLORS.sky,
  CHART_COLORS.mineral,
];

export const PERIMETER_PALETTE_LIGHT: readonly string[] = [
  CHART_COLORS.accentLight,
  '#15803D',
  CHART_COLORS.amberLight,
  CHART_COLORS.violetLight,
  CHART_COLORS.skyLight,
  CHART_COLORS.mineralLight,
];

export const PHASE_COLORS = {
  cut: CHART_COLORS.amber,
  recomp: CHART_COLORS.sky,
  bulk: CHART_COLORS.accentDark,
  strength: CHART_COLORS.purple,
  neutral: CHART_COLORS.mineral,
  free: CHART_COLORS.slate,
} as const;
