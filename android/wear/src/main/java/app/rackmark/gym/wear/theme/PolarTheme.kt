package app.rackmark.gym.wear.theme

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Typography

/** Tokens de color oficiales «Reloj GPS Polar» (DESIGN.md). */
object PolarColors {
    val Background = Color(0xFF0A0D0E)
    val Surface = Color(0xFF121719)
    val Border = Color(0xFF222B2E)
    val Accent = Color(0xFF2DD4BF)
    val OnAccent = Color(0xFF0A0D0E)
    val Positive = Color(0xFF22C55E)
    val Warning = Color(0xFFFCD34D)
    val Intensity = Color(0xFFC4B5FD)
    val Danger = Color(0xFFF43F5E)
    val Ink = Color(0xFFEEF3F5)
    val InkMuted = Color(0xFF94A3A8)
}

private val PolarColorScheme = ColorScheme(
    primary = PolarColors.Accent,
    onPrimary = PolarColors.OnAccent,
    primaryContainer = PolarColors.Accent.copy(alpha = 0.16f),
    onPrimaryContainer = PolarColors.Accent,
    secondary = PolarColors.Surface,
    onSecondary = PolarColors.Ink,
    secondaryContainer = PolarColors.Surface,
    onSecondaryContainer = PolarColors.Ink,
    tertiary = PolarColors.Positive,
    onTertiary = PolarColors.OnAccent,
    background = PolarColors.Background,
    onBackground = PolarColors.Ink,
    onSurface = PolarColors.Ink,
    onSurfaceVariant = PolarColors.InkMuted,
    outline = PolarColors.Border,
    outlineVariant = PolarColors.Border,
    error = PolarColors.Danger,
    onError = PolarColors.Ink,
)

private val BaseTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 30.sp,
        fontFeatureSettings = "tnum",
        color = PolarColors.Ink,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 22.sp,
        color = PolarColors.Ink,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 19.sp,
        color = PolarColors.Ink,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 17.sp,
        color = PolarColors.Ink,
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 11.sp,
        lineHeight = 15.sp,
        color = PolarColors.InkMuted,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 18.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontFeatureSettings = "tnum",
        color = PolarColors.InkMuted,
    ),
)

@Composable
fun PolarWearTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = PolarColorScheme,
        typography = BaseTypography,
        content = content,
    )
}
