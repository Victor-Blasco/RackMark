package app.rackmark.gym.wear.live

import app.rackmark.gym.wear.data.CatalogEntry
import app.rackmark.gym.wear.data.SetSnapshot
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearRoutineExercise
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.theme.PolarFormat
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/** Motor puro del flujo `En vivo` en Wear OS (sin dependencias de Android ni UI). */
object LiveWorkoutEngine {
    const val DEFAULT_REST_SEC = 120
    const val DEFAULT_WEIGHT_STEP = 2.5
    private const val MIN_VALID_HR = 30
    private const val MAX_VALID_HR = 240
    private const val MAX_NOTE_CHARS = 200

    /** Inicia una sesión a partir de una rutina sincronizada, opcionalmente desde un ejercicio concreto. */
    fun startRoutine(
        routine: WearRoutine,
        startExIdx: Int,
        nowMs: Long,
        todayIso: String,
    ): LiveSessionState {
        val exercises = routine.exercises.mapIndexed { idx, ex ->
            buildExerciseFromRoutine(ex, startNow = if (idx == startExIdx) nowMs else null)
        }
        val safeIdx = if (exercises.isEmpty()) 0 else startExIdx.coerceIn(0, exercises.lastIndex)
        return LiveSessionState(
            sessionId = buildSessionId(todayIso, routine.name, nowMs),
            date = todayIso,
            day = routine.name,
            startedAtMs = nowMs,
            curExIdx = safeIdx,
            curSetIdx = 0,
            exercises = exercises,
        )
    }

    /** Inicia un entreno libre con un primer ejercicio opcional del catálogo. */
    fun startFreeWorkout(
        firstExercise: CatalogEntry?,
        snapshot: WearSnapshot?,
        nowMs: Long,
        todayIso: String,
    ): LiveSessionState {
        val exercises = if (firstExercise != null) {
            listOf(buildExerciseFromCatalog(firstExercise, snapshot, startNow = nowMs))
        } else {
            emptyList()
        }
        return LiveSessionState(
            sessionId = buildSessionId(todayIso, "Libre", nowMs),
            date = todayIso,
            day = "Libre",
            startedAtMs = nowMs,
            curExIdx = 0,
            curSetIdx = 0,
            exercises = exercises,
        )
    }

    /** Completa la serie activa, arranca el descanso apuntando a ella y avanza el puntero. */
    fun completeCurrentSet(state: LiveSessionState, nowMs: Long): LiveSessionState {
        val exIdx = state.curExIdx
        val ex = state.exercises.getOrNull(exIdx) ?: return state
        val setIdx = state.curSetIdx
        val current = ex.sets.getOrNull(setIdx) ?: return state

        val updatedSets = ex.sets.toMutableList()
        updatedSets[setIdx] = current.copy(done = true)
        val allDone = updatedSets.all { it.done }

        val updatedEx = ex.copy(
            sets = updatedSets,
            startedAtMs = ex.startedAtMs ?: nowMs,
            completedAtMs = if (allDone) nowMs else ex.completedAtMs,
        )
        val updatedExercises = state.exercises.toMutableList()
        updatedExercises[exIdx] = updatedEx

        val nextPointer = findNextPending(updatedExercises, exIdx, setIdx)
        val restSec = updatedEx.targetRestSec.coerceAtLeast(15)
        val rest = RestState(
            totalSec = restSec,
            startedAtMs = nowMs,
            untilMs = nowMs + restSec * 1000L,
            exIdx = exIdx,
            setIdx = setIdx,
            pausedRemainingSec = if (state.isPaused) restSec else null,
        )

        val stampedExercises = if (nextPointer.first != exIdx) {
            updatedExercises.mapIndexed { idx, item ->
                if (idx == nextPointer.first && item.startedAtMs == null) {
                    item.copy(startedAtMs = nowMs)
                } else {
                    item
                }
            }
        } else {
            updatedExercises
        }

        return state.copy(
            exercises = stampedExercises,
            curExIdx = nextPointer.first,
            curSetIdx = nextPointer.second,
            rest = rest,
        )
    }

