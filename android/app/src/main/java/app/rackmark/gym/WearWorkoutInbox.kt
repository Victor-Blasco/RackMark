package app.rackmark.gym

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Bandeja duradera en disco (`filesDir/wear_inbox/`) para sesiones enviadas desde el reloj
 * incluso cuando la WebView de Capacitor está cerrada.
 */
object WearWorkoutInbox {
    const val WORKOUT_PATH_PREFIX = "/rackmark/workout/v1/"
    private const val DIR_NAME = "wear_inbox"

    private fun inboxDir(context: Context): File =
        File(context.applicationContext.filesDir, DIR_NAME).apply { mkdirs() }

    /** Sanea un `sessionId` para usarlo de forma segura como nombre de archivo local. */
    fun safeFileName(sessionId: String): String =
        sessionId.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "session" }

    /** Extrae `sessionId` desde un path `/rackmark/workout/v1/<sessionId>`. */
    fun extractSessionIdFromPath(path: String?): String? {
        if (path == null || !path.startsWith(WORKOUT_PATH_PREFIX)) return null
        return path.removePrefix(WORKOUT_PATH_PREFIX).takeIf { it.isNotBlank() && !it.contains('/') }
    }

    /** Guarda atómicamente una sesión recibida en `dir`. */
    @Synchronized
    fun save(dir: File, sessionId: String, json: String) {
        if (sessionId.isBlank() || json.isBlank()) return
        dir.mkdirs()
        val name = safeFileName(sessionId)
        val tmp = File(dir, "$name.json.tmp")
        val target = File(dir, "$name.json")
        tmp.writeText(json, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.writeText(json, Charsets.UTF_8)
            tmp.delete()
        }
    }

    /** Lista todos los pares `(sessionId, json)` pendientes en `dir`. */
    @Synchronized
    fun listAll(dir: File): List<Pair<String, String>> {
        if (!dir.exists()) return emptyList()
        val files = dir.listFiles { f -> f.isFile && f.extension == "json" }.orEmpty()
        return files.sortedBy { it.lastModified() }.mapNotNull { file ->
            val text = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return@mapNotNull null
            val sessionId = runCatching {
                JSONObject(text).optString("sessionId").takeIf { it.isNotBlank() }
            }.getOrNull() ?: file.nameWithoutExtension
            sessionId to text
        }
    }

    /** Elimina de `dir` la sesión identificada por `sessionId`. */
    @Synchronized
    fun remove(dir: File, sessionId: String): Boolean {
        if (sessionId.isBlank() || !dir.exists()) return false
        val target = File(dir, "${safeFileName(sessionId)}.json")
        return target.exists() && target.delete()
    }

    /** Devuelve el número de sesiones pendientes almacenadas en `dir`. */
    @Synchronized
    fun count(dir: File): Int {
        if (!dir.exists()) return 0
        return dir.listFiles { f -> f.isFile && f.extension == "json" }?.size ?: 0
    }

    fun save(context: Context, sessionId: String, json: String) = save(inboxDir(context), sessionId, json)

    fun listAll(context: Context): List<Pair<String, String>> = listAll(inboxDir(context))

    fun remove(context: Context, sessionId: String): Boolean = remove(inboxDir(context), sessionId)

    fun count(context: Context): Int = count(inboxDir(context))
}
