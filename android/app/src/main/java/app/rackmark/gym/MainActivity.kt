package app.rackmark.gym

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    private lateinit var backCallback: OnBackPressedCallback

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        AppCheckInstaller.install(applicationContext)
        registerPlugin(RestTimerPlugin::class.java)
        registerPlugin(HealthSyncPlugin::class.java)
        registerPlugin(GoogleAuthPlugin::class.java)
        registerPlugin(AppCheckPlugin::class.java)
        registerPlugin(ThemeSurfacePlugin::class.java)
        registerPlugin(WearSyncPlugin::class.java)
        super.onCreate(savedInstanceState)
        handleDeepLinkIntent(intent)

        backCallback = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val webView = bridge?.webView
                if (webView == null) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    return
                }
                webView.evaluateJavascript("(window.__rackmarkHandleBack ? window.__rackmarkHandleBack() : false)") { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        }
        onBackPressedDispatcher.addCallback(this, backCallback)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLinkIntent(intent)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val data = intent.data ?: return
        if (data.scheme == "rackmark" && data.host == "session") {
            val sessionId = data.lastPathSegment?.takeIf { it.isNotBlank() } ?: return
            WearSyncPlugin.emitOpenSession(sessionId)
        }
    }

    override fun onResume() {
        super.onResume()
        if (::backCallback.isInitialized) {
            backCallback.isEnabled = true
        }
    }
}
