package app.rackmark.gym

import org.json.JSONObject

/** Instantánea multimedia del teléfono enviada hacia Wear OS por `MessageClient`. */
data class PhoneMediaSnapshot(
    val permissionGranted: Boolean,
    val hasSession: Boolean,
    val appName: String? = null,
    val packageName: String? = null,
    val title: String? = null,
    val artist: String? = null,
    val durationMs: Long = 0L,
    val positionMs: Long = 0L,
    val positionUpdatedAtMs: Long = 0L,
    val playbackSpeed: Float = 1f,
    val isPlaying: Boolean = false,
    val volume: Int = 0,
    val maxVolume: Int = 15,
)

/** Comando de control multimedia recibido desde Wear OS. */
data class WearMediaCommand(
    val cmd: String,
    val volume: Int? = null,
    val delta: Int? = null,
)

/** Contrato JSON puro del puente multimedia `:app` ↔ `:wear` (`/rackmark/media/...`). */
object WearMediaProtocol {
    const val MEDIA_CMD_PATH = "/rackmark/media/cmd/v1"
    const val MEDIA_STATE_PATH = "/rackmark/media/state/v1"

    fun encodeState(snapshot: PhoneMediaSnapshot): String {
        val obj = JSONObject()
            .put("permissionGranted", snapshot.permissionGranted)
            .put("hasSession", snapshot.hasSession)
            .put("durationMs", snapshot.durationMs.coerceAtLeast(0L))
            .put("positionMs", snapshot.positionMs.coerceAtLeast(0L))
            .put("positionUpdatedAtMs", snapshot.positionUpdatedAtMs.coerceAtLeast(0L))
            .put("playbackSpeed", snapshot.playbackSpeed.toDouble())
            .put("isPlaying", snapshot.isPlaying)
            .put("volume", snapshot.volume.coerceAtLeast(0))
            .put("maxVolume", snapshot.maxVolume.coerceAtLeast(1))
        snapshot.appName?.takeIf { it.isNotBlank() }?.let { obj.put("appName", it) }
        snapshot.packageName?.takeIf { it.isNotBlank() }?.let { obj.put("packageName", it) }
        snapshot.title?.takeIf { it.isNotBlank() }?.let { obj.put("title", it) }
        snapshot.artist?.takeIf { it.isNotBlank() }?.let { obj.put("artist", it) }
        return obj.toString()
    }

    fun decodeCommand(raw: String): WearMediaCommand? {
        if (raw.isBlank()) return null
        return runCatching {
            val obj = JSONObject(raw)
            val cmd = obj.optString("cmd", "").trim()
            if (cmd.isEmpty()) return null
            val volume = if (obj.has("volume") && !obj.isNull("volume")) obj.optInt("volume") else null
            val delta = if (obj.has("delta") && !obj.isNull("delta")) obj.optInt("delta") else null
            WearMediaCommand(cmd = cmd, volume = volume, delta = delta)
        }.getOrNull()
    }
}
