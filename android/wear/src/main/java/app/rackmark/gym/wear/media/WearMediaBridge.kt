package app.rackmark.gym.wear.media

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.SystemClock
import android.view.KeyEvent
import androidx.compose.runtime.Immutable
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.nio.charset.StandardCharsets

/** Origen del control multimedia activo. */
enum class MediaSource { PHONE, WATCH_LOCAL }

/** Estado multimedia inmutable mostrado en `LiveMediaScreen` y `LiveVolumeScreen`. */
@Immutable
data class WearMediaState(
    val phoneConnected: Boolean = false,
    val permissionGranted: Boolean = true,
    val hasSession: Boolean = false,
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
    val source: MediaSource = MediaSource.WATCH_LOCAL,
) {
    val volumePercent: Int
        get() = ((volume.toFloat() / maxVolume.coerceAtLeast(1).toFloat()) * 100f)
            .toInt()
            .coerceIn(0, 100)
}

/** Ventanas temporales de reconciliación optimista para evitar ecos obsoletos por Bluetooth. */
data class PendingMediaOverrides(
    val expectedPlaying: Boolean? = null,
    val playingUntilMs: Long = 0L,
    val expectedVolume: Int? = null,
    val volumeUntilMs: Long = 0L,
)

/** Resultado puro de reconciliar el estado optimista local con una instantánea remota. */
data class ReconciledMedia(
    val state: WearMediaState,
    val overrides: PendingMediaOverrides,
)

/** Codec JSON puro y helper temporal del puente multimedia (testeable en JVM). */
object WearMediaStateCodec {
    const val MEDIA_CMD_PATH = "/rackmark/media/cmd/v1"
    const val MEDIA_STATE_PATH = "/rackmark/media/state/v1"

    /**
     * Reconcilia una actualización remota evitando que ecos en vuelo de `play_pause` o `set_volume`
     * reviertan brevemente el estado optimista del reloj antes de que el móvil confirme el cambio.
     */
    fun reconcileRemoteState(
        current: WearMediaState,
        remote: WearMediaState,
        overrides: PendingMediaOverrides,
        nowElapsedMs: Long,
    ): ReconciledMedia {
        var nextPlaying = remote.isPlaying
        var nextPos = remote.positionMs
        var nextPosUpdatedAt = remote.positionUpdatedAtMs
        var nextExpectedPlaying = overrides.expectedPlaying
        var nextPlayingUntil = overrides.playingUntilMs

        if (nextExpectedPlaying != null) {
            if (nowElapsedMs >= nextPlayingUntil) {
                nextExpectedPlaying = null
                nextPlayingUntil = 0L
            } else if (remote.isPlaying == nextExpectedPlaying) {
                nextExpectedPlaying = null
                nextPlayingUntil = 0L
            } else {
                nextPlaying = nextExpectedPlaying
                nextPos = current.positionMs
                nextPosUpdatedAt = current.positionUpdatedAtMs
            }
        }

        var nextVolume = remote.volume
        var nextExpectedVolume = overrides.expectedVolume
        var nextVolumeUntil = overrides.volumeUntilMs

        if (nextExpectedVolume != null) {
            if (nowElapsedMs >= nextVolumeUntil) {
                nextExpectedVolume = null
                nextVolumeUntil = 0L
            } else if (remote.volume == nextExpectedVolume) {
                nextExpectedVolume = null
                nextVolumeUntil = 0L
            } else {
                nextVolume = nextExpectedVolume.coerceIn(0, remote.maxVolume.coerceAtLeast(1))
            }
        }

        val merged = remote.copy(
            isPlaying = nextPlaying,
            positionMs = nextPos,
            positionUpdatedAtMs = nextPosUpdatedAt,
            volume = nextVolume,
        )
        return ReconciledMedia(
            state = merged,
            overrides = PendingMediaOverrides(
                expectedPlaying = nextExpectedPlaying,
                playingUntilMs = nextPlayingUntil,
                expectedVolume = nextExpectedVolume,
                volumeUntilMs = nextVolumeUntil,
            ),
        )
    }

    fun decode(raw: String): WearMediaState? {
        if (raw.isBlank()) return null
        return runCatching {
            val obj = JSONObject(raw)
            val maxVol = obj.optInt("maxVolume", 15).coerceAtLeast(1)
            val vol = obj.optInt("volume", 0).coerceIn(0, maxVol)
            WearMediaState(
                phoneConnected = true,
                permissionGranted = obj.optBoolean("permissionGranted", true),
                hasSession = obj.optBoolean("hasSession", false),
                appName = obj.optString("appName").takeIf { it.isNotBlank() },
                packageName = obj.optString("packageName").takeIf { it.isNotBlank() },
                title = obj.optString("title").takeIf { it.isNotBlank() },
                artist = obj.optString("artist").takeIf { it.isNotBlank() },
                durationMs = obj.optLong("durationMs", 0L).coerceAtLeast(0L),
                positionMs = obj.optLong("positionMs", 0L).coerceAtLeast(0L),
                positionUpdatedAtMs = obj.optLong("positionUpdatedAtMs", 0L).coerceAtLeast(0L),
                playbackSpeed = obj.optDouble("playbackSpeed", 1.0).toFloat().takeIf { it > 0f } ?: 1f,
                isPlaying = obj.optBoolean("isPlaying", false),
                volume = vol,
                maxVolume = maxVol,
                source = MediaSource.PHONE,
            )
        }.getOrNull()
    }

