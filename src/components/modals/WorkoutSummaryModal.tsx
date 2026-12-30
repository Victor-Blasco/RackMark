import { useState } from 'preact/hooks';
import { getIntlLocale, t, tDayName } from '../../i18n';
import { norm } from '../../lib/seed';
import { fmtDate, r1, type WorkoutSummary } from '../../ui/shared';
import { CopyButton } from '../common/CopyButton';
import { Icon } from '../common/Icon';
import { ModalShell } from '../common/ModalShell';

interface WorkoutSummaryModalProps {
  /** Datos agregados del entrenamiento recién guardado. */
  summary: WorkoutSummary;
  /** Ejercicios ya presentes en la rutina del día para marcar estado. */
  routineExNames?: string[];
  /** Fija un ejercicio extra en la rutina del día. */
  onAddExtraToRoutine?: (day: string, name: string, sets: number, reps: number) => void;
  /** Guarda una nota rápida de sensaciones en la sesión completada. */
  onSaveSessionNote?: (sessionId: string, note: string) => void;
  /** Cierra la ventana de resumen para volver a la navegación normal. */
  onClose: () => void;
}

const deltaToneCls = (tone: 'up' | 'flat' | 'down' | 'new'): string => {
  if (tone === 'up') return 'text-positive';
  if (tone === 'down') return 'text-warning';
  if (tone === 'new') return 'text-accent-text';
  return 'text-gray-400';
};

/**
 * Modal de resumen post-entrenamiento con duración, volumen total, marcas personales y extras opcionales.
 */
