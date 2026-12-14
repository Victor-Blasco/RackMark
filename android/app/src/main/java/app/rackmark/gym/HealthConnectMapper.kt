package app.rackmark.gym

import androidx.health.connect.client.records.ExerciseSessionRecord
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** Mapeador puro entre registros de Health Connect y el modelo de datos de RackMark. */
object HealthConnectMapper {
    private val DATE_FMT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE
    private val TIME_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

    fun toLocalDate(instant: Instant, offset: ZoneOffset?, fallbackZone: ZoneId = ZoneId.systemDefault()): String {
        val zone = offset ?: fallbackZone
        return instant.atZone(zone).toLocalDate().format(DATE_FMT)
    }

    fun toLocalTimeHHMM(instant: Instant, offset: ZoneOffset?, fallbackZone: ZoneId = ZoneId.systemDefault()): String {
        val zone = offset ?: fallbackZone
        return instant.atZone(zone).toLocalTime().format(TIME_FMT)
    }

    /** Indica si un `ExerciseSessionRecord` corresponde a fuerza/pesas (se excluye de Cardio). */
    fun isStrengthType(exerciseType: Int): Boolean = when (exerciseType) {
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
        ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING,
        ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> true
        else -> false
    }

    /** Convierte códigos de Health Connect al diccionario de códigos de cardio (`cardioTypes.ts`). */
    fun toRackMarkCardioType(exerciseType: Int): Int = when (exerciseType) {
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> 1001
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> 1002
        ExerciseSessionRecord.EXERCISE_TYPE_SOCCER -> 4004
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING,
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> 11007
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> 13001
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL,
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> 14001
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> 15005
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> 15006
        else -> 0
    }
}
