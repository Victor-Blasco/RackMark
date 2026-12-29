package app.rackmark.gym.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import app.rackmark.gym.wear.data.WearSnapshotStore
import app.rackmark.gym.wear.theme.PolarWearTheme
import app.rackmark.gym.wear.ui.RackMarkWearApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val syncScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        WearSnapshotStore.ensureLoaded(this)

        setContent {
            val snapshot by WearSnapshotStore.snapshot.collectAsState()
            val scope = rememberCoroutineScope()
            var refreshing by remember { mutableStateOf(false) }

            val retrySync: () -> Unit = {
                if (!refreshing) {
                    refreshing = true
                    scope.launch {
                        WearSnapshotStore.refreshFromDataLayer(applicationContext)
                        refreshing = false
                    }
                }
            }

            PolarWearTheme {
                RackMarkWearApp(
                    snapshot = snapshot,
                    refreshing = refreshing,
                    onRetrySync = retrySync,
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        syncScope.launch {
            WearSnapshotStore.refreshFromDataLayer(applicationContext)
        }
    }

    override fun onDestroy() {
        syncScope.cancel()
        super.onDestroy()
    }
}
