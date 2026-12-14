package app.rackmark.gym

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.firebase.appcheck.FirebaseAppCheck

/** Plugin Capacitor que puentea Firebase App Check nativo (Play Integrity / Debug) al SDK JS. */
@CapacitorPlugin(name = "NativeAppCheck")
class AppCheckPlugin : Plugin() {

    @PluginMethod
    fun getToken(call: PluginCall) {
        val forceRefresh = call.getBoolean("forceRefresh") ?: false
        FirebaseAppCheck.getInstance()
            .getAppCheckToken(forceRefresh)
            .addOnSuccessListener { result ->
                call.resolve(
                    JSObject()
                        .put("token", result.token)
                        .put("expireTimeMillis", result.expireTimeMillis),
                )
            }
            .addOnFailureListener { err ->
                call.reject("No se pudo obtener el token de App Check: ${err.message}", err)
            }
    }
}
