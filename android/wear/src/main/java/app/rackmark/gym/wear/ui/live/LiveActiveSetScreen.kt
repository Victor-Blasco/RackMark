package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val BadgeShape = RoundedCornerShape(8.dp)

/** Wear 04 — Serie Activa (pantalla protagonista de `En vivo`). */
@Composable
fun LiveActiveSetScreen(
    session: LiveSessionState,
    onDoneSet: () -> Unit,
    onEditCurrentSet: () -> Unit,
    onAddExercise: () -> Unit,
) {
    val ex = session.currentExercise
    val set = session.currentSet

    if (ex == null || set == null) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background)
                .padding(horizontal = 24.dp),
        ) {
            Text(
                text = session.day,
                style = MaterialTheme.typography.titleLarge,
                color = PolarColors.Ink,
                maxLines = 1,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Añade un ejercicio para empezar",
                style = MaterialTheme.typography.bodySmall,
                color = PolarColors.InkMuted,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(12.dp))
            Button(
                onClick = onAddExercise,
                colors = ButtonDefaults.buttonColors(
                    containerColor = PolarColors.Accent,
                    contentColor = PolarColors.OnAccent,
                ),
                modifier = Modifier
                    .fillMaxWidth(0.84f)
                    .height(42.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(
                        imageVector = PolarIcons.Plus,
                        contentDescription = null,
                        tint = PolarColors.OnAccent,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Añadir ejercicio",
                        style = MaterialTheme.typography.labelLarge,
                        color = PolarColors.OnAccent,
                    )
                }
            }
        }
        return
    }

    val prevText = remember(ex.lastSets, session.curSetIdx, ex.tracking) {
        val prev = ex.lastSets.getOrNull(session.curSetIdx) ?: ex.lastSets.lastOrNull()
        if (prev != null) {
            val wTxt = PolarFormat.kgCompact(prev.w).removeSuffix(" kg")
            val unit = if (ex.tracking == "time") "s" else ""
            "Ant $wTxt×${prev.r}$unit"
        } else {
            null
        }
    }

    val repsText = remember(set.r, set.rL, set.rR, ex.tracking) {
        when {
            set.rL != null && set.rR != null -> "${set.rL}/${set.rR}"
            ex.tracking == "time" -> "${set.r}s"
            else -> "${set.r}"
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxSize()
                .padding(top = 34.dp, bottom = 58.dp, start = 18.dp, end = 18.dp),
        ) {
            Text(
                text = ex.name,
                style = MaterialTheme.typography.titleMedium,
                color = PolarColors.Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(modifier = Modifier.height(4.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .clip(BadgeShape)
                        .background(PolarColors.Surface)
                        .border(1.dp, PolarColors.Border, BadgeShape)
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = set.kind.code,
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                        color = if (set.kind.code == "F") PolarColors.Danger else PolarColors.Accent,
                    )
                }
                Text(
                    text = "Serie ${session.curSetIdx + 1}/${ex.sets.size}",
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                )
                if (session.isPaused) {
                    Text(
                        text = "· Pausa",
                        style = MaterialTheme.typography.bodySmall,
                        color = PolarColors.Accent,
                    )
                }
            }

            Spacer(modifier = Modifier.weight(1f))

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .clip(RoundedCornerShape(16.dp))
                    .clickable(onClick = onEditCurrentSet)
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Text(
                        text = PolarFormat.kgCompact(set.w),
                        style = MaterialTheme.typography.displaySmall.copy(
                            fontSize = 27.sp,
                            lineHeight = 30.sp,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Ink,
                        maxLines = 1,
                    )
                    Text(
                        text = " × ",
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Medium),
                        color = PolarColors.InkMuted,
                        modifier = Modifier.padding(bottom = 2.dp),
                    )
                    Text(
                        text = repsText,
                        style = MaterialTheme.typography.displaySmall.copy(
                            fontSize = 27.sp,
                            lineHeight = 30.sp,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Accent,
                        maxLines = 1,
                    )
                }
                Text(
                    text = when {
                        set.rL != null && set.rR != null -> "I/D reps · tocar para editar"
                        ex.tracking == "time" -> "seg · tocar para editar"
                        else -> "reps · tocar para editar"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = PolarColors.InkMuted,
                )
            }

            Spacer(modifier = Modifier.weight(1f))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (prevText != null) {
                    Text(
                        text = prevText,
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = PolarColors.InkMuted,
                    )
                }
                val bpm = session.hr.currentBpm
                if (prevText != null && bpm != null) {
                    Text(
                        text = "·",
                        style = MaterialTheme.typography.bodySmall,
                        color = PolarColors.InkMuted,
                    )
                }
                if (bpm != null) {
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

        EdgeButton(
            onClick = onDoneSet,
            buttonSize = EdgeButtonSize.Small,
            colors = ButtonDefaults.buttonColors(
                containerColor = PolarColors.Accent,
                contentColor = PolarColors.OnAccent,
            ),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(
                    imageVector = PolarIcons.Check,
                    contentDescription = null,
                    tint = PolarColors.OnAccent,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = if (set.done) "Hecho" else "Hecho",
                    style = MaterialTheme.typography.labelLarge,
                    color = PolarColors.OnAccent,
                )
            }
        }
    }
}
