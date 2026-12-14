package app.rackmark.gym

import android.app.Activity
import android.content.Context
import com.getcapacitor.JSObject

/** Stub compilable cuando el `.aar` oficial del Samsung Health Data SDK no está presente en `android/app/libs/`. */
object SamsungHealthReader : SamsungHealthBridge {
    override fun isAvailable(context: Context): Boolean = false

    override fun hasChangesCheckpoint(context: Context): Boolean = false

    override fun lastSyncAt(context: Context): Long? = null

    override suspend fun hasAllPermissions(context: Context): Boolean = false

    override suspend fun requestPermissions(activity: Activity): Boolean = false

    override suspend fun readPayload(context: Context, days: Int, forceFull: Boolean): JSObject {
        throw IllegalStateException(
            "Samsung Health Data SDK requiere añadir samsung-health-data-api-*.aar en android/app/libs/.",
        )
    }
}
