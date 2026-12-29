package app.rackmark.gym.wear

import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearRoutineExercise
import app.rackmark.gym.wear.live.ActiveSessionCodec
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class ActiveSessionCodecTest {
    @Test
    fun roundTripPreservaEstadoCompletoYDescanso() {
        val routine = WearRoutine(
            name = "Pull",
            sub = "Espalda",
            color = null,
            weekdays = listOf(1),
            lastDate = null,
            exercises = listOf(
                WearRoutineExercise(
                    name = "Remo con barra",
                    sets = 3,
                    reps = 10,
                    repsMax = null,
                    restSec = 90,
                    setPlan = emptyList(),
                    weightStep = 2.5,
                    unilateral = false,
                    tracking = "reps",
                    fixedNote = "Espalda neutra",
                    lastSets = emptyList(),
                    history = emptyList(),
                ),
                WearRoutineExercise(
                    name = "Face pull",
                    sets = 3,
                    reps = 15,
                    repsMax = null,
                    restSec = 60,
                    setPlan = emptyList(),
                    weightStep = 2.5,
                    unilateral = false,
                    tracking = "reps",
                    fixedNote = null,
                    lastSets = emptyList(),
                    history = emptyList(),
                ),
            ),
        )

        var state = LiveWorkoutEngine.startRoutine(routine, 0, nowMs = 5_000L, todayIso = "2026-12-29")
        state = state.copy(rev = 7L, updatedAtMs = 25_000L)
        state = LiveWorkoutEngine.linkSuperset(state, 0, 1)
        state = LiveWorkoutEngine.updateSet(state, 0, 0) { it.copy(w = 62.5, r = 10, rir = 2) }
        state = LiveWorkoutEngine.updateExerciseNote(state, 0, "Cinturón en la última")
        state = LiveWorkoutEngine.recordHeartRate(state, 132)
        state = LiveWorkoutEngine.completeCurrentSet(state, nowMs = 20_000L)

        val encoded = ActiveSessionCodec.encode(state)
        val decoded = ActiveSessionCodec.decode(encoded)
        assertNotNull(decoded)
        assertEquals(state.sessionId, decoded!!.sessionId)
        assertEquals(7L, decoded.rev)
        assertEquals(25_000L, decoded.updatedAtMs)
        assertEquals(state.day, decoded.day)
        assertEquals(state.curSetIdx, decoded.curSetIdx)
        assertEquals("ss-1", decoded.exercises[0].supersetId)
        assertEquals("ss-1", decoded.exercises[1].supersetId)
        assertEquals("Cinturón en la última", decoded.exercises[0].note)
        assertEquals(62.5, decoded.exercises[0].sets[0].w, 0.001)
        assertEquals(2, decoded.exercises[0].sets[0].rir)
        assertEquals(132, decoded.hr.currentBpm)
    }

    @Test
    fun jsonInvalidoDevuelveNull() {
        assertNull(ActiveSessionCodec.decode("{no valido"))
        assertNull(ActiveSessionCodec.decode("{}"))
    }
}
