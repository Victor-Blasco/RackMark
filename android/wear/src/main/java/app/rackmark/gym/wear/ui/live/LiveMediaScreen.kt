package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.media.WearMediaState
import app.rackmark.gym.wear.media.WearMediaStateCodec
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarIcons

private val ProgressTrackShape = RoundedCornerShape(50)
private val AppPillShape = RoundedCornerShape(50)
private val SecondaryBorder = BorderStroke(1.dp, PolarColors.Border)
private val AccentBorder = BorderStroke(1.dp, PolarColors.Accent.copy(alpha = 0.65f))

/**
 * Página derecha de la cruz `En vivo`: reproductor multimedia sincronizado con el teléfono
 * (app, canción, artista, duración/progreso, Play/Pause real y botón único de volumen en arco).
 */
@Composable
fun LiveMediaScreen(
    state: WearMediaState,
    nowMs: Long,
    onPrev: () -> Unit,
    onPlayPause: () -> Unit,
    onNext: () -> Unit,
    onOpenVolume: () -> Unit,
    onOpenPhonePermission: () -> Unit,
    canOpenApp: Boolean = false,
    onOpenApp: () -> Unit = {},
) {
    val estimatedPosMs = WearMediaStateCodec.estimatePositionMs(state, nowMs)
    val durationMs = state.durationMs
    val progress = if (durationMs > 0L) (estimatedPosMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0f
    val needsPermission = state.phoneConnected && !state.permissionGranted

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(top = 30.dp, bottom = 22.dp, start = 20.dp, end = 20.dp),
    ) {
        if (state.appName != null && canOpenApp) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .clip(AppPillShape)
                    .background(PolarColors.Accent.copy(alpha = 0.12f))
                    .border(1.dp, PolarColors.Accent.copy(alpha = 0.45f), AppPillShape)
                    .clickable(onClick = onOpenApp)
                    .padding(horizontal = 10.dp, vertical = 2.dp),
            ) {
                Text(
                    text = "${state.appName} ↗",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    color = PolarColors.Accent,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        } else {
            Text(
                text = state.appName ?: "Música",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                ),
                color = if (state.appName != null) PolarColors.Accent else PolarColors.InkMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(0.76f),
            )
        }

        Spacer(modifier = Modifier.height(3.dp))

        if (needsPermission) {
            Text(
                text = "Reproducción en móvil",
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp),
                color = PolarColors.Ink,
                maxLines = 1,
                textAlign = TextAlign.Center,
            )
            Spacer(modifier = Modifier.height(4.dp))
            PolarPillButton(
                onClick = onOpenPhonePermission,
                containerColor = PolarColors.Surface,
                border = AccentBorder,
                horizontalPadding = 10.dp,
                modifier = Modifier.height(24.dp),
            ) {
                Text(
                    text = "Activar info en móvil",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                    ),
                    color = PolarColors.Accent,
                    maxLines = 1,
                )
            }
        } else {
            Text(
                text = state.title ?: if (state.hasSession) "Sin título" else "Sin reproducción",
                style = MaterialTheme.typography.titleMedium.copy(
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                ),
                color = PolarColors.Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth(0.84f)
                    .basicMarquee(iterations = Int.MAX_VALUE),
            )
            if (!state.artist.isNullOrBlank()) {
                Text(
                    text = state.artist,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp),
                    color = PolarColors.InkMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(0.78f),
                )
            }
            if (durationMs > 0L) {
                Spacer(modifier = Modifier.height(5.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth(0.62f)
                        .height(2.dp)
                        .clip(ProgressTrackShape)
                        .background(PolarColors.Border),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(progress)
                            .fillMaxHeight()
                            .clip(ProgressTrackShape)
                            .background(PolarColors.Accent),
                    )
                }
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = "${WearMediaStateCodec.formatDurationMs(estimatedPosMs)} / ${WearMediaStateCodec.formatDurationMs(durationMs)}",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = 10.sp,
                        fontFeatureSettings = "tnum",
                    ),
                    color = PolarColors.InkMuted,
                    maxLines = 1,
                )
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            MediaCircleButton(
                sizeDp = 40,
                filled = false,
                onClick = onPrev,
            ) {
                Icon(
                    imageVector = PolarIcons.SkipBack,
                    contentDescription = "Anterior",
                    tint = PolarColors.Ink,
                    modifier = Modifier.size(17.dp),
                )
            }
            MediaCircleButton(
                sizeDp = 52,
                filled = true,
                onClick = onPlayPause,
            ) {
                Icon(
                    imageVector = if (state.isPlaying) PolarIcons.Pause else PolarIcons.Play,
                    contentDescription = if (state.isPlaying) "Pausar" else "Reproducir",
                    tint = PolarColors.OnAccent,
                    modifier = Modifier.size(22.dp),
                )
            }
            MediaCircleButton(
                sizeDp = 40,
                filled = false,
                onClick = onNext,
            ) {
                Icon(
                    imageVector = PolarIcons.SkipForward,
                    contentDescription = "Siguiente",
                    tint = PolarColors.Ink,
                    modifier = Modifier.size(17.dp),
                )
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        PolarPillButton(
            onClick = onOpenVolume,
            containerColor = PolarColors.Surface,
            border = SecondaryBorder,
            horizontalPadding = 14.dp,
            modifier = Modifier.height(32.dp),
        ) {
            Icon(
                imageVector = if (state.volume <= 0) PolarIcons.VolumeMute else PolarIcons.VolumeUp,
                contentDescription = "Ajustar volumen",
                tint = PolarColors.Accent,
                modifier = Modifier.size(15.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = "${state.volumePercent}%",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFeatureSettings = "tnum",
                ),
                color = PolarColors.Ink,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun MediaCircleButton(
    sizeDp: Int,
    filled: Boolean,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(sizeDp.dp)
            .clip(CircleShape)
            .background(if (filled) PolarColors.Accent else PolarColors.Surface)
            .border(1.dp, if (filled) PolarColors.Accent else PolarColors.Border, CircleShape)
            .clickable(onClick = onClick),
    ) {
        content()
    }
}
