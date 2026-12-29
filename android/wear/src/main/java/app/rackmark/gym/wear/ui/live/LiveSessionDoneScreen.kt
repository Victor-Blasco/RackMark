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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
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
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import app.rackmark.gym.wear.live.FinishedSessionSummary
import app.rackmark.gym.wear.sync.WorkoutSyncStatus
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons
import kotlinx.coroutines.launch

private val PrPillShape = RoundedCornerShape(50)
private val PhoneBtnBorder = BorderStroke(1.dp, PolarColors.Border)
private val DonePadding = PaddingValues(top = 36.dp, bottom = 36.dp, start = 18.dp, end = 18.dp)

private enum class OpenPhoneState { IDLE, OPENING, OPENED, FAILED }

/** Wear 10 — Resumen final de sesión con estado real de sincronización y apertura en teléfono. */
@Composable
fun LiveSessionDoneScreen(
    summary: FinishedSessionSummary,
    syncStatus: WorkoutSyncStatus,
    onRetryUpload: () -> Unit,
    onOpenOnPhone: suspend () -> Boolean,
    onDone: () -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val scope = rememberCoroutineScope()
    var openPhoneState by remember(summary.sessionId) { mutableStateOf(OpenPhoneState.IDLE) }

    ScreenScaffold(
        scrollState = listState,
        contentPadding = DonePadding,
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
                    modifier = Modifier.fillMaxWidth(),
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
                    Spacer(modifier = Modifier.height(2.dp))
                    SyncStatusLine(
                        syncStatus = syncStatus,
                        onRetryUpload = onRetryUpload,
                    )
                }
            }

            item(key = "stats") {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth(),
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
                            .padding(horizontal = 12.dp, vertical = 4.dp),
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

            if (summary.doneSets > 0) {
                item(key = "open-phone") {
                    val label = when (openPhoneState) {
                        OpenPhoneState.IDLE -> "Ver en teléfono"
                        OpenPhoneState.OPENING -> "Abriendo..."
                        OpenPhoneState.OPENED -> "Abierto en teléfono"
                        OpenPhoneState.FAILED -> "Teléfono desconectado"
                    }
                    PolarPillButton(
                        onClick = {
                            if (openPhoneState == OpenPhoneState.OPENING) return@PolarPillButton
                            openPhoneState = OpenPhoneState.OPENING
                            scope.launch {
                                val ok = onOpenOnPhone()
                                openPhoneState = if (ok) OpenPhoneState.OPENED else OpenPhoneState.FAILED
                            }
                        },
                        enabled = openPhoneState != OpenPhoneState.OPENING,
                        containerColor = PolarColors.Surface,
                        border = PhoneBtnBorder,
                        modifier = Modifier
                            .fillMaxWidth(0.92f)
                            .height(38.dp)
                            .padding(top = 2.dp),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Phone,
                            contentDescription = null,
                            tint = PolarColors.Accent,
                            modifier = Modifier.size(14.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = label,
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = if (openPhoneState == OpenPhoneState.FAILED) PolarColors.InkMuted else PolarColors.Ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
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
                        .padding(horizontal = 8.dp),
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

            item(key = "done-cta") {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 8.dp),
                ) {
                    PolarPillButton(
                        onClick = onDone,
                        containerColor = PolarColors.Accent,
                        modifier = Modifier
                            .fillMaxWidth(0.76f)
                            .height(38.dp),
                    ) {
                        Text(
                            text = "Listo",
                            style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                            color = PolarColors.OnAccent,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SyncStatusLine(
    syncStatus: WorkoutSyncStatus,
    onRetryUpload: () -> Unit,
) {
    when (syncStatus) {
        WorkoutSyncStatus.SYNCED -> Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = PolarIcons.CloudCheck,
                contentDescription = null,
                tint = PolarColors.Positive,
                modifier = Modifier.size(13.dp),
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text(
                text = "Sincronizado con el teléfono",
                style = MaterialTheme.typography.bodySmall,
                color = PolarColors.Positive,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        WorkoutSyncStatus.SYNCING -> Text(
            text = "Sincronizando...",
            style = MaterialTheme.typography.bodySmall,
            color = PolarColors.Accent,
        )

        WorkoutSyncStatus.PENDING -> Text(
            text = "Pendiente de sincronizar",
            style = MaterialTheme.typography.bodySmall,
            color = PolarColors.InkMuted,
            modifier = Modifier
                .clip(PrPillShape)
                .clickable(onClick = onRetryUpload)
                .padding(horizontal = 8.dp, vertical = 2.dp),
        )

        WorkoutSyncStatus.NONE -> Text(
            text = "Sin series completadas",
            style = MaterialTheme.typography.bodySmall,
            color = PolarColors.InkMuted,
        )
    }
}
