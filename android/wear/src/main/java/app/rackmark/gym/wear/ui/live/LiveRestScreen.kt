package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val PillShape = RoundedCornerShape(50)
private val SecondaryBorder = BorderStroke(1.dp, PolarColors.Border)

/** Wear 05 — Descanso Activo con arco perimetral y pill editable de la serie recién completada. */
@Composable
fun LiveRestScreen(
    session: LiveSessionState,
    nowMs: Long,
    onEditLastSet: (Int, Int) -> Unit,
    onAdjustRest: (Int) -> Unit,
    onSkipRest: () -> Unit,
) {
    val rest = session.rest ?: return
    val remSec = session.restRemainingSec(nowMs)
    val progress = session.restProgress(nowMs)
    val restEx = session.exercises.getOrNull(rest.exIdx)
    val restSet = restEx?.sets?.getOrNull(rest.setIdx)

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
            val strokePx = 6.dp.toPx()
            val inset = strokePx / 2f + 2.dp.toPx()
            val arcSize = Size(size.width - inset * 2f, size.height - inset * 2f)
            val topLeft = Offset(inset, inset)

            drawArc(
                color = PolarColors.Border,
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
            drawArc(
                color = PolarColors.Accent,
                startAngle = -90f,
                sweepAngle = 360f * progress,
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
                .padding(top = 34.dp, bottom = 22.dp, start = 22.dp, end = 22.dp),
        ) {
            Text(
                text = if (restEx != null) "Serie ${rest.setIdx + 1}/${restEx.sets.size}" else "Descanso",
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = PolarColors.InkMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .clip(PillShape)
                    .background(PolarColors.Surface)
                    .border(1.dp, PolarColors.Border, PillShape)
                    .clickable { onEditLastSet(rest.exIdx, rest.setIdx) }
                    .padding(horizontal = 12.dp, vertical = 5.dp),
            ) {
                Icon(
                    imageVector = PolarIcons.Edit,
                    contentDescription = "Editar serie",
                    tint = PolarColors.Accent,
                    modifier = Modifier.size(13.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = pillLabel,
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = PolarColors.Ink,
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Text(
                text = PolarFormat.clockMmSs(remSec),
                style = MaterialTheme.typography.displaySmall.copy(
                    fontSize = 36.sp,
                    lineHeight = 40.sp,
                    fontFeatureSettings = "tnum",
                ),
                color = PolarColors.Accent,
            )

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = { onAdjustRest(-15) },
                    border = SecondaryBorder,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Ink,
                    ),
                    modifier = Modifier
                        .width(64.dp)
                        .height(36.dp),
                ) {
                    Text(
                        text = "-15s",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = FontWeight.SemiBold,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Ink,
                    )
                }
                Button(
                    onClick = { onAdjustRest(15) },
                    border = SecondaryBorder,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Ink,
                    ),
                    modifier = Modifier
                        .width(64.dp)
                        .height(36.dp),
                ) {
                    Text(
                        text = "+15s",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = FontWeight.SemiBold,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Ink,
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Button(
                onClick = onSkipRest,
                colors = ButtonDefaults.buttonColors(
                    containerColor = PolarColors.Accent,
                    contentColor = PolarColors.OnAccent,
                ),
                modifier = Modifier
                    .width(96.dp)
                    .height(36.dp),
            ) {
                Text(
                    text = "Omitir",
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                    color = PolarColors.OnAccent,
                )
            }

            val bpm = session.hr.currentBpm
            if (bpm != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = PolarIcons.Heart,
                        contentDescription = null,
                        tint = PolarColors.Danger,
                        modifier = Modifier.size(11.dp),
                    )
                    Text(
                        text = "$bpm lpm",
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = PolarColors.InkMuted,
                    )
                }
            }
        }
    }
}
