package app.rackmark.gym.wear.live

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File

/** Almacén local crash-safe de la sesión `En vivo` (escritura atómica `.tmp` → rename). */
object ActiveSessionStore {
    private const val FILE_NAME = "active_session.json"
    private const val TMP_NAME = "active_session.json.tmp"

    private val lock = Any()
    @Volatile
    private var loaded = false

    private val _session = MutableStateFlow<LiveSessionState?>(null)
    val session: StateFlow<LiveSessionState?> = _session.asStateFlow()

    fun ensureLoaded(context: Context) {
        if (loaded) return
        synchronized(lock) {
            if (loaded) return
            val file = File(context.applicationContext.filesDir, FILE_NAME)
            if (file.exists()) {
                val decoded = runCatching { ActiveSessionCodec.decode(file.readText(Charsets.UTF_8)) }.getOrNull()
                _session.value = decoded
            }
            loaded = true
        }
    }

    fun start(context: Context, state: LiveSessionState) {
        synchronized(lock) {
            loaded = true
            _session.value = state
            writeAtomic(context, state)
        }
    }

    fun update(context: Context, transform: (LiveSessionState) -> LiveSessionState): LiveSessionState? {
        synchronized(lock) {
            val current = _session.value ?: return null
            val transformed = transform(current)
            if (transformed !== current) {
                val now = System.currentTimeMillis()
                val next = transformed.copy(
                    rev = maxOf(current.rev, transformed.rev) + 1L,
                    updatedAtMs = maxOf(current.updatedAtMs, transformed.updatedAtMs, now),
                )
                _session.value = next
                writeAtomic(context, next)
                return next
            }
            return current
        }
    }

    /** Reemplaza la sesión desde un estado remoto ya validado sin incrementar `rev` ni generar eco. */
    fun replaceFromRemote(context: Context, state: LiveSessionState) {
        synchronized(lock) {
            loaded = true
            _session.value = state
            writeAtomic(context, state)
        }
    }

    /** Actualiza telemetría FC en memoria sin escribir flash en cada latido. */
    fun recordHeartRate(bpm: Int) {
        synchronized(lock) {
            val current = _session.value ?: return
            val next = LiveWorkoutEngine.recordHeartRate(current, bpm)
            if (next !== current) {
                _session.value = next
            }
        }
    }

    fun clear(context: Context) {
        synchronized(lock) {
            loaded = true
            _session.value = null
            val appCtx = context.applicationContext
            runCatching { File(appCtx.filesDir, FILE_NAME).delete() }
            runCatching { File(appCtx.filesDir, TMP_NAME).delete() }
        }
    }

    private fun writeAtomic(context: Context, state: LiveSessionState) {
        runCatching {
            val dir = context.applicationContext.filesDir
            val tmp = File(dir, TMP_NAME)
            val target = File(dir, FILE_NAME)
            tmp.writeText(ActiveSessionCodec.encode(state), Charsets.UTF_8)
            if (!tmp.renameTo(target)) {
                tmp.copyTo(target, overwrite = true)
                tmp.delete()
            }
        }
    }
}
