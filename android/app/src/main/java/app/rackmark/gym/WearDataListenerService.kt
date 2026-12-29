package app.rackmark.gym

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService

/**
 * Recibe sesiones finalizadas enviadas desde Wear OS (`/rackmark/workout/v1/<sessionId>`)
 * y las persiste de forma duradera aunque la app móvil no esté abierta.
 */
class WearDataListenerService : WearableListenerService() {
    override fun onDataChanged(dataEvents: DataEventBuffer) {
        dataEvents.forEach { event ->
            if (event.type != DataEvent.TYPE_CHANGED) return@forEach
            val path = event.dataItem.uri.path ?: return@forEach
            if (!path.startsWith(WearWorkoutInbox.WORKOUT_PATH_PREFIX)) return@forEach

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