export function WorkoutSummaryModal({
  summary,
  routineExNames = [],
  onAddExtraToRoutine,
  onSaveSessionNote,
  onClose,
}: WorkoutSummaryModalProps) {
  const [sessionNote, setSessionNote] = useState('');
  const showRepsKpi = summary.tonnageKg === 0 && (summary.totalReps ?? 0) > 0;
  const tonnageLabel = showRepsKpi
    ? `${summary.totalReps} reps`
    : summary.tonnageKg >= 1000
      ? `${r1(summary.tonnageKg / 1000)} t`
      : `${Math.round(summary.tonnageKg)} kg`;
  const routineSet = new Set(routineExNames.map((n) => norm(n)));
  const extras = summary.day !== 'Libre' ? (summary.extraExercises ?? []) : [];
  const subtitleSuffix = summary.durationMin != null
    ? `${summary.durationMin} min`
    : summary.date
      ? fmtDate(summary.date)
      : null;
  const subtitleText = subtitleSuffix ? `${tDayName(summary.day)} · ${subtitleSuffix}` : tDayName(summary.day);

  const handleConfirm = () => {
    const trimmed = sessionNote.trim();
    if (trimmed && summary.sessionId && onSaveSessionNote) {
      onSaveSessionNote(summary.sessionId, trimmed);
    }
    onClose();
  };

  const buildCopyText = () => {
    const lines = [
      `${subtitleText} · ${summary.sets} ${t('modal.wsSets').toLowerCase()} · ${tonnageLabel}`,
    ];
    if (summary.prNames.length > 0) {
      lines.push(`PRs: ${summary.prNames.join(' · ')}`);
    }
    if (summary.exerciseItems?.length) {
      lines.push('');
      for (const ex of summary.exerciseItems) {
        lines.push(`- ${ex.name}: ${ex.setsSummary}${ex.isPr ? ' (PR)' : ''}`);
      }
    }
    return lines.join('\n');
  };

  return (
    <ModalShell
      id="workout-summary-modal"
      labelledBy="workoutSummaryTitle"
      panelClass="max-w-md border-emeraldGreen/35 p-5 space-y-4"
      closeOnBackdrop={sessionNote.trim().length === 0}
      onClose={onClose}
    >
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emeraldGreen/15 text-positive">
            <Icon name="check" className="h-6 w-6" />
          </div>
          <div>
            <h2 id="workoutSummaryTitle" class="text-lg font-extrabold text-ink">{t('modal.wsTitle')}</h2>
            <p class="text-xs text-gray-400 tabular-nums">{subtitleText}</p>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <CopyButton getText={buildCopyText} ariaLabel={t('modal.wsCopyAria')} />
          <button type="button" aria-label={t('modal.wsCloseAria')} class="icon-btn" onClick={onClose}>
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div class="grid grid-cols-3 divide-x divide-line border-y border-line py-3 text-center">
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.sdExercises')}</span>
          <span class="tabular-nums text-lg font-extrabold text-ink">{summary.exercises}</span>
          {summary.plannedExercises != null && summary.plannedExercises > 0 && (
            <span class="block text-[11px] text-gray-400 tabular-nums">
              {t('modal.wsPlanCount', { done: summary.exercises, planned: summary.plannedExercises })}
            </span>
          )}
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{t('modal.wsSets')}</span>
          <span class="tabular-nums text-lg font-extrabold text-positive">{summary.sets}</span>
          {summary.prevSetsDelta && (
            <span class={`block text-[11px] tabular-nums ${deltaToneCls(summary.prevSetsDelta.tone)}`}>{summary.prevSetsDelta.label}</span>
          )}
        </div>
        <div class="px-2">
          <span class="block text-[11px] text-gray-400">{showRepsKpi ? t('modal.sdTotalReps') : t('modal.wsWeightMoved')}</span>
          <span class="tabular-nums text-lg font-extrabold text-accent-text">{tonnageLabel}</span>
          {summary.prevVolumeDelta && (
            <span class={`block text-[11px] tabular-nums ${deltaToneCls(summary.prevVolumeDelta.tone)}`}>{summary.prevVolumeDelta.label}</span>
          )}
        </div>
      </div>

      {summary.prNames.length > 0 ? (
        <div class="border-l-4 border-emeraldGreen bg-emeraldGreen/10 px-3 py-2.5 space-y-1">
          <p class="text-xs font-bold text-positive tabular-nums">{t('modal.wsPrTitle', { n: summary.prNames.length })}</p>
          <p class="text-xs text-gray-200">
            {summary.prNames.slice(0, 4).join(' · ')}
            {summary.prNames.length > 4 ? t('modal.wsPrMore', { n: summary.prNames.length - 4 }) : ''}
          </p>
        </div>
      ) : !summary.exerciseItems?.length ? (
        <p class="text-xs text-gray-400">{t('modal.wsDoneFallback')}</p>
      ) : null}

      {summary.exerciseItems && summary.exerciseItems.length > 0 && (
        <section aria-label={t('modal.wsExTitle')} class="space-y-1.5 border-t border-line pt-3">
          <div class="flex items-baseline justify-between gap-2">
            <h3 class="text-xs font-bold uppercase tracking-wide text-gray-300">{t('modal.wsExTitle')}</h3>
            <span class="text-[11px] text-gray-400">{t('modal.wsVsPrev')}</span>
          </div>
          <div class="divide-y divide-line max-h-48 overflow-y-auto pr-3">
            {summary.exerciseItems.map((ex, idx) => (
              <div key={`${ex.name}-${idx}`} class="flex items-center justify-between gap-3 py-2 text-xs">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="truncate font-semibold text-gray-100">{ex.name}</span>
                    {ex.isPr && (
                      <span class="shrink-0 rounded bg-emeraldGreen/15 px-1.5 py-0.5 text-[11px] font-bold text-positive">
                        PR
                      </span>
                    )}
                  </div>
                  <div class="truncate text-[11px] text-gray-400 tabular-nums">{ex.setsSummary}</div>
                </div>
                <div class="shrink-0 text-right tabular-nums">
                  <span class={`block font-bold ${deltaToneCls(ex.tone)}`}>{ex.deltaLabel}</span>
                  <span class="block text-[11px] text-gray-400">
                    {ex.tonnageKg > 0 ? `${Math.round(ex.tonnageKg).toLocaleString(getIntlLocale())} kg` : `${ex.totalReps} reps`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {extras.length > 0 && (
        <div class="border-y border-line py-3 space-y-2">
          <div>
            <p class="text-xs font-bold text-ink">{t('modal.wsExtraTitle', { day: tDayName(summary.day) })}</p>
            <p class="text-[11px] text-gray-400">{t('modal.wsExtraSub')}</p>
          </div>
          <div class="divide-y divide-line">
            {extras.map((ex) => {
              const inRoutine = routineSet.has(norm(ex.name));
              return (
                <div key={ex.name} class="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs">
                  <span class="min-w-0 truncate text-gray-200">{ex.name} <span class="text-gray-400 tabular-nums">({ex.sets}×{ex.reps})</span></span>
                  {inRoutine ? (
                    <span class="inline-flex items-center gap-1 shrink-0 font-semibold text-positive">
                      {t('modal.wsInRoutine')} <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                  ) : onAddExtraToRoutine ? (
                    <button type="button" class="btn-sm shrink-0" onClick={() => onAddExtraToRoutine(summary.day, ex.name, ex.sets, ex.reps)}>
                      {t('modal.wsPinBtn', { day: tDayName(summary.day) })}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {summary.sessionId && onSaveSessionNote && (
        <div class="space-y-1">
          <label for="workoutSummaryNote" class="block text-xs font-bold text-gray-300">
            {t('modal.wsNoteLabel')}
          </label>
          <textarea
            id="workoutSummaryNote"
            rows={2}
            value={sessionNote}
            placeholder={t('modal.wsNotePh')}
            class="inp w-full resize-none text-base sm:text-sm"
            onInput={(e) => setSessionNote(e.currentTarget.value)}
          />
        </div>
      )}

      <div class="flex justify-end pt-1">
        <button type="button" class="btn-primary w-full sm:w-auto" onClick={handleConfirm}>
          {sessionNote.trim() ? t('modal.wsSaveContinue') : t('modal.wsContinue')}
        </button>
      </div>
    </ModalShell>
  );
}
