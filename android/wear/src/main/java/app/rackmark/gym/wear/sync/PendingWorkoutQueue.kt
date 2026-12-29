package app.rackmark.gym.wear.sync

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

/**
 * Cola local offline-first de sesiones finalizadas pendientes de confirmar por el teléfono.
 * Cada sesión persiste en `filesDir/pending_workouts/<safeId>.json` hasta recibir ACK.
 */
object PendingWorkoutQueue {
    private const val DIR_NAME = "pending_workouts"
    private const val ACK_PATH_BASE = "/rackmark/workout_ack/v1"

    private val _pendingIds = MutableStateFlow<Set<String>>(emptySet())
    val pendingIds: StateFlow<Set<String>> = _pendingIds.asStateFlow()

    private val _syncingIds = MutableStateFlow<Set<String>>(emptySet())
    val syncingIds: StateFlow<Set<String>> = _syncingIds.asStateFlow()

    private val _syncedIds = MutableStateFlow<Set<String>>(emptySet())
    val syncedIds: StateFlow<Set<String>> = _syncedIds.asStateFlow()

    @Volatile
    private var loaded = false

    private fun queueDir(context: Context): File =
        File(context.applicationContext.filesDir, DIR_NAME).apply { mkdirs() }

    private fun fileFor(context: Context, sessionId: String): File =
        File(queueDir(context), "${WearWorkoutPayloadCodec.safeFileName(sessionId)}.json")

    private fun readEntry(file: File): Pair<String, String>? {
        val text = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return null
        val sessionId = runCatching {
            JSONObject(text).optString("sessionId").takeIf { it.isNotBlank() }
        }.getOrNull() ?: file.nameWithoutExtension
        return sessionId to text
    }

    /** Carga una vez en memoria los IDs de sesiones pendientes guardadas en disco. */
    @Synchronized
    fun ensureLoaded(context: Context): Set<String> {
        if (!loaded) {
            val files = queueDir(context).listFiles { f -> f.isFile && f.extension == "json" }.orEmpty()
            val ids = files.mapNotNull { readEntry(it)?.first }.toSet()
            _pendingIds.value = ids
            loaded = true
        }
        return _pendingIds.value
    }

    /** Persiste atómicamente una sesión finalizada en la cola local pendiente. */
    @Synchronized
    fun enqueue(context: Context, sessionId: String, json: String, finishedAtMs: Long) {
        val dir = queueDir(context)
        val name = WearWorkoutPayloadCodec.safeFileName(sessionId)
        val tmp = File(dir, "$name.json.tmp")
        val target = File(dir, "$name.json")
        tmp.writeText(json, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.writeText(json, Charsets.UTF_8)
            tmp.delete()
        }
        _syncedIds.value = _syncedIds.value - sessionId
        _pendingIds.value = _pendingIds.value + sessionId
        loaded = true
    }

    /** Resuelve el estado de sincronización mostrable para `LiveSessionDoneScreen`. */
    fun statusOf(
        sessionId: String,
        hasDoneSets: Boolean,
        pending: Set<String> = _pendingIds.value,
        syncing: Set<String> = _syncingIds.value,
        synced: Set<String> = _syncedIds.value,
    ): WorkoutSyncStatus = when {
        !hasDoneSets -> WorkoutSyncStatus.NONE
        sessionId in synced -> WorkoutSyncStatus.SYNCED
        sessionId in syncing -> WorkoutSyncStatus.SYNCING
        sessionId in pending -> WorkoutSyncStatus.PENDING
        else -> WorkoutSyncStatus.SYNCED
    }

    /** Elimina de la cola local una sesión ya confirmada por el teléfono y limpia el DataItem. */
    suspend fun markAcked(context: Context, sessionId: String) {
        if (sessionId.isBlank()) return
        synchronized(this) {
            runCatching { fileFor(context, sessionId).delete() }
            _pendingIds.value = _pendingIds.value - sessionId
            _syncingIds.value = _syncingIds.value - sessionId
            _syncedIds.value = _syncedIds.value + sessionId
            loaded = true
        }
        val uri = Uri.Builder()
            .scheme("wear")
            .path("${WearWorkoutPayloadCodec.WORKOUT_PATH_PREFIX}$sessionId")
            .build()
        runCatching {
            Wearable.getDataClient(context.applicationContext).deleteDataItems(uri).await()
        }
    }

    /**
     * Barre ACKs pendientes en Data Layer y publica todas las sesiones que sigan en la cola local.
     * No elimina los archivos locales hasta recibir ACK explícito del teléfono.
     */
    suspend fun flushAll(context: Context): Int = withContext(Dispatchers.IO) {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val dataClient = Wearable.getDataClient(appContext)

        // 1. Procesar ACKs ya publicados en Data Layer por el teléfono.
        val ackUri = Uri.Builder()
            .scheme("wear")
            .path(ACK_PATH_BASE)
            .build()
        val ackedIds = mutableListOf<String>()
        runCatching {
            val items = dataClient.getDataItems(ackUri, DataClient.FILTER_PREFIX).await()
            try {
                for (item in items) {
                    val dataMap = DataMapItem.fromDataItem(item).dataMap
                    val id = dataMap.getString(WearWorkoutPayloadCodec.KEY_SESSION_ID)
                        ?.takeIf { it.isNotBlank() }
                        ?: WearWorkoutPayloadCodec.extractSessionIdFromAckPath(item.uri.path)
                    if (!id.isNullOrBlank()) {
                        ackedIds.add(id)
                    }
                }
            } finally {
                items.release()
            }
        }
        for (id in ackedIds) {
            markAcked(appContext, id)
        }

        // 2. Publicar sesiones pendientes en Data Layer sin borrarlas de disco.
        val files = queueDir(appContext).listFiles { f -> f.isFile && f.extension == "json" }.orEmpty()
        var uploaded = 0
        for (file in files) {
            val (sessionId, json) = readEntry(file) ?: continue
            val finishedAtMs = runCatching {
                JSONObject(json).optLong("finishedAtMs", System.currentTimeMillis())
            }.getOrDefault(System.currentTimeMillis())

            _syncingIds.value = _syncingIds.value + sessionId
            try {
                val req = PutDataMapRequest.create("${WearWorkoutPayloadCodec.WORKOUT_PATH_PREFIX}$sessionId").apply {
                    dataMap.putString(WearWorkoutPayloadCodec.KEY_SESSION_ID, sessionId)
                    dataMap.putString(WearWorkoutPayloadCodec.KEY_PAYLOAD_JSON, json)
                    dataMap.putLong(WearWorkoutPayloadCodec.KEY_FINISHED_AT, finishedAtMs)
                    setUrgent()
                }.asPutDataRequest()
                dataClient.putDataItem(req).await()
                uploaded += 1
            } catch (_: Exception) {
                // Se conserva en disco para reintentar en el próximo ciclo.
            } finally {
                _syncingIds.value = _syncingIds.value - sessionId
            }
        }
        uploaded
    }
}
