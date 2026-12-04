import type { buildBodyViewModel } from '../../store/bodySelectors';
import { MeasureForm } from '../body/MeasureForm';
import { ModalShell } from '../common/ModalShell';

interface MeasureModalProps {
  /** Submodelo de medidas con fecha activa, campos básicos, perímetros y borrador. */
  vm: ReturnType<typeof buildBodyViewModel>;
  /** Cambia la fecha activa del formulario. */
  onChangeDate: (date: string) => void;
  /** Restablece la fecha del formulario a hoy. */
  onClearDate: () => void;
  /** Despliega u oculta el bloque opcional de perímetros. */
  onTogglePerim: () => void;
  /** Actualiza un campo en el borrador en memoria. */
  onUpdateDraft: (field: string, value: string) => void;
  /** Valida y persiste la medición; devuelve error si falla la validación. */
  onSubmitMeasure: (fd: FormData) => string | undefined | Promise<string | undefined>;
  /** Cierra el modal limpiando el borrador temporal. */
  onClose: () => void;
}

/**
 * Modal de registro y edición incremental de medidas corporales y perímetros.
 */
export function MeasureModal({
  vm,
  onChangeDate,
  onClearDate,
  onTogglePerim,
  onUpdateDraft,
  onSubmitMeasure,
  onClose,
}: MeasureModalProps) {
  return (
    <ModalShell
      id="measure-modal"
      labelledBy="measureModalTitle"
      scrollInside={false}
      panelClass="max-w-2xl border-white/10"
      onClose={onClose}
    >
      <MeasureForm
        activeDate={vm.activeDate}
        today={vm.today}
        currentEntry={vm.currentEntry}
        basicFields={vm.basicFields}
        perimOpen={vm.perimOpen}
        perimGroups={vm.perimGroups}
        noteValue={vm.noteValue}
        getFieldInputMeta={vm.getFieldInputMeta}
        onChangeDate={onChangeDate}
        onClearDate={onClearDate}
        onTogglePerim={onTogglePerim}
        onUpdateDraft={onUpdateDraft}
        onSubmitMeasure={onSubmitMeasure}
        onClose={onClose}
      />
    </ModalShell>
  );
}
