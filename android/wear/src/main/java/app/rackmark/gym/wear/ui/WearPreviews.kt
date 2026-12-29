package app.rackmark.gym.wear.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import androidx.wear.compose.material3.AppScaffold
import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.data.ExerciseHistoryEntry
import app.rackmark.gym.wear.data.RecentSession
import app.rackmark.gym.wear.data.SetPlanSpec
import app.rackmark.gym.wear.data.SetSnapshot
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearRoutineExercise
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.data.WeeklySummary
import app.rackmark.gym.wear.live.FinishedExerciseSummary
import app.rackmark.gym.wear.live.FinishedSessionSummary
import app.rackmark.gym.wear.live.HeartRateTelemetry
import app.rackmark.gym.wear.live.LiveExercise
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.live.RestState
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.media.MediaSource
import app.rackmark.gym.wear.media.WearMediaState
import app.rackmark.gym.wear.sync.RemoteLiveExercise
import app.rackmark.gym.wear.sync.RemoteLiveSet
import app.rackmark.gym.wear.sync.RemotePhoneLive
import app.rackmark.gym.wear.sync.WorkoutSyncStatus
import app.rackmark.gym.wear.theme.PolarWearTheme
import app.rackmark.gym.wear.ui.live.LiveActiveSetScreen
import app.rackmark.gym.wear.ui.live.LiveBelowSetScreen
import app.rackmark.gym.wear.ui.live.LiveExerciseListScreen
import app.rackmark.gym.wear.ui.live.LiveMediaScreen
import app.rackmark.gym.wear.ui.live.LiveMenuScreen
import app.rackmark.gym.wear.ui.live.LiveRestScreen
import app.rackmark.gym.wear.ui.live.LiveSessionDoneScreen
import app.rackmark.gym.wear.ui.live.LiveVolumeScreen
import app.rackmark.gym.wear.ui.live.RotarySetEditorScreen
import app.rackmark.gym.wear.ui.live.SetEditorTab
import app.rackmark.gym.wear.ui.live.SupersetPickerScreen

private const val PREVIEW_NOW_MS = 1_798_550_000_000L

private val previewBenchSets = listOf(
    SetSnapshot(w = 60.0, r = 8, kind = "W"),
    SetSnapshot(w = 82.5, r = 6, rir = 2, kind = "S"),
    SetSnapshot(w = 82.5, r = 6, rir = 1, kind = "F"),
)

private val previewRoutineExercises = listOf(
    WearRoutineExercise(
        name = "Press banca con barra",
        sets = 3,
        reps = 6,
        repsMax = 8,
        restSec = 180,
        setPlan = listOf(
            SetPlanSpec(kind = "W", reps = 8),
            SetPlanSpec(kind = "S", reps = 6, repsMax = 8),
            SetPlanSpec(kind = "F", reps = 6, repsMax = 8),
        ),
        weightStep = 2.5,
        unilateral = false,
        tracking = "reps",
        fixedNote = "Pausa breve abajo",
        lastSets = previewBenchSets,
        history = listOf(
            ExerciseHistoryEntry(date = "2026-12-22", summary = "82,5 kg × 6 · 6 · 5", sets = previewBenchSets),
            ExerciseHistoryEntry(date = "2026-12-15", summary = "80 kg × 8 · 7 · 6", sets = previewBenchSets),
        ),
        maxE1rm = 99.0,
        maxWeight = 82.5,
    ),
    WearRoutineExercise(
        name = "Press inclinado mancuernas",
        sets = 3,
        reps = 10,
        repsMax = 12,
        restSec = 120,
        setPlan = emptyList(),
        weightStep = 2.0,
        unilateral = false,
        tracking = "reps",
        fixedNote = null,
        lastSets = listOf(SetSnapshot(w = 28.0, r = 10, kind = "S")),
        history = emptyList(),
        maxE1rm = 37.3,
        maxWeight = 28.0,
    ),
    WearRoutineExercise(
        name = "Elevaciones laterales",
        sets = 3,
        reps = 14,
        repsMax = 18,
        restSec = 90,
        setPlan = emptyList(),
        weightStep = 1.0,
        unilateral = false,
        tracking = "reps",
        fixedNote = null,
        lastSets = listOf(SetSnapshot(w = 12.0, r = 15, kind = "D")),
        history = emptyList(),
        maxE1rm = 18.0,
        maxWeight = 12.0,
    ),
    WearRoutineExercise(
        name = "Extensión tríceps polea",
        sets = 3,
        reps = 12,
        repsMax = 15,
        restSec = 90,
        setPlan = emptyList(),
        weightStep = 2.5,
        unilateral = false,
        tracking = "reps",
        fixedNote = null,
        lastSets = listOf(SetSnapshot(w = 27.5, r = 12, kind = "S")),
        history = emptyList(),
        maxE1rm = 38.5,
        maxWeight = 27.5,
    ),
)

