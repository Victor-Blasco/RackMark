package app.rackmark.gym

import android.app.Activity
import android.content.Context
import com.getcapacitor.JSObject

/** Contrato común entre la implementación real de Samsung Health SDK y el stub sin `.aar`. */
interface SamsungHealthBridge {
    fun isAvailable(context: Context): Boolean
    fun hasChangesCheckpoint(context: Context): Boolean
    fun lastSyncAt(context: Context): Long?
    suspend fun hasAllPermissions(context: Context): Boolean
    suspend fun requestPermissions(activity: Activity): Boolean
    suspend fun readPayload(context: Context, days: Int, forceFull: Boolean = false): JSObject
}
