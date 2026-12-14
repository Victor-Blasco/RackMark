package app.rackmark.gym

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.samsung.android.sdk.health.data.HealthDataService
import com.samsung.android.sdk.health.data.HealthDataStore
import com.samsung.android.sdk.health.data.data.AggregatedData
import com.samsung.android.sdk.health.data.data.Change
import com.samsung.android.sdk.health.data.data.ChangeType
import com.samsung.android.sdk.health.data.data.DataPoint
import com.samsung.android.sdk.health.data.data.HealthDataPoint
import com.samsung.android.sdk.health.data.permission.AccessType
import com.samsung.android.sdk.health.data.permission.Permission
import com.samsung.android.sdk.health.data.request.AggregateRequest
import com.samsung.android.sdk.health.data.request.ChangedDataRequest
import com.samsung.android.sdk.health.data.request.DataType
import com.samsung.android.sdk.health.data.request.DataTypes
import com.samsung.android.sdk.health.data.request.InstantTimeFilter
import com.samsung.android.sdk.health.data.request.LocalDateFilter
import com.samsung.android.sdk.health.data.request.LocalTimeFilter
import com.samsung.android.sdk.health.data.request.LocalTimeGroup
import com.samsung.android.sdk.health.data.request.LocalTimeGroupUnit
import com.samsung.android.sdk.health.data.request.ReadDataRequest
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Locale
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

/** Lector directo de Samsung Health Data SDK (solo lectura, incremental vía `readChanges`). */
object SamsungHealthReader : SamsungHealthBridge {

    private const val PREFS_NAME = "rackmark_health_sync"
    private const val KEY_SH_LAST_SYNC_AT = "sh_last_sync_at"
    private const val MAX_CONCURRENT_RHR = 6

    private val READ_PERMISSIONS: Set<Permission> = setOf(
        Permission.of(DataTypes.BODY_COMPOSITION, AccessType.READ),
        Permission.of(DataTypes.ENERGY_SCORE, AccessType.READ),
        Permission.of(DataTypes.SLEEP, AccessType.READ),
        Permission.of(DataTypes.STEPS, AccessType.READ),
        Permission.of(DataTypes.HEART_RATE, AccessType.READ),
        Permission.of(DataTypes.EXERCISE, AccessType.READ),
    )