    /** Ajusta el descanso activo (`-15s` / `+15s`). Si llega a `<= 0` lo cierra y guarda el tiempo real. */
    fun adjustRest(state: LiveSessionState, deltaSec: Int, nowMs: Long): LiveSessionState {
        val rest = state.rest ?: return state
        val remSec = state.restRemainingSec(nowMs)
        val newRem = remSec + deltaSec
        if (newRem <= 0) {
            return finishRest(state, nowMs)
        }
        val newTotal = max(rest.totalSec, newRem)
        val updatedRest = if (rest.pausedRemainingSec != null) {
            rest.copy(totalSec = newTotal, pausedRemainingSec = newRem)
        } else {
            rest.copy(totalSec = newTotal, untilMs = nowMs + newRem * 1000L)
        }
        return state.copy(rest = updatedRest)
    }

    /** Omite el descanso y registra el tiempo real descansado en la serie recién completada. */
    fun skipRest(state: LiveSessionState, nowMs: Long): LiveSessionState = finishRest(state, nowMs)

    /** Cierra el descanso al llegar a cero y registra el tiempo real descansado. */
    fun onRestExpired(state: LiveSessionState, nowMs: Long): LiveSessionState = finishRest(state, nowMs)

    /** Edita una serie y propaga peso/reps a series posteriores pendientes que tuvieran los mismos valores. */
    fun updateSet(
        state: LiveSessionState,
        exIdx: Int,
        setIdx: Int,
        transform: (LiveSet) -> LiveSet,
    ): LiveSessionState {
        val ex = state.exercises.getOrNull(exIdx) ?: return state
        val original = ex.sets.getOrNull(setIdx) ?: return state
        val transformed = normalizeSet(transform(original))

        val weightOrRepsChanged = abs(transformed.w - original.w) > 0.001 ||
            transformed.r != original.r ||
            transformed.rL != original.rL ||
            transformed.rR != original.rR

        val updatedSets = ex.sets.mapIndexed { idx, s ->
            when {
                idx == setIdx -> transformed
                idx > setIdx && !s.done && weightOrRepsChanged &&
                    abs(s.w - original.w) < 0.001 &&
                    s.r == original.r &&
                    s.rL == original.rL &&
                    s.rR == original.rR -> s.copy(
                    w = transformed.w,
                    r = transformed.r,
                    rL = transformed.rL,
                    rR = transformed.rR,
                )
                else -> s
            }
        }

        val updatedExercises = state.exercises.toMutableList()
        updatedExercises[exIdx] = ex.copy(
            sets = updatedSets,
            unilateral = ex.unilateral || (transformed.rL != null && transformed.rR != null),
        )
        return state.copy(exercises = updatedExercises)
    }

    /** Añade una serie al ejercicio clonando peso/reps de la última serie existente. */
    fun addSet(state: LiveSessionState, exIdx: Int): LiveSessionState {
        val ex = state.exercises.getOrNull(exIdx) ?: return state
        val template = ex.sets.lastOrNull()
        val newSet = if (template != null) {
            template.copy(done = false, restSec = null, rir = null)
        } else {
            LiveSet(w = 0.0, r = if (ex.tracking == "time") 30 else 10, kind = SetKind.STANDARD)
        }
        val updatedExercises = state.exercises.toMutableList()
        updatedExercises[exIdx] = ex.copy(
            sets = ex.sets + newSet,
            completedAtMs = null,
        )
        val shouldPointToNew = exIdx == state.curExIdx && ex.allSetsDone
        return state.copy(
            exercises = updatedExercises,
            curSetIdx = if (shouldPointToNew) ex.sets.size else state.curSetIdx,
        )
    }

    /** Cambia el ejercicio activo y sitúa el puntero en su primera serie pendiente (o la última si acabó). */
    fun selectExercise(state: LiveSessionState, exIdx: Int, nowMs: Long = state.startedAtMs): LiveSessionState {
        val ex = state.exercises.getOrNull(exIdx) ?: return state
        val targetSet = ex.sets.indexOfFirst { !it.done }.let { idx ->
            if (idx >= 0) idx else (ex.sets.lastIndex).coerceAtLeast(0)
        }
        val updatedExercises = if (ex.startedAtMs == null) {
            state.exercises.toMutableList().apply { this[exIdx] = ex.copy(startedAtMs = nowMs) }
        } else {
            state.exercises
        }
        return state.copy(
            exercises = updatedExercises,
            curExIdx = exIdx,
            curSetIdx = targetSet,
        )
    }

