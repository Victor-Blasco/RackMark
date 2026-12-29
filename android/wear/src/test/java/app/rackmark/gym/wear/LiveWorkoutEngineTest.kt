package app.rackmark.gym.wear

import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.data.ExerciseHistoryEntry
import app.rackmark.gym.wear.data.SetPlanSpec
import app.rackmark.gym.wear.data.SetSnapshot
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearRoutineExercise
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import app.rackmark.gym.wear.live.SetKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveWorkoutEngineTest {
    private val sampleRoutine = WearRoutine(
        name = "Push",
        sub = "Pecho",
        color = "#2DD4BF",
        weekdays = listOf(0, 3),
        lastDate = "2026-12-26",
        exercises = listOf(
            WearRoutineExercise(
                name = "Press banca",
                sets = 3,
                reps = 8,
                repsMax = 10,
                restSec = 120,
                setPlan = listOf(SetPlanSpec("W", 10), SetPlanSpec("S", 8), SetPlanSpec("F", 8)),
                weightStep = 2.5,
                unilateral = false,
                tracking = "reps",
                fixedNote = "Pausa 1s",
                lastSets = listOf(SetSnapshot(w = 60.0, r = 10), SetSnapshot(w = 80.0, r = 8)),
                history = listOf(ExerciseHistoryEntry("2026-12-20", "80×8, 8", emptyList())),
                maxE1rm = 101.3,
                maxWeight = 80.0,
            ),
            WearRoutineExercise(
                name = "Elevaciones laterales",
                sets = 2,
                reps = 12,
                repsMax = null,
                restSec = 60,
                setPlan = emptyList(),
                weightStep = 1.0,
                unilateral = true,
                tracking = "reps",
                fixedNote = null,
                lastSets = listOf(SetSnapshot(w = 10.0, r = 12, rL = 12, rR = 11)),
                history = emptyList(),
            ),
        ),
    )

    @Test
    fun startRoutinePrecargaPesosYTiposDesdePlan() {
        val state = LiveWorkoutEngine.startRoutine(sampleRoutine, startExIdx = 0, nowMs = 100_000L, todayIso = "2026-12-29")
        assertTrue(state.sessionId.startsWith("wear-2026-12-29-push-"))
        assertEquals(2, state.exercises.size)
        val bench = state.exercises[0]
        assertEquals(3, bench.sets.size)
        assertEquals(SetKind.WARMUP, bench.sets[0].kind)
        assertEquals(60.0, bench.sets[0].w, 0.001)
        assertEquals(SetKind.STANDARD, bench.sets[1].kind)
        assertEquals(80.0, bench.sets[1].w, 0.001)
        assertEquals(SetKind.FAILURE, bench.sets[2].kind)
        assertEquals(80.0, bench.sets[2].w, 0.001)
    }

    @Test
    fun completeCurrentSetArrancaDescansoSobreLaSerieHechaYAvanza() {
        val start = LiveWorkoutEngine.startRoutine(sampleRoutine, 0, nowMs = 1_000L, todayIso = "2026-12-29")
        val after = LiveWorkoutEngine.completeCurrentSet(start, nowMs = 10_000L)
        assertTrue(after.exercises[0].sets[0].done)
        assertEquals(0, after.curExIdx)
        assertEquals(1, after.curSetIdx)
        val rest = after.rest
        assertNotNull(rest)
        assertEquals(0, rest!!.exIdx)
        assertEquals(0, rest.setIdx)
        assertEquals(120, rest.totalSec)
        assertEquals(130_000L, rest.untilMs)
    }

    @Test
    fun adjustRestYSkipRestGuardanTiempoRealDescansado() {
        val start = LiveWorkoutEngine.startRoutine(sampleRoutine, 0, nowMs = 1_000L, todayIso = "2026-12-29")
        val resting = LiveWorkoutEngine.completeCurrentSet(start, nowMs = 10_000L)
        val extended = LiveWorkoutEngine.adjustRest(resting, deltaSec = 15, nowMs = 20_000L)
        assertEquals(125, extended.restRemainingSec(20_000L))
        assertEquals(125, extended.rest!!.totalSec)

        val skipped = LiveWorkoutEngine.skipRest(extended, nowMs = 55_000L)
        assertNull(skipped.rest)
        assertEquals(45, skipped.exercises[0].sets[0].restSec)

        val shortRest = LiveWorkoutEngine.completeCurrentSet(skipped, nowMs = 60_000L)
        val expiredByMinus = LiveWorkoutEngine.adjustRest(shortRest, deltaSec = -200, nowMs = 65_000L)
        assertNull(expiredByMinus.rest)
        assertEquals(5, expiredByMinus.exercises[0].sets[1].restSec)
    }

    @Test
    fun updateSetPropagaASeriesPendientesYSincronizaUnilateral() {
        val start = LiveWorkoutEngine.startRoutine(sampleRoutine, 1, nowMs = 1_000L, todayIso = "2026-12-29")
        val after = LiveWorkoutEngine.updateSet(start, exIdx = 1, setIdx = 0) {
            it.copy(w = 12.0, rL = 14, rR = 13)
        }
        val first = after.exercises[1].sets[0]
        assertEquals(12.0, first.w, 0.001)
        assertEquals(14, first.r)
        assertEquals(14, first.rL)
        assertEquals(13, first.rR)

        // La segunda serie tenía distinto rR (11 vs 11), así que propagamos en otro caso idéntico.
        val s0 = LiveWorkoutEngine.updateSet(start, exIdx = 0, setIdx = 1) { it.copy(w = 82.5, r = 9) }
        assertEquals(82.5, s0.exercises[0].sets[1].w, 0.001)
        assertEquals(82.5, s0.exercises[0].sets[2].w, 0.001)
        assertEquals(9, s0.exercises[0].sets[2].r)
    }

    @Test
    fun togglePauseCongelaElCronometroYElDescanso() {
        val start = LiveWorkoutEngine.startRoutine(sampleRoutine, 0, nowMs = 0L, todayIso = "2026-12-29")
        val resting = LiveWorkoutEngine.completeCurrentSet(start, nowMs = 10_000L)
        val paused = LiveWorkoutEngine.togglePause(resting, nowMs = 30_000L)
        assertTrue(paused.isPaused)
        assertEquals(30, paused.elapsedSec(90_000L))
        assertEquals(100, paused.restRemainingSec(90_000L))

        val resumed = LiveWorkoutEngine.togglePause(paused, nowMs = 90_000L)
        assertEquals(30, resumed.elapsedSec(90_000L))
        assertEquals(100, resumed.restRemainingSec(90_000L))
        assertEquals(190_000L, resumed.rest!!.untilMs)
    }

    @Test
    fun swapAddFinishYHeartRateFuncionanYDetectanPr() {
        var state = LiveWorkoutEngine.startRoutine(sampleRoutine, 0, nowMs = 0L, todayIso = "2026-12-29")
        state = LiveWorkoutEngine.recordHeartRate(state, 10) // inválido, ignorado
        state = LiveWorkoutEngine.recordHeartRate(state, 120)
        state = LiveWorkoutEngine.recordHeartRate(state, 150)
        state = LiveWorkoutEngine.updateSet(state, 0, 0) { it.copy(w = 85.0, r = 8) }
        state = LiveWorkoutEngine.completeCurrentSet(state, nowMs = 30_000L)
        state = LiveWorkoutEngine.swapExercise(
            state = state,
            exIdx = 1,
            entry = CatalogEntry("Pájaros en polea", "Hombro", 2.5, false, "reps", emptyList(), 5),
            snapshot = null,
            nowMs = 40_000L,
        )
        assertEquals("Pájaros en polea", state.exercises[1].name)

        val summary = LiveWorkoutEngine.finishSession(state, nowMs = 120_000L)
        assertEquals(120, summary.durationSec)
        assertEquals(1, summary.doneSets)
        assertEquals(680, summary.tonnageKg)
        assertEquals(1, summary.prsCount)
        assertEquals(135, summary.avgHr)
        assertEquals(150, summary.maxHr)
    }
}
