package app.rackmark.gym.wear.live

import app.rackmark.gym.wear.data.ExerciseHistoryEntry
import app.rackmark.gym.wear.data.SetSnapshot
import org.json.JSONArray
import org.json.JSONObject

/** Serialización JSON pura de la sesión activa para recuperación crash-safe en el reloj. */
object ActiveSessionCodec {
    fun encode(state: LiveSessionState): String {
        val root = JSONObject()
        root.put("sessionId", state.sessionId)
        root.put("date", state.date)
        root.put("day", state.day)
        root.put("startedAtMs", state.startedAtMs)
        root.put("rev", state.rev)
        root.put("updatedAtMs", state.updatedAtMs)
        if (state.pausedAtMs != null) root.put("pausedAtMs", state.pausedAtMs)
        root.put("totalPausedMs", state.totalPausedMs)
        root.put("curExIdx", state.curExIdx)
        root.put("curSetIdx", state.curSetIdx)

        val exArr = JSONArray()
        for (ex in state.exercises) {
            exArr.put(encodeExercise(ex))
        }
        root.put("exercises", exArr)

        state.rest?.let { r ->
            val restObj = JSONObject()
                .put("totalSec", r.totalSec)
                .put("startedAtMs", r.startedAtMs)
                .put("untilMs", r.untilMs)
                .put("exIdx", r.exIdx)
                .put("setIdx", r.setIdx)
            if (r.pausedRemainingSec != null) restObj.put("pausedRemainingSec", r.pausedRemainingSec)
            root.put("rest", restObj)
        }

        val hrObj = JSONObject()
            .put("sampleCount", state.hr.sampleCount)
            .put("sumBpm", state.hr.sumBpm)
        state.hr.currentBpm?.let { hrObj.put("currentBpm", it) }
        state.hr.avgBpm?.let { hrObj.put("avgBpm", it) }
        state.hr.maxBpm?.let { hrObj.put("maxBpm", it) }
        state.hr.minBpm?.let { hrObj.put("minBpm", it) }
        root.put("hr", hrObj)

        return root.toString()
    }

    fun decode(json: String): LiveSessionState? {
        return runCatching {
            val root = JSONObject(json)
            val sessionId = root.optString("sessionId").takeIf { it.isNotBlank() } ?: return null
            val date = root.optString("date").takeIf { it.isNotBlank() } ?: return null
            val day = root.optString("day").ifBlank { "Libre" }
            val startedAtMs = root.optLong("startedAtMs", 0L)
            if (startedAtMs <= 0L) return null

            val exercisesArr = root.optJSONArray("exercises") ?: JSONArray()
            val exercises = List(exercisesArr.length()) { idx ->
                decodeExercise(exercisesArr.getJSONObject(idx))
            }

            val rest = root.optJSONObject("rest")?.let { r ->
                RestState(
                    totalSec = r.optInt("totalSec", LiveWorkoutEngine.DEFAULT_REST_SEC).coerceAtLeast(1),
                    startedAtMs = r.optLong("startedAtMs", startedAtMs),
                    untilMs = r.optLong("untilMs", startedAtMs),
                    exIdx = r.optInt("exIdx", 0),
                    setIdx = r.optInt("setIdx", 0),
                    pausedRemainingSec = if (r.has("pausedRemainingSec")) r.optInt("pausedRemainingSec") else null,
                )
            }

            val hr = root.optJSONObject("hr")?.let { h ->
                HeartRateTelemetry(
                    currentBpm = if (h.has("currentBpm")) h.optInt("currentBpm") else null,
                    avgBpm = if (h.has("avgBpm")) h.optInt("avgBpm") else null,
                    maxBpm = if (h.has("maxBpm")) h.optInt("maxBpm") else null,
                    minBpm = if (h.has("minBpm")) h.optInt("minBpm") else null,
                    sampleCount = h.optInt("sampleCount", 0),
                    sumBpm = h.optLong("sumBpm", 0L),
                )
            } ?: HeartRateTelemetry()

            val curExIdx = if (exercises.isEmpty()) 0 else root.optInt("curExIdx", 0).coerceIn(0, exercises.lastIndex)
            val curSetIdx = exercises.getOrNull(curExIdx)?.let { ex ->
                if (ex.sets.isEmpty()) 0 else root.optInt("curSetIdx", 0).coerceIn(0, ex.sets.lastIndex)
            } ?: 0

            LiveSessionState(
                sessionId = sessionId,
                date = date,
                day = day,
                startedAtMs = startedAtMs,
                pausedAtMs = if (root.has("pausedAtMs")) root.optLong("pausedAtMs") else null,
                totalPausedMs = root.optLong("totalPausedMs", 0L).coerceAtLeast(0L),
                curExIdx = curExIdx,
                curSetIdx = curSetIdx,
                exercises = exercises,
                rest = rest,
                hr = hr,
                rev = root.optLong("rev", 1L).coerceAtLeast(1L),
                updatedAtMs = root.optLong("updatedAtMs", startedAtMs).coerceAtLeast(startedAtMs),
            )
        }.getOrNull()
    }

