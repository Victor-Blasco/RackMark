package app.rackmark.gym

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import java.nio.charset.StandardCharsets

/**
 * Recibe sesiones finalizadas enviadas desde Wear OS (`/rackmark/workout/v1/<sessionId>`),
 * estado en vivo del reloj (`/rackmark/live/watch/v1`), pulsos FC (`/rackmark/live/hr/v1`)
 * y comandos de control multimedia (`/rackmark/media/cmd/v1`).
 */
class WearDataListenerService : WearableListenerService() {
    override fun onMessageReceived(messageEvent: MessageEvent) {
        val payload = String(messageEvent.data, StandardCharsets.UTF_8)
        when (messageEvent.path) {
            WearMediaProtocol.MEDIA_CMD_PATH ->
                PhoneMediaController.handleCommand(applicationContext, messageEvent.sourceNodeId, payload)
            WearLiveStateStore.LIVE_HR_PATH ->
                WearSyncPlugin.notifyLiveHrPulse(payload)
        }
    }

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        dataEvents.forEach { event ->
            if (event.type != DataEvent.TYPE_CHANGED) return@forEach
            val path = event.dataItem.uri.path ?: return@forEach
            when {
                path == WearLiveStateStore.WATCH_LIVE_PATH -> {
                    val json = DataMapItem.fromDataItem(event.dataItem).dataMap
                        .getString(WearLiveStateStore.KEY_PAYLOAD_JSON)
                    if (!json.isNullOrBlank()) {
                        WearLiveStateStore.saveWatchLiveJson(applicationContext, json)
                        WearSyncPlugin.notifyLiveStateChanged(json)
                    }
                }

                path.startsWith(WearWorkoutInbox.WORKOUT_PATH_PREFIX) -> {
                    val dataMap = DataMapItem.fromDataItem(event.dataItem).dataMap
                    val json = dataMap.getString(WearSyncPlugin.KEY_PAYLOAD_JSON)
                    val sessionId = dataMap.getString(WearSyncPlugin.KEY_SESSION_ID)
                        ?.takeIf { it.isNotBlank() }
                        ?: WearWorkoutInbox.extractSessionIdFromPath(path)

                    if (!sessionId.isNullOrBlank() && !json.isNullOrBlank()) {
                        WearWorkoutInbox.save(applicationContext, sessionId, json)
                        WearSyncPlugin.notifyWorkoutReceived(sessionId)
                    }
                }
            }
        }
    }
}
