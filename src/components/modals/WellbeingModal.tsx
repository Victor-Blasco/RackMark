import type { DailyWellbeing } from '../../types';
import { WellbeingForm } from '../adherence/WellbeingForm';
import { ModalShell } from '../common/ModalShell';

interface WellbeingModalProps {
  /** Fecha inicial opcional preseleccionada al abrir desde el calendario. */
  initialDate?: string;
  /** Registros diarios existentes para precargar o actualizar. */
  wellbeing: DailyWellbeing[];
  /** Guarda o fusiona un registro diario de sueño y pasos. */
  onSave: (entry: DailyWellbeing) => Promise<boolean>;
  /** Elimina el registro del día actual previa confirmación. */
  onDelete: (date: string) => Promise<boolean>;
  /** Cierra el modal sin guardar cambios. */
  onClose: () => void;
}

/**
 * Modal de registro y edición diaria de sueño, horarios, pasos y biometría opcional.
 */
export function WellbeingModal({ initialDate, wellbeing, onSave, onDelete, onClose }: WellbeingModalProps) {
  return (
    <ModalShell
      id="wellbeing-modal"
      labelledBy="wellbeingModalTitle"
      scrollInside={false}
      panelClass="max-w-lg border-white/10"
      onClose={onClose}
    >
      <WellbeingForm
        initialDate={initialDate}
        wellbeing={wellbeing}
        onSave={onSave}
        onDelete={onDelete}
        onCancel={onClose}
      />
    </ModalShell>
  );
}
