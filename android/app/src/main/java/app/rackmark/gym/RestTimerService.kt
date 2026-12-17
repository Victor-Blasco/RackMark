package app.rackmark.gym

import android.app.AlarmManager
import android.app.ForegroundServiceStartNotAllowedException
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.Locale

/**
 * Servicio en primer plano que mantiene la cuenta atrás de descanso en la notificación
 * del sistema (con soporte Live Updates en Android 16+) y programa la alarma al llegar a 0:00.
 */
class RestTimerService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private val notificationManager: NotificationManager? by lazy {
        getSystemService(NotificationManager::class.java)
    }
    private val openAppIntent: PendingIntent by lazy { launchAppPendingIntent() }
    private val minus15Intent: PendingIntent by lazy { serviceActionIntent(ACTION_NOTIF_MINUS15, REQ_MINUS15) }
    private val plus15Intent: PendingIntent by lazy { serviceActionIntent(ACTION_NOTIF_PLUS15, REQ_PLUS15) }
    private val skipIntent: PendingIntent by lazy { serviceActionIntent(ACTION_NOTIF_SKIP, REQ_SKIP) }
    private var finishRunnable: Runnable? = null
    private var progressRunnable: Runnable? = null
    private var pendingActionNotifyRunnable: Runnable? = null
    private var pendingAlarmRunnable: Runnable? = null
    private var isForegroundActive: Boolean = false
    private var lastNotifyElapsedMs: Long = 0L
    private var lastActionNotifyElapsedMs: Long = 0L
    private var recentActionBurstCount: Int = 0
    private var lastNotifiedElapsedSec: Int = -1
    private var currentUntilMs: Long = 0L
    private var currentBaseTotalSec: Int = 1
    private var currentTotalSec: Int = 1
    private var currentExercise: String = "Descanso"
    private var currentRoutine: String = ""
    private var currentAccentColor: String = DEFAULT_ACCENT_HEX
    private var currentNextSetText: String = ""
    private var currentFinishedText: String = ""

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
                val incomingTotal = intent.getIntExtra(EXTRA_TOTAL_SEC, 0)
                val finishedText = intent.getStringExtra(EXTRA_FINISHED_TEXT) ?: ""
                if (untilMs <= System.currentTimeMillis()) {
                    if (!isForegroundActive) {
                        startForegroundCompat(
                            buildRunningNotification(
                                System.currentTimeMillis() + 1_000L,
                                exName,
                                routine,
                                accent,
                                nextSetText,
                            ),
                        )
                    }
                    cancelPendingActionNotify()
                    cancelPendingAlarmSchedule()
                    cancelTimers()
                    cancelAlarm(this)
                    stopForegroundCompat()
                    stopSelf()
                    return START_NOT_STICKY
                }
                val remSec = ((untilMs - System.currentTimeMillis()) / 1000L).toInt().coerceAtLeast(1)
                currentUntilMs = untilMs
                currentBaseTotalSec = if (incomingTotal > 0) incomingTotal else remSec
                currentTotalSec = maxOf(currentBaseTotalSec, remSec)
                currentExercise = exName
                currentRoutine = routine
                currentAccentColor = accent
                currentNextSetText = nextSetText
                currentFinishedText = finishedText
                lastNotifiedElapsedSec = -1
                cancelPendingActionNotify()
                cancelPendingAlarmSchedule()
                clearDoneNotification(this)
                if (isForegroundActive) {
                    scheduleActionNotify()
                } else {
                    postRunningNotificationNow(isUserAction = false)
                }
                scheduleFinishCallback(untilMs)
                scheduleProgressTick()
                scheduleAlarm(this, untilMs, exName, accent, finishedText)
            }

            ACTION_PAUSE -> {
                val remSec = intent.getIntExtra(EXTRA_REM_SEC, 0)
                if (remSec <= 0) {
                    currentUntilMs = 0L
                    lastNotifiedElapsedSec = -1
                    cancelPendingActionNotify()
                    cancelPendingAlarmSchedule()
                    cancelTimers()
                    cancelAlarm(this)
                    clearDoneNotification(this)
                    stopForegroundCompat()
                    stopSelf()
                    return START_NOT_STICKY
                }
                val exName = intent.getStringExtra(EXTRA_EXERCISE) ?: "Descanso"
                val routine = intent.getStringExtra(EXTRA_ROUTINE) ?: ""
                val accent = intent.getStringExtra(EXTRA_ACCENT_COLOR) ?: DEFAULT_ACCENT_HEX
                val nextSetText = intent.getStringExtra(EXTRA_NEXT_SET_TEXT) ?: ""
                val incomingTotal = intent.getIntExtra(EXTRA_TOTAL_SEC, 0)
                val finishedText = intent.getStringExtra(EXTRA_FINISHED_TEXT) ?: ""
                currentUntilMs = 0L
                if (incomingTotal > 0) currentBaseTotalSec = incomingTotal
                currentTotalSec = maxOf(currentBaseTotalSec, remSec).coerceAtLeast(1)
                currentExercise = exName
                currentRoutine = routine
                currentAccentColor = accent
                currentNextSetText = nextSetText
                currentFinishedText = finishedText
                lastNotifiedElapsedSec = -1
                cancelPendingActionNotify()
                cancelPendingAlarmSchedule()
                cancelTimers()
                cancelAlarm(this)
                clearDoneNotification(this)
                postOngoingForegroundOrNotify(buildPausedNotification(remSec, exName, routine, accent, nextSetText))
            }

            ACTION_NOTIF_MINUS15 -> handleNotifAdjust(-15)

            ACTION_NOTIF_PLUS15 -> handleNotifAdjust(15)

            ACTION_NOTIF_SKIP -> {
                currentUntilMs = 0L
                lastNotifiedElapsedSec = -1
                cancelPendingActionNotify()
                cancelPendingAlarmSchedule()
                cancelTimers()
                cancelAlarm(this)
                clearDoneNotification(this)
                stopForegroundCompat()
                stopSelf()
                RestTimerPlugin.emitAction("skip", 0, context = this)
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        isForegroundActive = false
        cancelPendingActionNotify()
        cancelPendingAlarmSchedule()
        cancelTimers()
        cancelAlarm(this)
        super.onDestroy()
    }

    private fun handleNotifAdjust(deltaSec: Int) {
        if (currentUntilMs <= 0L) {
            RestTimerPlugin.emitAction("adjust", deltaSec, context = this)
            return
        }
        val nowWall = System.currentTimeMillis()
        val nextUntil = if (deltaSec > 0) {
            maxOf(nowWall, currentUntilMs) + deltaSec * 1_000L
        } else {
            currentUntilMs + deltaSec * 1_000L
        }
        if (nextUntil <= nowWall) {
            completeTimer(fromUserAdjust = deltaSec)
            return
        }
        val nextRemSec = ((nextUntil - nowWall) / 1_000L).toInt().coerceAtLeast(1)
        currentUntilMs = nextUntil
        currentTotalSec = maxOf(currentBaseTotalSec, nextRemSec)
        lastNotifiedElapsedSec = -1
        scheduleActionNotify()
        scheduleFinishCallback(nextUntil)
        scheduleProgressTick()
        scheduleAlarmDeferred(nextUntil)
        RestTimerPlugin.emitAction("adjust", deltaSec, nextUntil, currentTotalSec, context = this)
    }

    private fun currentElapsedSec(untilMs: Long): Int {
        val total = currentTotalSec.coerceAtLeast(1)
        val remSec = ((untilMs - System.currentTimeMillis()) / 1000L).toInt().coerceIn(0, total)
        return (total - remSec).coerceIn(0, total)
    }

    private fun postOngoingForegroundOrNotify(notification: Notification) {
        val mgr = notificationManager
        if (isForegroundActive && mgr != null) {
            mgr.notify(ONGOING_NOTIF_ID, notification)
        } else {
            startForegroundCompat(notification)
        }
        lastNotifyElapsedMs = SystemClock.elapsedRealtime()
    }

    private fun postRunningNotificationNow(isUserAction: Boolean) {
        if (currentUntilMs <= System.currentTimeMillis()) return
        val notif = buildRunningNotification(
            currentUntilMs,
            currentExercise,
            currentRoutine,
            currentAccentColor,
            currentNextSetText,
        )
        postOngoingForegroundOrNotify(notif)
        lastNotifiedElapsedSec = currentElapsedSec(currentUntilMs)
        if (isUserAction) {
            lastActionNotifyElapsedMs = lastNotifyElapsedMs
        }
    }

    private fun scheduleActionNotify() {
        cancelPendingActionNotify()
        val nowElapsed = SystemClock.elapsedRealtime()
        val sinceAction = nowElapsed - lastActionNotifyElapsedMs
        if (sinceAction >= BURST_RESET_MS) {
            recentActionBurstCount = 0
        }
        if (recentActionBurstCount < MAX_IMMEDIATE_BURST_TAPS || sinceAction >= MIN_ACTION_NOTIFY_GAP_MS) {
            recentActionBurstCount += 1
            postRunningNotificationNow(isUserAction = true)
            return
        }
        val delay = (MIN_ACTION_NOTIFY_GAP_MS - sinceAction).coerceAtLeast(1L)
        val runnable = Runnable {
            pendingActionNotifyRunnable = null
            if (currentUntilMs > System.currentTimeMillis()) {
                postRunningNotificationNow(isUserAction = true)
            }
        }
        pendingActionNotifyRunnable = runnable
        handler.postDelayed(runnable, delay)
    }

    private fun cancelPendingActionNotify() {
        pendingActionNotifyRunnable?.let { handler.removeCallbacks(it) }
        pendingActionNotifyRunnable = null
    }

    private fun scheduleAlarmDeferred(untilMs: Long) {
        cancelPendingAlarmSchedule()
        val runnable = Runnable {
            pendingAlarmRunnable = null
            if (currentUntilMs == untilMs && untilMs > System.currentTimeMillis()) {
                scheduleAlarm(this, untilMs, currentExercise, currentAccentColor, currentFinishedText)
            }
        }
        pendingAlarmRunnable = runnable
        handler.postDelayed(runnable, ALARM_RESCHEDULE_DEBOUNCE_MS)
    }

    private fun cancelPendingAlarmSchedule() {
        pendingAlarmRunnable?.let { handler.removeCallbacks(it) }
        pendingAlarmRunnable = null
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
        var delay = if (mod < 40L) mod + 1_000L else mod
        val projectedElapsed = SystemClock.elapsedRealtime() + delay
        val minAfterNotify = if (SystemClock.elapsedRealtime() - lastActionNotifyElapsedMs < MIN_PROGRESS_AFTER_ACTION_MS) {
            MIN_PROGRESS_AFTER_ACTION_MS
        } else {
            MIN_PROGRESS_AFTER_NOTIFY_MS
        }
        if (projectedElapsed - lastNotifyElapsedMs < minAfterNotify) {
            delay += 1_000L
        }
        return delay
    }

    private fun scheduleProgressTick() {
        cancelProgressTick()
        if (Build.VERSION.SDK_INT < 36 || currentUntilMs <= System.currentTimeMillis()) return
        val runnable = object : Runnable {
            override fun run() {
                if (currentUntilMs <= System.currentTimeMillis()) return
                val nowElapsed = SystemClock.elapsedRealtime()
                val sinceNotify = nowElapsed - lastNotifyElapsedMs
                val sinceAction = nowElapsed - lastActionNotifyElapsedMs
                if (
                    pendingActionNotifyRunnable == null &&
                    sinceNotify >= MIN_PROGRESS_AFTER_NOTIFY_MS &&
                    sinceAction >= MIN_PROGRESS_AFTER_ACTION_MS
                ) {
                    val elapsedSec = currentElapsedSec(currentUntilMs)
                    if (elapsedSec != lastNotifiedElapsedSec) {
                        postRunningNotificationNow(isUserAction = false)
                    }
                }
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

    private fun completeTimer(fromUserAdjust: Int? = null) {
        val expiredUntilMs = currentUntilMs
        currentUntilMs = 0L
        lastNotifiedElapsedSec = -1
        cancelPendingActionNotify()
        cancelPendingAlarmSchedule()
        cancelTimers()
        cancelAlarm(this)
        if (expiredUntilMs > 0L) {
            handleAlarmExpired(this, currentExercise, currentAccentColor, expiredUntilMs, currentFinishedText)
        }
        stopForegroundCompat()
        stopSelf()
        if (fromUserAdjust != null) {
            RestTimerPlugin.emitAction("adjust", fromUserAdjust, 0L, 0, completed = true, context = this)
        }
    }

    private fun startForegroundCompat(notification: Notification) {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        ServiceCompat.startForeground(this, ONGOING_NOTIF_ID, notification, type)
        isForegroundActive = true
    }

    private fun stopForegroundCompat() {
        isForegroundActive = false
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
                .setContentIntent(openAppIntent)
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "-15s",
                        minus15Intent,
                    ).build(),
                )
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "+15s",
                        plus15Intent,
                    ).build(),
                )
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "Omitir",
                        skipIntent,
                    ).build(),
                )
            if (routineName.isNotBlank()) {
                builder.setSubText(routineName)
            }
            return builder.build()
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
            .setContentIntent(openAppIntent)
            .addAction(0, "-15s", minus15Intent)
            .addAction(0, "+15s", plus15Intent)
            .addAction(0, "Omitir", skipIntent)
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
        val label = String.format(Locale.ROOT, "%d:%02d", min, sec)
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
                .setContentIntent(openAppIntent)
                .addAction(
                    Notification.Action.Builder(
                        null,
                        "Omitir",
                        skipIntent,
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
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(openAppIntent)
            .addAction(0, "Omitir", skipIntent)
        if (routineName.isNotBlank()) {
            builder.setSubText(routineName)
        }
        return builder.build()
    }

    companion object {
        private const val LEGACY_CHANNEL_ONGOING = "rackmark_rest_ongoing"
        private const val LEGACY_CHANNEL_DONE = "rackmark_rest_done"
        private const val LEGACY_CHANNEL_DONE_V2 = "rackmark_rest_done_v2"
        const val CHANNEL_ONGOING = "rackmark_rest_ongoing_v2"
        const val CHANNEL_DONE = "rackmark_rest_done_v3"
        private val DONE_VIBRATION_PATTERN = longArrayOf(0L, 320L, 110L, 320L, 110L, 420L)
        private val DONE_VIBRATION_AMPLITUDES = intArrayOf(0, 255, 0, 255, 0, 255)
        const val ONGOING_NOTIF_ID = 4101
        const val DONE_NOTIF_ID = 4102
        const val DEFAULT_ACCENT_HEX = "#2DD4BF"
        private const val DEFAULT_ACCENT_COLOR = 0xFF2DD4BF.toInt()

        const val ACTION_START = "app.rackmark.gym.action.REST_START"
        const val ACTION_PAUSE = "app.rackmark.gym.action.REST_PAUSE"
        const val ACTION_NOTIF_MINUS15 = "app.rackmark.gym.action.REST_MINUS15"
        const val ACTION_NOTIF_PLUS15 = "app.rackmark.gym.action.REST_PLUS15"
        const val ACTION_NOTIF_SKIP = "app.rackmark.gym.action.REST_SKIP"

        const val EXTRA_UNTIL_MS = "untilMs"
        const val EXTRA_REM_SEC = "remSec"
        const val EXTRA_EXERCISE = "exerciseName"
        const val EXTRA_ROUTINE = "routineName"
        const val EXTRA_ACCENT_COLOR = "accentColor"
        const val EXTRA_NEXT_SET_TEXT = "nextSetText"
        const val EXTRA_TOTAL_SEC = "totalSec"
        const val EXTRA_FINISHED_TEXT = "finishedText"

        private const val REQ_OPEN = 10
        private const val REQ_PLUS15 = 11
        private const val REQ_SKIP = 12
        private const val REQ_ALARM = 13
        private const val REQ_MINUS15 = 14
        private const val MAX_IMMEDIATE_BURST_TAPS = 2
        private const val BURST_RESET_MS = 600L
        private const val MIN_ACTION_NOTIFY_GAP_MS = 210L
        private const val MIN_PROGRESS_AFTER_NOTIFY_MS = 550L
        private const val MIN_PROGRESS_AFTER_ACTION_MS = 1_100L
        private const val ALARM_RESCHEDULE_DEBOUNCE_MS = 250L

        @Volatile
        private var lastCompletedUntilMs: Long = 0L

        @Volatile
        private var channelsEnsured: Boolean = false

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
            totalSec: Int = 0,
            finishedText: String = "",
        ) {
            if (untilMs <= System.currentTimeMillis()) return
            val intent = Intent(context, RestTimerService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_UNTIL_MS, untilMs)
                putExtra(EXTRA_EXERCISE, exName)
                putExtra(EXTRA_ROUTINE, routineName)
                putExtra(EXTRA_ACCENT_COLOR, accentColor)
                putExtra(EXTRA_NEXT_SET_TEXT, nextSetText)
                putExtra(EXTRA_TOTAL_SEC, totalSec)
                putExtra(EXTRA_FINISHED_TEXT, finishedText)
            }
            startForegroundSafe(context, intent)
        }

        fun pause(
            context: Context,
            remSec: Int,
            exName: String,
            routineName: String = "",
            accentColor: String = DEFAULT_ACCENT_HEX,
            nextSetText: String = "",
            totalSec: Int = 0,
            finishedText: String = "",
        ) {
            if (remSec <= 0) return
            val intent = Intent(context, RestTimerService::class.java).apply {
                action = ACTION_PAUSE
                putExtra(EXTRA_REM_SEC, remSec)
                putExtra(EXTRA_EXERCISE, exName)
                putExtra(EXTRA_ROUTINE, routineName)
                putExtra(EXTRA_ACCENT_COLOR, accentColor)
                putExtra(EXTRA_NEXT_SET_TEXT, nextSetText)
                putExtra(EXTRA_TOTAL_SEC, totalSec)
                putExtra(EXTRA_FINISHED_TEXT, finishedText)
            }
            startForegroundSafe(context, intent)
        }

        private fun startForegroundSafe(context: Context, intent: Intent) {
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (err: Exception) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && err is ForegroundServiceStartNotAllowedException) {
                    return
                }
                if (err is IllegalStateException) return
                throw err
            }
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
            finishedText: String = "",
        ) {
            synchronized(this) {
                if (untilMs > 0L && untilMs == lastCompletedUntilMs) return
                if (untilMs > 0L) lastCompletedUntilMs = untilMs
            }
            showFinishedNotification(context, exName, accentColor, finishedText)
            context.stopService(Intent(context, RestTimerService::class.java))
        }

        fun showFinishedNotification(
            context: Context,
            exName: String,
            accentColor: String = DEFAULT_ACCENT_HEX,
            finishedText: String = "",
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
            val text = finishedText.ifBlank {
                if (exName.isNotBlank() && exName != "Descanso") {
                    "Toca empezar la siguiente serie de $exName"
                } else {
                    "Toca empezar la siguiente serie"
                }
            }
            val notif = NotificationCompat.Builder(context, CHANNEL_DONE)
                .setSmallIcon(R.drawable.ic_stat_rackmark)
                .setContentTitle("¡Descanso terminado!")
                .setContentText(text)
                .setColor(parseColorSafe(accentColor))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setDefaults(NotificationCompat.DEFAULT_SOUND or NotificationCompat.DEFAULT_LIGHTS)
                .setContentIntent(pi)
                .build()
            val mgr = context.getSystemService(NotificationManager::class.java)
            mgr?.notify(DONE_NOTIF_ID, notif)
            vibrateRestFinished(context)
        }

        private fun vibrateRestFinished(context: Context) {
            val audio = context.getSystemService(AudioManager::class.java)
            if (audio?.ringerMode == AudioManager.RINGER_MODE_SILENT) return
            val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                context.getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (vibrator?.hasVibrator() != true) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val effect = VibrationEffect.createWaveform(DONE_VIBRATION_PATTERN, DONE_VIBRATION_AMPLITUDES, -1)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val attrs = VibrationAttributes.Builder()
                        .setUsage(VibrationAttributes.USAGE_NOTIFICATION)
                        .build()
                    vibrator.vibrate(effect, attrs)
                } else {
                    vibrator.vibrate(effect)
                }
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(DONE_VIBRATION_PATTERN, -1)
            }
        }

        @Synchronized
        private fun ensureChannels(context: Context) {
            if (channelsEnsured || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val mgr = context.getSystemService(NotificationManager::class.java) ?: return
            mgr.deleteNotificationChannel(LEGACY_CHANNEL_ONGOING)
            mgr.deleteNotificationChannel(LEGACY_CHANNEL_DONE)
            mgr.deleteNotificationChannel(LEGACY_CHANNEL_DONE_V2)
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
                    enableVibration(false)
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                }
                mgr.createNotificationChannel(done)
            }
            channelsEnsured = true
        }

        private fun clearDoneNotification(context: Context) {
            context.getSystemService(NotificationManager::class.java)?.cancel(DONE_NOTIF_ID)
        }

        private fun alarmPendingIntent(
            context: Context,
            exName: String,
            accentColor: String,
            untilMs: Long,
            finishedText: String,
        ): PendingIntent {
            val intent = Intent(context, RestTimerAlarmReceiver::class.java).apply {
                putExtra(EXTRA_EXERCISE, exName)
                putExtra(EXTRA_ACCENT_COLOR, accentColor)
                putExtra(EXTRA_UNTIL_MS, untilMs)
                putExtra(EXTRA_FINISHED_TEXT, finishedText)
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
            finishedText: String = "",
        ) {
            val mgr = context.getSystemService(AlarmManager::class.java) ?: return
            val pi = alarmPendingIntent(context, exName, accentColor, untilMs, finishedText)
            val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || mgr.canScheduleExactAlarms()
            if (canExact) {
                mgr.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, untilMs, pi)
            } else {
                mgr.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, untilMs, pi)
            }
        }

        private fun cancelAlarm(context: Context) {
            val mgr = context.getSystemService(AlarmManager::class.java) ?: return
            mgr.cancel(alarmPendingIntent(context, "", DEFAULT_ACCENT_HEX, 0L, ""))
        }
    }
}
