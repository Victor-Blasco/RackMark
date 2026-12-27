import { useState } from 'preact/hooks';
import { t, tMuscle } from '../../i18n';
import { MUSCLES } from '../../lib/seed';
import type { SaveExercisePayload } from '../../store/planActions';
import { suggestPrimaryMuscle } from '../../store/planSelectors';
import { Icon } from '../common/Icon';
import { ListboxSelect } from '../common/ListboxSelect';
import { ModalShell } from '../common/ModalShell';

interface ExerciseModalProps {
  /** Lista de rutinas disponibles para asignar directamente el nuevo ejercicio. */
  routines: string[];
  /** Rutina preseleccionada si el modal se abrió desde un día concreto. */
  defaultRoutine?: string;
  /** Nombre inicial sugerido (p. ej. heredado desde el buscador). */
  initialName?: string;
  /** Indica si se abrió desde `Registrar hecho` (oculta asignación de rutina). */
  fromLog?: boolean;
  /** Guarda el nuevo ejercicio en el catálogo y en la rutina destino; devuelve error de validación si falla. */
  onSave: (payload: SaveExercisePayload) => string | undefined | Promise<string | undefined>;
  /** Cierra el modal sin guardar cambios. */
  onClose: () => void;
}

/**
 * Modal de creación de ejercicio personalizado con asignación de músculo primario y secundarios.
 */
