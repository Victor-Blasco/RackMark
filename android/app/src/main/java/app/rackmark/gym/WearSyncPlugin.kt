package app.rackmark.gym

import android.content.Context
import android.net.Uri
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import java.lang.ref.WeakReference

/**
 * Plugin Capacitor para sincronizar snapshots hacia Wear OS (`/rackmark/snapshot/v1`),
 * drenar sesiones completadas en el reloj (`/rackmark/workout/v1/<sessionId>`), emitir ACKs
 * (`/rackmark/workout_ack/v1/<sessionId>`) y abrir deep links `rackmark://session/<sessionId>`.
 */
@CapacitorPlugin(name = "WearSync")
class WearSyncPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun load() {
        instanceRef = WeakReference(this)
    }

    override fun handleOnDestroy() {
        instanceRef = null
        scope.cancel()
    }

    private fun isWearApiAvailable(): Boolean {
        val status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
        return status == ConnectionResult.SUCCESS
    }

    @PluginMethod
    fun pushSnapshot(call: PluginCall) {
        val json = call.getString("json") ?: ""
        val hash = call.getString("hash") ?: ""
        val generatedAt = call.getLong("generatedAt") ?: System.currentTimeMillis()
        if (json.isBlank() || hash.isBlank()) {
            call.resolve(JSObject().put("sent", false).put("connectedNodes", 0))
            return
        }
        scope.launch {
            try {
                if (!isWearApiAvailable()) {
                    call.resolve(JSObject().put("sent", false).put("connectedNodes", 0))
                    return@launch
                }
                val req = PutDataMapRequest.create(SNAPSHOT_PATH).apply {
                    dataMap.putString(KEY_PAYLOAD_JSON, json)
                    dataMap.putString(KEY_PAYLOAD_HASH, hash)
                    dataMap.putLong(KEY_GENERATED_AT, generatedAt)
                    setUrgent()
                }.asPutDataRequest()
                Wearable.getDataClient(context).putDataItem(req).await()
                val connectedNodes = runCatching {
                    Wearable.getNodeClient(context).connectedNodes.await().size
                }.getOrDefault(0)
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                    .putLong(KEY_LAST_SNAPSHOT_AT, generatedAt)
                    .putString(KEY_LAST_SNAPSHOT_HASH, hash)
                    .apply()
                call.resolve(
                    JSObject()
                        .put("sent", true)
                        .put("connectedNodes", connectedNodes),
                )
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                if (err is ApiException) {
                    call.resolve(JSObject().put("sent", false).put("connectedNodes", 0))
                } else {
                    call.reject("Error publicando snapshot a Wear OS: ${err.message}", err)
                }
            }
        }
    }

    @PluginMethod
    fun getWatchStatus(call: PluginCall) {
        scope.launch {
            try {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val lastAt = prefs.getLong(KEY_LAST_SNAPSHOT_AT, 0L)
                val lastWorkoutAt = prefs.getLong(KEY_LAST_WORKOUT_SYNC_AT, 0L)
                val pendingWorkouts = WearWorkoutInbox.count(context)
                if (!isWearApiAvailable()) {
                    val res = JSObject()
                        .put("wearApiAvailable", false)
                        .put("connectedNodes", 0)
                        .put("pendingWorkouts", pendingWorkouts)
                    if (lastAt > 0L) res.put("lastSnapshotAt", lastAt)
                    if (lastWorkoutAt > 0L) res.put("lastWorkoutSyncAt", lastWorkoutAt)
                    call.resolve(res)
                    return@launch
                }
                val nodes = runCatching {
                    Wearable.getNodeClient(context).connectedNodes.await()
                }.getOrNull()
                val res = JSObject()
                    .put("wearApiAvailable", nodes != null)
                    .put("connectedNodes", nodes?.size ?: 0)
                    .put("pendingWorkouts", pendingWorkouts)
                val firstName = nodes?.firstOrNull()?.displayName
                if (!firstName.isNullOrBlank()) res.put("connectedNodeName", firstName)
                if (lastAt > 0L) res.put("lastSnapshotAt", lastAt)
                if (lastWorkoutAt > 0L) res.put("lastWorkoutSyncAt", lastWorkoutAt)
                call.resolve(res)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.resolve(
                    JSObject()
                        .put("wearApiAvailable", false)
                        .put("connectedNodes", 0)
                        .put("pendingWorkouts", WearWorkoutInbox.count(context)),
                )
            }
        }
    }

    @PluginMethod
    fun drainPendingWorkouts(call: PluginCall) {
        scope.launch {
            try {
                if (isWearApiAvailable()) {
                    val uri = Uri.Builder()
                        .scheme("wear")
                        .path(WORKOUT_PATH_BASE)
                        .build()
                    runCatching {
                        val items = Wearable.getDataClient(context)
                            .getDataItems(uri, DataClient.FILTER_PREFIX)
                            .await()
                        try {
                            for (item in items) {
                                val dataMap = DataMapItem.fromDataItem(item).dataMap
                                val json = dataMap.getString(KEY_PAYLOAD_JSON)
                                val id = dataMap.getString(KEY_SESSION_ID)
                                    ?.takeIf { it.isNotBlank() }
                                    ?: WearWorkoutInbox.extractSessionIdFromPath(item.uri.path)
                                if (!id.isNullOrBlank() && !json.isNullOrBlank()) {
                                    WearWorkoutInbox.save(context, id, json)
                                }
                            }
                        } finally {
                            items.release()
                        }
                    }
                }
                val arr = JSArray()
                for ((sessionId, json) in WearWorkoutInbox.listAll(context)) {
                    arr.put(
                        JSObject()
                            .put("sessionId", sessionId)
                            .put("json", json),
                    )
                }
                call.resolve(JSObject().put("workouts", arr))
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.resolve(JSObject().put("workouts", JSArray()))
            }
        }
    }

    @PluginMethod
    fun ackWorkout(call: PluginCall) {
        val sessionId = call.getString("sessionId")?.trim().orEmpty()
        if (sessionId.isBlank()) {
            call.resolve(JSObject().put("acked", false))
            return
        }
        scope.launch {
            try {
                val now = System.currentTimeMillis()
                WearWorkoutInbox.remove(context, sessionId)
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                    .putLong(KEY_LAST_WORKOUT_SYNC_AT, now)
                    .apply()
                if (isWearApiAvailable()) {
                    val dataClient = Wearable.getDataClient(context)
                    val ackReq = PutDataMapRequest.create("$WORKOUT_ACK_PATH_PREFIX$sessionId").apply {
                        dataMap.putString(KEY_SESSION_ID, sessionId)
                        dataMap.putLong(KEY_ACKED_AT, now)
                        setUrgent()
                    }.asPutDataRequest()
                    runCatching { dataClient.putDataItem(ackReq).await() }

                    val workoutUri = Uri.Builder()
                        .scheme("wear")
                        .path("$WORKOUT_PATH_PREFIX$sessionId")
                        .build()
                    runCatching { dataClient.deleteDataItems(workoutUri).await() }
                }
                call.resolve(JSObject().put("acked", true))
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.resolve(JSObject().put("acked", false))
            }
        }
    }

    @PluginMethod
    fun pushLiveState(call: PluginCall) {
        val json = call.getString("json") ?: ""
        val sessionId = call.getString("sessionId") ?: ""
        val rev = call.getLong("rev") ?: 1L
        val updatedAtMs = call.getLong("updatedAtMs") ?: System.currentTimeMillis()
        val status = call.getString("status") ?: "active"
        if (json.isBlank() || sessionId.isBlank()) {
            call.resolve(JSObject().put("sent", false))
            return
        }
        scope.launch {
            try {
                if (!isWearApiAvailable()) {
                    call.resolve(JSObject().put("sent", false))
                    return@launch
                }
                val req = PutDataMapRequest.create(WearLiveStateStore.PHONE_LIVE_PATH).apply {
                    dataMap.putString(WearLiveStateStore.KEY_PAYLOAD_JSON, json)
                    dataMap.putString(WearLiveStateStore.KEY_SESSION_ID, sessionId)
                    dataMap.putLong(WearLiveStateStore.KEY_REV, rev)
                    dataMap.putLong(WearLiveStateStore.KEY_UPDATED_AT, updatedAtMs)
                    dataMap.putString(WearLiveStateStore.KEY_STATUS, status)
                    setUrgent()
                }.asPutDataRequest()
                Wearable.getDataClient(context).putDataItem(req).await()
                call.resolve(JSObject().put("sent", true))
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.resolve(JSObject().put("sent", false))
            }
        }
    }

    @PluginMethod
    fun clearLiveState(call: PluginCall) {
        scope.launch {
            try {
                if (!isWearApiAvailable()) {
                    call.resolve(JSObject().put("cleared", false))
                    return@launch
                }
                val uri = Uri.Builder()
                    .scheme("wear")
                    .path(WearLiveStateStore.PHONE_LIVE_PATH)
                    .build()
                Wearable.getDataClient(context)
                    .deleteDataItems(uri, DataClient.FILTER_LITERAL)
                    .await()
                call.resolve(JSObject().put("cleared", true))
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.resolve(JSObject().put("cleared", false))
            }
        }
    }

    @PluginMethod
    fun getRemoteLiveState(call: PluginCall) {
        scope.launch {
            try {
                var latestJson: String? = null
                var latestUpdatedAt = 0L
                var queriedDataLayer = false
                if (isWearApiAvailable()) {
                    val uri = Uri.Builder()
                        .scheme("wear")
                        .path(WearLiveStateStore.WATCH_LIVE_PATH)
                        .build()
                    runCatching {
                        val items = Wearable.getDataClient(context)
                            .getDataItems(uri, DataClient.FILTER_LITERAL)
                            .await()
                        try {
                            for (item in items) {
                                val dataMap = DataMapItem.fromDataItem(item).dataMap
                                val json = dataMap.getString(WearLiveStateStore.KEY_PAYLOAD_JSON)
                                val updatedAt = dataMap.getLong(WearLiveStateStore.KEY_UPDATED_AT, 0L)
                                if (!json.isNullOrBlank() && updatedAt >= latestUpdatedAt) {
                                    latestUpdatedAt = updatedAt
                                    latestJson = json
                                }
                            }
                        } finally {
                            items.release()
                        }
                        queriedDataLayer = true
                    }
                }
                if (!latestJson.isNullOrBlank()) {
                    WearLiveStateStore.saveWatchLiveJson(context, latestJson!!)
                } else if (queriedDataLayer) {
                    WearLiveStateStore.clearWatchLiveJson(context)
                } else {
                    latestJson = WearLiveStateStore.loadWatchLiveJson(context)
                }
                val res = JSObject()
                if (latestJson != null) {
                    res.put("json", latestJson)
                } else {
                    res.put("json", JSObject.NULL)
                }
                call.resolve(res)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                val fallback = WearLiveStateStore.loadWatchLiveJson(context)
                val res = JSObject()
                if (fallback != null) res.put("json", fallback) else res.put("json", JSObject.NULL)
                call.resolve(res)
            }
        }
    }

    @PluginMethod
    fun consumePendingOpenSession(call: PluginCall) {
        val id = synchronized(openSessionLock) {
            val current = pendingOpenSessionId
            pendingOpenSessionId = null
            current
        }
        val res = JSObject()
        if (id != null) {
            res.put("sessionId", id)
        } else {
            res.put("sessionId", JSObject.NULL)
        }
        call.resolve(res)
    }

    private fun dispatchWorkoutReceived(sessionId: String) {
        notifyListeners("wearWorkoutReceived", JSObject().put("sessionId", sessionId), true)
    }

    private fun dispatchOpenSession(sessionId: String) {
        notifyListeners("wearOpenSession", JSObject().put("sessionId", sessionId), true)
    }

    private fun dispatchLiveStateChanged(json: String) {
        notifyListeners("wearLiveStateChanged", JSObject().put("json", json), false)
    }

    private fun dispatchLiveHrPulse(json: String) {
        notifyListeners("wearLiveHrPulse", JSObject().put("json", json), false)
    }

    companion object {
        const val SNAPSHOT_PATH = "/rackmark/snapshot/v1"
        const val WORKOUT_PATH_BASE = "/rackmark/workout/v1"
        const val WORKOUT_PATH_PREFIX = "/rackmark/workout/v1/"
        const val WORKOUT_ACK_PATH_PREFIX = "/rackmark/workout_ack/v1/"
        const val KEY_PAYLOAD_JSON = "payload_json"
        const val KEY_PAYLOAD_HASH = "payload_hash"
        const val KEY_GENERATED_AT = "generated_at"
        const val KEY_SESSION_ID = "session_id"
        const val KEY_ACKED_AT = "acked_at"
        private const val PREFS_NAME = "rackmark_wear_sync"
        private const val KEY_LAST_SNAPSHOT_AT = "last_snapshot_at"
        private const val KEY_LAST_SNAPSHOT_HASH = "last_snapshot_hash"
        private const val KEY_LAST_WORKOUT_SYNC_AT = "last_workout_sync_at"

        @Volatile
        private var instanceRef: WeakReference<WearSyncPlugin>? = null

        private val openSessionLock = Any()

        @Volatile
        private var pendingOpenSessionId: String? = null

        fun notifyWorkoutReceived(sessionId: String) {
            instanceRef?.get()?.dispatchWorkoutReceived(sessionId)
        }

        fun emitOpenSession(sessionId: String) {
            if (sessionId.isBlank()) return
            val active = instanceRef?.get()
            if (active != null) {
                active.dispatchOpenSession(sessionId)
            } else {
                synchronized(openSessionLock) {
                    pendingOpenSessionId = sessionId
                }
            }
        }

        fun notifyLiveStateChanged(json: String) {
            if (json.isBlank()) return
            instanceRef?.get()?.dispatchLiveStateChanged(json)
        }

        fun notifyLiveHrPulse(json: String) {
            if (json.isBlank()) return
            instanceRef?.get()?.dispatchLiveHrPulse(json)
        }
    }
}