    /** Avanza circularmente al siguiente ejercicio de la sesión. */
    fun nextExercise(state: LiveSessionState, nowMs: Long = state.startedAtMs): LiveSessionState {
        if (state.exercises.isEmpty()) return state
        val nextIdx = (state.curExIdx + 1) % state.exercises.size
        return selectExercise(state, nextIdx, nowMs)
    }

    /** Sustituye el ejercicio indicado por otro del catálogo manteniendo posición en la sesión. */
    fun swapExercise(
        state: LiveSessionState,
        exIdx: Int,
        entry: CatalogEntry,
        snapshot: WearSnapshot?,
        nowMs: Long,
    ): LiveSessionState {
        if (exIdx !in state.exercises.indices) return state
        val replacement = buildExerciseFromCatalog(
            entry = entry,
            snapshot = snapshot,
            startNow = if (exIdx == state.curExIdx) nowMs else null,
            fallbackSets = state.exercises[exIdx].sets.size.coerceAtLeast(3),
            fallbackRestSec = state.exercises[exIdx].targetRestSec,
        )
        val updatedExercises = state.exercises.toMutableList()
        updatedExercises[exIdx] = replacement
        val clearRest = state.rest?.exIdx == exIdx
        return state.copy(
            exercises = updatedExercises,
            curSetIdx = if (exIdx == state.curExIdx) 0 else state.curSetIdx,
            rest = if (clearRest) null else state.rest,
        )
    }

    /** Añade un ejercicio al final de la sesión y lo selecciona automáticamente. */
    fun addExercise(
        state: LiveSessionState,
        entry: CatalogEntry,
        snapshot: WearSnapshot?,
        nowMs: Long,
    ): LiveSessionState {
        val added = buildExerciseFromCatalog(entry, snapshot, startNow = nowMs)
        val updatedExercises = state.exercises + added
        return state.copy(
            exercises = updatedExercises,
            curExIdx = updatedExercises.lastIndex,
            curSetIdx = 0,
        )
    }

    /** Guarda o limpia la nota de un ejercicio (limitada a 200 caracteres). */
    fun updateExerciseNote(state: LiveSessionState, exIdx: Int, note: String): LiveSessionState {
        val ex = state.exercises.getOrNull(exIdx) ?: return state
        val clean = note.trim().take(MAX_NOTE_CHARS)
        val updatedExercises = state.exercises.toMutableList()
        updatedExercises[exIdx] = ex.copy(note = clean)
        return state.copy(exercises = updatedExercises)
    }

    /** Alterna pausa/reanudación preservando tanto el cronómetro total como el descanso en curso. */
    fun togglePause(state: LiveSessionState, nowMs: Long): LiveSessionState {
        val pausedAt = state.pausedAtMs
        return if (pausedAt == null) {
            val pausedRest = state.rest?.let { r ->
                val rem = state.restRemainingSec(nowMs)
                if (rem > 0) r.copy(pausedRemainingSec = rem) else null
            }
            state.copy(pausedAtMs = nowMs, rest = pausedRest)
        } else {
            val deltaPaused = (nowMs - pausedAt).coerceAtLeast(0L)
            val resumedRest = state.rest?.let { r ->
                val rem = r.pausedRemainingSec
                if (rem != null && rem > 0) {
                    r.copy(untilMs = nowMs + rem * 1000L, pausedRemainingSec = null)
                } else {
                    r
                }
            }
            state.copy(
                pausedAtMs = null,
                totalPausedMs = state.totalPausedMs + deltaPaused,
                rest = resumedRest,
            )
        }
    }

