package app.rackmark.gym.wear.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.pager.HorizontalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.foundation.rememberSwipeToDismissBoxState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.HorizontalPageIndicator
import androidx.wear.compose.material3.HorizontalPagerScaffold
import androidx.wear.compose.material3.TimeText
import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.live.FinishedSessionSummary
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.sync.WorkoutSyncStatus
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.ui.live.ExercisePickerScreen
import app.rackmark.gym.wear.ui.live.LiveSessionDoneScreen
import app.rackmark.gym.wear.ui.live.LiveWorkoutHost
import kotlinx.coroutines.launch

private sealed interface PendingWorkoutStart {
    data class Routine(val routine: WearRoutine, val startIdx: Int) : PendingWorkoutStart
    data class Free(val firstEntry: CatalogEntry?) : PendingWorkoutStart
}

private sealed interface WearRoute {
    data object Home : WearRoute
    data class Preview(val routine: WearRoutine) : WearRoute
    data object FreePicker : WearRoute
    data class Countdown(val title: String, val pending: PendingWorkoutStart) : WearRoute
}

@Composable
fun RackMarkWearApp(
    snapshot: WearSnapshot?,
    activeSession: LiveSessionState?,
    finishedSummary: FinishedSessionSummary?,
    finishedSyncStatus: WorkoutSyncStatus,
    pendingSyncCount: Int,
    refreshing: Boolean,
    onRetrySync: () -> Unit,
    onRetryUpload: () -> Unit,
    onOpenOnPhone: suspend (String) -> Boolean,
    onStartRoutine: (WearRoutine, Int) -> Unit,
    onStartFreeWorkout: (CatalogEntry?) -> Unit,
    onCompleteSet: () -> Unit,
    onAdjustRest: (Int) -> Unit,
    onSkipRest: () -> Unit,
    onUpdateSet: (Int, Int, LiveSet) -> Unit,
    onAddSet: (Int) -> Unit,
    onAddDropSet: (Int, Int) -> Unit,
    onRemoveSet: (Int, Int) -> Unit,
    onLinkSuperset: (Int, Int) -> Unit,
    onUnlinkSuperset: (Int) -> Unit,
    onUpdateNote: (Int, String) -> Unit,
    onSelectExercise: (Int) -> Unit,
    onNextExercise: () -> Unit,
    onSwapExercise: (Int, CatalogEntry) -> Unit,
    onAddExercise: (CatalogEntry) -> Unit,
    onTogglePause: () -> Unit,
    onFinishSession: () -> Unit,
    onDiscardSession: () -> Unit = {},
    onDismissSummary: () -> Unit,
) {
    var route by remember { mutableStateOf<WearRoute>(WearRoute.Home) }
    var showTimeText by remember { mutableStateOf(true) }
    val pagerState = rememberPagerState(initialPage = 0, pageCount = { 2 })
    val scope = rememberCoroutineScope()

    AppScaffold(
        containerColor = PolarColors.Background,
        contentColor = PolarColors.Ink,
        timeText = { if (showTimeText) TimeText() },
    ) {
        when {
            finishedSummary != null -> {
                BackHandler(enabled = true) {
                    route = WearRoute.Home
                    onDismissSummary()
                }
                LiveSessionDoneScreen(
                    summary = finishedSummary,
                    syncStatus = finishedSyncStatus,
                    onRetryUpload = onRetryUpload,
                    onOpenOnPhone = { onOpenOnPhone(finishedSummary.sessionId) },
                    onDone = {
                        route = WearRoute.Home
                        onDismissSummary()
                    },
                )
            }

            activeSession != null -> {
                LiveWorkoutHost(
                    session = activeSession,
                    snapshot = snapshot,
                    onCompleteSet = onCompleteSet,
                    onAdjustRest = onAdjustRest,
                    onSkipRest = onSkipRest,
                    onUpdateSet = onUpdateSet,
                    onAddSet = onAddSet,
                    onAddDropSet = onAddDropSet,
                    onRemoveSet = onRemoveSet,
                    onLinkSuperset = onLinkSuperset,
                    onUnlinkSuperset = onUnlinkSuperset,
                    onUpdateNote = onUpdateNote,
                    onSelectExercise = onSelectExercise,
                    onNextExercise = onNextExercise,
                    onSwapExercise = onSwapExercise,
                    onAddExercise = onAddExercise,
                    onTogglePause = onTogglePause,
                    onFinishSession = onFinishSession,
                    onDiscardSession = onDiscardSession,
                    onTimeTextVisibilityChanged = { visible -> showTimeText = visible },
                )
            }

            else -> when (val current = route) {
                is WearRoute.Home -> {
                    BackHandler(enabled = pagerState.currentPage > 0) {
                        scope.launch { pagerState.animateScrollToPage(0) }
                    }
                    HorizontalPagerScaffold(
                        pagerState = pagerState,
                        pageIndicator = {
                            HorizontalPageIndicator(
                                pagerState = pagerState,
                                selectedColor = PolarColors.Accent,
                                unselectedColor = PolarColors.Border,
                            )
                        },
                    ) {
                        HorizontalPager(
                            state = pagerState,
                            beyondViewportPageCount = 1,
                            modifier = Modifier.fillMaxSize(),
                        ) { page ->
                            AnimatedPage(pageIndex = page, pagerState = pagerState) {
                                when (page) {
                                    0 -> HomeSummaryScreen(
                                        snapshot = snapshot,
                                        refreshing = refreshing,
                                        pendingSyncCount = pendingSyncCount,
                                        onRetryUpload = onRetryUpload,
                                        onGoTrain = {
                                            scope.launch { pagerState.animateScrollToPage(1) }
                                        },
                                        onRetrySync = onRetrySync,
                                    )
                                    else -> HomeTrainScreen(
                                        snapshot = snapshot,
                                        onSelectRoutine = { routine ->
                                            route = WearRoute.Preview(routine)
                                        },
                                        onStartFreeWorkout = {
                                            if (snapshot?.catalog.isNullOrEmpty()) {
                                                route = WearRoute.Countdown(
                                                    title = "Entreno libre",
                                                    pending = PendingWorkoutStart.Free(null),
                                                )
                                            } else {
                                                route = WearRoute.FreePicker
                                            }
                                        },
                                    )
                                }
                            }
                        }
                    }
                }

                is WearRoute.Preview -> {
                    BackHandler(enabled = true) { route = WearRoute.Home }
                    val dismissState = rememberSwipeToDismissBoxState()
                    BasicSwipeToDismissBox(
                        state = dismissState,
                        onDismissed = { route = WearRoute.Home },
                    ) { isBackground ->
                        if (!isBackground) {
                            RoutinePreviewScreen(
                                routine = current.routine,
                                onStartFrom = { idx ->
                                    route = WearRoute.Countdown(
                                        title = current.routine.name,
                                        pending = PendingWorkoutStart.Routine(current.routine, idx),
                                    )
                                },
                            )
                        } else {
                            Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                        }
                    }
                }

                is WearRoute.FreePicker -> {
                    BackHandler(enabled = true) { route = WearRoute.Home }
                    val dismissState = rememberSwipeToDismissBoxState()
                    BasicSwipeToDismissBox(
                        state = dismissState,
                        onDismissed = { route = WearRoute.Home },
                    ) { isBackground ->
                        if (!isBackground) {
                            ExercisePickerScreen(
                                title = "Entreno libre",
                                catalog = snapshot?.catalog.orEmpty(),
                                onSelect = { entry ->
                                    route = WearRoute.Countdown(
                                        title = entry.name,
                                        pending = PendingWorkoutStart.Free(entry),
                                    )
                                },
                            )
                        } else {
                            Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                        }
                    }
                }

                is WearRoute.Countdown -> {
                    BackHandler(enabled = true) { route = WearRoute.Home }
                    val dismissState = rememberSwipeToDismissBoxState()
                    BasicSwipeToDismissBox(
                        state = dismissState,
                        onDismissed = { route = WearRoute.Home },
                    ) { isBackground ->
                        if (!isBackground) {
                            WorkoutCountdownScreen(
                                title = current.title,
                                onFinished = {
                                    route = WearRoute.Home
                                    when (val pending = current.pending) {
                                        is PendingWorkoutStart.Routine -> onStartRoutine(pending.routine, pending.startIdx)
                                        is PendingWorkoutStart.Free -> onStartFreeWorkout(pending.firstEntry)
                                    }
                                },
                            )
                        } else {
                            Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                        }
                    }
                }
            }
        }
    }
}
