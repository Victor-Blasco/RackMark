package app.rackmark.gym.wear.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.pager.HorizontalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.foundation.rememberSwipeToDismissBoxState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.HorizontalPageIndicator
import androidx.wear.compose.material3.HorizontalPagerScaffold
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TimeText
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.theme.PolarColors
import kotlinx.coroutines.launch

private sealed interface WearRoute {
    data object Home : WearRoute
    data class Preview(val routine: WearRoutine) : WearRoute
    data class ReadyPlaceholder(val title: String, val startExerciseName: String?) : WearRoute
}

@Composable
fun RackMarkWearApp(
    snapshot: WearSnapshot?,
    refreshing: Boolean,
    onRetrySync: () -> Unit,
) {
    var route by remember { mutableStateOf<WearRoute>(WearRoute.Home) }
    val pagerState = rememberPagerState(initialPage = 0, pageCount = { 2 })
    val scope = rememberCoroutineScope()

    AppScaffold(
        containerColor = PolarColors.Background,
        contentColor = PolarColors.Ink,
        timeText = { TimeText() },
    ) {
        when (val current = route) {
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
                                        route = WearRoute.ReadyPlaceholder(
                                            title = "Entreno libre",
                                            startExerciseName = null,
                                        )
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
                                val exName = current.routine.exercises.getOrNull(idx)?.name
                                route = WearRoute.ReadyPlaceholder(
                                    title = current.routine.name,
                                    startExerciseName = exName,
                                )
                            },
                        )
                    } else {
                        Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                    }
                }
            }

            is WearRoute.ReadyPlaceholder -> {
                val dismissState = rememberSwipeToDismissBoxState()
                BasicSwipeToDismissBox(
                    state = dismissState,
                    onDismissed = { route = WearRoute.Home },
                ) { isBackground ->
                    if (!isBackground) {
                        WorkoutReadyScreen(
                            title = current.title,
                            startExerciseName = current.startExerciseName,
                            onBack = { route = WearRoute.Home },
                        )
                    } else {
                        Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
                    }
                }
            }
        }
    }
}

@Composable
private fun WorkoutReadyScreen(
    title: String,
    startExerciseName: String?,
    onBack: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(horizontal = 24.dp),
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            color = PolarColors.Accent,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
        if (!startExerciseName.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = "Inicio: $startExerciseName",
                style = MaterialTheme.typography.bodySmall,
                color = PolarColors.Ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "En vivo se activa en Fase 2.",
            style = MaterialTheme.typography.bodySmall,
            color = PolarColors.InkMuted,
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.height(14.dp))
        Button(
            onClick = onBack,
            colors = ButtonDefaults.buttonColors(
                containerColor = PolarColors.Accent,
                contentColor = PolarColors.OnAccent,
            ),
            modifier = Modifier
                .fillMaxWidth(0.75f)
                .height(40.dp),
        ) {
            Text(
                text = "Volver",
                style = MaterialTheme.typography.labelLarge,
                color = PolarColors.OnAccent,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
