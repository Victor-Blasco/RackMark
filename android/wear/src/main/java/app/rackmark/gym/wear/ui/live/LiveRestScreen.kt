package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val SecondaryBorder = BorderStroke(1.dp, PolarColors.Border)
private const val ARC_START_ANGLE = -64f
private const val ARC_SWEEP_ANGLE = 308f

/** Wear 05 — Descanso Activo con arco abierto bajo la hora, controles centrados y botón `Omitir` sin corte. */
@Composable
fun LiveRestScreen(
    session: LiveSessionState,
    nowMs: Long,
    onEditLastSet: (Int, Int) -> Unit,
    onAdjustRest: (Int) -> Unit,
    onSkipRest: () -> Unit,
    onOpenBelow: () -> Unit,
) {
    val rest = session.rest ?: return
    val remSec = session.restRemainingSec(nowMs)
    val progress = session.restProgress(nowMs)
    val restEx = session.exercises.getOrNull(rest.exIdx)
    val restSet = restEx?.sets?.getOrNull(rest.setIdx)
    val nextEx = session.exercises.getOrNull(session.curExIdx)
    val isNextExercise = nextEx != null && session.curExIdx != rest.exIdx
    val exerciseLabel = when {
        isNextExercise -> "Sig: ${nextEx.name}"
        restEx != null -> restEx.name
        else -> null
    }

    val pillLabel = remember(restSet, restEx?.tracking) {
        if (restSet == null) {
            "Editar serie"
        } else {
            val reps = when {
                restSet.rL != null && restSet.rR != null -> "${restSet.rL}/${restSet.rR}"
                restEx?.tracking == "time" -> "${restSet.r}s"
                else -> "${restSet.r}"
            }
            "${PolarFormat.kgCompact(restSet.w)} × $reps"
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokePx = 4.5.dp.toPx()
            val inset = strokePx / 2f + 4.dp.toPx()
            val arcSize = Size(size.width - inset * 2f, size.height - inset * 2f)
            val topLeft = Offset(inset, inset)

            drawArc(
                color = PolarColors.Border,
                startAngle = ARC_START_ANGLE,
                sweepAngle = ARC_SWEEP_ANGLE,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
            drawArc(
                color = PolarColors.Accent,
                startAngle = ARC_START_ANGLE,
                sweepAngle = ARC_SWEEP_ANGLE * progress,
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
                .padding(top = 26.dp, bottom = 22.dp, start = 20.dp, end = 20.dp),
        ) {
            if (exerciseLabel != null) {
                Text(
                    text = exerciseLabel,
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 11.sp,
                        lineHeight = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    ),
                    color = if (isNextExercise) PolarColors.Accent else PolarColors.Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(0.68f),
                )
                Spacer(modifier = Modifier.height(2.dp))
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                modifier = Modifier
                    .clip(WearPillShape)
                    .clickable(onClick = onOpenBelow)
                    .padding(horizontal = 6.dp, vertical = 1.dp),
            ) {
                Text(
                    text = if (restEx != null) "Serie ${rest.setIdx + 1}/${restEx.sets.size}" else "Descanso",
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val hrText = session.hr.currentBpm?.let { "$it lpm" } ?: "-- lpm"
                Text(
                    text = "·",
                    style = MaterialTheme.typography.bodySmall,
                    color = PolarColors.InkMuted,
                )
                Icon(
                    imageVector = PolarIcons.Heart,
                    contentDescription = "Frecuencia cardíaca",
                    tint = PolarColors.Danger,
                    modifier = Modifier.size(10.dp),
                )
                Text(
                    text = hrText,
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                )
            }

            Spacer(modifier = Modifier.height(4.dp))

            PolarPillButton(
                onClick = { onEditLastSet(rest.exIdx, rest.setIdx) },
                containerColor = PolarColors.Surface,
                border = SecondaryBorder,
                horizontalPadding = 12.dp,
                modifier = Modifier.height(26.dp),
            ) {
                Icon(
                    imageVector = PolarIcons.Edit,
                    contentDescription = "Editar serie",
                    tint = PolarColors.Accent,
                    modifier = Modifier.size(12.dp),
                )
                Spacer(modifier = Modifier.width(5.dp))
                Text(
                    text = pillLabel,
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = FontWeight.SemiBold,
                        fontFeatureSettings = "tnum",
                    ),
                    color = PolarColors.Ink,
                )
            }

            Spacer(modifier = Modifier.height(4.dp))

            Text(
                text = PolarFormat.clockMmSs(remSec),
                style = MaterialTheme.typography.displaySmall.copy(
                    fontSize = 32.sp,
                    lineHeight = 34.sp,
                    fontFeatureSettings = "tnum",
                ),
                color = PolarColors.Accent,
            )

            Spacer(modifier = Modifier.height(6.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                PolarPillButton(
                    onClick = { onAdjustRest(-15) },
                    containerColor = PolarColors.Surface,
                    border = SecondaryBorder,
                    horizontalPadding = 0.dp,
                    modifier = Modifier
                        .width(62.dp)
                        .height(32.dp),
                ) {
                    Text(
                        text = "-15s",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Ink,
                    )
                }
                PolarPillButton(
                    onClick = { onAdjustRest(15) },
                    containerColor = PolarColors.Surface,
                    border = SecondaryBorder,
                    horizontalPadding = 0.dp,
                    modifier = Modifier
                        .width(62.dp)
                        .height(32.dp),
                ) {
                    Text(
                        text = "+15s",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Ink,
                    )
                }
            }

            Spacer(modifier = Modifier.height(6.dp))

            PolarPillButton(
                onClick = onSkipRest,
                containerColor = PolarColors.Accent,
                horizontalPadding = 0.dp,
                modifier = Modifier
                    .width(108.dp)
                    .height(32.dp),
            ) {
                Text(
                    text = "Omitir",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                    color = PolarColors.OnAccent,
                )
            }
        }
    }
}
