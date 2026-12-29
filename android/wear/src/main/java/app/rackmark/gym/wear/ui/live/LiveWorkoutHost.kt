package app.rackmark.gym.wear.ui.live

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.pager.HorizontalPager
import androidx.wear.compose.foundation.pager.PagerDefaults
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.foundation.rememberSwipeToDismissBoxState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.HorizontalPageIndicator
import androidx.wear.compose.material3.HorizontalPagerScaffold
import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private sealed interface LiveOverlay {
    data class EditSet(
        val exIdx: Int,
        val setIdx: Int,
        val initialTab: SetEditorTab = SetEditorTab.WEIGHT,
    ) : LiveOverlay
    data object ExerciseList : LiveOverlay
    data class SwapPicker(val exIdx: Int) : LiveOverlay
    data object AddPicker : LiveOverlay
}

/**
 * Orquestador de navegación en cruz para `En vivo`:
 * - Izquierda (pág. 0): Menú 2×2 (`Wear 08`)
 * - Centro (pág. 1): `VerticalPager` con Serie Activa (`Wear 04`) / Descanso (`Wear 05`) arriba
 *   y Series + Historial + Notas (`Wear 07`) abajo.
 * - Derecha (pág. 2): Controles de música nativos.
 */
@Composable
fun LiveWorkoutHost(
    session: LiveSessionState,
    snapshot: WearSnapshot?,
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
) {
    var overlay by remember { mutableStateOf<LiveOverlay?>(null) }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    val horizontalPagerState = rememberPagerState(initialPage = 1, pageCount = { 3 })
    val verticalPagerState = rememberPagerState(initialPage = 0, pageCount = { 2 })
    val scope = rememberCoroutineScope()

    LaunchedEffect(session.sessionId, session.isPaused, session.rest != null) {
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(if (session.rest != null && !session.isPaused) 250L else 1000L)
        }
    }

    val activeOverlay = overlay
    if (activeOverlay != null) {
        BackHandler(enabled = true) {
            overlay = when (activeOverlay) {
                is LiveOverlay.SwapPicker -> LiveOverlay.ExerciseList
                else -> null
            }
        }
        val dismissState = rememberSwipeToDismissBoxState()
        BasicSwipeToDismissBox(
            state = dismissState,
            onDismissed = {
                overlay = when (activeOverlay) {
                    is LiveOverlay.SwapPicker -> LiveOverlay.ExerciseList
                    else -> null
                }
            },
        ) { isBackground ->
            if (isBackground) {
                Box(modifier = Modifier.fillMaxSize().background(PolarColors.Background))
            } else {
                when (activeOverlay) {
                    is LiveOverlay.EditSet -> {
                        val ex = session.exercises.getOrNull(activeOverlay.exIdx)
                        val targetSet = ex?.sets?.getOrNull(activeOverlay.setIdx)
                        if (ex == null || targetSet == null) {
                            overlay = null
                        } else {
                            val header = if (session.rest != null) {
                                "Desc. ${PolarFormat.clockMmSs(session.restRemainingSec(nowMs))}"
                            } else {
                                "Serie ${activeOverlay.setIdx + 1}/${ex.sets.size}"
                            }
                            RotarySetEditorScreen(
                                initialSet = targetSet,
                                initialStep = ex.weightStep,
                                tracking = ex.tracking,
                                unilateralDefault = ex.unilateral,
                                headerText = header,
                                initialTab = activeOverlay.initialTab,
                                onSave = { updated ->
                                    onUpdateSet(activeOverlay.exIdx, activeOverlay.setIdx, updated)
                                    overlay = null
                                },
                            )
                        }
                    }

                    is LiveOverlay.ExerciseList -> {
                        LiveExerciseListScreen(
                            session = session,
                            onSelectExercise = { idx ->
                                onSelectExercise(idx)
                                overlay = null
                                scope.launch {
                                    horizontalPagerState.animateScrollToPage(1)
                                    verticalPagerState.animateScrollToPage(0)
                                }
                            },
                            onSwapExercise = { idx -> overlay = LiveOverlay.SwapPicker(idx) },
                            onAddExercise = { overlay = LiveOverlay.AddPicker },
                            onFinishSession = {
                                overlay = null
                                onFinishSession()
                            },
                        )
                    }

                    is LiveOverlay.SwapPicker -> {
                        ExercisePickerScreen(
                            title = "Cambiar ejercicio",
                            catalog = snapshot?.catalog.orEmpty(),
                            onSelect = { entry ->
                                onSwapExercise(activeOverlay.exIdx, entry)
                                overlay = null
                                scope.launch {
                                    horizontalPagerState.animateScrollToPage(1)
                                    verticalPagerState.animateScrollToPage(0)
                                }
                            },
                        )
                    }

                    is LiveOverlay.AddPicker -> {
                        ExercisePickerScreen(
                            title = "Añadir ejercicio",
                            catalog = snapshot?.catalog.orEmpty(),
                            onSelect = { entry ->
                                onAddExercise(entry)
                                overlay = null
                                scope.launch {
                                    horizontalPagerState.animateScrollToPage(1)
                                    verticalPagerState.animateScrollToPage(0)
                                }
                            },
                        )
                    }
                }
            }
        }
        return
    }

    BackHandler(enabled = true) {
        scope.launch {
            when {
                horizontalPagerState.currentPage != 1 -> horizontalPagerState.animateScrollToPage(1)
                verticalPagerState.currentPage != 0 -> verticalPagerState.animateScrollToPage(0)
                else -> horizontalPagerState.animateScrollToPage(0)
            }
        }
    }

    HorizontalPagerScaffold(
        pagerState = horizontalPagerState,
        pageIndicator = {
            HorizontalPageIndicator(
                pagerState = horizontalPagerState,
                selectedColor = PolarColors.Accent,
                unselectedColor = PolarColors.Border,
            )
        },
    ) {
        HorizontalPager(
            state = horizontalPagerState,
            beyondViewportPageCount = 1,
            modifier = Modifier.fillMaxSize(),
        ) { page ->
            AnimatedPage(pageIndex = page, pagerState = horizontalPagerState) {
                when (page) {
                    0 -> LiveMenuScreen(
                        session = session,
                        nowMs = nowMs,
                        onOpenRoutineList = { overlay = LiveOverlay.ExerciseList },
                        onTogglePause = onTogglePause,
                        onNextExercise = {
                            onNextExercise()
                            scope.launch {
                                horizontalPagerState.animateScrollToPage(1)
                                verticalPagerState.animateScrollToPage(0)
                            }
                        },
                        onConfirmFinish = onFinishSession,
                    )

                    1 -> VerticalPager(
                        state = verticalPagerState,
                        beyondViewportPageCount = 1,
                        flingBehavior = PagerDefaults.snapFlingBehavior(
                            state = verticalPagerState,
                            snapPositionalThreshold = 0.25f,
                        ),
                        modifier = Modifier.fillMaxSize(),
                    ) { vPage ->
                        if (vPage == 0) {
                            if (session.rest != null) {
                                LiveRestScreen(
                                    session = session,
                                    nowMs = nowMs,
                                    onEditLastSet = { ei, si -> overlay = LiveOverlay.EditSet(ei, si) },
                                    onAdjustRest = onAdjustRest,
                                    onSkipRest = onSkipRest,
                                    onOpenBelow = {
                                        scope.launch { verticalPagerState.animateScrollToPage(1) }
                                    },
                                )
                            } else {
                                LiveActiveSetScreen(
                                    session = session,
                                    onDoneSet = onCompleteSet,
                                    onOpenBelow = {
                                        scope.launch { verticalPagerState.animateScrollToPage(1) }
                                    },
                                    onAddExercise = { overlay = LiveOverlay.AddPicker },
                                )
                            }
                        } else {
                            LiveBelowSetScreen(
                                session = session,
                                nowMs = nowMs,
                                onBackToTop = {
                                    scope.launch { verticalPagerState.animateScrollToPage(0) }
                                },
                                onEditSet = { ei, si -> overlay = LiveOverlay.EditSet(ei, si) },
                                onAddSet = onAddSet,
                                onUpdateNote = onUpdateNote,
                            )
                        }
                    }

                    else -> LiveMediaScreen()
                }
            }
        }
    }
}
