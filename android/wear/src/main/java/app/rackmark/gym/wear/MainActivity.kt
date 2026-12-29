package app.rackmark.gym.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import app.rackmark.gym.wear.data.WearSnapshotStore
import app.rackmark.gym.wear.live.ActiveSessionStore
import app.rackmark.gym.wear.live.FinishedSessionSummary
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import app.rackmark.gym.wear.live.WearPermissions
import app.rackmark.gym.wear.live.WorkoutForegroundService
import app.rackmark.gym.wear.theme.PolarWearTheme
import app.rackmark.gym.wear.ui.RackMarkWearApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.LocalDate

class MainActivity : ComponentActivity() {
    private val syncScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val permissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        if (ActiveSessionStore.session.value != null) {
            WorkoutForegroundService.start(applicationContext)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        WearSnapshotStore.ensureLoaded(this)
        ActiveSessionStore.ensureLoaded(this)

        if (ActiveSessionStore.session.value != null) {
            WorkoutForegroundService.start(applicationContext)
        }

        setContent {
            val snapshot by WearSnapshotStore.snapshot.collectAsState()
            val activeSession by ActiveSessionStore.session.collectAsState()
            val scope = rememberCoroutineScope()
            var refreshing by remember { mutableStateOf(false) }
            var finishedSummary by remember { mutableStateOf<FinishedSessionSummary?>(null) }

            val retrySync: () -> Unit = {
                if (!refreshing) {
                    refreshing = true
                    scope.launch {
                        WearSnapshotStore.refreshFromDataLayer(applicationContext)
                        refreshing = false
                    }
                }
            }

            PolarWearTheme {
                RackMarkWearApp(
                    snapshot = snapshot,
                    activeSession = activeSession,
                    finishedSummary = finishedSummary,
                    refreshing = refreshing,
                    onRetrySync = retrySync,
                    onStartRoutine = { routine, startIdx ->
                        finishedSummary = null
                        val session = LiveWorkoutEngine.startRoutine(
                            routine = routine,
                            startExIdx = startIdx,
                            nowMs = System.currentTimeMillis(),
                            todayIso = LocalDate.now().toString(),
                        )
                        ActiveSessionStore.start(applicationContext, session)
                        requestPermissionsAndStartService()
                    },
                    onStartFreeWorkout = { firstEntry ->
                        finishedSummary = null
                        val session = LiveWorkoutEngine.startFreeWorkout(
                            firstExercise = firstEntry,
                            snapshot = snapshot,
                            nowMs = System.currentTimeMillis(),
                            todayIso = LocalDate.now().toString(),
                        )
                        ActiveSessionStore.start(applicationContext, session)
                        requestPermissionsAndStartService()
                    },
                    onCompleteSet = {
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.completeCurrentSet(current, System.currentTimeMillis())
                        }
                    },
                    onAdjustRest = { delta ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.adjustRest(current, delta, System.currentTimeMillis())
                        }
                    },
                    onSkipRest = {
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.skipRest(current, System.currentTimeMillis())
                        }
                    },
                    onUpdateSet = { exIdx, setIdx, updated ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.updateSet(current, exIdx, setIdx) { updated }
                        }
                    },
                    onAddSet = { exIdx ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.addSet(current, exIdx)
                        }
                    },
                    onUpdateNote = { exIdx, note ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.updateExerciseNote(current, exIdx, note)
                        }
                    },
                    onSelectExercise = { exIdx ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.selectExercise(current, exIdx, System.currentTimeMillis())
                        }
                    },
                    onNextExercise = {
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.nextExercise(current, System.currentTimeMillis())
                        }
                    },
                    onSwapExercise = { exIdx, entry ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.swapExercise(current, exIdx, entry, snapshot, System.currentTimeMillis())
                        }
                    },
                    onAddExercise = { entry ->
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.addExercise(current, entry, snapshot, System.currentTimeMillis())
                        }
                    },
                    onTogglePause = {
                        val updated = ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.togglePause(current, System.currentTimeMillis())
                        }
                        if (updated?.isPaused == true) {
                            WorkoutForegroundService.pause(applicationContext)
                        } else {
                            WorkoutForegroundService.resume(applicationContext)
                        }
                    },
                    onFinishSession = {
                        val current = ActiveSessionStore.session.value
                        if (current != null) {
                            finishedSummary = LiveWorkoutEngine.finishSession(current, System.currentTimeMillis())
                        }
                        ActiveSessionStore.clear(applicationContext)
                        WorkoutForegroundService.stop(applicationContext)
                    },
                    onDismissSummary = { finishedSummary = null },
                )
            }
        }
    }

    private fun requestPermissionsAndStartService() {
        val needed = WearPermissions.requiredLivePermissions()
        if (WearPermissions.hasHealthForegroundPermission(this) && WearPermissions.hasHeartRatePermission(this)) {
            WorkoutForegroundService.start(applicationContext)
        } else {
            WorkoutForegroundService.start(applicationContext)
            runCatching { permissionsLauncher.launch(needed) }
        }
    }

    override fun onResume() {
        super.onResume()
        syncScope.launch {
            WearSnapshotStore.refreshFromDataLayer(applicationContext)
        }
    }

    override fun onDestroy() {
        syncScope.cancel()
        super.onDestroy()
    }
}
