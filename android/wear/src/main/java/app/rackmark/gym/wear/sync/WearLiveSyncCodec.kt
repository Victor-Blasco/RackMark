package app.rackmark.gym.wear.sync

import androidx.compose.runtime.Immutable
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.live.HeartRateTelemetry
import app.rackmark.gym.wear.live.LiveExercise
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveSet
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import app.rackmark.gym.wear.live.RestState
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.theme.PolarFormat
import org.json.JSONArray
import org.json.JSONObject

@Immutable
data class RemoteLiveSet(
    val w: Double,
    val r: Int,
    val rL: Int? = null,
    val rR: Int? = null,
    val done: Boolean = false,
    val restSec: Int? = null,
    val rir: Int? = null,
    val kind: SetKind = SetKind.STANDARD,
)

@Immutable
data class RemoteLiveExercise(
    val name: String,
    val note: String = "",
    val supersetId: String? = null,
    val restSec: Int? = null,
    val startedAtMs: Long? = null,
    val sets: List<RemoteLiveSet> = emptyList(),
)

@Immutable
data class RemotePhoneLive(
    val sessionId: String,
    val origin: String,
    val status: String,
    val rev: Long,
    val updatedAtMs: Long,
    val date: String,
    val day: String,
    val startedAtMs: Long,
    val pausedAtMs: Long? = null,
    val totalPausedMs: Long = 0L,
    val curExIdx: Int = 0,
    val curSetIdx: Int = 0,
    val targetRestSec: Int = LiveWorkoutEngine.DEFAULT_REST_SEC,
    val rest: RestState? = null,
    val hr: HeartRateTelemetry = HeartRateTelemetry(),
    val exercises: List<RemoteLiveExercise> = emptyList(),
    val rawJson: String = "",
) {
    val doneSetsCount: Int get() = exercises.sumOf { ex -> ex.sets.count { it.done } }
    val totalSetsCount: Int get() = exercises.sumOf { it.sets.size }
    val isActive: Boolean get() = status == WearLiveSyncCodec.STATUS_ACTIVE
}

sealed interface WatchLiveSyncAction {
    data class Ignore(val clearOffer: Boolean) : WatchLiveSyncAction
    data class OfferHandoff(val remote: RemotePhoneLive) : WatchLiveSyncAction
    data class ApplyUpdate(val nextState: LiveSessionState) : WatchLiveSyncAction
    data class CloseLocal(val reason: String, val sessionId: String) : WatchLiveSyncAction
    data class Conflict(val remote: RemotePhoneLive) : WatchLiveSyncAction
}

/**
 * Codec JSON puro compatible con `WearLiveStateV1` (móvil <-> reloj) y `WearLiveHrPulseV1`.
 */
object WearLiveSyncCodec {
    const val SCHEMA_VERSION = 1
    const val PHONE_LIVE_PATH = "/rackmark/live/phone/v1"
    const val WATCH_LIVE_PATH = "/rackmark/live/watch/v1"
    const val LIVE_HR_PATH = "/rackmark/live/hr/v1"

    const val KEY_PAYLOAD_JSON = "payload_json"
    const val KEY_SESSION_ID = "session_id"
    const val KEY_REV = "rev"
    const val KEY_UPDATED_AT = "updated_at"
    const val KEY_STATUS = "status"

    const val STATUS_ACTIVE = "active"
    const val STATUS_FINISHED = "finished"
    const val STATUS_DISCARDED = "discarded"
    const val REMOTE_MAX_AGE_MS = 3L * 60L * 60L * 1000L

