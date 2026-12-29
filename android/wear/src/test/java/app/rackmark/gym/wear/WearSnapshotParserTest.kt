package app.rackmark.gym.wear

import app.rackmark.gym.wear.data.WearSnapshotParser
import app.rackmark.gym.wear.theme.PolarFormat
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class WearSnapshotParserTest {
    @Test
    fun parsesValidSnapshotV1Payload() {
        val json = """
            {
              "schemaVersion": 1,
              "generatedAt": 1700000000000,
              "suggestedRoutine": "Push",
              "weeklySummary": {
                "targetDays": 4,
                "completedDays": 3,
                "weekDaysMask": [true, false, true, false, true, false, false],
                "todayWeekday": 5,
                "lastSession": {
                  "id": "sess-1",
                  "day": "Pull",
                  "date": "2026-12-28",
                  "durMin": 54,
                  "tonnageKg": 12400,
                  "sets": 22,
                  "avgHr": 118,
                  "maxHr": 154
                },
                "recentSessions": [
                  {
                    "id": "sess-1",
                    "day": "Pull",
                    "date": "2026-12-28",
                    "durMin": 54,
                    "tonnageKg": 12400,
                    "sets": 22
                  }
                ]
              },
              "routines": [
                {
                  "name": "Push",
                  "color": "#2DD4BF",
                  "lastDate": "2026-12-24",
                  "exercises": [
                    {
                      "name": "Press horizontal en máquina",
                      "sets": 3,
                      "reps": 10,
                      "repsMax": 12,
                      "restSec": 150,
                      "weightStep": 2.5,
                      "unilateral": false,
                      "tracking": "reps",
                      "fixedNote": "Escápulas atrás",
                      "setPlan": [{ "kind": "W", "reps": 12 }, { "kind": "S", "reps": 10 }],
                      "lastSets": [{ "w": 50.0, "r": 10 }],
                      "history": [{ "date": "2026-12-24", "summary": "50×10, 10, 9", "sets": [{ "w": 50.0, "r": 10 }] }],
                      "maxE1rm": 66.7,
                      "maxWeight": 50.0
                    }
                  ]
                }
              ],
              "catalog": [
                {
                  "name": "Remo con mancuerna",
                  "muscle": "Espalda",
                  "weightStep": 2.0,
                  "unilateral": true,
                  "tracking": "reps",
                  "lastSets": [{ "w": 24.0, "r": 10 }],
                  "recentScore": 100
                }
              ]
            }
        """.trimIndent()

        val snap = WearSnapshotParser.parse(json)
        assertNotNull(snap)
        snap!!
        assertEquals(1, snap.schemaVersion)
        assertEquals("Push", snap.suggestedRoutine)
        assertEquals(3, snap.weeklySummary.completedDays)
        assertEquals(4, snap.weeklySummary.targetDays)
        assertEquals(12400, snap.weeklySummary.lastSession?.tonnageKg)
        assertEquals(1, snap.routines.size)
        val ex = snap.routines[0].exercises[0]
        assertEquals(150, ex.restSec)
        assertEquals(2.5, ex.weightStep, 0.001)
        assertEquals(2, ex.setPlan.size)
        assertEquals("50×10, 10, 9", ex.history[0].summary)
        assertTrue(snap.catalog[0].unilateral)
    }

    @Test
    fun rejectsMalformedOrIncompatibleSchema() {
        assertNull(WearSnapshotParser.parse(""))
        assertNull(WearSnapshotParser.parse("{bad json"))
        assertNull(WearSnapshotParser.parse("""{"schemaVersion": 99}"""))
    }

    @Test
    fun formatsSpanishDecimalCommaAndRelativeDays() {
        assertEquals("50,0 kg", PolarFormat.kg(50.0))
        assertEquals("47,5 kg", PolarFormat.kg(47.5))
        assertEquals("50 kg", PolarFormat.kgCompact(50.0))
        assertEquals("47,5 kg", PolarFormat.kgCompact(47.5))
        assertEquals("12,4 t", PolarFormat.tonnage(12400))
        assertEquals("680 kg", PolarFormat.tonnage(680))
        assertEquals("3×8–12", PolarFormat.targetBadge(3, 8, 12, "reps"))
        assertEquals("3×45s", PolarFormat.targetBadge(3, 45, null, "time"))

        val today = LocalDate.of(2026, 12, 29)
        assertEquals("hoy", PolarFormat.relativeDay("2026-12-29", today))
        assertEquals("ayer", PolarFormat.relativeDay("2026-12-28", today))
        assertEquals("hace 3d", PolarFormat.relativeDay("2026-12-26", today))
    }
}
