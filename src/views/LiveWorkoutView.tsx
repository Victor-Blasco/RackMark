import { useEffect, useRef, useState } from 'preact/hooks';
import { Collapsible } from '../components/common/Collapsible';
import { Icon } from '../components/common/Icon';
import { ExerciseCard } from '../components/workout/ExerciseCard';
import { ExerciseHistoryDrawer } from '../components/workout/ExerciseHistoryDrawer';
import { ExercisePickerSheet } from '../components/workout/ExercisePickerSheet';
import { LiveExerciseMenu } from '../components/workout/LiveExerciseMenu';
import { LiveHeader } from '../components/workout/LiveHeader';
import { AllDoneBanner, PrevCompletedBanner } from '../components/workout/LiveStatusBanners';
import { RestTimerBar } from '../components/workout/RestTimerBar';
import { RoutineDayPicker } from '../components/workout/RoutineDayPicker';
import { findAnalyzedExercise } from '../lib/analysis';
import { isNativeAndroid } from '../lib/nativeBridge';
import { useWakeLock } from '../hooks/useWakeLock';
import { useAppStore } from '../store/appStore';
import { buildDayPickerItems, buildLiveWorkoutViewModel } from '../store/workoutSelectors';
import { quickExSuggestions } from '../store/exerciseCatalog';
import type { State } from '../ui/shared';

interface LiveWorkoutViewProps {
  /** Estado explícito opcional (permite renderizado aislado en tests). */
  state?: State;
}

/**
 * Vista principal de entrenamiento `En vivo`: muestra selector de rutina o un único ejercicio activo.
 */
