package app.rackmark.gym.wear.ui

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.theme.PolarColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val COUNTDOWN_ARC_START = -64f
private const val COUNTDOWN_ARC_SWEEP = 308f
private const val COUNTDOWN_STEP_MS = 900L
private const val COUNTDOWN_TOTAL_MS = 2700

/**
 * Splash circular de cuenta atrás `3 · 2 · 1` tipo Samsung Health antes de iniciar la sesión.
 * Tocar en cualquier punto salta la espera y arranca el entrenamiento inmediatamente.
 */
@Composable
fun WorkoutCountdownScreen(
    title: String,
    onFinished: () -> Unit,
) {
    val context = LocalContext.current
    var currentNumber by remember { mutableIntStateOf(3) }
    var completed by remember { mutableStateOf(false) }
    val arcProgress = remember { Animatable(1f) }
    val digitScale = remember { Animatable(1.18f) }
    val digitAlpha = remember { Animatable(0.35f) }

    val finishOnce: () -> Unit = remember(onFinished) {
        {
            if (!completed) {
                completed = true
                vibrateTick(context, heavy = true)
                onFinished()
            }
        }
    }

    LaunchedEffect(Unit) {
        val arcJob = launch {
            arcProgress.animateTo(
                targetValue = 0f,
                animationSpec = tween(durationMillis = COUNTDOWN_TOTAL_MS, easing = LinearEasing),
            )
        }
        for (n in 3 downTo 1) {
            if (completed) break
            currentNumber = n
            vibrateTick(context, heavy = false)
            digitScale.snapTo(1.18f)
            digitAlpha.snapTo(0.35f)
            launch { digitScale.animateTo(1f, tween(durationMillis = 280)) }
            launch { digitAlpha.animateTo(1f, tween(durationMillis = 180)) }
            delay(COUNTDOWN_STEP_MS)
        }
        arcJob.cancel()
        finishOnce()
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = finishOnce,
            ),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokePx = 5.dp.toPx()
            val inset = strokePx / 2f + 4.dp.toPx()
            val arcSize = Size(size.width - inset * 2f, size.height - inset * 2f)
            val topLeft = Offset(inset, inset)

            drawArc(
                color = PolarColors.Border,
                startAngle = COUNTDOWN_ARC_START,
                sweepAngle = COUNTDOWN_ARC_SWEEP,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
            drawArc(
                color = PolarColors.Accent,
                startAngle = COUNTDOWN_ARC_START,
                sweepAngle = COUNTDOWN_ARC_SWEEP * arcProgress.value,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
        }

        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp, vertical = 28.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp),
                color = PolarColors.InkMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(0.82f),
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = currentNumber.toString(),
                style = MaterialTheme.typography.displaySmall.copy(
                    fontSize = 72.sp,
                    lineHeight = 76.sp,
                    fontWeight = FontWeight.Bold,
                    fontFeatureSettings = "tnum",
                ),
                color = PolarColors.Accent,
                modifier = Modifier.graphicsLayer {
                    scaleX = digitScale.value
                    scaleY = digitScale.value
                    alpha = digitAlpha.value
                },
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = "Tocar para empezar",
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp),
                color = PolarColors.InkMuted,
                maxLines = 1,
            )
        }
    }
}

private fun vibrateTick(context: Context, heavy: Boolean) {
    runCatching {
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        } ?: return

        val effect = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            VibrationEffect.createPredefined(
                if (heavy) VibrationEffect.EFFECT_HEAVY_CLICK else VibrationEffect.EFFECT_CLICK,
            )
        } else {
            VibrationEffect.createOneShot(if (heavy) 55L else 25L, VibrationEffect.DEFAULT_AMPLITUDE)
        }
        vibrator.vibrate(effect)
    }
}
