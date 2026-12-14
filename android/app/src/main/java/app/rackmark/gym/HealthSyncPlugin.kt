package app.rackmark.gym

import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.PermissionController
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext

/**
 * Plugin Capacitor unificado para sincronizar datos de salud desde Android Health Connect
 * (y conector para Samsung Health Data SDK en modo solo lectura).
 */
@CapacitorPlugin(name = "HealthSync")
class HealthSyncPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val syncMutex = Mutex()
    private var permLauncher: ActivityResultLauncher<Set<String>>? = null

    @Volatile
    private var pendingPermCall: PluginCall? = null

    override fun load() {
        permLauncher = activity.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract(),
        ) { granted ->
            val call = pendingPermCall
            pendingPermCall = null
            if (call != null) {
                val ok = granted.containsAll(HealthConnectReader.READ_PERMISSIONS)
                call.resolve(JSObject().put("granted", ok))
            }
        }
    }

    override fun handleOnDestroy() {
        pendingPermCall = null
        scope.cancel()
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        scope.launch {
            try {
                val avail = HealthConnectReader.availability(context)
                val samsungAvailable = HealthConnectReader.isSamsungHealthSdkPresent(context) &&
                    SamsungHealthReader.isAvailable(context)
                val grantedList = JSArray()
                if (avail.available && HealthConnectReader.hasAllPermissions(context)) {
                    grantedList.put("health_connect")
                }
                if (samsungAvailable && runCatching { SamsungHealthReader.hasAllPermissions(context) }.getOrDefault(false)) {
                    grantedList.put("samsung_sdk")
                }
                val res = JSObject()
                    .put("healthConnectAvailable", avail.available)
                    .put("healthConnectUpdateRequired", avail.updateRequired)
                    .put("samsungSdkAvailable", samsungAvailable)
                    .put("hasChangesToken", HealthConnectReader.hasChangesToken(context))
                    .put("hasSamsungChangesToken", SamsungHealthReader.hasChangesCheckpoint(context))
                    .put("grantedSources", grantedList)
                HealthConnectReader.lastSyncAt(context)?.let { res.put("lastHealthSyncAt", it) }
                SamsungHealthReader.lastSyncAt(context)?.let { res.put("lastSamsungSyncAt", it) }
                call.resolve(res)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.reject("Error comprobando estado de salud: ${err.message}", err)
            }
        }
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        val source = call.getString("source") ?: "health_connect"
        if (source == "samsung_sdk") {
            scope.launch {
                try {
                    if (!SamsungHealthReader.isAvailable(context)) {
                        call.resolve(JSObject().put("granted", false))
                        return@launch
                    }
                    val granted = withContext(Dispatchers.Main) {
                        if (activity.isFinishing || activity.isDestroyed) {
                            false
                        } else {
                            SamsungHealthReader.requestPermissions(activity)
                        }
                    }
                    call.resolve(JSObject().put("granted", granted))
                } catch (err: Exception) {
                    if (err is CancellationException) throw err
                    call.reject("Error solicitando permisos en Samsung Health: ${err.message}", err)
                }
            }
            return
        }
        val avail = HealthConnectReader.availability(context)
        if (!avail.available) {
            call.resolve(JSObject().put("granted", false))
            return
        }
        scope.launch {
            try {
                if (HealthConnectReader.hasAllPermissions(context)) {
                    call.resolve(JSObject().put("granted", true))
                    return@launch
                }
                val launcher = permLauncher
                if (launcher == null || activity.isFinishing || activity.isDestroyed) {
                    call.reject("No se pudo inicializar el diálogo de permisos de Health Connect.")
                    return@launch
                }
                withContext(Dispatchers.Main) {
                    if (pendingPermCall != null) {
                        call.reject("Ya hay una solicitud de permisos de Health Connect en curso.")
                        return@withContext
                    }
                    if (activity.isFinishing || activity.isDestroyed) {
                        call.reject("La pantalla no está activa para solicitar permisos.")
                        return@withContext
                    }
                    pendingPermCall = call
                    launcher.launch(HealthConnectReader.READ_PERMISSIONS)
                }
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                pendingPermCall = null
                call.reject("Error solicitando permisos en Health Connect: ${err.message}", err)
            }
        }
    }

    @PluginMethod
    fun sync(call: PluginCall) {
        val source = call.getString("source") ?: "health_connect"
        val days = call.getInt("days") ?: 30
        val full = call.getBoolean("full") ?: false
        scope.launch {
            if (!syncMutex.tryLock()) {
                call.reject("Ya hay una sincronización de salud en curso.")
                return@launch
            }
            try {
                if (source == "samsung_sdk") {
                    if (!SamsungHealthReader.hasAllPermissions(context)) {
                        call.reject("Faltan permisos de lectura en Samsung Health.")
                        return@launch
                    }
                    val payload = SamsungHealthReader.readPayload(context, days, full)
                    call.resolve(payload)
                    return@launch
                }
                if (!HealthConnectReader.hasAllPermissions(context)) {
                    call.reject("Faltan permisos de lectura en Health Connect.")
                    return@launch
                }
                val payload = HealthConnectReader.readPayload(context, days, full)
                call.resolve(payload)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                val label = if (source == "samsung_sdk") "Samsung Health" else "Health Connect"
                call.reject("Error leyendo $label: ${err.message}", err)
            } finally {
                syncMutex.unlock()
            }
        }
    }
}
