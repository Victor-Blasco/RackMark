package app.rackmark.gym

import android.content.Context
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/**
 * Plugin Capacitor para publicar la instantánea de rutinas, historial y resumen semanal
 * hacia la app compañera Wear OS mediante Data Layer API (`/rackmark/snapshot/v1`).
 */
@CapacitorPlugin(name = "WearSync")
class WearSyncPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun handleOnDestroy() {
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
                if (!isWearApiAvailable()) {
                    val res = JSObject()
                        .put("wearApiAvailable", false)
                        .put("connectedNodes", 0)
                    if (lastAt > 0L) res.put("lastSnapshotAt", lastAt)
                    call.resolve(res)
                    return@launch
                }
                val connectedNodes = runCatching {
                    Wearable.getNodeClient(context).connectedNodes.await().size
                }.getOrNull()
                val res = JSObject()
                    .put("wearApiAvailable", connectedNodes != null)
                    .put("connectedNodes", connectedNodes ?: 0)
                if (lastAt > 0L) res.put("lastSnapshotAt", lastAt)
                call.resolve(res)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.resolve(
                    JSObject()
                        .put("wearApiAvailable", false)
                        .put("connectedNodes", 0),
                )
            }
        }
    }

    companion object {
        const val SNAPSHOT_PATH = "/rackmark/snapshot/v1"
        const val KEY_PAYLOAD_JSON = "payload_json"
        const val KEY_PAYLOAD_HASH = "payload_hash"
        const val KEY_GENERATED_AT = "generated_at"
        private const val PREFS_NAME = "rackmark_wear_sync"
        private const val KEY_LAST_SNAPSHOT_AT = "last_snapshot_at"
        private const val KEY_LAST_SNAPSHOT_HASH = "last_snapshot_hash"
    }
}
