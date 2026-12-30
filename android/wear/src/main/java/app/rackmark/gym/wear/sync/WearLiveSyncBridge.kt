package app.rackmark.gym.wear.sync

import android.content.Context
import android.net.Uri
import app.rackmark.gym.wear.data.WearSnapshotStore
import app.rackmark.gym.wear.live.ActiveSessionStore
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.WorkoutForegroundService
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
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
import java.io.File
import java.nio.charset.StandardCharsets

/**
 * Puente singleton en Wear OS para sincronizar la sesión `En vivo` con el teléfono:
 * - Publica `/rackmark/live/watch/v1` con debounce de 250 ms (inmediato en `finished`/`discarded`).
 * - Envía pulsos ligeros de FC `/rackmark/live/hr/v1` por `MessageClient` (máx. cada 5 s).
 * - Recibe `/rackmark/live/phone/v1` para ofrecer Handoff o fusionar cambios remotos sin ecos.
 */
object WearLiveSyncBridge {
    private const val REMOTE_FILE_NAME = "remote_phone_live.json"
    private const val REMOTE_TMP_NAME = "remote_phone_live.json.tmp"
    private const val CLOSED_SESSIONS_FILE_NAME = "closed_live_sessions.txt"
    private const val MAX_CLOSED_SESSIONS = 20
    private const val PUBLISH_DEBOUNCE_MS = 250L
    private const val HR_MIN_INTERVAL_MS = 5_000L
    private const val HR_FORCE_INTERVAL_MS = 15_000L

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Any()
    private val closedSessionIds = LinkedHashSet<String>()

    @Volatile
    private var loaded = false
    private var publishJob: Job? = null
    private var lastHrSentAtMs = 0L
    private var lastHrSentBpm: Int? = null

    private val _remotePhoneLive = MutableStateFlow<RemotePhoneLive?>(null)
    val remotePhoneLive: StateFlow<RemotePhoneLive?> = _remotePhoneLive.asStateFlow()

    private val _remoteClosedNotice = MutableStateFlow<String?>(null)
    val remoteClosedNotice: StateFlow<String?> = _remoteClosedNotice.asStateFlow()

    fun ensureLoaded(context: Context) {
        if (loaded) return
        synchronized(lock) {
            if (loaded) return
            val dir = context.applicationContext.filesDir
            val closedFile = File(dir, CLOSED_SESSIONS_FILE_NAME)
            if (closedFile.exists()) {
                runCatching {
                    closedFile.readLines(Charsets.UTF_8)
                        .map { it.trim() }
                        .filter { it.isNotEmpty() }
                        .takeLast(MAX_CLOSED_SESSIONS)
                        .forEach { closedSessionIds.add(it) }
                }
            }
            val file = File(dir, REMOTE_FILE_NAME)
            if (file.exists()) {
                val decoded = runCatching { WearLiveSyncCodec.decode(file.readText(Charsets.UTF_8)) }.getOrNull()
                val now = System.currentTimeMillis()
                if (
                    decoded != null &&
                    decoded.isActive &&
                    decoded.sessionId !in closedSessionIds &&
                    now - decoded.updatedAtMs <= WearLiveSyncCodec.REMOTE_MAX_AGE_MS
                ) {
                    _remotePhoneLive.value = decoded
                } else {
                    runCatching { file.delete() }
                }
            }
            loaded = true
        }
    }

    fun dismissNotice() {
        _remoteClosedNotice.value = null
    }

    fun markLocallyClosed(context: Context, sessionId: String) {
        if (sessionId.isBlank()) return
        val appCtx = context.applicationContext
        var shouldClearOffer = false
        synchronized(lock) {
            loaded = true
            closedSessionIds.remove(sessionId)
            closedSessionIds.add(sessionId)
            while (closedSessionIds.size > MAX_CLOSED_SESSIONS) {
                val it = closedSessionIds.iterator()
                if (it.hasNext()) {
                    it.next()
                    it.remove()
                }
            }
            runCatching {
                File(appCtx.filesDir, CLOSED_SESSIONS_FILE_NAME)
                    .writeText(closedSessionIds.joinToString("\n"), Charsets.UTF_8)
            }
            if (_remotePhoneLive.value?.sessionId == sessionId) {
                shouldClearOffer = true
            }
        }
        if (shouldClearOffer) {
            clearRemoteOffer(appCtx)
        }
    }

    fun onRemotePhoneDeleted(context: Context) {
        clearRemoteOffer(context)
    }

