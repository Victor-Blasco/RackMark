interface ProgressRingProps {
  /** Progreso actual. */
  value: number;
  /** Valor máximo del anillo. */
  max: number;
  /** Texto corto centrado dentro del anillo (p. ej. `3/4`). */
  label: string;
  /** Nombre accesible descriptivo del `<progress>`. */
  ariaLabel: string;
  /** Diámetro exterior en píxeles. */
  size?: number;
  /** Grosor del trazo en píxeles. */
  thickness?: number;
  /** Tono semántico del arco completado. */
  tone?: 'accent' | 'emerald';
}

/**
 * Anillo de progreso semántico basado en `<progress class="rm-progress-ring">` nativo
 * con `conic-gradient()`, `@property` y fallback `mask-image` (Modern Web Guidance).
 */
export function ProgressRing({
  value,
  max,
  label,
  ariaLabel,
  size = 44,
  thickness = 4,
  tone = 'accent',
}: ProgressRingProps) {
  const safeMax = Math.max(1, max);
  const clamped = Math.min(safeMax, Math.max(0, value));
  const pct = Math.round((clamped / safeMax) * 100);
  const fill = tone === 'emerald' ? 'rgb(var(--c-emerald))' : 'rgb(var(--c-accent))';

  return (
    <div class="relative inline-grid shrink-0 place-items-center">
      <progress
        class="rm-progress-ring"
        value={pct}
        max={100}
        aria-label={ariaLabel}
        aria-valuetext={label}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          '--rm-ring-val': String(pct),
          '--rm-ring-thickness': `${thickness}px`,
          '--rm-ring-fill': fill,
        }}
      />
      <span
        aria-hidden="true"
        class="pointer-events-none absolute text-[11px] font-extrabold leading-none tabular-nums text-white"
      >
        {label}
      </span>
    </div>
  );
}
