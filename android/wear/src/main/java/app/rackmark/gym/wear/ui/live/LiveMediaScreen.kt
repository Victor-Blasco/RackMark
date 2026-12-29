package app.rackmark.gym.wear.ui.live

import android.content.Context
import android.media.AudioManager
import android.os.SystemClock
import android.view.KeyEvent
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarIcons

/** Página derecha de la cruz `En vivo`: controles multimedia nativos del reloj vía `AudioManager`. */
@Composable
fun LiveMediaScreen() {
    val context = LocalContext.current

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .background(PolarColors.Background)
            .padding(horizontal = 24.dp),
    ) {
        Text(
            text = "Música",
            style = MaterialTheme.typography.titleMedium,
            color = PolarColors.Ink,
        )
        Spacer(modifier = Modifier.height(14.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            MediaCircleButton(
                sizeDp = 44,
                filled = false,
                onClick = { sendMediaKey(context, KeyEvent.KEYCODE_MEDIA_PREVIOUS) },
            ) {
                Icon(
                    imageVector = PolarIcons.SkipBack,
                    contentDescription = "Anterior",
                    tint = PolarColors.Ink,
                    modifier = Modifier.size(18.dp),
                )
            }
            MediaCircleButton(
                sizeDp = 58,
                filled = true,
                onClick = { sendMediaKey(context, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) },
            ) {
                Icon(
                    imageVector = PolarIcons.Play,
                    contentDescription = "Reproducir o pausar",
                    tint = PolarColors.OnAccent,
                    modifier = Modifier.size(24.dp),
                )
            }
            MediaCircleButton(
                sizeDp = 44,
                filled = false,
                onClick = { sendMediaKey(context, KeyEvent.KEYCODE_MEDIA_NEXT) },
            ) {
                Icon(
                    imageVector = PolarIcons.SkipForward,
                    contentDescription = "Siguiente",
                    tint = PolarColors.Ink,
                    modifier = Modifier.size(18.dp),
                )
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            MediaCircleButton(
                sizeDp = 42,
                filled = false,
                onClick = { adjustVolume(context, AudioManager.ADJUST_LOWER) },
            ) {
                Icon(
                    imageVector = PolarIcons.VolumeDown,
                    contentDescription = "Bajar volumen",
                    tint = PolarColors.InkMuted,
                    modifier = Modifier.size(18.dp),
                )
            }
            MediaCircleButton(
                sizeDp = 42,
                filled = false,
                onClick = { adjustVolume(context, AudioManager.ADJUST_RAISE) },
            ) {
                Icon(
                    imageVector = PolarIcons.VolumeUp,
                    contentDescription = "Subir volumen",
                    tint = PolarColors.InkMuted,
                    modifier = Modifier.size(18.dp),
                )
            }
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

private fun sendMediaKey(context: Context, keyCode: Int) {
    val audio = context.getSystemService(AudioManager::class.java) ?: return
    val now = SystemClock.uptimeMillis()
    runCatching {
        audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
        audio.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0))
    }
}

private fun adjustVolume(context: Context, direction: Int) {
    val audio = context.getSystemService(AudioManager::class.java) ?: return
    runCatching { audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, 0) }
}
