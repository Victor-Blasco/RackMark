package app.rackmark.gym.wear.sync

import app.rackmark.gym.wear.data.WearSnapshotStore
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking

/**
 * Recibe en segundo plano actualizaciones del snapshot (`/rackmark/snapshot/v1`)
 * y confirmaciones ACK de sesiones (`/rackmark/workout_ack/v1/<sessionId>`).
 */
class WatchDataListenerService : WearableListenerService() {
    override fun onDataChanged(dataEvents: DataEventBuffer) {
        val ackIds = mutableListOf<String>()
        dataEvents.forEach { event ->
            if (event.type != DataEvent.TYPE_CHANGED) return@forEach
            val path = event.dataItem.uri.path
            when {
                path == WearSnapshotStore.SNAPSHOT_PATH -> {
                    val json = DataMapItem.fromDataItem(event.dataItem)
                        .dataMap
                        .getString(WearSnapshotStore.KEY_PAYLOAD_JSON)
                    if (!json.isNullOrBlank()) {
                        WearSnapshotStore.saveJson(applicationContext, json)
                    }
                }

                path?.startsWith(WearWorkoutPayloadCodec.WORKOUT_ACK_PATH_PREFIX) == true -> {
                    val id = DataMapItem.fromDataItem(event.dataItem)
                        .dataMap
                        .getString(WearWorkoutPayloadCodec.KEY_SESSION_ID)
                        ?.takeIf { it.isNotBlank() }
                        ?: WearWorkoutPayloadCodec.extractSessionIdFromAckPath(path)
                    if (!id.isNullOrBlank()) {
                        ackIds.add(id)
                    }
                }
            }
        }
        if (ackIds.isNotEmpty()) {
            runBlocking {
                for (id in ackIds) {
                    PendingWorkoutQueue.markAcked(applicationContext, id)
                }
            }
        }
    }
}