    override fun isAvailable(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageInfo("com.sec.android.app.shealth", PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageInfo("com.sec.android.app.shealth", 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    override fun hasChangesCheckpoint(context: Context): Boolean = lastSyncAt(context) != null

    override fun lastSyncAt(context: Context): Long? {
        val ts = prefs(context).getLong(KEY_SH_LAST_SYNC_AT, 0L)
        return if (ts > 0L) ts else null
    }

    override suspend fun hasAllPermissions(context: Context): Boolean {
        if (!isAvailable(context)) return false
        val store = HealthDataService.getStore(context)
        val granted = store.getGrantedPermissions(READ_PERMISSIONS)
        return granted.containsAll(READ_PERMISSIONS)
    }

    override suspend fun requestPermissions(activity: Activity): Boolean {
        if (!isAvailable(activity)) return false
        val store = HealthDataService.getStore(activity)
        val granted = store.getGrantedPermissions(READ_PERMISSIONS)
        if (granted.containsAll(READ_PERMISSIONS)) return true
        val after = store.requestPermissions(READ_PERMISSIONS, activity)
        return after.containsAll(READ_PERMISSIONS)
    }

    override suspend fun readPayload(context: Context, days: Int, forceFull: Boolean): JSObject {
        val store = HealthDataService.getStore(context)
        val syncStartedAtMs = System.currentTimeMillis()
        val prevSyncAt = lastSyncAt(context)
        val isIncremental = !forceFull && prevSyncAt != null && prevSyncAt > 0L

        val nowInstant = Instant.ofEpochMilli(syncStartedAtMs)
        val result = if (isIncremental && prevSyncAt!! < syncStartedAtMs) {
            try {
                readIncremental(store, prevSyncAt, nowInstant)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                readFull(store, days, nowInstant)
            }
        } else {
            readFull(store, days, nowInstant)
        }

        prefs(context).edit().putLong(KEY_SH_LAST_SYNC_AT, syncStartedAtMs).apply()
        return result
    }

    private suspend fun readFull(store: HealthDataStore, days: Int, endInstant: Instant): JSObject = coroutineScope {
        val safeDays = days.coerceIn(1, 90).toLong()
        val zone = ZoneId.systemDefault()
        val startDate = LocalDate.now(zone).minusDays(safeDays)
        val startLocal = startDate.atStartOfDay()
        val startInstant = startLocal.atZone(zone).toInstant()
        val endLocal = LocalDateTime.ofInstant(endInstant, zone)
        val endDate = endLocal.toLocalDate()

        val bodyDeferred = async {
            readPaged(store) { token ->
                DataTypes.BODY_COMPOSITION.readDataRequestBuilder
                    .setInstantTimeFilter(InstantTimeFilter.of(startInstant, endInstant))
                    .setPageSize(100)
                    .apply { if (token != null) setPageToken(token) }
                    .build()
            }
        }
        val energyDeferred = async {
            try {
                readPaged(store) { token ->
                    DataTypes.ENERGY_SCORE.readDataRequestBuilder
                        .setLocalDateFilter(LocalDateFilter.of(startDate, endDate))
                        .setPageSize(100)
                        .apply { if (token != null) setPageToken(token) }
                        .build()
                }
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                emptyList()
            }
        }
        val sleepDeferred = async {
            readPaged(store) { token ->
                DataTypes.SLEEP.readDataRequestBuilder
                    .setInstantTimeFilter(InstantTimeFilter.of(startInstant, endInstant))
                    .setPageSize(100)
                    .apply { if (token != null) setPageToken(token) }
                    .build()
            }
        }
        val exerciseDeferred = async {
            readPaged(store) { token ->
                DataTypes.EXERCISE.readDataRequestBuilder
                    .setInstantTimeFilter(InstantTimeFilter.of(startInstant, endInstant))
                    .setPageSize(100)
                    .apply { if (token != null) setPageToken(token) }
                    .build()
            }
        }
        val stepsDeferred = async {
            aggregateStepsByDay(store, startLocal, endLocal)
        }

        val payload = assemblePayload(
            store = store,
            bodyPoints = bodyDeferred.await(),
            energyPoints = energyDeferred.await(),
            sleepPoints = sleepDeferred.await(),
            exercisePoints = exerciseDeferred.await(),
            stepsByDate = stepsDeferred.await(),
            deletedCardioIds = emptyList(),
        )
        payload.put("syncMode", "full")
        payload
    }

    private suspend fun readIncremental(
        store: HealthDataStore,
        sinceMs: Long,
        endInstant: Instant,
    ): JSObject = coroutineScope {
        val changeFilter = InstantTimeFilter.of(Instant.ofEpochMilli(sinceMs), endInstant)
        val zone = ZoneId.systemDefault()
        val endLocal = LocalDateTime.ofInstant(endInstant, zone)
        val sinceDate = Instant.ofEpochMilli(sinceMs).atZone(zone).toLocalDate()
        val minFloor = LocalDate.now(zone).minusDays(90)
        val stepsStartLocal = maxOf(minFloor, minOf(LocalDate.now(zone).minusDays(2), sinceDate)).atStartOfDay()

        val bodyChangesDef = async { readAllChanges(store, DataTypes.BODY_COMPOSITION, changeFilter) }
        val energyChangesDef = async {
            try {
                readAllChanges(store, DataTypes.ENERGY_SCORE, changeFilter)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                emptyList()
            }
        }
        val sleepChangesDef = async { readAllChanges(store, DataTypes.SLEEP, changeFilter) }
        val exerciseChangesDef = async { readAllChanges(store, DataTypes.EXERCISE, changeFilter) }
        val stepsDef = async { aggregateStepsByDay(store, stepsStartLocal, endLocal) }

        val exChanges = exerciseChangesDef.await()
        val deletedIds = exChanges
            .filter { it.changeType == ChangeType.DELETE && !it.deleteDataUid.isNullOrBlank() }
            .map { "sh:${it.deleteDataUid}" }

        val payload = assemblePayload(
            store = store,
            bodyPoints = bodyChangesDef.await().upsertPoints(),
            energyPoints = energyChangesDef.await().upsertPoints(),
            sleepPoints = sleepChangesDef.await().upsertPoints(),
            exercisePoints = exChanges.upsertPoints(),
            stepsByDate = stepsDef.await(),
            deletedCardioIds = deletedIds,
        )
        payload.put("syncMode", "incremental")
        payload
    }

    private suspend fun assemblePayload(
        store: HealthDataStore,
        bodyPoints: List<HealthDataPoint>,
        energyPoints: List<HealthDataPoint>,
        sleepPoints: List<HealthDataPoint>,
        exercisePoints: List<HealthDataPoint>,
        stepsByDate: Map<String, Long>,
        deletedCardioIds: List<String>,
    ): JSObject {
        val measuresByDate = linkedMapOf<String, JSObject>()
        val wellbeingByDate = linkedMapOf<String, JSObject>()

        fun ensureMeasure(date: String): JSObject =
            measuresByDate.getOrPut(date) { JSObject().put("date", date) }

        fun ensureWb(date: String): JSObject =
            wellbeingByDate.getOrPut(date) { JSObject().put("date", date) }

        // 1. Composición corporal BIA (peso, % grasa, masa muscular esquelética en kg)
        for (pt in bodyPoints.sortedBy { it.startTime }) {
            val date = toLocalDate(pt.startTime, pt.zoneOffset)
            val m = ensureMeasure(date)
            pt.getValue(DataType.BodyCompositionType.WEIGHT)?.let {
                if (it > 0f) m.put("weight", SamsungHealthMapper.round2(it.toDouble()))
            }
            pt.getValue(DataType.BodyCompositionType.BODY_FAT)?.let {
                if (it > 0f) m.put("bf", SamsungHealthMapper.round1(it.toDouble()))
            }
            pt.getValue(DataType.BodyCompositionType.SKELETAL_MUSCLE_MASS)?.let {
                if (it > 0f) m.put("muscle", SamsungHealthMapper.round2(it.toDouble()))
            }
        }

        // 2. Energy Score
        for (pt in energyPoints.sortedBy { it.startTime }) {
            val date = toLocalDate(pt.startTime, pt.zoneOffset)
            val score = pt.getValue(DataType.EnergyScoreType.ENERGY_SCORE) ?: continue
            if (score > 0f) {
                ensureWb(date).put("energyScore", score.roundToInt().coerceIn(0, 100))
            }
        }

        // 3. Sueño (principal por noche más larga + fases + score) y rango para RHR nocturno
        val bestSleepRange = mutableMapOf<String, Pair<Instant, Instant>>()
        val bestSleepDur = mutableMapOf<String, Long>()
        for (pt in sleepPoints) {
            val sessions = pt.getValue(DataType.SleepType.SESSIONS).orEmpty()
            val sleepStart = sessions.minOfOrNull { it.startTime } ?: pt.startTime
            val sleepEnd = sessions.maxOfOrNull { it.endTime } ?: pt.endTime ?: sleepStart
            val wakeDate = toLocalDate(sleepEnd, pt.zoneOffset)
            val durMin = pt.getValue(DataType.SleepType.DURATION)?.toMinutes()?.toInt()
                ?: Duration.between(sleepStart, sleepEnd).toMinutes().toInt()
            if (durMin <= 0) continue

            val prevBest = bestSleepDur[wakeDate] ?: -1L
            if (durMin.toLong() <= prevBest) continue
            bestSleepDur[wakeDate] = durMin.toLong()
            bestSleepRange[wakeDate] = sleepStart to sleepEnd

            val wb = ensureWb(wakeDate)
            wb.put("sleepMin", durMin)
            wb.put("bedTime", toLocalTimeHHMM(sleepStart, pt.zoneOffset))
            wb.put("wakeTime", toLocalTimeHHMM(sleepEnd, pt.zoneOffset))
            pt.getValue(DataType.SleepType.SLEEP_SCORE)?.let {
                if (it in 1..100) wb.put("sleepScore", it)
            }

            var remMin = 0L
            var deepMin = 0L
            for (sess in sessions) {
                for (st in sess.stages.orEmpty()) {
                    val mins = Duration.between(st.startTime, st.endTime).toMinutes().coerceAtLeast(0L)
                    when (st.stage) {
                        DataType.SleepType.StageType.REM -> remMin += mins
                        DataType.SleepType.StageType.DEEP -> deepMin += mins
                        else -> Unit
                    }
                }
            }
            if (remMin > 0L) wb.put("remMin", remMin.toInt()) else wb.remove("remMin")
            if (deepMin > 0L) wb.put("deepMin", deepMin.toInt()) else wb.remove("deepMin")
        }

        // 4. RHR nocturno durante las ventanas de sueño
        fillRhrFromSleep(store, bestSleepRange, ::ensureWb)

        // 5. Pasos diarios agregados
        for ((date, steps) in stepsByDate) {
            if (steps > 0L) ensureWb(date).put("steps", steps.toInt())
        }

        // 6. Cardio (excluyendo ejercicios de fuerza para no duplicar registros)
        val cardioArr = buildCardioArray(exercisePoints)

        return JSObject().apply {
            put("strength", JSArray())
            put("cardio", cardioArr)
            put("measures", JSArray().apply { measuresByDate.values.forEach { put(it) } })
            put("wellbeing", JSArray().apply { wellbeingByDate.values.forEach { put(it) } })
            if (deletedCardioIds.isNotEmpty()) {
                put("deletedCardioIds", JSArray().apply { deletedCardioIds.forEach { put(it) } })
            }
        }
    }

    private suspend fun fillRhrFromSleep(
        store: HealthDataStore,
        sleepRanges: Map<String, Pair<Instant, Instant>>,
        ensureWb: (String) -> JSObject,
    ) {
        if (sleepRanges.isEmpty()) return
        val semaphore = Semaphore(MAX_CONCURRENT_RHR)
        val results = coroutineScope {
            sleepRanges.entries.map { (wakeDate, range) ->
                async {
                    semaphore.withPermit {
                        val pts = try {
                            readPaged(store) { token ->
                                DataTypes.HEART_RATE.readDataRequestBuilder
                                    .setInstantTimeFilter(InstantTimeFilter.of(range.first, range.second))
                                    .setPageSize(200)
                                    .apply { if (token != null) setPageToken(token) }
                                    .build()
                            }
                        } catch (err: Exception) {
                            if (err is CancellationException) throw err
                            emptyList()
                        }
                        val samples = pts.flatMap { pt ->
                            val series = pt.getValue(DataType.HeartRateType.SERIES_DATA).orEmpty()
                            if (series.isNotEmpty()) {
                                series.mapNotNull { entry -> entry.heartRate.takeIf { it > 0f }?.toDouble() }
                            } else {
                                listOfNotNull(pt.getValue(DataType.HeartRateType.HEART_RATE)?.takeIf { it > 0f }?.toDouble())
                            }
                        }
                        if (samples.isEmpty()) null else wakeDate to samples.average().roundToInt()
                    }
                }
            }.awaitAll()
        }
        for (pair in results) {
            if (pair == null || pair.second <= 0) continue
            ensureWb(pair.first).put("rhr", pair.second)
        }
    }

    private fun buildCardioArray(exercisePoints: List<HealthDataPoint>): JSArray {
        val items = mutableListOf<JSObject>()
        for (pt in exercisePoints) {
            val topType = pt.getValue(DataType.ExerciseType.EXERCISE_TYPE)?.name
            val sessions = pt.getValue(DataType.ExerciseType.SESSIONS).orEmpty()
            val firstSess = sessions.firstOrNull()
            val typeName = firstSess?.exerciseType?.name ?: topType
            if (SamsungHealthMapper.isStrengthExercise(typeName)) continue

            val start = firstSess?.startTime ?: pt.startTime
            val end = sessions.maxOfOrNull { it.endTime } ?: pt.endTime ?: start
            val totalSec = if (sessions.isNotEmpty()) {
                sessions.sumOf { it.duration?.seconds ?: Duration.between(it.startTime, it.endTime).seconds }
            } else {
                Duration.between(start, end).seconds
            }
            val durMin = SamsungHealthMapper.round1(totalSec / 60.0)
            if (durMin <= 0.0) continue

            val distMeters = sessions.sumOf { (it.distance ?: 0f).toDouble() }
            val kcal = sessions.sumOf { it.calories.toDouble() }
            val hrs = sessions.mapNotNull { it.meanHeartRate?.takeIf { hr -> hr > 0f }?.toDouble() }
            val avgHr = if (hrs.isNotEmpty()) hrs.average().roundToInt() else 0
            val vo2 = firstSess?.vo2Max?.takeIf { it > 0f }?.let { SamsungHealthMapper.round1(it.toDouble()) }

            val obj = JSObject()
                .put("id", "sh:${pt.uid}")
                .put("ts", start.toEpochMilli())
                .put("date", toLocalDate(start, pt.zoneOffset))
                .put("type", SamsungHealthMapper.toRackMarkCardioType(typeName))
                .put("durMin", durMin)
                .put("distKm", SamsungHealthMapper.round2(distMeters / 1000.0))
                .put("avgHr", avgHr)
                .put("kcal", kcal.roundToInt())
            if (vo2 != null) obj.put("vo2", vo2)
            items.add(obj)
        }
        return JSArray().apply {
            items.sortedBy { it.optLong("ts") }.forEach { put(it) }
        }
    }

    private suspend fun aggregateStepsByDay(
        store: HealthDataStore,
        startLocal: LocalDateTime,
        endLocal: LocalDateTime,
    ): Map<String, Long> {
        val out = mutableMapOf<String, Long>()
        var pageToken: String? = null
        do {
            val req = DataType.StepsType.TOTAL.requestBuilder
                .setLocalTimeFilterWithGroup(
                    LocalTimeFilter.of(startLocal, endLocal),
                    LocalTimeGroup.of(LocalTimeGroupUnit.DAILY, 1),
                )
                .setPageSize(100)
                .apply { if (pageToken != null) setPageToken(pageToken) }
                .build()
            val resp = store.aggregateData(req)
            for (agg: AggregatedData<Long> in resp.dataList) {
                val value = agg.value ?: 0L
                if (value > 0L) {
                    val date = toLocalDate(agg.startTime, null)
                    out[date] = (out[date] ?: 0L) + value
                }
            }
            pageToken = resp.pageToken
        } while (pageToken != null)
        return out
    }

    private suspend fun <T : DataPoint> readPaged(
        store: HealthDataStore,
        buildReq: (String?) -> ReadDataRequest<T>,
    ): List<T> {
        val out = mutableListOf<T>()
        var token: String? = null
        do {
            val resp = store.readData(buildReq(token))
            out.addAll(resp.dataList)
            token = resp.pageToken
        } while (token != null)
        return out
    }

    private suspend fun <T : DataPoint> readAllChanges(
        store: HealthDataStore,
        type: DataType.ChangeReadable<T>,
        filter: InstantTimeFilter,
    ): List<Change<T>> {
        val out = mutableListOf<Change<T>>()
        var token: String? = null
        do {
            val req: ChangedDataRequest<T> = type.changedDataRequestBuilder
                .setChangeTimeFilter(filter)
                .setPageSize(100)
                .apply { if (token != null) setPageToken(token) }
                .build()
            val resp = store.readChanges(req)
            out.addAll(resp.dataList)
            token = resp.pageToken
        } while (token != null)
        return out
    }

    private fun List<Change<HealthDataPoint>>.upsertPoints(): List<HealthDataPoint> =
        mapNotNull { if (it.changeType == ChangeType.UPSERT) it.upsertDataPoint else null }

    private fun toLocalDate(instant: Instant, offset: ZoneOffset?): String {
        val zone = offset ?: ZoneId.systemDefault()
        return instant.atZone(zone).toLocalDate().toString()
    }

    private fun toLocalTimeHHMM(instant: Instant, offset: ZoneOffset?): String {
        val zone = offset ?: ZoneId.systemDefault()
        return instant.atZone(zone).toLocalTime().let { String.format(Locale.ROOT, "%02d:%02d", it.hour, it.minute) }
    }

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
}
