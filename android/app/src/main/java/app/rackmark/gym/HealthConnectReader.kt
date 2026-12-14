package app.rackmark.gym

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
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
import androidx.health.connect.client.request.AggregateGroupByDurationRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlin.reflect.KClass

/** Lector de datos biométricos y cardio desde Android Health Connect. */
object HealthConnectReader {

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

    suspend fun hasAllPermissions(context: Context): Boolean {
        if (!availability(context).available) return false
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        return granted.containsAll(READ_PERMISSIONS)
    }

    suspend fun readPayload(context: Context, days: Int): JSObject {
        val client = HealthConnectClient.getOrCreate(context)
        val clampedDays = days.coerceIn(1, 365)
        val end = Instant.now()
        val start = LocalDate.now().minusDays(clampedDays.toLong()).atStartOfDay(ZoneId.systemDefault()).toInstant()

        val wbByDate = linkedMapOf<String, JSObject>()
        fun ensureWb(date: String): JSObject =
            wbByDate.getOrPut(date) { JSObject().put("date", date) }

        // 1. Pasos diarios agregados por día natural
        val stepsBuckets = client.aggregateGroupByDuration(
            AggregateGroupByDurationRequest(
                metrics = setOf(StepsRecord.COUNT_TOTAL),
                timeRangeFilter = TimeRangeFilter.between(start, end),
                timeRangeSlicer = Duration.ofDays(1),
            ),
        )
        for (bucket in stepsBuckets) {
            val count = bucket.result[StepsRecord.COUNT_TOTAL] ?: continue
            if (count <= 0L) continue
            val date = HealthConnectMapper.toLocalDate(bucket.startTime, null)
            val prev = ensureWb(date).optInt("steps", 0)
            ensureWb(date).put("steps", maxOf(prev, count.toInt()))
        }

        // 2. Sueño (se queda la sesión principal más larga de cada día al despertar)
        val bestSleepMin = mutableMapOf<String, Int>()
        val bestSleepRange = mutableMapOf<String, Pair<Instant, Instant>>()
        val sleepRecords = readAll(client, SleepSessionRecord::class, start, end)
        for (rec in sleepRecords) {
            val mins = Duration.between(rec.startTime, rec.endTime).toMinutes().toInt()
            if (mins < 30 || mins > 1440) continue
            val wakeDate = HealthConnectMapper.toLocalDate(rec.endTime, rec.endZoneOffset)
            if (mins > (bestSleepMin[wakeDate] ?: 0)) {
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
        }

        // 3. FC en reposo y HRV diaria (media diaria si hay varias muestras; fallback nocturno para RHR)
        val rhrAcc = mutableMapOf<String, MutableList<Long>>()
        val rhrRecords = readAll(client, RestingHeartRateRecord::class, start, end)
        for (rec in rhrRecords) {
            val date = HealthConnectMapper.toLocalDate(rec.time, rec.zoneOffset)
            rhrAcc.getOrPut(date) { mutableListOf() }.add(rec.beatsPerMinute)
        }
        for ((date, vals) in rhrAcc) {
            ensureWb(date).put("rhr", vals.average().roundToInt())
        }
        var rhrFromSleepCount = 0
        for ((wakeDate, range) in bestSleepRange) {
            if (wakeDate in rhrAcc) continue
            val hrAgg = client.aggregate(
                AggregateRequest(
                    metrics = setOf(HeartRateRecord.BPM_AVG),
                    timeRangeFilter = TimeRangeFilter.between(range.first, range.second),
                ),
            )
            val avgSleepHr = hrAgg[HeartRateRecord.BPM_AVG]
            if (avgSleepHr != null && avgSleepHr > 0L) {
                ensureWb(wakeDate).put("rhr", avgSleepHr.toInt())
                rhrFromSleepCount++
            }
        }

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

        // 5. Sesiones de ejercicio / cardio
        val cardioArr = JSArray()
        for (sess in readAll(client, ExerciseSessionRecord::class, start, end)) {
            if (HealthConnectMapper.isStrengthType(sess.exerciseType)) continue
            val durMin = ((Duration.between(sess.startTime, sess.endTime).toSeconds() / 60.0) * 10.0).roundToInt() / 10.0
            if (durMin <= 0.0) continue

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

            val item = JSObject()
                .put("id", "hc:${sess.metadata.id}")
                .put("ts", sess.startTime.toEpochMilli())
                .put("date", HealthConnectMapper.toLocalDate(sess.startTime, sess.startZoneOffset))
                .put("type", HealthConnectMapper.toRackMarkCardioType(sess.exerciseType))
                .put("durMin", durMin)
                .put("distKm", ((distMeters / 1000.0) * 100.0).roundToInt() / 100.0)
                .put("avgHr", avgHr.toInt())
                .put("kcal", kcal.roundToInt())
            cardioArr.put(item)
        }

        val wbArr = JSArray().apply { wbByDate.values.forEach { put(it) } }
        val measuresArr = JSArray().apply { measuresByDate.values.forEach { put(it) } }

        Log.i(
            "HealthConnectReader",
            "days=$clampedDays stepsBuckets=${stepsBuckets.size} sleepRecords=${sleepRecords.size} " +
                "rhrRecords=${rhrRecords.size} rhrFromSleep=$rhrFromSleepCount hrvRecords=${hrvRecords.size} " +
                "weightRecords=${weightRecords.size} bfRecords=${bfRecords.size} muscleRecords=${muscleRecords.size} " +
                "cardioSessions=${cardioArr.length()}",
        )

        return JSObject()
            .put("strength", JSArray())
            .put("cardio", cardioArr)
            .put("measures", measuresArr)
            .put("wellbeing", wbArr)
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
}
