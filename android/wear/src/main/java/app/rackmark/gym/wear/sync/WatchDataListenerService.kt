package app.rackmark.gym.wear.sync

import app.rackmark.gym.wear.data.WearSnapshotStore
import app.rackmark.gym.wear.media.WearMediaController
import app.rackmark.gym.wear.media.WearMediaStateCodec
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking
import java.nio.charset.StandardCharsets

/**
 * Recibe en segundo plano actualizaciones del snapshot (`/rackmark/snapshot/v1`),
 * estado en vivo del teléfono (`/rackmark/live/phone/v1`),
 * confirmaciones ACK (`/rackmark/workout_ack/v1/<sessionId>`) y estado multimedia (`/rackmark/media/state/v1`).
 */
class WatchDataListenerService : WearableListenerService() {
    override fun onMessageReceived(messageEvent: MessageEvent) {
        if (messageEvent.path == WearMediaStateCodec.MEDIA_STATE_PATH) {
            val json = String(messageEvent.data, StandardCharsets.UTF_8)
            WearMediaController.onRemoteStateReceived(json)
        }
    }

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        val ackIds = mutableListOf<String>()
        dataEvents.forEach { event ->
            val path = event.dataItem.uri.path
            if (event.type == DataEvent.TYPE_DELETED) {
                if (path == WearLiveSyncCodec.PHONE_LIVE_PATH) {
                    WearLiveSyncBridge.onRemotePhoneDeleted(applicationContext)
                }
                return@forEach
            }
            if (event.type != DataEvent.TYPE_CHANGED) return@forEach
            when {
                path == WearSnapshotStore.SNAPSHOT_PATH -> {
                    val json = DataMapItem.fromDataItem(event.dataItem)
                        .dataMap
                        .getString(WearSnapshotStore.KEY_PAYLOAD_JSON)
                    if (!json.isNullOrBlank()) {
                        WearSnapshotStore.saveJson(applicationContext, json)
                    }
                }

                path == WearLiveSyncCodec.PHONE_LIVE_PATH -> {
                    val json = DataMapItem.fromDataItem(event.dataItem)
                        .dataMap
                        .getString(WearLiveSyncCodec.KEY_PAYLOAD_JSON)
                    if (!json.isNullOrBlank()) {
                        WearLiveSyncBridge.onRemotePhoneStateReceived(applicationContext, json)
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
