package app.rackmark.gym

import android.content.Context

/**
 * Constantes de rutas Data Layer y caché local ligero del último estado `En vivo`
 * recibido desde Wear OS (`/rackmark/live/watch/v1`).
 */
object WearLiveStateStore {
    const val PHONE_LIVE_PATH = "/rackmark/live/phone/v1"
    const val WATCH_LIVE_PATH = "/rackmark/live/watch/v1"
    const val LIVE_HR_PATH = "/rackmark/live/hr/v1"

    const val KEY_PAYLOAD_JSON = "payload_json"
    const val KEY_SESSION_ID = "session_id"
    const val KEY_REV = "rev"
    const val KEY_UPDATED_AT = "updated_at"
    const val KEY_STATUS = "status"

    private const val PREFS_NAME = "rackmark_wear_live"
    private const val KEY_WATCH_JSON = "watch_live_json"

    fun saveWatchLiveJson(context: Context, json: String) {
        if (json.isBlank()) return
        context.applicationContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_WATCH_JSON, json)
            .apply()
    }

    fun loadWatchLiveJson(context: Context): String? =
        context.applicationContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_WATCH_JSON, null)
            ?.takeIf { it.isNotBlank() }

    fun clearWatchLiveJson(context: Context) {
        context.applicationContext
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_WATCH_JSON)
            .apply()
    }
}
