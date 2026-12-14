package app.rackmark.gym

import androidx.health.connect.client.records.ExerciseSessionRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneOffset

class HealthConnectMapperTest {
    @Test
    fun mapsCommonCardioTypesToRackMarkCodes() {
        assertEquals(1001, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_WALKING))
        assertEquals(1002, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_RUNNING))
        assertEquals(4004, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_SOCCER))
        assertEquals(11007, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_BIKING))
        assertEquals(11007, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY))
        assertEquals(13001, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_HIKING))
        assertEquals(14001, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL))
        assertEquals(15005, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL))
        assertEquals(15006, HealthConnectMapper.toRackMarkCardioType(ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL))
    }

    @Test
    fun identifiesStrengthTypesAndFormatsDatesLocally() {
        assertTrue(HealthConnectMapper.isStrengthType(ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING))
        assertTrue(HealthConnectMapper.isStrengthType(ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING))
        assertFalse(HealthConnectMapper.isStrengthType(ExerciseSessionRecord.EXERCISE_TYPE_RUNNING))

        val instant = Instant.parse("2026-12-13T22:30:00Z")
        assertEquals("2026-12-13", HealthConnectMapper.toLocalDate(instant, ZoneOffset.UTC))
        assertEquals("2026-12-14", HealthConnectMapper.toLocalDate(instant, ZoneOffset.ofHours(2)))
        assertEquals("00:30", HealthConnectMapper.toLocalTimeHHMM(instant, ZoneOffset.ofHours(2)))
    }
}
