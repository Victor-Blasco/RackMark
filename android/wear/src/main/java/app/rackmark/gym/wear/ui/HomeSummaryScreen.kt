package app.rackmark.gym.wear.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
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
import app.rackmark.gym.wear.data.RecentSession
import app.rackmark.gym.wear.data.WearSnapshot
import app.rackmark.gym.wear.sync.RemotePhoneLive
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons
import app.rackmark.gym.wear.ui.live.PolarPillButton
import java.time.LocalDate

private val SummaryCardShape = RoundedCornerShape(16.dp)
private val SummaryCardBorder = BorderStroke(1.dp, PolarColors.Border)
private val SummaryContentPadding = PaddingValues(top = 36.dp, bottom = 48.dp, start = 18.dp, end = 18.dp)

/** Wear 01 — Inicio · Resumen (Pág. 1/2). */
@Composable
fun HomeSummaryScreen(
    snapshot: WearSnapshot?,
    refreshing: Boolean,
    pendingSyncCount: Int = 0,
    remotePhoneLive: RemotePhoneLive? = null,
    remoteClosedNotice: String? = null,
    onRetryUpload: () -> Unit = {},
    onAdoptRemoteSession: () -> Unit = {},
    onDismissRemoteNotice: () -> Unit = {},
    onGoTrain: () -> Unit,
    onRetrySync: () -> Unit,
) {
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()
    val today = remember { LocalDate.now() }

    ScreenScaffold(
        scrollState = listState,
        contentPadding = SummaryContentPadding,
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            if (remoteClosedNotice != null) {
                item(key = "remote-closed-notice") {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(PolarColors.Surface)
                                .border(SummaryCardBorder, RoundedCornerShape(50))
                                .clickable(onClick = onDismissRemoteNotice)
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        ) {
                            Icon(
                                imageVector = PolarIcons.Phone,
                                contentDescription = null,
                                tint = PolarColors.Accent,
                                modifier = Modifier.size(12.dp),
                            )
                            Text(
                                text = remoteClosedNotice,
                                style = MaterialTheme.typography.labelSmall,
                                color = PolarColors.Ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
            if (remotePhoneLive != null && remotePhoneLive.isActive) {
                item(key = "remote-phone-handoff") {
                    RemotePhoneLiveButton(
                        remote = remotePhoneLive,
                        transformation = SurfaceTransformation(transformationSpec),
                        modifier = Modifier
                            .fillMaxWidth()
                            .transformedHeight(this, transformationSpec),
                        onClick = onAdoptRemoteSession,
                    )
                }
            }
            if (pendingSyncCount > 0) {
                item(key = "pending-sync-chip") {
                    val label = if (pendingSyncCount == 1) {
                        "1 pendiente de sync"
                    } else {
                        "$pendingSyncCount pendientes de sync"
                    }
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(PolarColors.Surface)
                                .border(SummaryCardBorder, RoundedCornerShape(50))
                                .clickable(onClick = onRetryUpload)
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Icon(
                                imageVector = PolarIcons.CloudCheck,
                                contentDescription = null,
                                tint = PolarColors.Accent,
                                modifier = Modifier.size(12.dp),
                            )
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelSmall,
                                color = PolarColors.Ink,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
            if (snapshot == null) {
                item(key = "empty-sync") {
                    EmptySyncBlock(
                        refreshing = refreshing,
                        onRetrySync = onRetrySync,
                        onGoTrain = onGoTrain,
                    )
                }
            } else {
                val weekly = snapshot.weeklySummary
                item(key = "weekly-hero") {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = "Esta semana",
                            style = MaterialTheme.typography.bodySmall,
                            color = PolarColors.InkMuted,
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Row(
                            verticalAlignment = Alignment.Bottom,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                text = "${weekly.completedDays} / ${weekly.targetDays}",
                                style = MaterialTheme.typography.displaySmall.copy(fontSize = 26.sp),
                                color = PolarColors.Ink,
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "sesiones",
                                style = MaterialTheme.typography.bodySmall,
                                color = PolarColors.InkMuted,
                                modifier = Modifier.padding(bottom = 3.dp),
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        WeekDaysStrip(
                            mask = weekly.weekDaysMask,
                            todayIdx = weekly.todayWeekday,
                        )
                    }
                }

                item(key = "train-cta") {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        PolarPillButton(
                            onClick = onGoTrain,
                            containerColor = PolarColors.Accent,
                            modifier = Modifier
                                .fillMaxWidth(0.88f)
                                .height(40.dp),
                        ) {
                            Text(
                                text = "Entrenar",
                                style = MaterialTheme.typography.labelLarge,
                                color = PolarColors.OnAccent,
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Icon(
                                imageVector = PolarIcons.ArrowRight,
                                contentDescription = null,
                                tint = PolarColors.OnAccent,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }

                weekly.lastSession?.let { last ->
                    item(key = "last-session") {
                        LastSessionLine(
                            session = last,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 10.dp),
                        )
                    }
                }

                val moreSessions = weekly.recentSessions.drop(1)
                if (moreSessions.isNotEmpty()) {
                    item(key = "recent-header") {
                        Text(
                            text = "Recientes",
                            style = MaterialTheme.typography.bodySmall,
                            color = PolarColors.InkMuted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                        )
                    }
                    items(moreSessions, key = { it.id.ifBlank { "${it.day}-${it.date}" } }) { session ->
                        val transformation = SurfaceTransformation(transformationSpec)
                        RecentSessionRow(
                            session = session,
                            today = today,
                            modifier = Modifier
                                .fillMaxWidth()
                                .transformedHeight(this, transformationSpec)
                                .graphicsLayer {
                                    with(transformation) {
                                        applyContainerTransformation()
                                    }
                                },
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun RemotePhoneLiveButton(
    remote: RemotePhoneLive,
    transformation: SurfaceTransformation,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val done = remote.doneSetsCount
    val total = remote.totalSetsCount
    Button(
        onClick = onClick,
        transformation = transformation,
        colors = ButtonDefaults.buttonColors(
            containerColor = PolarColors.Accent,
            contentColor = PolarColors.OnAccent,
        ),
        shape = SummaryCardShape,
        modifier = modifier,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Icon(
                imageVector = PolarIcons.Phone,
                contentDescription = null,
                tint = PolarColors.OnAccent,
                modifier = Modifier.size(16.dp),
            )
            Spacer(modifier = Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "En móvil · ${remote.day}",
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                    color = PolarColors.OnAccent,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "$done/$total series · Retomar",
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.OnAccent.copy(alpha = 0.82f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(modifier = Modifier.width(6.dp))
            Icon(
                imageVector = PolarIcons.ArrowRight,
                contentDescription = "Retomar ${remote.day}",
                tint = PolarColors.OnAccent,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

@Composable
private fun WeekDaysStrip(mask: List<Boolean>, todayIdx: Int) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PolarFormat.WEEKDAY_LABELS.forEachIndexed { idx, label ->
            val done = mask.getOrNull(idx) == true
            val isToday = idx == todayIdx
            val bg = if (done) PolarColors.Accent else PolarColors.Surface
            val fg = if (done) PolarColors.OnAccent else if (isToday) PolarColors.Ink else PolarColors.InkMuted
            val borderColor = if (isToday && !done) PolarColors.Accent else PolarColors.Border
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(20.dp)
                    .clip(CircleShape)
                    .background(bg)
                    .border(width = if (isToday && !done) 1.5.dp else 1.dp, color = borderColor, shape = CircleShape),
            ) {
                Text(
                    text = label,
                    fontSize = 9.sp,
                    fontWeight = if (done || isToday) FontWeight.Bold else FontWeight.Medium,
                    color = fg,
                )
            }
        }
    }
}

@Composable
private fun LastSessionLine(
    session: RecentSession,
    modifier: Modifier = Modifier,
) {
    val summary = remember(session) {
        val parts = buildList {
            add(session.day)
            if (session.durMin > 0) add("${session.durMin} min")
            if (session.tonnageKg > 0) add(PolarFormat.tonnage(session.tonnageKg))
        }
        "Última: ${parts.joinToString(" · ")}"
    }
    Text(
        text = summary,
        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
        color = PolarColors.InkMuted,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        textAlign = TextAlign.Center,
        modifier = modifier.padding(top = 2.dp),
    )
}

@Composable
private fun RecentSessionRow(
    session: RecentSession,
    today: LocalDate,
    modifier: Modifier = Modifier,
) {
    val whenLabel = remember(session.date, today) {
        PolarFormat.relativeDay(session.date, today) ?: session.date
    }
    val metric = remember(session.tonnageKg, session.sets) {
        if (session.tonnageKg > 0) PolarFormat.tonnage(session.tonnageKg) else "${session.sets} series"
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = modifier
            .clip(SummaryCardShape)
            .background(PolarColors.Surface)
            .border(SummaryCardBorder, SummaryCardShape)
            .padding(horizontal = 12.dp, vertical = 9.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = session.day,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = PolarColors.Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = "$whenLabel · ${session.sets} series",
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = PolarColors.InkMuted,
                maxLines = 1,
            )
        }
        Spacer(modifier = Modifier.width(6.dp))
        Text(
            text = metric,
            style = MaterialTheme.typography.labelSmall,
            color = PolarColors.Ink,
        )
    }
}

@Composable
private fun EmptySyncBlock(
    refreshing: Boolean,
    onRetrySync: () -> Unit,
    onGoTrain: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 6.dp, vertical = 8.dp),
    ) {
        Text(
            text = "Sin sincronizar aún",
            style = MaterialTheme.typography.titleMedium,
            color = PolarColors.Ink,
            textAlign = TextAlign.Center,
        )
        Text(
            text = "Abre RackMark en tu teléfono para traer tus rutinas.",
            style = MaterialTheme.typography.bodySmall,
            color = PolarColors.InkMuted,
            textAlign = TextAlign.Center,
        )
        PolarPillButton(
            onClick = onRetrySync,
            enabled = !refreshing,
            containerColor = PolarColors.Accent,
            modifier = Modifier
                .fillMaxWidth(0.88f)
                .height(38.dp),
        ) {
            Text(
                text = if (refreshing) "Buscando..." else "Reintentar",
                style = MaterialTheme.typography.labelLarge,
                color = PolarColors.OnAccent,
            )
        }
        PolarPillButton(
            onClick = onGoTrain,
            border = SummaryCardBorder,
            containerColor = PolarColors.Surface,
            modifier = Modifier
                .fillMaxWidth(0.88f)
                .height(38.dp),
        ) {
            Text(
                text = "+ Entreno libre",
                style = MaterialTheme.typography.bodyMedium,
                color = PolarColors.Ink,
            )
        }
    }
}