export function ExerciseModal({ routines, defaultRoutine = '', initialName = '', fromLog, onSave, onClose }: ExerciseModalProps) {
  const initialSuggested = initialName ? (suggestPrimaryMuscle(initialName) ?? '') : '';
  const [name, setName] = useState(initialName);
  const [primary, setPrimary] = useState<string>(initialSuggested);
  const [primaryTouched, setPrimaryTouched] = useState<boolean>(Boolean(initialSuggested));
  const [sets, setSets] = useState(3);
  const [reps, setReps] = useState(10);
  const [isTimed, setIsTimed] = useState(false);
  const [isUnilateral, setIsUnilateral] = useState(false);
  const [secondary, setSecondary] = useState<string[]>([]);
  const [routine, setRoutine] = useState(defaultRoutine);
  const [error, setError] = useState<string | null>(null);

  const toggleSec = (m: string) =>
    setSecondary((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));

  return (
    <ModalShell id="ex-modal" labelledBy="exModalTitle" panelClass="max-w-lg border-white/10 overflow-y-auto" onClose={onClose}>
      <form
        id="f-new-ex"
        class="p-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!primary) { setError(t('modal.exErrPrimary')); return; }
          setError(null);
          void Promise.resolve(onSave({
            name,
            primary,
            secondary,
            sets,
            reps,
            routine,
            ...(isTimed ? { tracking: 'time' as const } : {}),
            ...(isUnilateral ? { unilateral: true } : {}),
          }))
            .then((err) => { if (typeof err === 'string' && err) setError(err); })
            .catch(() => setError(t('modal.exErrSave')));
        }}
      >
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 id="exModalTitle" class="text-base font-extrabold text-white">{t('modal.exCreateTitle')}</h2>
            <p class="text-xs text-gray-400">{t('modal.exCreateSub')}</p>
          </div>
          <button type="button" aria-label={t('modal.closeAria')} class="icon-btn" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {error && <p role="alert" class="rounded-xl border border-coralRed/40 bg-coralRed/10 px-3 py-2 text-xs font-medium text-rose-200">{error}</p>}

        <label class="block">
          <span class="lbl">{t('modal.exNameLabel')}</span>
          <input
            id="newExName" class="inp" name="name" maxLength={80} enterKeyHint="next" value={name} placeholder={t('modal.exNamePh')} required
            onInput={(e) => {
              const val = e.currentTarget.value;
              setName(val);
              setError(null);
              if (!primaryTouched) {
                const sug = suggestPrimaryMuscle(val) ?? '';
                setPrimary(sug);
                if (sug) setSecondary((prev) => prev.filter((x) => x !== sug));
              }
            }}
          />
        </label>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="sm:col-span-1">
            <span class="lbl">{t('modal.exPrimaryLabel')}</span>
            <ListboxSelect
              ariaLabel={t('modal.exPrimaryLabel')}
              className="w-full"
              value={primary}
              placeholder={t('modal.exPrimaryPh')}
              options={MUSCLES.map((m) => ({ id: m, label: tMuscle(m) }))}
              onChange={(next) => {
                setPrimary(next);
                setPrimaryTouched(true);
                setError(null);
                setSecondary((prev) => prev.filter((x) => x !== next));
              }}
            />
          </div>
          <label class="block">
            <span class="lbl">{t('modal.exSetsLabel')}</span>
            <input class="inp tabular-nums font-medium" type="number" inputMode="numeric" enterKeyHint="next" name="sets" min="1" max="20" value={sets} required onInput={(e) => setSets(Math.max(1, +e.currentTarget.value || 1))} />
          </label>
          <label class="block">
            <span class="lbl">{isTimed ? t('workout.secLabel') : t('modal.exRepsLabel')}</span>
            <input class="inp tabular-nums font-medium" type="number" inputMode="numeric" enterKeyHint="done" name="reps" min="1" max={isTimed ? 600 : 100} value={reps} required onInput={(e) => setReps(Math.max(1, +e.currentTarget.value || 1))} />
          </label>
        </div>

        <div class="flex flex-wrap gap-2" role="group" aria-label={t('workout.traitsAria', { name: name || t('modal.exNameLabel') })}>
          <button
            type="button"
            aria-pressed={isTimed ? 'true' : 'false'}
            class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${isTimed ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 bg-gray-900/70 text-gray-300 hover:border-white/25'}`}
            onClick={() => {
              const next = !isTimed;
              setIsTimed(next);
              if (next && reps === 10) setReps(30);
              else if (!next && reps === 30) setReps(10);
            }}
          >
            {t('workout.traitTimed')}
          </button>
          <button
            type="button"
            aria-pressed={isUnilateral ? 'true' : 'false'}
            class={`inline-flex min-h-[44px] sm:min-h-[34px] items-center rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue ${isUnilateral ? 'border-electricBlue bg-electricBlue/20 text-blue-200' : 'border-white/10 bg-gray-900/70 text-gray-300 hover:border-white/25'}`}
            onClick={() => setIsUnilateral((v) => !v)}
          >
            {t('workout.traitUnilateral')}
          </button>
        </div>

        <fieldset class="space-y-1.5">
          <legend class="lbl">{t('modal.exSecondaryLegend')}</legend>
          <div class="flex flex-wrap gap-1.5">
            {MUSCLES.map((m) => {
              const isPrim = m === primary;
              return (
                <label key={m} class={`select-none ${isPrim ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input type="checkbox" name="secondary" value={m} disabled={isPrim} checked={!isPrim && secondary.includes(m)} class="sr-only peer" onChange={() => toggleSec(m)} />
                  <span class="inline-flex min-h-[44px] sm:min-h-[32px] items-center rounded-lg border border-white/10 bg-gray-900/70 px-2.5 py-1 text-xs font-semibold text-gray-300 transition-colors peer-checked:border-electricBlue peer-checked:bg-electricBlue/20 peer-checked:text-blue-200 peer-focus-visible:ring-2 peer-focus-visible:ring-electricBlue hover:border-white/25">{tMuscle(m)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {!fromLog && (
          <div>
            <span class="lbl">{t('modal.exAssignLabel')}</span>
            <ListboxSelect
              ariaLabel={t('modal.exAssignLabel')}
              className="w-full"
              value={routine}
              placeholder={t('modal.exCatalogOnly')}
              options={[
                { id: '', label: t('modal.exCatalogOnly') },
                ...routines.map((r) => ({ id: r, label: r })),
              ]}
              onChange={setRoutine}
            />
          </div>
        )}

        <div class="flex items-center justify-end gap-2 border-t border-white/10 pt-3">
          <button type="button" class="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" class="btn-primary">
            <Icon name="save" className="h-4 w-4" /> {t('modal.exSaveBtn')}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