export function LiveWorkoutView({ state: propState }: LiveWorkoutViewProps) {
  const { state: storeState, live: actions, plan, setTab } = useAppStore();
  const state = propState ?? storeState;
  const live = state.liveWorkout;

  const lastModeRef = useRef<'add' | 'swap' | 'superset'>('add');
  const lastPickerDataRef = useRef<ReturnType<typeof quickExSuggestions> | null>(null);
  const [inspectEx, setInspectEx] = useState<string | null>(null);
  if (live?.pickerMode) lastModeRef.current = live.pickerMode;
  const pickerOpen = Boolean(live?.pickerMode);
  useWakeLock(Boolean(live && !isNativeAndroid()));

  useEffect(() => {
    if (!live || !pickerOpen) setInspectEx(null);
  }, [live, pickerOpen]);

  if (!live) {
    return (
      <RoutineDayPicker
        items={buildDayPickerItems(state)}
        onStartWorkout={(day) => actions.start(day)}
        onGoToLog={() => setTab('log')}
        onCreateRoutine={plan.openRoutineModalNew}
      />
    );
  }

  const vm = buildLiveWorkoutViewModel(state, live);
  const pickerMode = live.pickerMode ?? lastModeRef.current;
  if (pickerOpen) {
    lastPickerDataRef.current = quickExSuggestions(
      state, live.day, live.exercises.map((e) => e.name), 8, pickerMode === 'swap' ? vm.currentEx?.name : undefined,
    );
  }
  const pickerData = lastPickerDataRef.current;
  const secondarySave = vm.allDone || (!vm.currentEx && !pickerOpen);

  return (
    <div class="mx-auto max-w-xl space-y-3">
      <div>
        <LiveHeader
          day={live.day} dayColor={vm.dayColor} curIdx={vm.curIdx} total={vm.total}
          doneSetsCount={vm.doneSetsCount} totalSetsCount={vm.totalSetsCount} elapsedLabel={vm.elapsedLabel}
          tonnageKg={vm.tonnageKg} menuOpen={Boolean(live.exMenuOpen)} secondarySave={secondarySave}
          onToggleMenu={actions.toggleMenu} onSave={() => void actions.save()} onDiscard={() => void actions.discard()}
        />

        <LiveExerciseMenu
          open={Boolean(live.exMenuOpen)} curIdx={vm.curIdx} doneExCount={vm.doneExCount} items={vm.menuItems}
          onToggleMenu={actions.toggleMenu} onSelectExercise={actions.selectExercise} onOpenAddPicker={() => actions.openPicker('add')}
          onDiscard={() => void actions.discard()}
        />
      </div>

      {vm.prevBannerEx && vm.prevIdx != null && (
        <PrevCompletedBanner
          prevIdx={vm.prevIdx} prevName={vm.prevBannerEx.name} summary={vm.prevSummary}
          onGoBack={() => actions.selectExercise(vm.prevIdx!)} onAddExtraSet={actions.addExtraSetPrev} onDismiss={actions.clearPrevBanner}
        />
      )}

      {vm.allDone && (
        <AllDoneBanner
          doneExCount={vm.doneExCount} doneSetsCount={vm.doneSetsCount} elapsedLabel={vm.elapsedLabel}
          onSave={() => void actions.save()} onAddExercise={() => actions.openPicker('add')}
        />
      )}

      <RestTimerBar
        restUntil={live.restUntil}
        restPausedRemSec={live.restPausedRemSec}
        targetRestSec={vm.activeRestSec}
        onAdjust={actions.adjustRest}
        onTogglePause={actions.togglePauseRest}
        onStart={actions.startRest}
        onStop={actions.stopRest}
      />

      <Collapsible open={pickerOpen}>
        {pickerData && (
          <ExercisePickerSheet mode={pickerMode} currentExName={vm.currentEx?.name} available={pickerData.avail} quickSuggestions={pickerData.quick} settings={state.settings} query={live.pickerQuery ?? ''} onQueryChange={actions.setPickerQuery} onPick={actions.pickExercise} onInspect={setInspectEx} onClose={() => { setInspectEx(null); actions.closePicker(); }} />
        )}
      </Collapsible>

      {!vm.currentEx && !pickerOpen && (
        <div class="rounded-2xl border border-white/10 bg-cardDark p-5 text-center space-y-3">
          <p class="text-sm text-gray-300">Esta rutina todavía no tiene ejercicios añadidos.</p>
          <button type="button" class="btn-primary min-h-[44px]" onClick={() => actions.openPicker('add')}>
            <Icon name="plus" className="h-4 w-4" /> Añadir primer ejercicio al entreno
          </button>
        </div>
      )}

      {vm.currentEx && vm.activeCtx && (
        <div data-tour="live-active-ex">
          <ExerciseCard
            curIdx={vm.curIdx}
            exercise={vm.currentEx}
            ctx={vm.activeCtx}
            targetRestSec={vm.activeRestSec}
            settings={state.settings}
            supersetPartner={vm.supersetPartner}
            supersetCandidates={vm.supersetCandidates}
            actions={actions}
          />
        </div>
      )}

      {vm.total > 1 && (
        <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
          <button type="button" class="flex min-h-[44px] items-center justify-center gap-1 rounded-lg text-xs sm:text-sm font-semibold text-gray-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue disabled:opacity-30" disabled={vm.curIdx === 0} onClick={actions.prevExercise}>
            <Icon name="caretLeft" className="h-4 w-4" /> Anterior
          </button>
          <button type="button" class="flex min-h-[44px] items-center justify-center gap-1 rounded-lg text-xs sm:text-sm font-semibold text-gray-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue disabled:opacity-30" disabled={vm.curIdx >= vm.total - 1} onClick={actions.nextExercise}>
            Siguiente <Icon name="caretRight" className="h-4 w-4" />
          </button>
        </div>
      )}

      <ExerciseHistoryDrawer
        open={Boolean(inspectEx)}
        exName={inspectEx ?? ''}
        hist={inspectEx ? findAnalyzedExercise(state.analysis, inspectEx) : undefined}
        settings={state.settings}
        fixedNote={inspectEx ? state.settings.notes[inspectEx]?.trim() : undefined}
        actionLabel={inspectEx ? (pickerMode === 'swap' ? `Cambiar por ${inspectEx}` : `Añadir ${inspectEx}`) : undefined}
        onAction={inspectEx ? () => {
          const picked = inspectEx;
          setInspectEx(null);
          void actions.pickExercise(picked);
        } : undefined}
        onClose={() => setInspectEx(null)}
      />
    </div>
  );
}
