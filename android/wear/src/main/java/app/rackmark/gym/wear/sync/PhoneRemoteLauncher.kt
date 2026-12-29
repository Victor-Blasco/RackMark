package app.rackmark.gym.wear.sync

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.wear.remote.interactions.RemoteActivityHelper
import com.google.android.gms.wearable.Wearable
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.tasks.await
import java.util.concurrent.Executor
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Abre el detalle de una sesión en el teléfono conectado mediante `rackmark://session/<sessionId>`. */
object PhoneRemoteLauncher {
    suspend fun openSessionOnPhone(context: Context, sessionId: String): Boolean {
        val appContext = context.applicationContext
        val nodes = runCatching {
            Wearable.getNodeClient(appContext).connectedNodes.await()
        }.getOrNull().orEmpty()
        val nodeId = nodes.firstOrNull()?.id ?: return false

        val intent = Intent(Intent.ACTION_VIEW)
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .setData(Uri.parse("rackmark://session/${Uri.encode(sessionId)}"))

        val executor: Executor = Dispatchers.IO.asExecutor()
        val helper = RemoteActivityHelper(appContext, executor)
        return runCatching {
            helper.startRemoteActivity(intent, nodeId).awaitVoid(executor)
            true
        }.getOrDefault(false)
    }

    private suspend fun ListenableFuture<Void>.awaitVoid(executor: Executor) {
        suspendCancellableCoroutine { cont ->
            cont.invokeOnCancellation { cancel(true) }
            addListener(
                {
                    try {
                        get()
                        cont.resume(Unit)
                    } catch (err: Throwable) {
                        cont.resumeWithException(err)
                    }
                },
                executor,
            )
        }
    }
}
