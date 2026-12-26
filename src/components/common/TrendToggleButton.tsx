import { t } from '../../i18n';
import { Icon } from './Icon';

interface TrendToggleButtonProps {
  /** Si el modo de enfoque en tendencia está activo. */
  active: boolean;
  /** Alterna la activación del modo tendencia. */
  onToggle: () => void;
  /** Etiqueta accesible opcional cuando hay varias gráficas en la misma vista. */
  ariaLabel?: string;
}

/**
 * Chip compacto para activar la recta de tendencia atenuando el resto de métricas.
 */
export function TrendToggleButton({ active, onToggle, ariaLabel }: TrendToggleButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active ? 'true' : 'false'}
      aria-label={ariaLabel}
      title={active ? t('ui.trendTitleActive') : t('ui.trendTitleInactive')}
      class={`min-h-[44px] sm:min-h-[30px] inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${
        active
          ? 'border-electricBlue/60 bg-electricBlue/20 text-blue-300'
          : 'border-white/10 bg-white/[0.03] text-gray-300 hover:border-white/25 hover:text-white'
      }`}
      onClick={onToggle}
    >
      <Icon name="trendUp" className="h-3.5 w-3.5" />
      <span>{t('ui.trendLabel')}</span>
    </button>
  );
}