    fun encodeCommand(cmd: String, volume: Int? = null, delta: Int? = null): String {
        val obj = JSONObject().put("cmd", cmd)
        volume?.let { obj.put("volume", it) }
        delta?.let { obj.put("delta", it) }
        return obj.toString()
    }

    /** Interpola localmente la posición de la pista sin enviar mensajes Bluetooth cada segundo. */
    fun estimatePositionMs(state: WearMediaState, nowMs: Long): Long {
        val base = state.positionMs.coerceAtLeast(0L)
        if (!state.isPlaying || state.positionUpdatedAtMs <= 0L) {
            return if (state.durationMs > 0L) base.coerceAtMost(state.durationMs) else base
        }
        val elapsed = (nowMs - state.positionUpdatedAtMs).coerceAtLeast(0L)
        val estimated = base + (elapsed * state.playbackSpeed).toLong()
        return if (state.durationMs > 0L) estimated.coerceIn(0L, state.durationMs) else estimated.coerceAtLeast(0L)
    }

    fun formatDurationMs(ms: Long): String {
        val totalSec = (ms.coerceAtLeast(0L) / 1000L).toInt()
        val m = totalSec / 60
        val s = totalSec % 60
        return "%d:%02d".format(m, s)
    }
}

/** Gestor reactivo del reloj que enlaza con `PhoneMediaController` o cae a `AudioManager` local. */
object WearMediaController {
    private const val PLAY_GUARD_MS = 750L
    private const val VOLUME_GUARD_MS = 650L
    private const val VOLUME_SEND_INTERVAL_MS = 65L

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val stateLock = Any()
    private val _state = MutableStateFlow(WearMediaState())
    val state: StateFlow<WearMediaState> = _state.asStateFlow()

    @Volatile
    private var lastNodeId: String? = null
    private var pendingOverrides = PendingMediaOverrides()
    private var latestDesiredVolume: Int? = null
    private var volumeSendJob: Job? = null

    fun onRemoteStateReceived(json: String) {
        val parsed = WearMediaStateCodec.decode(json) ?: return
        synchronized(stateLock) {
            val reconciled = WearMediaStateCodec.reconcileRemoteState(
                current = _state.value,
                remote = parsed,
                overrides = pendingOverrides,
                nowElapsedMs = SystemClock.elapsedRealtime(),
            )
            pendingOverrides = reconciled.overrides
            _state.value = reconciled.state
        }
    }