    private fun encodeExercise(ex: LiveExercise): JSONObject {
        val obj = JSONObject()
            .put("name", ex.name)
            .put("tracking", ex.tracking)
            .put("unilateral", ex.unilateral)
            .put("weightStep", ex.weightStep)
            .put("targetRestSec", ex.targetRestSec)
            .put("note", ex.note)
        ex.fixedNote?.let { obj.put("fixedNote", it) }
        ex.maxE1rm?.let { obj.put("maxE1rm", it) }
        ex.maxWeight?.let { obj.put("maxWeight", it) }
        ex.startedAtMs?.let { obj.put("startedAtMs", it) }
        ex.completedAtMs?.let { obj.put("completedAtMs", it) }
        ex.supersetId?.let { obj.put("supersetId", it) }

        val setsArr = JSONArray()
        for (s in ex.sets) {
            val sObj = JSONObject()
                .put("w", s.w)
                .put("r", s.r)
                .put("done", s.done)
                .put("kind", s.kind.code)
            s.rL?.let { sObj.put("rL", it) }
            s.rR?.let { sObj.put("rR", it) }
            s.restSec?.let { sObj.put("restSec", it) }
            s.rir?.let { sObj.put("rir", it) }
            setsArr.put(sObj)
        }
        obj.put("sets", setsArr)

        val lastArr = JSONArray()
        for (ls in ex.lastSets) lastArr.put(encodeSetSnapshot(ls))
        obj.put("lastSets", lastArr)

        val histArr = JSONArray()
        for (h in ex.history) {
            val hObj = JSONObject().put("date", h.date).put("summary", h.summary)
            val hs = JSONArray()
            for (s in h.sets) hs.put(encodeSetSnapshot(s))
            hObj.put("sets", hs)
            histArr.put(hObj)
        }
        obj.put("history", histArr)
        return obj
    }

    private fun decodeExercise(obj: JSONObject): LiveExercise {
        val setsArr = obj.optJSONArray("sets") ?: JSONArray()
        val sets = List(setsArr.length()) { idx ->
            val s = setsArr.getJSONObject(idx)
            LiveSet(
                w = s.optDouble("w", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it },
                r = s.optInt("r", 0).coerceAtLeast(0),
                rL = if (s.has("rL")) s.optInt("rL") else null,
                rR = if (s.has("rR")) s.optInt("rR") else null,
                done = s.optBoolean("done", false),
                restSec = if (s.has("restSec")) s.optInt("restSec") else null,
                rir = if (s.has("rir")) s.optInt("rir") else null,
                kind = SetKind.fromCode(s.optString("kind", "S")),
            )
        }

        val lastArr = obj.optJSONArray("lastSets") ?: JSONArray()
        val lastSets = List(lastArr.length()) { idx -> decodeSetSnapshot(lastArr.getJSONObject(idx)) }

        val histArr = obj.optJSONArray("history") ?: JSONArray()
        val history = List(histArr.length()) { idx ->
            val h = histArr.getJSONObject(idx)
            val hs = h.optJSONArray("sets") ?: JSONArray()
            ExerciseHistoryEntry(
                date = h.optString("date"),
                summary = h.optString("summary"),
                sets = List(hs.length()) { sIdx -> decodeSetSnapshot(hs.getJSONObject(sIdx)) },
            )
        }

        return LiveExercise(
            name = obj.optString("name").ifBlank { "Ejercicio" },
            tracking = obj.optString("tracking").ifBlank { "reps" },
            unilateral = obj.optBoolean("unilateral", false),
            weightStep = obj.optDouble("weightStep", LiveWorkoutEngine.DEFAULT_WEIGHT_STEP)
                .takeIf { !it.isNaN() && it > 0.0 } ?: LiveWorkoutEngine.DEFAULT_WEIGHT_STEP,
            targetRestSec = obj.optInt("targetRestSec", LiveWorkoutEngine.DEFAULT_REST_SEC).coerceAtLeast(15),
            fixedNote = obj.optString("fixedNote").takeIf { it.isNotBlank() },
            note = obj.optString("note"),
            sets = sets,
            history = history,
            lastSets = lastSets,
            maxE1rm = if (obj.has("maxE1rm")) obj.optDouble("maxE1rm").takeIf { !it.isNaN() } else null,
            maxWeight = if (obj.has("maxWeight")) obj.optDouble("maxWeight").takeIf { !it.isNaN() } else null,
            startedAtMs = if (obj.has("startedAtMs")) obj.optLong("startedAtMs") else null,
            completedAtMs = if (obj.has("completedAtMs")) obj.optLong("completedAtMs") else null,
            supersetId = obj.optString("supersetId").takeIf { it.isNotBlank() },
        )
    }

    private fun encodeSetSnapshot(s: SetSnapshot): JSONObject {
        val obj = JSONObject().put("w", s.w).put("r", s.r)
        s.rL?.let { obj.put("rL", it) }
        s.rR?.let { obj.put("rR", it) }
        s.restSec?.let { obj.put("restSec", it) }
        s.rir?.let { obj.put("rir", it) }
        s.kind?.let { obj.put("kind", it) }
        return obj
    }

    private fun decodeSetSnapshot(s: JSONObject): SetSnapshot = SetSnapshot(
        w = s.optDouble("w", 0.0).let { if (it.isNaN() || it < 0.0) 0.0 else it },
        r = s.optInt("r", 0).coerceAtLeast(0),
        rL = if (s.has("rL")) s.optInt("rL") else null,
        rR = if (s.has("rR")) s.optInt("rR") else null,
        restSec = if (s.has("restSec")) s.optInt("restSec") else null,
        rir = if (s.has("rir")) s.optInt("rir") else null,
        kind = s.optString("kind").takeIf { it.isNotBlank() },
    )
}
