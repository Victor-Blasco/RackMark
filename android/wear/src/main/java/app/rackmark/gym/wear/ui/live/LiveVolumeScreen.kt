package app.rackmark.gym.wear.ui.live

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.media.MediaSource
import app.rackmark.gym.wear.media.WearMediaState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarIcons
import kotlinx.coroutines.delay

private const val VOLUME_ARC_START = 140f
private const val VOLUME_ARC_SWEEP = 260f
private const val ROTARY_STEP_PX = 36f
private val StepperBorder = BorderStroke(1.dp, PolarColors.Border)

/**
 * Pantalla dedicada de volumen con barra en arco superior (`0%` izquierda → `100%` derecha)
 * controlada por el bisel rotatorio (1 escalón por muesca) y botones táctiles `−` / `+`.
 */
@Composable
fun LiveVolumeScreen(
    state: WearMediaState,
    onSetVolume: (Int) -> Unit,
) {
    val focusRequester = remember { FocusRequester() }
    val haptic = LocalHapticFeedback.current
    var rotaryAccum by remember { mutableFloatStateOf(0f) }
    val latestState by rememberUpdatedState(state)
    val latestOnSetVolume by rememberUpdatedState(onSetVolume)

    val maxVol = state.maxVolume.coerceAtLeast(1)
    val targetFraction = (state.volume.toFloat() / maxVol.toFloat()).coerceIn(0f, 1f)
    val animatedFraction by animateFloatAsState(
        targetValue = targetFraction,
        animationSpec = tween(durationMillis = 80),
        label = "volumeArc",
    )

    LaunchedEffect(Unit) {
        runCatching { focusRequester.requestFocus() }
        delay(80L)
        runCatching { focusRequester.requestFocus() }
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .onRotaryScrollEvent { event ->
                rotaryAccum += event.verticalScrollPixels
                val rawSteps = (rotaryAccum / ROTARY_STEP_PX).toInt()
                if (rawSteps != 0) {
                    rotaryAccum = 0f
                    val step = rawSteps.coerceIn(-1, 1)
                    val cur = latestState
                    val latestMaxVol = cur.maxVolume.coerceAtLeast(1)
                    val next = (cur.volume + step).coerceIn(0, latestMaxVol)
                    if (next != cur.volume) {
                        latestOnSetVolume(next)
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    }
                }
                true
            }
            .focusRequester(focusRequester)
            .focusable(),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokePx = 6.dp.toPx()
            val inset = strokePx / 2f + 5.dp.toPx()
            val arcSize = Size(size.width - inset * 2f, size.height - inset * 2f)
            val topLeft = Offset(inset, inset)

            drawArc(
                color = PolarColors.Border,
                startAngle = VOLUME_ARC_START,
                sweepAngle = VOLUME_ARC_SWEEP,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
            if (animatedFraction > 0f) {
                drawArc(
                    color = PolarColors.Accent,
                    startAngle = VOLUME_ARC_START,
                    sweepAngle = VOLUME_ARC_SWEEP * animatedFraction,
                    useCenter = false,
                    topLeft = topLeft,
                    size = arcSize,
                    style = Stroke(width = strokePx, cap = StrokeCap.Round),
                )
            }
        }

        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 24.dp, vertical = 28.dp),
        ) {
            Icon(
                imageVector = if (state.volume <= 0) PolarIcons.VolumeMute else PolarIcons.VolumeUp,
                contentDescription = "Volumen",
                tint = PolarColors.Accent,
                modifier = Modifier.size(24.dp),
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "${state.volumePercent}%",
                style = MaterialTheme.typography.displaySmall.copy(
                    fontSize = 34.sp,
                    lineHeight = 38.sp,
                    fontWeight = FontWeight.Bold,
                    fontFeatureSettings = "tnum",
                ),
                color = PolarColors.Ink,
                maxLines = 1,
            )
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(24.dp),
            ) {
                VolumeStepCircle("−") {
                    val next = (state.volume - 1).coerceAtLeast(0)
                    if (next != state.volume) {
                        onSetVolume(next)
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    }
                }
                VolumeStepCircle("+") {
                    val next = (state.volume + 1).coerceAtMost(maxVol)
                    if (next != state.volume) {
                        onSetVolume(next)
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    }
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = if (state.source == MediaSource.PHONE) "Teléfono" else "Reloj",
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                color = PolarColors.InkMuted,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun VolumeStepCircle(
    label: String,
    onClick: () -> Unit,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .background(PolarColors.Surface)
            .border(StepperBorder, CircleShape)
            .clickable(onClick = onClick),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.titleLarge.copy(
                fontSize = 18.sp,
                lineHeight = 20.sp,
                fontWeight = FontWeight.Bold,
            ),
            color = PolarColors.Ink,
            textAlign = TextAlign.Center,
        )
    }
}
