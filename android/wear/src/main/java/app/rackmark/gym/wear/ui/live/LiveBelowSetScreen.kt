package app.rackmark.gym.wear.ui.live

import android.app.RemoteInput
import android.os.Bundle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import androidx.wear.input.RemoteInputIntentHelper
import app.rackmark.gym.wear.live.LiveSessionState
import app.rackmark.gym.wear.theme.PolarColors
import app.rackmark.gym.wear.theme.PolarFormat
import app.rackmark.gym.wear.theme.PolarIcons

private val RowShape = RoundedCornerShape(14.dp)
private val CardBorder = BorderStroke(1.dp, PolarColors.Border)
private val BelowPadding = PaddingValues(top = 34.dp, bottom = 38.dp, start = 16.dp, end = 16.dp)
private const val KEY_NOTE_INPUT = "note_voice_input"

/** Wear 07 — Bajo la Serie (volver arriba en 1 toque, series tocables, historial y nota por voz). */
@Composable
fun LiveBelowSetScreen(
    session: LiveSessionState,
    nowMs: Long,
    onBackToTop: () -> Unit,
    onEditSet: (Int, Int) -> Unit,
    onAddSet: (Int) -> Unit,
    onUpdateNote: (Int, String) -> Unit,
) {
    val exIdx = session.curExIdx
    val ex = session.currentExercise ?: return
    val listState = rememberTransformingLazyColumnState()
    val transformationSpec = rememberTransformationSpec()

    val noteLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val bundle: Bundle? = result.data?.let { RemoteInput.getResultsFromIntent(it) }
        val text = bundle?.getCharSequence(KEY_NOTE_INPUT)?.toString()
        if (!text.isNullOrBlank()) {
            onUpdateNote(exIdx, text)
        }
    }

    val headerLabel = if (session.rest != null) {
        "Series · Desc. ${PolarFormat.clockMmSs(session.restRemainingSec(nowMs))}"
    } else {
        "Series · ${ex.doneSetsCount}/${ex.sets.size}"
    }

    ScreenScaffold(
        scrollState = listState,
        contentPadding = BelowPadding,
    ) { contentPadding ->
        TransformingLazyColumn(
            state = listState,
            contentPadding = contentPadding,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier
                .fillMaxSize()
                .background(PolarColors.Background),
        ) {
            item(key = "back-top") {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    PolarPillButton(
                        onClick = onBackToTop,
                        containerColor = PolarColors.Surface,
                        border = CardBorder,
                        horizontalPadding = 12.dp,
                        modifier = Modifier.height(30.dp),
                    ) {
                        Text(
                            text = "↑ Serie activa",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = PolarColors.Accent,
                            maxLines = 1,
                        )
                    }
                }
            }

            item(key = "header") {
                Text(
                    text = headerLabel,
                    style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                    color = PolarColors.Ink,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            itemsIndexed(ex.sets, key = { idx, _ -> "set-$idx" }) { idx, s ->
                val isCurrent = idx == session.curSetIdx && !s.done
                val border = when {
                    isCurrent -> BorderStroke(1.dp, PolarColors.Accent)
                    else -> CardBorder
                }
                val repsLabel = when {
                    s.rL != null && s.rR != null -> "${s.rL}/${s.rR}"
                    ex.tracking == "time" -> "${s.r}s"
                    else -> "${s.r}"
                }
                val prefixColor = if (s.done) PolarColors.Positive else setKindColor(s.kind)

                Button(
                    onClick = { onEditSet(exIdx, idx) },
                    transformation = SurfaceTransformation(transformationSpec),
                    border = border,
                    shape = RowShape,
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
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = "${idx + 1} · ${s.kind.shortLabel}",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                color = prefixColor,
                            )
                            if (s.done) {
                                Spacer(modifier = Modifier.width(4.dp))
                                Icon(
                                    imageVector = PolarIcons.Check,
                                    contentDescription = null,
                                    tint = PolarColors.Positive,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                        Text(
                            text = "${PolarFormat.kgCompact(s.w)} × $repsLabel",
                            style = MaterialTheme.typography.bodyMedium.copy(
                                fontWeight = FontWeight.SemiBold,
                                fontFeatureSettings = "tnum",
                            ),
                            color = PolarColors.Ink,
                        )
                    }
                }
            }

            item(key = "add-set") {
                PolarPillButton(
                    onClick = { onAddSet(exIdx) },
                    containerColor = PolarColors.Surface,
                    border = CardBorder,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(38.dp),
                ) {
                    Icon(
                        imageVector = PolarIcons.Plus,
                        contentDescription = null,
                        tint = PolarColors.Accent,
                        modifier = Modifier.size(15.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Añadir serie",
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                        color = PolarColors.Accent,
                    )
                }
            }

            if (ex.history.isNotEmpty()) {
                item(key = "hist-divider") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp)
                            .height(1.dp)
                            .background(PolarColors.Border),
                    )
                }
                item(key = "hist-title") {
                    Text(
                        text = "Historial",
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = PolarColors.InkMuted,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp),
                    )
                }
                itemsIndexed(ex.history.take(3), key = { idx, h -> "hist-$idx-${h.date}" }) { _, entry ->
                    val shortDate = remember(entry.date) {
                        PolarFormat.relativeDay(entry.date) ?: entry.date
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = "$shortDate: ${entry.summary}",
                            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                            color = PolarColors.Ink,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            item(key = "note-btn") {
                Button(
                    onClick = {
                        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
                        val remoteInput = RemoteInput.Builder(KEY_NOTE_INPUT)
                            .setLabel("Nota del ejercicio")
                            .build()
                        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(remoteInput))
                        RemoteInputIntentHelper.putTitleExtra(intent, ex.name)
                        runCatching { noteLauncher.launch(intent) }
                    },
                    transformation = SurfaceTransformation(transformationSpec),
                    border = CardBorder,
                    shape = RowShape,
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
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(
                            imageVector = PolarIcons.Mic,
                            contentDescription = null,
                            tint = PolarColors.Accent,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Nota",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = PolarColors.Ink,
                            )
                            Text(
                                text = ex.note.ifBlank { ex.fixedNote ?: "Dictar o editar nota" },
                                style = MaterialTheme.typography.bodySmall,
                                color = PolarColors.InkMuted,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}
