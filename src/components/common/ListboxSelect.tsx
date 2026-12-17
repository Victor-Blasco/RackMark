import { useEffect, useRef, useState } from 'preact/hooks';
import { useViewportPopover } from '../../hooks/useViewportPopover';
import { Icon } from './Icon';

interface ListboxOption<T extends string> {
  id: T;
  label: string;
}

interface ListboxSelectProps<T extends string> {
  /** Opciones visibles en el popover (4–7 recomendado). */
  options: ReadonlyArray<ListboxOption<T>>;
  /** Identificador de la opción activa. */
  value: T;
  /** Etiqueta accesible del disparador y del listbox. */
  ariaLabel: string;
  /** Callback al elegir una opción. */
  onChange: (id: T) => void;
  /** Texto corto del disparador; por defecto, la etiqueta de la opción activa. */
  triggerLabel?: string;
  /** Icono opcional a la izquierda del texto del disparador. */
  icon?: 'calendar';
  /** Alineación del popover respecto al disparador. */
  align?: 'start' | 'end';
  /** Clases extra del disparador (anchura, truncado…). */
  className?: string;
}

const EXIT_MS = 110;

/**
 * Selector desplegable accesible con popover *top-layer* (`popover="auto"`), sustituto
 * del `<select>` nativo: opciones de 44 px, animación entrada/salida y foco devuelto.
 */
export function ListboxSelect<T extends string>({
  options,
  value,
  ariaLabel,
  onChange,
  triggerLabel,
  icon,
  align = 'start',
  className = '',
}: ListboxSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(false);
    setClosing(false);
  };

  const beginClose = () => {
    if (!open || closing) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      finishClose();
      return;
    }
    setClosing(true);
    closeTimerRef.current = setTimeout(finishClose, EXIT_MS);
  };

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const { popoverRef, popoverStyle } = useViewportPopover({
    open,
    triggerRef,
    onClose: finishClose,
    align,
  });
  const activeLabel = triggerLabel ?? options.find((o) => o.id === value)?.label ?? value;

  const choose = (id: T) => {
    onChange(id);
    beginClose();
    triggerRef.current?.focus();
  };

  const toggle = () => {
    if (open && !closing) beginClose();
    else {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setClosing(false);
      setOpen(true);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open && !closing ? 'true' : 'false'}
        class={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-gray-900/70 px-3 py-1.5 text-xs font-bold text-gray-100 transition-colors hover:border-electricBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${className}`}
        onClick={toggle}
      >
        {icon && <Icon name={icon} className="h-3.5 w-3.5 text-gray-400" />}
        <span class="min-w-0 flex-1 truncate text-left tabular-nums">{activeLabel}</span>
        <Icon name="caretDown" className={`h-3.5 w-3.5 text-gray-400 transition-transform duration-150 motion-reduce:transition-none ${open && !closing ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={popoverRef}
          popover="auto"
          role="listbox"
          aria-label={ariaLabel}
          style={popoverStyle}
          class={`popover-floating ${align === 'end' ? 'origin-top-right' : 'origin-top-left'} ${closing ? 'popover-out' : 'popover-in'} z-50 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-cardDark p-1.5 shadow-2xl`}
        >
          {options.map((o) => {
            const selected = o.id === value;
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={selected ? 'true' : 'false'}
                class={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${selected ? 'bg-electricBlue/15 text-blue-300 font-bold' : 'text-gray-200 hover:bg-white/5'}`}
                onClick={() => choose(o.id)}
              >
                <span>{o.label}</span>
                {selected && <Icon name="check" className="h-3.5 w-3.5 shrink-0 text-electricBlue" />}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
