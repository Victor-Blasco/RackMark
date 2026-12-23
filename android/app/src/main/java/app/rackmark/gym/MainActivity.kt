package app.rackmark.gym

import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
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
        super.onCreate(savedInstanceState)
    }
}
