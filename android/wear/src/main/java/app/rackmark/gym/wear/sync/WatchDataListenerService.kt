package app.rackmark.gym.wear.sync

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService
import app.rackmark.gym.wear.data.WearSnapshotStore

/** Recibe en segundo plano las actualizaciones de `/rackmark/snapshot/v1` enviadas por el teléfono. */
class WatchDataListenerService : WearableListenerService() {
    override fun onDataChanged(dataEvents: DataEventBuffer) {
        dataEvents.forEach { event ->
            if (event.type == DataEvent.TYPE_CHANGED && event.dataItem.uri.path == WearSnapshotStore.SNAPSHOT_PATH) {
                val json = DataMapItem.fromDataItem(event.dataItem)
                    .dataMap
                    .getString(WearSnapshotStore.KEY_PAYLOAD_JSON)
                if (!json.isNullOrBlank()) {
                    WearSnapshotStore.saveJson(applicationContext, json)
                }
            }
        }
    }
}
