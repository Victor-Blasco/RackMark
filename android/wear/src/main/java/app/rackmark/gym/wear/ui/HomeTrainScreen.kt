package app.rackmark.gym.wear.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import app.rackmark.gym.wear.data.WearRoutine
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.sync.RemotePhoneLive
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons
import java.time.LocalDate

private val TrainRoutineShape = RoundedCornerShape(18.dp)
private val TrainFreeShape = RoundedCornerShape(16.dp)
private val TrainCardBorder = BorderStroke(1.dp, PolarColors.Border)
private val TrainContentPadding = PaddingValues(top = 42.dp, bottom = 52.dp, start = 18.dp, end = 18.dp)

/** Wear 02 — Inicio · Entrenar (Pág. 2/2). */
@Composable
fun HomeTrainScreen(
    snapshot: WearSnapshot?,
    remotePhoneLive: RemotePhoneLive? = null,
    onAdoptRemoteSession: () -> Unit = {},
    onSelectRoutine: (WearRoutine) -> Unit,
    onStartFreeWorkout: () -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()
    val today = remember { LocalDate.now() }
    val routines = snapshot?.routines.orEmpty()
    val suggestedName = snapshot?.suggestedRoutine
    val suggested = routines.firstOrNull { it.name == suggestedName } ?: routines.firstOrNull()
    val others = remember(routines, suggested?.name) {
        routines.filter { it.name != suggested?.name }
    }

    ScreenScaffold(
        scrollState = listState,
        contentPadding = TrainContentPadding,
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            if (remotePhoneLive != null && remotePhoneLive.isActive) {
                item(key = "remote-phone-handoff") {
                    RemotePhoneLiveButton(
                        remote = remotePhoneLive,
                        transformation = SurfaceTransformation(transformationSpec),
                        modifier = Modifier
                            .fillMaxWidth()
                            .transformedHeight(this, transformationSpec),
                        onClick = onAdoptRemoteSession,
                    )
                }
            }
            if (suggested != null) {
                item(key = "suggested-${suggested.name}") {
                    RoutineButton(
                        routine = suggested,
                        highlighted = remotePhoneLive == null || !remotePhoneLive.isActive,
                        today = today,
                        transformation = SurfaceTransformation(transformationSpec),
                        modifier = Modifier
                            .fillMaxWidth()
                            .transformedHeight(this, transformationSpec),
                        onClick = { onSelectRoutine(suggested) },
                    )
                }
            }

            items(others, key = { it.name }) { routine ->
                RoutineButton(
                    routine = routine,
                    highlighted = false,
                    today = today,
                    transformation = SurfaceTransformation(transformationSpec),
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                    onClick = { onSelectRoutine(routine) },
                )
            }

            item(key = "free-workout") {
                Button(
                    onClick = onStartFreeWorkout,
                    transformation = SurfaceTransformation(transformationSpec),
                    border = TrainCardBorder,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Ink,
                    ),
                    shape = TrainFreeShape,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = if (routines.isNotEmpty()) 2.dp else 10.dp)
                        .transformedHeight(this, transformationSpec),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Plus,
                            contentDescription = null,
                            tint = PolarColors.Accent,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Entreno libre",
                            style = MaterialTheme.typography.labelLarge,
                            color = PolarColors.Ink,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RoutineButton(
    routine: WearRoutine,
    highlighted: Boolean,
    today: LocalDate,
    transformation: SurfaceTransformation,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val bg = if (highlighted) PolarColors.Accent else PolarColors.Surface
    val fg = if (highlighted) PolarColors.OnAccent else PolarColors.Ink
    val subColor = if (highlighted) PolarColors.OnAccent.copy(alpha = 0.78f) else PolarColors.InkMuted
    val subtitle = remember(routine.lastDate, routine.exercises.size, highlighted, today) {
        val rel = PolarFormat.relativeDay(routine.lastDate, today)
        if (highlighted) {
            "Siguiente · ${routine.exercises.size} ej."
        } else if (rel != null) {
            "${routine.exercises.size} ej. · $rel"
        } else {
            "${routine.exercises.size} ej."
        }
    }

    Button(
        onClick = onClick,
        transformation = transformation,
        border = if (highlighted) null else TrainCardBorder,
        colors = ButtonDefaults.buttonColors(
            containerColor = bg,
            contentColor = fg,
        ),
        shape = TrainRoutineShape,
        modifier = modifier,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = routine.name,
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                    ),
                    color = fg,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = subColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Icon(
                imageVector = PolarIcons.Play,
                contentDescription = "Abrir ${routine.name}",
                tint = if (highlighted) PolarColors.OnAccent else PolarColors.Accent,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}
