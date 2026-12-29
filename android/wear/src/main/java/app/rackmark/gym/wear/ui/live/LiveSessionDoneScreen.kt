package app.rackmark.gym.wear.ui.live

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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import app.rackmark.gym.wear.live.FinishedSessionSummary
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val PrPillShape = RoundedCornerShape(50)
private val DonePadding = PaddingValues(top = 40.dp, bottom = 58.dp, start = 20.dp, end = 20.dp)

/** Wear 10 — Resumen final de sesión (pendiente envío + `Ver en teléfono` en Fase 3). */
@Composable
fun LiveSessionDoneScreen(
    summary: FinishedSessionSummary,
    onDone: () -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()

    ScreenScaffold(
        scrollState = listState,
        contentPadding = DonePadding,
        edgeButton = {
            EdgeButton(
                onClick = onDone,
                buttonSize = EdgeButtonSize.Small,
                colors = ButtonDefaults.buttonColors(
                    containerColor = PolarColors.Accent,
                    contentColor = PolarColors.OnAccent,
                ),
            ) {
                Text(
                    text = "Listo",
                    style = MaterialTheme.typography.labelLarge,
                    color = PolarColors.OnAccent,
                )
            }
        },
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            item(key = "title") {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = PolarIcons.Check,
                            contentDescription = null,
                            tint = PolarColors.Positive,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "${summary.day} guardado",
                            style = MaterialTheme.typography.titleMedium,
                            color = PolarColors.Ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        text = "Guardado en el reloj",
                        style = MaterialTheme.typography.bodySmall,
                        color = PolarColors.InkMuted,
                    )
                }
            }

            item(key = "stats") {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                ) {
                    Text(
                        text = PolarFormat.clockMmSs(summary.durationSec),
                        style = MaterialTheme.typography.displaySmall.copy(
                            fontSize = 30.sp,
                            lineHeight = 34.sp,
                            fontFeatureSettings = "tnum",
                        ),
                        color = PolarColors.Ink,
                    )
                    Text(
                        text = "${PolarFormat.tonnage(summary.tonnageKg)} · ${summary.doneSets} series",
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = PolarColors.InkMuted,
                    )
                }
            }

            if (summary.prsCount > 0) {
                item(key = "prs") {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .clip(PrPillShape)
                            .background(PolarColors.Positive)
                            .padding(horizontal = 12.dp, vertical = 4.dp)
                            .transformedHeight(this, transformationSpec),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Star,
                            contentDescription = null,
                            tint = PolarColors.OnAccent,
                            modifier = Modifier.size(12.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = if (summary.prsCount == 1) "1 PR" else "${summary.prsCount} PRs",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                            color = PolarColors.OnAccent,
                        )
                    }
                }
            }

            if (summary.avgHr != null) {
                item(key = "hr") {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        modifier = Modifier.transformedHeight(this, transformationSpec),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Heart,
                            contentDescription = null,
                            tint = PolarColors.Danger,
                            modifier = Modifier.size(12.dp),
                        )
                        val maxTxt = summary.maxHr?.let { " · $it máx" } ?: ""
                        Text(
                            text = "${summary.avgHr} med$maxTxt",
                            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                            color = PolarColors.InkMuted,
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

            items(summary.exercises.filter { it.doneSets > 0 }, key = { it.name }) { ex ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .transformedHeight(this, transformationSpec),
                ) {
                    Text(
                        text = ex.name,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (ex.hasPr) PolarColors.Positive else PolarColors.Ink,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "${ex.doneSets}/${ex.totalSets}",
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = PolarColors.InkMuted,
                        textAlign = TextAlign.End,
                    )
                }
            }
        }
    }
}
