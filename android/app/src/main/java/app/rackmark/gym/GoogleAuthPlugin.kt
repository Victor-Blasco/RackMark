package app.rackmark.gym

import android.content.MutableContextWrapper
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Plugin Capacitor para obtener el `idToken` de Google con Android Credential Manager. */
@CapacitorPlugin(name = "GoogleAuth")
class GoogleAuthPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val inFlight = AtomicBoolean(false)

    override fun handleOnDestroy() {
        inFlight.set(false)
        scope.cancel()
    }

    @PluginMethod
    fun signIn(call: PluginCall) {
        val serverClientId = call.getString("serverClientId")?.trim().orEmpty()
        if (serverClientId.isEmpty()) {
            call.reject("Falta serverClientId de Google para autenticar en Android.")
            return
        }
        if (!inFlight.compareAndSet(false, true)) {
            call.reject("Ya hay un inicio de sesión con Google en curso.")
            return
        }

        val authContext = MutableContextWrapper(activity)
        val credentialManager = CredentialManager.create(authContext)
        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(serverClientId)
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()

        scope.launch {
            try {
                val result = credentialManager.getCredential(
                    context = authContext,
                    request = request,
                )
                val cred = result.credential
                if (cred is CustomCredential &&
                    cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleCred = GoogleIdTokenCredential.createFrom(cred.data)
                    call.resolve(JSObject().put("idToken", googleCred.idToken))
                } else {
                    call.reject("Credencial devuelta no válida para Google Sign-In.")
                }
            } catch (_: GetCredentialCancellationException) {
                call.reject("Inicio de sesión cancelado.")
            } catch (_: NoCredentialException) {
                call.reject("No se encontró ninguna cuenta de Google disponible en el dispositivo.")
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                call.reject("Error al iniciar sesión con Google: ${err.message}", err)
            } finally {
                inFlight.set(false)
            }
        }
    }
}
