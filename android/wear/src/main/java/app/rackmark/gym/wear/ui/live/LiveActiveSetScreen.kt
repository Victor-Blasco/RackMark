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
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.live.LiveWorkoutEngine
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val BadgeShape = RoundedCornerShape(50)

/**
 * Wear 04 — Serie Activa minimalista (solo lectura): ejercicio, tipo de serie legible,
 * último registro/objetivo, FC siempre visible y pill `Hecho`. La edición se hace en el descanso.
 */
@Composable
fun LiveActiveSetScreen(
    session: LiveSessionState,
    onDoneSet: () -> Unit,
    onOpenBelow: () -> Unit,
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
            Spacer(modifier = Modifier.height(14.dp))
            PolarPillButton(
                onClick = onAddExercise,
                containerColor = PolarColors.Accent,
                modifier = Modifier
                    .fillMaxWidth(0.84f)
                    .height(40.dp),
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
        return
    }

    val kindColor = setKindColor(set.kind)
    val hasSuperset = LiveWorkoutEngine.findSupersetPartnerIdx(session.exercises, session.curExIdx) >= 0
    val repsValue = remember(set.r, set.rL, set.rR, ex.tracking) {
        when {
            set.rL != null && set.rR != null -> "${set.rL}/${set.rR}"
            ex.tracking == "time" -> "${set.r}s"
            else -> "${set.r}"
        }
    }
    val prevText = remember(ex.lastSets, session.curSetIdx, ex.tracking) {
        val prev = ex.lastSets.getOrNull(session.curSetIdx) ?: ex.lastSets.lastOrNull()
        if (prev != null) {
            val wTxt = PolarFormat.kgCompact(prev.w).removeSuffix(" kg")
            val unit = if (ex.tracking == "time") "s" else ""
            "Últ: $wTxt×${prev.r}$unit"
        } else {
            null
        }
    }
    val hrText = session.hr.currentBpm?.let { "$it lpm" } ?: "-- lpm"

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(top = 30.dp, bottom = 24.dp, start = 16.dp, end = 16.dp),
    ) {
        Text(
            text = ex.name,
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
            color = PolarColors.Ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(0.86f),
        )
        Spacer(modifier = Modifier.height(5.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                modifier = Modifier
                    .clip(BadgeShape)
                    .background(kindColor.copy(alpha = 0.14f))
                    .border(1.dp, kindColor.copy(alpha = 0.5f), BadgeShape)
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            ) {
                Text(
                    text = set.kind.badgeLabel,
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    color = kindColor,
                    maxLines = 1,
                )
            }
            if (hasSuperset) {
                Box(
                    modifier = Modifier
                        .clip(BadgeShape)
                        .background(PolarColors.Accent.copy(alpha = 0.14f))
                        .border(1.dp, PolarColors.Accent.copy(alpha = 0.5f), BadgeShape)
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = "SS",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = PolarColors.Accent,
                        maxLines = 1,
                    )
                }
            }
            Text(
                text = "Serie ${session.curSetIdx + 1}/${ex.sets.size}",
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = PolarColors.InkMuted,
                maxLines = 1,
            )
            if (session.isPaused) {
                Text(
                    text = "· Pausa",
                    style = MaterialTheme.typography.bodySmall,
                    color = PolarColors.Accent,
                    maxLines = 1,
                )
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Row(
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = PolarFormat.kgCompact(set.w),
                    style = MaterialTheme.typography.displaySmall.copy(
                        fontSize = 28.sp,
                        lineHeight = 31.sp,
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
                    text = repsValue,
                    style = MaterialTheme.typography.displaySmall.copy(
                        fontSize = 28.sp,
                        lineHeight = 31.sp,
                        fontFeatureSettings = "tnum",
                    ),
                    color = PolarColors.Accent,
                    maxLines = 1,
                )
            }
            if (prevText != null) {
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = prevText,
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                    maxLines = 1,
                )
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .clip(WearPillShape)
                .clickable(onClick = onOpenBelow)
                .padding(horizontal = 10.dp, vertical = 2.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Icon(
                    imageVector = PolarIcons.Heart,
                    contentDescription = "Frecuencia cardíaca",
                    tint = PolarColors.Danger,
                    modifier = Modifier.size(11.dp),
                )
                Text(
                    text = hrText,
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                    maxLines = 1,
                )
            }
            Text(
                text = "·",
                style = MaterialTheme.typography.bodySmall,
                color = PolarColors.InkMuted,
            )
            Text(
                text = "Series ⌄",
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = PolarColors.Accent,
                maxLines = 1,
            )
        }

        Spacer(modifier = Modifier.height(6.dp))

        PolarPillButton(
            onClick = onDoneSet,
            containerColor = PolarColors.Accent,
            modifier = Modifier
                .fillMaxWidth(0.72f)
                .height(38.dp),
        ) {
            Icon(
                imageVector = PolarIcons.Check,
                contentDescription = null,
                tint = PolarColors.OnAccent,
                modifier = Modifier.size(16.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = "Hecho",
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                color = PolarColors.OnAccent,
            )
        }
    }
}
