package app.rackmark.gym

import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.lang.ref.WeakReference

/** Puente Capacitor para controlar la notificación persistente y alarma de descanso. */
@CapacitorPlugin(
    name = "RestTimer",
    permissions = [
        Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS]),
    ],
)
class RestTimerPlugin : Plugin() {

    override fun load() {
        instanceRef = WeakReference(this)
        flushPendingAction()
    }

    override fun handleOnDestroy() {
        instanceRef = null
    }

    @PluginMethod
    fun start(call: PluginCall) {
        val restUntilMs = call.getLong("restUntilMs") ?: 0L
        val exerciseName = call.getString("exerciseName") ?: "Descanso"
        val routineName = call.getString("routineName") ?: ""
        val accentColor = call.getString("accentColor") ?: RestTimerService.DEFAULT_ACCENT_HEX
        val nextSetText = call.getString("nextSetText") ?: ""
        val totalSec = call.getInt("totalSec") ?: 0
        val finishedText = call.getString("finishedText") ?: ""
        if (restUntilMs <= System.currentTimeMillis()) {
            RestTimerService.cancel(context)
            call.resolve()
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("notifications", call, "onNotificationPermResult")
            return
        }
        RestTimerService.start(
            context,
            restUntilMs,
            exerciseName,
            routineName,
            accentColor,
            nextSetText,
            totalSec,
            finishedText,
        )
        call.resolve()
    }

    @PermissionCallback
    private fun onNotificationPermResult(call: PluginCall) {
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            val restUntilMs = call.getLong("restUntilMs") ?: 0L
            val exerciseName = call.getString("exerciseName") ?: "Descanso"
            val routineName = call.getString("routineName") ?: ""
            val accentColor = call.getString("accentColor") ?: RestTimerService.DEFAULT_ACCENT_HEX
            val nextSetText = call.getString("nextSetText") ?: ""
            val totalSec = call.getInt("totalSec") ?: 0
            val finishedText = call.getString("finishedText") ?: ""
            if (restUntilMs > System.currentTimeMillis()) {
                RestTimerService.start(
                    context,
                    restUntilMs,
                    exerciseName,
                    routineName,
                    accentColor,
                    nextSetText,
                    totalSec,
                    finishedText,
                )
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun pause(call: PluginCall) {
        val remSec = call.getInt("remSec") ?: 0
        val exerciseName = call.getString("exerciseName") ?: "Descanso"
        val routineName = call.getString("routineName") ?: ""
        val accentColor = call.getString("accentColor") ?: RestTimerService.DEFAULT_ACCENT_HEX
        val nextSetText = call.getString("nextSetText") ?: ""
        val totalSec = call.getInt("totalSec") ?: 0
        val finishedText = call.getString("finishedText") ?: ""
        if (remSec <= 0) {
            RestTimerService.cancel(context)
        } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            getPermissionState("notifications") == PermissionState.GRANTED
        ) {
            RestTimerService.pause(
                context,
                remSec,
                exerciseName,
                routineName,
                accentColor,
                nextSetText,
                totalSec,
                finishedText,
            )
        }
        call.resolve()
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        RestTimerService.cancel(context)
        call.resolve()
    }

    @PluginMethod
    fun canScheduleExactAlarms(call: PluginCall) {
        val granted = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            true
        } else {
            context.getSystemService(AlarmManager::class.java)?.canScheduleExactAlarms() == true
        }
        call.resolve(JSObject().put("granted", granted))
    }

    private fun flushPendingAction() {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val type = prefs.getString(KEY_PENDING_TYPE, null) ?: return
        val deltaSec = prefs.getInt(KEY_PENDING_DELTA, 0)
        val untilMs = prefs.getLong(KEY_PENDING_UNTIL, 0L)
        val totalSec = prefs.getInt(KEY_PENDING_TOTAL, 0)
        val completed = prefs.getBoolean(KEY_PENDING_COMPLETED, false)
        prefs.edit().clear().apply()
        dispatchAction(type, deltaSec, untilMs, totalSec, completed)
    }

    private fun dispatchAction(
        type: String,
        deltaSec: Int,
        restUntilMs: Long = 0L,
        totalSec: Int = 0,
        completed: Boolean = false,
    ) {
        val data = JSObject().apply {
            put("type", type)
            if (type == "adjust") put("deltaSec", deltaSec)
            if (restUntilMs > 0L) put("restUntilMs", restUntilMs)
            if (totalSec > 0) put("totalSec", totalSec)
            if (completed) put("completed", true)
        }
        notifyListeners("restTimerAction", data, true)
    }

    companion object {
        private const val PREFS_NAME = "rackmark_rest_timer"
        private const val KEY_PENDING_TYPE = "pending_action_type"
        private const val KEY_PENDING_DELTA = "pending_delta_sec"
        private const val KEY_PENDING_UNTIL = "pending_until_ms"
        private const val KEY_PENDING_TOTAL = "pending_total_sec"
        private const val KEY_PENDING_COMPLETED = "pending_completed"

        @Volatile
        private var instanceRef: WeakReference<RestTimerPlugin>? = null

        fun emitAction(
            type: String,
            deltaSec: Int,
            restUntilMs: Long = 0L,
            totalSec: Int = 0,
            completed: Boolean = false,
            context: Context? = null,
        ) {
            val active = instanceRef?.get()
            if (active != null) {
                active.dispatchAction(type, deltaSec, restUntilMs, totalSec, completed)
                return
            }
            if (context != null) {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                    .putString(KEY_PENDING_TYPE, type)
                    .putInt(KEY_PENDING_DELTA, deltaSec)
                    .putLong(KEY_PENDING_UNTIL, restUntilMs)
                    .putInt(KEY_PENDING_TOTAL, totalSec)
                    .putBoolean(KEY_PENDING_COMPLETED, completed)
                    .apply()
            }
        }
    }
}
