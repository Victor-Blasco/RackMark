package app.rackmark.gym.wear

import app.rackmark.gym.wear.media.MediaSource
import app.rackmark.gym.wear.media.PendingMediaOverrides
import app.rackmark.gym.wear.media.WearMediaState
import app.rackmark.gym.wear.media.WearMediaStateCodec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WearMediaBridgeTest {
    @Test
    fun decodePreservaMetadatosYVolumenAcotado() {
        val raw = """
            {
              "permissionGranted": true,
              "hasSession": true,
              "appName": "YouTube Music",
              "packageName": "com.google.android.apps.youtube.music",
              "title": "Time",
              "artist": "Pink Floyd",
              "durationMs": 413000,
              "positionMs": 60000,
              "positionUpdatedAtMs": 1000000,
              "playbackSpeed": 1.0,
              "isPlaying": true,
              "volume": 9,
              "maxVolume": 15
            }
        """.trimIndent()

        val state = WearMediaStateCodec.decode(raw)
        assertNotNull(state)
        assertTrue(state!!.phoneConnected)
        assertEquals(MediaSource.PHONE, state.source)
        assertEquals("YouTube Music", state.appName)
        assertEquals("com.google.android.apps.youtube.music", state.packageName)
        assertEquals("Time", state.title)
        assertEquals("Pink Floyd", state.artist)
        assertEquals(60, state.volumePercent)
        assertTrue(state.isPlaying)
    }

    @Test
    fun decodeJsonInvalidoDevuelveNull() {
        assertNull(WearMediaStateCodec.decode(""))
        assertNull(WearMediaStateCodec.decode("{roto"))
    }

    @Test
    fun estimatePositionMsInterpolaSoloCuandoReproduce() {
        val playing = WearMediaState(
            durationMs = 100_000L,
            positionMs = 20_000L,
            positionUpdatedAtMs = 1_000L,
            playbackSpeed = 1f,
            isPlaying = true,
        )
        assertEquals(35_000L, WearMediaStateCodec.estimatePositionMs(playing, 16_000L))
        assertEquals(100_000L, WearMediaStateCodec.estimatePositionMs(playing, 200_000L))

        val paused = playing.copy(isPlaying = false)
        assertEquals(20_000L, WearMediaStateCodec.estimatePositionMs(paused, 50_000L))
        assertEquals("1:05", WearMediaStateCodec.formatDurationMs(65_000L))
    }

    @Test
    fun reconcileRemoteStateIgnoraEcoPlayObsoletoYAceptaConfirmacionOExpiracion() {
        val currentPaused = WearMediaState(
            title = "Echoes",
            isPlaying = false,
            positionMs = 42_000L,
            positionUpdatedAtMs = 5_000L,
        )
        val overrides = PendingMediaOverrides(expectedPlaying = false, playingUntilMs = 1_750L)

        // Eco intermedio obsoleto (`isPlaying = true`) dentro de la ventana -> mantiene pausa optimista.
        val staleRemote = currentPaused.copy(isPlaying = true, positionMs = 43_000L, positionUpdatedAtMs = 5_500L)
        val afterStale = WearMediaStateCodec.reconcileRemoteState(currentPaused, staleRemote, overrides, nowElapsedMs = 1_200L)
        assertEquals(false, afterStale.state.isPlaying)
        assertEquals(42_000L, afterStale.state.positionMs)
        assertEquals(false, afterStale.overrides.expectedPlaying)

        // Confirmación real (`isPlaying = false`) -> limpia el guard.
        val confirmedRemote = currentPaused.copy(isPlaying = false, positionMs = 42_100L, positionUpdatedAtMs = 5_600L)
        val afterConfirm = WearMediaStateCodec.reconcileRemoteState(currentPaused, confirmedRemote, overrides, nowElapsedMs = 1_300L)
        assertEquals(false, afterConfirm.state.isPlaying)
        assertEquals(42_100L, afterConfirm.state.positionMs)
        assertNull(afterConfirm.overrides.expectedPlaying)

        // Tras expirar la ventana -> prevalece siempre el estado autoritativo remoto.
        val afterExpire = WearMediaStateCodec.reconcileRemoteState(currentPaused, staleRemote, overrides, nowElapsedMs = 1_800L)
        assertEquals(true, afterExpire.state.isPlaying)
        assertNull(afterExpire.overrides.expectedPlaying)
    }

    @Test
    fun reconcileRemoteStateIgnoraEcoVolumenObsoletoYAceptaConfirmacionOExpiracion() {
        val current = WearMediaState(volume = 7, maxVolume = 25)
        val overrides = PendingMediaOverrides(expectedVolume = 7, volumeUntilMs = 1_650L)

        val staleRemote = WearMediaState(volume = 5, maxVolume = 25)
        val afterStale = WearMediaStateCodec.reconcileRemoteState(current, staleRemote, overrides, nowElapsedMs = 1_200L)
        assertEquals(7, afterStale.state.volume)
        assertEquals(7, afterStale.overrides.expectedVolume)

        val confirmedRemote = WearMediaState(volume = 7, maxVolume = 25)
        val afterConfirm = WearMediaStateCodec.reconcileRemoteState(current, confirmedRemote, overrides, nowElapsedMs = 1_300L)
        assertEquals(7, afterConfirm.state.volume)
        assertNull(afterConfirm.overrides.expectedVolume)

        val externalChange = WearMediaState(volume = 12, maxVolume = 25)
        val afterExpire = WearMediaStateCodec.reconcileRemoteState(current, externalChange, overrides, nowElapsedMs = 1_700L)
        assertEquals(12, afterExpire.state.volume)
        assertNull(afterExpire.overrides.expectedVolume)
    }
}