private val previewPrimaryRoutine = WearRoutine(
    name = "Empuje A",
    sub = "Pecho · Hombro · Tríceps",
    color = "#2DD4BF",
    weekdays = listOf(1, 4),
    lastDate = "2026-12-26",
    exercises = previewRoutineExercises,
)

private val previewSecondaryRoutine = WearRoutine(
    name = "Tirón B",
    sub = "Espalda · Bíceps",
    color = "#94A3A8",
    weekdays = listOf(2, 5),
    lastDate = "2026-12-27",
    exercises = previewRoutineExercises.take(3),
)

private val previewSnapshot = WearSnapshot(
    schemaVersion = 1,
    generatedAt = PREVIEW_NOW_MS,
    suggestedRoutine = "Empuje A",
    weeklySummary = WeeklySummary(
        targetDays = 4,
        completedDays = 3,
        weekDaysMask = listOf(true, true, false, true, false, false, false),
        todayWeekday = 3,
        lastSession = RecentSession(
            id = "sess-last",
            day = "Tirón B",
            date = "2026-12-27",
            durMin = 54,
            tonnageKg = 6_420,
            sets = 16,
            avgHr = 128,
            maxHr = 158,
        ),
        recentSessions = listOf(
            RecentSession(
                id = "sess-1",
                day = "Tirón B",
                date = "2026-12-27",
                durMin = 54,
                tonnageKg = 6_420,
                sets = 16,
                avgHr = 128,
                maxHr = 158,
            ),
            RecentSession(
                id = "sess-2",
                day = "Pierna",
                date = "2026-12-24",
                durMin = 62,
                tonnageKg = 8_910,
                sets = 18,
                avgHr = 135,
                maxHr = 169,
            ),
        ),
    ),
    routines = listOf(previewPrimaryRoutine, previewSecondaryRoutine),
    catalog = listOf(
        CatalogEntry(
            name = "Press banca con barra",
            muscle = "Pecho",
            weightStep = 2.5,
            unilateral = false,
            tracking = "reps",
            lastSets = previewBenchSets,
            recentScore = 10,
        ),
    ),
)

private val previewLiveExercises = listOf(
    LiveExercise(
        name = "Press banca con barra",
        tracking = "reps",
        unilateral = false,
        weightStep = 2.5,
        targetRestSec = 180,
        fixedNote = "Pausa breve abajo",
        note = "Hombro derecho bien hoy",
        sets = listOf(
            LiveSet(w = 60.0, r = 8, done = true, restSec = 90, kind = SetKind.WARMUP),
            LiveSet(w = 82.5, r = 6, done = false, rir = 1, kind = SetKind.FAILURE),
            LiveSet(w = 82.5, r = 6, done = false, kind = SetKind.STANDARD),
        ),
        history = listOf(
            ExerciseHistoryEntry(date = "2026-12-22", summary = "82,5 kg × 6 · 6 · 5", sets = previewBenchSets),
        ),
        lastSets = previewBenchSets,
        maxE1rm = 99.0,
        maxWeight = 82.5,
        startedAtMs = PREVIEW_NOW_MS - 300_000L,
    ),
    LiveExercise(
        name = "Press inclinado mancuernas",
        tracking = "reps",
        unilateral = false,
        weightStep = 2.0,
        targetRestSec = 120,
        sets = listOf(
            LiveSet(w = 28.0, r = 10, done = false, kind = SetKind.STANDARD),
            LiveSet(w = 28.0, r = 10, done = false, kind = SetKind.STANDARD),
        ),
        lastSets = listOf(SetSnapshot(w = 28.0, r = 10, kind = "S")),
    ),
    LiveExercise(
        name = "Elevaciones laterales",
        tracking = "reps",
        unilateral = false,
        weightStep = 1.0,
        targetRestSec = 90,
        sets = listOf(
            LiveSet(w = 12.0, r = 15, done = true, kind = SetKind.STANDARD),
            LiveSet(w = 10.0, r = 14, done = true, kind = SetKind.DROP),
        ),
    ),
)

