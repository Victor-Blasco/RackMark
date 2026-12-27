interface ProgressRingProps {
  /** Progreso actual. */
  value: number;
  /** Valor máximo del anillo. */
  max: number;
  /** Texto corto centrado dentro del anillo (p. ej. `3/4`). */
  label: string;
  /** Unidad o etiqueta secundaria bajo el valor principal (p. ej. `días`). */
  sublabel?: string;
  /** Tooltip nativo opcional en el contenedor del anillo. */
  title?: string;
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
  sublabel,
  title,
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
    <div class="relative inline-grid shrink-0 place-items-center" title={title}>
      <progress
        class="rm-progress-ring"
        value={pct}
        max={100}
        aria-label={ariaLabel}
        aria-valuetext={sublabel ? `${label} ${sublabel}` : label}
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
        class={
          sublabel
            ? 'pointer-events-none absolute flex flex-col items-center justify-center leading-none'
            : 'pointer-events-none absolute text-[11px] font-extrabold leading-none tabular-nums text-ink'
        }
      >
        {sublabel ? (
          <>
            <span class="text-[11px] font-extrabold leading-none tabular-nums text-ink">{label}</span>
            <span class="mt-0.5 text-[9px] font-semibold leading-none text-ink-muted">{sublabel}</span>
          </>
        ) : (
          label
        )}
      </span>
    </div>
  );
}
