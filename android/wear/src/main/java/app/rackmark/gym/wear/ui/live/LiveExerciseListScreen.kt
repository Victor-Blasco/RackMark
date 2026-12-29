package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarIcons

private val ItemShape = RoundedCornerShape(14.dp)
private val DefaultBorder = BorderStroke(1.dp, PolarColors.Border)
private val ListPadding = PaddingValues(top = 42.dp, bottom = 50.dp, start = 16.dp, end = 16.dp)

/** Wear 09 — Lista de Ejercicios de la sesión con cambio rápido (Swap), añadir y finalizar. */
@Composable
fun LiveExerciseListScreen(
    session: LiveSessionState,
    onSelectExercise: (Int) -> Unit,
    onSwapExercise: (Int) -> Unit,
    onAddExercise: () -> Unit,
    onFinishSession: () -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()

    ScreenScaffold(
        scrollState = listState,
        contentPadding = ListPadding,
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
                Text(
                    text = "${session.day} · ${session.completedExercisesCount}/${session.exercises.size}",
                    style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                )
            }

            itemsIndexed(session.exercises, key = { idx, ex -> "$idx-${ex.name}" }) { idx, ex ->
                val isCurrent = idx == session.curExIdx
                val done = ex.allSetsDone
                val border = when {
                    isCurrent -> BorderStroke(1.dp, PolarColors.Accent)
                    done -> BorderStroke(1.dp, PolarColors.Positive.copy(alpha = 0.6f))
                    else -> DefaultBorder
                }
                val statusColor = when {
                    done -> PolarColors.Positive
                    isCurrent -> PolarColors.Accent
                    else -> PolarColors.InkMuted
                }

                Button(
                    onClick = { onSelectExercise(idx) },
                    transformation = SurfaceTransformation(transformationSpec),
                    border = border,
                    shape = ItemShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Ink,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = ex.name,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = PolarColors.Ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = if (done) "✓ · ${ex.doneSetsCount}/${ex.sets.size}" else "${ex.doneSetsCount}/${ex.sets.size}",
                                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                                color = statusColor,
                            )
                        }
                        if (!done) {
                            Spacer(modifier = Modifier.width(6.dp))
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(PolarColors.Background)
                                    .clickable { onSwapExercise(idx) },
                            ) {
                                Icon(
                                    imageVector = PolarIcons.Swap,
                                    contentDescription = "Cambiar ejercicio",
                                    tint = PolarColors.Accent,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                        }
                    }
                }
            }

            item(key = "add-ex") {
                Button(
                    onClick = onAddExercise,
                    transformation = SurfaceTransformation(transformationSpec),
                    border = DefaultBorder,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Surface,
                        contentColor = PolarColors.Accent,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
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
                            modifier = Modifier.size(15.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Añadir ejercicio",
                            style = MaterialTheme.typography.labelLarge,
                            color = PolarColors.Accent,
                        )
                    }
                }
            }

            item(key = "finish") {
                Button(
                    onClick = onFinishSession,
                    transformation = SurfaceTransformation(transformationSpec),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PolarColors.Danger,
                        contentColor = PolarColors.Ink,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
                        .transformedHeight(this, transformationSpec),
                ) {
                    Text(
                        text = "Finalizar",
                        style = MaterialTheme.typography.labelLarge,
                        color = PolarColors.Ink,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}