    fun clearRemoteOffer(context: Context) {
        synchronized(lock) {
            loaded = true
            _remotePhoneLive.value = null
            val dir = context.applicationContext.filesDir
            runCatching { File(dir, REMOTE_FILE_NAME).delete() }
            runCatching { File(dir, REMOTE_TMP_NAME).delete() }
        }
    }

    fun publishActive(context: Context, state: LiveSessionState, immediate: Boolean = false) {
        val appCtx = context.applicationContext
        synchronized(lock) {
            publishJob?.cancel()
            publishJob = scope.launch {
                if (!immediate) delay(PUBLISH_DEBOUNCE_MS)
                val now = System.currentTimeMillis()
                val json = WearLiveSyncCodec.encode(state, WearLiveSyncCodec.STATUS_ACTIVE, now)
                putWatchDataItem(
                    context = appCtx,
                    json = json,
                    sessionId = state.sessionId,
                    rev = state.rev,
                    updatedAtMs = maxOf(state.updatedAtMs, state.startedAtMs, now),
                    status = WearLiveSyncCodec.STATUS_ACTIVE,
                )
            }
        }
    }

    fun publishTerminal(context: Context, sessionId: String, rev: Long, status: String) {
        val appCtx = context.applicationContext
        markLocallyClosed(appCtx, sessionId)
        synchronized(lock) {
            publishJob?.cancel()
            publishJob = null
        }
        scope.launch {
            val now = System.currentTimeMillis()
            val json = WearLiveSyncCodec.encodeTerminal(sessionId, rev, status, now)
            putWatchDataItem(
                context = appCtx,
                json = json,
                sessionId = sessionId,
                rev = rev,
                updatedAtMs = now,
                status = status,
            )
        }
    }

    /** Envía un pulso ligero de FC al teléfono sin tocar `rev` ni `exercises`. */
    fun maybeSendHrPulse(context: Context, state: LiveSessionState, nowMs: Long = System.currentTimeMillis()) {
        val bpm = state.hr.currentBpm ?: return
        val shouldSend = synchronized(lock) {
            val elapsed = nowMs - lastHrSentAtMs
            if (elapsed < HR_MIN_INTERVAL_MS) return@synchronized false
            if (bpm == lastHrSentBpm && elapsed < HR_FORCE_INTERVAL_MS) return@synchronized false
            lastHrSentAtMs = nowMs
            lastHrSentBpm = bpm
            true
        }
        if (!shouldSend) return
        val payload = WearLiveSyncCodec.encodeHrPulse(state) ?: return
        val appCtx = context.applicationContext
        val bytes = payload.toByteArray(StandardCharsets.UTF_8)
        scope.launch {
            runCatching {
                val nodes = Wearable.getNodeClient(appCtx).connectedNodes.await()
                val msgClient = Wearable.getMessageClient(appCtx)
                for (node in nodes) {
                    msgClient.sendMessage(node.id, WearLiveSyncCodec.LIVE_HR_PATH, bytes).await()
                }
            }
        }
    }

    suspend fun refreshFromDataLayer(context: Context) {
        val appCtx = context.applicationContext
        ensureLoaded(appCtx)
        ActiveSessionStore.ensureLoaded(appCtx)
        WearSnapshotStore.ensureLoaded(appCtx)
        val uri = Uri.Builder()
            .scheme("wear")
            .path(WearLiveSyncCodec.PHONE_LIVE_PATH)
            .build()
        var latestJson: String? = null
        var latestUpdatedAt = 0L
        var querySucceeded = false
        runCatching {
            val items = Wearable.getDataClient(appCtx)
                .getDataItems(uri, DataClient.FILTER_LITERAL)
                .await()
            try {
                for (item in items) {
                    val dataMap = DataMapItem.fromDataItem(item).dataMap
                    val json = dataMap.getString(WearLiveSyncCodec.KEY_PAYLOAD_JSON)
                    val updatedAt = dataMap.getLong(WearLiveSyncCodec.KEY_UPDATED_AT, 0L)
                    if (!json.isNullOrBlank() && updatedAt >= latestUpdatedAt) {
                        latestUpdatedAt = updatedAt
                        latestJson = json
                    }
                }
            } finally {
                items.release()
            }
            querySucceeded = true
        }
        if (!latestJson.isNullOrBlank()) {
            onRemotePhoneStateReceived(appCtx, latestJson!!)
        } else if (querySucceeded) {
            clearRemoteOffer(appCtx)
        }
    }