    fun subscribe(context: Context) {
        val appCtx = context.applicationContext
        scope.launch {
            val nodeId = resolveConnectedNodeId(appCtx)
            if (nodeId != null) {
                lastNodeId = nodeId
                synchronized(stateLock) {
                    _state.value = _state.value.copy(phoneConnected = true, source = MediaSource.PHONE)
                }
                sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("subscribe"))
            } else {
                lastNodeId = null
                refreshLocalVolume(appCtx)
            }
        }
    }

    fun unsubscribe(context: Context) {
        val appCtx = context.applicationContext
        synchronized(stateLock) {
            volumeSendJob?.cancel()
            volumeSendJob = null
            latestDesiredVolume = null
            pendingOverrides = PendingMediaOverrides()
        }
        val nodeId = lastNodeId ?: return
        scope.launch {
            sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("unsubscribe"))
        }
    }

    fun togglePlayPause(context: Context) {
        val appCtx = context.applicationContext
        val nowWall = System.currentTimeMillis()
        val nowElapsed = SystemClock.elapsedRealtime()
        synchronized(stateLock) {
            val current = _state.value
            val targetPlaying = !current.isPlaying
            val estimatedPos = WearMediaStateCodec.estimatePositionMs(current, nowWall)
            pendingOverrides = pendingOverrides.copy(
                expectedPlaying = targetPlaying,
                playingUntilMs = nowElapsed + PLAY_GUARD_MS,
            )
            _state.value = current.copy(
                isPlaying = targetPlaying,
                positionMs = estimatedPos,
                positionUpdatedAtMs = nowWall,
            )
        }
        scope.launch {
            val nodeId = resolveOrCachedNodeId(appCtx)
            if (nodeId != null) {
                sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("play_pause"))
            } else {
                dispatchLocalMediaKey(appCtx, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
            }
        }
    }

    fun next(context: Context) {
        val appCtx = context.applicationContext
        scope.launch {
            val nodeId = resolveOrCachedNodeId(appCtx)
            if (nodeId != null) {
                sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("next"))
            } else {
                dispatchLocalMediaKey(appCtx, KeyEvent.KEYCODE_MEDIA_NEXT)
            }
        }
    }

    fun previous(context: Context) {
        val appCtx = context.applicationContext
        scope.launch {
            val nodeId = resolveOrCachedNodeId(appCtx)
            if (nodeId != null) {
                sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("prev"))
            } else {
                dispatchLocalMediaKey(appCtx, KeyEvent.KEYCODE_MEDIA_PREVIOUS)
            }
        }
    }

    fun setVolume(context: Context, targetVolume: Int) {
        val appCtx = context.applicationContext
        val nowElapsed = SystemClock.elapsedRealtime()
        val shouldLaunchSender: Boolean
        synchronized(stateLock) {
            val current = _state.value
            val clamped = targetVolume.coerceIn(0, current.maxVolume.coerceAtLeast(1))
            pendingOverrides = pendingOverrides.copy(
                expectedVolume = clamped,
                volumeUntilMs = nowElapsed + VOLUME_GUARD_MS,
            )
            _state.value = current.copy(volume = clamped)
            latestDesiredVolume = clamped
            shouldLaunchSender = volumeSendJob?.isActive != true
            if (shouldLaunchSender) {
                volumeSendJob = scope.launch {
                    drainVolumeQueue(appCtx)
                }
            }
        }
    }

    private suspend fun drainVolumeQueue(appCtx: Context) {
        var lastSent: Int? = null
        while (true) {
            val desired = synchronized(stateLock) { latestDesiredVolume } ?: break
            if (desired == lastSent) break
            lastSent = desired
            val nodeId = resolveOrCachedNodeId(appCtx)
            if (nodeId != null) {
                sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("set_volume", volume = desired))
            } else {
                setLocalVolume(appCtx, desired)
            }
            val hasMore = synchronized(stateLock) { latestDesiredVolume != lastSent }
            if (!hasMore) break
            delay(VOLUME_SEND_INTERVAL_MS)
        }
    }

    fun adjustVolume(context: Context, delta: Int) {
        if (delta == 0) return
        setVolume(context, _state.value.volume + delta)
    }

    fun openPhonePermission(context: Context) {
        val appCtx = context.applicationContext
        scope.launch {
            val nodeId = resolveOrCachedNodeId(appCtx) ?: return@launch
            sendCommand(appCtx, nodeId, WearMediaStateCodec.encodeCommand("open_permission"))
        }
    }

    /** Comprueba si el reproductor del teléfono tiene una app equivalente instalada en el reloj. */
    fun canLaunchApp(context: Context, packageName: String?): Boolean {
        if (packageName.isNullOrBlank()) return false
        return runCatching { context.packageManager.getLaunchIntentForPackage(packageName) != null }
            .getOrDefault(false)
    }

    /** Abre la app multimedia indicada en el propio reloj. */
    fun launchMediaApp(context: Context, packageName: String?): Boolean {
        if (packageName.isNullOrBlank()) return false
        val intent = runCatching {
            context.packageManager.getLaunchIntentForPackage(packageName)
        }.getOrNull() ?: return false
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    private suspend fun resolveOrCachedNodeId(context: Context): String? {
        val resolved = resolveConnectedNodeId(context)
        lastNodeId = resolved
        if (resolved == null) {
            refreshLocalVolume(context)
        }
        return resolved
    }

    private suspend fun resolveConnectedNodeId(context: Context): String? = runCatching {
        val nodes = Wearable.getNodeClient(context).connectedNodes.await()
        nodes.firstOrNull { it.isNearby }?.id ?: nodes.firstOrNull()?.id
    }.getOrNull()

    private suspend fun sendCommand(context: Context, nodeId: String, json: String) {
        runCatching {
            Wearable.getMessageClient(context).sendMessage(
                nodeId,
                WearMediaStateCodec.MEDIA_CMD_PATH,
                json.toByteArray(StandardCharsets.UTF_8),
            ).await()
        }
    }

    private fun refreshLocalVolume(context: Context) {
        val audio = context.getSystemService(AudioManager::class.java) ?: return
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val cur = audio.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, max)
        _state.value = _state.value.copy(
            phoneConnected = false,
            source = MediaSource.WATCH_LOCAL,
            volume = cur,
            maxVolume = max,
        )
    }

    private fun setLocalVolume(context: Context, target: Int) {
        val audio = context.getSystemService(AudioManager::class.java) ?: return
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val clamped = target.coerceIn(0, max)
        runCatching { audio.setStreamVolume(AudioManager.STREAM_MUSIC, clamped, 0) }
        _state.value = _state.value.copy(
            phoneConnected = false,
            source = MediaSource.WATCH_LOCAL,
            volume = clamped,
            maxVolume = max,
        )
    }

    private fun dispatchLocalMediaKey(context: Context, keyCode: Int) {
        val audio = context.getSystemService(AudioManager::class.java) ?: return
        val now = SystemClock.uptimeMillis()
        runCatching {
            audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
            audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0))
        }
    }
}
