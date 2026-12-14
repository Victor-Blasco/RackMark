package app.rackmark.gym

import kotlin.math.roundToInt

/** Mapeador puro entre tipos/métricas de Samsung Health Data SDK y el modelo de RackMark. */
object SamsungHealthMapper {

    private val STRENGTH_TYPES = setOf(
        "WEIGHT_MACHINE",
        "SQUATS",
        "LUNGES",
        "LEG_PRESSES",
        "LEG_EXTENSIONS",
        "LEG_CURLS",
        "BACK_EXTENSIONS",
        "LAT_PULLDOWNS",
        "DEADLIFTS",
        "SHOULDER_PRESSES",
        "FRONT_RAISES",
        "LATERAL_RAISES",
        "CRUNCH",
        "LEG_RAISES",
        "PLANK",
        "ARM_CURLS",
        "ARM_EXTENSIONS",
        "PUSH_UPS",
        "PULL_UPS",
        "SIT_UPS",
        "BURPEE",
    )

    fun isStrengthExercise(typeName: String?): Boolean =
        typeName != null && typeName in STRENGTH_TYPES

    fun toRackMarkCardioType(typeName: String?): Int = when (typeName) {
        "WALKING" -> 1001
        "RUNNING", "TRACK_RUNNING" -> 1002
        "SOCCER" -> 4004
        "BIKING", "MOUNTAIN_BIKING", "STATIONARY_BIKING" -> 11007
        "HIKING", "BACKPACKING" -> 13001
        "POOL_SWIMMING", "OPEN_WATER_SWIMMING" -> 14001
        "TREADMILL" -> 15005
        "ELLIPTICAL" -> 15006
        else -> 0
    }

    fun round1(value: Double): Double = (value * 10.0).roundToInt() / 10.0

    fun round2(value: Double): Double = (value * 100.0).roundToInt() / 100.0
}
