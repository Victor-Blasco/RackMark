import { useRef } from 'preact/hooks';
import { Icon } from './Icon';

interface DateInputProps {
  /** Valor ISO (`YYYY-MM-DD`). */
  value: string;
  /** Callback al cambiar la fecha. */
  onChange: (value: string) => void;
  /** Identificador HTML opcional para enlazar con `<label for=...>`. */
  id?: string;
  /** Nombre del campo en formularios. */
  name?: string;
  /** Etiqueta accesible cuando no hay `<label>` visible dedicado. */
  ariaLabel?: string;
  /** Marca el campo como obligatorio. */
  required?: boolean;
  /** Clases extra para el contenedor externo (`w-full`, `w-auto`…). */
  className?: string;
  /** Clases extra para el `<input>` interno. */
  inputClassName?: string;
}

/**
 * Campo `<input type="date">` con icono Phosphor de calendario siempre visible y clicable
 * en móvil, Android WebView y escritorio (dispara `showPicker()` con fallback a `focus()`).
 */
export function DateInput({
  value,
  onChange,
  id,
  name,
  ariaLabel,
  required,
  className = 'w-full',
  inputClassName = '',
}: DateInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
        return;
      }
    } catch {
      // Fallback si showPicker no está permitido o no existe en el entorno
    }
    el.focus();
  };

  return (
    <div class={`relative inline-flex items-center ${className}`}>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="date"
        required={required}
        value={value}
        aria-label={ariaLabel}
        class={`inp date-input-native pr-9 tabular-nums ${inputClassName}`}
        onInput={(e) => onChange(e.currentTarget.value)}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        class="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 hover:text-white transition-colors"
        onClick={openPicker}
      >
        <Icon name="calendar" className="h-4 w-4" />
      </button>
    </div>
  );
}
