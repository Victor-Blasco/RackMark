import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../i18n';
import type { ExSession } from '../../lib/analysis';
import { matchPrevSetsByRole } from '../../store/draftSetHelpers';
import { computeSetPrBadges } from '../../store/sessionProgress';
import { cycleExerciseWeightStep, getExerciseWeightStep, nextWeightStepValue } from '../../store/weightStepStorage';
import type { LoadType, SetKind, SetRec, Settings } from '../../types';
import { fmtMMSS } from '../../ui/restAudio';
import { r1 } from '../../ui/shared';
import { Collapsible } from '../common/Collapsible';
import { Icon } from '../common/Icon';
import { SetRow } from './SetRow';

interface WorkoutSetsSectionProps {
  /** Nombre del ejercicio actual. */
  exName: string;
  /** Lista de series editables del ejercicio. */
  sets: SetRec[];
  /** Series de la sesión anterior para mostrar referencia por fila. */
  prevSets?: SetRec[];
  /** Sesiones históricas anteriores al día actual para detectar badges PR por serie. */
  prevSessions?: ExSession[];
  /** Destaca la primera serie pendiente (usado en `En vivo`). */
  highlightActiveSet?: boolean;
  /** Nota de la sesión actual para este ejercicio. */
  note: string;
  /** Tipo de carga del ejercicio para etiquetar la columna de peso. */
  loadType: LoadType;
  /** Indica si el ejercicio se mide por tiempo (segundos). */
  isTimed?: boolean;
  /** Habilita el cronómetro compartido compacto bajo la tabla en `En vivo`. */
  enableStopwatch?: boolean;
  /** Indica si el ejercicio es unilateral (`c/lado`). */
  isUnilateral?: boolean;
  /** Descanso objetivo en segundos para el placeholder de cada serie. */
  targetRestSec: number;
  /** Ajustes del usuario para leer el incremento de peso sincronizado por ejercicio. */
  settings?: Settings;
  /** Persiste el nuevo incremento de peso elegido para el ejercicio en `Settings`. */
  onChangeWeightStep?: (step: number) => void;
  /** Reinicia el estado de los desplegables al cambiar de ejercicio (útil en `En vivo`). */
  resetOnExerciseChange?: boolean;
  /** Ajusta el peso sumando o restando un delta. */
  onStepWeight: (si: number, delta: number) => void;
  /** Actualiza el peso al escribir o confirmar al perder foco. */
  onWeightChange: (si: number, raw: string, finalize: boolean) => void;
  /** Ajusta las repeticiones sumando o restando un delta. */
  onStepReps: (si: number, delta: number) => void;
  /** Actualiza las repeticiones al escribir o confirmar al perder foco. */
  onRepsChange: (si: number, raw: string, finalize: boolean) => void;
  /** Actualiza el desglose opcional por lado (`rL` / `rR`) en ejercicios unilaterales. */
  onSideRepsChange?: (si: number, side: 'rL' | 'rR', raw: string) => void;
  /** Alterna el estado completado de la serie. */
  onToggleDone: (si: number, opts?: { deferAutoAdvance?: boolean }) => void;
  /** Actualiza el valor de RIR de la serie. */
  onRirChange: (si: number, raw: string) => void;
  /** Actualiza el descanso real en segundos de la serie. */
  onRestChange: (si: number, raw: string) => void;
  /** Cambia el tipo de serie (`S`, `W`, `F`). */
  onSelectKind: (si: number, kind: SetKind) => void;
  /** Añade una subserie drop inmediatamente debajo. */
  onAddDrop: (si: number, weightStep?: number) => void;
  /** Elimina la serie o subserie drop en el índice indicado. */
  onRemoveSet: (si: number) => void;
  /** Añade una nueva serie al final. */
  onAddSet: () => void;
  /** Actualiza la nota de hoy del ejercicio. */
  onUpdateNote: (note: string, finalize?: boolean) => void;
}

const PILL_BTN =
  'min-h-[44px] sm:min-h-[34px] inline-flex items-center rounded-xl border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue';

/**
 * Sección compartida de tabla de series (`SetRow`), toggles de `RIR · Desc.` y nota de sesión
 * reutilizada por `En vivo` (`ExerciseCard`) y `Registrar hecho` (`LogExerciseCard`).
 */