    fun encode(state: LiveSessionState, status: String = STATUS_ACTIVE, nowMs: Long = System.currentTimeMillis()): String {
        val updatedAtMs = maxOf(state.updatedAtMs, state.startedAtMs, nowMs)
        val root = JSONObject().apply {
            put("schemaVersion", SCHEMA_VERSION)
            put("sessionId", state.sessionId)
            put("origin", "watch")
            put("status", status)
            put("rev", state.rev.coerceAtLeast(1L))
            put("updatedAtMs", updatedAtMs)
            put("date", state.date)
            put("day", state.day)
            put("startedAtMs", state.startedAtMs)
            state.pausedAtMs?.let { put("pausedAtMs", it) }
            put("totalPausedMs", state.totalPausedMs.coerceAtLeast(0L))
            put("curExIdx", state.curExIdx.coerceAtLeast(0))
            put("curSetIdx", state.curSetIdx.coerceAtLeast(0))
            put("targetRestSec", (state.currentExercise?.targetRestSec ?: LiveWorkoutEngine.DEFAULT_REST_SEC).coerceAtLeast(15))
        }

        state.rest?.let { r ->
            val restObj = JSONObject()
                .put("totalSec", r.totalSec.coerceAtLeast(15))
                .put("startedAtMs", r.startedAtMs)
                .put("untilMs", r.untilMs)
                .put("exIdx", r.exIdx.coerceAtLeast(0))
                .put("setIdx", r.setIdx.coerceAtLeast(0))
            r.pausedRemainingSec?.let { if (it > 0) restObj.put("pausedRemainingSec", it) }
            root.put("rest", restObj)
        }

        encodeHr(state.hr)?.let { root.put("hr", it) }

        val exArr = JSONArray()
        if (status == STATUS_ACTIVE) {
            for (ex in state.exercises) {
                val exObj = JSONObject().put("name", ex.name)
                if (ex.note.isNotBlank()) exObj.put("note", ex.note.take(200))
                ex.supersetId?.takeIf { it.isNotBlank() }?.let { exObj.put("supersetId", it) }
                exObj.put("restSec", ex.targetRestSec.coerceAtLeast(15))
                ex.startedAtMs?.let { exObj.put("startedAtMs", it) }

                val setsArr = JSONArray()
                for (s in ex.sets) {
                    val sObj = JSONObject()
                        .put("w", s.w.coerceAtLeast(0.0))
                        .put("r", s.r.coerceAtLeast(0))
                        .put("done", s.done)
                        .put("kind", s.kind.code)
                    if (s.rL != null && s.rR != null) {
                        sObj.put("rL", s.rL.coerceAtLeast(0))
                        sObj.put("rR", s.rR.coerceAtLeast(0))
                    }
                    s.restSec?.let { if (it >= 0) sObj.put("restSec", it) }
                    s.rir?.let { sObj.put("rir", it.coerceIn(0, 10)) }
                    setsArr.put(sObj)
                }
                exObj.put("sets", setsArr)
                exArr.put(exObj)
            }
        }
        root.put("exercises", exArr)
        return root.toString()
    }

    fun encodeTerminal(sessionId: String, rev: Long, status: String, nowMs: Long = System.currentTimeMillis()): String {
        return JSONObject().apply {
            put("schemaVersion", SCHEMA_VERSION)
            put("sessionId", sessionId)
            put("origin", "watch")
            put("status", status)
            put("rev", rev.coerceAtLeast(1L))
            put("updatedAtMs", nowMs)
            put("date", "")
            put("day", "Libre")
            put("startedAtMs", nowMs)
            put("curExIdx", 0)
            put("curSetIdx", 0)
            put("targetRestSec", LiveWorkoutEngine.DEFAULT_REST_SEC)
            put("exercises", JSONArray())
        }.toString()
    }

    fun encodeHrPulse(state: LiveSessionState): String? =
        encodeHr(state.hr)?.put("sessionId", state.sessionId)?.toString()

