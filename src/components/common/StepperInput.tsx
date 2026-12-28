import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

interface StepperInputProps {
  /** Etiqueta visible encima del control numérico. */
  label: string;
  /** Valor numérico actual mostrado en el campo. */
  value: number;
  /** Incremento HTML nativo para validación y flechas del input. */
  step: string;
  /** Modo de teclado virtual en móvil (`decimal` o `numeric`). */
  inputMode: 'decimal' | 'numeric';
  /** Nombre del campo para formularios y autocompletado del navegador. */
  name?: string;
  /** Etiqueta accesible del `<input>`. */
  inputAria: string;
  /** Delta aplicado al pulsar los botones `−` o `+`. */
  delta: number;
  /** Etiqueta accesible del botón de decremento. */
  decAria: string;
  /** Etiqueta accesible del botón de incremento. */
  incAria: string;
  /** Clases opcionales del contenedor exterior. */
  wrapClass?: string;
  /** Clases opcionales de la etiqueta superior. */
  labelClass?: string;
  /** Clases opcionales de los botones laterales `−` y `+`. */
  btnClass?: string;
  /** Clases opcionales del `<input>` central. */
  inputClass?: string;
  /** Sugerencia de tecla de acción en teclados móviles (`next`, `done`, etc.). */
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  /** Referencia opcional al `<input>` para encadenar foco desde el padre. */
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Callback al pulsar Enter en el campo numérico. */
  onEnterKey?: () => void;
  /** Callback al pulsar `−` o `+` con el delta firmado. */
  onStep?: (delta: number) => void;
  /** Callback al escribir en el campo de texto. */
  onInputValue?: (raw: string) => void;
  /** Callback al perder el foco para consolidar valores vacíos o parciales. */
  onBlurValue?: (raw: string) => void;
}

const DEFAULT_BTN = 'flex h-11 w-11 shrink-0 items-center justify-center border border-line-strong bg-subtle text-base font-bold text-gray-200 hover:border-electricBlue active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/**
 * Control numérico táctil `− | valor | +` con etiqueta explícita y targets de 44 px.
 */
export function StepperInput(props: StepperInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const focusedRef = useRef(false);
  const justFocusedRef = useRef(false);
  const btn = props.btnClass ?? DEFAULT_BTN;
  const inp = props.inputClass ?? 'inp-stepper min-w-[44px]';

  useEffect(() => {
    if (!focusedRef.current) setDraft(null);
  }, [props.value]);

  const handleStep = (delta: number) => {
    setDraft(null);
    props.onStep?.(delta);
  };

  return (
    <div class={props.wrapClass ?? 'flex-1 min-w-[132px]'}>
      <span
        aria-hidden={props.labelClass === 'sr-only' ? 'true' : undefined}
        class={props.labelClass ?? 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-400'}
      >
        {props.label}
      </span>
      <div class="flex items-center">
        <button
          type="button"
          class={`${btn} rounded-l-xl`}
          style={{ touchAction: 'manipulation' }}
          aria-label={props.decAria}
          onClick={() => handleStep(-props.delta)}
        >
          −
        </button>
        <input
          ref={props.inputRef}
          name={props.name}
          autoComplete="off"
          class={inp}
          type="number"
          step={props.step}
          min="0"
          inputMode={props.inputMode}
          enterKeyHint={props.enterKeyHint ?? 'done'}
          value={draft ?? props.value}
          aria-label={props.inputAria}
          onMouseDown={(e) => {
            if (document.activeElement !== e.currentTarget) {
              justFocusedRef.current = true;
            }
          }}
          onFocus={(e) => {
            focusedRef.current = true;
            e.currentTarget.select();
          }}
          onMouseUp={(e) => {
            if (justFocusedRef.current) {
              justFocusedRef.current = false;
              e.preventDefault();
            }
          }}
          onInput={(e) => {
            justFocusedRef.current = false;
            const raw = e.currentTarget.value;
            setDraft(raw);
            props.onInputValue?.(raw);
          }}
          onKeyDown={(e) => {
            justFocusedRef.current = false;
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' && props.onEnterKey) {
              e.preventDefault();
              props.onEnterKey();
            }
          }}
          onBlur={(e) => {
            focusedRef.current = false;
            justFocusedRef.current = false;
            setDraft(null);
            props.onBlurValue?.(e.currentTarget.value);
          }}
        />
        <button
          type="button"
          class={`${btn} rounded-r-xl`}
          style={{ touchAction: 'manipulation' }}
          aria-label={props.incAria}
          onClick={() => handleStep(props.delta)}
        >
          +
        </button>
      </div>
    </div>
  );
}
