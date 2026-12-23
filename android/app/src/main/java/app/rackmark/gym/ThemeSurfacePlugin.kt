package app.rackmark.gym

import android.graphics.Color
import androidx.core.view.WindowCompat
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Sincroniza el color de fondo nativo del contenedor (`decorView` y `WebView`) con el tema
 * efectivo de la app sin sombrear el plugin oficial `SystemBars` de Capacitor.
 */
@CapacitorPlugin(name = "ThemeSurface")
class ThemeSurfacePlugin : Plugin() {

    @PluginMethod
    fun setBackground(call: PluginCall) {
        val hex = call.getString("color") ?: return call.resolve()
        val parsed = runCatching { Color.parseColor(hex) }.getOrNull() ?: return call.resolve()
        val isLight = call.getBoolean("light") ?: false
        val currentActivity = activity ?: return call.resolve()
        currentActivity.runOnUiThread {
            val window = currentActivity.window
            window.decorView.setBackgroundColor(parsed)
            bridge?.webView?.setBackgroundColor(parsed)
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            controller.isAppearanceLightStatusBars = isLight
            controller.isAppearanceLightNavigationBars = isLight
            call.resolve()
        }
    }
}
