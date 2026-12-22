import { useEffect, useState } from 'preact/hooks';
import type { Measure, NumericMeasureKey } from '../../types';
import { fmtDate } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { DateInput } from '../common/DateInput';
import { Icon } from '../common/Icon';
import { MeasureFieldInput, MeasurePerimGroups, type MeasureFieldDef } from './MeasureFieldInput';

interface MeasureFormProps {
  /** Fecha actualmente seleccionada en el formulario (`YYYY-MM-DD`). */
  activeDate: string;
  /** Fecha local actual para mostrar el acceso rápido `Ir a hoy`. */
  today: string;
  /** Medición existente para `activeDate`, si hay alguna guardada. */
  currentEntry?: Measure;
  /** Campos básicos (`Peso`, `% Grasa`, `Masa muscular`, `Cintura`). */
  basicFields: MeasureFieldDef[];
  /** Indica si el bloque expandible de perímetros con cinta está abierto. */
  perimOpen: boolean;
  /** Grupos de campos de perímetros organizados por zona corporal. */
  perimGroups: { title: string; fields: MeasureFieldDef[] }[];
  /** Valor actual de la nota de medición. */
  noteValue: string;
  /** Resuelve valor actual, placeholder y referencia previa de cada campo métrico. */
  getFieldInputMeta: (key: NumericMeasureKey) => { value: string; placeholder: string; lastLabel?: string };
  /** Cambia la fecha activa del formulario. */
  onChangeDate: (date: string) => void;
  /** Restablece el formulario a la fecha de hoy. */
  onClearDate: () => void;
  /** Muestra u oculta los campos opcionales de perímetros con cinta. */
  onTogglePerim: () => void;
  /** Actualiza el borrador en memoria al escribir en cualquier campo. */
  onUpdateDraft: (field: string, value: string) => void;
  /** Guarda la medición y devuelve mensaje de error si falla la validación. */
  onSubmitMeasure: (fd: FormData) => string | undefined | Promise<string | undefined>;
  /** Cierra el modal sin guardar cambios. */
  onClose: () => void;
}

/** Formulario modal de alta y edición incremental de medidas antropométricas y perímetros. */
export function MeasureForm(props: MeasureFormProps) {
  const {
    activeDate,
    today,
    currentEntry,
    basicFields,
    perimOpen,
    perimGroups,
    noteValue,
    getFieldInputMeta,
    onChangeDate,
    onClearDate,
    onTogglePerim,
    onUpdateDraft,
    onSubmitMeasure,
    onClose,
  } = props;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [activeDate]);

  const handleFieldUpdate = (field: string, value: string) => {
    if (error) setError(null);
    onUpdateDraft(field, value);
  };

  return (
    <form
      id="f-measure"
      class="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        void Promise.resolve(onSubmitMeasure(new FormData(e.currentTarget)))
          .then((err) => {
            if (typeof err === 'string' && err) setError(err);
          })
          .catch(() => setError('No se pudo guardar la medición. Inténtalo de nuevo.'));
      }}
    >
      <div class="flex shrink-0 items-start justify-between gap-2 border-b border-white/10 p-4 sm:p-5">
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 id="measureModalTitle" class="text-base font-extrabold text-white">
              {currentEntry ? `Editar medición · ${fmtDate(activeDate)}` : 'Añadir medición'}
            </h2>
            {currentEntry && activeDate !== today && (
              <button type="button" class="btn-sm min-h-[44px] sm:min-h-[30px]" onClick={onClearDate}>
                Ir a hoy
              </button>
            )}
          </div>
          <p class="text-xs text-gray-400">
            Rellena solo lo que hayas medido (el resto queda como referencia y se combina por fecha).
          </p>
        </div>
        <button type="button" aria-label="Cerrar modal" class="icon-btn shrink-0" onClick={onClose}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
        {error && (
          <p role="alert" class="rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2 text-xs font-medium text-rose-200">
            {error}
          </p>
        )}

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label class="block">
            <span class="lbl">Fecha</span>
            <DateInput name="date" value={activeDate} required onChange={onChangeDate} />
          </label>
          {basicFields.map((f) => {
            const meta = getFieldInputMeta(f.key);
            return (
              <MeasureFieldInput
                key={f.key}
                field={f}
                value={meta.value}
                placeholder={meta.placeholder}
                lastLabel={meta.lastLabel}
                onUpdateDraft={handleFieldUpdate}
              />
            );
          })}
          <label class="col-span-2 sm:col-span-1 block">
            <span class="lbl">Nota (opcional)</span>
            <input
              class="inp"
              name="note"
              autoComplete="off"
              enterKeyHint="done"
              value={noteValue}
              placeholder="p. ej. en ayunas…"
              onInput={(e) => handleFieldUpdate('note', e.currentTarget.value)}
            />
          </label>
        </div>

        <div>
          <button
            type="button"
            aria-expanded={perimOpen ? 'true' : 'false'}
            aria-controls="measure-perim-panel"
            class="btn-sm min-h-[44px] sm:min-h-[36px]"
            onClick={onTogglePerim}
          >
            {perimOpen ? '− Ocultar perímetros con cinta' : '+ Añadir perímetros con cinta (opcional)'}
          </button>
        </div>

        <Collapsible open={perimOpen} keepMounted>
          <div id="measure-perim-panel">
            <MeasurePerimGroups groups={perimGroups} getFieldInputMeta={getFieldInputMeta} onUpdateDraft={handleFieldUpdate} />
          </div>
        </Collapsible>
      </div>

      <div class="flex shrink-0 items-center justify-end gap-2 border-t border-white/10 px-4 py-3 sm:px-5">
        <button type="button" class="btn min-h-[44px]" onClick={onClose}>
          Cancelar
        </button>
        <button class="btn-primary min-h-[44px]" type="submit">
          <Icon name="save" className="h-4 w-4" /> {currentEntry ? 'Actualizar medición' : 'Guardar medición'}
        </button>
      </div>
    </form>
  );
}
