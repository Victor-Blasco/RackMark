package app.rackmark.gym.wear.live

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

/** Utilidades de permisos en tiempo de ejecución para FC y servicio foreground en Wear OS 5–7. */
object WearPermissions {
    private const val READ_HEART_RATE_PERMISSION = "android.permission.health.READ_HEART_RATE"

    fun requiredLivePermissions(): Array<String> = buildList {
        add(Manifest.permission.ACTIVITY_RECOGNITION)
        if (Build.VERSION.SDK_INT >= 36) {
            add(READ_HEART_RATE_PERMISSION)
        } else {
            add(Manifest.permission.BODY_SENSORS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            add(Manifest.permission.POST_NOTIFICATIONS)
        }
    }.toTypedArray()

    fun hasHeartRatePermission(context: Context): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= 36) {
            READ_HEART_RATE_PERMISSION
        } else {
            Manifest.permission.BODY_SENSORS
        }
        return ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
    }

    fun hasActivityRecognitionPermission(context: Context): Boolean =
        ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACTIVITY_RECOGNITION,
        ) == PackageManager.PERMISSION_GRANTED

    /** Indica si se puede arrancar `FOREGROUND_SERVICE_TYPE_HEALTH` sin `SecurityException`. */
    fun hasHealthForegroundPermission(context: Context): Boolean =
        hasHeartRatePermission(context) || hasActivityRecognitionPermission(context)
}
