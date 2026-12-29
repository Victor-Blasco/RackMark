package app.rackmark.gym

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.KeyEvent
import androidx.core.content.ContextCompat
import com.google.android.gms.wearable.Wearable
import java.nio.charset.StandardCharsets

/**
 * Controla la sesión multimedia activa del teléfono y reenvía su estado a Wear OS
 * únicamente mientras el reloj mantiene una suscripción activa durante un entreno.
 */
object PhoneMediaController {
    private const val ACTION_VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"
    private const val MAX_SUBSCRIPTION_MS = 2 * 60 * 60 * 1000L

    private val mainHandler = Handler(Looper.getMainLooper())
    private var appContext: Context? = null
    private var subscribedNodeId: String? = null
    private var lastActivityMs: Long = 0L

    private var mediaSessionManager: MediaSessionManager? = null
    private var observedController: MediaController? = null
    private var sessionsListenerRegistered = false
    private var volumeReceiverRegistered = false
    private var lastSentPayload: String? = null
    private var lastSentAtMs: Long = 0L

    private val expireRunnable = Runnable { unsubscribe() }
    private val followUpShortRunnable = Runnable { pushCurrentState() }
    private val followUpLongRunnable = Runnable { pushCurrentState(force = true) }
    private val volumePushRunnable = Runnable { pushCurrentState() }

