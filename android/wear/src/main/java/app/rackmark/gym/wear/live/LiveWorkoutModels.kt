package app.rackmark.gym.wear.live

import androidx.compose.runtime.Immutable
import app.rackmark.gym.wear.data.ExerciseHistoryEntry
import app.rackmark.gym.wear.data.SetSnapshot
import kotlin.math.max
import kotlin.math.roundToInt

/** Tipo de serie compatible con el contrato `SetKind` de RackMark (`W`, `S`, `F`, `D`). */
enum class SetKind(val code: String, val label: String, val shortLabel: String) {
    WARMUP("W", "Calentamiento", "Calent."),
    STANDARD("S", "Efectiva", "Efectiva"),
    FAILURE("F", "Fallo", "Fallo"),
    DROP("D", "Drop set", "Drop");

    /** Etiqueta para badges y cabeceras (`↳ Drop` distingue dropsets sin cambiar el tipo padre). */
    val badgeLabel: String get() = if (this == DROP) "↳ Drop" else shortLabel

    /** Avanza únicamente entre los tipos principales (`W -> S -> F -> W`). `DROP` no cicla. */
    fun next(): SetKind = when (this) {
        WARMUP -> STANDARD
        STANDARD -> FAILURE
        FAILURE -> WARMUP
        DROP -> DROP
    }

    companion object {
        fun fromCode(code: String?): SetKind = when (code?.uppercase()) {
            "W" -> WARMUP
            "F" -> FAILURE
            "D" -> DROP
            else -> STANDARD
        }
    }
}

@Immutable
data class LiveSet(
    val w: Double,
    val r: Int,
    val rL: Int? = null,
    val rR: Int? = null,
    val done: Boolean = false,
    val restSec: Int? = null,
    val rir: Int? = null,
    val kind: SetKind = SetKind.STANDARD,
) {
    /** Tonelaje efectivo de la serie en kg (unilateral usa el promedio I/D). */
    fun tonnageKg(): Double {
        if (w <= 0.0) return 0.0
        val reps = if (rL != null && rR != null) (rL + rR) / 2.0 else r.toDouble()
        return if (reps > 0.0) w * reps else 0.0
    }

    /** Repeticiones efectivas usadas para e1RM (Epley). */
    fun effectiveReps(): Int = if (rL != null && rR != null) minOf(rL, rR) else r

    /** Estimación e1RM por fórmula de Epley. */
    fun e1rm(): Double {
        val reps = effectiveReps()
        if (w <= 0.0 || reps <= 0) return 0.0
        return if (reps == 1) w else w * (1.0 + reps / 30.0)
    }
}

@Immutable
data class LiveExercise(
    val name: String,
    val tracking: String = "reps",
    val unilateral: Boolean = false,
    val weightStep: Double = 2.5,
    val targetRestSec: Int = 180,
    val fixedNote: String? = null,
    val note: String = "",
    val sets: List<LiveSet>,
    val history: List<ExerciseHistoryEntry> = emptyList(),
    val lastSets: List<SetSnapshot> = emptyList(),
    val maxE1rm: Double? = null,
    val maxWeight: Double? = null,
    val startedAtMs: Long? = null,
    val completedAtMs: Long? = null,
    val supersetId: String? = null,
) {
    val doneSetsCount: Int get() = sets.count { it.done }
    val allSetsDone: Boolean get() = sets.isNotEmpty() && sets.all { it.done }
}

@Immutable
data class RestState(
    val totalSec: Int,
    val startedAtMs: Long,
    val untilMs: Long,
    val exIdx: Int,
    val setIdx: Int,
    val pausedRemainingSec: Int? = null,
)

@Immutable
data class HeartRateTelemetry(
    val currentBpm: Int? = null,
    val avgBpm: Int? = null,
    val maxBpm: Int? = null,
    val minBpm: Int? = null,
    val sampleCount: Int = 0,
    val sumBpm: Long = 0L,
)

@Immutable
data class LiveSessionState(
    val sessionId: String,
    val date: String,
    val day: String,
    val startedAtMs: Long,
    val pausedAtMs: Long? = null,
    val totalPausedMs: Long = 0L,
    val curExIdx: Int = 0,
    val curSetIdx: Int = 0,
    val exercises: List<LiveExercise>,
    val rest: RestState? = null,
    val hr: HeartRateTelemetry = HeartRateTelemetry(),
    val rev: Long = 1L,
    val updatedAtMs: Long = startedAtMs,
) {
    val isPaused: Boolean get() = pausedAtMs != null

    val currentExercise: LiveExercise? get() = exercises.getOrNull(curExIdx)

    val currentSet: LiveSet? get() = currentExercise?.sets?.getOrNull(curSetIdx)

    val completedExercisesCount: Int get() = exercises.count { it.allSetsDone }

    val totalDoneSets: Int get() = exercises.sumOf { it.doneSetsCount }

    val tonnageKg: Int
        get() = exercises.sumOf { ex ->
            ex.sets.filter { it.done }.sumOf { it.tonnageKg() }
        }.roundToInt()

    /** Tiempo activo transcurrido en segundos, descontando pausas. */
    fun elapsedSec(nowMs: Long): Int {
        val effectiveNow = pausedAtMs ?: nowMs
        val activeMs = (effectiveNow - startedAtMs - totalPausedMs).coerceAtLeast(0L)
        return (activeMs / 1000L).toInt()
    }

    /** Segundos restantes del descanso activo, o `0` si ya venció o no hay descanso. */
    fun restRemainingSec(nowMs: Long): Int {
        val r = rest ?: return 0
        val pausedRem = r.pausedRemainingSec
        if (pausedRem != null) return pausedRem.coerceAtLeast(0)
        val remMs = (r.untilMs - nowMs).coerceAtLeast(0L)
        return ((remMs + 999L) / 1000L).toInt()
    }

    /** Fracción restante `[0f..1f]` del arco perimetral de descanso. */
    fun restProgress(nowMs: Long): Float {
        val r = rest ?: return 0f
        val total = max(1, r.totalSec).toFloat()
        val pausedRem = r.pausedRemainingSec
        val remSec = if (pausedRem != null) {
            pausedRem.toFloat()
        } else {
            ((r.untilMs - nowMs).coerceAtLeast(0L) / 1000f)
        }
        return (remSec / total).coerceIn(0f, 1f)
    }
}

@Immutable
data class FinishedExerciseSummary(
    val name: String,
    val doneSets: Int,
    val totalSets: Int,
    val bestWeight: Double,
    val bestReps: Int,
    val hasPr: Boolean,
)

@Immutable
data class FinishedSessionSummary(
    val sessionId: String,
    val day: String,
    val date: String,
    val durationSec: Int,
    val tonnageKg: Int,
    val doneSets: Int,
    val prsCount: Int,
    val avgHr: Int?,
    val maxHr: Int?,
    val exercises: List<FinishedExerciseSummary>,
)
