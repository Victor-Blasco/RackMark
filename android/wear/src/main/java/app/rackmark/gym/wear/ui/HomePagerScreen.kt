package app.rackmark.gym.wear.ui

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
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.ui.live.ExercisePickerScreen
import app.rackmark.gym.wear.ui.live.LiveSessionDoneScreen
import app.rackmark.gym.wear.ui.live.LiveWorkoutHost
import kotlinx.coroutines.launch

private sealed interface WearRoute {
    data object Home : WearRoute
    data class Preview(val routine: WearRoutine) : WearRoute
    data object FreePicker : WearRoute
}

@Composable
fun RackMarkWearApp(
    snapshot: WearSnapshot?,
    activeSession: LiveSessionState?,
    finishedSummary: FinishedSessionSummary?,
    refreshing: Boolean,
    onRetrySync: () -> Unit,
    onStartRoutine: (WearRoutine, Int) -> Unit,
    onStartFreeWorkout: (CatalogEntry?) -> Unit,
    onCompleteSet: () -> Unit,
    onAdjustRest: (Int) -> Unit,
    onSkipRest: () -> Unit,
    onUpdateSet: (Int, Int, LiveSet) -> Unit,
    onAddSet: (Int) -> Unit,
    onUpdateNote: (Int, String) -> Unit,
    onSelectExercise: (Int) -> Unit,
    onNextExercise: () -> Unit,
    onSwapExercise: (Int, CatalogEntry) -> Unit,
    onAddExercise: (CatalogEntry) -> Unit,
    onTogglePause: () -> Unit,
    onFinishSession: () -> Unit,
    onDismissSummary: () -> Unit,
) {
    var route by remember { mutableStateOf<WearRoute>(WearRoute.Home) }
    val pagerState = rememberPagerState(initialPage = 0, pageCount = { 2 })
    val scope = rememberCoroutineScope()

    AppScaffold(
        containerColor = PolarColors.Background,
        contentColor = PolarColors.Ink,
        timeText = { TimeText() },
    ) {
        when {
            finishedSummary != null -> {
                LiveSessionDoneScreen(
                    summary = finishedSummary,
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
                    onUpdateNote = onUpdateNote,
                    onSelectExercise = onSelectExercise,
                    onNextExercise = onNextExercise,
                    onSwapExercise = onSwapExercise,
                    onAddExercise = onAddExercise,
                    onTogglePause = onTogglePause,
                    onFinishSession = onFinishSession,
                )
            }

            else -> when (val current = route) {
                is WearRoute.Home -> {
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
                                                onStartFreeWorkout(null)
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
                    val dismissState = rememberSwipeToDismissBoxState()
                    BasicSwipeToDismissBox(
                        state = dismissState,
                        onDismissed = { route = WearRoute.Home },
                    ) { isBackground ->
                        if (!isBackground) {
                            RoutinePreviewScreen(
                                routine = current.routine,
                                onStartFrom = { idx ->
                                    route = WearRoute.Home
                                    onStartRoutine(current.routine, idx)
                                },
                            )
                        } else {
                            Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                        }
                    }
                }

                is WearRoute.FreePicker -> {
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
                                    route = WearRoute.Home
                                    onStartFreeWorkout(entry)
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