    private val controllerCallback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) = pushCurrentState()
        override fun onMetadataChanged(metadata: MediaMetadata?) = pushCurrentState()
        override fun onAudioInfoChanged(info: MediaController.PlaybackInfo) = pushCurrentState()
        override fun onSessionDestroyed() {
            refreshObservedController()
            pushCurrentState()
        }
    }

    private val sessionsChangedListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        attachController(pickPreferredController(controllers.orEmpty()))
        pushCurrentState()
    }

    private val volumeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == ACTION_VOLUME_CHANGED) {
                scheduleVolumePush(50L)
            }
        }
    }

    fun handleCommand(context: Context, sourceNodeId: String, rawJson: String) {
        val command = WearMediaProtocol.decodeCommand(rawJson) ?: return
        val ctx = context.applicationContext
        mainHandler.post {
            appContext = ctx
            when (command.cmd) {
                "subscribe" -> subscribe(ctx, sourceNodeId)
                "unsubscribe" -> if (subscribedNodeId == null || subscribedNodeId == sourceNodeId) {
                    unsubscribe()
                }
                "refresh" -> {
                    touchSubscription(ctx, sourceNodeId)
                    lastSentPayload = null
                    pushCurrentState(force = true)
                }
                "play_pause" -> {
                    touchSubscription(ctx, sourceNodeId)
                    togglePlayPause(ctx)
                    scheduleFollowUpPush()
                }
                "next" -> {
                    touchSubscription(ctx, sourceNodeId)
                    skip(ctx, next = true)
                    scheduleFollowUpPush()
                }
                "prev" -> {
                    touchSubscription(ctx, sourceNodeId)
                    skip(ctx, next = false)
                    scheduleFollowUpPush()
                }
                "set_volume" -> {
                    touchSubscription(ctx, sourceNodeId)
                    command.volume?.let { setVolume(ctx, it) }
                    scheduleVolumePush(80L)
                }
                "adjust_volume" -> {
                    touchSubscription(ctx, sourceNodeId)
                    command.delta?.let { adjustVolume(ctx, it) }
                    scheduleVolumePush(80L)
                }
                "open_permission" -> {
                    touchSubscription(ctx, sourceNodeId)
                    openNotificationListenerSettings(ctx)
                    pushCurrentState()
                }
            }
        }
    }

    private fun subscribe(ctx: Context, nodeId: String) {
        subscribedNodeId = nodeId
        lastActivityMs = System.currentTimeMillis()
        lastSentPayload = null
        rescheduleExpiry()
        registerVolumeReceiver(ctx)
        registerSessionsListener(ctx)
        pushCurrentState(force = true)
    }

    private fun touchSubscription(ctx: Context, nodeId: String) {
        subscribedNodeId = nodeId
        lastActivityMs = System.currentTimeMillis()
        rescheduleExpiry()
        if (!volumeReceiverRegistered) registerVolumeReceiver(ctx)
        if (!sessionsListenerRegistered && PhoneMediaListenerService.isEnabled(ctx)) {
            registerSessionsListener(ctx)
        }
    }

    private fun unsubscribe() {
        mainHandler.removeCallbacks(expireRunnable)
        mainHandler.removeCallbacks(followUpShortRunnable)
        mainHandler.removeCallbacks(followUpLongRunnable)
        mainHandler.removeCallbacks(volumePushRunnable)
        attachController(null)
        val ctx = appContext
        if (sessionsListenerRegistered) {
            runCatching { mediaSessionManager?.removeOnActiveSessionsChangedListener(sessionsChangedListener) }
            sessionsListenerRegistered = false
        }
        if (volumeReceiverRegistered && ctx != null) {
            runCatching { ctx.unregisterReceiver(volumeReceiver) }
            volumeReceiverRegistered = false
        }
        subscribedNodeId = null
        lastSentPayload = null
        lastSentAtMs = 0L
    }

    private fun rescheduleExpiry() {
        mainHandler.removeCallbacks(expireRunnable)
        mainHandler.postDelayed(expireRunnable, MAX_SUBSCRIPTION_MS)
    }

    private fun scheduleFollowUpPush() {
        mainHandler.removeCallbacks(followUpShortRunnable)
        mainHandler.removeCallbacks(followUpLongRunnable)
        mainHandler.postDelayed(followUpShortRunnable, 350L)
        mainHandler.postDelayed(followUpLongRunnable, 900L)
    }

    private fun scheduleVolumePush(delayMs: Long) {
        mainHandler.removeCallbacks(volumePushRunnable)
        mainHandler.postDelayed(volumePushRunnable, delayMs)
    }

    private fun registerVolumeReceiver(ctx: Context) {
        if (volumeReceiverRegistered) return
        val filter = IntentFilter(ACTION_VOLUME_CHANGED)
        runCatching {
            ContextCompat.registerReceiver(ctx, volumeReceiver, filter, ContextCompat.RECEIVER_EXPORTED)
            volumeReceiverRegistered = true
        }
    }

    private fun registerSessionsListener(ctx: Context) {
        if (!PhoneMediaListenerService.isEnabled(ctx)) return
        val mgr = ctx.getSystemService(MediaSessionManager::class.java) ?: return
        mediaSessionManager = mgr
        val component = PhoneMediaListenerService.componentName(ctx)
        if (!sessionsListenerRegistered) {
            runCatching {
                mgr.addOnActiveSessionsChangedListener(sessionsChangedListener, component, mainHandler)
                sessionsListenerRegistered = true
            }
        }
        refreshObservedController()
    }

    private fun refreshObservedController() {
        val ctx = appContext ?: return
        if (!PhoneMediaListenerService.isEnabled(ctx)) {
            attachController(null)
            return
        }
        val mgr = mediaSessionManager ?: ctx.getSystemService(MediaSessionManager::class.java) ?: return
        mediaSessionManager = mgr
        val controllers = runCatching {
            mgr.getActiveSessions(PhoneMediaListenerService.componentName(ctx))
        }.getOrDefault(emptyList())
        attachController(pickPreferredController(controllers))
    }

    private fun attachController(next: MediaController?) {
        val prev = observedController
        if (prev != null && next != null && prev.sessionToken == next.sessionToken) {
            return
        }
        prev?.let { runCatching { it.unregisterCallback(controllerCallback) } }
        observedController = next
        next?.let { runCatching { it.registerCallback(controllerCallback, mainHandler) } }
    }

    private fun pickPreferredController(controllers: List<MediaController>): MediaController? {
        if (controllers.isEmpty()) return null
        return controllers.firstOrNull {
            val s = it.playbackState?.state
            s == PlaybackState.STATE_PLAYING || s == PlaybackState.STATE_BUFFERING
        } ?: controllers.firstOrNull {
            !it.metadata?.getString(MediaMetadata.METADATA_KEY_TITLE).isNullOrBlank()
        } ?: controllers.firstOrNull()
    }

    private fun togglePlayPause(ctx: Context) {
        refreshObservedController()
        val controller = observedController
        if (controller != null) {
            val playing = controller.playbackState?.state == PlaybackState.STATE_PLAYING ||
                controller.playbackState?.state == PlaybackState.STATE_BUFFERING
            runCatching {
                if (playing) controller.transportControls.pause() else controller.transportControls.play()
                return
            }
        }
        dispatchMediaKey(ctx, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
    }

    private fun skip(ctx: Context, next: Boolean) {
        refreshObservedController()
        val controller = observedController
        if (controller != null) {
            runCatching {
                if (next) controller.transportControls.skipToNext() else controller.transportControls.skipToPrevious()
                return
            }
        }
        dispatchMediaKey(ctx, if (next) KeyEvent.KEYCODE_MEDIA_NEXT else KeyEvent.KEYCODE_MEDIA_PREVIOUS)
    }

    private fun setVolume(ctx: Context, targetVolume: Int) {
        refreshObservedController()
        val controller = observedController
        val info = controller?.playbackInfo
        if (controller != null && info != null &&
            info.playbackType == MediaController.PlaybackInfo.PLAYBACK_TYPE_REMOTE &&
            info.maxVolume > 0
        ) {
            val clamped = targetVolume.coerceIn(0, info.maxVolume)
            runCatching {
                controller.setVolumeTo(clamped, 0)
                return
            }
        }
        val audio = ctx.getSystemService(AudioManager::class.java) ?: return
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        runCatching { audio.setStreamVolume(AudioManager.STREAM_MUSIC, targetVolume.coerceIn(0, max), 0) }
    }

    private fun adjustVolume(ctx: Context, delta: Int) {
        if (delta == 0) return
        val (cur, max) = currentVolumePair(ctx, observedController)
        setVolume(ctx, (cur + delta).coerceIn(0, max))
    }

    private fun currentVolumePair(ctx: Context, controller: MediaController?): Pair<Int, Int> {
        val info = controller?.playbackInfo
        if (info != null && info.playbackType == MediaController.PlaybackInfo.PLAYBACK_TYPE_REMOTE && info.maxVolume > 0) {
            return info.currentVolume.coerceIn(0, info.maxVolume) to info.maxVolume
        }
        val audio = ctx.getSystemService(AudioManager::class.java) ?: return 0 to 15
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val cur = audio.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, max)
        return cur to max
    }

    private fun dispatchMediaKey(ctx: Context, keyCode: Int) {
        val audio = ctx.getSystemService(AudioManager::class.java) ?: return
        val now = SystemClock.uptimeMillis()
        runCatching {
            audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
            audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0))
        }
    }

    private fun openNotificationListenerSettings(ctx: Context) {
        runCatching {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
        }
    }

    private fun resolveAppName(ctx: Context, packageName: String?): String? {
        if (packageName.isNullOrBlank()) return null
        return runCatching {
            val info = ctx.packageManager.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0))
            ctx.packageManager.getApplicationLabel(info)?.toString()?.takeIf { it.isNotBlank() }
        }.getOrElse {
            runCatching {
                @Suppress("DEPRECATION")
                val info = ctx.packageManager.getApplicationInfo(packageName, 0)
                ctx.packageManager.getApplicationLabel(info)?.toString()?.takeIf { it.isNotBlank() }
            }.getOrNull()
        } ?: KNOWN_MEDIA_APPS[packageName]
    }

    private val KNOWN_MEDIA_APPS = mapOf(
        "com.spotify.music" to "Spotify",
        "com.google.android.apps.youtube.music" to "YouTube Music",
        "com.google.android.youtube" to "YouTube",
        "com.apple.android.music" to "Apple Music",
        "com.amazon.mp3" to "Amazon Music",
        "com.soundcloud.android" to "SoundCloud",
        "com.aspiro.tidal" to "TIDAL",
        "deezer.android.app" to "Deezer",
        "com.sec.android.app.music" to "Samsung Music",
        "com.audible.application" to "Audible",
        "au.com.shiftyjelly.pocketcasts" to "Pocket Casts",
    )

    private fun pushCurrentState(force: Boolean = false) {
        val ctx = appContext ?: return
        val nodeId = subscribedNodeId ?: return
        val permissionGranted = PhoneMediaListenerService.isEnabled(ctx)
        if (permissionGranted) refreshObservedController() else attachController(null)
        val controller = observedController
        val (vol, maxVol) = currentVolumePair(ctx, controller)

        val snapshot = if (!permissionGranted || controller == null) {
            PhoneMediaSnapshot(
                permissionGranted = permissionGranted,
                hasSession = false,
                volume = vol,
                maxVolume = maxVol,
            )
        } else {
            val meta = controller.metadata
            val pb = controller.playbackState
            val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE)
                ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
            val artist = meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
                ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
            val durationMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION)?.coerceAtLeast(0L) ?: 0L
            val isPlaying = pb?.state == PlaybackState.STATE_PLAYING
            val speed = pb?.playbackSpeed?.takeIf { it > 0f } ?: 1f
            val rawPos = pb?.position?.coerceAtLeast(0L) ?: 0L
            val posMs = if (isPlaying && pb.lastPositionUpdateTime > 0L) {
                val elapsed = (SystemClock.elapsedRealtime() - pb.lastPositionUpdateTime).coerceAtLeast(0L)
                val live = rawPos + (elapsed * speed).toLong()
                if (durationMs > 0L) live.coerceIn(0L, durationMs) else live.coerceAtLeast(0L)
            } else {
                if (durationMs > 0L) rawPos.coerceIn(0L, durationMs) else rawPos
            }
            val nowMs = System.currentTimeMillis()
            PhoneMediaSnapshot(
                permissionGranted = true,
                hasSession = true,
                appName = resolveAppName(ctx, controller.packageName),
                packageName = controller.packageName,
                title = title,
                artist = artist,
                durationMs = durationMs,
                positionMs = posMs,
                positionUpdatedAtMs = nowMs,
                playbackSpeed = speed,
                isPlaying = isPlaying,
                volume = vol,
                maxVolume = maxVol,
            )
        }

        val payload = WearMediaProtocol.encodeState(snapshot)
        val nowElapsed = SystemClock.elapsedRealtime()
        if (!force && payload == lastSentPayload && (nowElapsed - lastSentAtMs) < 180L) {
            return
        }
        lastSentPayload = payload
        lastSentAtMs = nowElapsed
        val payloadBytes = payload.toByteArray(StandardCharsets.UTF_8)
        runCatching {
            Wearable.getMessageClient(ctx).sendMessage(
                nodeId,
                WearMediaProtocol.MEDIA_STATE_PATH,
                payloadBytes,
            )
        }
    }
}
