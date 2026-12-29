package app.rackmark.gym.wear.ui.live

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private enum class FinishStep { NONE, CHOOSE, CONFIRM_DISCARD }

/** Wear 08 — Menú de sesión 2×2 accesible deslizando a la izquierda desde la Serie Activa. */
@Composable
fun LiveMenuScreen(
    session: LiveSessionState,
    nowMs: Long,
    onOpenRoutineList: () -> Unit,
    onTogglePause: () -> Unit,
    onNextExercise: () -> Unit,
    onConfirmFinish: () -> Unit,
    onDiscardSession: () -> Unit = {},
) {
    var finishStep by remember { mutableStateOf(FinishStep.NONE) }

    when (finishStep) {
        FinishStep.CHOOSE -> {
            BackHandler(enabled = true) { finishStep = FinishStep.NONE }
            val hasSets = session.totalDoneSets > 0
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier
                    .fillMaxSize()
                    .background(PolarColors.Background)
                    .padding(horizontal = 24.dp),
            ) {
                Text(
                    text = if (hasSets) "¿Finalizar sesión?" else "¿Descartar sesión?",
                    style = MaterialTheme.typography.titleLarge,
                    color = PolarColors.Ink,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = if (hasSets) {
                        "${session.totalDoneSets} series · ${PolarFormat.tonnage(session.tonnageKg)}"
                    } else {
                        "Sin series completadas"
                    },
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                )
                Spacer(modifier = Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PolarPillButton(
                        onClick = { finishStep = FinishStep.NONE },
                        containerColor = PolarColors.Surface,
                        border = BorderStroke(1.dp, PolarColors.Border),
                        horizontalPadding = 0.dp,
                        modifier = Modifier
                            .width(82.dp)
                            .height(38.dp),
                    ) {
                        Text(
                            text = "Seguir",
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                            color = PolarColors.Ink,
                        )
                    }
                    if (hasSets) {
                        PolarPillButton(
                            onClick = {
                                finishStep = FinishStep.NONE
                                onConfirmFinish()
                            },
                            containerColor = PolarColors.Accent,
                            horizontalPadding = 0.dp,
                            modifier = Modifier
                                .width(88.dp)
                                .height(38.dp),
                        ) {
                            Text(
                                text = "Guardar",
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                color = PolarColors.OnAccent,
                            )
                        }
                    } else {
                        PolarPillButton(
                            onClick = {
                                finishStep = FinishStep.NONE
                                onDiscardSession()
                            },
                            containerColor = PolarColors.Danger,
                            horizontalPadding = 0.dp,
                            modifier = Modifier
                                .width(92.dp)
                                .height(38.dp),
                        ) {
                            Text(
                                text = "Descartar",
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                                color = PolarColors.Ink,
                            )
                        }
                    }
                }
                if (hasSets) {
                    Spacer(modifier = Modifier.height(10.dp))
                    PolarPillButton(
                        onClick = { finishStep = FinishStep.CONFIRM_DISCARD },
                        containerColor = PolarColors.Surface,
                        border = BorderStroke(1.dp, PolarColors.Danger.copy(alpha = 0.75f)),
                        horizontalPadding = 12.dp,
                        modifier = Modifier.height(32.dp),
                    ) {
                        Text(
                            text = "Descartar sin guardar",
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            ),
                            color = PolarColors.Danger,
                            maxLines = 1,
                        )
                    }
                }
            }
            return
        }

        FinishStep.CONFIRM_DISCARD -> {
            BackHandler(enabled = true) { finishStep = FinishStep.CHOOSE }
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier
                    .fillMaxSize()
                    .background(PolarColors.Background)
                    .padding(horizontal = 24.dp),
            ) {
                Text(
                    text = "¿Descartar?",
                    style = MaterialTheme.typography.titleLarge,
                    color = PolarColors.Ink,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Se perderán ${session.totalDoneSets} series",
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.InkMuted,
                )
                Spacer(modifier = Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PolarPillButton(
                        onClick = { finishStep = FinishStep.CHOOSE },
                        containerColor = PolarColors.Surface,
                        border = BorderStroke(1.dp, PolarColors.Border),
                        horizontalPadding = 0.dp,
                        modifier = Modifier
                            .width(86.dp)
                            .height(38.dp),
                    ) {
                        Text(
                            text = "Cancelar",
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                            color = PolarColors.Ink,
                        )
                    }
                    PolarPillButton(
                        onClick = {
                            finishStep = FinishStep.NONE
                            onDiscardSession()
                        },
                        containerColor = PolarColors.Danger,
                        horizontalPadding = 0.dp,
                        modifier = Modifier
                            .width(92.dp)
                            .height(38.dp),
                    ) {
                        Text(
                            text = "Descartar",
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                            color = PolarColors.Ink,
                        )
                    }
                }
            }
            return
        }

        FinishStep.NONE -> Unit
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(top = 26.dp, bottom = 26.dp, start = 18.dp, end = 18.dp),
    ) {
        Text(
            text = PolarFormat.clockMmSs(session.elapsedSec(nowMs)),
            style = MaterialTheme.typography.titleLarge.copy(
                fontWeight = FontWeight.Bold,
                fontFeatureSettings = "tnum",
            ),
            color = if (session.isPaused) PolarColors.Accent else PolarColors.Ink,
        )
        Spacer(modifier = Modifier.height(8.dp))

        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            MenuCircleButton(
                label = "Rutina",
                icon = PolarIcons.ListBullets,
                container = PolarColors.Surface,
                content = PolarColors.Ink,
                border = PolarColors.Border,
                onClick = onOpenRoutineList,
            )
            MenuCircleButton(
                label = if (session.isPaused) "Reanudar" else "Pausa",
                icon = if (session.isPaused) PolarIcons.Play else PolarIcons.Pause,
                container = PolarColors.Surface,
                content = PolarColors.Ink,
                border = PolarColors.Border,
                onClick = onTogglePause,
            )
        }
        Spacer(modifier = Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            MenuCircleButton(
                label = "Siguiente",
                icon = PolarIcons.SkipForward,
                container = PolarColors.Accent,
                content = PolarColors.OnAccent,
                border = PolarColors.Accent,
                onClick = onNextExercise,
            )
            MenuCircleButton(
                label = "Finalizar",
                icon = PolarIcons.StopSquare,
                container = PolarColors.Danger,
                content = PolarColors.Ink,
                border = PolarColors.Danger,
                onClick = { finishStep = FinishStep.CHOOSE },
            )
        }
    }
}

@Composable
private fun MenuCircleButton(
    label: String,
    icon: ImageVector,
    container: Color,
    content: Color,
    border: Color,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(container)
                .border(1.dp, border, CircleShape),
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = content,
                modifier = Modifier.size(20.dp),
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = PolarColors.InkMuted,
            maxLines = 1,
        )
    }
}