    fun decode(json: String?): RemotePhoneLive? {
        if (json.isNullOrBlank()) return null
        return runCatching {
            val root = JSONObject(json)
            if (root.optInt("schemaVersion", -1) != SCHEMA_VERSION) return null
            val sessionId = root.optString("sessionId").takeIf { it.isNotBlank() } ?: return null
            val origin = root.optString("origin").takeIf { it == "phone" || it == "watch" } ?: return null
            val status = root.optString("status").takeIf {
                it == STATUS_ACTIVE || it == STATUS_FINISHED || it == STATUS_DISCARDED
            } ?: return null
            val updatedAtMs = root.optLong("updatedAtMs", 0L)
            if (updatedAtMs <= 0L) return null
            val rev = root.optLong("rev", 0L).coerceAtLeast(0L)
            val date = root.optString("date")
            if (status == STATUS_ACTIVE && date.isBlank()) return null
            val day = root.optString("day").ifBlank { "Libre" }
            val startedAtMs = root.optLong("startedAtMs", updatedAtMs).takeIf { it > 0L } ?: updatedAtMs

            val exercisesArr = root.optJSONArray("exercises") ?: JSONArray()
            val exercises = buildList {
                for (i in 0 until exercisesArr.length()) {
                    val exObj = exercisesArr.optJSONObject(i) ?: continue
                    val name = exObj.optString("name").trim()
                    if (name.isBlank()) continue
                    val setsArr = exObj.optJSONArray("sets") ?: JSONArray()
                    val sets = buildList {
                        for (j in 0 until setsArr.length()) {
                            val sObj = setsArr.optJSONObject(j) ?: continue
                            val w = sObj.optDouble("w", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it }
                            val r = sObj.optInt("r", 0).coerceAtLeast(0)
                            val rL = if (sObj.has("rL") && !sObj.isNull("rL")) sObj.optInt("rL").coerceAtLeast(0) else null
                            val rR = if (sObj.has("rR") && !sObj.isNull("rR")) sObj.optInt("rR").coerceAtLeast(0) else null
                            add(
                                RemoteLiveSet(
                                    w = w,
                                    r = r,
                                    rL = if (rL != null && rR != null) rL else null,
                                    rR = if (rL != null && rR != null) rR else null,
                                    done = sObj.optBoolean("done", false),
                                    restSec = if (sObj.has("restSec") && !sObj.isNull("restSec")) sObj.optInt("restSec").coerceAtLeast(0) else null,
                                    rir = if (sObj.has("rir") && !sObj.isNull("rir")) sObj.optInt("rir").coerceIn(0, 10) else null,
                                    kind = SetKind.fromCode(if (sObj.has("kind") && !sObj.isNull("kind")) sObj.optString("kind") else "S"),
                                ),
                            )
                        }
                    }
                    add(
                        RemoteLiveExercise(
                            name = name,
                            note = exObj.optString("note").take(200),
                            supersetId = exObj.optString("supersetId").takeIf { it.isNotBlank() && it != "null" },
                            restSec = if (exObj.has("restSec") && !exObj.isNull("restSec")) exObj.optInt("restSec").coerceAtLeast(15) else null,
                            startedAtMs = if (exObj.has("startedAtMs") && !exObj.isNull("startedAtMs")) exObj.optLong("startedAtMs").takeIf { it > 0L } else null,
                            sets = sets,
                        ),
                    )
                }
            }

            val rest = root.optJSONObject("rest")?.let { r ->
                val untilMs = r.optLong("untilMs", 0L)
                val totalSec = r.optInt("totalSec", 0)
                if (untilMs > 0L && totalSec > 0) {
                    RestState(
                        totalSec = totalSec.coerceAtLeast(15),
                        startedAtMs = r.optLong("startedAtMs", updatedAtMs).takeIf { it > 0L } ?: updatedAtMs,
                        untilMs = untilMs,
                        exIdx = r.optInt("exIdx", 0).coerceAtLeast(0),
                        setIdx = r.optInt("setIdx", 0).coerceAtLeast(0),
                        pausedRemainingSec = if (r.has("pausedRemainingSec") && !r.isNull("pausedRemainingSec")) {
                            r.optInt("pausedRemainingSec").takeIf { it > 0 }
                        } else {
                            null
                        },
                    )
                } else {
                    null
                }
            }

            val hr = root.optJSONObject("hr")?.let { h ->
                HeartRateTelemetry(
                    currentBpm = if (h.has("currentBpm") && !h.isNull("currentBpm")) h.optInt("currentBpm").takeIf { it > 0 } else null,
                    avgBpm = if (h.has("avgBpm") && !h.isNull("avgBpm")) h.optInt("avgBpm").takeIf { it > 0 } else null,
                    maxBpm = if (h.has("maxBpm") && !h.isNull("maxBpm")) h.optInt("maxBpm").takeIf { it > 0 } else null,
                    minBpm = if (h.has("minBpm") && !h.isNull("minBpm")) h.optInt("minBpm").takeIf { it > 0 } else null,
                )
            } ?: HeartRateTelemetry()

            RemotePhoneLive(
                sessionId = sessionId,
                origin = origin,
                status = status,
                rev = rev,
                updatedAtMs = updatedAtMs,
                date = date,
                day = day,
                startedAtMs = startedAtMs,
                pausedAtMs = if (root.has("pausedAtMs") && !root.isNull("pausedAtMs")) root.optLong("pausedAtMs").takeIf { it > 0L } else null,
                totalPausedMs = root.optLong("totalPausedMs", 0L).coerceAtLeast(0L),
                curExIdx = root.optInt("curExIdx", 0).coerceAtLeast(0),
                curSetIdx = root.optInt("curSetIdx", 0).coerceAtLeast(0),
                targetRestSec = root.optInt("targetRestSec", LiveWorkoutEngine.DEFAULT_REST_SEC).coerceAtLeast(15),
                rest = rest,
                hr = hr,
                exercises = exercises,
                rawJson = json,
            )
        }.getOrNull()
    }

