package app.rackmark.gym

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        AppCheckInstaller.install(applicationContext)
        registerPlugin(RestTimerPlugin::class.java)
        registerPlugin(HealthSyncPlugin::class.java)
        registerPlugin(GoogleAuthPlugin::class.java)
        registerPlugin(AppCheckPlugin::class.java)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
    }
}
