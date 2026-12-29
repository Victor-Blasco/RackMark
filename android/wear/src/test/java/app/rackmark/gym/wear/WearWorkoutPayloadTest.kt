package app.rackmark.gym.wear

import app.rackmark.gym.wear.live.LiveExercise
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.live.HeartRateTelemetry
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.sync.WearWorkoutPayloadCodec
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WearWorkoutPayloadTest {

    @Test
    fun fromSessionSerializesDoneSetsProportionalDurationAndTelemetry() {
        val state = LiveSessionState(
            sessionId = "wear-2026-12-29-empuje-abc",
            date = "2026-12-29",
            day = "Empuje",
            startedAtMs = 1_000_000L,
            exercises = listOf(
                LiveExercise(
                    name = "Press banca",
                    note = "Pausa abajo",
                    startedAtMs = 1_005_000L,
                    sets = listOf(
                        LiveSet(w = 60.0, r = 10, done = true, kind = SetKind.WARMUP),
                        LiveSet(w = 80.0, r = 8, done = true, restSec = 120, rir = 1, kind = SetKind.STANDARD),
                        LiveSet(w = 80.0, r = 6, done = false, kind = SetKind.STANDARD),
                    ),
                ),
                LiveExercise(
                    name = "Curl mancuerna",
                    unilateral = true,
                    sets = listOf(
                        LiveSet(w = 14.0, r = 11, rL = 10, rR = 12, done = true, restSec = 60, kind = SetKind.FAILURE),
                    ),
                ),
                LiveExercise(
                    name = "Sin completar",
                    sets = listOf(LiveSet(w = 20.0, r = 12, done = false)),
                ),
            ),
            hr = HeartRateTelemetry(currentBpm = 132, avgBpm = 126, maxBpm = 151, minBpm = 94, sampleCount = 10, sumBpm = 1260),
        )

        val raw = WearWorkoutPayloadCodec.fromSession(state, finishedAtMs = 1_000_000L + 1_800_000L)
        requireNotNull(raw)

        val json = JSONObject(raw)
        assertEquals(1, json.getInt("schemaVersion"))
        assertEquals("wear-2026-12-29-empuje-abc", json.getString("sessionId"))
        assertEquals("2026-12-29", json.getString("date"))
        assertEquals("Empuje", json.getString("day"))
        assertEquals(1800, json.getInt("durationSec"))
        assertEquals(126, json.getInt("avgHr"))
        assertEquals(151, json.getInt("maxHr"))
        assertEquals(94, json.getInt("minHr"))

        val exs = json.getJSONArray("exercises")
        assertEquals(2, exs.length())

        val bench = exs.getJSONObject(0)
        assertEquals("Press banca", bench.getString("name"))
        assertEquals(1_005_000L, bench.getLong("ts"))
        assertEquals("Pausa abajo", bench.getString("note"))
        assertEquals(20.0, bench.getDouble("durMin"), 0.01)
        val benchSets = bench.getJSONArray("sets")
        assertEquals(2, benchSets.length())
        assertEquals("W", benchSets.getJSONObject(0).getString("kind"))
        assertEquals(120, benchSets.getJSONObject(1).getInt("restSec"))
        assertEquals(1, benchSets.getJSONObject(1).getInt("rir"))

        val curl = exs.getJSONObject(1)
        assertEquals(10.0, curl.getDouble("durMin"), 0.01)
        assertFalse(curl.has("note"))
        val curlSet = curl.getJSONArray("sets").getJSONObject(0)
        assertEquals(10, curlSet.getInt("rL"))
        assertEquals(12, curlSet.getInt("rR"))
        assertEquals("F", curlSet.getString("kind"))
    }

    @Test
    fun fromSessionReturnsNullWhenNoCompletedSets() {
        val state = LiveSessionState(
            sessionId = "wear-empty",
            date = "2026-12-29",
            day = "Libre",
            startedAtMs = 1_000L,
            exercises = listOf(
                LiveExercise(name = "Sentadilla", sets = listOf(LiveSet(w = 100.0, r = 5, done = false))),
            ),
        )
        assertNull(WearWorkoutPayloadCodec.fromSession(state, finishedAtMs = 60_000L))
    }

    @Test
    fun extractSessionIdFromAckPathAndSafeFileNameWork() {
        assertEquals(
            "wear-2026-12-29-empuje-1",
            WearWorkoutPayloadCodec.extractSessionIdFromAckPath("/rackmark/workout_ack/v1/wear-2026-12-29-empuje-1"),
        )
        assertNull(WearWorkoutPayloadCodec.extractSessionIdFromAckPath("/rackmark/workout_ack/v1/"))
        assertNull(WearWorkoutPayloadCodec.extractSessionIdFromAckPath("/rackmark/workout_ack/v1/a/b"))
        assertNull(WearWorkoutPayloadCodec.extractSessionIdFromAckPath("/other/path"))
        assertTrue(WearWorkoutPayloadCodec.safeFileName("../bad:id/1").none { it == '/' || it == ':' })
    }
}
