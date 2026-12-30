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
import app.rackmark.gym.wear.sync.PendingWorkoutQueue
import app.rackmark.gym.wear.sync.PhoneRemoteLauncher
import app.rackmark.gym.wear.sync.WearLiveSyncBridge
import app.rackmark.gym.wear.sync.WearLiveSyncCodec
import app.rackmark.gym.wear.sync.WearWorkoutPayloadCodec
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
        PendingWorkoutQueue.ensureLoaded(this)
        WearLiveSyncBridge.ensureLoaded(this)

        if (ActiveSessionStore.session.value != null) {
            WorkoutForegroundService.start(applicationContext)
        }
        syncScope.launch {
            PendingWorkoutQueue.flushAll(applicationContext)
            WearLiveSyncBridge.refreshFromDataLayer(applicationContext)
        }

        setContent {
            val snapshot by WearSnapshotStore.snapshot.collectAsState()
            val activeSession by ActiveSessionStore.session.collectAsState()
            val remotePhoneLive by WearLiveSyncBridge.remotePhoneLive.collectAsState()
            val remoteClosedNotice by WearLiveSyncBridge.remoteClosedNotice.collectAsState()
            val pendingIds by PendingWorkoutQueue.pendingIds.collectAsState()
            val syncingIds by PendingWorkoutQueue.syncingIds.collectAsState()
            val syncedIds by PendingWorkoutQueue.syncedIds.collectAsState()
            val scope = rememberCoroutineScope()
            var refreshing by remember { mutableStateOf(false) }
            var finishedSummary by remember { mutableStateOf<FinishedSessionSummary?>(null) }

            val finishedSyncStatus = PendingWorkoutQueue.statusOf(
                sessionId = finishedSummary?.sessionId.orEmpty(),
                hasDoneSets = (finishedSummary?.doneSets ?: 0) > 0,
                pending = pendingIds,
                syncing = syncingIds,
                synced = syncedIds,
            )

            val retrySync: () -> Unit = {
                if (!refreshing) {
                    refreshing = true
                    scope.launch {
                        WearSnapshotStore.refreshFromDataLayer(applicationContext)
                        PendingWorkoutQueue.flushAll(applicationContext)
                        WearLiveSyncBridge.refreshFromDataLayer(applicationContext)
                        refreshing = false
                    }
                }
            }

            val retryUpload: () -> Unit = {
                scope.launch {
                    PendingWorkoutQueue.flushAll(applicationContext)
                }
            }

            val mutateLive: ((app.rackmark.gym.wear.live.LiveSessionState) -> app.rackmark.gym.wear.live.LiveSessionState) -> app.rackmark.gym.wear.live.LiveSessionState? =
                { transform ->
                    val prevRev = ActiveSessionStore.session.value?.rev
                    val updated = ActiveSessionStore.update(applicationContext, transform)
                    if (updated != null && updated.rev != prevRev) {
                        WearLiveSyncBridge.publishActive(applicationContext, updated)
                    }
                    updated
                }

            PolarWearTheme {
                RackMarkWearApp(
                    snapshot = snapshot,
                    activeSession = activeSession,
                    remotePhoneLive = remotePhoneLive,
                    remoteClosedNotice = remoteClosedNotice,
                    finishedSummary = finishedSummary,
                    finishedSyncStatus = finishedSyncStatus,
                    pendingSyncCount = pendingIds.size,
                    refreshing = refreshing,
                    onRetrySync = retrySync,
                    onRetryUpload = retryUpload,
                    onDismissRemoteNotice = { WearLiveSyncBridge.dismissNotice() },
                    onAdoptRemoteSession = {
                        val remote = WearLiveSyncBridge.remotePhoneLive.value
                        if (remote != null) {
                            finishedSummary = null
                            WearLiveSyncBridge.dismissNotice()
                            val adopted = WearLiveSyncCodec.toLiveSessionState(remote, snapshot)
                            ActiveSessionStore.start(applicationContext, adopted)
                            WearLiveSyncBridge.clearRemoteOffer(applicationContext)
                            WearLiveSyncBridge.publishActive(applicationContext, adopted, immediate = true)
                            requestPermissionsAndStartService()
                        }
                    },
                    onOpenOnPhone = { sessionId ->
                        PhoneRemoteLauncher.openSessionOnPhone(applicationContext, sessionId)
                    },
                    onStartRoutine = { routine, startIdx ->
                        finishedSummary = null
                        WearLiveSyncBridge.dismissNotice()
                        WearLiveSyncBridge.clearRemoteOffer(applicationContext)
                        val session = LiveWorkoutEngine.startRoutine(
                            routine = routine,
                            startExIdx = startIdx,
                            nowMs = System.currentTimeMillis(),
                            todayIso = LocalDate.now().toString(),
                        )
                        ActiveSessionStore.start(applicationContext, session)
                        WearLiveSyncBridge.publishActive(applicationContext, session, immediate = true)
                        requestPermissionsAndStartService()
                    },
                    onStartFreeWorkout = { firstEntry ->
                        finishedSummary = null
                        WearLiveSyncBridge.dismissNotice()
                        WearLiveSyncBridge.clearRemoteOffer(applicationContext)
                        val session = LiveWorkoutEngine.startFreeWorkout(
                            firstExercise = firstEntry,
                            snapshot = snapshot,
                            nowMs = System.currentTimeMillis(),
                            todayIso = LocalDate.now().toString(),
                        )
                        ActiveSessionStore.start(applicationContext, session)
                        WearLiveSyncBridge.publishActive(applicationContext, session, immediate = true)
                        requestPermissionsAndStartService()
                    },
                    onCompleteSet = { mutateLive { LiveWorkoutEngine.completeCurrentSet(it, System.currentTimeMillis()) } },
                    onAdjustRest = { delta -> mutateLive { LiveWorkoutEngine.adjustRest(it, delta, System.currentTimeMillis()) } },
                    onSkipRest = { mutateLive { LiveWorkoutEngine.skipRest(it, System.currentTimeMillis()) } },
                    onUpdateSet = { exIdx, setIdx, updated ->
                        mutateLive { LiveWorkoutEngine.updateSet(it, exIdx, setIdx) { updated } }
                    },
                    onAddSet = { exIdx -> mutateLive { LiveWorkoutEngine.addSet(it, exIdx) } },
                    onAddDropSet = { exIdx, afterSetIdx -> mutateLive { LiveWorkoutEngine.addDropSet(it, exIdx, afterSetIdx) } },
                    onRemoveSet = { exIdx, setIdx -> mutateLive { LiveWorkoutEngine.removeSet(it, exIdx, setIdx) } },
                    onLinkSuperset = { idxA, idxB -> mutateLive { LiveWorkoutEngine.linkSuperset(it, idxA, idxB) } },
                    onUnlinkSuperset = { exIdx -> mutateLive { LiveWorkoutEngine.unlinkSuperset(it, exIdx) } },
                    onUpdateNote = { exIdx, note -> mutateLive { LiveWorkoutEngine.updateExerciseNote(it, exIdx, note) } },
                    onSelectExercise = { exIdx -> mutateLive { LiveWorkoutEngine.selectExercise(it, exIdx, System.currentTimeMillis()) } },
                    onNextExercise = { mutateLive { LiveWorkoutEngine.nextExercise(it, System.currentTimeMillis()) } },
                    onSwapExercise = { exIdx, entry ->
                        mutateLive { LiveWorkoutEngine.swapExercise(it, exIdx, entry, snapshot, System.currentTimeMillis()) }
                    },
                    onAddExercise = { entry ->
                        mutateLive { LiveWorkoutEngine.addExercise(it, entry, snapshot, System.currentTimeMillis()) }
                    },
                    onTogglePause = {
                        val updated = mutateLive { LiveWorkoutEngine.togglePause(it, System.currentTimeMillis()) }
                        if (updated?.isPaused == true) {
                            WorkoutForegroundService.pause(applicationContext)
                        } else {
                            WorkoutForegroundService.resume(applicationContext)
                        }
                    },
                    onFinishSession = {
                        val current = ActiveSessionStore.session.value
                        val nowMs = System.currentTimeMillis()
                        if (current != null) {
                            val summary = LiveWorkoutEngine.finishSession(current, nowMs)
                            val payloadJson = WearWorkoutPayloadCodec.fromSession(current, nowMs)
                            if (payloadJson != null) {
                                PendingWorkoutQueue.enqueue(applicationContext, current.sessionId, payloadJson, nowMs)
                                syncScope.launch {
                                    PendingWorkoutQueue.flushAll(applicationContext)
                                }
                            }
                            WearLiveSyncBridge.publishTerminal(
                                context = applicationContext,
                                sessionId = current.sessionId,
                                rev = current.rev + 1L,
                                status = WearLiveSyncCodec.STATUS_FINISHED,
                            )
                            finishedSummary = summary
                        }
                        ActiveSessionStore.clear(applicationContext)
                        WorkoutForegroundService.stop(applicationContext)
                    },
                    onDiscardSession = {
                        val current = ActiveSessionStore.session.value
                        finishedSummary = null
                        if (current != null) {
                            WearLiveSyncBridge.publishTerminal(
                                context = applicationContext,
                                sessionId = current.sessionId,
                                rev = current.rev + 1L,
                                status = WearLiveSyncCodec.STATUS_DISCARDED,
                            )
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
            PendingWorkoutQueue.flushAll(applicationContext)
            WearLiveSyncBridge.refreshFromDataLayer(applicationContext)
        }
    }

    override fun onDestroy() {
        syncScope.cancel()
        super.onDestroy()
    }
}