    fun onRemotePhoneStateReceived(context: Context, json: String) {
        val appCtx = context.applicationContext
        ensureLoaded(appCtx)
        ActiveSessionStore.ensureLoaded(appCtx)
        WearSnapshotStore.ensureLoaded(appCtx)
        val remote = WearLiveSyncCodec.decode(json) ?: return
        val local = ActiveSessionStore.session.value
        val snapshot = WearSnapshotStore.snapshot.value
        val closedIds = synchronized(lock) { closedSessionIds.toSet() }
        val nowMs = System.currentTimeMillis()
        val action = WearLiveSyncReconciler.reconcile(local, remote, snapshot, nowMs, closedIds)

        when (action) {
            is WatchLiveSyncAction.Ignore -> {
                val currentOffer = _remotePhoneLive.value
                val shouldClear = action.clearOffer && currentOffer != null && (
                    (!remote.isActive && currentOffer.sessionId == remote.sessionId) ||
                        currentOffer.sessionId in closedIds ||
                        (currentOffer.sessionId == remote.sessionId && nowMs - remote.updatedAtMs > WearLiveSyncCodec.REMOTE_MAX_AGE_MS) ||
                        nowMs - currentOffer.updatedAtMs > WearLiveSyncCodec.REMOTE_MAX_AGE_MS
                    )
                if (shouldClear) {
                    clearRemoteOffer(appCtx)
                }
            }

            is WatchLiveSyncAction.OfferHandoff -> {
                saveRemoteOffer(appCtx, action.remote)
            }

            is WatchLiveSyncAction.Conflict -> {
                saveRemoteOffer(appCtx, action.remote)
            }

            is WatchLiveSyncAction.ApplyUpdate -> {
                val prevPaused = local?.isPaused
                ActiveSessionStore.replaceFromRemote(appCtx, action.nextState)
                if (_remotePhoneLive.value?.sessionId == action.nextState.sessionId) {
                    clearRemoteOffer(appCtx)
                }
                if (prevPaused != null && prevPaused != action.nextState.isPaused) {
                    if (action.nextState.isPaused) {
                        WorkoutForegroundService.pause(appCtx)
                    } else {
                        WorkoutForegroundService.resume(appCtx)
                    }
                }
            }

            is WatchLiveSyncAction.CloseLocal -> {
                synchronized(lock) {
                    publishJob?.cancel()
                    publishJob = null
                }
                clearRemoteOffer(appCtx)
                ActiveSessionStore.clear(appCtx)
                WorkoutForegroundService.stop(appCtx)
                _remoteClosedNotice.value = if (action.reason == WearLiveSyncCodec.STATUS_FINISHED) {
                    "Guardado desde el móvil"
                } else {
                    "Descartado desde el móvil"
                }
                if (action.reason == WearLiveSyncCodec.STATUS_FINISHED) {
                    scope.launch {
                        WearSnapshotStore.refreshFromDataLayer(appCtx)
                    }
                }
            }
        }
    }

    private fun saveRemoteOffer(context: Context, remote: RemotePhoneLive) {
        synchronized(lock) {
            loaded = true
            _remotePhoneLive.value = remote
            runCatching {
                val dir = context.applicationContext.filesDir
                val tmp = File(dir, REMOTE_TMP_NAME)
                val target = File(dir, REMOTE_FILE_NAME)
                tmp.writeText(remote.rawJson, Charsets.UTF_8)
                if (!tmp.renameTo(target)) {
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                }
            }
        }
    }

    private suspend fun putWatchDataItem(
        context: Context,
        json: String,
        sessionId: String,
        rev: Long,
        updatedAtMs: Long,
        status: String,
    ) {
        runCatching {
            val req = PutDataMapRequest.create(WearLiveSyncCodec.WATCH_LIVE_PATH).apply {
                dataMap.putString(WearLiveSyncCodec.KEY_PAYLOAD_JSON, json)
                dataMap.putString(WearLiveSyncCodec.KEY_SESSION_ID, sessionId)
                dataMap.putLong(WearLiveSyncCodec.KEY_REV, rev)
                dataMap.putLong(WearLiveSyncCodec.KEY_UPDATED_AT, updatedAtMs)
                dataMap.putString(WearLiveSyncCodec.KEY_STATUS, status)
                setUrgent()
            }.asPutDataRequest()
            Wearable.getDataClient(context).putDataItem(req).await()
        }
    }
}
