import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { Icon } from '../components/common/Icon';
import { ExerciseCard } from '../components/workout/ExerciseCard';
import { ExerciseHistoryDrawer } from '../components/workout/ExerciseHistoryDrawer';
import { ExercisePickerSheet } from '../components/workout/ExercisePickerSheet';
import { LiveExerciseMenu } from '../components/workout/LiveExerciseMenu';
import { LiveHeader } from '../components/workout/LiveHeader';
import { AllDoneBanner, PrevCompletedBanner } from '../components/workout/LiveStatusBanners';
import { RestTimerBar } from '../components/workout/RestTimerBar';
import { RoutineDayPicker } from '../components/workout/RoutineDayPicker';
import { WearHandoffBanner } from '../components/workout/WearHandoffBanner';
import { findAnalyzedExercise } from '../lib/analysis';
import { isNativeAndroid } from '../lib/nativeBridge';
import { useCloseWatcher } from '../hooks/useCloseWatcher';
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
  const { state: storeState, live: actions, plan, setTab, adoptRemoteWear } = useAppStore();
  const state = propState ?? storeState;
  const live = state.liveWorkout;
  const remoteWear = state.remoteWearLive?.status === 'active' ? state.remoteWearLive : undefined;

  const [inspectEx, setInspectEx] = useState<string | null>(null);
  const pickerOpen = Boolean(live?.pickerMode);
  useWakeLock(Boolean(live && !isNativeAndroid()));
  useCloseWatcher(pickerOpen, () => actions.closePicker());
  useCloseWatcher(Boolean(live?.exMenuOpen), () => actions.toggleMenu());

  useEffect(() => {
    if (!live || !pickerOpen) setInspectEx(null);
  }, [live, pickerOpen]);

  if (!live) {
    return (
      <div class="mx-auto max-w-xl space-y-4">
        {remoteWear && (
          <WearHandoffBanner remote={remoteWear} onContinue={adoptRemoteWear} />
        )}
        <RoutineDayPicker
          items={buildDayPickerItems(state)}
          onStartWorkout={(day) => actions.start(day)}
          onGoToLog={() => setTab('log')}
          onCreateRoutine={plan.openRoutineModalNew}
          onOpenWizard={plan.openWizard}
        />
      </div>
    );
  }

  const vm = buildLiveWorkoutViewModel(state, live);
  const pickerMode = live.pickerMode ?? 'add';
  const pickerData = pickerOpen
    ? quickExSuggestions(
        state, live.day, live.exercises.map((e) => e.name), 8, pickerMode === 'swap' ? vm.currentEx?.name : undefined,
      )
    : null;
  const secondarySave = vm.allDone || !vm.currentEx;
  const highlightNext = Boolean(vm.activeCtx?.allDoneInEx && !vm.allDone && vm.nextPendingEx);

  return (
    <div class="mx-auto max-w-xl space-y-4">
      {remoteWear && remoteWear.sessionId !== live.sessionId && (
        <WearHandoffBanner remote={remoteWear} mode="conflict" onContinue={adoptRemoteWear} />
      )}
      <div class="relative z-20">
        <LiveHeader
          day={live.day} dayColor={vm.dayColor} curIdx={vm.curIdx} total={vm.total}
          doneSetsCount={vm.doneSetsCount} totalSetsCount={vm.totalSetsCount} elapsedLabel={vm.elapsedLabel}
          startedAt={live.startedAt}
          tonnageKg={vm.tonnageKg} hr={live.hr} menuOpen={Boolean(live.exMenuOpen)} secondarySave={secondarySave}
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
        restTotalSec={live.restTotalSec}
        onAdjust={actions.adjustRest}
        onTogglePause={actions.togglePauseRest}
        onStart={actions.startRest}
        onStop={actions.stopRest}
      />

      {!vm.currentEx && (
        <div class="rounded-2xl border border-line bg-cardDark p-4 text-center space-y-4">
          <p class="text-sm text-gray-300">{t('workout.emptyRoutine')}</p>
          <button type="button" class="btn-primary min-h-[44px]" onClick={() => actions.openPicker('add')}>
            <Icon name="plus" className="h-4 w-4" /> {t('workout.addFirstEx')}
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
            sessionDate={live.date}
            settings={state.settings}
            supersetPartner={vm.supersetPartner}
            supersetCandidates={vm.supersetCandidates}
            actions={actions}
          />
        </div>
      )}

      {vm.total > 1 && (
        <div class="grid grid-cols-2 gap-2 pt-3 border-t border-line">
          <button type="button" class="flex min-h-[44px] items-center justify-center gap-1 rounded-lg text-xs sm:text-sm font-semibold text-gray-300 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue disabled:opacity-30" disabled={vm.curIdx === 0} onClick={actions.prevExercise}>
            <Icon name="caretLeft" className="h-4 w-4" /> {t('workout.prevEx')}
          </button>
          <button
            type="button"
            class={`flex min-h-[44px] items-center justify-center gap-1 rounded-lg px-2 text-xs sm:text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electricBlue disabled:opacity-30 ${highlightNext ? 'border border-electricBlue/50 bg-electricBlue/15 text-accent-text hover:bg-electricBlue/20' : 'text-gray-300 hover:text-ink'}`}
            disabled={!highlightNext && vm.curIdx >= vm.total - 1}
            onClick={() => (highlightNext && vm.nextPendingEx ? actions.selectExercise(vm.nextPendingEx.idx) : actions.nextExercise())}
          >
            <span class="truncate">{highlightNext && vm.nextPendingEx ? t('workout.nextExNamed', { name: vm.nextPendingEx.name }) : t('workout.nextEx')}</span>
            <Icon name="caretRight" className="h-4 w-4 shrink-0" />
          </button>
        </div>
      )}

      {pickerOpen && pickerData && (
        <ExercisePickerSheet
          mode={pickerMode}
          currentExName={vm.currentEx?.name}
          available={pickerData.avail}
          quickSuggestions={pickerData.quick}
          recentExercises={pickerData.recent}
          settings={state.settings}
          query={live.pickerQuery ?? ''}
          onQueryChange={actions.setPickerQuery}
          onPick={actions.pickExercise}
          onInspect={setInspectEx}
          onClose={() => { setInspectEx(null); actions.closePicker(); }}
        />
      )}

      <ExerciseHistoryDrawer
        open={Boolean(inspectEx)}
        exName={inspectEx ?? ''}
        hist={inspectEx ? findAnalyzedExercise(state.analysis, inspectEx) : undefined}
        settings={state.settings}
        fixedNote={inspectEx ? state.settings.notes[inspectEx]?.trim() : undefined}
        actionLabel={inspectEx ? (pickerMode === 'swap' ? t('workout.changeFor', { name: inspectEx }) : t('workout.addName', { name: inspectEx })) : undefined}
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
