package app.rackmark.gym.wear.data

import androidx.compose.runtime.Immutable

/** Instantánea sincronizada desde el teléfono (`WearSnapshotV1`). */
@Immutable
data class WearSnapshot(
    val schemaVersion: Int,
    val generatedAt: Long,
    val suggestedRoutine: String?,
    val weeklySummary: WeeklySummary,
    val routines: List<WearRoutine>,
    val catalog: List<CatalogEntry>,
)

@Immutable
data class WeeklySummary(
    val targetDays: Int,
    val completedDays: Int,
    val weekDaysMask: List<Boolean>,
    val todayWeekday: Int,
    val lastSession: RecentSession?,
    val recentSessions: List<RecentSession>,
)

@Immutable
data class RecentSession(
    val id: String,
    val day: String,
    val date: String,
    val durMin: Int,
    val tonnageKg: Int,
    val sets: Int,
    val avgHr: Int? = null,
    val maxHr: Int? = null,
)

@Immutable
data class WearRoutine(
    val name: String,
    val sub: String?,
    val color: String?,
    val weekdays: List<Int>,
    val lastDate: String?,
    val exercises: List<WearRoutineExercise>,
)

@Immutable
data class WearRoutineExercise(
    val name: String,
    val sets: Int,
    val reps: Int,
    val repsMax: Int?,
    val restSec: Int,
    val setPlan: List<SetPlanSpec>,
    val weightStep: Double,
    val unilateral: Boolean,
    val tracking: String,
    val fixedNote: String?,
    val lastSets: List<SetSnapshot>,
    val history: List<ExerciseHistoryEntry>,
    val maxE1rm: Double? = null,
    val maxWeight: Double? = null,
)

@Immutable
data class SetPlanSpec(
    val kind: String,
    val reps: Int? = null,
    val repsMax: Int? = null,
)

@Immutable
data class SetSnapshot(
    val w: Double,
    val r: Int,
    val rL: Int? = null,
    val rR: Int? = null,
    val restSec: Int? = null,
    val rir: Int? = null,
    val kind: String? = null,
)

@Immutable
data class ExerciseHistoryEntry(
    val date: String,
    val summary: String,
    val sets: List<SetSnapshot>,
)

@Immutable
data class CatalogEntry(
    val name: String,
    val muscle: String,
    val weightStep: Double,
    val unilateral: Boolean,
    val tracking: String,
    val lastSets: List<SetSnapshot>,
    val recentScore: Int,
)
