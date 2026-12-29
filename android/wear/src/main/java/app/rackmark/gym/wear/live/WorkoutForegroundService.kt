package app.rackmark.gym.wear.live

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.health.services.client.ExerciseClient
import androidx.health.services.client.ExerciseUpdateCallback
import androidx.health.services.client.HealthServices
import androidx.health.services.client.data.Availability
import androidx.health.services.client.data.DataType
import androidx.health.services.client.data.ExerciseConfig
import androidx.health.services.client.data.ExerciseLapSummary
import androidx.health.services.client.data.ExerciseType
import androidx.health.services.client.data.ExerciseUpdate
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import app.rackmark.gym.wear.MainActivity
import app.rackmark.gym.wear.R
import app.rackmark.gym.wear.sync.WearLiveSyncBridge
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Servicio en primer plano que mantiene vivo el entrenamiento de fuerza:
 * - Publica `OngoingActivity` en la esfera del reloj con cronómetro activo.
 * - Captura frecuencia cardíaca en tiempo real vía Health Services (`STRENGTH_TRAINING`).
 * - Vigila el descanso y dispara vibración háptica al llegar a cero.
 */
class WorkoutForegroundService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var exerciseClient: ExerciseClient? = null
    private var exerciseStarted = false
    @Volatile
    private var exerciseStarting = false
    private var restWatchJob: Job? = null
    private var callbackRegistered = false

    private val exerciseCallback = object : ExerciseUpdateCallback {
        override fun onExerciseUpdateReceived(update: ExerciseUpdate) {
            val hrPoints = update.latestMetrics.getData(DataType.HEART_RATE_BPM)
            val latest = hrPoints.lastOrNull()?.value?.toInt()
            if (latest != null) {
                ActiveSessionStore.recordHeartRate(latest)
                ActiveSessionStore.session.value?.let { current ->
                    WearLiveSyncBridge.maybeSendHrPulse(applicationContext, current)
                }
            }
        }

        override fun onLapSummaryReceived(lapSummary: ExerciseLapSummary) = Unit
        override fun onRegistered() = Unit
        override fun onRegistrationFailed(throwable: Throwable) = Unit
        override fun onAvailabilityChanged(dataType: DataType<*, *>, availability: Availability) = Unit
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ActiveSessionStore.ensureLoaded(this)
        ensureChannels()
        startForegroundSafely()
        startRestWatcher()
        serviceScope.launch { startHealthExerciseIfPossible() }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                serviceScope.launch {
                    endHealthExercise()
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }
            ACTION_PAUSE -> {
                serviceScope.launch { pauseHealthExercise() }
                updateOngoingNotification()
            }
            ACTION_RESUME -> {
                serviceScope.launch { resumeHealthExercise() }
                updateOngoingNotification()
            }
            else -> {
                updateOngoingNotification()
                if (!exerciseStarted && !exerciseStarting) {
                    serviceScope.launch { startHealthExerciseIfPossible() }
                }
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        restWatchJob?.cancel()
        if (callbackRegistered) {
            runCatching { exerciseClient?.clearUpdateCallbackAsync(exerciseCallback) }
            callbackRegistered = false
        }
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun ensureChannels() {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val ongoingChannel = NotificationChannel(
            CHANNEL_ONGOING,
            "Entreno en curso",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            setShowBadge(false)
        }
        val restChannel = NotificationChannel(
            CHANNEL_REST,
            "Fin de descanso",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            enableVibration(true)
        }
        manager.createNotificationChannel(ongoingChannel)
        manager.createNotificationChannel(restChannel)
    }

    private fun buildNotificationBuilder(title: String): NotificationCompat.Builder {
        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ONGOING)
            .setContentTitle("RackMark")
            .setContentText(title)
            .setSmallIcon(R.drawable.ic_launcher_rackmark_mono)
            .setColor(ContextCompat.getColor(this, R.color.polar_ongoing_accent))
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pendingIntent)

        val session = ActiveSessionStore.session.value
        val elapsedMs = if (session != null) {
            session.elapsedSec(System.currentTimeMillis()) * 1000L
        } else {
            0L
        }
        val statusTemplate = if (session?.isPaused == true) {
            Status.Builder()
                .addTemplate("#title# · Pausa")
                .addPart("title", Status.TextPart(title))
                .build()
        } else {
            Status.Builder()
                .addTemplate("#title# · #time#")
                .addPart("title", Status.TextPart(title))
                .addPart("time", Status.StopwatchPart(SystemClock.elapsedRealtime() - elapsedMs))
                .build()
        }

        OngoingActivity.Builder(applicationContext, NOTIFICATION_ID, builder)
            .setStaticIcon(R.drawable.ic_launcher_rackmark_mono)
            .setTouchIntent(pendingIntent)
            .setStatus(statusTemplate)
            .build()
            .apply(applicationContext)

        return builder
    }

    private fun startForegroundSafely() {
        val title = ActiveSessionStore.session.value?.day ?: "Entreno"
        val notification = buildNotificationBuilder(title).build()
        val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE &&
            WearPermissions.hasHealthForegroundPermission(this)
        ) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
        } else {
            0
        }
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgsType)
        } catch (_: SecurityException) {
            runCatching { ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, 0) }
        }
    }

    private fun updateOngoingNotification() {
        val session = ActiveSessionStore.session.value ?: return
        val notification = buildNotificationBuilder(session.day).build()
        val manager = getSystemService(NotificationManager::class.java)
        runCatching { manager?.notify(NOTIFICATION_ID, notification) }
    }

    private fun startRestWatcher() {
        restWatchJob?.cancel()
        restWatchJob = serviceScope.launch {
            while (isActive) {
                val session = ActiveSessionStore.session.value
                val rest = session?.rest
                if (session != null && rest != null && !session.isPaused && rest.pausedRemainingSec == null) {
                    val now = System.currentTimeMillis()
                    if (now >= rest.untilMs) {
                        ActiveSessionStore.update(applicationContext) { current ->
                            LiveWorkoutEngine.onRestExpired(current, now)
                        }
                        vibrateRestFinished()
                    }
                }
                delay(1000L)
            }
        }
    }

    private suspend fun startHealthExerciseIfPossible() {
        if (exerciseStarted || exerciseStarting) return
        if (!WearPermissions.hasHeartRatePermission(this)) return
        val client = runCatching { HealthServices.getClient(this).exerciseClient }.getOrNull() ?: return
        exerciseClient = client
        exerciseStarting = true

        try {
            val capabilities = client.getCapabilitiesAsync().awaitResult()
            val strengthCaps = capabilities.getExerciseTypeCapabilities(ExerciseType.STRENGTH_TRAINING)
            if (!strengthCaps.supportedDataTypes.contains(DataType.HEART_RATE_BPM)) {
                return
            }

            if (!callbackRegistered) {
                client.setUpdateCallback(ContextCompat.getMainExecutor(this), exerciseCallback)
                callbackRegistered = true
            }

            val config = ExerciseConfig.builder(ExerciseType.STRENGTH_TRAINING)
                .setDataTypes(setOf(DataType.HEART_RATE_BPM))
                .setIsAutoPauseAndResumeEnabled(false)
                .setIsGpsEnabled(false)
                .build()
            client.startExerciseAsync(config).awaitResult()
            exerciseStarted = true
        } catch (_: Exception) {
            // Degradación silenciosa si el sensor no está disponible o se rechazó la sesión.
        } finally {
            exerciseStarting = false
        }
    }

    private suspend fun pauseHealthExercise() {
        if (!exerciseStarted) return
        runCatching { exerciseClient?.pauseExerciseAsync()?.awaitResult() }
    }

    private suspend fun resumeHealthExercise() {
        if (!exerciseStarted) return
        runCatching { exerciseClient?.resumeExerciseAsync()?.awaitResult() }
    }

    private suspend fun endHealthExercise() {
        if (exerciseStarted) {
            runCatching { exerciseClient?.endExerciseAsync()?.awaitResult() }
            exerciseStarted = false
        }
        if (callbackRegistered) {
            runCatching { exerciseClient?.clearUpdateCallbackAsync(exerciseCallback)?.awaitResult() }
            callbackRegistered = false
        }
    }

    private fun vibrateRestFinished() {
        val vibrator: Vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getSystemService(VibratorManager::class.java)?.defaultVibrator ?: return
        } else {
            @Suppress("DEPRECATION")
            (getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator) ?: return
        }
        val pattern = longArrayOf(0L, 180L, 90L, 260L)
        val effect = if (vibrator.hasAmplitudeControl()) {
            VibrationEffect.createWaveform(pattern, intArrayOf(0, 255, 0, 255), -1)
        } else {
            VibrationEffect.createWaveform(pattern, -1)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val attrs = VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM)
            runCatching { vibrator.vibrate(effect, attrs) }
        } else {
            runCatching { vibrator.vibrate(effect) }
        }
    }

    private suspend fun <T> ListenableFuture<T>.awaitResult(): T =
        suspendCancellableCoroutine { cont ->
            addListener(
                {
                    try {
                        cont.resume(get())
                    } catch (e: Exception) {
                        cont.resumeWithException(e.cause ?: e)
                    }
                },
                { runnable -> runnable.run() },
            )
            cont.invokeOnCancellation { cancel(true) }
        }

    companion object {
        private const val CHANNEL_ONGOING = "rackmark_live_workout"
        private const val CHANNEL_REST = "rackmark_rest_alerts"
        private const val NOTIFICATION_ID = 4201
        private const val ACTION_START = "app.rackmark.gym.wear.action.START"
        private const val ACTION_PAUSE = "app.rackmark.gym.wear.action.PAUSE"
        private const val ACTION_RESUME = "app.rackmark.gym.wear.action.RESUME"
        private const val ACTION_STOP = "app.rackmark.gym.wear.action.STOP"

        fun start(context: Context) {
            val intent = Intent(context, WorkoutForegroundService::class.java).setAction(ACTION_START)
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }

        fun pause(context: Context) {
            val intent = Intent(context, WorkoutForegroundService::class.java).setAction(ACTION_PAUSE)
            runCatching { context.startService(intent) }
        }

        fun resume(context: Context) {
            val intent = Intent(context, WorkoutForegroundService::class.java).setAction(ACTION_RESUME)
            runCatching { context.startService(intent) }
        }

        fun stop(context: Context) {
            val intent = Intent(context, WorkoutForegroundService::class.java).setAction(ACTION_STOP)
            runCatching { context.startService(intent) }
        }
    }
}
