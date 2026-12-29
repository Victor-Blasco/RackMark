package app.rackmark.gym.wear.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.rackmark.gym.wear.live.SetKind
import app.rackmark.gym.wear.theme.PolarColors

val WearPillShape = RoundedCornerShape(50)

/** Color semántico oficial de RackMark para cada `SetKind` (sin usar rojo para `Fallo`). */
fun setKindColor(kind: SetKind): Color = when (kind) {
    SetKind.WARMUP -> PolarColors.Warning
    SetKind.STANDARD -> PolarColors.Ink
    SetKind.FAILURE -> PolarColors.Intensity
    SetKind.DROP -> PolarColors.Accent
}

/**
 * Botón en pastilla compacto y centrado al píxel para pantallas circulares Wear OS.
 * Evita el `minHeight`, el padding vertical oculto y la alineación `Start` de `Button` M3
 * cuando la altura está por debajo de `48dp`.
 */
@Composable
fun PolarPillButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    containerColor: Color = PolarColors.Accent,
    border: BorderStroke? = null,
    horizontalPadding: Dp = 14.dp,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    val bg = if (enabled) containerColor else containerColor.copy(alpha = 0.45f)
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .clip(WearPillShape)
            .background(bg)
            .then(if (border != null) Modifier.border(border, WearPillShape) else Modifier)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = horizontalPadding),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
            content = content,
        )
    }
}
