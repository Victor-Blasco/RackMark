import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';

interface TourPromptModalProps {
  /** Inicia el tutorial guiado interactivo desde el primer paso. */
  onStartTour: () => void;
  /** Cierra la invitación marcando el tour como visto para no insistir. */
  onDismiss: () => void;
}

/**
 * Invitación rápida tras configurar el perfil inicial para lanzar el recorrido guiado de 30s.
 */
export function TourPromptModal({ onStartTour, onDismiss }: TourPromptModalProps) {
  return (
    <ModalShell
      id="tour-prompt-modal"
      labelledBy="tourPromptTitle"
      describedBy="tourPromptDesc"
      panelClass="max-w-sm border-white/15 p-5 space-y-4"
      onClose={onDismiss}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-electricBlue/15 text-blue-300">
            <Icon name="check" className="h-5 w-5" />
          </div>
          <div>
            <h2 id="tourPromptTitle" class="text-base font-extrabold text-white">¡Perfil listo!</h2>
            <p class="text-xs text-gray-400">Tutorial opcional · 30 segundos</p>
          </div>
        </div>
        <button type="button" aria-label="Cerrar invitación" class="icon-btn" onClick={onDismiss}>
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>

      <p id="tourPromptDesc" class="text-sm text-gray-300 leading-relaxed">
        ¿Hacemos un recorrido rápido por las pantallas clave para que sepas dónde entrenar, revisar rutinas, analizar progreso e importar datos?
      </p>

      <div class="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
        <button type="button" class="btn min-h-[44px]" onClick={onDismiss}>
          Ahora no
        </button>
        <button type="button" class="btn-primary min-h-[44px]" onClick={onStartTour}>
          Empezar tour
        </button>
      </div>
    </ModalShell>
  );
}
