package app.rackmark.gym

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class WearMediaProtocolTest {
    @Test
    fun encodeStateYDecodeCommandRespetanContrato() {
        val snapshot = PhoneMediaSnapshot(
            permissionGranted = true,
            hasSession = true,
            appName = "Spotify",
            packageName = "com.spotify.music",
            title = "Echoes",
            artist = "Pink Floyd",
            durationMs = 1_400_000L,
            positionMs = 120_000L,
            positionUpdatedAtMs = 5_000_000L,
            playbackSpeed = 1f,
            isPlaying = true,
            volume = 7,
            maxVolume = 15,
        )
        val json = WearMediaProtocol.encodeState(snapshot)
        assertEquals(true, json.contains("\"appName\":\"Spotify\""))
        assertEquals(true, json.contains("\"packageName\":\"com.spotify.music\""))
        assertEquals(true, json.contains("\"volume\":7"))

        val volCmd = WearMediaProtocol.decodeCommand("""{"cmd":"set_volume","volume":10}""")
        assertNotNull(volCmd)
        assertEquals("set_volume", volCmd!!.cmd)
        assertEquals(10, volCmd.volume)

        val playCmd = WearMediaProtocol.decodeCommand("""{"cmd":"play_pause"}""")
        assertNotNull(playCmd)
        assertEquals("play_pause", playCmd!!.cmd)
        assertNull(playCmd.volume)

        assertNull(WearMediaProtocol.decodeCommand("{}"))
        assertNull(WearMediaProtocol.decodeCommand("invalid"))
    }
}
