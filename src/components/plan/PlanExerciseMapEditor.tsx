import { useEffect, useState } from 'preact/hooks';
import { t, tMuscle } from '../../i18n';
import { MUSCLES } from '../../lib/seed';
import type { ExerciseMapItem } from '../../store/planSelectors';
import type { ExerciseTrait } from '../../types';
import { Icon } from '../common/Icon';
import { ListboxSelect } from '../common/ListboxSelect';

interface PlanExerciseMapEditorProps {
  /** Datos actuales del ejercicio editado. */
  item: ExerciseMapItem;
  /** Índice visual para enlazar etiquetas `<label for>`. */
  idx: number;
  /** Indica si el acordeón padre está abierto (para restablecer el borrador). */
  open: boolean;
  /** Omite borde superior y padding lateral cuando vive embebido en el panel detalle de escritorio. */
  embedded?: boolean;
  /** Mantiene el desplegable abierto bajo el nuevo nombre tras renombrar. */
  onRenamed?: (newName: string) => void;
  /** Persiste el renombrado en catálogo, rutinas e historial. */
  onRename?: (oldName: string, newName: string) => Promise<string | undefined>;
  /** Elimina el ejercicio previa confirmación. */
  onDelete?: (exName: string) => Promise<boolean> | undefined;
  /** Cambia el músculo principal. */
  onChangePrimary?: (exName: string, primary: string) => void;
  /** Alterna un músculo secundario. */
  onToggleSecondary?: (exName: string, muscle: string) => void;
  /** Actualiza los rasgos `tracking` (`reps`/`time`) o `unilateral` del ejercicio. */
  onSetTrait?: (exName: string, patch: Partial<ExerciseTrait>) => void;
}

const CHIP_BASE = 'inline-flex min-h-[44px] sm:min-h-[32px] items-center rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';
const MUSCLE_OPTIONS = MUSCLES.map((m) => ({ id: m, label: m }));

/** Formulario desplegable o embebido de edición de nombre, músculos y eliminación de un ejercicio. */
export function PlanExerciseMapEditor({
  item, idx, open, embedded = false, onRenamed, onRename, onDelete, onChangePrimary, onToggleSecondary, onSetTrait,
}: PlanExerciseMapEditorProps) {
  const [draftName, setDraftName] = useState(item.name);
  const [renameErr, setRenameErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftName(item.name);
      setRenameErr('');
    }
  }, [open, item.name]);

  const submitRename = async () => {
    const trimmed = draftName.trim();
    if (!onRename || !trimmed || trimmed === item.name || busy) return;
    setBusy(true);
    try {
      const err = await onRename(item.name, trimmed);
      if (err) setRenameErr(err);
      else {
        setRenameErr('');
        onRenamed?.(trimmed.slice(0, 80));
      }
    } catch {
      setRenameErr(t('plan.renameError'));
    } finally { setBusy(false); }
  };

  const handleDelete = async () => {
    if (!onDelete || busy) return;
    setBusy(true);
    try { await onDelete(item.name); } finally { setBusy(false); }
  };

  const primaryOptions = MUSCLE_OPTIONS.map((opt) => ({ id: opt.id, label: tMuscle(opt.label) }));

  return (
    <div id={`ex-map-panel-${idx}`} class={embedded ? 'space-y-4' : 'space-y-3 border-t border-line px-1 pb-3.5 pt-2.5'}>
      {onRename && (
        <div class="space-y-1.5">
          <label class="block text-[11px] font-semibold uppercase tracking-wide text-gray-400" for={`ex-rename-${idx}`}>{t('plan.exerciseNameLabel')}</label>
          <div class="flex items-center gap-2">
            <input
              id={`ex-rename-${idx}`} type="text" class="inp min-w-0 flex-1" maxLength={80} value={draftName} aria-label={t('plan.exerciseNameAria', { name: item.name })}
              onInput={(e) => { setDraftName(e.currentTarget.value); if (renameErr) setRenameErr(''); }}
              onKeyDown={(e) => {
                if (e.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submitRename();
                }
              }}
            />
            <button type="button" class="btn-sm btn-accent min-h-[44px] sm:min-h-[34px] shrink-0" disabled={busy || !draftName.trim() || draftName.trim() === item.name} onClick={() => void submitRename()}>{t('common.save')}</button>
          </div>
          {renameErr && <p role="alert" class="text-xs text-danger">{renameErr}</p>}
        </div>
      )}

      <div class="space-y-1.5">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t('plan.primaryMuscleLabel')}</span>
        <ListboxSelect
          options={primaryOptions}
          value={item.primary}
          placeholder={t('plan.noPrimaryMuscle')}
          ariaLabel={t('plan.primaryMuscleAria', { name: item.name })}
          className="w-full sm:w-64"
          onChange={(m) => onChangePrimary?.(item.name, m)}
        />
      </div>

      <div class="space-y-1.5">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t('plan.secondaryMusclesLabel')}</span>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label={t('plan.secondaryMusclesAria', { name: item.name })}>
          {MUSCLES.map((m) => {
            const isPrim = item.primary === m;
            const active = !isPrim && item.secondary.includes(m);
            return (
              <button key={m} type="button" disabled={isPrim} aria-pressed={active ? 'true' : 'false'} class={`${CHIP_BASE} ${isPrim ? 'border-line bg-subtle text-gray-400 opacity-40 cursor-not-allowed' : active ? 'border-emeraldGreen/50 bg-emeraldGreen/15 text-positive' : 'border-line bg-gray-900/70 text-gray-300 hover:border-line-strong hover:text-ink'}`} onClick={() => onToggleSecondary?.(item.name, m)}>{tMuscle(m)}</button>
            );
          })}
        </div>
      </div>

      {onSetTrait && (
        <div class="space-y-1.5">
          <span class="block text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t('plan.exerciseTraitsLabel')}</span>
          <div class="flex flex-wrap gap-1.5" role="group" aria-label={t('workout.traitsAria', { name: item.name })}>
            <button
              type="button"
              aria-pressed={item.isTimed ? 'true' : 'false'}
              class={`${CHIP_BASE} ${item.isTimed ? 'border-electricBlue bg-electricBlue/20 text-accent-text' : 'border-line bg-gray-900/70 text-gray-300 hover:border-line-strong hover:text-ink'}`}
              onClick={() => onSetTrait(item.name, { tracking: item.isTimed ? 'reps' : 'time' })}
            >
              {t('workout.traitTimed')}
            </button>
            <button
              type="button"
              aria-pressed={item.isUnilateral ? 'true' : 'false'}
              class={`${CHIP_BASE} ${item.isUnilateral ? 'border-electricBlue bg-electricBlue/20 text-accent-text' : 'border-line bg-gray-900/70 text-gray-300 hover:border-line-strong hover:text-ink'}`}
              onClick={() => onSetTrait(item.name, { unilateral: !item.isUnilateral })}
            >
              {t('workout.traitUnilateral')}
            </button>
          </div>
        </div>
      )}

      {onDelete && (
        <div class="border-t border-line pt-2.5 flex justify-end">
          <button type="button" class="btn-sm btn-danger min-h-[44px] sm:min-h-[34px]" disabled={busy} onClick={() => void handleDelete()}>
            <Icon name="trash" className="h-3.5 w-3.5" /> {t('plan.deleteExerciseBtn')}
          </button>
        </div>
      )}
    </div>
  );
}
