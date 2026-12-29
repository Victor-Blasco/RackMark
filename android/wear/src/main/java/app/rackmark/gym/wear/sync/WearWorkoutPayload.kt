package app.rackmark.gym.wear.sync

import app.rackmark.gym.wear.live.LiveSessionState
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.roundToInt

/** Estado de sincronización de una sesión terminada en el reloj hacia el teléfono. */
enum class WorkoutSyncStatus {
    NONE,
    PENDING,
    SYNCING,
    SYNCED,
}

/**
 * Serializador puro de sesiones finalizadas al contrato `WearWorkoutPayloadV1`
 * consumido por el teléfono (`/rackmark/workout/v1/<sessionId>`).
 */
object WearWorkoutPayloadCodec {
    const val SCHEMA_VERSION = 1
    const val WORKOUT_PATH_PREFIX = "/rackmark/workout/v1/"
    const val WORKOUT_ACK_PATH_PREFIX = "/rackmark/workout_ack/v1/"
    const val KEY_PAYLOAD_JSON = "payload_json"
    const val KEY_SESSION_ID = "session_id"
    const val KEY_FINISHED_AT = "finished_at"
    const val KEY_ACKED_AT = "acked_at"

    /**
     * Convierte una sesión en JSON `WearWorkoutPayloadV1`.
     * Devuelve `null` si no hay ninguna serie completada con repeticiones positivas.
     */
    fun fromSession(state: LiveSessionState, finishedAtMs: Long): String? {
        val doneExercises = state.exercises.filter { ex -> ex.sets.any { it.done && it.r > 0 } }
        if (doneExercises.isEmpty()) return null

        val durationSec = state.elapsedSec(finishedAtMs)
        val totalDurMin = max(0.5, durationSec / 60.0)
        val totalDoneSets = doneExercises.sumOf { ex -> ex.sets.count { it.done && it.r > 0 } }.coerceAtLeast(1)

        val exercisesArr = JSONArray()
        doneExercises.forEachIndexed { idx, ex ->
            val validSets = ex.sets.filter { it.done && it.r > 0 }
            val exDurMin = max(0.5, ((totalDurMin * validSets.size / totalDoneSets) * 10.0).roundToInt() / 10.0)
            val ts = ex.startedAtMs ?: (state.startedAtMs + idx * 1000L)

            val setsArr = JSONArray()
            validSets.forEach { s ->
                val setObj = JSONObject().apply {
                    put("w", s.w)
                    put("r", s.r)
                    if (s.rL != null && s.rR != null) {
                        put("rL", s.rL)
                        put("rR", s.rR)
                    }
                    put("done", true)
                    if (s.restSec != null && s.restSec >= 0) put("restSec", s.restSec)
                    if (s.rir != null) put("rir", s.rir)
                    put("kind", s.kind.code)
                }
                setsArr.put(setObj)
            }

            val exObj = JSONObject().apply {
                put("name", ex.name)
                put("ts", ts)
                put("durMin", exDurMin)
                if (ex.note.isNotBlank()) put("note", ex.note)
                put("sets", setsArr)
            }
            exercisesArr.put(exObj)
        }

        val root = JSONObject().apply {
            put("schemaVersion", SCHEMA_VERSION)
            put("sessionId", state.sessionId)
            put("date", state.date)
            put("day", state.day)
            put("startedAtMs", state.startedAtMs)
            put("finishedAtMs", finishedAtMs)
            put("durationSec", durationSec)
            state.hr.avgBpm?.let { put("avgHr", it) }
            state.hr.maxBpm?.let { put("maxHr", it) }
            state.hr.minBpm?.let { put("minHr", it) }
            put("exercises", exercisesArr)
        }
        return root.toString()
    }

    /** Extrae `sessionId` desde un path `/rackmark/workout_ack/v1/<sessionId>`. */
    fun extractSessionIdFromAckPath(path: String?): String? {
        if (path == null || !path.startsWith(WORKOUT_ACK_PATH_PREFIX)) return null
        return path.removePrefix(WORKOUT_ACK_PATH_PREFIX).takeIf { it.isNotBlank() && !it.contains('/') }
    }

    /** Sanea un `sessionId` para usarlo de forma segura como nombre de archivo local. */
    fun safeFileName(sessionId: String): String =
        sessionId.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "session" }
}
