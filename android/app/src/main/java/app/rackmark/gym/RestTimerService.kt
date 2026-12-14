package app.rackmark.gym

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Servicio en primer plano que mantiene la cuenta atrás de descanso en la notificación
 * del sistema (con soporte Live Updates en Android 16+) y programa la alarma al llegar a 0:00.
 */
class RestTimerService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var finishRunnable: Runnable? = null
    private var progressRunnable: Runnable? = null
    private var currentUntilMs: Long = 0L
    private var currentTotalSec: Int = 1
    private var currentExercise: String = "Descanso"
    private var currentRoutine: String = ""
    private var currentAccentColor: String = DEFAULT_ACCENT_HEX
    private var currentNextSetText: String = ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureChannels(this)
        when (intent?.action) {
            ACTION_START -> {
                val untilMs = intent.getLongExtra(EXTRA_UNTIL_MS, 0L)
                val exName = intent.getStringExtra(EXTRA_EXERCISE) ?: "Descanso"
                val routine = intent.getStringExtra(EXTRA_ROUTINE) ?: ""
                val accent = intent.getStringExtra(EXTRA_ACCENT_COLOR) ?: DEFAULT_ACCENT_HEX
                val nextSetText = intent.getStringExtra(EXTRA_NEXT_SET_TEXT) ?: ""
                if (untilMs <= System.currentTimeMillis()) {
                    cancelTimers()
                    cancelAlarm(this)
                    stopForegroundCompat()
                    stopSelf()
                    return START_NOT_STICKY
                }
                val remSec = ((untilMs - System.currentTimeMillis()) / 1000L).toInt().coerceAtLeast(1)
                currentUntilMs = untilMs
                currentTotalSec = remSec
                currentExercise = exName
                currentRoutine = routine
                currentAccentColor = accent
                currentNextSetText = nextSetText
                clearDoneNotification(this)
                val notif = buildRunningNotification(untilMs, exName, routine, accent, nextSetText)
                startForegroundCompat(notif)
                scheduleFinishCallback(untilMs)
                scheduleProgressTick()
                scheduleAlarm(this, untilMs, exName, accent)
            }

            ACTION_PAUSE -> {
                val remSec = intent.getIntExtra(EXTRA_REM_SEC, 0)
                val exName = intent.getStringExtra(EXTRA_EXERCISE) ?: "Descanso"
                val routine = intent.getStringExtra(EXTRA_ROUTINE) ?: ""
                val accent = intent.getStringExtra(EXTRA_ACCENT_COLOR) ?: DEFAULT_ACCENT_HEX
                val nextSetText = intent.getStringExtra(EXTRA_NEXT_SET_TEXT) ?: ""
                currentUntilMs = 0L
                if (currentTotalSec < remSec) currentTotalSec = remSec.coerceAtLeast(1)
                currentExercise = exName
                currentRoutine = routine
                currentAccentColor = accent
                currentNextSetText = nextSetText
                cancelTimers()
                cancelAlarm(this)
                val notif = buildPausedNotification(remSec, exName, routine, accent, nextSetText)
                startForegroundCompat(notif)
            }

            ACTION_NOTIF_MINUS15 -> {
                RestTimerPlugin.emitAction("adjust", -15)
                if (currentUntilMs > 0L) {
                    val nextUntil = currentUntilMs - 15_000L
                    if (nextUntil <= System.currentTimeMillis()) {
                        completeTimer()
                        return START_NOT_STICKY
                    }
                    currentUntilMs = nextUntil
                    startForegroundCompat(
                        buildRunningNotification(
                            nextUntil,
                            currentExercise,
                            currentRoutine,
                            currentAccentColor,
                            currentNextSetText,
                        ),
                    )
                    scheduleFinishCallback(nextUntil)
                    scheduleProgressTick()
                    scheduleAlarm(this, nextUntil, currentExercise, currentAccentColor)
                }
            }

            ACTION_NOTIF_PLUS15 -> {
                RestTimerPlugin.emitAction("adjust", 15)
                if (currentUntilMs > 0L) {
                    val nextUntil = maxOf(System.currentTimeMillis(), currentUntilMs) + 15_000L
                    val nextRemSec = ((nextUntil - System.currentTimeMillis()) / 1000L).toInt().coerceAtLeast(1)
                    currentUntilMs = nextUntil
                    currentTotalSec = maxOf(currentTotalSec + 15, nextRemSec)
                    startForegroundCompat(
                        buildRunningNotification(
                            nextUntil,
                            currentExercise,
                            currentRoutine,
                            currentAccentColor,
                            currentNextSetText,
                        ),
                    )
                    scheduleFinishCallback(nextUntil)
                    scheduleProgressTick()
                    scheduleAlarm(this, nextUntil, currentExercise, currentAccentColor)
                }
            }

            ACTION_NOTIF_SKIP -> {
                RestTimerPlugin.emitAction("skip", 0)
                currentUntilMs = 0L
                cancelTimers()
                cancelAlarm(this)
                stopForegroundCompat()
                stopSelf()
            }

            ACTION_CANCEL -> {
                currentUntilMs = 0L
                cancelTimers()
                cancelAlarm(this)
                clearDoneNotification(this)
                stopForegroundCompat()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        cancelTimers()
        cancelAlarm(this)
        super.onDestroy()
    }

    private fun scheduleFinishCallback(untilMs: Long) {
        cancelFinishCallback()
        val delayMs = (untilMs - System.currentTimeMillis()).coerceAtLeast(0L)
        val runnable = Runnable { completeTimer() }
        finishRunnable = runnable
        handler.postDelayed(runnable, delayMs)
    }

    private fun cancelFinishCallback() {
        finishRunnable?.let { handler.removeCallbacks(it) }
        finishRunnable = null
    }

    private fun nextSecondBoundaryDelayMs(): Long {
        val remMs = currentUntilMs - System.currentTimeMillis()
        if (remMs <= 0L) return 0L
        val mod = remMs % 1_000L
        return if (mod < 40L) mod + 1_000L else mod
    }

    private fun scheduleProgressTick() {
        cancelProgressTick()
        if (Build.VERSION.SDK_INT < 36 || currentUntilMs <= System.currentTimeMillis()) return
        val runnable = object : Runnable {
            override fun run() {
                if (currentUntilMs <= System.currentTimeMillis()) return
                val mgr = getSystemService(NotificationManager::class.java) ?: return
                mgr.notify(
                    ONGOING_NOTIF_ID,
                    buildRunningNotification(
                        currentUntilMs,
                        currentExercise,
                        currentRoutine,
                        currentAccentColor,
                        currentNextSetText,
                    ),
                )
                handler.postDelayed(this, nextSecondBoundaryDelayMs())
            }
        }
        progressRunnable = runnable
        handler.postDelayed(runnable, nextSecondBoundaryDelayMs())
    }

    private fun cancelProgressTick() {
        progressRunnable?.let { handler.removeCallbacks(it) }
        progressRunnable = null
    }

    private fun cancelTimers() {
        cancelFinishCallback()
        cancelProgressTick()
    }

    private fun completeTimer() {
        val expiredUntilMs = currentUntilMs
        currentUntilMs = 0L
        cancelTimers()
        cancelAlarm(this)
        if (expiredUntilMs > 0L) {
            handleAlarmExpired(this, currentExercise, currentAccentColor, expiredUntilMs)
        } else {
            stopForegroundCompat()
            stopSelf()
        }
    }

    private fun startForegroundCompat(notification: Notification) {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        ServiceCompat.startForeground(this, ONGOING_NOTIF_ID, notification, type)
    }

    private fun stopForegroundCompat() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    }

    private fun launchAppPendingIntent(): PendingIntent {
        val launch = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            this,
            REQ_OPEN,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun serviceActionIntent(action: String, reqCode: Int): PendingIntent {
        val i = Intent(this, RestTimerService::class.java).setAction(action)
        return PendingIntent.getService(
            this,
            reqCode,
            i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun buildRunningNotification(
        untilMs: Long,
        exName: String,
        routineName: String,
        accentColor: String,
        nextSetText: String,
    ): Notification {
        val colorInt = parseColorSafe(accentColor)
        val bodyText = nextSetText.ifBlank { "Siguiente serie cuando termine" }
        if (Build.VERSION.SDK_INT >= 36) {
            val total = currentTotalSec.coerceAtLeast(1)
            val remSec = ((untilMs - System.currentTimeMillis()) / 1000L).toInt().coerceIn(0, total)
            val elapsedSec = (total - remSec).coerceIn(0, total)
            val progressStyle = Notification.ProgressStyle()
                .setStyledByProgress(true)
                .setProgress(elapsedSec)
                .setProgressSegments(
                    listOf(Notification.ProgressStyle.Segment(total).setColor(colorInt)),
                )
            val builder = Notification.Builder(this, CHANNEL_ONGOING)
                .setSmallIcon(R.drawable.ic_stat_rackmark)
                .setContentTitle("Descanso · $exName")
                .setContentText(bodyText)
                .setColor(colorInt)
                .setOngoing(true)
                .setRequestPromotedOngoing(true)
                .setStyle(progressStyle)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_STOPWATCH)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setShowWhen(true)
                .setWhen(untilMs)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setContentIntent(launchAppPendingIntent())
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "-15s",
                        serviceActionIntent(ACTION_NOTIF_MINUS15, REQ_MINUS15),
                    ).build(),
                )
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "+15s",
                        serviceActionIntent(ACTION_NOTIF_PLUS15, REQ_PLUS15),
                    ).build(),
                )
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "Omitir",
                        serviceActionIntent(ACTION_NOTIF_SKIP, REQ_SKIP),
                    ).build(),
                )
            if (routineName.isNotBlank()) {
                builder.setSubText(routineName)
            }
            val notif = builder.build()
            val mgr = getSystemService(NotificationManager::class.java)
            Log.i(
                "RestTimerService",
                "liveUpdate promotable=${notif.hasPromotableCharacteristics()} canPostPromoted=${mgr?.canPostPromotedNotifications()}",
            )
            return notif
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_rackmark)
            .setContentTitle("Descanso · $exName")
            .setContentText(bodyText)
            .setColor(colorInt)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setWhen(untilMs)
            .setUsesChronometer(true)
            .setContentIntent(launchAppPendingIntent())
            .addAction(0, "-15s", serviceActionIntent(ACTION_NOTIF_MINUS15, REQ_MINUS15))
            .addAction(0, "+15s", serviceActionIntent(ACTION_NOTIF_PLUS15, REQ_PLUS15))
            .addAction(0, "Omitir", serviceActionIntent(ACTION_NOTIF_SKIP, REQ_SKIP))
        if (routineName.isNotBlank()) {
            builder.setSubText(routineName)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setChronometerCountDown(true)
        }
        return builder.build()
    }

    private fun buildPausedNotification(
        remSec: Int,
        exName: String,
        routineName: String,
        accentColor: String,
        nextSetText: String,
    ): Notification {
        val colorInt = parseColorSafe(accentColor)
        val min = remSec / 60
        val sec = remSec % 60
        val label = String.format("%d:%02d", min, sec)
        val pausedText = if (nextSetText.isNotBlank()) "Quedan $label · $nextSetText" else "Quedan $label"
        if (Build.VERSION.SDK_INT >= 36) {
            val total = maxOf(currentTotalSec, remSec).coerceAtLeast(1)
            val elapsedSec = (total - remSec).coerceIn(0, total)
            val progressStyle = Notification.ProgressStyle()
                .setStyledByProgress(true)
                .setProgress(elapsedSec)
                .setProgressSegments(
                    listOf(Notification.ProgressStyle.Segment(total).setColor(colorInt)),
                )
            val builder = Notification.Builder(this, CHANNEL_ONGOING)
                .setSmallIcon(R.drawable.ic_stat_rackmark)
                .setContentTitle("Descanso en pausa · $exName")
                .setContentText(pausedText)
                .setColor(colorInt)
                .setOngoing(true)
                .setRequestPromotedOngoing(true)
                .setStyle(progressStyle)
                .setShortCriticalText(label)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_STOPWATCH)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(launchAppPendingIntent())
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "Omitir",
                        serviceActionIntent(ACTION_NOTIF_SKIP, REQ_SKIP),
                    ).build(),
                )
            if (routineName.isNotBlank()) {
                builder.setSubText(routineName)
            }
            return builder.build()
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_rackmark)
            .setContentTitle("Descanso en pausa · $exName")
            .setContentText(pausedText)
            .setColor(colorInt)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(launchAppPendingIntent())
            .addAction(0, "Omitir", serviceActionIntent(ACTION_NOTIF_SKIP, REQ_SKIP))
        if (routineName.isNotBlank()) {
            builder.setSubText(routineName)
        }
        return builder.build()
    }

    companion object {
        private const val LEGACY_CHANNEL_ONGOING = "rackmark_rest_ongoing"
        const val CHANNEL_ONGOING = "rackmark_rest_ongoing_v2"
        const val CHANNEL_DONE = "rackmark_rest_done"
        const val ONGOING_NOTIF_ID = 4101
        const val DONE_NOTIF_ID = 4102
        const val DEFAULT_ACCENT_HEX = "#2DD4BF"
        private const val DEFAULT_ACCENT_COLOR = 0xFF2DD4BF.toInt()

        const val ACTION_START = "app.rackmark.gym.action.REST_START"
        const val ACTION_PAUSE = "app.rackmark.gym.action.REST_PAUSE"
        const val ACTION_CANCEL = "app.rackmark.gym.action.REST_CANCEL"
        const val ACTION_NOTIF_MINUS15 = "app.rackmark.gym.action.REST_MINUS15"
        const val ACTION_NOTIF_PLUS15 = "app.rackmark.gym.action.REST_PLUS15"
        const val ACTION_NOTIF_SKIP = "app.rackmark.gym.action.REST_SKIP"

        const val EXTRA_UNTIL_MS = "untilMs"
        const val EXTRA_REM_SEC = "remSec"
        const val EXTRA_EXERCISE = "exerciseName"
        const val EXTRA_ROUTINE = "routineName"
        const val EXTRA_ACCENT_COLOR = "accentColor"
        const val EXTRA_NEXT_SET_TEXT = "nextSetText"

        private const val REQ_OPEN = 10
        private const val REQ_PLUS15 = 11
        private const val REQ_SKIP = 12
        private const val REQ_ALARM = 13
        private const val REQ_MINUS15 = 14

        @Volatile
        private var lastCompletedUntilMs: Long = 0L

        private fun parseColorSafe(hex: String?): Int {
            if (hex.isNullOrBlank()) return DEFAULT_ACCENT_COLOR
            return try {
                Color.parseColor(hex)
            } catch (_: IllegalArgumentException) {
                DEFAULT_ACCENT_COLOR
            }
        }

        fun start(
            context: Context,
            untilMs: Long,
            exName: String,
            routineName: String = "",
            accentColor: String = DEFAULT_ACCENT_HEX,
            nextSetText: String = "",
        ) {
            val intent = Intent(context, RestTimerService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_UNTIL_MS, untilMs)
                putExtra(EXTRA_EXERCISE, exName)
                putExtra(EXTRA_ROUTINE, routineName)
                putExtra(EXTRA_ACCENT_COLOR, accentColor)
                putExtra(EXTRA_NEXT_SET_TEXT, nextSetText)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun pause(
            context: Context,
            remSec: Int,
            exName: String,
            routineName: String = "",
            accentColor: String = DEFAULT_ACCENT_HEX,
            nextSetText: String = "",
        ) {
            val intent = Intent(context, RestTimerService::class.java).apply {
                action = ACTION_PAUSE
                putExtra(EXTRA_REM_SEC, remSec)
                putExtra(EXTRA_EXERCISE, exName)
                putExtra(EXTRA_ROUTINE, routineName)
                putExtra(EXTRA_ACCENT_COLOR, accentColor)
                putExtra(EXTRA_NEXT_SET_TEXT, nextSetText)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun cancel(context: Context) {
            cancelAlarm(context)
            clearDoneNotification(context)
            context.stopService(Intent(context, RestTimerService::class.java))
        }

        fun handleAlarmExpired(
            context: Context,
            exName: String,
            accentColor: String = DEFAULT_ACCENT_HEX,
            untilMs: Long = 0L,
        ) {
            synchronized(this) {
                if (untilMs > 0L && untilMs == lastCompletedUntilMs) return
                if (untilMs > 0L) lastCompletedUntilMs = untilMs
            }
            showFinishedNotification(context, exName, accentColor)
            context.stopService(Intent(context, RestTimerService::class.java))
        }

        fun showFinishedNotification(
            context: Context,
            exName: String,
            accentColor: String = DEFAULT_ACCENT_HEX,
        ) {
            ensureChannels(context)
            val launch = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pi = PendingIntent.getActivity(
                context,
                REQ_OPEN,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notif = NotificationCompat.Builder(context, CHANNEL_DONE)
                .setSmallIcon(R.drawable.ic_stat_rackmark)
                .setContentTitle("¡Descanso terminado!")
                .setContentText("Toca empezar la siguiente serie de $exName")
                .setColor(parseColorSafe(accentColor))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(pi)
                .build()
            val mgr = context.getSystemService(NotificationManager::class.java)
            mgr?.notify(DONE_NOTIF_ID, notif)
        }

        private fun ensureChannels(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val mgr = context.getSystemService(NotificationManager::class.java) ?: return
            mgr.deleteNotificationChannel(LEGACY_CHANNEL_ONGOING)
            if (mgr.getNotificationChannel(CHANNEL_ONGOING) == null) {
                val ongoing = NotificationChannel(
                    CHANNEL_ONGOING,
                    "Temporizador de descanso",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = "Muestra la cuenta atrás del descanso activo mientras entrenas."
                    setShowBadge(false)
                    setSound(null, null)
                    enableVibration(false)
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                }
                mgr.createNotificationChannel(ongoing)
            }
            if (mgr.getNotificationChannel(CHANNEL_DONE) == null) {
                val done = NotificationChannel(
                    CHANNEL_DONE,
                    "Aviso fin de descanso",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Sonido y vibración al terminar el tiempo de descanso."
                    enableVibration(true)
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                }
                mgr.createNotificationChannel(done)
            }
        }

        private fun clearDoneNotification(context: Context) {
            context.getSystemService(NotificationManager::class.java)?.cancel(DONE_NOTIF_ID)
        }

        private fun alarmPendingIntent(
            context: Context,
            exName: String,
            accentColor: String,
            untilMs: Long,
        ): PendingIntent {
            val intent = Intent(context, RestTimerAlarmReceiver::class.java).apply {
                putExtra(EXTRA_EXERCISE, exName)
                putExtra(EXTRA_ACCENT_COLOR, accentColor)
                putExtra(EXTRA_UNTIL_MS, untilMs)
            }
            return PendingIntent.getBroadcast(
                context,
                REQ_ALARM,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }

        private fun scheduleAlarm(
            context: Context,
            untilMs: Long,
            exName: String,
            accentColor: String,
        ) {
            val mgr = context.getSystemService(AlarmManager::class.java) ?: return
            val pi = alarmPendingIntent(context, exName, accentColor, untilMs)
            val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || mgr.canScheduleExactAlarms()
            if (canExact) {
                mgr.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, untilMs, pi)
            } else {
                mgr.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, untilMs, pi)
            }
        }

        private fun cancelAlarm(context: Context) {
            val mgr = context.getSystemService(AlarmManager::class.java) ?: return
            mgr.cancel(alarmPendingIntent(context, "", DEFAULT_ACCENT_HEX, 0L))
        }
    }
}
