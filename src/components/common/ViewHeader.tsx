import type { ComponentChildren } from 'preact';

interface ViewHeaderProps {
  /** Título principal de la vista analítica. */
  title: string;
  /** Subtítulo descriptivo con contexto o rango activo. */
  subtitle: ComponentChildren;
  /** Control opcional alineado a la derecha (p. ej. `RangePicker`). */
  right?: ComponentChildren;
  /** Contenido compacto opcional a la izquierda en móvil (sustituye al título visual repetido). */
  mobileLeft?: ComponentChildren;
  /** Oculta visualmente el título `<h1>` en móvil manteniendo accesibilidad (`sr-only lg:not-sr-only`). */
  hideMobileTitle?: boolean;
}

/** Cabecera plana estándar para vistas analíticas con separador inferior de 1 px. */
export function ViewHeader({ title, subtitle, right, mobileLeft, hideMobileTitle = true }: ViewHeaderProps) {
  return (
    <div class="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/10 lg:pb-4">
      <div class="min-w-[140px] flex-1">
        <h1 class={hideMobileTitle ? 'sr-only lg:not-sr-only lg:block text-lg font-extrabold text-white' : 'text-lg font-extrabold text-white'}>
          {title}
        </h1>
        <p class={hideMobileTitle ? 'hidden lg:block max-w-prose text-xs text-gray-400' : 'max-w-prose text-xs text-gray-400'}>
          {subtitle}
        </p>
        {hideMobileTitle && (
          <div class="lg:hidden min-w-0">
            {mobileLeft ?? <p class="truncate text-xs font-medium text-gray-400">{subtitle}</p>}
          </div>
        )}
      </div>
      {right}
    </div>
  );
}
