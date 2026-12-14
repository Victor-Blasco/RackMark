package app.rackmark.gym

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.LeanBodyMassRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlin.reflect.KClass
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

/** Lector completo e incremental (`Changes API`) de datos biométricos y cardio desde Android Health Connect. */
object HealthConnectReader {

    private const val PREFS_NAME = "rackmark_health_sync"
    private const val KEY_CHANGES_TOKEN = "hc_changes_token"
    private const val KEY_LAST_SYNC_AT = "hc_last_sync_at"
    private const val KEY_CARDIO_IDS = "hc_cardio_ids"
    private const val MAX_CONCURRENT_AGGREGATES = 8

    val READ_PERMISSIONS: Set<String> = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
        HealthPermission.getReadPermission(WeightRecord::class),
        HealthPermission.getReadPermission(BodyFatRecord::class),
        HealthPermission.getReadPermission(LeanBodyMassRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
    )

    private val TRACKED_CHANGE_TYPES: Set<KClass<out Record>> = setOf(
        StepsRecord::class,
        SleepSessionRecord::class,
        RestingHeartRateRecord::class,
        HeartRateVariabilityRmssdRecord::class,
        WeightRecord::class,
        BodyFatRecord::class,
        LeanBodyMassRecord::class,
        ExerciseSessionRecord::class,
    )

    data class Availability(val available: Boolean, val updateRequired: Boolean)

