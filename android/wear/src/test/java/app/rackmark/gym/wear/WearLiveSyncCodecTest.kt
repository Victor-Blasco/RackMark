package app.rackmark.gym.wear

import app.rackmark.gym.wear.data.ExerciseHistoryEntry
import app.rackmark.gym.wear.data.SetSnapshot
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearRoutineExercise
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.data.WeeklySummary
import app.rackmark.gym.wear.live.HeartRateTelemetry
import app.rackmark.gym.wear.live.LiveExercise
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.sync.WatchLiveSyncAction
import app.rackmark.gym.wear.sync.WearLiveSyncCodec
import app.rackmark.gym.wear.sync.WearLiveSyncReconciler
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WearLiveSyncCodecTest {
    private val sampleSnapshot = WearSnapshot(
        schemaVersion = 1,
        generatedAt = 1_000L,
        suggestedRoutine = "Empuje",
        weeklySummary = WeeklySummary(
            targetDays = 4,
            completedDays = 1,
            weekDaysMask = listOf(true, false, false, false, false, false, false),
            todayWeekday = 0,
            lastSession = null,
            recentSessions = emptyList(),
        ),
        routines = listOf(
            WearRoutine(
                name = "Empuje",
                sub = "Pecho",
                color = "#2DD4BF",
                weekdays = listOf(0),
                lastDate = "2026-12-26",
                exercises = listOf(
                    WearRoutineExercise(
                        name = "Press banca",
                        sets = 3,
                        reps = 8,
                        repsMax = 10,
                        restSec = 150,
                        setPlan = emptyList(),
                        weightStep = 2.5,
                        unilateral = false,
                        tracking = "reps",
                        fixedNote = "Pausa 1s",
                        lastSets = listOf(SetSnapshot(w = 80.0, r = 8)),
                        history = listOf(ExerciseHistoryEntry("2026-12-26", "80×8, 8", emptyList())),
                        maxE1rm = 101.3,
                        maxWeight = 80.0,
                    ),
                ),
            ),
        ),
        catalog = emptyList(),
    )

    private fun basePhoneRemote(rev: Long = 5L, updatedAtMs: Long = 1_767_000_050_000L) =
        WearLiveSyncCodec.decode(
            """
            {
              "schemaVersion": 1,
              "sessionId": "live-2026-12-29-empuje-1",
              "origin": "phone",
              "status": "active",
              "rev": $rev,
              "updatedAtMs": $updatedAtMs,
              "date": "2026-12-29",
              "day": "Empuje",
              "startedAtMs": 1767000000000,
              "curExIdx": 0,
              "curSetIdx": 0,
              "targetRestSec": 120,
              "exercises": [{"name":"Press banca","sets":[{"w":80,"r":8,"done":true,"kind":"S"}]}]
            }
            """.trimIndent(),
        )!!

    private fun baseLocalSession(sessionId: String = "live-2026-12-29-empuje-1", rev: Long = 4L) =
        LiveSessionState(
            sessionId = sessionId,
            date = "2026-12-29",
            day = "Empuje",
            startedAtMs = 1_767_000_000_000L,
            exercises = emptyList(),
            rev = rev,
            updatedAtMs = 1_767_000_040_000L,
        )

    @Test
    fun roundTripYEnriquecimientoConSnapshotPreservandoHrLocal() {
        val localWatch = LiveSessionState(
            sessionId = "live-2026-12-29-empuje-1",
            date = "2026-12-29",
            day = "Empuje",
            startedAtMs = 1_767_000_000_000L,
            exercises = listOf(
                LiveExercise(
                    name = "Press banca",
                    note = "Buen ritmo",
                    supersetId = "ss-1",
                    sets = listOf(LiveSet(w = 80.0, r = 8, done = true, kind = SetKind.STANDARD)),
                ),
            ),
            hr = HeartRateTelemetry(currentBpm = 140, avgBpm = 132, maxBpm = 155, minBpm = 98, sampleCount = 12, sumBpm = 1584L),
            rev = 2L,
            updatedAtMs = 1_767_000_010_000L,
        )

        val watchJson = WearLiveSyncCodec.encode(localWatch, WearLiveSyncCodec.STATUS_ACTIVE, 1_767_000_010_000L)
        val phoneJson = JSONObject(watchJson).apply {
            put("origin", "phone")
            put("rev", 3L)
            put("updatedAtMs", 1_767_000_020_000L)
            put("hr", JSONObject().put("currentBpm", 110).put("avgBpm", 110))
        }.toString()

        val remote = WearLiveSyncCodec.decode(phoneJson)
        assertNotNull(remote)
        val hydrated = WearLiveSyncCodec.toLiveSessionState(remote!!, sampleSnapshot, existingLocal = localWatch)
        assertEquals(3L, hydrated.rev)
        assertEquals("Pausa 1s", hydrated.exercises[0].fixedNote)
        assertEquals(1, hydrated.exercises[0].history.size)
        assertEquals("ss-1", hydrated.exercises[0].supersetId)
        assertEquals(140, hydrated.hr.currentBpm)
        assertEquals(132, hydrated.hr.avgBpm)
        assertEquals(12, hydrated.hr.sampleCount)
    }

    @Test
    fun ofreceHandoffCuandoElRelojEstaLibre() {
        val action = WearLiveSyncReconciler.reconcile(null, basePhoneRemote(), sampleSnapshot, nowMs = 1_767_000_060_000L)
        assertTrue(action is WatchLiveSyncAction.OfferHandoff)
    }

    @Test
    fun ignoraSesionRemotaCaducada() {
        val remote = basePhoneRemote(updatedAtMs = 1_000_000L)
        val action = WearLiveSyncReconciler.reconcile(
            null,
            remote,
            sampleSnapshot,
            nowMs = 1_000_000L + WearLiveSyncCodec.REMOTE_MAX_AGE_MS + 1L,
        )
        assertTrue(action is WatchLiveSyncAction.Ignore)
    }

    @Test
    fun ignoraSesionRemotaActivaSiElRelojYaLaCerroLocalmente() {
        val action = WearLiveSyncReconciler.reconcile(
            local = null,
            remote = basePhoneRemote(),
            snapshot = sampleSnapshot,
            nowMs = 1_767_000_060_000L,
            recentlyClosedSessionIds = setOf("live-2026-12-29-empuje-1"),
        )
        assertEquals(WatchLiveSyncAction.Ignore(clearOffer = true), action)
    }

    @Test
    fun aplicaActualizacionCuandoLaRevisionDelMovilEsMayor() {
        val action = WearLiveSyncReconciler.reconcile(baseLocalSession(rev = 4L), basePhoneRemote(rev = 5L), sampleSnapshot, nowMs = 1_767_000_060_000L)
        assertTrue(action is WatchLiveSyncAction.ApplyUpdate)
    }

    @Test
    fun ignoraEcosORevisionAnteriorDeLaMismaSesion() {
        val action = WearLiveSyncReconciler.reconcile(baseLocalSession(rev = 6L), basePhoneRemote(rev = 5L), sampleSnapshot, nowMs = 1_767_000_060_000L)
        assertTrue(action is WatchLiveSyncAction.Ignore)
    }

    @Test
    fun reportaConflictoCuandoElSessionIdEsDistinto() {
        val action = WearLiveSyncReconciler.reconcile(baseLocalSession(sessionId = "wear-other"), basePhoneRemote(), sampleSnapshot, nowMs = 1_767_000_060_000L)
        assertTrue(action is WatchLiveSyncAction.Conflict)
    }

    @Test
    fun cierraSesionLocalCuandoElMovilDescartaOFinaliza() {
        val closedRemote = WearLiveSyncCodec.decode(
            WearLiveSyncCodec.encodeTerminal("live-2026-12-29-empuje-1", 6L, WearLiveSyncCodec.STATUS_DISCARDED, 1_767_000_070_000L),
        )!!.copy(origin = "phone")
        val action = WearLiveSyncReconciler.reconcile(baseLocalSession(), closedRemote, sampleSnapshot, nowMs = 1_767_000_070_000L)
        assertTrue(action is WatchLiveSyncAction.CloseLocal)
        assertEquals(WearLiveSyncCodec.STATUS_DISCARDED, (action as WatchLiveSyncAction.CloseLocal).reason)
    }

    @Test
    fun encodeHrPulseDevuelveJsonCompacto() {
        val state = LiveSessionState(
            sessionId = "live-1",
            date = "2026-12-29",
            day = "Empuje",
            startedAtMs = 1_000L,
            exercises = emptyList(),
            hr = HeartRateTelemetry(currentBpm = 135, avgBpm = 128, maxBpm = 152, minBpm = 90),
        )
        val raw = WearLiveSyncCodec.encodeHrPulse(state)
        assertNotNull(raw)
        val json = JSONObject(raw!!)
        assertEquals("live-1", json.getString("sessionId"))
        assertEquals(135, json.getInt("currentBpm"))
        assertEquals(128, json.getInt("avgBpm"))
    }
}
