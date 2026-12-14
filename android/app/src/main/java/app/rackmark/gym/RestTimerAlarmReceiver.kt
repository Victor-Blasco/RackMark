package app.rackmark.gym

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Recibe la alarma exacta cuando vence `restUntilMs` para mostrar el aviso final. */
class RestTimerAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val exName = intent.getStringExtra(RestTimerService.EXTRA_EXERCISE) ?: "Descanso"
        val accent = intent.getStringExtra(RestTimerService.EXTRA_ACCENT_COLOR) ?: RestTimerService.DEFAULT_ACCENT_HEX
        val untilMs = intent.getLongExtra(RestTimerService.EXTRA_UNTIL_MS, 0L)
        val finishedText = intent.getStringExtra(RestTimerService.EXTRA_FINISHED_TEXT) ?: ""
        RestTimerService.handleAlarmExpired(context, exName, accent, untilMs, finishedText)
    }
}