    fun availability(context: Context): Availability =
        when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> Availability(available = true, updateRequired = false)
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> Availability(available = false, updateRequired = true)
            else -> Availability(available = false, updateRequired = false)
        }

    fun isSamsungHealthSdkPresent(context: Context): Boolean {
        val hasApp = try {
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
        val hasSdkClass = try {
            Class.forName("com.samsung.android.sdk.health.data.HealthDataService")
            true
        } catch (_: Throwable) {
            false
        }
        return hasApp && hasSdkClass
    }

    fun hasChangesToken(context: Context): Boolean =
        !prefs(context).getString(KEY_CHANGES_TOKEN, null).isNullOrBlank()

    fun lastSyncAt(context: Context): Long? {
        val ts = prefs(context).getLong(KEY_LAST_SYNC_AT, 0L)
        return if (ts > 0L) ts else null
    }

    suspend fun hasAllPermissions(context: Context): Boolean {
        if (!availability(context).available) return false
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        return granted.containsAll(READ_PERMISSIONS)
    }

    suspend fun readPayload(context: Context, days: Int, forceFull: Boolean = false): JSObject {
        val client = HealthConnectClient.getOrCreate(context)
        val savedToken = if (forceFull) null else prefs(context).getString(KEY_CHANGES_TOKEN, null)
        if (!savedToken.isNullOrBlank()) {
            return readIncrementalPayload(context, client, savedToken, days)
        }
        return readFullPayload(context, client, days, reason = if (forceFull) "manual_full" else "initial")
    }

    private suspend fun readFullPayload(
        context: Context,
        client: HealthConnectClient,
        days: Int,
        reason: String,
    ): JSObject {
        val clampedDays = days.coerceIn(1, 365)
        val zone = ZoneId.systemDefault()
        val end = Instant.now()
        val startDate = LocalDate.now(zone).minusDays(clampedDays.toLong())
        val start = startDate.atStartOfDay(zone).toInstant()
        val startLocal = startDate.atStartOfDay()
        val endLocal = LocalDateTime.now(zone)
        val freshToken = client.getChangesToken(ChangesTokenRequest(recordTypes = TRACKED_CHANGE_TYPES))

        val wbByDate = linkedMapOf<String, JSObject>()
        fun ensureWb(date: String): JSObject =
            wbByDate.getOrPut(date) { JSObject().put("date", date) }

        // 1. Pasos diarios agregados por día natural (Period.ofDays evita desplazamiento tras cambio DST)
        val stepsBuckets = client.aggregateGroupByPeriod(
            AggregateGroupByPeriodRequest(
                metrics = setOf(StepsRecord.COUNT_TOTAL),
                timeRangeFilter = TimeRangeFilter.between(startLocal, endLocal),
                timeRangeSlicer = Period.ofDays(1),
            ),
        )
        for (bucket in stepsBuckets) {
            val count = bucket.result[StepsRecord.COUNT_TOTAL] ?: continue
            if (count <= 0L) continue
            val date = bucket.startTime.toLocalDate().toString()
            val prev = ensureWb(date).optInt("steps", 0)
            ensureWb(date).put("steps", maxOf(prev, count.toInt()))
        }

        // 2. Sueño (sesión principal más larga de cada día al despertar + fases)
        val bestSleepMin = mutableMapOf<String, Int>()
        val bestSleepRange = mutableMapOf<String, Pair<Instant, Instant>>()
        val sleepRecords = readAll(client, SleepSessionRecord::class, start, end)
        for (rec in sleepRecords) {
            applySleepRecord(rec, bestSleepMin, bestSleepRange, ::ensureWb)
        }

        // 3. FC en reposo y HRV diaria (+ fallback nocturno para RHR)
        val rhrAcc = mutableMapOf<String, MutableList<Long>>()
        val rhrRecords = readAll(client, RestingHeartRateRecord::class, start, end)
        for (rec in rhrRecords) {
            val date = HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)
            rhrAcc.getOrPut(date) { mutableListOf() }.add(rec.beatsPerMinute)
        }
        for ((date, vals) in rhrAcc) {
            ensureWb(date).put("rhr", vals.average().roundToInt())
        }
        val rhrFromSleepCount = fillRhrFromSleep(client, bestSleepRange, rhrAcc.keys, ::ensureWb)

        val hrvAcc = mutableMapOf<String, MutableList<Double>>()
        val hrvRecords = readAll(client, HeartRateVariabilityRmssdRecord::class, start, end)
        for (rec in hrvRecords) {
            val date = HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)
            hrvAcc.getOrPut(date) { mutableListOf() }.add(rec.heartRateVariabilityMillis)
        }
        for ((date, vals) in hrvAcc) {
            val avg = (vals.average() * 10.0).roundToInt() / 10.0
            ensureWb(date).put("hrv", avg)
        }

        // 4. Medidas corporales (última muestra de cada día)
        val measuresByDate = linkedMapOf<String, JSObject>()
        fun ensureMeasure(date: String): JSObject =
            measuresByDate.getOrPut(date) { JSObject().put("date", date) }

        val weightRecords = readAll(client, WeightRecord::class, start, end).sortedBy { it.time }
        for (rec in weightRecords) {
            val date = HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)
            val kg = (rec.weight.inKilograms * 10.0).roundToInt() / 10.0
            if (kg > 0) ensureMeasure(date).put("weight", kg)
        }
        val bfRecords = readAll(client, BodyFatRecord::class, start, end).sortedBy { it.time }
        for (rec in bfRecords) {
            val date = HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)
            val pct = (rec.percentage.value * 10.0).roundToInt() / 10.0
            if (pct > 0) ensureMeasure(date).put("bf", pct)
        }
        val muscleRecords = readAll(client, LeanBodyMassRecord::class, start, end).sortedBy { it.time }
        for (rec in muscleRecords) {
            val date = HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)
            val kg = (rec.mass.inKilograms * 10.0).roundToInt() / 10.0
            if (kg > 0) ensureMeasure(date).put("muscle", kg)
        }

        // 5. Sesiones de ejercicio / cardio (agregación paralela)
        val sessions = readAll(client, ExerciseSessionRecord::class, start, end)
        val cardioArr = buildCardioItems(client, sessions)
        val knownCardioIds = loadKnownCardioIds(context).toMutableSet()
        for (sess in sessions) {
            if (!HealthConnectMapper.isStrengthType(sess.exerciseType)) {
                knownCardioIds.add(sess.metadata.id)
            }
        }

        saveSyncState(context, freshToken, knownCardioIds)

        val wbArr = JSArray().apply { wbByDate.values.forEach { put(it) } }
        val measuresArr = JSArray().apply { measuresByDate.values.forEach { put(it) } }

        Log.i(
            "HealthConnectReader",
            "mode=full reason=$reason days=$clampedDays stepsBuckets=${stepsBuckets.size} sleepRecords=${sleepRecords.size} " +
                "rhrRecords=${rhrRecords.size} rhrFromSleep=$rhrFromSleepCount hrvRecords=${hrvRecords.size} " +
                "weightRecords=${weightRecords.size} bfRecords=${bfRecords.size} muscleRecords=${muscleRecords.size} " +
                "cardioSessions=${cardioArr.length()}",
        )

        return JSObject()
            .put("strength", JSArray())
            .put("cardio", cardioArr)
            .put("measures", measuresArr)
            .put("wellbeing", wbArr)
            .put("deletedCardioIds", JSArray())
            .put("syncMode", "full")
    }

    private suspend fun readIncrementalPayload(
        context: Context,
        client: HealthConnectClient,
        initialToken: String,
        fallbackDays: Int,
    ): JSObject {
        val zone = ZoneId.systemDefault()
        val now = Instant.now()

        val dirtyStepDates = linkedSetOf<LocalDate>()
        val dirtySleepDates = linkedSetOf<LocalDate>()
        val dirtyRhrDates = linkedSetOf<LocalDate>()
        val dirtyHrvDates = linkedSetOf<LocalDate>()
        val dirtyWeightDates = linkedSetOf<LocalDate>()
        val dirtyBfDates = linkedSetOf<LocalDate>()
        val dirtyMuscleDates = linkedSetOf<LocalDate>()
        val upsertedCardioById = linkedMapOf<String, ExerciseSessionRecord>()
        val deletedCardioIds = linkedSetOf<String>()
        val knownCardioIds = loadKnownCardioIds(context).toMutableSet()

        var nextToken = initialToken
        var rawChangeCount = 0

        do {
            val resp = try {
                client.getChanges(nextToken)
            } catch (err: Exception) {
                if (err is CancellationException) throw err
                prefs(context).edit().remove(KEY_CHANGES_TOKEN).apply()
                Log.w("HealthConnectReader", "mode=incremental getChanges failed -> fallback_full: ${err.message}")
                return readFullPayload(context, client, fallbackDays, reason = "changes_error")
            }
            if (resp.changesTokenExpired) {
                prefs(context).edit().remove(KEY_CHANGES_TOKEN).apply()
                Log.i("HealthConnectReader", "mode=incremental changesTokenExpired=true -> fallback_full")
                return readFullPayload(context, client, fallbackDays, reason = "token_expired")
            }
            for (change in resp.changes) {
                rawChangeCount++
                when (change) {
                    is UpsertionChange -> {
                        when (val rec = change.record) {
                            is StepsRecord -> {
                                dirtyStepDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.startTime, rec.startZoneOffset)))
                                dirtyStepDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.endTime, rec.endZoneOffset)))
                            }
                            is SleepSessionRecord -> {
                                dirtySleepDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.endTime, rec.endZoneOffset)))
                            }
                            is RestingHeartRateRecord -> {
                                dirtyRhrDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)))
                            }
                            is HeartRateVariabilityRmssdRecord -> {
                                dirtyHrvDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)))
                            }
                            is WeightRecord -> {
                                dirtyWeightDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)))
                            }
                            is BodyFatRecord -> {
                                dirtyBfDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)))
                            }
                            is LeanBodyMassRecord -> {
                                dirtyMuscleDates.add(LocalDate.parse(HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)))
                            }
                            is ExerciseSessionRecord -> {
                                if (!HealthConnectMapper.isStrengthType(rec.exerciseType)) {
                                    upsertedCardioById[rec.metadata.id] = rec
                                    knownCardioIds.add(rec.metadata.id)
                                    deletedCardioIds.remove("hc:${rec.metadata.id}")
                                }
                            }
                        }
                    }
                    is DeletionChange -> {
                        upsertedCardioById.remove(change.recordId)
                        if (knownCardioIds.remove(change.recordId)) {
                            deletedCardioIds.add("hc:${change.recordId}")
                        }
                    }
                }
            }
            nextToken = resp.nextChangesToken
        } while (resp.hasMore)

        val wbByDate = linkedMapOf<String, JSObject>()
        fun ensureWb(date: String): JSObject =
            wbByDate.getOrPut(date) { JSObject().put("date", date) }

        // Pasos en los días modificados
        if (dirtyStepDates.isNotEmpty()) {
            val semaphore = Semaphore(MAX_CONCURRENT_AGGREGATES)
            val stepResults = coroutineScope {
                dirtyStepDates.map { day ->
                    async {
                        semaphore.withPermit {
                            val start = day.atStartOfDay(zone).toInstant()
                            val end = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
                            if (start < end) {
                                val agg = client.aggregate(
                                    AggregateRequest(
                                        metrics = setOf(StepsRecord.COUNT_TOTAL),
                                        timeRangeFilter = TimeRangeFilter.between(start, end),
                                    ),
                                )
                                day.toString() to (agg[StepsRecord.COUNT_TOTAL] ?: 0L)
                            } else {
                                day.toString() to 0L
                            }
                        }
                    }
                }.awaitAll()
            }
            for ((dateStr, count) in stepResults) {
                if (count > 0L) ensureWb(dateStr).put("steps", count.toInt())
            }
        }

        // Sueño en los días modificados (ventana desde mediodía del día anterior)
        val bestSleepMin = mutableMapOf<String, Int>()
        val bestSleepRange = mutableMapOf<String, Pair<Instant, Instant>>()
        for (day in dirtySleepDates) {
            val dayStr = day.toString()
            val windowStart = day.minusDays(1).atTime(12, 0).atZone(zone).toInstant()
            val windowEnd = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
            if (windowStart >= windowEnd) continue
            for (rec in readAll(client, SleepSessionRecord::class, windowStart, windowEnd)) {
                val wakeDate = HealthConnectMapper.toLocalDate(rec.endTime, rec.endZoneOffset)
                if (wakeDate == dayStr) {
                    applySleepRecord(rec, bestSleepMin, bestSleepRange, ::ensureWb)
                }
            }
            dirtyRhrDates.add(day)
        }

        // RHR en los días modificados (+ fallback nocturno si hay sesión de sueño)
        val explicitRhrDates = mutableSetOf<String>()
        for (day in dirtyRhrDates) {
            val start = day.atStartOfDay(zone).toInstant()
            val end = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
            if (start >= end) continue
            val vals = readAll(client, RestingHeartRateRecord::class, start, end).map { it.beatsPerMinute }
            if (vals.isNotEmpty()) {
                val dayStr = day.toString()
                explicitRhrDates.add(dayStr)
                ensureWb(dayStr).put("rhr", vals.average().roundToInt())
            }
        }
        val rhrFromSleepCount = fillRhrFromSleep(client, bestSleepRange, explicitRhrDates, ::ensureWb)

        // HRV en los días modificados
        for (day in dirtyHrvDates) {
            val start = day.atStartOfDay(zone).toInstant()
            val end = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
            if (start >= end) continue
            val vals = readAll(client, HeartRateVariabilityRmssdRecord::class, start, end)
                .map { it.heartRateVariabilityMillis }
            if (vals.isNotEmpty()) {
                val avg = (vals.average() * 10.0).roundToInt() / 10.0
                ensureWb(day.toString()).put("hrv", avg)
            }
        }

        // Medidas corporales en los días modificados
        val measuresByDate = linkedMapOf<String, JSObject>()
        fun ensureMeasure(date: String): JSObject =
            measuresByDate.getOrPut(date) { JSObject().put("date", date) }

        for (day in dirtyWeightDates) {
            val start = day.atStartOfDay(zone).toInstant()
            val end = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
            if (start >= end) continue
            val latest = readAll(client, WeightRecord::class, start, end).maxByOrNull { it.time } ?: continue
            val kg = (latest.weight.inKilograms * 10.0).roundToInt() / 10.0
            if (kg > 0) ensureMeasure(day.toString()).put("weight", kg)
        }
        for (day in dirtyBfDates) {
            val start = day.atStartOfDay(zone).toInstant()
            val end = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
            if (start >= end) continue
            val latest = readAll(client, BodyFatRecord::class, start, end).maxByOrNull { it.time } ?: continue
            val pct = (latest.percentage.value * 10.0).roundToInt() / 10.0
            if (pct > 0) ensureMeasure(day.toString()).put("bf", pct)
        }
        for (day in dirtyMuscleDates) {
            val start = day.atStartOfDay(zone).toInstant()
            val end = minOf(now, day.plusDays(1).atStartOfDay(zone).toInstant())
            if (start >= end) continue
            val latest = readAll(client, LeanBodyMassRecord::class, start, end).maxByOrNull { it.time } ?: continue
            val kg = (latest.mass.inKilograms * 10.0).roundToInt() / 10.0
            if (kg > 0) ensureMeasure(day.toString()).put("muscle", kg)
        }

        val cardioArr = buildCardioItems(client, upsertedCardioById.values.toList())
        val deletedArr = JSArray().apply { deletedCardioIds.forEach { put(it) } }
        val wbArr = JSArray().apply { wbByDate.values.forEach { put(it) } }
        val measuresArr = JSArray().apply { measuresByDate.values.forEach { put(it) } }

        saveSyncState(context, nextToken, knownCardioIds)

        Log.i(
            "HealthConnectReader",
            "mode=incremental changes=$rawChangeCount wbDays=${wbArr.length()} measures=${measuresArr.length()} " +
                "rhrFromSleep=$rhrFromSleepCount cardio=${cardioArr.length()} deletedCardio=${deletedArr.length()}",
        )

        return JSObject()
            .put("strength", JSArray())
            .put("cardio", cardioArr)
            .put("measures", measuresArr)
            .put("wellbeing", wbArr)
            .put("deletedCardioIds", deletedArr)
            .put("syncMode", "incremental")
    }

    private fun applySleepRecord(
        rec: SleepSessionRecord,
        bestSleepMin: MutableMap<String, Int>,
        bestSleepRange: MutableMap<String, Pair<Instant, Instant>>,
        ensureWb: (String) -> JSObject,
    ) {
        val mins = Duration.between(rec.startTime, rec.endTime).toMinutes().toInt()
        if (mins < 30 || mins > 1440) return
        val wakeDate = HealthConnectMapper.toLocalDate(rec.endTime, rec.endZoneOffset)
        if (mins <= (bestSleepMin[wakeDate] ?: 0)) return

        bestSleepMin[wakeDate] = mins
        bestSleepRange[wakeDate] = rec.startTime to rec.endTime
        val wb = ensureWb(wakeDate)
            .put("sleepMin", mins)
            .put("bedTime", HealthConnectMapper.toLocalTimeHHMM(rec.startTime, rec.startZoneOffset))
            .put("wakeTime", HealthConnectMapper.toLocalTimeHHMM(rec.endTime, rec.endZoneOffset))

        var remSec = 0L
        var deepSec = 0L
        for (stage in rec.stages) {
            val sec = Duration.between(stage.startTime, stage.endTime).seconds.coerceAtLeast(0L)
            when (stage.stage) {
                SleepSessionRecord.STAGE_TYPE_REM -> remSec += sec
                SleepSessionRecord.STAGE_TYPE_DEEP -> deepSec += sec
            }
        }
        val remMin = (remSec / 60.0).roundToInt()
        val deepMin = (deepSec / 60.0).roundToInt()
        if (remMin > 0) wb.put("remMin", remMin) else wb.remove("remMin")
        if (deepMin > 0) wb.put("deepMin", deepMin) else wb.remove("deepMin")
    }

    private suspend fun fillRhrFromSleep(
        client: HealthConnectClient,
        bestSleepRange: Map<String, Pair<Instant, Instant>>,
        existingRhrDates: Set<String>,
        ensureWb: (String) -> JSObject,
    ): Int {
        val targets = bestSleepRange.entries.filter { (wakeDate, _) -> wakeDate !in existingRhrDates }
        if (targets.isEmpty()) return 0

        val semaphore = Semaphore(MAX_CONCURRENT_AGGREGATES)
        val results = coroutineScope {
            targets.map { (wakeDate, range) ->
                async {
                    semaphore.withPermit {
                        val hrAgg = client.aggregate(
                            AggregateRequest(
                                metrics = setOf(HeartRateRecord.BPM_AVG),
                                timeRangeFilter = TimeRangeFilter.between(range.first, range.second),
                            ),
                        )
                        val avgSleepHr = hrAgg[HeartRateRecord.BPM_AVG]
                        if (avgSleepHr != null && avgSleepHr > 0L) wakeDate to avgSleepHr.toInt() else null
                    }
                }
            }.awaitAll()
        }

        var count = 0
        for (pair in results) {
            if (pair == null) continue
            ensureWb(pair.first).put("rhr", pair.second)
            count++
        }
        return count
    }

    private suspend fun buildCardioItems(
        client: HealthConnectClient,
        sessions: List<ExerciseSessionRecord>,
    ): JSArray {
        val validSessions = sessions.filter { sess ->
            !HealthConnectMapper.isStrengthType(sess.exerciseType) &&
                Duration.between(sess.startTime, sess.endTime).seconds > 0L
        }
        if (validSessions.isEmpty()) return JSArray()

        val semaphore = Semaphore(MAX_CONCURRENT_AGGREGATES)
        val items = coroutineScope {
            validSessions.map { sess ->
                async {
                    semaphore.withPermit {
                        try {
                            val durMin = ((Duration.between(sess.startTime, sess.endTime).seconds / 60.0) * 10.0).roundToInt() / 10.0
                            if (durMin <= 0.0) return@withPermit null
                            val agg = client.aggregate(
                                AggregateRequest(
                                    metrics = setOf(
                                        DistanceRecord.DISTANCE_TOTAL,
                                        TotalCaloriesBurnedRecord.ENERGY_TOTAL,
                                        HeartRateRecord.BPM_AVG,
                                    ),
                                    timeRangeFilter = TimeRangeFilter.between(sess.startTime, sess.endTime),
                                ),
                            )
                            val distMeters = agg[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0
                            val kcal = agg[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories ?: 0.0
                            val avgHr = agg[HeartRateRecord.BPM_AVG] ?: 0L

                            JSObject()
                                .put("id", "hc:${sess.metadata.id}")
                                .put("ts", sess.startTime.toEpochMilli())
                                .put("date", HealthConnectMapper.toLocalDate(sess.startTime, sess.startZoneOffset))
                                .put("type", HealthConnectMapper.toRackMarkCardioType(sess.exerciseType))
                                .put("durMin", durMin)
                                .put("distKm", ((distMeters / 1000.0) * 100.0).roundToInt() / 100.0)
                                .put("avgHr", avgHr.toInt())
                                .put("kcal", kcal.roundToInt())
                        } catch (err: Exception) {
                            if (err is CancellationException) throw err
                            Log.w("HealthConnectReader", "Error agregando sesión cardio ${sess.metadata.id}: ${err.message}")
                            null
                        }
                    }
                }
            }.awaitAll()
        }

        return JSArray().apply {
            items.filterNotNull()
                .sortedBy { it.optLong("ts") }
                .forEach { put(it) }
        }
    }

    private suspend fun <T : Record> readAll(
        client: HealthConnectClient,
        recordType: KClass<T>,
        start: Instant,
        end: Instant,
    ): List<T> {
        val out = mutableListOf<T>()
        var pageToken: String? = null
        do {
            val resp = client.readRecords(
                ReadRecordsRequest(
                    recordType = recordType,
                    timeRangeFilter = TimeRangeFilter.between(start, end),
                    pageToken = pageToken,
                ),
            )
            out.addAll(resp.records)
            pageToken = resp.pageToken
        } while (pageToken != null)
        return out
    }

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun loadKnownCardioIds(context: Context): Set<String> =
        prefs(context).getStringSet(KEY_CARDIO_IDS, emptySet()) ?: emptySet()

    private fun saveSyncState(context: Context, token: String, cardioIds: Set<String>) {
        prefs(context).edit()
            .putString(KEY_CHANGES_TOKEN, token)
            .putLong(KEY_LAST_SYNC_AT, System.currentTimeMillis())
            .putStringSet(KEY_CARDIO_IDS, cardioIds.toSet())
            .apply()
    }
}
