package app.rackmark.gym.wear.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * Parser puro de `WearSnapshotV1` basado en `org.json` para compartir sin stubs Android
 * en tests unitarios JVM.
 */
object WearSnapshotParser {
    const val SUPPORTED_SCHEMA_VERSION = 1

    fun parse(jsonText: String): WearSnapshot? {
        if (jsonText.isBlank()) return null
        return runCatching {
            val root = JSONObject(jsonText)
            val version = root.optInt("schemaVersion", -1)
            if (version != SUPPORTED_SCHEMA_VERSION) return null
            val generatedAt = root.optLong("generatedAt", 0L)
            val suggested = root.optStringOrNull("suggestedRoutine")
            val weekly = parseWeeklySummary(root.optJSONObject("weeklySummary"))
            val routines = parseRoutines(root.optJSONArray("routines"))
            val catalog = parseCatalog(root.optJSONArray("catalog"))
            WearSnapshot(
                schemaVersion = version,
                generatedAt = generatedAt,
                suggestedRoutine = suggested,
                weeklySummary = weekly,
                routines = routines,
                catalog = catalog,
            )
        }.getOrNull()
    }

    private fun parseWeeklySummary(obj: JSONObject?): WeeklySummary {
        if (obj == null) {
            return WeeklySummary(
                targetDays = 3,
                completedDays = 0,
                weekDaysMask = List(7) { false },
                todayWeekday = 0,
                lastSession = null,
                recentSessions = emptyList(),
            )
        }
        val maskArr = obj.optJSONArray("weekDaysMask")
        val mask = List(7) { idx -> maskArr?.optBoolean(idx, false) ?: false }
        val recentArr = obj.optJSONArray("recentSessions")
        val recent = buildList {
            if (recentArr != null) {
                for (i in 0 until recentArr.length()) {
                    recentArr.optJSONObject(i)?.let { add(parseRecentSession(it)) }
                }
            }
        }
        val last = obj.optJSONObject("lastSession")?.let(::parseRecentSession) ?: recent.firstOrNull()
        return WeeklySummary(
            targetDays = obj.optInt("targetDays", 3).coerceAtLeast(1),
            completedDays = obj.optInt("completedDays", mask.count { it }).coerceIn(0, 7),
            weekDaysMask = mask,
            todayWeekday = obj.optInt("todayWeekday", 0).coerceIn(0, 6),
            lastSession = last,
            recentSessions = recent,
        )
    }

    private fun parseRecentSession(obj: JSONObject): RecentSession = RecentSession(
        id = obj.optString("id", ""),
        day = obj.optString("day", "Libre").ifBlank { "Libre" },
        date = obj.optString("date", ""),
        durMin = obj.optInt("durMin", 0).coerceAtLeast(0),
        tonnageKg = obj.optInt("tonnageKg", 0).coerceAtLeast(0),
        sets = obj.optInt("sets", 0).coerceAtLeast(0),
        avgHr = obj.optIntOrNull("avgHr"),
        maxHr = obj.optIntOrNull("maxHr"),
    )

