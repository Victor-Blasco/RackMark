package app.rackmark.gym.wear.data

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.tasks.await
import java.io.File

/**
 * Almacén local offline-first del último snapshot recibido del teléfono.
 * Escribe de forma atómica (`*.tmp` → rename) y expone un `StateFlow` reactivo.
 */
object WearSnapshotStore {
    const val SNAPSHOT_PATH = "/rackmark/snapshot/v1"
    const val KEY_PAYLOAD_JSON = "payload_json"
    private const val FILE_NAME = "rackmark_snapshot_v1.json"

    private val _snapshot = MutableStateFlow<WearSnapshot?>(null)
    val snapshot: StateFlow<WearSnapshot?> = _snapshot.asStateFlow()

    @Volatile
    private var loaded = false

    @Synchronized
    fun ensureLoaded(context: Context): WearSnapshot? {
        if (!loaded) {
            val file = File(context.applicationContext.filesDir, FILE_NAME)
            if (file.exists()) {
                val text = runCatching { file.readText(Charsets.UTF_8) }.getOrNull()
                if (text != null) {
                    _snapshot.value = WearSnapshotParser.parse(text)
                }
            }
            loaded = true
        }
        return _snapshot.value
    }

    @Synchronized
    fun saveJson(context: Context, json: String): WearSnapshot? {
        val parsed = WearSnapshotParser.parse(json) ?: return null
        val dir = context.applicationContext.filesDir
        val tmp = File(dir, "$FILE_NAME.tmp")
        val target = File(dir, FILE_NAME)
        tmp.writeText(json, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.writeText(json, Charsets.UTF_8)
            tmp.delete()
        }
        _snapshot.value = parsed
        loaded = true
        return parsed
    }

    /** Consulta Data Layer por si el snapshot ya estaba publicado antes de abrir la app. */
    suspend fun refreshFromDataLayer(context: Context): Boolean {
        val uri = Uri.Builder()
            .scheme("wear")
            .path(SNAPSHOT_PATH)
            .build()
        return runCatching {
            val items = Wearable.getDataClient(context.applicationContext).getDataItems(uri).await()
            var updated = false
            try {
                for (item in items) {
                    val dataMap = DataMapItem.fromDataItem(item).dataMap
                    val json = dataMap.getString(KEY_PAYLOAD_JSON)
                    if (!json.isNullOrBlank()) {
                        updated = saveJson(context, json) != null || updated
                    }
                }
            } finally {
                items.release()
            }
            updated
        }.getOrDefault(false)
    }
}
