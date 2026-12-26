import { t } from '../i18n';

export interface StatusLegendItem {
  label: string;
  dot: string;
  desc: string;
}

/** Devuelve la leyenda resumida de los estados automáticos de progresión en el idioma activo. */
export function getStatusLegend(): ReadonlyArray<StatusLegendItem> {
  return [
    { label: t('home.legendRaise'), dot: 'bg-emeraldGreen', desc: t('home.legendRaiseDesc') },
    { label: t('home.legendProgressing'), dot: 'bg-emeraldGreen', desc: t('home.legendProgressingDesc') },
    { label: t('home.legendPr'), dot: 'bg-electricBlue', desc: t('home.legendPrDesc') },
    { label: t('home.legendConsolidating'), dot: 'bg-amberGold', desc: t('home.legendConsolidatingDesc') },
    { label: t('home.legendLoadChange'), dot: 'bg-amberGold', desc: t('home.legendLoadChangeDesc') },
    { label: t('home.legendStalled'), dot: 'bg-coralRed', desc: t('home.legendStalledDesc') },
  ];
}

/** Leyenda estática en el idioma inicial (compatibilidad con imports existentes). */
export const STATUS_LEGEND: ReadonlyArray<StatusLegendItem> = getStatusLegend();
