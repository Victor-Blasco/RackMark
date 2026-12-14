package app.rackmark.gym

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SamsungHealthMapperTest {

    @Test
    fun `clasifica ejercicios de fuerza y mapea tipos de cardio`() {
        assertTrue(SamsungHealthMapper.isStrengthExercise("WEIGHT_MACHINE"))
        assertTrue(SamsungHealthMapper.isStrengthExercise("DEADLIFTS"))
        assertFalse(SamsungHealthMapper.isStrengthExercise("RUNNING"))
        assertFalse(SamsungHealthMapper.isStrengthExercise(null))

        assertEquals(1001, SamsungHealthMapper.toRackMarkCardioType("WALKING"))
        assertEquals(1002, SamsungHealthMapper.toRackMarkCardioType("RUNNING"))
        assertEquals(4004, SamsungHealthMapper.toRackMarkCardioType("SOCCER"))
        assertEquals(11007, SamsungHealthMapper.toRackMarkCardioType("BIKING"))
        assertEquals(13001, SamsungHealthMapper.toRackMarkCardioType("HIKING"))
        assertEquals(14001, SamsungHealthMapper.toRackMarkCardioType("POOL_SWIMMING"))
        assertEquals(15005, SamsungHealthMapper.toRackMarkCardioType("TREADMILL"))
        assertEquals(15006, SamsungHealthMapper.toRackMarkCardioType("ELLIPTICAL"))
        assertEquals(0, SamsungHealthMapper.toRackMarkCardioType("OTHER"))
    }

    @Test
    fun `redondea decimales a 1 y 2 cifras`() {
        assertEquals(34.6, SamsungHealthMapper.round1(34.56), 0.001)
        assertEquals(42.38, SamsungHealthMapper.round2(42.378), 0.0001)
    }
}
