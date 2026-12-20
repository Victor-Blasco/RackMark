import { useEffect, useState } from 'preact/hooks';
import { HEX_COLOR_RE, ROUTINE_COLORS, ROUTINE_COLOR_NAMES, normalizeHexColor } from '../../lib/seed';
import type { SaveRoutinePayload } from '../../store/planActions';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';

interface RoutineModalProps {
  /** Modo de operación: crear nueva rutina o editar una existente. */
  mode: 'create' | 'edit';
  /** Nombre inicial mostrado en el campo de texto. */
  initialName: string;
  /** Subtítulo opcional inicial. */
  initialSub: string;
  /** Color hexadecimal identificativo seleccionado. */
  initialColor: string;
  /** Persiste la creación o actualización de la rutina; devuelve mensaje si hay error de validación. */
  onSave: (payload: SaveRoutinePayload) => string | undefined | undefined | Promise<string | undefined | undefined>;
  /** Cierra el modal sin guardar cambios. */
  onClose: () => void;
}

/**
 * Modal de creación y edición de nombre, subtítulo y color de una rutina.
 */
export function RoutineModal({ mode, initialName, initialSub, initialColor, onSave, onClose }: RoutineModalProps) {
  const startColor = normalizeHexColor(initialColor) ?? ROUTINE_COLORS[0];
  const [name, setName] = useState(initialName);
  const [sub, setSub] = useState(initialSub);
  const [color, setColor] = useState(startColor);
  const [hexDraft, setHexDraft] = useState(startColor);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const nextColor = normalizeHexColor(initialColor) ?? ROUTINE_COLORS[0];
    setName(initialName);
    setSub(initialSub);
    setColor(nextColor);
    setHexDraft(nextColor);
    setError(null);
  }, [mode, initialName, initialSub, initialColor]);

  const isEdit = mode === 'edit';
  const isCustomColor = !ROUTINE_COLORS.includes(color);

  const selectColor = (raw: string) => {
    const next = normalizeHexColor(raw);
    if (!next) return;
    setColor(next);
    setHexDraft(next);
    setError(null);
  };

  const handleHexInput = (raw: string) => {
    const next = raw.replace(/\s+/g, '').toUpperCase();
    setHexDraft(next);
    setError(null);
    const candidate = next.startsWith('#') ? next : `#${next}`;
    if (HEX_COLOR_RE.test(candidate)) setColor(candidate);
  };

  const handleHexBlur = () => {
    const next = normalizeHexColor(hexDraft);
    if (next) {
      setColor(next);
      setHexDraft(next);
    } else {
      setHexDraft(color);
    }
  };

  return (
    <ModalShell id="rt-modal" labelledBy="rtModalTitle" panelClass="max-w-md border-white/10" onClose={onClose}>
      <form
        id="f-routine-meta"
        class="p-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const resolvedColor = normalizeHexColor(hexDraft);
          if (!resolvedColor) {
            setError('Introduce un color hexadecimal válido (ej. #2DD4BF).');
            return;
          }
          setColor(resolvedColor);
          setHexDraft(resolvedColor);
          setError(null);
          void Promise.resolve(onSave({ name, sub, color: resolvedColor }))
            .then((err) => { if (typeof err === 'string' && err) setError(err); })
            .catch(() => setError('No se pudo guardar la rutina. Inténtalo de nuevo.'));
        }}
      >
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 id="rtModalTitle" class="text-base font-extrabold text-white">{isEdit ? 'Editar rutina' : 'Nueva rutina personalizada'}</h2>
            <p class="text-xs text-gray-400">
              {isEdit ? 'Cambia el nombre, subtítulo o color identificativo.' : 'Crea un día o bloque propio (ej. Torso A, Full Body, Brazo…).'}
            </p>
          </div>
          <button type="button" aria-label="Cerrar modal" class="icon-btn" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p role="alert" class="rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2 text-xs font-medium text-rose-200">{error}</p>
        )}

        <label class="block">
          <span class="lbl">Nombre de la rutina</span>
          <input id="rtModalName" class="inp" name="name" enterKeyHint="next" maxLength={40} value={name} placeholder="Ej. Torso A" required onInput={(e) => { setName(e.currentTarget.value); setError(null); }} />
        </label>

        <label class="block">
          <span class="lbl">Subtítulo corto (opcional)</span>
          <input class="inp" name="sub" enterKeyHint="done" maxLength={40} value={sub} placeholder="Ej. Empuje, Fuerza, Cadena post." onInput={(e) => setSub(e.currentTarget.value)} />
        </label>

        <fieldset class="space-y-2.5">
          <legend class="lbl">Color</legend>
          <div class="flex flex-wrap gap-2 sm:gap-2.5">
            {ROUTINE_COLORS.map((c) => (
              <label key={c} class="inline-flex h-11 w-11 sm:h-8 sm:w-8 cursor-pointer items-center justify-center rounded-full">
                <input type="radio" name="color" value={c} aria-label={`Color ${ROUTINE_COLOR_NAMES[c] ?? c}`} checked={c === color} class="sr-only peer" onChange={() => selectColor(c)} />
                <span class="block h-7 w-7 rounded-full border border-white/20 transition-transform motion-reduce:transform-none peer-checked:scale-110 peer-checked:ring-2 peer-checked:ring-white peer-checked:ring-offset-2 peer-checked:ring-offset-modalDark peer-focus-visible:ring-2 peer-focus-visible:ring-electricBlue peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-modalDark" style={{ background: c }} />
              </label>
            ))}
          </div>
          <div class="flex items-center gap-2 pt-0.5">
            <label class="relative block flex-1 cursor-pointer">
              <input
                id="rtModalColorPicker"
                type="color"
                value={color.toLowerCase()}
                aria-label="Elegir color personalizado"
                class="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onInput={(e) => selectColor(e.currentTarget.value)}
                onChange={(e) => selectColor(e.currentTarget.value)}
              />
              <span
                class={`flex min-h-[44px] sm:min-h-[38px] items-center justify-between gap-2 rounded-xl border px-3 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-electricBlue peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-modalDark ${
                  isCustomColor
                    ? 'border-electricBlue bg-electricBlue/10 text-white'
                    : 'border-gray-700 bg-gray-900 text-gray-300 hover:border-electricBlue hover:text-white'
                }`}
              >
                <span class="flex min-w-0 items-center gap-2">
                  <span
                    class={`h-5 w-5 shrink-0 rounded-full border border-white/20 ${
                      isCustomColor ? 'ring-2 ring-white ring-offset-1 ring-offset-modalDark' : ''
                    }`}
                    style={{ background: color }}
                    aria-hidden="true"
                  />
                  <span class="truncate text-xs font-semibold">
                    {isCustomColor ? 'Color personalizado' : 'Otro color…'}
                  </span>
                </span>
                <Icon name="edit" className="h-3.5 w-3.5 shrink-0 text-gray-400" />
              </span>
            </label>
            <input
              id="rtModalColorHex"
              type="text"
              value={hexDraft}
              aria-label="Código hexadecimal del color"
              placeholder="#A855F7"
              maxLength={7}
              spellcheck={false}
              autoComplete="off"
              enterKeyHint="done"
              class="inp w-28 shrink-0 px-2.5 py-1.5 text-center font-mono text-base sm:text-sm uppercase tabular-nums"
              onInput={(e) => handleHexInput(e.currentTarget.value)}
              onBlur={handleHexBlur}
            />
          </div>
        </fieldset>

        <div class="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
          <button type="button" class="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" class="btn-primary">
            <Icon name="save" className="h-4 w-4" /> {isEdit ? 'Guardar cambios' : 'Crear rutina'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