private val previewActiveSession = LiveSessionState(
    sessionId = "preview-session",
    date = "2026-12-29",
    day = "Empuje A",
    startedAtMs = PREVIEW_NOW_MS - 1_320_000L,
    curExIdx = 0,
    curSetIdx = 1,
    exercises = previewLiveExercises,
    rest = null,
    hr = HeartRateTelemetry(currentBpm = 136, avgBpm = 128, maxBpm = 152, minBpm = 94, sampleCount = 120, sumBpm = 15_360L),
)

private val previewRestSession = previewActiveSession.copy(
    rest = RestState(
        totalSec = 180,
        startedAtMs = PREVIEW_NOW_MS - 45_000L,
        untilMs = PREVIEW_NOW_MS + 135_000L,
        exIdx = 0,
        setIdx = 0,
    ),
    hr = HeartRateTelemetry(currentBpm = 142, avgBpm = 130, maxBpm = 156, minBpm = 94, sampleCount = 130, sumBpm = 16_900L),
)

private val previewFinishedSummary = FinishedSessionSummary(
    sessionId = "preview-finished",
    day = "Empuje A",
    date = "2026-12-29",
    durationSec = 3_120,
    tonnageKg = 5_840,
    doneSets = 14,
    prsCount = 1,
    avgHr = 132,
    maxHr = 161,
    exercises = listOf(
        FinishedExerciseSummary("Press banca con barra", 3, 3, 85.0, 6, hasPr = true),
        FinishedExerciseSummary("Press inclinado mancuernas", 3, 3, 28.0, 10, hasPr = false),
        FinishedExerciseSummary("Elevaciones laterales", 3, 3, 12.0, 15, hasPr = false),
    ),
)

