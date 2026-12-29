package app.rackmark.gym.wear.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/** Iconos vectoriales mínimos estilo Phosphor Bold (sin `material-icons-extended`). */
object PolarIcons {
    val Play: ImageVector = ImageVector.Builder(
        name = "Play",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(7.5f, 5.2f)
            lineTo(19f, 12f)
            lineTo(7.5f, 18.8f)
            close()
        }
    }.build()

    val ArrowRight: ImageVector = ImageVector.Builder(
        name = "ArrowRight",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.6f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(5f, 12f)
            lineTo(19f, 12f)
            moveTo(13f, 6f)
            lineTo(19f, 12f)
            lineTo(13f, 18f)
        }
    }.build()

    val Plus: ImageVector = ImageVector.Builder(
        name = "Plus",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.6f,
            strokeLineCap = StrokeCap.Round,
        ) {
            moveTo(12f, 5f)
            lineTo(12f, 19f)
            moveTo(5f, 12f)
            lineTo(19f, 12f)
        }
    }.build()

    val Check: ImageVector = ImageVector.Builder(
        name = "Check",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.8f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(4.5f, 12.5f)
            lineTo(9.5f, 17.5f)
            lineTo(19.5f, 6.5f)
        }
    }.build()

    val ChevronLeft: ImageVector = ImageVector.Builder(
        name = "ChevronLeft",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.6f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(15f, 6f)
            lineTo(9f, 12f)
            lineTo(15f, 18f)
        }
    }.build()

    val Heart: ImageVector = ImageVector.Builder(
        name = "Heart",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(12f, 20.5f)
            curveTo(12f, 20.5f, 4f, 15.2f, 4f, 9.2f)
            curveTo(4f, 6.4f, 6.1f, 4.3f, 8.7f, 4.3f)
            curveTo(10.3f, 4.3f, 11.4f, 5.1f, 12f, 6.2f)
            curveTo(12.6f, 5.1f, 13.7f, 4.3f, 15.3f, 4.3f)
            curveTo(17.9f, 4.3f, 20f, 6.4f, 20f, 9.2f)
            curveTo(20f, 15.2f, 12f, 20.5f, 12f, 20.5f)
            close()
        }
    }.build()

    val Edit: ImageVector = ImageVector.Builder(
        name = "Edit",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.4f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(4f, 20f)
            lineTo(8.5f, 19f)
            lineTo(19f, 8.5f)
            lineTo(15.5f, 5f)
            lineTo(5f, 15.5f)
            close()
        }
    }.build()

    val Mic: ImageVector = ImageVector.Builder(
        name = "Mic",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.4f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(12f, 3f)
            curveTo(10.3f, 3f, 9f, 4.3f, 9f, 6f)
            lineTo(9f, 11f)
            curveTo(9f, 12.7f, 10.3f, 14f, 12f, 14f)
            curveTo(13.7f, 14f, 15f, 12.7f, 15f, 11f)
            lineTo(15f, 6f)
            curveTo(15f, 4.3f, 13.7f, 3f, 12f, 3f)
            close()
            moveTo(6f, 11f)
            curveTo(6f, 14.3f, 8.7f, 17f, 12f, 17f)
            curveTo(15.3f, 17f, 18f, 14.3f, 18f, 11f)
            moveTo(12f, 17f)
            lineTo(12f, 21f)
        }
    }.build()

    val Swap: ImageVector = ImageVector.Builder(
        name = "Swap",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.4f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(4f, 9f)
            lineTo(18f, 9f)
            moveTo(14f, 5f)
            lineTo(18f, 9f)
            lineTo(14f, 13f)
            moveTo(20f, 15f)
            lineTo(6f, 15f)
            moveTo(10f, 11f)
            lineTo(6f, 15f)
            lineTo(10f, 19f)
        }
    }.build()

    val ListBullets: ImageVector = ImageVector.Builder(
        name = "ListBullets",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.5f,
            strokeLineCap = StrokeCap.Round,
        ) {
            moveTo(9f, 6f)
            lineTo(20f, 6f)
            moveTo(9f, 12f)
            lineTo(20f, 12f)
            moveTo(9f, 18f)
            lineTo(20f, 18f)
            moveTo(4.5f, 6f)
            lineTo(4.6f, 6f)
            moveTo(4.5f, 12f)
            lineTo(4.6f, 12f)
            moveTo(4.5f, 18f)
            lineTo(4.6f, 18f)
        }
    }.build()

    val Pause: ImageVector = ImageVector.Builder(
        name = "Pause",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(6.5f, 5f)
            lineTo(10.5f, 5f)
            lineTo(10.5f, 19f)
            lineTo(6.5f, 19f)
            close()
            moveTo(13.5f, 5f)
            lineTo(17.5f, 5f)
            lineTo(17.5f, 19f)
            lineTo(13.5f, 19f)
            close()
        }
    }.build()

    val SkipForward: ImageVector = ImageVector.Builder(
        name = "SkipForward",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(5f, 5.5f)
            lineTo(15f, 12f)
            lineTo(5f, 18.5f)
            close()
            moveTo(16.5f, 5.5f)
            lineTo(19f, 5.5f)
            lineTo(19f, 18.5f)
            lineTo(16.5f, 18.5f)
            close()
        }
    }.build()

    val SkipBack: ImageVector = ImageVector.Builder(
        name = "SkipBack",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(19f, 5.5f)
            lineTo(9f, 12f)
            lineTo(19f, 18.5f)
            close()
            moveTo(5f, 5.5f)
            lineTo(7.5f, 5.5f)
            lineTo(7.5f, 18.5f)
            lineTo(5f, 18.5f)
            close()
        }
    }.build()

    val StopSquare: ImageVector = ImageVector.Builder(
        name = "StopSquare",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(6f, 6f)
            lineTo(18f, 6f)
            lineTo(18f, 18f)
            lineTo(6f, 18f)
            close()
        }
    }.build()

    val Star: ImageVector = ImageVector.Builder(
        name = "Star",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(12f, 2.8f)
            lineTo(14.8f, 8.8f)
            lineTo(21.4f, 9.6f)
            lineTo(16.5f, 14.2f)
            lineTo(17.8f, 20.8f)
            lineTo(12f, 17.5f)
            lineTo(6.2f, 20.8f)
            lineTo(7.5f, 14.2f)
            lineTo(2.6f, 9.6f)
            lineTo(9.2f, 8.8f)
            close()
        }
    }.build()

    val Search: ImageVector = ImageVector.Builder(
        name = "Search",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.4f,
            strokeLineCap = StrokeCap.Round,
        ) {
            moveTo(11f, 4f)
            curveTo(7.1f, 4f, 4f, 7.1f, 4f, 11f)
            curveTo(4f, 14.9f, 7.1f, 18f, 11f, 18f)
            curveTo(14.9f, 18f, 18f, 14.9f, 18f, 11f)
            curveTo(18f, 7.1f, 14.9f, 4f, 11f, 4f)
            close()
            moveTo(16.2f, 16.2f)
            lineTo(20.5f, 20.5f)
        }
    }.build()

    val VolumeUp: ImageVector = ImageVector.Builder(
        name = "VolumeUp",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.3f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(4f, 9f)
            lineTo(8f, 9f)
            lineTo(13f, 5f)
            lineTo(13f, 19f)
            lineTo(8f, 15f)
            lineTo(4f, 15f)
            close()
            moveTo(16.5f, 9.5f)
            curveTo(17.8f, 10.8f, 17.8f, 13.2f, 16.5f, 14.5f)
            moveTo(19f, 7f)
            curveTo(21.4f, 9.8f, 21.4f, 14.2f, 19f, 17f)
        }
    }.build()

    val VolumeDown: ImageVector = ImageVector.Builder(
        name = "VolumeDown",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.3f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(5f, 9f)
            lineTo(9f, 9f)
            lineTo(14f, 5f)
            lineTo(14f, 19f)
            lineTo(9f, 15f)
            lineTo(5f, 15f)
            close()
            moveTo(17.5f, 9.5f)
            curveTo(18.8f, 10.8f, 18.8f, 13.2f, 17.5f, 14.5f)
        }
    }.build()

    val CloudCheck: ImageVector = ImageVector.Builder(
        name = "CloudCheck",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(7f, 18f)
            curveTo(4.2f, 18f, 2f, 15.9f, 2f, 13.2f)
            curveTo(2f, 10.9f, 3.6f, 9f, 5.8f, 8.5f)
            curveTo(6.6f, 5.8f, 9.1f, 4f, 12f, 4f)
            curveTo(15.6f, 4f, 18.5f, 6.8f, 18.5f, 10.3f)
            curveTo(20.6f, 10.7f, 22f, 12.3f, 22f, 14.3f)
            curveTo(22f, 16.4f, 20.3f, 18f, 18.1f, 18f)
            close()
            moveTo(9.2f, 12.8f)
            lineTo(11.3f, 14.9f)
            lineTo(15.2f, 10.8f)
        }
    }.build()

    val Phone: ImageVector = ImageVector.Builder(
        name = "Phone",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(7.5f, 3f)
            lineTo(16.5f, 3f)
            curveTo(17.6f, 3f, 18.5f, 3.9f, 18.5f, 5f)
            lineTo(18.5f, 19f)
            curveTo(18.5f, 20.1f, 17.6f, 21f, 16.5f, 21f)
            lineTo(7.5f, 21f)
            curveTo(6.4f, 21f, 5.5f, 20.1f, 5.5f, 19f)
            lineTo(5.5f, 5f)
            curveTo(5.5f, 3.9f, 6.4f, 3f, 7.5f, 3f)
            close()
            moveTo(10.5f, 17.5f)
            lineTo(13.5f, 17.5f)
        }
    }.build()

    val Link: ImageVector = ImageVector.Builder(
        name = "Link",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.4f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(10f, 14f)
            lineTo(14f, 10f)
            moveTo(13.5f, 6.5f)
            lineTo(15.5f, 4.5f)
            curveTo(17f, 3f, 19.5f, 3f, 21f, 4.5f)
            curveTo(22.5f, 6f, 22.5f, 8.5f, 21f, 10f)
            lineTo(18f, 13f)
            moveTo(10.5f, 17.5f)
            lineTo(8.5f, 19.5f)
            curveTo(7f, 21f, 4.5f, 21f, 3f, 19.5f)
            curveTo(1.5f, 18f, 1.5f, 15.5f, 3f, 14f)
            lineTo(6f, 11f)
        }
    }.build()

    val VolumeMute: ImageVector = ImageVector.Builder(
        name = "VolumeMute",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.3f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(4f, 9f)
            lineTo(8f, 9f)
            lineTo(13f, 5f)
            lineTo(13f, 19f)
            lineTo(8f, 15f)
            lineTo(4f, 15f)
            close()
            moveTo(16.5f, 9.5f)
            lineTo(20.5f, 14.5f)
            moveTo(20.5f, 9.5f)
            lineTo(16.5f, 14.5f)
        }
    }.build()

    val Trash: ImageVector = ImageVector.Builder(
        name = "Trash",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2.2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(4f, 7f)
            lineTo(20f, 7f)
            moveTo(9f, 7f)
            lineTo(9f, 4.5f)
            lineTo(15f, 4.5f)
            lineTo(15f, 7f)
            moveTo(6.5f, 7f)
            lineTo(7.5f, 19.5f)
            lineTo(16.5f, 19.5f)
            lineTo(17.5f, 7f)
        }
    }.build()
}
