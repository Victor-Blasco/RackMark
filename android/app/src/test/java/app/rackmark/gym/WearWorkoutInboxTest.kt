package app.rackmark.gym

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class WearWorkoutInboxTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun saveListCountAndRemovePersistAtomically() {
        val dir = tempFolder.newFolder("wear_inbox")
        assertEquals(0, WearWorkoutInbox.count(dir))

        val id = "wear-2026-12-29-push-1"
        val payload = """{"schemaVersion":1,"sessionId":"$id","date":"2026-12-29","exercises":[]}"""
        WearWorkoutInbox.save(dir, id, payload)

        assertEquals(1, WearWorkoutInbox.count(dir))
        val items = WearWorkoutInbox.listAll(dir)
        assertEquals(1, items.size)
        assertEquals(id, items[0].first)
        assertEquals(payload, items[0].second)

        assertTrue(WearWorkoutInbox.remove(dir, id))
        assertFalse(WearWorkoutInbox.remove(dir, id))
        assertEquals(0, WearWorkoutInbox.count(dir))
        assertTrue(WearWorkoutInbox.listAll(dir).isEmpty())
    }

    @Test
    fun extractSessionIdFromPathValidatesPrefixAndSegments() {
        assertEquals(
            "wear-2026-12-29-pull-2",
            WearWorkoutInbox.extractSessionIdFromPath("/rackmark/workout/v1/wear-2026-12-29-pull-2"),
        )
        assertNull(WearWorkoutInbox.extractSessionIdFromPath("/rackmark/workout/v1/"))
        assertNull(WearWorkoutInbox.extractSessionIdFromPath("/rackmark/workout/v1/a/b"))
        assertNull(WearWorkoutInbox.extractSessionIdFromPath("/rackmark/snapshot/v1"))
    }
}