    private fun parseRoutines(arr: JSONArray?): List<WearRoutine> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val name = obj.optString("name", "").trim()
                if (name.isEmpty()) continue
                val weekdaysArr = obj.optJSONArray("weekdays")
                val weekdays = buildList {
                    if (weekdaysArr != null) {
                        for (w in 0 until weekdaysArr.length()) {
                            val d = weekdaysArr.optInt(w, -1)
                            if (d in 0..6) add(d)
                        }
                    }
                }
                add(
                    WearRoutine(
                        name = name,
                        sub = obj.optStringOrNull("sub"),
                        color = obj.optStringOrNull("color"),
                        weekdays = weekdays,
                        lastDate = obj.optStringOrNull("lastDate"),
                        exercises = parseRoutineExercises(obj.optJSONArray("exercises")),
                    ),
                )
            }
        }
    }

    private fun parseRoutineExercises(arr: JSONArray?): List<WearRoutineExercise> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val name = obj.optString("name", "").trim()
                if (name.isEmpty()) continue
                add(
                    WearRoutineExercise(
                        name = name,
                        sets = obj.optInt("sets", 1).coerceAtLeast(1),
                        reps = obj.optInt("reps", 10).coerceAtLeast(1),
                        repsMax = obj.optIntOrNull("repsMax"),
                        restSec = obj.optInt("restSec", 90).coerceIn(15, 1800),
                        setPlan = parseSetPlan(obj.optJSONArray("setPlan")),
                        weightStep = obj.optDouble("weightStep", 2.5).takeIf { it > 0.0 && it.isFinite() } ?: 2.5,
                        unilateral = obj.optBoolean("unilateral", false),
                        tracking = if (obj.optString("tracking") == "time") "time" else "reps",
                        fixedNote = obj.optStringOrNull("fixedNote"),
                        lastSets = parseSets(obj.optJSONArray("lastSets")),
                        history = parseHistory(obj.optJSONArray("history")),
                        maxE1rm = obj.optDoubleOrNull("maxE1rm"),
                        maxWeight = obj.optDoubleOrNull("maxWeight"),
                    ),
                )
            }
        }
    }

    private fun parseSetPlan(arr: JSONArray?): List<SetPlanSpec> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val kind = obj.optString("kind", "S").takeIf { it in setOf("W", "S", "F", "D") } ?: "S"
                add(
                    SetPlanSpec(
                        kind = kind,
                        reps = obj.optIntOrNull("reps"),
                        repsMax = obj.optIntOrNull("repsMax"),
                    ),
                )
            }
        }
    }

    private fun parseSets(arr: JSONArray?): List<SetSnapshot> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val w = obj.optDouble("w", 0.0).takeIf { it.isFinite() && it >= 0.0 } ?: 0.0
                val r = obj.optInt("r", 1).coerceAtLeast(1)
                add(
                    SetSnapshot(
                        w = w,
                        r = r,
                        rL = obj.optIntOrNull("rL"),
                        rR = obj.optIntOrNull("rR"),
                        restSec = obj.optIntOrNull("restSec"),
                        rir = obj.optIntOrNull("rir"),
                        kind = obj.optStringOrNull("kind")?.takeIf { it in setOf("W", "S", "F", "D") },
                    ),
                )
            }
        }
    }

    private fun parseHistory(arr: JSONArray?): List<ExerciseHistoryEntry> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val date = obj.optString("date", "")
                if (date.isBlank()) continue
                add(
                    ExerciseHistoryEntry(
                        date = date,
                        summary = obj.optString("summary", ""),
                        sets = parseSets(obj.optJSONArray("sets")),
                    ),
                )
            }
        }
    }

    private fun parseCatalog(arr: JSONArray?): List<CatalogEntry> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val name = obj.optString("name", "").trim()
                if (name.isEmpty()) continue
                add(
                    CatalogEntry(
                        name = name,
                        muscle = obj.optString("muscle", "Otros").ifBlank { "Otros" },
                        weightStep = obj.optDouble("weightStep", 2.5).takeIf { it > 0.0 && it.isFinite() } ?: 2.5,
                        unilateral = obj.optBoolean("unilateral", false),
                        tracking = if (obj.optString("tracking") == "time") "time" else "reps",
                        lastSets = parseSets(obj.optJSONArray("lastSets")),
                        recentScore = obj.optInt("recentScore", 0),
                    ),
                )
            }
        }
    }

    private fun JSONObject.optStringOrNull(key: String): String? {
        if (!has(key) || isNull(key)) return null
        return optString(key, "").takeIf { it.isNotBlank() }
    }

    private fun JSONObject.optIntOrNull(key: String): Int? =
        if (has(key) && !isNull(key)) optInt(key) else null

    private fun JSONObject.optDoubleOrNull(key: String): Double? =
        if (has(key) && !isNull(key)) optDouble(key).takeIf { it.isFinite() } else null
}