    /** Registra una muestra de frecuencia cardíaca válida (`30..240 lpm`). */
    fun recordHeartRate(state: LiveSessionState, bpm: Int): LiveSessionState {
        if (bpm !in MIN_VALID_HR..MAX_VALID_HR) return state
        val hr = state.hr
        val count = hr.sampleCount + 1
        val sum = hr.sumBpm + bpm.toLong()
        val avg = (sum.toDouble() / count.toDouble()).roundToInt()
        val maxBpm = hr.maxBpm?.let { max(it, bpm) } ?: bpm
        val minBpm = hr.minBpm?.let { minOf(it, bpm) } ?: bpm
        return state.copy(
            hr = HeartRateTelemetry(
                currentBpm = bpm,
                avgBpm = avg,
                maxBpm = maxBpm,
                minBpm = minBpm,
                sampleCount = count,
                sumBpm = sum,
            ),
        )
    }

    /** Resume la sesión finalizada con tonelaje, duración, PRs reales y telemetría de FC. */
    fun finishSession(state: LiveSessionState, nowMs: Long): FinishedSessionSummary {
        var totalDoneSets = 0
        var totalTonnage = 0.0
        var prsCount = 0

        val summaries = state.exercises.map { ex ->
            val done = ex.sets.filter { it.done }
            totalDoneSets += done.size
            totalTonnage += done.sumOf { it.tonnageKg() }

            val bestSet = done.maxByOrNull { it.e1rm() }
            val bestWeight = done.maxOfOrNull { it.w } ?: 0.0
            val bestE1rm = bestSet?.e1rm() ?: 0.0

            val beatWeight = ex.maxWeight != null && ex.maxWeight > 0.0 && bestWeight > ex.maxWeight + 0.01
            val beatE1rm = ex.maxE1rm != null && ex.maxE1rm > 0.0 && bestE1rm > ex.maxE1rm + 0.05
            val hasPr = done.isNotEmpty() && (beatWeight || beatE1rm)
            if (hasPr) prsCount += 1

            FinishedExerciseSummary(
                name = ex.name,
                doneSets = done.size,
                totalSets = ex.sets.size,
                bestWeight = bestWeight,
                bestReps = bestSet?.effectiveReps() ?: 0,
                hasPr = hasPr,
            )
        }

        return FinishedSessionSummary(
            sessionId = state.sessionId,
            day = state.day,
            date = state.date,
            durationSec = state.elapsedSec(nowMs),
            tonnageKg = totalTonnage.roundToInt(),
            doneSets = totalDoneSets,
            prsCount = prsCount,
            avgHr = state.hr.avgBpm,
            maxHr = state.hr.maxBpm,
            exercises = summaries,
        )
    }

    private fun finishRest(state: LiveSessionState, nowMs: Long): LiveSessionState {
        val rest = state.rest ?: return state
        val actualRestSec = if (rest.pausedRemainingSec != null) {
            (rest.totalSec - rest.pausedRemainingSec).coerceAtLeast(1)
        } else {
            ((nowMs - rest.startedAtMs) / 1000L).toInt().coerceAtLeast(1)
        }
        val ex = state.exercises.getOrNull(rest.exIdx)
        val set = ex?.sets?.getOrNull(rest.setIdx)
        val updatedExercises = if (ex != null && set != null) {
            val sets = ex.sets.toMutableList()
            sets[rest.setIdx] = set.copy(restSec = actualRestSec)
            state.exercises.toMutableList().apply { this[rest.exIdx] = ex.copy(sets = sets) }
        } else {
            state.exercises
        }
        return state.copy(exercises = updatedExercises, rest = null)
    }

    private fun normalizeSet(set: LiveSet): LiveSet {
        val cleanWeight = set.w.coerceAtLeast(0.0)
        val cleanL = set.rL?.coerceIn(0, 999)
        val cleanR = set.rR?.coerceIn(0, 999)
        val syncedReps = if (cleanL != null && cleanR != null) {
            (cleanL + cleanR + 1) / 2
        } else {
            set.r.coerceIn(0, 999)
        }
        return set.copy(
            w = cleanWeight,
            r = syncedReps,
            rL = cleanL,
            rR = cleanR,
            rir = set.rir?.coerceIn(0, 6),
        )
    }

