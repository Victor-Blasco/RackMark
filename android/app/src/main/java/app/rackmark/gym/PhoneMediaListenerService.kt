package app.rackmark.gym

import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService

/**
 * Servicio ligero de acceso a notificaciones que habilita `MediaSessionManager.getActiveSessions`
 * para reflejar y controlar la música real del teléfono desde el reloj durante el entreno.
 */
class PhoneMediaListenerService : NotificationListenerService() {
    companion object {
        fun componentName(context: Context): ComponentName =
            ComponentName(context, PhoneMediaListenerService::class.java)

        fun isEnabled(context: Context): Boolean {
            val flat = Settings.Secure.getString(
                context.contentResolver,
                "enabled_notification_listeners",
            ) ?: return false
            val target = componentName(context).flattenToString()
            val shortTarget = componentName(context).flattenToShortString()
            return flat.split(':').any { entry ->
                entry == target || entry == shortTarget
            }
        }
    }
}