    /**
     * Convierte un `RemotePhoneLive` en `LiveSessionState`, enriqueciendo metadatos desde el
     * snapshot local / estado previo y preservando siempre la telemetría FC local del reloj.
     */
    fun toLiveSessionState(
        remote: RemotePhoneLive,
        snapshot: WearSnapshot?,
        existingLocal: LiveSessionState? = null,
    ): LiveSessionState {
        val localByNorm = existingLocal?.exercises
            ?.associateBy { PolarFormat.normalizeSearch(it.name) }
            .orEmpty()
        val routineByNorm = snapshot?.routines
            ?.flatMap { it.exercises }
            ?.associateBy { PolarFormat.normalizeSearch(it.name) }
            .orEmpty()
        val catalogByNorm = snapshot?.catalog
            ?.associateBy { PolarFormat.normalizeSearch(it.name) }
            .orEmpty()

        val exercises = remote.exercises.map { ex ->
            val key = PolarFormat.normalizeSearch(ex.name)
            val prev = localByNorm[key]
            val routineMatch = routineByNorm[key]
            val catalogMatch = catalogByNorm[key]
            val sets = ex.sets.map { s ->
                LiveSet(
                    w = s.w,
                    r = s.r,
                    rL = s.rL,
                    rR = s.rR,
                    done = s.done,
                    restSec = s.restSec,
                    rir = s.rir,
                    kind = s.kind,
                )
            }
            LiveExercise(
                name = ex.name,
                tracking = prev?.tracking ?: routineMatch?.tracking ?: catalogMatch?.tracking ?: "reps",
                unilateral = prev?.unilateral ?: routineMatch?.unilateral ?: catalogMatch?.unilateral ?: false,
                weightStep = prev?.weightStep
                    ?: routineMatch?.weightStep?.takeIf { it > 0.0 }
                    ?: catalogMatch?.weightStep?.takeIf { it > 0.0 }
                    ?: LiveWorkoutEngine.DEFAULT_WEIGHT_STEP,
                targetRestSec = (ex.restSec ?: prev?.targetRestSec ?: routineMatch?.restSec ?: remote.targetRestSec)
                    .coerceAtLeast(15),
                fixedNote = prev?.fixedNote ?: routineMatch?.fixedNote?.takeIf { it.isNotBlank() },
                note = ex.note,
                sets = sets,
                history = prev?.history?.takeIf { it.isNotEmpty() } ?: routineMatch?.history.orEmpty(),
                lastSets = prev?.lastSets?.takeIf { it.isNotEmpty() } ?: routineMatch?.lastSets ?: catalogMatch?.lastSets.orEmpty(),
                maxE1rm = prev?.maxE1rm ?: routineMatch?.maxE1rm,
                maxWeight = prev?.maxWeight ?: routineMatch?.maxWeight,
                startedAtMs = ex.startedAtMs ?: prev?.startedAtMs,
                completedAtMs = if (sets.isNotEmpty() && sets.all { it.done }) prev?.completedAtMs else null,
                supersetId = ex.supersetId,
            )
        }

        val curExIdx = if (exercises.isEmpty()) 0 else remote.curExIdx.coerceIn(0, exercises.lastIndex)
        val curEx = exercises.getOrNull(curExIdx)
        val firstPending = curEx?.sets?.indexOfFirst { !it.done } ?: -1
        val curSetIdx = when {
            curEx == null || curEx.sets.isEmpty() -> 0
            remote.curSetIdx in curEx.sets.indices -> remote.curSetIdx
            firstPending >= 0 -> firstPending
            else -> curEx.sets.lastIndex
        }

        val preservedHr = if (existingLocal?.sessionId == remote.sessionId) existingLocal.hr else HeartRateTelemetry()

        return LiveSessionState(
            sessionId = remote.sessionId,
            date = remote.date,
            day = remote.day,
            startedAtMs = remote.startedAtMs,
            pausedAtMs = remote.pausedAtMs,
            totalPausedMs = remote.totalPausedMs,
            curExIdx = curExIdx,
            curSetIdx = curSetIdx,
            exercises = exercises,
            rest = remote.rest,
            hr = preservedHr,
            rev = remote.rev.coerceAtLeast(1L),
            updatedAtMs = remote.updatedAtMs,
        )
    }