    private fun findNextPending(exercises: List<LiveExercise>, fromExIdx: Int, fromSetIdx: Int): Pair<Int, Int> {
        val currentEx = exercises.getOrNull(fromExIdx)
        if (currentEx != null) {
            for (i in (fromSetIdx + 1) until currentEx.sets.size) {
                if (!currentEx.sets[i].done) return fromExIdx to i
            }
            for (i in 0 until fromSetIdx) {
                if (!currentEx.sets[i].done) return fromExIdx to i
            }
        }
        for (offset in 1..exercises.size) {
            val idx = (fromExIdx + offset) % exercises.size
            val pending = exercises[idx].sets.indexOfFirst { !it.done }
            if (pending >= 0) return idx to pending
        }
        return fromExIdx to fromSetIdx
    }

    private fun buildExerciseFromRoutine(ex: WearRoutineExercise, startNow: Long?): LiveExercise {
        val count = max(1, max(ex.sets, ex.setPlan.size))
        val fallbackWeight = ex.lastSets.lastOrNull()?.w ?: 0.0
        val sets = List(count) { idx ->
            val prev: SetSnapshot? = ex.lastSets.getOrNull(idx) ?: ex.lastSets.lastOrNull()
            val plan = ex.setPlan.getOrNull(idx)
            val kind = SetKind.fromCode(plan?.kind ?: prev?.kind)
            val reps = prev?.r?.takeIf { it > 0 } ?: plan?.reps ?: ex.reps.coerceAtLeast(1)
            val w = prev?.w ?: fallbackWeight
            LiveSet(
                w = w,
                r = reps,
                rL = if (ex.unilateral) prev?.rL ?: reps else null,
                rR = if (ex.unilateral) prev?.rR ?: reps else null,
                kind = kind,
            )
        }
        return LiveExercise(
            name = ex.name,
            tracking = ex.tracking,
            unilateral = ex.unilateral,
            weightStep = ex.weightStep.takeIf { it > 0.0 } ?: DEFAULT_WEIGHT_STEP,
            targetRestSec = ex.restSec.takeIf { it >= 15 } ?: DEFAULT_REST_SEC,
            fixedNote = ex.fixedNote?.takeIf { it.isNotBlank() },
            sets = sets,
            history = ex.history,
            lastSets = ex.lastSets,
            maxE1rm = ex.maxE1rm,
            maxWeight = ex.maxWeight,
            startedAtMs = startNow,
        )
    }

    private fun buildExerciseFromCatalog(
        entry: CatalogEntry,
        snapshot: WearSnapshot?,
        startNow: Long?,
        fallbackSets: Int = 3,
        fallbackRestSec: Int = DEFAULT_REST_SEC,
    ): LiveExercise {
        val normalized = PolarFormat.normalizeSearch(entry.name)
        val routineMatch = snapshot?.routines
            ?.flatMap { it.exercises }
            ?.firstOrNull { PolarFormat.normalizeSearch(it.name) == normalized }

        if (routineMatch != null) {
            return buildExerciseFromRoutine(routineMatch, startNow)
        }

        val count = max(1, max(fallbackSets, entry.lastSets.size))
        val fallbackWeight = entry.lastSets.lastOrNull()?.w ?: 0.0
        val defaultReps = if (entry.tracking == "time") 30 else 10
        val sets = List(count) { idx ->
            val prev = entry.lastSets.getOrNull(idx) ?: entry.lastSets.lastOrNull()
            val reps = prev?.r?.takeIf { it > 0 } ?: defaultReps
            LiveSet(
                w = prev?.w ?: fallbackWeight,
                r = reps,
                rL = if (entry.unilateral) prev?.rL ?: reps else null,
                rR = if (entry.unilateral) prev?.rR ?: reps else null,
                kind = SetKind.fromCode(prev?.kind),
            )
        }
        return LiveExercise(
            name = entry.name,
            tracking = entry.tracking,
            unilateral = entry.unilateral,
            weightStep = entry.weightStep.takeIf { it > 0.0 } ?: DEFAULT_WEIGHT_STEP,
            targetRestSec = fallbackRestSec,
            sets = sets,
            lastSets = entry.lastSets,
            startedAtMs = startNow,
        )
    }

    private fun buildSessionId(todayIso: String, day: String, nowMs: Long): String {
        val slug = PolarFormat.normalizeSearch(day)
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
            .ifBlank { "libre" }
            .take(18)
        return "wear-$todayIso-$slug-${nowMs.toString(36)}"
    }
}
