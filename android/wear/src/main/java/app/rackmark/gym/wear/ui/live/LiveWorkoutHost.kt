package app.rackmark.gym.wear.ui.live

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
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
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.media.WearMediaController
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
    data object SupersetPicker : LiveOverlay
    data object Volume : LiveOverlay
}

/**
 * Orquestador de navegación en cruz para `En vivo`:
 * - Izquierda (pág. 0): Menú 2×2 (`Wear 08`)
 * - Centro (pág. 1): `VerticalPager` con Serie Activa (`Wear 04`) / Descanso (`Wear 05`) arriba
 *   y Series + Historial + Notas (`Wear 07`) abajo.
 * - Derecha (pág. 2): Controles de música sincronizados con el móvil (`WearMediaController`).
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
    onTimeTextVisibilityChanged: (Boolean) -> Unit = {},
) {
    val context = LocalContext.current
    val mediaState by WearMediaController.state.collectAsState()
    var overlay by remember { mutableStateOf<LiveOverlay?>(null) }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    val horizontalPagerState = rememberPagerState(initialPage = 1, pageCount = { 3 })
    val verticalPagerState = rememberPagerState(initialPage = 0, pageCount = { 2 })
    val scope = rememberCoroutineScope()

    LaunchedEffect(overlay) {
        onTimeTextVisibilityChanged(overlay !is LiveOverlay.Volume)
    }

    DisposableEffect(Unit) {
        onDispose { onTimeTextVisibilityChanged(true) }
    }

    DisposableEffect(session.sessionId) {
        WearMediaController.subscribe(context)
        onDispose { WearMediaController.unsubscribe(context) }
    }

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
                                onDeleteSet = if (targetSet.kind == SetKind.DROP && ex.sets.size > 1) {
                                    {
                                        onRemoveSet(activeOverlay.exIdx, activeOverlay.setIdx)
                                        overlay = null
                                    }
                                } else {
                                    null
                                },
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

                    is LiveOverlay.SupersetPicker -> {
                        SupersetPickerScreen(
                            session = session,
                            currentExIdx = session.curExIdx,
                            onLink = { targetIdx ->
                                onLinkSuperset(session.curExIdx, targetIdx)
                                overlay = null
                            },
                            onGoToPartner = { partnerIdx ->
                                onSelectExercise(partnerIdx)
                                overlay = null
                                scope.launch {
                                    horizontalPagerState.animateScrollToPage(1)
                                    verticalPagerState.animateScrollToPage(0)
                                }
                            },
                            onUnlink = {
                                onUnlinkSuperset(session.curExIdx)
                                overlay = null
                            },
                        )
                    }

                    is LiveOverlay.Volume -> {
                        LiveVolumeScreen(
                            state = mediaState,
                            onSetVolume = { vol -> WearMediaController.setVolume(context, vol) },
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
                        onDiscardSession = onDiscardSession,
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
                                onAddDropSet = onAddDropSet,
                                onOpenSupersetPicker = { overlay = LiveOverlay.SupersetPicker },
                                onUpdateNote = onUpdateNote,
                            )
                        }
                    }

                    else -> {
                        val canOpenMediaApp = remember(mediaState.packageName) {
                            WearMediaController.canLaunchApp(context, mediaState.packageName)
                        }
                        LiveMediaScreen(
                            state = mediaState,
                            nowMs = nowMs,
                            onPrev = { WearMediaController.previous(context) },
                            onPlayPause = { WearMediaController.togglePlayPause(context) },
                            onNext = { WearMediaController.next(context) },
                            onOpenVolume = { overlay = LiveOverlay.Volume },
                            onOpenPhonePermission = { WearMediaController.openPhonePermission(context) },
                            canOpenApp = canOpenMediaApp,
                            onOpenApp = { WearMediaController.launchMediaApp(context, mediaState.packageName) },
                        )
                    }
                }
            }
        }
    }
}
