package app.rackmark.gym

import android.Manifest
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
        notifyListeners("restTimerAction", data)
    }

    companion object {
        @Volatile
        private var instanceRef: WeakReference<RestTimerPlugin>? = null

        fun emitAction(
            type: String,
            deltaSec: Int,
            restUntilMs: Long = 0L,
            totalSec: Int = 0,
            completed: Boolean = false,
        ) {
            instanceRef?.get()?.dispatchAction(type, deltaSec, restUntilMs, totalSec, completed)
        }
    }
}