@Composable
private fun WearPreviewHost(content: @Composable () -> Unit) {
    PolarWearTheme {
        AppScaffold {
            content()
        }
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear01HomeSummaryPreview() {
    WearPreviewHost {
        HomeSummaryScreen(
            snapshot = previewSnapshot,
            refreshing = false,
            pendingSyncCount = 1,
            onRetryUpload = {},
            onGoTrain = {},
            onRetrySync = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear02HomeTrainPreview() {
    WearPreviewHost {
        HomeTrainScreen(
            snapshot = previewSnapshot,
            onSelectRoutine = {},
            onStartFreeWorkout = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear03RoutinePreviewScreenPreview() {
    WearPreviewHost {
        RoutinePreviewScreen(
            routine = previewPrimaryRoutine,
            onStartFrom = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear04LiveActiveSetPreview() {
    WearPreviewHost {
        LiveActiveSetScreen(
            session = previewActiveSession,
            onDoneSet = {},
            onOpenBelow = {},
            onAddExercise = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear05LiveRestPreview() {
    WearPreviewHost {
        LiveRestScreen(
            session = previewRestSession,
            nowMs = PREVIEW_NOW_MS,
            onEditLastSet = { _, _ -> },
            onAdjustRest = {},
            onSkipRest = {},
            onOpenBelow = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear05LiveRestNextExercisePreview() {
    WearPreviewHost {
        LiveRestScreen(
            session = previewRestSession.copy(curExIdx = 1),
            nowMs = PREVIEW_NOW_MS,
            onEditLastSet = { _, _ -> },
            onAdjustRest = {},
            onSkipRest = {},
            onOpenBelow = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear06RotaryEditorPreview() {
    WearPreviewHost {
        RotarySetEditorScreen(
            initialSet = LiveSet(w = 82.5, r = 6, rir = 1, kind = SetKind.FAILURE),
            initialStep = 2.5,
            tracking = "reps",
            unilateralDefault = false,
            headerText = "Desc. 02:15",
            initialTab = SetEditorTab.WEIGHT,
            onSave = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear07LiveBelowSetPreview() {
    WearPreviewHost {
        LiveBelowSetScreen(
            session = previewActiveSession,
            nowMs = PREVIEW_NOW_MS,
            onBackToTop = {},
            onEditSet = { _, _ -> },
            onAddSet = {},
            onAddDropSet = { _, _ -> },
            onOpenSupersetPicker = {},
            onUpdateNote = { _, _ -> },
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear08LiveMenuPreview() {
    WearPreviewHost {
        LiveMenuScreen(
            session = previewActiveSession,
            nowMs = PREVIEW_NOW_MS,
            onOpenRoutineList = {},
            onTogglePause = {},
            onNextExercise = {},
            onConfirmFinish = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear09LiveExerciseListPreview() {
    WearPreviewHost {
        LiveExerciseListScreen(
            session = previewActiveSession,
            onSelectExercise = {},
            onSwapExercise = {},
            onAddExercise = {},
            onFinishSession = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun Wear10LiveSessionDonePreview() {
    WearPreviewHost {
        LiveSessionDoneScreen(
            summary = previewFinishedSummary,
            syncStatus = WorkoutSyncStatus.SYNCED,
            onRetryUpload = {},
            onOpenOnPhone = { true },
            onDone = {},
        )
    }
}

private val previewMediaState = WearMediaState(
    phoneConnected = true,
    permissionGranted = true,
    hasSession = true,
    appName = "YouTube Music",
    title = "Breathe (In the Air)",
    artist = "Pink Floyd",
    durationMs = 170_000L,
    positionMs = 64_000L,
    positionUpdatedAtMs = PREVIEW_NOW_MS,
    isPlaying = true,
    volume = 9,
    maxVolume = 15,
    source = MediaSource.PHONE,
)

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun WearCountdownPreview() {
    WearPreviewHost {
        WorkoutCountdownScreen(
            title = "Empuje A",
            onFinished = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun WearMediaPreview() {
    WearPreviewHost {
        LiveMediaScreen(
            state = previewMediaState,
            nowMs = PREVIEW_NOW_MS,
            onPrev = {},
            onPlayPause = {},
            onNext = {},
            onOpenVolume = {},
            onOpenPhonePermission = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun WearVolumePreview() {
    WearPreviewHost {
        LiveVolumeScreen(
            state = previewMediaState,
            onSetVolume = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun WearSupersetPickerPreview() {
    WearPreviewHost {
        SupersetPickerScreen(
            session = previewActiveSession,
            currentExIdx = 0,
            onLink = {},
            onGoToPartner = {},
            onUnlink = {},
        )
    }
}

private val previewRemotePhoneLive = RemotePhoneLive(
    sessionId = "live-2026-12-29-empuje-a-abc",
    origin = "phone",
    status = "active",
    rev = 4L,
    updatedAtMs = PREVIEW_NOW_MS,
    date = "2026-12-29",
    day = "Empuje A",
    startedAtMs = PREVIEW_NOW_MS - 600_000L,
    exercises = listOf(
        RemoteLiveExercise(
            name = "Press banca con barra",
            sets = listOf(
                RemoteLiveSet(w = 80.0, r = 8, done = true),
                RemoteLiveSet(w = 80.0, r = 8, done = true),
                RemoteLiveSet(w = 80.0, r = 8, done = false),
            ),
        ),
        RemoteLiveExercise(
            name = "Press inclinado",
            sets = listOf(
                RemoteLiveSet(w = 28.0, r = 10, done = false),
                RemoteLiveSet(w = 28.0, r = 10, done = false),
            ),
        ),
    ),
)

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun WearRemoteHandoffSummaryPreview() {
    WearPreviewHost {
        HomeSummaryScreen(
            snapshot = previewSnapshot,
            refreshing = false,
            remotePhoneLive = previewRemotePhoneLive,
            onGoTrain = {},
            onRetrySync = {},
        )
    }
}

@Preview(device = "id:wearos_large_round", showSystemUi = true, backgroundColor = 0xFF0A0D0E, showBackground = true)
@Composable
fun WearRemoteConflictPreview() {
    WearPreviewHost {
        RemoteConflictScreen(
            remote = previewRemotePhoneLive,
            nextTitle = "Tirón B",
            onResumeRemote = {},
            onStartSeparate = {},
        )
    }
}
