package app.rackmark.gym.wear.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.itemsIndexed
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
import app.rackmark.gym.wear.data.WearRoutineExercise
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val PreviewCardShape = RoundedCornerShape(14.dp)
private val PreviewCardBorder = BorderStroke(1.dp, PolarColors.Border)
private val PreviewContentPadding = PaddingValues(top = 42.dp, bottom = 46.dp, start = 18.dp, end = 18.dp)

/** Wear 03 — Previa de Rutina (comenzar desde el inicio o pulsando cualquier ejercicio). */
@Composable
fun RoutinePreviewScreen(
    routine: WearRoutine,
    onStartFrom: (Int) -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()

    ScreenScaffold(
        scrollState = listState,
        contentPadding = PreviewContentPadding,
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            item(key = "header") {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                ) {
                    Text(
                        text = routine.name,
                        style = MaterialTheme.typography.titleLarge,
                        color = PolarColors.Ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        text = "${routine.exercises.size} ejercicios",
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = PolarColors.InkMuted,
                    )
                }
            }

            item(key = "start-cta") {
                Button(
                    onClick = { onStartFrom(0) },
                    transformation = SurfaceTransformation(transformationSpec),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Accent,
                        contentColor = PolarColors.OnAccent,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .transformedHeight(this, transformationSpec),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Play,
                            contentDescription = null,
                            tint = PolarColors.OnAccent,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Comenzar",
                            style = MaterialTheme.typography.labelLarge,
                            color = PolarColors.OnAccent,
                        )
                    }
                }
            }

            item(key = "divider") {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp)
                        .height(1.dp)
                        .background(PolarColors.Border),
                )
            }

            itemsIndexed(routine.exercises, key = { idx, ex -> "$idx-${ex.name}" }) { idx, ex ->
                RoutineExerciseRow(
                    exercise = ex,
                    transformation = SurfaceTransformation(transformationSpec),
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                    onClick = { onStartFrom(idx) },
                )
            }
        }
    }
}

@Composable
private fun RoutineExerciseRow(
    exercise: WearRoutineExercise,
    transformation: SurfaceTransformation,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val detail = remember(exercise) {
        val target = PolarFormat.targetBadge(exercise.sets, exercise.reps, exercise.repsMax, exercise.tracking)
        val lastWeight = exercise.lastSets.maxOfOrNull { it.w }?.takeIf { it > 0.0 }
        if (lastWeight != null) "$target · últ. ${PolarFormat.kgCompact(lastWeight)}" else target
    }

    Button(
        onClick = onClick,
        transformation = transformation,
        border = PreviewCardBorder,
        colors = ButtonDefaults.buttonColors(
            containerColor = PolarColors.Surface,
            contentColor = PolarColors.Ink,
        ),
        shape = PreviewCardShape,
        modifier = modifier,
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = exercise.name,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = PolarColors.Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = detail,
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = PolarColors.InkMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
