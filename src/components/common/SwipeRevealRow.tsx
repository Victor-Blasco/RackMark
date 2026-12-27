import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { IconName } from '../../ui/icons';
import { Icon } from './Icon';

export interface SwipeRevealAction {
  /** Identificador único de la acción dentro de la fila. */
  id: string;
  /** Etiqueta corta visible bajo el icono. */
  label: string;
  /** Etiqueta accesible con el contexto de la fila. */
  ariaLabel: string;
  /** Icono Phosphor mostrado en el botón revelado. */
  icon: IconName;
  /** Tono semántico de la acción (`accent` para editar, `danger` para borrar). */
  tone: 'danger' | 'accent';
  /** Acción ejecutada al pulsar el botón revelado. */
  onAction: () => void;
}

interface SwipeRevealApi {
  /** Indica si el panel de acciones está abierto actualmente. */
  expanded: boolean;
  /** Abre o cierra el panel de acciones (alternativa accesible al gesto). */
  toggle: () => void;
}

interface SwipeRevealRowProps {
  /** Activa el carril horizontal scroll-snap. Si es `false`, renderiza solo el contenido. */
  enabled?: boolean;
  /** Limita el carril horizontal a `< xl` (`max-width: 1279px`) manteniendo layout normal en escritorio. */
  mobileOnlyXl?: boolean;
  /** Nombre accesible del grupo de acciones reveladas. */
  panelLabel: string;
  /** Botones mostrados al deslizar hacia la izquierda. */
  actions: SwipeRevealAction[];
  /** Clases aplicadas al contenedor de contenido visible. */
  contentClass?: string;
  /** Contenido principal de la fila o render-prop con `{ expanded, toggle }`. */
  children: ComponentChildren | ((api: SwipeRevealApi) => ComponentChildren);
}

function scrollTrackTo(el: HTMLDivElement | null, left: number, instant = false): void {
  if (!el) return;
  if (typeof el.scrollTo === 'function') {
    el.scrollTo({ left, behavior: (instant ? 'instant' : 'smooth') as ScrollBehavior });
  } else {
    el.scrollLeft = left;
  }
}

/**
 * Fila con gesto *Swipe-to-Reveal* basado en CSS Scroll Snap (`mandatory`).
 * No intercepta `touchmove`/`pointermove` en JS y exige toque explícito para ejecutar acciones.
 */
export function SwipeRevealRow({
  enabled = true,
  mobileOnlyXl = false,
  panelLabel,
  actions,
  contentClass,
  children,
}: SwipeRevealRowProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);

  const renderContent = (api: SwipeRevealApi) =>
    typeof children === 'function' ? children(api) : children;

  if (!enabled || !actions.length) {
    return <div class={contentClass}>{renderContent({ expanded: false, toggle: () => {} })}</div>;
  }

  const toggle = () => {
    const el = trackRef.current;
    if (!el) return;
    if (expanded) {
      scrollTrackTo(el, 0);
      setExpanded(false);
    } else {
      scrollTrackTo(el, el.scrollWidth);
      setExpanded(true);
    }
  };

  const handleAction = (onAction: () => void) => {
    scrollTrackTo(trackRef.current, 0, true);
    setExpanded(false);
    onAction();
  };

  return (
    <div
      ref={trackRef}
      class={mobileOnlyXl ? 'swipe-reveal-mobile' : 'swipe-reveal'}
      onScroll={(e) => {
        const next = (e.currentTarget.scrollLeft ?? 0) > 24;
        if (next !== expanded) setExpanded(next);
      }}
    >
      <div class={`swipe-reveal-content ${contentClass ?? ''}`}>
        {renderContent({ expanded, toggle })}
      </div>
      <div
        class={`swipe-reveal-panel ${mobileOnlyXl ? 'xl:hidden' : ''}`}
        role="group"
        aria-label={panelLabel}
      >
        {actions.map((a) => (
          <button
            key={a.id}
            type="button"
            tabIndex={expanded ? 0 : -1}
            aria-label={a.ariaLabel}
            class={`flex min-h-[48px] min-w-[72px] shrink-0 flex-col items-center justify-center gap-0.5 px-3 text-[11px] font-bold transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset ${a.tone === 'danger' ? 'swipe-action-danger focus-visible:ring-white' : 'swipe-action-accent focus-visible:ring-accent-fg'}`}
            onClick={() => handleAction(a.onAction)}
          >
            <Icon name={a.icon} className="h-4 w-4" />
            <span>{a.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
