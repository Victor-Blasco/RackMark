package app.rackmark.gym.wear.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.pager.HorizontalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.foundation.rememberSwipeToDismissBoxState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.HorizontalPageIndicator
import androidx.wear.compose.material3.HorizontalPagerScaffold
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TimeText
import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.live.FinishedSessionSummary
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.sync.RemotePhoneLive
import app.rackmark.gym.wear.sync.WorkoutSyncStatus
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarIcons
import app.rackmark.gym.wear.ui.live.ExercisePickerScreen
import app.rackmark.gym.wear.ui.live.LiveSessionDoneScreen
import app.rackmark.gym.wear.ui.live.LiveWorkoutHost
import app.rackmark.gym.wear.ui.live.PolarPillButton
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private sealed interface PendingWorkoutStart {
    data class Routine(val routine: WearRoutine, val startIdx: Int) : PendingWorkoutStart
    data class Free(val firstEntry: CatalogEntry?) : PendingWorkoutStart
}

private sealed interface WearRoute {
    data object Home : WearRoute
    data class Preview(val routine: WearRoutine) : WearRoute
    data object FreePicker : WearRoute
    data class RemoteConflict(
        val remote: RemotePhoneLive,
        val title: String,
        val pending: PendingWorkoutStart,
    ) : WearRoute
    data class Countdown(val title: String, val pending: PendingWorkoutStart) : WearRoute
}

@Composable
fun RackMarkWearApp(
    snapshot: WearSnapshot?,
    activeSession: LiveSessionState?,
    remotePhoneLive: RemotePhoneLive? = null,
    remoteClosedNotice: String? = null,
    finishedSummary: FinishedSessionSummary?,
    finishedSyncStatus: WorkoutSyncStatus,
    pendingSyncCount: Int,
    refreshing: Boolean,
    onRetrySync: () -> Unit,
    onRetryUpload: () -> Unit,
    onDismissRemoteNotice: () -> Unit = {},
    onAdoptRemoteSession: () -> Unit = {},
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

    LaunchedEffect(remoteClosedNotice) {
        if (remoteClosedNotice != null) {
            delay(4_500L)
            onDismissRemoteNotice()
        }
    }

    val startWithConflictCheck: (String, PendingWorkoutStart) -> Unit = { title, pending ->
        if (remotePhoneLive != null && remotePhoneLive.isActive) {
            route = WearRoute.RemoteConflict(remote = remotePhoneLive, title = title, pending = pending)
        } else {
            route = WearRoute.Countdown(title = title, pending = pending)
        }
    }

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
                                        remotePhoneLive = remotePhoneLive,
                                        remoteClosedNotice = remoteClosedNotice,
                                        onRetryUpload = onRetryUpload,
                                        onAdoptRemoteSession = onAdoptRemoteSession,
                                        onDismissRemoteNotice = onDismissRemoteNotice,
                                        onGoTrain = {
                                            scope.launch { pagerState.animateScrollToPage(1) }
                                        },
                                        onRetrySync = onRetrySync,
                                    )
                                    else -> HomeTrainScreen(
                                        snapshot = snapshot,
                                        remotePhoneLive = remotePhoneLive,
                                        onAdoptRemoteSession = onAdoptRemoteSession,
                                        onSelectRoutine = { routine ->
                                            route = WearRoute.Preview(routine)
                                        },
                                        onStartFreeWorkout = {
                                            if (snapshot?.catalog.isNullOrEmpty()) {
                                                startWithConflictCheck(
                                                    "Entreno libre",
                                                    PendingWorkoutStart.Free(null),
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
                                    startWithConflictCheck(
                                        current.routine.name,
                                        PendingWorkoutStart.Routine(current.routine, idx),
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
                                    startWithConflictCheck(
                                        entry.name,
                                        PendingWorkoutStart.Free(entry),
                                    )
                                },
                            )
                        } else {
                            Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                        }
                    }
                }

                is WearRoute.RemoteConflict -> {
                    BackHandler(enabled = true) { route = WearRoute.Home }
                    val dismissState = rememberSwipeToDismissBoxState()
                    BasicSwipeToDismissBox(
                        state = dismissState,
                        onDismissed = { route = WearRoute.Home },
                    ) { isBackground ->
                        if (!isBackground) {
                            RemoteConflictScreen(
                                remote = current.remote,
                                nextTitle = current.title,
                                onResumeRemote = {
                                    route = WearRoute.Home
                                    onAdoptRemoteSession()
                                },
                                onStartSeparate = {
                                    route = WearRoute.Countdown(
                                        title = current.title,
                                        pending = current.pending,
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

@Composable
internal fun RemoteConflictScreen(
    remote: RemotePhoneLive,
    nextTitle: String,
    onResumeRemote: () -> Unit,
    onStartSeparate: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(horizontal = 22.dp, vertical = 28.dp),
    ) {
        Icon(
            imageVector = PolarIcons.Phone,
            contentDescription = null,
            tint = PolarColors.Accent,
            modifier = Modifier.size(20.dp),
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "Activo en móvil",
            style = MaterialTheme.typography.labelMedium,
            color = PolarColors.Accent,
            textAlign = TextAlign.Center,
        )
        Text(
            text = "${remote.day} · ${remote.doneSetsCount}/${remote.totalSetsCount}",
            style = MaterialTheme.typography.titleMedium.copy(
                fontWeight = FontWeight.Bold,
                fontFeatureSettings = "tnum",
            ),
            color = PolarColors.Ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.height(10.dp))
        PolarPillButton(
            onClick = onResumeRemote,
            containerColor = PolarColors.Accent,
            modifier = Modifier
                .fillMaxWidth()
                .height(42.dp),
        ) {
            Text(
                text = "Retomar ${remote.day}",
                style = MaterialTheme.typography.labelLarge,
                color = PolarColors.OnAccent,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(modifier = Modifier.height(6.dp))
        PolarPillButton(
            onClick = onStartSeparate,
            containerColor = PolarColors.Surface,
            border = BorderStroke(1.dp, PolarColors.Border),
            modifier = Modifier
                .fillMaxWidth()
                .height(40.dp),
        ) {
            Text(
                text = "Empezar $nextTitle",
                style = MaterialTheme.typography.bodyMedium,
                color = PolarColors.Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