export function WorkoutSetsSection({
  exName,
  sets,
  prevSets,
  prevSessions,
  highlightActiveSet = false,
  note,
  loadType,
  isTimed = false,
  enableStopwatch = false,
  isUnilateral = false,
  targetRestSec,
  settings,
  onChangeWeightStep,
  resetOnExerciseChange = false,
  onStepWeight,
  onWeightChange,
  onStepReps,
  onRepsChange,
  onSideRepsChange,
  onToggleDone,
  onRirChange,
  onRestChange,
  onSelectKind,
  onAddDrop,
  onRemoveSet,
  onAddSet,
  onUpdateNote,
}: WorkoutSetsSectionProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [showSides, setShowSides] = useState(() => Boolean(isUnilateral && sets.some((s) => s.rL != null || s.rR != null)));
  const [noteOpen, setNoteOpen] = useState(() => Boolean(note.trim()));
  const [weightStep, setWeightStep] = useState(() => getExerciseWeightStep(exName, settings));
  const [savedNote, setSavedNote] = useState(note);
  const [draftNote, setDraftNote] = useState(note);
  const [noteFeedback, setNoteFeedback] = useState<string | null>(null);
  const [swStart, setSwStart] = useState<number | null>(null);
  const [swSec, setSwSec] = useState(0);
  const feedbackTimerRef = useRef<number | null>(null);
  const noteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (swStart == null) return;
    const tick = () => setSwSec(Math.max(0, Math.floor((Date.now() - swStart) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [swStart]);

  useEffect(() => {
    if (!isTimed || !enableStopwatch) {
      setSwStart(null);
      setSwSec(0);
    }
  }, [isTimed, enableStopwatch]);

  useEffect(() => {
    setSwStart(null);
    setSwSec(0);
  }, [exName]);

  useEffect(() => {
    setSavedNote(note);
    setDraftNote(note);
  }, [exName, note]);

  useEffect(() => {
    setWeightStep(getExerciseWeightStep(exName, settings));
  }, [exName, settings?.weightSteps]);

  useEffect(() => {
    if (!isUnilateral) setShowSides(false);
  }, [isUnilateral]);

  useEffect(() => {
    if (!resetOnExerciseChange) return;
    setShowDetails(false);
    setShowSides(Boolean(isUnilateral && sets.some((s) => s.rL != null || s.rR != null)));
    setNoteOpen(Boolean(note.trim()));
    setNoteFeedback(null);
  }, [exName, resetOnExerciseChange]);

  useEffect(() => () => {
    if (feedbackTimerRef.current != null) window.clearTimeout(feedbackTimerRef.current);
  }, []);

  const confirmNote = () => {
    const raw = noteInputRef.current?.value ?? draftNote;
    const trimmed = raw.trim();
    setSavedNote(trimmed);
    setDraftNote(trimmed);
    onUpdateNote(trimmed, true);
    setNoteOpen(false);
    setNoteFeedback(trimmed ? t('workout.noteSavedInline') : t('workout.noteClearedInline'));
    if (feedbackTimerRef.current != null) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setNoteFeedback(null);
      feedbackTimerRef.current = null;
    }, 2200);
  };

  const detailsCount = sets.filter((s) => s.rir != null || s.restSec != null).length;
  const sidesCount = sets.filter((s) => s.rL != null && s.rR != null && s.rL !== s.rR).length;
  const hasNote = Boolean(savedNote.trim());
  const hasNoteChange = draftNote.trim() !== savedNote.trim();
  const rowMeta = sets.map((s, si) => {
    let effIdx = 0;
    for (let j = 0; j <= si; j++) if (sets[j].kind !== 'W' && sets[j].kind !== 'D') effIdx++;
    let dropIdx = 0;
    for (let j = si; j >= 0 && sets[j].kind === 'D'; j--) dropIdx++;
    const tagLabel = s.kind === 'W' ? 'W' : s.kind === 'D' ? `↳D${dropIdx}` : `${s.kind === 'F' ? 'F' : 'S'}${effIdx}`;
    return { tagLabel, nextDropNum: dropIdx + 1 };
  });
  const firstUndoneIdx = sets.findIndex((s) => !s.done);
  const targetIdx = sets.length > 0 ? (firstUndoneIdx >= 0 ? firstUndoneIdx : sets.length - 1) : 0;
  const targetTag = rowMeta[targetIdx]?.tagLabel ?? 'S1';
  const matchedPrevSets = matchPrevSetsByRole(sets, prevSets);
  const prBadges = prevSessions?.length ? computeSetPrBadges(sets, prevSessions, loadType, isTimed) : null;
  const deferAutoAdvance = showDetails || showSides || noteOpen;

  const startStopwatch = () => {
    setSwSec(0);
    setSwStart(Date.now());
  };
  const cancelStopwatch = () => {
    setSwStart(null);
    setSwSec(0);
  };
  const stopAndLogStopwatch = () => {
    if (swStart == null) return;
    const elapsed = Math.max(1, Math.round((Date.now() - swStart) / 1000));
    setSwStart(null);
    setSwSec(0);
    onRepsChange(targetIdx, String(elapsed), true);
  };

  const colWeightLabel = loadType === 'weighted'
    ? t('workout.colWeightWeighted')
    : loadType === 'assisted'
      ? t('workout.colWeightAssisted')
      : t('workout.colWeightExt');

  return (
    <>
      <div>
        <div class="flex items-center gap-2 pl-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
          <span class="w-11 shrink-0 text-center">{t('workout.colType')}</span>
          <div class="flex-[1.35] flex justify-center">
            <button
              type="button"
              aria-label={t('workout.weightStepAria', { step: r1(weightStep) })}
              title={t('workout.weightStepTitle')}
              style={{ touchAction: 'manipulation' }}
              class="inline-flex min-h-[44px] sm:min-h-[28px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-gray-300 tabular-nums transition-colors hover:bg-subtle hover:text-ink active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={() => {
                if (onChangeWeightStep) {
                  const next = nextWeightStepValue(weightStep);
                  setWeightStep(next);
                  onChangeWeightStep(next);
                } else {
                  setWeightStep(cycleExerciseWeightStep(exName));
                }
              }}
            >
              <span>{colWeightLabel}</span>
              <span class="text-accent-text font-bold normal-case">±{r1(weightStep)}</span>
            </button>
          </div>
          <span class="flex-[0.95] text-center">
            {isTimed ? t('workout.secLabel') : t('workout.repsLabel')}
            {isUnilateral ? <span class="ml-1 font-normal normal-case text-gray-400">· {t('workout.unilateralShort')}</span> : null}
          </span>
          <span class="w-12 sm:w-20 shrink-0 text-center">{t('workout.colOk')}</span>
        </div>
        <div class="divide-y divide-line border-y border-line">
          {sets.map((s, si) => {
            const { tagLabel, nextDropNum } = rowMeta[si];
            return (
              <SetRow
                key={si}
                setIndex={si}
                tagLabel={tagLabel}
                nextDropNum={nextDropNum}
                canDelete={sets.length > 1}
                set={s}
                prevSet={matchedPrevSets[si]}
                isActive={Boolean(highlightActiveSet && si === firstUndoneIdx)}
                prKind={prBadges?.[si] ?? null}
                targetRestSec={targetRestSec}
                weightStep={weightStep}
                isTimed={isTimed}
                showDetails={showDetails}
                showSides={Boolean(isUnilateral && showSides && onSideRepsChange)}
                onStepWeight={(d) => onStepWeight(si, d)}
                onWeightChange={(raw, fin) => onWeightChange(si, raw, fin)}
                onStepReps={(d) => onStepReps(si, d)}
                onRepsChange={(raw, fin) => onRepsChange(si, raw, fin)}
                onSideRepsChange={onSideRepsChange ? (side, raw) => onSideRepsChange(si, side, raw) : undefined}
                onToggleDone={() => onToggleDone(si, { deferAutoAdvance })}
                onRirChange={(raw) => onRirChange(si, raw)}
                onRestChange={(raw) => onRestChange(si, raw)}
                onSelectKind={(k) => onSelectKind(si, k)}
                onAddDrop={() => onAddDrop(si, weightStep)}
                onRemoveDrop={() => onRemoveSet(si)}
              />
            );
          })}
        </div>
        {isTimed && enableStopwatch && sets.length > 0 && (
          <div class="flex items-center justify-between gap-2 pt-2">
            {swStart != null ? (
              <>
                <div class="flex min-w-0 items-center gap-2 text-accent-text">
                  <Icon name="timer" className="h-4 w-4 shrink-0" />
                  <span class="text-lg font-extrabold tabular-nums text-ink">{fmtMMSS(swSec)}</span>
                  <span class="text-xs font-semibold text-gray-400">{targetTag}</span>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    aria-label={t('common.cancel')}
                    style={{ touchAction: 'manipulation' }}
                    class="flex min-h-[44px] sm:min-h-[34px] w-11 sm:w-9 items-center justify-center rounded-xl border border-line-strong text-gray-300 hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                    onClick={cancelStopwatch}
                  >
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('workout.stopwatchStopAria', { n: targetIdx + 1 })}
                    style={{ touchAction: 'manipulation' }}
                    class="btn-primary-sm min-h-[44px] sm:min-h-[34px] px-3 tabular-nums"
                    onClick={stopAndLogStopwatch}
                  >
                    <Icon name="check" className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('workout.stopwatchLogShort', { tag: targetTag })}</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <span class="flex min-w-0 items-center gap-2 text-xs font-semibold text-gray-300">
                  <Icon name="timer" className="h-4 w-4 shrink-0 text-gray-400" />
                  <span class="truncate">{t('workout.stopwatchTarget', { tag: targetTag })}</span>
                </span>
                <button
                  type="button"
                  aria-label={t('workout.stopwatchStartAria', { n: targetIdx + 1 })}
                  style={{ touchAction: 'manipulation' }}
                  class="btn-sm min-h-[44px] sm:min-h-[34px] shrink-0 px-3"
                  onClick={startStopwatch}
                >
                  <Icon name="play" className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('workout.stopwatchStartShort')}</span>
                </button>
              </>
            )}
          </div>
        )}
        <Collapsible open={showDetails} keepMounted>
          <p class="px-0 pt-2 text-[11px] text-gray-400">{t('workout.rirHint')}</p>
        </Collapsible>
        {isUnilateral && onSideRepsChange && (
          <Collapsible open={showSides} keepMounted>
            <p class="px-0 pt-2 text-[11px] text-gray-400">{t('workout.sidesHint')}</p>
          </Collapsible>
        )}
      </div>

      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-3">
            <button
              type="button"
              class="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-1 text-xs sm:text-sm font-bold text-accent-text hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
              onClick={onAddSet}
            >
              <Icon name="plus" className="h-3.5 w-3.5" /> {t('workout.addSet')}
            </button>
            {sets.length > 1 && (
              <button
                type="button"
                aria-label={t('workout.removeLastSetAria', { name: exName })}
                class="inline-flex min-h-[44px] items-center rounded-lg px-1 text-xs font-semibold text-danger hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue"
                onClick={() => onRemoveSet(sets.length - 1)}
              >
                {t('workout.removeLastSet')}
              </button>
            )}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            {isUnilateral && onSideRepsChange && (
              <button
                type="button"
                aria-expanded={showSides ? 'true' : 'false'}
                title={t('workout.sidesTitle')}
                class={`${PILL_BTN} tabular-nums ${showSides ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-300 hover:text-ink'}`}
                onClick={() => setShowSides((v) => !v)}
              >
                {t('workout.sidesToggle')}{sidesCount > 0 ? ` · ${sidesCount}` : ''}
              </button>
            )}
            <button
              type="button"
              aria-expanded={showDetails ? 'true' : 'false'}
              title={t('workout.effortAndRestTitle')}
              class={`${PILL_BTN} tabular-nums ${showDetails ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-300 hover:text-ink'}`}
              onClick={() => setShowDetails((v) => !v)}
            >
              {t('workout.effortAndRest')}{detailsCount > 0 ? ` · ${detailsCount}` : ''}
            </button>
            <button
              type="button"
              aria-expanded={noteOpen ? 'true' : 'false'}
              class={`${PILL_BTN} gap-1 ${noteOpen || hasNote ? 'border-electricBlue bg-electricBlue/15 text-accent-text' : 'border-line text-gray-300 hover:text-ink'}`}
              onClick={() => setNoteOpen((v) => !v)}
            >
              {hasNote && <Icon name="check" className="h-3 w-3 text-positive" />}
              <span>{hasNote ? t('workout.todayNote') : t('workout.addTodayNote')}</span>
            </button>
          </div>
        </div>
        {noteFeedback && (
          <p role="status" aria-live="polite" class="state-swap-in flex items-center gap-2 text-xs font-semibold text-positive">
            <Icon name="check" className="h-3.5 w-3.5" />
            <span>{noteFeedback}</span>
          </p>
        )}
        <Collapsible open={noteOpen} keepMounted>
          <div class="flex items-center gap-2 p-1">
            <div class="min-w-0 flex-1">
              <input
                ref={noteInputRef}
                name="session-ex-note"
                autoComplete="off"
                class="inp placeholder-gray-400"
                enterKeyHint="done"
                value={draftNote}
                placeholder={t('workout.todayNotePlaceholder')}
                aria-label={t('workout.noteForAria', { name: exName })}
                onInput={(e) => {
                  const val = e.currentTarget.value;
                  setDraftNote(val);
                  onUpdateNote(val);
                }}
                onKeyDown={(e) => {
                  if (e.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    confirmNote();
                  }
                }}
              />
            </div>
            {hasNoteChange && (
              <button
                type="button"
                class="btn-sm min-h-[44px] sm:min-h-[34px] shrink-0 border-emeraldGreen/40 text-positive hover:border-emeraldGreen"
                onClick={confirmNote}
              >
                <Icon name="check" className="h-3.5 w-3.5" />
                {t('common.save')}
              </button>
            )}
          </div>
        </Collapsible>
      </div>
    </>
  );
}