    private fun encodeHr(hr: HeartRateTelemetry): JSONObject? {
        if (hr.currentBpm == null && hr.avgBpm == null && hr.maxBpm == null && hr.minBpm == null) return null
        return JSONObject().apply {
            hr.currentBpm?.let { put("currentBpm", it) }
            hr.avgBpm?.let { put("avgBpm", it) }
            hr.maxBpm?.let { put("maxBpm", it) }
            hr.minBpm?.let { put("minBpm", it) }
        }
    }
}

/** Reconciliador puro de estados en vivo provenientes del teléfono. */
object WearLiveSyncReconciler {
    fun reconcile(
        local: LiveSessionState?,
        remote: RemotePhoneLive,
        snapshot: WearSnapshot?,
        nowMs: Long,
        recentlyClosedSessionIds: Set<String> = emptySet(),
    ): WatchLiveSyncAction {
        if (!remote.isActive) {
            return if (local != null && local.sessionId == remote.sessionId) {
                WatchLiveSyncAction.CloseLocal(reason = remote.status, sessionId = remote.sessionId)
            } else {
                WatchLiveSyncAction.Ignore(clearOffer = true)
            }
        }

        if (nowMs - remote.updatedAtMs > WearLiveSyncCodec.REMOTE_MAX_AGE_MS) {
            return WatchLiveSyncAction.Ignore(clearOffer = true)
        }

        if (remote.sessionId in recentlyClosedSessionIds) {
            return WatchLiveSyncAction.Ignore(clearOffer = true)
        }

        if (local == null) {
            return WatchLiveSyncAction.OfferHandoff(remote)
        }

        if (local.sessionId == remote.sessionId) {
            val isNewer = remote.rev > local.rev ||
                (remote.rev == local.rev && remote.updatedAtMs > local.updatedAtMs)
            return if (isNewer) {
                WatchLiveSyncAction.ApplyUpdate(
                    WearLiveSyncCodec.toLiveSessionState(remote, snapshot, existingLocal = local),
                )
            } else {
                WatchLiveSyncAction.Ignore(clearOffer = true)
            }
        }

        return WatchLiveSyncAction.Conflict(remote)
    }
}
